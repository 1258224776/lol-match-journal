//go:build windows

package winapp

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"os"
	"os/exec"
	"strconv"
	"strings"
	"testing"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

func TestNativeCommandLine(t *testing.T) {
	if os.Getenv("HAIDOU_TEST_COMMAND_LINE") == "1" {
		a, err := commandLineAuth(windows.CurrentProcess())
		if err != nil || a.Port != 54321 || a.Password != "synthetic_test_token" {
			os.Exit(9)
		}
		os.Exit(0)
	}
	exe, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, exe, "-test.run=^TestNativeCommandLine$", "--", "--app-port=54321", "--remoting-auth-token=synthetic_test_token")
	cmd.Env = append(os.Environ(), "HAIDOU_TEST_COMMAND_LINE=1")
	if err := cmd.Run(); err != nil {
		t.Fatalf("native command-line extraction failed: %v", err)
	}
}

func newTestPipe(t *testing.T) (windows.Handle, string) {
	t.Helper()
	id, err := currentIdentity()
	if err != nil {
		t.Fatal(err)
	}
	sa, err := userSecurity(id)
	if err != nil {
		t.Fatal(err)
	}
	var nonce [24]byte
	if _, err := rand.Read(nonce[:]); err != nil {
		t.Fatal(err)
	}
	name := pipePrefix + strconv.Itoa(os.Getpid()) + "-" + hex.EncodeToString(nonce[:])
	p, _ := windows.UTF16PtrFromString(name)
	pipe, err := windows.CreateNamedPipe(p, windows.PIPE_ACCESS_DUPLEX|windows.FILE_FLAG_FIRST_PIPE_INSTANCE|windows.FILE_FLAG_OVERLAPPED, windows.PIPE_TYPE_BYTE|windows.PIPE_REJECT_REMOTE_CLIENTS, 1, 16384, 16384, 0, sa)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { windows.CloseHandle(pipe) })
	return pipe, name
}

func TestPrivatePipeRoundTrip(t *testing.T) {
	server, name := newTestPipe(t)
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	clientResult := make(chan error, 1)
	go func() {
		p, _ := windows.UTF16PtrFromString(name)
		client, err := windows.CreateFile(p, windows.GENERIC_READ|windows.GENERIC_WRITE, 0, nil, windows.OPEN_EXISTING, windows.FILE_FLAG_OVERLAPPED|windows.SECURITY_SQOS_PRESENT|windows.SECURITY_IDENTIFICATION, 0)
		if err != nil {
			clientResult <- err
			return
		}
		defer windows.CloseHandle(client)
		var pid uint32
		if err := windows.GetNamedPipeServerProcessId(client, &pid); err != nil || pid != uint32(os.Getpid()) {
			clientResult <- os.ErrPermission
			return
		}
		var ready [1]byte
		if err := pipeRead(ctx, client, ready[:]); err != nil {
			clientResult <- err
			return
		}
		clientResult <- pipeWrite(ctx, client, []byte("synthetic reply"))
	}()
	if err := connectPipe(ctx, server, 0); err != nil {
		t.Fatal(err)
	}
	var pid uint32
	if err := windows.GetNamedPipeClientProcessId(server, &pid); err != nil || pid != uint32(os.Getpid()) {
		t.Fatal("incorrect pipe peer")
	}
	if err := pipeWrite(ctx, server, []byte{1}); err != nil {
		t.Fatal(err)
	}
	result := make([]byte, len("synthetic reply"))
	if err := pipeRead(ctx, server, result); err != nil || string(result) != "synthetic reply" {
		t.Fatal("private pipe reply did not round-trip")
	}
	if err := <-clientResult; err != nil {
		t.Fatal(err)
	}
}

func TestPipeCancellation(t *testing.T) {
	server, _ := newTestPipe(t)
	ctx, cancel := context.WithTimeout(context.Background(), 80*time.Millisecond)
	defer cancel()
	start := time.Now()
	if err := connectPipe(ctx, server, 0); err == nil {
		t.Fatal("unconnected pipe did not time out")
	}
	if time.Since(start) > time.Second {
		t.Fatal("pipe cancellation exceeded deadline")
	}
}

func TestRegistrationCommandRoundTrip(t *testing.T) {
	command, err := registrationCommand(`C:\Users\中文 Name\AppData\Local\HextechData\haidou-sync.exe`)
	if err != nil {
		t.Fatal(err)
	}
	command = strings.Replace(command, "%1", "haidou://sync?ticket=test", 1)
	args, err := windows.DecomposeCommandLine(command)
	if err != nil || len(args) != 3 || args[1] != "--uri" || args[2] != "haidou://sync?ticket=test" {
		t.Fatal("registry command quoting is unsafe")
	}
}

func TestShellExecuteStructureAlignment(t *testing.T) {
	if unsafe.Sizeof(uintptr(0)) == 8 && unsafe.Sizeof(shellExecuteInfo{}) != 112 {
		t.Fatal("SHELLEXECUTEINFOW layout does not match 64-bit Windows")
	}
	if unsafe.Sizeof(uintptr(0)) == 4 && unsafe.Sizeof(shellExecuteInfo{}) != 60 {
		t.Fatal("SHELLEXECUTEINFOW layout does not match 32-bit Windows")
	}
}
