//go:build windows

package winapp

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"syscall"
	"time"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

const maxUpdateBytes = 32 * 1024 * 1024

var stageNameRE = regexp.MustCompile(`^\.haidou-update-[a-f0-9]{32}\.exe$`)
var updateDigestRE = regexp.MustCompile(`^[a-f0-9]{64}$`)

type updateRequest struct {
	pid          uint32
	created      uint64
	name, digest string
}

func parseUpdateArgs(args []string) (updateRequest, error) {
	var out updateRequest
	if len(args) != 5 || (args[0] != "--apply-update" && args[0] != "--cleanup-update") {
		return out, errors.New("invalid update helper request")
	}
	pid, err := strconv.ParseUint(args[1], 10, 32)
	if err != nil || pid == 0 {
		return out, errors.New("invalid update parent")
	}
	created, err := strconv.ParseUint(args[2], 10, 64)
	if err != nil || created == 0 || !stageNameRE.MatchString(args[3]) || !updateDigestRE.MatchString(args[4]) {
		return out, errors.New("invalid update staging identity")
	}
	return updateRequest{uint32(pid), created, args[3], args[4]}, nil
}

func updateLocations() (installed, dir string, err error) {
	local, err := windows.KnownFolderPath(windows.FOLDERID_LocalAppData, 0)
	if err != nil {
		return "", "", errors.New("cannot locate the current user's update folder")
	}
	base := filepath.Join(local, "HextechData")
	return filepath.Join(base, "haidou-sync.exe"), filepath.Join(base, "updates"), nil
}

func sameUpdatePath(a, b string) bool {
	return filepath.IsAbs(a) && filepath.IsAbs(b) && strings.EqualFold(filepath.Clean(a), filepath.Clean(b))
}

// Check every existing ancestor, including junctions above the private folder.
// Missing descendants may be created only after their existing parents pass.
func rejectUpdateReparse(path string) error {
	if !filepath.IsAbs(path) || strings.HasPrefix(path, `\\`) || strings.ContainsAny(path, "\x00\r\n") {
		return errors.New("invalid update path")
	}
	for current := filepath.Clean(path); ; current = filepath.Dir(current) {
		p, err := windows.UTF16PtrFromString(current)
		if err != nil {
			return errors.New("invalid update path")
		}
		attrs, err := windows.GetFileAttributes(p)
		if err != nil && !errors.Is(err, windows.ERROR_FILE_NOT_FOUND) && !errors.Is(err, windows.ERROR_PATH_NOT_FOUND) {
			return errors.New("cannot inspect update path")
		}
		if err == nil && attrs&windows.FILE_ATTRIBUTE_REPARSE_POINT != 0 {
			return errors.New("update path uses a reparse point")
		}
		if filepath.Dir(current) == current {
			break
		}
	}
	return nil
}

func updateStagePath(stage string) (string, error) {
	_, dir, err := updateLocations()
	if err != nil {
		return "", err
	}
	return updateStagePathInDirectory(stage, dir)
}

func updateStagePathInDirectory(stage, dir string) (string, error) {
	if !stageNameRE.MatchString(filepath.Base(stage)) || !sameUpdatePath(stage, filepath.Join(dir, filepath.Base(stage))) {
		return "", errors.New("invalid update staging path")
	}
	if err := rejectUpdateReparse(stage); err != nil {
		return "", err
	}
	return stage, nil
}

func NewUpdateStage() (string, error) {
	_, dir, err := updateLocations()
	if err != nil {
		return "", err
	}
	if err := rejectUpdateReparse(dir); err != nil {
		return "", err
	}
	if err := os.MkdirAll(dir, 0700); err != nil {
		return "", errors.New("cannot create the update directory")
	}
	if err := rejectUpdateReparse(dir); err != nil {
		return "", err
	}
	// No broad directory deletion: only generated stage names in this one
	// directory are eligible. Running executables remain locked by Windows.
	entries, _ := os.ReadDir(dir)
	for _, entry := range entries {
		if stageNameRE.MatchString(entry.Name()) {
			_ = DiscardUpdateStage(filepath.Join(dir, entry.Name()))
		}
	}
	var nonce [16]byte
	if _, err := rand.Read(nonce[:]); err != nil {
		return "", errors.New("cannot create private update name")
	}
	stage := filepath.Join(dir, ".haidou-update-"+hex.EncodeToString(nonce[:])+".exe")
	f, err := os.OpenFile(stage, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return "", errors.New("cannot create update staging file")
	}
	if err := f.Close(); err != nil {
		_ = os.Remove(stage)
		return "", errors.New("cannot close update staging file")
	}
	return stage, nil
}

func DiscardUpdateStage(stage string) error {
	safe, err := updateStagePath(stage)
	if err != nil {
		return err
	}
	return discardValidatedStage(safe)
}

