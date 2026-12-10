//go:build windows

package winapp

import (
	"context"
	"errors"
	"io"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
	"lol.local/arena/internal/capture"
)

func replaceFileWithRetry(tmp, target string) error {
	from, err := windows.UTF16PtrFromString(tmp)
	if err != nil {
		return err
	}
	to, err := windows.UTF16PtrFromString(target)
	if err != nil {
		return err
	}
	var moveErr error
	for attempt := 0; attempt < 6; attempt++ {
		moveErr = windows.MoveFileEx(from, to, windows.MOVEFILE_REPLACE_EXISTING|windows.MOVEFILE_WRITE_THROUGH)
		if moveErr == nil {
			return nil
		}
		if !errors.Is(moveErr, windows.ERROR_SHARING_VIOLATION) && !errors.Is(moveErr, windows.ERROR_ACCESS_DENIED) {
			return moveErr
		}
		time.Sleep(time.Duration(50<<attempt) * time.Millisecond)
	}
	return moveErr
}

var ntQueryInformationProcess = windows.NewLazySystemDLL("ntdll.dll").NewProc("NtQueryInformationProcess")
var messageBox = windows.NewLazySystemDLL("user32.dll").NewProc("MessageBoxW")

type identity struct {
	sid     string
	session uint32
}

func processIdentity(pid uint32, process windows.Handle) (identity, error) {
	var id identity
	if err := windows.ProcessIdToSessionId(pid, &id.session); err != nil {
		return id, errors.New("cannot verify process session")
	}
	var token windows.Token
	if err := windows.OpenProcessToken(process, windows.TOKEN_QUERY, &token); err != nil {
		return id, errors.New("cannot verify process owner")
	}
	defer token.Close()
	user, err := token.GetTokenUser()
	if err != nil {
		return id, errors.New("cannot verify process owner")
	}
	id.sid = user.User.Sid.String()
	return id, nil
}

func currentIdentity() (identity, error) {
	return processIdentity(windows.GetCurrentProcessId(), windows.CurrentProcess())
}

func processPath(h windows.Handle) (string, error) {
	buf := make([]uint16, 32768)
	n := uint32(len(buf))
	if err := windows.QueryFullProcessImageName(h, 0, &buf[0], &n); err != nil {
		return "", errors.New("cannot read client executable path")
	}
	return windows.UTF16ToString(buf[:n]), nil
}

func clientProcess(pid uint32, want identity) (windows.Handle, string, error) {
	h, err := windows.OpenProcess(windows.PROCESS_QUERY_LIMITED_INFORMATION, false, pid)
	if err != nil {
		return 0, "", errors.New("cannot open client process")
	}
	id, err := processIdentity(pid, h)
	if err != nil || id != want {
		windows.CloseHandle(h)
		return 0, "", errors.New("client belongs to a different user or Windows session")
	}
	path, err := processPath(h)
	if err != nil || !strings.EqualFold(filepath.Base(path), "LeagueClientUx.exe") {
		windows.CloseHandle(h)
		return 0, "", errors.New("client executable could not be verified")
	}
	return h, path, nil
}

// Discover examines only LeagueClientUx processes in this user's Windows session.
// An unreadable matching client fails discovery rather than silently selecting
// another client, which could upload records from the wrong account.
func Discover(ctx context.Context, allowElevation bool) ([]Candidate, error) {
	want, err := currentIdentity()
	if err != nil {
		return nil, err
	}
	snapshot, err := windows.CreateToolhelp32Snapshot(windows.TH32CS_SNAPPROCESS, 0)
	if err != nil {
		return nil, errors.New("cannot enumerate running clients")
	}
	defer windows.CloseHandle(snapshot)
	entry := windows.ProcessEntry32{Size: uint32(unsafe.Sizeof(windows.ProcessEntry32{}))}
	var result []Candidate
	var pending []uint32
	var handles []windows.Handle
	defer func() {
		for _, h := range handles {
			windows.CloseHandle(h)
		}
	}()
	for err = windows.Process32First(snapshot, &entry); err == nil; err = windows.Process32Next(snapshot, &entry) {
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
		if !strings.EqualFold(windows.UTF16ToString(entry.ExeFile[:]), "LeagueClientUx.exe") {
			continue
		}
		var session uint32
		if windows.ProcessIdToSessionId(entry.ProcessID, &session) != nil || session != want.session {
			continue
		}
		h, openErr := windows.OpenProcess(windows.PROCESS_QUERY_LIMITED_INFORMATION, false, entry.ProcessID)
		if openErr != nil {
			return nil, errors.New("a League client is running but its identity cannot be verified; restart it under your current Windows account")
		}
		id, idErr := processIdentity(entry.ProcessID, h)
		if idErr != nil {
			windows.CloseHandle(h)
			return nil, errors.New("cannot verify the League client's Windows account")
		}
		if id != want {
			windows.CloseHandle(h)
			continue
		}
		path, pathErr := processPath(h)
		if pathErr != nil || !strings.EqualFold(filepath.Base(path), "LeagueClientUx.exe") {
			windows.CloseHandle(h)
			return nil, errors.New("cannot verify the League client executable")
		}
		handles = append(handles, h) // Keep object identities alive while UAC is pending.
		auth, authErr := readClientAuth(h, path)
		candidate := Candidate{PID: entry.ProcessID, Executable: path, Auth: auth}
		result = append(result, candidate)
		if authErr != nil {
			pending = append(pending, entry.ProcessID)
		}
	}
	if !errors.Is(err, windows.ERROR_NO_MORE_FILES) {
		return nil, errors.New("client enumeration failed")
	}
	if len(result) == 0 {
		return nil, errors.New("未找到当前 Windows 用户已启动的英雄联盟客户端，请先登录客户端")
	}
	if len(pending) > 0 {
		if !allowElevation || windows.GetCurrentProcessToken().IsElevated() {
			return nil, errors.New("客户端认证信息不可读，请等待客户端登录完成；若客户端以管理员身份运行，请允许凭据读取辅助程序的 UAC 请求")
		}
		resolved, err := elevatedCredentials(ctx, pending, want)
		if err != nil {
			return nil, err
		}
		for i := range result {
			if auth, ok := resolved[result[i].PID]; ok {
				result[i].Auth = auth
			}
		}
	}
	for _, c := range result {
		if !validAuth(c.Auth) {
			return nil, errors.New("a client did not provide valid local authentication")
		}
	}
	return result, nil
}

