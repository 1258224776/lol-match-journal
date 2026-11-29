//go:build windows

package updater

import (
	"os"

	"golang.org/x/sys/windows"
)

func singleLink(file *os.File) bool {
	var info windows.ByHandleFileInformation
	return windows.GetFileInformationByHandle(windows.Handle(file.Fd()), &info) == nil && info.NumberOfLinks == 1
}
