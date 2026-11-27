package backend

import (
	"context"
	"time"
	"unicode"
	"unicode/utf8"
)

type friendsRepository interface {
	SyncFriends(context.Context, string, string, string, FriendSnapshot) (FriendSyncReceipt, error)
}

// FriendIdentity intentionally excludes chat, notes, presence and credentials.
type FriendIdentity struct {
	PUUID    string `json:"puuid"`
	GameName string `json:"game_name"`
	TagLine  string `json:"tag_line"`
}

type FriendSnapshot struct {
	PlatformID string           `json:"platform_id"`
	OwnerPUUID string           `json:"owner_puuid"`
	ObservedAt time.Time        `json:"observed_at"`
	Status     string           `json:"status"`
	Friends    []FriendIdentity `json:"friends"`
}

type FriendSyncReceipt struct {
	Status      string    `json:"status"`
	ObservedAt  time.Time `json:"observed_at"`
	FriendCount int       `json:"friend_count"`
	Duplicate   bool      `json:"duplicate"`
}

type FriendSyncStatus struct {
	LastAttemptAt     *time.Time `json:"last_attempt_at"`
	LastAttemptStatus string     `json:"last_attempt_status"`
	LastCompleteAt    *time.Time `json:"last_complete_at"`
	CurrentCount      int        `json:"current_count"`
	HistoricalCount   int        `json:"historical_count"`
	PendingCount      int        `json:"pending_count"`
}

func validFriendLabel(value string, max int) bool {
	if len(value) > max || !utf8.ValidString(value) {
		return false
	}
	for _, r := range value {
		if unicode.IsControl(r) {
			return false
		}
	}
	return true
}

// Time freshness is checked after receipt lookup so an acknowledged retry stays
// idempotent even after its original observation leaves the freshness window.
func validateFriendSnapshot(s FriendSnapshot) error {
	if !platformPattern.MatchString(s.PlatformID) || !identityPattern.MatchString(s.OwnerPUUID) || s.ObservedAt.IsZero() || len(s.Friends) > 5000 {
		return ErrInvalid
	}
	if s.Status != "complete" && s.Status != "unavailable" {
		return ErrInvalid
	}
	if s.Status == "complete" && s.Friends == nil || s.Status == "unavailable" && len(s.Friends) > 0 {
		return ErrInvalid
	}
	seen := make(map[string]bool, len(s.Friends))
	for _, f := range s.Friends {
		if !identityPattern.MatchString(f.PUUID) || f.PUUID == s.OwnerPUUID || seen[f.PUUID] || !validFriendLabel(f.GameName, 128) || !validFriendLabel(f.TagLine, 32) {
			return ErrInvalid
		}
		seen[f.PUUID] = true
	}
	return nil
}
