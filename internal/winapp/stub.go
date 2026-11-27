//go:build !windows

package winapp

import (
	"context"
	"errors"
)

var errWindowsOnly = errors.New("this helper requires Windows 10 or Windows 11")

func Discover(context.Context, bool) ([]Candidate, error) { return nil, errWindowsOnly }
func Install() error                                      { return errWindowsOnly }
func Uninstall() error                                    { return errWindowsOnly }
func AcquireInstance() (func(), error)                    { return nil, errWindowsOnly }
func Message(title, text string)                          {}
func Confirm(title, text string) bool                     { return false }
func OpenURL(string) error                                { return errWindowsOnly }
func HandleHelper(args []string) (bool, error) {
	if len(args) > 0 && args[0] == "--credential-helper" {
		return true, errWindowsOnly
	}
	return false, nil
}
