//go:build windows

package winapp

import (
	"context"
	"crypto/rand"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
	"lol.local/arena/internal/capture"
)

var shellExecuteEx = windows.NewLazySystemDLL("shell32.dll").NewProc("ShellExecuteExW")

// Mirrors SHELLEXECUTEINFOW on both 32- and 64-bit Windows. Go applies the
// native pointer alignment required by the Win32 structure.
type shellExecuteInfo struct {
	Size       uint32
	Mask       uint32
	Window     windows.Handle
	Verb       *uint16
	File       *uint16
	Parameters *uint16
	Directory  *uint16
	Show       int32
	Instance   windows.Handle
	IDList     uintptr
	Class      *uint16
	ClassKey   windows.Handle
	HotKey     uint32
	Icon       windows.Handle
	Process    windows.Handle
}

type credentialReply struct {
	OK      bool         `json:"ok"`
	Clients []credential `json:"clients,omitempty"`
}
type credential struct {
	PID   uint32 `json:"pid"`
	Port  int    `json:"port"`
	Token string `json:"token"`
}

func launchCredentialHelper(pipe string, pids []uint32) (windows.Handle, error) {
	exe, err := os.Executable()
	if err != nil {
		return 0, errors.New("cannot locate the credential helper")
	}
	var ids []string
	for _, pid := range pids {
		ids = append(ids, strconv.FormatUint(uint64(pid), 10))
	}
	// Command-line arguments contain only a random local pipe name and PIDs.
	args := windows.ComposeCommandLine([]string{"--credential-helper", pipe, strings.Join(ids, ",")})
	verb, _ := windows.UTF16PtrFromString("runas")
	file, err := windows.UTF16PtrFromString(exe)
	if err != nil {
		return 0, errors.New("invalid helper executable path")
	}
	parameters, _ := windows.UTF16PtrFromString(args)
	info := shellExecuteInfo{Size: uint32(unsafe.Sizeof(shellExecuteInfo{})), Mask: 0x40 | 0x100 | 0x400, Verb: verb, File: file, Parameters: parameters, Show: windows.SW_HIDE}
	// ShellExecuteEx may require COM initialization in future shell extensions;
	// keep this native operation on one thread. No shell command is evaluated.
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	r, _, _ := shellExecuteEx.Call(uintptr(unsafe.Pointer(&info)))
	if r == 0 || info.Process == 0 {
		return 0, errors.New("UAC 请求被取消或无法启动凭据读取辅助程序")
	}
	return info.Process, nil
}