func discardValidatedStage(safe string) error {
	if _, err := os.Lstat(safe); errors.Is(err, os.ErrNotExist) {
		return nil
	}
	f, err := openUpdateImage(safe)
	if err != nil {
		return err
	}
	f.Close()
	if err := os.Remove(safe); err != nil && !errors.Is(err, os.ErrNotExist) {
		return errors.New("cannot remove update staging file")
	}
	return nil
}

// Deny writes/deletes while an image is checked or executed. Validate the
// opened object, rather than trusting only a pathname inspected earlier.
func openUpdateImage(path string) (*os.File, error) {
	if err := rejectUpdateReparse(path); err != nil {
		return nil, err
	}
	p, err := windows.UTF16PtrFromString(path)
	if err != nil {
		return nil, errors.New("invalid update image path")
	}
	h, err := windows.CreateFile(p, windows.GENERIC_READ, windows.FILE_SHARE_READ, nil, windows.OPEN_EXISTING, windows.FILE_FLAG_OPEN_REPARSE_POINT, 0)
	if err != nil {
		return nil, errors.New("cannot open update image")
	}
	var info windows.ByHandleFileInformation
	if err := windows.GetFileInformationByHandle(h, &info); err != nil || info.FileAttributes&(windows.FILE_ATTRIBUTE_REPARSE_POINT|windows.FILE_ATTRIBUTE_DIRECTORY) != 0 || info.NumberOfLinks != 1 {
		windows.CloseHandle(h)
		return nil, errors.New("update image must be a regular private file")
	}
	return os.NewFile(uintptr(h), path), nil
}

func verifyUpdateImage(f *os.File, digest string) error {
	if !updateDigestRE.MatchString(digest) {
		return errors.New("invalid update checksum")
	}
	if _, err := f.Seek(0, io.SeekStart); err != nil {
		return errors.New("cannot read update image")
	}
	h := sha256.New()
	n, err := io.Copy(h, io.LimitReader(f, maxUpdateBytes+1))
	if err != nil || n < 1 || n > maxUpdateBytes || hex.EncodeToString(h.Sum(nil)) != digest {
		return errors.New("update image checksum or size is invalid")
	}
	_, err = f.Seek(0, io.SeekStart)
	return err
}

func processCreation(process windows.Handle) (uint64, error) {
	var created, exited, kernel, user windows.Filetime
	err := windows.GetProcessTimes(process, &created, &exited, &kernel, &user)
	return uint64(created.HighDateTime)<<32 | uint64(created.LowDateTime), err
}

func verifiedUpdateParent(pid uint32, created uint64, path string) (windows.Handle, error) {
	h, err := windows.OpenProcess(windows.PROCESS_QUERY_LIMITED_INFORMATION|windows.SYNCHRONIZE, false, pid)
	if err != nil {
		return 0, errors.New("update parent is unavailable")
	}
	want, wantErr := currentIdentity()
	got, idErr := processIdentity(pid, h)
	actual, timeErr := processCreation(h)
	actualPath, pathErr := processPath(h)
	if wantErr != nil || idErr != nil || want != got || timeErr != nil || actual != created || pathErr != nil || !sameUpdatePath(actualPath, path) {
		windows.CloseHandle(h)
		return 0, errors.New("update parent identity could not be verified")
	}
	return h, nil
}

func replaceUpdate(stage, target, digest string) error {
	if err := rejectUpdateReparse(target); err != nil {
		return err
	}
	input, err := openUpdateImage(stage)
	if err != nil {
		return err
	}
	defer input.Close()
	if err := verifyUpdateImage(input, digest); err != nil {
		return err
	}
	out, err := os.CreateTemp(filepath.Dir(target), ".haidou-replace-*.exe")
	if err != nil {
		return errors.New("cannot create replacement image")
	}
	tmp := out.Name()
	defer os.Remove(tmp)
	_, copyErr := io.Copy(out, input)
	syncErr := out.Sync()
	closeErr := out.Close()
	if copyErr != nil || syncErr != nil || closeErr != nil {
		return errors.New("cannot save replacement image")
	}
	// MoveFileEx replaces atomically on the same volume. Failure leaves the
	// existing executable intact, and neither path touches checkpoint files.
	from, _ := windows.UTF16PtrFromString(tmp)
	to, _ := windows.UTF16PtrFromString(target)
	if err := windows.MoveFileEx(from, to, windows.MOVEFILE_REPLACE_EXISTING|windows.MOVEFILE_WRITE_THROUGH); err != nil {
		return errors.New("cannot replace installed helper; the previous version was retained")
	}
	return nil
}

