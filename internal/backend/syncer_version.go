package backend

import (
	"regexp"
	"strconv"
	"strings"
)

// MinimumSyncerVersion changes only when older releases cannot safely sync.
const MinimumSyncerVersion = "0.10.4"
const MinimumFullSyncerVersion = "0.10.5"

var syncerReleaseVersionRE = regexp.MustCompile(`^(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})$`)

func validSyncerReleaseVersion(raw string) bool { return syncerReleaseVersionRE.MatchString(raw) }

func supportedSyncerVersion(raw string) bool {
	return supportedSyncerVersionForMode(raw, SyncModeIncremental)
}

func requiredSyncerVersion(mode string) string {
	if mode == SyncModeFull {
		return MinimumFullSyncerVersion
	}
	return MinimumSyncerVersion
}

func supportedSyncerVersionForMode(raw, mode string) bool {
	if !validSyncerReleaseVersion(raw) {
		return false
	}
	got, minimum := strings.Split(raw, "."), strings.Split(requiredSyncerVersion(mode), ".")
	for i := range got {
		value, _ := strconv.Atoi(got[i])
		required, _ := strconv.Atoi(minimum[i])
		if value != required {
			return value > required
		}
	}
	return true
}

func validSyncJobVersions(job SyncJob) bool {
	if job.ClientVersion == "" && job.RequiredVersion == "" {
		return true // Previously created jobs have no release metadata.
	}
	if !validSyncerReleaseVersion(job.RequiredVersion) {
		return false
	}
	if job.ClientVersion == "" {
		return job.State == "failed" && job.Message == "syncer_update_required"
	}
	return validSyncerReleaseVersion(job.ClientVersion)
}