func elevatedCredentials(ctx context.Context, pids []uint32, want identity) (map[uint32]capture.Auth, error) {
	if len(pids) == 0 || len(pids) > 16 {
		return nil, errors.New("too many clients require credential access")
	}
	ctx, cancel := context.WithTimeout(ctx, 90*time.Second)
	defer cancel()
	sa, err := userSecurity(want)
	if err != nil {
		return nil, err
	}
	var nonce [24]byte
	if _, err := rand.Read(nonce[:]); err != nil {
		return nil, errors.New("cannot generate a secure helper channel")
	}
	name := pipePrefix + strconv.Itoa(os.Getpid()) + "-" + hex.EncodeToString(nonce[:])
	p, _ := windows.UTF16PtrFromString(name)
	pipe, err := windows.CreateNamedPipe(p, windows.PIPE_ACCESS_DUPLEX|windows.FILE_FLAG_FIRST_PIPE_INSTANCE|windows.FILE_FLAG_OVERLAPPED, windows.PIPE_TYPE_BYTE|windows.PIPE_READMODE_BYTE|windows.PIPE_WAIT|windows.PIPE_REJECT_REMOTE_CLIENTS, 1, 16384, 16384, 0, sa)
	if err != nil {
		return nil, errors.New("cannot create the private credential channel")
	}
	defer windows.CloseHandle(pipe)
	helper, err := launchCredentialHelper(name, pids)
	if err != nil {
		return nil, err
	}
	defer windows.CloseHandle(helper)
	// Only this process handle is eligible for termination, and only on timeout.
	// Never target a League process or an arbitrary PID for termination.
	defer func() {
		if state, _ := windows.WaitForSingleObject(helper, 0); state == uint32(windows.WAIT_TIMEOUT) {
			windows.TerminateProcess(helper, 1)
			windows.WaitForSingleObject(helper, 1000)
		}
	}()
	helperPID, err := windows.GetProcessId(helper)
	if err != nil {
		return nil, errors.New("cannot verify the credential helper PID")
	}
	id, err := processIdentity(helperPID, helper)
	if err != nil || id != want {
		return nil, errors.New("UAC 必须使用当前 Windows 用户提升权限，不能切换到另一个管理员账户")
	}
	if err := connectPipe(ctx, pipe, helper); err != nil {
		return nil, err
	}
	var peerPID uint32
	if windows.GetNamedPipeClientProcessId(pipe, &peerPID) != nil || peerPID != helperPID {
		return nil, errors.New("credential channel peer verification failed")
	}
	// Signal that peer validation completed; the helper will not send secrets
	// until it has independently verified this parent and received this byte.
	if err := pipeWrite(ctx, pipe, []byte{1}); err != nil {
		return nil, errors.New("credential helper handshake failed")
	}
	var length [4]byte
	if err := pipeRead(ctx, pipe, length[:]); err != nil {
		return nil, errors.New("credential helper did not return a response")
	}
	n := binary.LittleEndian.Uint32(length[:])
	if n < 1 || n > 16384 {
		return nil, errors.New("credential helper response exceeded its limit")
	}
	body := make([]byte, int(n))
	defer clear(body)
	if err := pipeRead(ctx, pipe, body); err != nil {
		return nil, errors.New("credential helper response was incomplete")
	}
	var reply credentialReply
	if err := json.Unmarshal(body, &reply); err != nil || !reply.OK || len(reply.Clients) != len(pids) {
		return nil, errors.New("无法读取客户端认证信息，请等待客户端登录完成后重试")
	}
	wanted := make(map[uint32]bool)
	for _, pid := range pids {
		wanted[pid] = true
	}
	out := make(map[uint32]capture.Auth)
	for _, c := range reply.Clients {
		a := capture.Auth{Port: c.Port, Password: c.Token}
		if !wanted[c.PID] || !validAuth(a) {
			return nil, errors.New("credential helper returned invalid client data")
		}
		if _, duplicate := out[c.PID]; duplicate {
			return nil, errors.New("credential helper returned duplicate client data")
		}
		out[c.PID] = a
	}
	// The helper's only work is complete. Let it exit before the networking
	// portion of the unelevated parent resumes.
	state, err := windows.WaitForSingleObject(helper, 2000)
	if err != nil || state != windows.WAIT_OBJECT_0 {
		return nil, errors.New("credential helper did not exit cleanly")
	}
	return out, nil
}

// HandleHelper must be called before configuration, URI processing, or any
// network client is initialized. A handled request must terminate main.
func HandleHelper(args []string) (handled bool, err error) {
	if len(args) == 0 || args[0] != "--credential-helper" {
		return false, nil
	}
	parentPID, pids, err := parseHelperArgs(args)
	if err != nil {
		return true, err
	}
	// Hard ceiling also covers unexpected native API stalls. This timer is
	// installed exclusively in the credential-only child, never the main app.
	watchdog := time.AfterFunc(25*time.Second, func() { os.Exit(1) })
	defer watchdog.Stop()
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	want, err := currentIdentity()
	if err != nil {
		return true, err
	}
	if !windows.GetCurrentProcessToken().IsElevated() {
		return true, errors.New("credential helper requires same-user UAC elevation")
	}
	parent, err := windows.OpenProcess(windows.PROCESS_QUERY_LIMITED_INFORMATION|windows.SYNCHRONIZE, false, parentPID)
	if err != nil {
		return true, errors.New("credential helper parent is unavailable")
	}
	defer windows.CloseHandle(parent)
	id, err := processIdentity(parentPID, parent)
	if err != nil || id != want {
		return true, errors.New("UAC 必须使用当前 Windows 用户提升权限，不能切换到另一个管理员账户")
	}
	parentPath, err := processPath(parent)
	exe, exeErr := os.Executable()
	if err != nil || exeErr != nil || !strings.EqualFold(filepath.Clean(parentPath), filepath.Clean(exe)) {
		return true, errors.New("credential helper parent executable did not match")
	}
	pipeName, _ := windows.UTF16PtrFromString(args[1])
	// SECURITY_IDENTIFICATION prevents a server from impersonating the elevated
	// helper even if a same-user process attempts to substitute the pipe.
	pipe, err := windows.CreateFile(pipeName, windows.GENERIC_READ|windows.GENERIC_WRITE, 0, nil, windows.OPEN_EXISTING, windows.FILE_FLAG_OVERLAPPED|windows.SECURITY_SQOS_PRESENT|windows.SECURITY_IDENTIFICATION, 0)
	if err != nil {
		return true, errors.New("credential helper cannot open its private channel")
	}
	defer windows.CloseHandle(pipe)
	var serverPID uint32
	if windows.GetNamedPipeServerProcessId(pipe, &serverPID) != nil || serverPID != parentPID {
		return true, errors.New("credential helper server verification failed")
	}
	var ready [1]byte
	if pipeRead(ctx, pipe, ready[:]) != nil || ready[0] != 1 {
		return true, errors.New("credential helper handshake was rejected")
	}
	reply := credentialReply{OK: true}
	for _, pid := range pids {
		if ctx.Err() != nil {
			reply.OK = false
			break
		}
		h, path, readErr := clientProcess(pid, want)
		if readErr != nil {
			reply.OK = false
			break
		}
		auth, readErr := readClientAuth(h, path)
		windows.CloseHandle(h)
		if readErr != nil {
			reply.OK = false
			break
		}
		reply.Clients = append(reply.Clients, credential{PID: pid, Port: auth.Port, Token: auth.Password})
	}
	if !reply.OK {
		reply.Clients = nil
	}
	body, err := json.Marshal(reply)
	if err != nil || len(body) > 16384 {
		return true, errors.New("credential helper response could not be encoded")
	}
	defer clear(body)
	var length [4]byte
	binary.LittleEndian.PutUint32(length[:], uint32(len(body)))
	if pipeWrite(ctx, pipe, length[:]) != nil || pipeWrite(ctx, pipe, body) != nil {
		return true, errors.New("credential helper response could not be delivered")
	}
	return true, nil
}