func ownedUpdateInstallation(installed string) error {
	key, err := registry.OpenKey(registry.CURRENT_USER, protocolKey, registry.QUERY_VALUE)
	if err != nil {
		return errors.New("cannot verify installed helper registration")
	}
	defer key.Close()
	owner, _, err := key.GetStringValue(ownerValue)
	if err != nil || owner != ownerID {
		return errors.New("helper registration belongs to another program")
	}
	commandKey, err := registry.OpenKey(key, `shell\open\command`, registry.QUERY_VALUE)
	if err != nil {
		return errors.New("cannot verify helper protocol command")
	}
	defer commandKey.Close()
	command, _, err := commandKey.GetStringValue("")
	expected, e := registrationCommand(installed)
	if err != nil || e != nil || command != expected {
		return errors.New("installed helper protocol command changed")
	}
	return rejectUpdateReparse(installed)
}

func updateEventName(request updateRequest) string {
	return `Local\HextechData.Update.` + strconv.FormatUint(uint64(request.pid), 10) + "." + strings.TrimSuffix(strings.TrimPrefix(request.name, ".haidou-update-"), ".exe")
}

func signalUpdateReady(request updateRequest) error {
	name, _ := windows.UTF16PtrFromString(updateEventName(request))
	event, err := windows.OpenEvent(windows.EVENT_MODIFY_STATE, false, name)
	if err != nil {
		return errors.New("update readiness channel unavailable")
	}
	defer windows.CloseHandle(event)
	continueName, _ := windows.UTF16PtrFromString(updateEventName(request) + ".continue")
	proceed, err := windows.OpenEvent(windows.SYNCHRONIZE, false, continueName)
	if err != nil {
		return errors.New("update authorization channel unavailable")
	}
	defer windows.CloseHandle(proceed)
	if err := windows.SetEvent(event); err != nil {
		return errors.New("cannot acknowledge update parent")
	}
	state, err := windows.WaitForSingleObject(proceed, 15000)
	if err != nil || state != windows.WAIT_OBJECT_0 {
		return errors.New("update parent did not authorize continuation")
	}
	return nil
}

// The parent stays alive until the child owns an authenticated process handle.
// That handle identifies the original process even after its PID is recycled.
func startUpdateChild(exe, operation string, request updateRequest) error {
	id, err := currentIdentity()
	if err != nil {
		return err
	}
	sa, err := userSecurity(id)
	if err != nil {
		return err
	}
	name, _ := windows.UTF16PtrFromString(updateEventName(request))
	event, err := windows.CreateEvent(sa, 1, 0, name)
	if err != nil {
		if event != 0 {
			windows.CloseHandle(event)
		}
		return errors.New("cannot create private update readiness channel")
	}
	defer windows.CloseHandle(event)
	continueName, _ := windows.UTF16PtrFromString(updateEventName(request) + ".continue")
	proceed, err := windows.CreateEvent(sa, 1, 0, continueName)
	if err != nil {
		if proceed != 0 {
			windows.CloseHandle(proceed)
		}
		return errors.New("cannot create private update authorization channel")
	}
	defer windows.CloseHandle(proceed)
	cmd := exec.Command(exe, operation, strconv.FormatUint(uint64(request.pid), 10), strconv.FormatUint(request.created, 10), request.name, request.digest)
	cmd.Dir = filepath.Dir(exe)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: windows.CREATE_NO_WINDOW}
	if err := cmd.Start(); err != nil {
		return errors.New("cannot start update helper")
	}
	defer cmd.Process.Release()
	child, err := verifiedUpdateParent(uint32(cmd.Process.Pid), mustChildCreation(uint32(cmd.Process.Pid)), exe)
	if err != nil {
		return errors.New("cannot verify launched update helper")
	}
	defer windows.CloseHandle(child)
	deadline := time.Now().Add(10 * time.Second)
	for time.Now().Before(deadline) {
		state, waitErr := windows.WaitForSingleObject(event, 50)
		if waitErr != nil {
			return errors.New("update readiness wait failed")
		}
		if state == windows.WAIT_OBJECT_0 {
			// This is the final fallible step. A failed launch never authorizes
			// the child to continue when the parent subsequently exits.
			if err := windows.SetEvent(proceed); err != nil {
				return errors.New("cannot authorize update helper")
			}
			return nil
		}
		if state, _ := windows.WaitForSingleObject(child, 0); state == windows.WAIT_OBJECT_0 {
			return errors.New("update helper exited before accepting the update")
		}
	}
	return errors.New("update helper did not become ready")
}

func mustChildCreation(pid uint32) uint64 {
	h, err := windows.OpenProcess(windows.PROCESS_QUERY_LIMITED_INFORMATION, false, pid)
	if err != nil {
		return 0
	}
	defer windows.CloseHandle(h)
	created, _ := processCreation(h)
	return created
}

func ownUpdateRequest(name, digest string) (updateRequest, error) {
	created, err := processCreation(windows.CurrentProcess())
	if err != nil {
		return updateRequest{}, errors.New("cannot identify running update process")
	}
	return updateRequest{windows.GetCurrentProcessId(), created, name, digest}, nil
}

