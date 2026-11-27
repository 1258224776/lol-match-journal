//go:build !linux && !darwin && !freebsd && !openbsd && !netbsd && !dragonfly && !windows

package haidoudata

import "os"

func announcementLock(path string) (func(), error) {
	f, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_RDWR, 0600)
	if err != nil {
		return nil, err
	}
	return func() { f.Close(); os.Remove(path) }, nil
}
