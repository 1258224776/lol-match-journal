package backend

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"sort"
	"time"

	"github.com/jackc/pgx/v5"
)

func validateFriendObservation(observed, now time.Time, latest *time.Time) error {
	if observed.After(now.Add(time.Minute)) || observed.Before(now.Add(-30*time.Minute)) {
		return ErrInvalid
	}
	if latest != nil && !observed.After(*latest) {
		return ErrConflict
	}
	return nil
}

// SyncFriends serializes all evidence for an account in the database. The sync
// receipt is committed with the transition, so retries cannot count as absences.
func (s *Store) SyncFriends(ctx context.Context, user, account, syncID string, snapshot FriendSnapshot) (FriendSyncReceipt, error) {
	var result FriendSyncReceipt
	if err := validateFriendSnapshot(snapshot); err != nil {
		return result, err
	}
	if !sessionIDRE.MatchString(syncID) {
		return result, ErrInvalid
	}
	// Order and timezone are not meaningful differences in a set observation.
	snapshot.ObservedAt = snapshot.ObservedAt.UTC().Truncate(time.Microsecond)
	snapshot.Friends = append([]FriendIdentity{}, snapshot.Friends...)
	sort.Slice(snapshot.Friends, func(i, j int) bool { return snapshot.Friends[i].PUUID < snapshot.Friends[j].PUUID })
	body, err := json.Marshal(snapshot)
	if err != nil {
		return result, ErrInvalid
	}
	hash := sha256.Sum256(body)
	fingerprint := hex.EncodeToString(hash[:])
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return result, err
	}
	defer tx.Rollback(ctx)
	var platform, owner string
	err = tx.QueryRow(ctx, `SELECT platform_id,puuid FROM user_game_accounts WHERE user_id=$1 AND id=$2 FOR UPDATE`, user, account).Scan(&platform, &owner)
	if err != nil {
		return result, dbError(err)
	}
	if platform != snapshot.PlatformID || owner != snapshot.OwnerPUUID {
		return result, ErrInvalid
	}
	var priorFingerprint string
	err = tx.QueryRow(ctx, `SELECT fingerprint,status,observed_at,friend_count FROM account_friend_receipts WHERE account_id=$1 AND sync_id=$2`, account, syncID).Scan(&priorFingerprint, &result.Status, &result.ObservedAt, &result.FriendCount)
	if err == nil {
		if priorFingerprint != fingerprint {
			return FriendSyncReceipt{}, ErrConflict
		}
		result.Duplicate = true
		return result, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return result, err
	}
	var latest *time.Time
	err = tx.QueryRow(ctx, `SELECT last_attempt_at FROM account_friend_sync WHERE account_id=$1`, account).Scan(&latest)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return result, err
	}
	if err = validateFriendObservation(snapshot.ObservedAt, time.Now().UTC(), latest); err != nil {
		return result, err
	}
	if snapshot.Status == "complete" {
		ids := make([]string, 0, len(snapshot.Friends))
		for _, friend := range snapshot.Friends {
			ids = append(ids, friend.PUUID)
		}
		_, err = tx.Exec(ctx, `UPDATE account_friend_relationships SET absence_count=LEAST(absence_count+1,2),absent_since=COALESCE(absent_since,$2) WHERE account_id=$1 AND NOT (puuid=ANY($3::text[]))`, account, snapshot.ObservedAt, ids)
		if err != nil {
			return result, err
		}
		// One bounded bulk insert keeps the 5000-friend limit practical.
		friendsJSON, err := json.Marshal(snapshot.Friends)
		if err != nil {
			return result, err
		}
		_, err = tx.Exec(ctx, `INSERT INTO account_friend_relationships(account_id,puuid,game_name,tag_line,first_seen_at,last_seen_at)
 SELECT $1,f.puuid,f.game_name,f.tag_line,$2,$2 FROM jsonb_to_recordset($3::jsonb) AS f(puuid text,game_name text,tag_line text)
 ON CONFLICT(account_id,puuid) DO UPDATE SET game_name=EXCLUDED.game_name,tag_line=EXCLUDED.tag_line,last_seen_at=EXCLUDED.last_seen_at,absence_count=0,absent_since=NULL`, account, snapshot.ObservedAt, string(friendsJSON))
		if err != nil {
			return result, err
		}
	}
	_, err = tx.Exec(ctx, `INSERT INTO account_friend_sync(account_id,last_attempt_at,last_attempt_status,last_complete_at) VALUES($1,$2,$3,CASE WHEN $3='complete' THEN $2::timestamptz END)
 ON CONFLICT(account_id) DO UPDATE SET last_attempt_at=EXCLUDED.last_attempt_at,last_attempt_status=EXCLUDED.last_attempt_status,last_complete_at=COALESCE(EXCLUDED.last_complete_at,account_friend_sync.last_complete_at),received_at=now()`, account, snapshot.ObservedAt, snapshot.Status)
	if err != nil {
		return result, err
	}
	result = FriendSyncReceipt{Status: snapshot.Status, ObservedAt: snapshot.ObservedAt, FriendCount: len(snapshot.Friends)}
	_, err = tx.Exec(ctx, `INSERT INTO account_friend_receipts(account_id,sync_id,fingerprint,status,observed_at,friend_count) VALUES($1,$2,$3,$4,$5,$6)`, account, syncID, fingerprint, result.Status, result.ObservedAt, result.FriendCount)
	if err != nil {
		return result, err
	}
	if err = invalidateAccountSnapshotsTx(ctx, tx, platform, []string{owner}, "insights"); err != nil {
		return result, err
	}
	if err = tx.Commit(ctx); err != nil {
		return FriendSyncReceipt{}, err
	}
	return result, nil
}