func BeginUpdate(stage, digest, site string) error {
	if !allowedBrowserURL(site) || !updateDigestRE.MatchString(digest) {
		return errors.New("invalid update request")
	}
	if windows.GetCurrentProcessToken().IsElevated() {
		return errors.New("run the installed helper without administrator privileges to update")
	}
	safe, err := updateStagePath(stage)
	if err != nil {
		return err
	}
	image, err := openUpdateImage(safe)
	if err != nil {
		return err
	}
	defer image.Close()
	if err := verifyUpdateImage(image, digest); err != nil {
		return err
	}
	installed, _, err := updateLocations()
	if err != nil {
		return err
	}
	self, err := os.Executable()
	if err != nil || !sameUpdatePath(self, installed) {
		return errors.New("only the installed helper can start an update")
	}
	if err := ownedUpdateInstallation(installed); err != nil {
		return err
	}
	request, err := ownUpdateRequest(filepath.Base(stage), digest)
	if err != nil {
		return err
	}
	return startUpdateChild(stage, "--apply-update", request)
}

func waitUpdateParent(parent windows.Handle) error {
	state, err := windows.WaitForSingleObject(parent, 120000)
	if err != nil || state != windows.WAIT_OBJECT_0 {
		return errors.New("update parent did not exit; the previous version was retained")
	}
	return nil
}

func applyUpdate(request updateRequest) error {
	installed, dir, err := updateLocations()
	if err != nil {
		return err
	}
	stage, err := updateStagePath(filepath.Join(dir, request.name))
	if err != nil {
		return err
	}
	self, err := os.Executable()
	if err != nil || !sameUpdatePath(self, stage) {
		return errors.New("update helper must run from its own staging file")
	}
	image, err := openUpdateImage(stage)
	if err != nil {
		return err
	}
	defer image.Close()
	if err := verifyUpdateImage(image, request.digest); err != nil {
		return err
	}
	parent, err := verifiedUpdateParent(request.pid, request.created, installed)
	if err != nil {
		return err
	}
	defer windows.CloseHandle(parent)
	if err := ownedUpdateInstallation(installed); err != nil {
		return err
	}
	if err := signalUpdateReady(request); err != nil {
		return err
	}
	if err := waitUpdateParent(parent); err != nil {
		return err
	}
	// Acquire the same installation-wide lock after the original process exits.
	// A newer user launch cannot race an executable replacement.
	release, err := AcquireInstance()
	if err != nil {
		return err
	}
	defer release()
	if err := ownedUpdateInstallation(installed); err != nil {
		return err
	}
	if err := replaceUpdate(stage, installed, request.digest); err != nil {
		return err
	}
	// Installation is committed. Cleanup/browser failures must not claim that
	// replacement failed; a leftover generated stage is removed next update.
	cleanup, err := ownUpdateRequest(request.name, request.digest)
	if err == nil {
		_ = startUpdateChild(installed, "--cleanup-update", cleanup)
	}
	return nil
}

func cleanupUpdate(request updateRequest, site string) error {
	installed, dir, err := updateLocations()
	if err != nil {
		return err
	}
	self, err := os.Executable()
	if err != nil || !sameUpdatePath(self, installed) {
		return errors.New("cleanup helper is not the installed helper")
	}
	stage, err := updateStagePath(filepath.Join(dir, request.name))
	if err != nil {
		return err
	}
	parent, err := verifiedUpdateParent(request.pid, request.created, stage)
	if err != nil {
		return err
	}
	defer windows.CloseHandle(parent)
	image, err := openUpdateImage(stage)
	if err != nil {
		return err
	}
	if err := verifyUpdateImage(image, request.digest); err != nil {
		image.Close()
		return err
	}
	image.Close()
	if err := signalUpdateReady(request); err != nil {
		return err
	}
	if err := waitUpdateParent(parent); err != nil {
		return err
	}
	_ = DiscardUpdateStage(stage)
	_ = OpenURL(site)
	return nil
}

// This protocol deliberately carries no URI/ticket/credentials. The app returns
// to the compiled website, where the user starts a fresh authorized sync.
func HandleUpdate(args []string, site string) (bool, error) {
	if len(args) == 0 || (args[0] != "--apply-update" && args[0] != "--cleanup-update") {
		return false, nil
	}
	request, err := parseUpdateArgs(args)
	if err != nil {
		return true, err
	}
	if !allowedBrowserURL(site) || windows.GetCurrentProcessToken().IsElevated() {
		return true, errors.New("update helper requires the current unelevated Windows user")
	}
	if args[0] == "--apply-update" {
		return true, applyUpdate(request)
	}
	return true, cleanupUpdate(request, site)
}
