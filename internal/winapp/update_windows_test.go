//go:build windows

package winapp

import (
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"golang.org/x/sys/windows"
)

func TestUpdateArgumentsHaveNoArbitraryPaths(t *testing.T) {
	name := ".haidou-update-" + strings.Repeat("a", 32) + ".exe"
	digest := strings.Repeat("b", 64)
	valid := []string{"--apply-update", "123", "456", name, digest}
	request, err := parseUpdateArgs(valid)
	if err != nil || request.pid != 123 || request.created != 456 || request.name != name || request.digest != digest {
		t.Fatal("valid helper request rejected", err)
	}
	for _, change := range []struct {
		index int
		value string
	}{{1, "0"}, {1, "-1"}, {2, "0"}, {3, "../other.exe"}, {3, `C:\Downloads\setup.exe`}, {3, "x.exe"}, {4, "bad"}} {
		args := append([]string{}, valid...)
		args[change.index] = change.value
		if _, err := parseUpdateArgs(args); err == nil {
			t.Fatal("accepted unsafe helper argument", change.index)
		}
	}
}

func TestUpdateReplacementPreservesCheckpointAndOldImageOnFailure(t *testing.T) {
	dir := t.TempDir()
	target := filepath.Join(dir, "haidou-sync.exe")
	checkpoint := filepath.Join(dir, "checkpoints", "fixture.json")
	if err := os.MkdirAll(filepath.Dir(checkpoint), 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(checkpoint, []byte("saved-progress"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(target, []byte("old-image"), 0600); err != nil {
		t.Fatal(err)
	}
	stage := filepath.Join(dir, "stage.exe")
	data := []byte("verified-new-image")
	if err := os.WriteFile(stage, data, 0600); err != nil {
		t.Fatal(err)
	}
	h := sha256.Sum256(data)
	digest := hex.EncodeToString(h[:])
	if err := replaceUpdate(stage, target, strings.Repeat("0", 64)); err == nil {
		t.Fatal("hash mismatch accepted")
	}
	if old, _ := os.ReadFile(target); string(old) != "old-image" {
		t.Fatal("failed update changed old image")
	}
	name, _ := windows.UTF16PtrFromString(target)
	locked, err := windows.CreateFile(name, windows.GENERIC_READ, windows.FILE_SHARE_READ, nil, windows.OPEN_EXISTING, windows.FILE_ATTRIBUTE_NORMAL, 0)
	if err != nil {
		t.Fatal(err)
	}
	err = replaceUpdate(stage, target, digest)
	windows.CloseHandle(locked)
	if err == nil {
		t.Fatal("locked target unexpectedly replaced")
	}
	if old, _ := os.ReadFile(target); string(old) != "old-image" {
		t.Fatal("replacement failure lost old image")
	}
	if err := replaceUpdate(stage, target, digest); err != nil {
		t.Fatal(err)
	}
	if got, _ := os.ReadFile(target); string(got) != string(data) {
		t.Fatal("new image not installed")
	}
	if got, _ := os.ReadFile(checkpoint); string(got) != "saved-progress" {
		t.Fatal("update changed checkpoint")
	}
	files, _ := filepath.Glob(filepath.Join(dir, ".haidou-replace-*"))
	if len(files) != 0 {
		t.Fatal("replacement leaked temporary images")
	}
}

func TestUpdateRejectsReparseAndHardlinkedImage(t *testing.T) {
	dir := t.TempDir()
	regular := filepath.Join(dir, "regular.exe")
	if err := os.WriteFile(regular, []byte("image"), 0600); err != nil {
		t.Fatal(err)
	}
	linked := filepath.Join(dir, "linked.exe")
	if err := os.Link(regular, linked); err != nil {
		t.Fatal(err)
	}
	if f, err := openUpdateImage(linked); err == nil {
		f.Close()
		t.Fatal("accepted hardlinked update image")
	}
	if err := os.Remove(linked); err != nil {
		t.Fatal(err)
	}
	if f, err := openUpdateImage(regular); err != nil {
		t.Fatal(err)
	} else {
		f.Close()
	}
}

func TestUpdateRejectsJunctionAncestor(t *testing.T) {
	dir := t.TempDir()
	target := filepath.Join(dir, "target")
	junction := filepath.Join(dir, "junction")
	for _, path := range []string{target, junction} {
		if err := os.Mkdir(path, 0700); err != nil {
			t.Fatal(err)
		}
	}
	regular := filepath.Join(target, "image.exe")
	if err := os.WriteFile(regular, []byte("image"), 0600); err != nil {
		t.Fatal(err)
	}
	// Create a mount-point reparse object entirely within the disposable fixture.
	// Junctions do not require the Developer Mode privilege used by symlinks.
	substitute, _ := windows.UTF16FromString(`\??\` + target)
	printName, _ := windows.UTF16FromString(target)
	data := make([]byte, 16+2*(len(substitute)+len(printName)))
	binary.LittleEndian.PutUint32(data, windows.IO_REPARSE_TAG_MOUNT_POINT)
	binary.LittleEndian.PutUint16(data[4:], uint16(len(data)-8))
	binary.LittleEndian.PutUint16(data[10:], uint16((len(substitute)-1)*2))
	binary.LittleEndian.PutUint16(data[12:], uint16(len(substitute)*2))
	binary.LittleEndian.PutUint16(data[14:], uint16((len(printName)-1)*2))
	for i, v := range append(substitute, printName...) {
		binary.LittleEndian.PutUint16(data[16+2*i:], v)
	}
	name, _ := windows.UTF16PtrFromString(junction)
	h, err := windows.CreateFile(name, windows.GENERIC_WRITE, windows.FILE_SHARE_READ|windows.FILE_SHARE_WRITE|windows.FILE_SHARE_DELETE, nil, windows.OPEN_EXISTING, windows.FILE_FLAG_OPEN_REPARSE_POINT|windows.FILE_FLAG_BACKUP_SEMANTICS, 0)
	if err != nil {
		t.Fatal(err)
	}
	var returned uint32
	err = windows.DeviceIoControl(h, windows.FSCTL_SET_REPARSE_POINT, &data[0], uint32(len(data)), nil, 0, &returned, nil)
	windows.CloseHandle(h)
	if err != nil {
		t.Fatal("could not create fixture junction", err)
	}
	defer os.Remove(junction)
	if err := rejectUpdateReparse(filepath.Join(junction, "image.exe")); err == nil {
		t.Fatal("accepted junction ancestor")
	}
	if f, err := openUpdateImage(filepath.Join(junction, "image.exe")); err == nil {
		f.Close()
		t.Fatal("opened image through junction")
	}
}

func TestUpdateParentRequiresExactCreationAndPath(t *testing.T) {
	created, err := processCreation(windows.CurrentProcess())
	if err != nil {
		t.Fatal(err)
	}
	self, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	parent, err := verifiedUpdateParent(windows.GetCurrentProcessId(), created, self)
	if err != nil {
		t.Fatal(err)
	}
	windows.CloseHandle(parent)
	for _, test := range []struct {
		created uint64
		path    string
	}{{created + 1, self}, {created, filepath.Join(t.TempDir(), "haidou-sync.exe")}} {
		if parent, err := verifiedUpdateParent(windows.GetCurrentProcessId(), test.created, test.path); err == nil {
			windows.CloseHandle(parent)
			t.Fatal("accepted wrong parent identity")
		}
	}
}

func TestUpdateChildReadinessHandshake(t *testing.T) {
	self, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	if os.Getenv("HAIDOU_UPDATE_CHILD_TEST") == "1" {
		args := append([]string{"--apply-update"}, os.Args[len(os.Args)-4:]...)
		request, err := parseUpdateArgs(args)
		if err != nil {
			os.Exit(21)
		}
		parent, err := verifiedUpdateParent(request.pid, request.created, self)
		if err != nil {
			os.Exit(22)
		}
		defer windows.CloseHandle(parent)
		if signalUpdateReady(request) != nil {
			os.Exit(23)
		}
		return
	}
	t.Setenv("HAIDOU_UPDATE_CHILD_TEST", "1")
	request, err := ownUpdateRequest(".haidou-update-"+strings.Repeat("c", 32)+".exe", strings.Repeat("d", 64))
	if err != nil {
		t.Fatal(err)
	}
	started := time.Now()
	if err := startUpdateChild(self, "-test.run=^TestUpdateChildReadinessHandshake$", request); err != nil {
		t.Fatal(err)
	}
	if time.Since(started) > 5*time.Second {
		t.Fatal("child readiness did not finish promptly")
	}
}

func TestUpdateReadinessRequiresParentContinuation(t *testing.T) {
	request, err := ownUpdateRequest(".haidou-update-"+strings.Repeat("e", 32)+".exe", strings.Repeat("f", 64))
	if err != nil {
		t.Fatal(err)
	}
	id, err := currentIdentity()
	if err != nil {
		t.Fatal(err)
	}
	sa, err := userSecurity(id)
	if err != nil {
		t.Fatal(err)
	}
	name, _ := windows.UTF16PtrFromString(updateEventName(request))
	ready, err := windows.CreateEvent(sa, 1, 0, name)
	if err != nil {
		t.Fatal(err)
	}
	defer windows.CloseHandle(ready)
	continueName, _ := windows.UTF16PtrFromString(updateEventName(request) + ".continue")
	proceed, err := windows.CreateEvent(sa, 1, 0, continueName)
	if err != nil {
		t.Fatal(err)
	}
	defer windows.CloseHandle(proceed)
	done := make(chan error, 1)
	go func() { done <- signalUpdateReady(request) }()
	if state, err := windows.WaitForSingleObject(ready, 1000); err != nil || state != windows.WAIT_OBJECT_0 {
		t.Fatal("child never reported readiness", err)
	}
	select {
	case <-done:
		t.Fatal("child proceeded without parent continuation")
	case <-time.After(20 * time.Millisecond):
	}
	if err := windows.SetEvent(proceed); err != nil {
		t.Fatal(err)
	}
	if err := <-done; err != nil {
		t.Fatal(err)
	}
}

func TestUpdateCleanupScopeDoesNotTouchOtherFiles(t *testing.T) {
	base := t.TempDir()
	dir := filepath.Join(base, "updates")
	if err := os.Mkdir(dir, 0700); err != nil {
		t.Fatal(err)
	}
	name := ".haidou-update-" + strings.Repeat("1", 32) + ".exe"
	stage := filepath.Join(dir, name)
	other := filepath.Join(base, name)
	checkpoint := filepath.Join(base, "checkpoint.json")
	for _, path := range []string{stage, other, checkpoint} {
		if err := os.WriteFile(path, []byte("keep"), 0600); err != nil {
			t.Fatal(err)
		}
	}
	for _, path := range []string{other, checkpoint, filepath.Join(dir, "..", name), filepath.Join(dir, "setup.exe")} {
		if _, err := updateStagePathInDirectory(path, dir); err == nil {
			t.Fatal("accepted cleanup outside generated stage", path)
		}
	}
	safe, err := updateStagePathInDirectory(stage, dir)
	if err != nil {
		t.Fatal(err)
	}
	if err := discardValidatedStage(safe); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(stage); !os.IsNotExist(err) {
		t.Fatal("stage was not deleted")
	}
	for _, path := range []string{other, checkpoint} {
		if data, _ := os.ReadFile(path); string(data) != "keep" {
			t.Fatal("cleanup touched unrelated file")
		}
	}
}