// applyFriendEvidence enriches observed teammates and retains friends with no
// games in the selected filter. A manual false flag cannot erase client truth.
func (s *Store) applyFriendEvidence(ctx context.Context, account string, peers map[string]*companion) (FriendSyncStatus, error) {
	status := FriendSyncStatus{LastAttemptStatus: "not_synced"}
	tx, err := s.Pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return status, err
	}
	defer tx.Rollback(ctx)
	err = tx.QueryRow(ctx, `SELECT last_attempt_at,last_attempt_status,last_complete_at FROM account_friend_sync WHERE account_id=$1`, account).Scan(&status.LastAttemptAt, &status.LastAttemptStatus, &status.LastCompleteAt)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return status, err
	}
	rows, err := tx.Query(ctx, `SELECT COALESCE(r.puuid,m.puuid),COALESCE(m.is_friend,false),COALESCE(r.game_name,''),COALESCE(r.tag_line,''),r.first_seen_at,r.last_seen_at,r.absent_since,COALESCE(r.absence_count,-1)
 FROM account_friend_relationships r FULL JOIN account_companions m ON r.account_id=m.account_id AND r.puuid=m.puuid WHERE COALESCE(r.account_id,m.account_id)=$1`, account)
	if err != nil {
		return status, err
	}
	for rows.Next() {
		var id, name, tag string
		var manual bool
		var first, last, absent *time.Time
		var count int
		if err = rows.Scan(&id, &manual, &name, &tag, &first, &last, &absent, &count); err != nil {
			rows.Close()
			return status, err
		}
		c := peers[id]
		if c == nil {
			if !manual && count < 0 {
				continue
			}
			c = &companion{PUUID: id}
			peers[id] = c
		}
		c.Friend = manual
		c.FriendStatus = "unconfirmed"
		c.FriendSource = "matches"
		if manual {
			c.FriendStatus = "manual"
			c.FriendSource = "manual"
		}
		if count >= 0 {
			c.FriendSource = "client"
			c.FriendFirstSeenAt = first
			c.FriendLastSeenAt = last
			c.FriendAbsentSince = absent
			if name != "" {
				c.Name = name
			}
			if tag != "" {
				c.Tag = tag
			}
			switch count {
			case 0:
				c.FriendStatus = "current"
				status.CurrentCount++
			case 1:
				c.FriendStatus = "pending_absence"
				status.PendingCount++
			default:
				c.FriendStatus = "historical"
				status.HistoricalCount++
			}
		}
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return status, err
	}
	return status, tx.Commit(ctx)
}
