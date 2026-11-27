package gameclient

import (
	"context"
	"encoding/json"
	"errors"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"lol.local/arena/internal/backend"
)

const maxFriends = 5000

var errFriendsUnavailable = errors.New("当前好友列表尚未完整加载，保留之前的好友记录")

type friendGuardFailure struct{ error }

// Friends reads only the local roster, never conversations or friend writes.
// The current Tencent LCU schema was checked on 2026-11-27: sessionState loaded,
// friend-counts.numFriends, and a friends array with relationshipOnRiot friend,
// puuid, gameName and gameTag. Offline friends commonly have empty platformId;
// the owning account's guarded platform scopes this observation.
func (c *Client) Friends(ctx context.Context, expected backend.Identity) (backend.FriendSnapshot, error) {
	if _, err := c.guard(ctx, expected); err != nil {
		return backend.FriendSnapshot{}, err
	}
	rows, readErr := c.stableFriends(ctx, expected)
	// Recheck even an unavailable/malformed response, so optional failure cannot
	// accidentally hide a change of account, shard, game phase or login state.
	if _, err := c.guard(ctx, expected); err != nil {
		clear(rows)
		return backend.FriendSnapshot{}, err
	}
	if err := ctx.Err(); err != nil {
		clear(rows)
		return backend.FriendSnapshot{}, err
	}
	var changed *friendGuardFailure
	if errors.As(readErr, &changed) {
		clear(rows)
		return backend.FriendSnapshot{}, changed.error
	}
	snapshot := backend.FriendSnapshot{PlatformID: expected.PlatformID, OwnerPUUID: expected.PUUID, ObservedAt: time.Now().UTC(), Status: "unavailable"}
	if readErr == nil {
		snapshot.Status, snapshot.Friends = "complete", rows
	} else {
		clear(rows)
	}
	return snapshot, nil
}

func (c *Client) stableFriends(ctx context.Context, expected backend.Identity) ([]backend.FriendIdentity, error) {
	first, err := c.friendList(ctx, expected)
	if err != nil {
		return nil, err
	}
	defer clear(first)
	if _, err := c.guard(ctx, expected); err != nil {
		return nil, &friendGuardFailure{err}
	}
	if err := waitContext(ctx, 500*time.Millisecond); err != nil {
		return nil, err
	}
	second, err := c.friendList(ctx, expected)
	if err != nil {
		return nil, err
	}
	if !slices.Equal(first, second) {
		clear(second)
		return nil, errFriendsUnavailable
	}
	return second, nil
}

func (c *Client) friendList(ctx context.Context, expected backend.Identity) ([]backend.FriendIdentity, error) {
	if err := c.friendsReady(ctx); err != nil {
		return nil, err
	}
	count, err := c.friendCount(ctx)
	if err != nil {
		return nil, err
	}
	raw, err := c.localGet(ctx, "/lol-chat/v1/friends")
	if err != nil {
		return nil, err
	}
	rows, err := decodeFriends(raw, expected)
	clear(raw)
	if err != nil {
		return nil, err
	}
	after, err := c.friendCount(ctx)
	if err != nil || after != count || len(rows) != count {
		clear(rows)
		return nil, errFriendsUnavailable
	}
	if err := c.friendsReady(ctx); err != nil {
		clear(rows)
		return nil, err
	}
	return rows, nil
}

func (c *Client) friendsReady(ctx context.Context) error {
	raw, err := c.localGet(ctx, "/lol-chat/v1/session")
	if err != nil {
		return err
	}
	defer clear(raw)
	var session struct {
		State string `json:"sessionState"`
	}
	if json.Unmarshal(raw, &session) != nil || session.State != "loaded" {
		return errFriendsUnavailable
	}
	return nil
}

func (c *Client) friendCount(ctx context.Context) (int, error) {
	raw, err := c.localGet(ctx, "/lol-chat/v1/friend-counts")
	if err != nil {
		return 0, err
	}
	defer clear(raw)
	var counts struct {
		Total *int `json:"numFriends"`
	}
	if json.Unmarshal(raw, &counts) != nil || counts.Total == nil || *counts.Total < 0 || *counts.Total > maxFriends {
		return 0, errFriendsUnavailable
	}
	return *counts.Total, nil
}

func decodeFriends(raw []byte, expected backend.Identity) ([]backend.FriendIdentity, error) {
	// A narrow typed decoder ignores note, statusMessage, presence and other
	// unrelated fields without retaining them in decoded maps or cloud payloads.
	var roster []struct {
		PUUID        *string `json:"puuid"`
		GameName     *string `json:"gameName"`
		GameTag      *string `json:"gameTag"`
		Relationship *string `json:"relationshipOnRiot"`
	}
	if len(raw) > maxResponseBytes || json.Unmarshal(raw, &roster) != nil || roster == nil || len(roster) > maxFriends {
		return nil, errFriendsUnavailable
	}
	defer clear(roster)
	rows := make([]backend.FriendIdentity, 0, len(roster))
	seen := make(map[string]bool, len(roster))
	for _, row := range roster {
		// Pending requests have a separate LCU endpoint. Unknown relationship
		// values in this roster fail closed instead of silently dropping entries.
		if row.Relationship == nil || *row.Relationship != "friend" || row.PUUID == nil || row.GameName == nil || row.GameTag == nil {
			clear(rows)
			return nil, errFriendsUnavailable
		}
		id := backend.Identity{PlatformID: expected.PlatformID, PUUID: *row.PUUID, GameName: *row.GameName, TagLine: *row.GameTag}
		if id.Validate() != nil || id.PUUID == expected.PUUID || seen[id.PUUID] || !validFriendDisplay(id.GameName) || !validFriendDisplay(id.TagLine) {
			clear(rows)
			return nil, errFriendsUnavailable
		}
		seen[id.PUUID] = true
		rows = append(rows, backend.FriendIdentity{PUUID: id.PUUID, GameName: id.GameName, TagLine: id.TagLine})
	}
	slices.SortFunc(rows, func(a, b backend.FriendIdentity) int { return strings.Compare(a.PUUID, b.PUUID) })
	return rows, nil
}

func validFriendDisplay(value string) bool {
	return strings.TrimSpace(value) != "" && utf8.ValidString(value) && !strings.ContainsFunc(value, unicode.IsControl)
}