func readClientAuth(process windows.Handle, executable string) (capture.Auth, error) {
	// The lockfile is adjacent to the actual running executable. No drive scan,
	// fixed install directory, shell, WMI, or command-line logging is involved.
	f, err := os.Open(filepath.Join(filepath.Dir(executable), "lockfile"))
	if err == nil {
		b, readErr := io.ReadAll(io.LimitReader(f, 4097))
		f.Close()
		if readErr == nil && len(b) <= 4096 {
			if a, parseErr := parseLockfile(string(b)); parseErr == nil {
				clear(b)
				return a, nil
			}
		}
		clear(b)
	}
	return commandLineAuth(process)
}

func commandLineAuth(process windows.Handle) (capture.Auth, error) {
	// ProcessCommandLineInformation returns a UNICODE_STRING followed by the
	// copied command line. Validate its embedded pointer before dereferencing.
	var size uint32
	ntQueryInformationProcess.Call(uintptr(process), 60, 0, 0, uintptr(unsafe.Pointer(&size)))
	if size < uint32(unsafe.Sizeof(windows.NTUnicodeString{})) || size > 128*1024 {
		return capture.Auth{}, errors.New("client command line is unavailable")
	}
	buf := make([]byte, size)
	defer clear(buf)
	status, _, _ := ntQueryInformationProcess.Call(uintptr(process), 60, uintptr(unsafe.Pointer(&buf[0])), uintptr(len(buf)), uintptr(unsafe.Pointer(&size)))
	if status != 0 {
		return capture.Auth{}, errors.New("client command line access was denied")
	}
	value := (*windows.NTUnicodeString)(unsafe.Pointer(&buf[0]))
	base, ptr := uintptr(unsafe.Pointer(&buf[0])), uintptr(unsafe.Pointer(value.Buffer))
	if value.Length == 0 || value.Length%2 != 0 || ptr < base || ptr > base+uintptr(len(buf)) || uintptr(value.Length) > base+uintptr(len(buf))-ptr {
		return capture.Auth{}, errors.New("client command line is invalid")
	}
	line := windows.UTF16ToString(unsafe.Slice(value.Buffer, int(value.Length)/2))
	args, err := windows.DecomposeCommandLine(line)
	runtime.KeepAlive(buf)
	if err != nil {
		return capture.Auth{}, errors.New("client command line could not be parsed")
	}
	return parseLCUArgs(args)
}

