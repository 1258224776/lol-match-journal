package backend

import "regexp"

// SyncFailureDetail is reviewed, bounded diagnostic metadata. It must never
// contain source values, identities, credentials, URLs, or arbitrary error text.
type SyncFailureDetail struct {
	Stage         string `json:"stage,omitempty"`
	SyncerVersion string `json:"syncer_version,omitempty"`
	Field         string `json:"field,omitempty"`
	Rule          string `json:"rule,omitempty"`
	HTTPStatus    int    `json:"http_status,omitempty"`
	PageStart     int    `json:"page_start,omitempty"`
	Row           int    `json:"row,omitempty"`
}

var syncerVersionRE = regexp.MustCompile(`^[0-9]+\.[0-9]+\.[0-9]+(?:-[A-Za-z0-9.]+)?$`)

// SafeSourceField permits schema names only, never arbitrary nested source keys.
func SafeSourceField(field string) bool {
	if _, ok := participantDetailFields[field]; ok {
		return true
	}
	if _, ok := matchDetailFields[field]; ok {
		return true
	}
	switch field {
	case "gameId", "participants", "puuid", "items", "augments", "games", "record", "source_json", "challenges.killParticipation", "challenges.legendaryItemUsed":
		return true
	}
	return false
}

// Validate rejects the entire detail before any network or persistence boundary.
// Zero positions are valid and also preserve compatibility with absent metadata.
func (d *SyncFailureDetail) Validate() error {
	if d == nil {
		return nil
	}
	switch d.Stage {
	case "", "start", "parse_uri", "instance_lock", "claim_ticket", "discover_client", "verify_identity", "await_binding", "sync_friends", "collection_unavailable", "sync_history", "completed":
	default:
		return ErrInvalid
	}
	if d.SyncerVersion != "" && (len(d.SyncerVersion) > 32 || !syncerVersionRE.MatchString(d.SyncerVersion)) {
		return ErrInvalid
	}
	if (d.Field != "" && !SafeSourceField(d.Field)) || (d.Field == "") != (d.Rule == "") {
		return ErrInvalid
	}
	switch d.Rule {
	case "", "type", "integer", "range", "shape", "duplicate", "identity", "inconsistent", "invalid":
	default:
		return ErrInvalid
	}
	if (d.HTTPStatus != 0 && (d.HTTPStatus < 100 || d.HTTPStatus > 599)) || d.PageStart < 0 || d.PageStart > 1000000 || d.Row < 0 || d.Row > 199 {
		return ErrInvalid
	}
	return nil
}
