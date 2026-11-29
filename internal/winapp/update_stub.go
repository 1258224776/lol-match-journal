//go:build !windows

package winapp

func NewUpdateStage() (string, error)          { return "", errWindowsOnly }
func DiscardUpdateStage(string) error          { return errWindowsOnly }
func BeginUpdate(string, string, string) error { return errWindowsOnly }
func HandleUpdate(args []string, _ string) (bool, error) {
	if len(args) > 0 && (args[0] == "--apply-update" || args[0] == "--cleanup-update") {
		return true, errWindowsOnly
	}
	return false, nil
}