func Install() error {
	// Inspect ownership before changing files or registry entries.
	if key, err := registry.OpenKey(registry.CURRENT_USER, protocolKey, registry.QUERY_VALUE); err == nil {
		owner, _, readErr := key.GetStringValue(ownerValue)
		key.Close()
		if readErr != nil || owner != ownerID {
			return errors.New("haidou 协议已被其他程序占用，未覆盖现有设置")
		}
	} else if !errors.Is(err, windows.ERROR_FILE_NOT_FOUND) {
		return errors.New("cannot inspect the haidou protocol registration")
	}
	local, err := windows.KnownFolderPath(windows.FOLDERID_LocalAppData, 0)
	if err != nil {
		return errors.New("cannot locate the current user's LocalAppData folder")
	}
	target := filepath.Join(local, "HextechData", "haidou-sync.exe")
	command, err := registrationCommand(target)
	if err != nil {
		return err
	}
	source, err := os.Executable()
	if err != nil {
		return errors.New("cannot locate this executable")
	}
	if err = os.MkdirAll(filepath.Dir(target), 0700); err != nil {
		return errors.New("cannot create the installation folder")
	}
	if !strings.EqualFold(filepath.Clean(source), target) {
		input, err := os.Open(source)
		if err != nil {
			return errors.New("cannot read this executable")
		}
		defer input.Close()
		output, err := os.CreateTemp(filepath.Dir(target), ".haidou-sync-*.exe")
		if err != nil {
			return errors.New("cannot write the installation folder")
		}
		tmp := output.Name()
		defer os.Remove(tmp)
		_, copyErr := io.Copy(output, input)
		syncErr := output.Sync()
		closeErr := output.Close()
		if copyErr != nil || syncErr != nil || closeErr != nil {
			return errors.New("could not copy the helper executable")
		}
		if err := replaceFileWithRetry(tmp, target); err != nil {
			return errors.New("cannot replace the installed helper; close any running sync and retry")
		}
	}
	key, existing, err := registry.CreateKey(registry.CURRENT_USER, protocolKey, registry.READ|registry.WRITE)
	if err != nil {
		return errors.New("cannot register the haidou protocol")
	}
	defer key.Close()
	if existing {
		owner, _, err := key.GetStringValue(ownerValue)
		if err != nil || owner != ownerID {
			return errors.New("haidou protocol ownership changed; registration cancelled")
		}
	}
	if key.SetStringValue(ownerValue, ownerID) != nil || key.SetStringValue("", "URL:Hextech Data Sync") != nil || key.SetStringValue("URL Protocol", "") != nil {
		return errors.New("cannot save protocol registration")
	}
	commandKey, _, err := registry.CreateKey(key, `shell\open\command`, registry.SET_VALUE)
	if err != nil {
		return errors.New("cannot register the protocol command")
	}
	defer commandKey.Close()
	if err := commandKey.SetStringValue("", command); err != nil {
		return errors.New("cannot save the protocol command")
	}
	return nil
}

// Uninstall removes only the known HKCU protocol keys after checking ownership.
// The running executable is retained; Windows cannot safely remove its image.
func Uninstall() error {
	key, err := registry.OpenKey(registry.CURRENT_USER, protocolKey, registry.QUERY_VALUE)
	if errors.Is(err, windows.ERROR_FILE_NOT_FOUND) {
		return nil
	}
	if err != nil {
		return errors.New("cannot inspect protocol registration")
	}
	owner, _, err := key.GetStringValue(ownerValue)
	key.Close()
	if err != nil || owner != ownerID {
		return errors.New("haidou 协议不属于本程序，未修改")
	}
	for _, path := range []string{protocolKey + `\shell\open\command`, protocolKey + `\shell\open`, protocolKey + `\shell`, protocolKey} {
		if err := registry.DeleteKey(registry.CURRENT_USER, path); err != nil && !errors.Is(err, windows.ERROR_FILE_NOT_FOUND) {
			return errors.New("protocol registration contains unexpected subkeys or could not be removed")
		}
	}
	return nil
}

func userSecurity(id identity) (*windows.SecurityAttributes, error) {
	sd, err := windows.SecurityDescriptorFromString("D:P(A;;GA;;;" + id.sid + ")")
	if err != nil {
		return nil, errors.New("cannot secure the current user's IPC object")
	}
	return &windows.SecurityAttributes{Length: uint32(unsafe.Sizeof(windows.SecurityAttributes{})), SecurityDescriptor: sd}, nil
}

func AcquireInstance() (func(), error) {
	id, err := currentIdentity()
	if err != nil {
		return nil, err
	}
	sa, err := userSecurity(id)
	if err != nil {
		return nil, err
	}
	name, _ := windows.UTF16PtrFromString(`Local\HextechData.OnDemandSync.` + id.sid)
	h, err := windows.CreateMutex(sa, false, name)
	if errors.Is(err, windows.ERROR_ALREADY_EXISTS) {
		if h != 0 {
			windows.CloseHandle(h)
		}
		return nil, errors.New("同步程序正在运行，请等待当前同步完成")
	}
	if err != nil {
		return nil, errors.New("cannot create the per-user sync lock")
	}
	var once sync.Once
	return func() { once.Do(func() { windows.CloseHandle(h) }) }, nil
}

func Message(title, text string)      { showMessage(title, text, 0x40) }
func Confirm(title, text string) bool { return showMessage(title, text, 0x24|0x100) == 6 }
func showMessage(title, text string, flags uintptr) uintptr {
	t, err := windows.UTF16PtrFromString(title)
	if err != nil {
		return 0
	}
	b, err := windows.UTF16PtrFromString(text)
	if err != nil {
		return 0
	}
	r, _, _ := messageBox.Call(0, uintptr(unsafe.Pointer(b)), uintptr(unsafe.Pointer(t)), flags|0x10000)
	return r
}

func OpenURL(fixedURL string) error {
	if !allowedBrowserURL(fixedURL) {
		return errors.New("invalid website URL")
	}
	verb, _ := windows.UTF16PtrFromString("open")
	address, err := windows.UTF16PtrFromString(fixedURL)
	if err != nil {
		return errors.New("invalid website URL")
	}
	if windows.ShellExecute(0, verb, address, nil, nil, windows.SW_SHOWNORMAL) != nil {
		return errors.New("cannot open the default browser")
	}
	return nil
}
