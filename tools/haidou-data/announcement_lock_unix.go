//go:build linux || darwin || freebsd || openbsd || netbsd || dragonfly

package haidoudata

import (
	"os"
	"syscall"
)

// The kernel releases the lock on process exit, including systemd timeouts.
func announcementLock(path string) (func(), error) {
	f, err := os.OpenFile(path, os.O_CREATE|os.O_RDWR, 0600)
	if err != nil {
		return nil, err
	}
	if err = syscall.Flock(int(f.Fd()), syscall.LOCK_EX|syscall.LOCK_NB); err != nil {
		f.Close()
		return nil, err
	}
	return func() { f.Close() }, nil
}
