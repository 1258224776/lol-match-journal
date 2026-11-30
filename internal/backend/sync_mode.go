package backend

const (
	SyncModeIncremental = "incremental"
	SyncModeFull        = "full"
)

// Empty mode preserves pre-feature jobs as ordinary incremental scans.
func ValidSyncMode(mode string) bool {
	return mode == "" || mode == SyncModeIncremental || mode == SyncModeFull
}

func normalizeSyncMode(mode string) string {
	if mode == "" {
		return SyncModeIncremental
	}
	return mode
}