func newOverlapped() (*windows.Overlapped, error) {
	event, err := windows.CreateEvent(nil, 1, 0, nil)
	if err != nil {
		return nil, errors.New("cannot create credential channel event")
	}
	return &windows.Overlapped{HEvent: event}, nil
}

func awaitIO(ctx context.Context, pipe windows.Handle, ov *windows.Overlapped, peer windows.Handle) (uint32, error) {
	for {
		if ctx.Err() != nil {
			windows.CancelIoEx(pipe, ov)
			var n uint32
			windows.GetOverlappedResult(pipe, ov, &n, true)
			return 0, ctx.Err()
		}
		state, err := windows.WaitForSingleObject(ov.HEvent, 50)
		if err != nil {
			windows.CancelIoEx(pipe, ov)
			var n uint32
			windows.GetOverlappedResult(pipe, ov, &n, true)
			return 0, errors.New("credential channel wait failed")
		}
		if state == windows.WAIT_OBJECT_0 {
			var n uint32
			err := windows.GetOverlappedResult(pipe, ov, &n, false)
			return n, err
		}
		if peer != 0 {
			if state, _ := windows.WaitForSingleObject(peer, 0); state == windows.WAIT_OBJECT_0 {
				windows.CancelIoEx(pipe, ov)
				var n uint32
				windows.GetOverlappedResult(pipe, ov, &n, true)
				return 0, errors.New("credential helper exited before connecting; use the same Windows user for UAC")
			}
		}
	}
}

func connectPipe(ctx context.Context, pipe, helper windows.Handle) error {
	ov, err := newOverlapped()
	if err != nil {
		return err
	}
	defer windows.CloseHandle(ov.HEvent)
	err = windows.ConnectNamedPipe(pipe, ov)
	if err == nil || errors.Is(err, windows.ERROR_PIPE_CONNECTED) {
		return nil
	}
	if !errors.Is(err, windows.ERROR_IO_PENDING) {
		return errors.New("credential channel connection failed")
	}
	_, err = awaitIO(ctx, pipe, ov, helper)
	return err
}

func pipeTransfer(ctx context.Context, pipe windows.Handle, b []byte, write bool) error {
	for len(b) > 0 {
		ov, err := newOverlapped()
		if err != nil {
			return err
		}
		var n uint32
		if write {
			err = windows.WriteFile(pipe, b, &n, ov)
		} else {
			err = windows.ReadFile(pipe, b, &n, ov)
		}
		if errors.Is(err, windows.ERROR_IO_PENDING) {
			n, err = awaitIO(ctx, pipe, ov, 0)
		}
		windows.CloseHandle(ov.HEvent)
		if err != nil {
			return errors.New("credential channel I/O failed")
		}
		if n == 0 || n > uint32(len(b)) {
			return io.ErrUnexpectedEOF
		}
		b = b[n:]
	}
	return nil
}
func pipeRead(ctx context.Context, pipe windows.Handle, b []byte) error {
	return pipeTransfer(ctx, pipe, b, false)
}
func pipeWrite(ctx context.Context, pipe windows.Handle, b []byte) error {
	return pipeTransfer(ctx, pipe, b, true)
}
