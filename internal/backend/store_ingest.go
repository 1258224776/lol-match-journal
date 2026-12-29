package backend

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"reflect"
	"regexp"
	"time"

	"github.com/jackc/pgx/v5"
)

var rawGamePattern = regexp.MustCompile(`^[1-9][0-9]{0,23}$`)

func (s *Store) Diff(ctx context.Context, user, account string, queue int, ids []string) ([]DiffItem, error) {
	a, err := s.Account(ctx, user, account)
	if err != nil {
		return nil, err
	}
	if !SupportedQueue(queue) || len(ids) > 200 {
		return nil, ErrInvalid
	}
	result := []DiffItem{}
	seen := map[string]bool{}
	unique := make([]string, 0, len(ids))
	keys := make([]string, 0, len(ids))
	for _, id := range ids {
		if !rawGamePattern.MatchString(id) {
			return nil, ErrInvalid
		}
		if seen[id] {
			continue
		}
		seen[id] = true
		unique = append(unique, id)
		keys = append(keys, a.PlatformID+":"+id)
	}
	if len(keys) == 0 {
		return result, nil
	}
	type knownMatch struct {
		schema, detailVersion                    int
		queue                                    *int
		complete, playerComplete, detailComplete bool
	}
	known := make(map[string]knownMatch, len(keys))
	rows, err := s.Pool.Query(ctx, `SELECT m.raw_game_id,m.schema_version,m.queue_id,m.data_complete,COALESCE(p.data_complete,false),m.detail_version,
   NOT EXISTS(SELECT 1 FROM match_participants other WHERE other.game_id=m.game_id AND other.detail_version<1)
   FROM matches m LEFT JOIN match_participants p ON p.game_id=m.game_id AND p.puuid=$2
   WHERE m.game_id=ANY($1::text[])`, keys, a.PUUID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var id string
		var v knownMatch
		if err = rows.Scan(&id, &v.schema, &v.queue, &v.complete, &v.playerComplete, &v.detailVersion, &v.detailComplete); err != nil {
			return nil, err
		}
		known[id] = v
	}
	if err = rows.Err(); err != nil {
		return nil, err
	}
	for _, id := range unique {
		v, exists := known[id]
		reason := ""
		if !exists {
			reason = "missing"
		} else if v.schema < 2 {
			reason = "legacy_format"
		} else if v.queue == nil || *v.queue != queue {
			return nil, ErrConflict
		} else if !v.complete || !v.playerComplete {
			reason = "incomplete"
		} else if v.detailVersion < SettlementDetailVersion || !v.detailComplete {
			reason = "details_upgrade"
		}
		if reason != "" {
			result = append(result, DiffItem{RawGameID: id, Reason: reason})
		}
	}
	return result, nil
}

func (s *Store) Ingest(ctx context.Context, user, account string, u MatchUpload) (IngestResult, error) {
	result := IngestResult{}
	// Normalize sorts participant/augment slices. Do not mutate caller buffers,
	// which may be reused by concurrent retries.
	u.Participants = append([]Participant(nil), u.Participants...)
	for n := range u.Participants {
		if u.Participants[n].Augments != nil {
			u.Participants[n].Augments = append([]Augment{}, u.Participants[n].Augments...)
		}
	}
	if err := u.Normalize(); err != nil {
		return result, err
	}
	result.GameID = u.GameID()
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return result, err
	}
	defer tx.Rollback(ctx)
	a, err := scanAccount(tx.QueryRow(ctx, "SELECT "+accountColumns+" FROM user_game_accounts WHERE user_id=$1 AND id=$2 FOR SHARE", user, account))
	if err != nil {
		return result, err
	}
	if a.PlatformID != u.PlatformID || a.PUUID != u.CollectorPUUID {
		return result, ErrUnauthorized
	}
	_, err = tx.Exec(ctx, `INSERT INTO patch_versions(patch) VALUES($1) ON CONFLICT DO NOTHING`, u.Patch)
	if err != nil {
		return result, err
	}
	inserted, err := tx.Exec(ctx, `INSERT INTO matches(game_id,platform_id,raw_game_id,game_created_at,duration_seconds,mode,patch,fingerprint,schema_version,queue_id,game_mode_raw,map_id,game_type_raw,game_version_raw,classifier_version)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,2,$9,$10,$11,$12,$13,$14) ON CONFLICT DO NOTHING`, u.GameID(), u.PlatformID, u.RawGameID, u.StartedAt, u.DurationSeconds, u.ModeClass, u.Patch, u.MetadataHash(), u.QueueID, u.GameMode, u.MapID, u.GameType, u.GameVersionRaw, u.ClassifierVersion)
	if err != nil {
		return result, err
	}
	if inserted.RowsAffected() > 0 {
		// A newly inserted match is locked by this transaction; no existing
		// participant can need merging. COPY the bounded rows in two operations.
		if err = ingestNewParticipants(ctx, tx, u); err != nil {
			return result, err
		}
		result.Added = len(u.Participants)
		return result, tx.Commit(ctx)
	}
	var oldVersion, duration, oldDetailVersion int
	var oldDetailsJSON []byte
	var fingerprint string
	var started time.Time
	err = tx.QueryRow(ctx, "SELECT schema_version,fingerprint,game_created_at,duration_seconds,detail_version,details FROM matches WHERE game_id=$1 FOR UPDATE", u.GameID()).Scan(&oldVersion, &fingerprint, &started, &duration, &oldDetailVersion, &oldDetailsJSON)
	if err != nil {
		return result, err
	}
	changed := inserted.RowsAffected() > 0
	if oldVersion == 2 && fingerprint != u.MetadataHash() {
		return result, ErrConflict
	}
	if oldVersion != 2 {
		if !started.Equal(u.StartedAt) || duration != u.DurationSeconds {
			return result, ErrConflict
		}
		// Legacy records have no queue provenance. Upgrade only from the newly
		// validated payload, preserving all existing participants and timelines.
		_, err = tx.Exec(ctx, `UPDATE matches SET mode=$2,patch=$3,fingerprint=$4,schema_version=2,queue_id=$5,game_mode_raw=$6,map_id=$7,game_type_raw=$8,game_version_raw=$9,classifier_version=$10 WHERE game_id=$1`, u.GameID(), u.ModeClass, u.Patch, u.MetadataHash(), u.QueueID, u.GameMode, u.MapID, u.GameType, u.GameVersionRaw, u.ClassifierVersion)
		if err != nil {
			return result, err
		}
		changed = true
	}
	var oldDetails map[string]any
	if len(oldDetailsJSON) > 0 {
		if err = decodeStoredJSON(oldDetailsJSON, &oldDetails); err != nil {
			return result, err
		}
	}
	mergedVersion, mergedDetails, err := mergeDetails(oldDetailVersion, oldDetails, u.DetailVersion, u.Details)
	if err != nil {
		return result, err
	}
	if mergedVersion != oldDetailVersion || hashJSON(mergedDetails) != hashJSON(oldDetails) {
		encoded, e := json.Marshal(mergedDetails)
		if e != nil {
			return result, e
		}
		if _, err = tx.Exec(ctx, "UPDATE matches SET detail_version=$2,details=$3 WHERE game_id=$1", u.GameID(), mergedVersion, encoded); err != nil {
			return result, err
		}
		changed = true
	}
	archivedMap, hasArchive, err := loadArchivedParticipantsMap(ctx, tx, u.GameID())
	if err != nil {
		return result, err
	}
	if !hasArchive {
		archivedMap = make(map[string]Participant, 10)
		// Load any legacy payload rows so archive stays complete on partial merge.
		pRows, qErr := tx.Query(ctx, "SELECT puuid, payload FROM match_participants WHERE game_id=$1 AND payload IS NOT NULL", u.GameID())
		if qErr != nil {
			return result, qErr
		}
		for pRows.Next() {
			var pu string
			var raw []byte
			if qErr = pRows.Scan(&pu, &raw); qErr != nil {
				pRows.Close()
				return result, qErr
			}
			var prev Participant
			if len(raw) > 0 {
				if qErr = decodeStoredJSON(raw, &prev); qErr != nil {
					pRows.Close()
					return result, qErr
				}
				archivedMap[pu] = prev
			}
		}
		if qErr = pRows.Err(); qErr != nil {
			pRows.Close()
			return result, qErr
		}
		pRows.Close()
	}
	archiveDirty := false
	for _, p := range u.Participants {
		var payload []byte
		err = tx.QueryRow(ctx, "SELECT payload FROM match_participants WHERE game_id=$1 AND puuid=$2", u.GameID(), p.PUUID).Scan(&payload)
		exists := err == nil
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return result, err
		}
		if exists {
			var previous Participant
			prevStored := false
			if prev, ok := archivedMap[p.PUUID]; ok {
				previous = prev
				prevStored = true
			} else if len(payload) > 0 {
				if err = decodeStoredJSON(payload, &previous); err != nil {
					return result, err
				}
				prevStored = true
			} else {
				previous, err = legacyParticipant(ctx, tx, u.GameID(), p.PUUID)
				if err != nil {
					return result, err
				}
			}
			merged, e := mergeParticipant(previous, p)
			if e != nil {
				return result, e
			}
			if prevStored && merged.Fingerprint() == previous.Fingerprint() {
				continue
			}
			p = merged
			changed = true
		} else {
			result.Added++
			changed = true
		}
		archivedMap[p.PUUID] = p
		archiveDirty = true
		if compactStorage {
			one := u
			one.Participants = []Participant{p}
			rows, choices, _, _, buildErr := freshParticipantRows(one)
			if buildErr != nil {
				return result, buildErr
			}
			if err = copyParticipantRows(ctx, tx, rows, choices, nil); err != nil {
				return result, err
			}
			continue
		}
		complete := p.Complete() && (u.QueueID != 2400 || p.Augments != nil)
		metrics := participantRadarValues(p)
		_, err = tx.Exec(ctx, `INSERT INTO match_participants(game_id,puuid,game_created_at,champion_id,is_win,kills,deaths,assists,damage_to_champions,damage_taken,gold_earned,healing,fingerprint,platform_id,patch,queue_id,items,payload,data_complete,detail_version,kill_participation,healing_to_teammates,shielding_to_teammates,crowd_control_seconds)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,NULL,$18,$19,$20,$21,$22,$23)
   ON CONFLICT(game_id,puuid) DO UPDATE SET kills=EXCLUDED.kills,deaths=EXCLUDED.deaths,assists=EXCLUDED.assists,damage_to_champions=EXCLUDED.damage_to_champions,damage_taken=EXCLUDED.damage_taken,gold_earned=EXCLUDED.gold_earned,healing=EXCLUDED.healing,fingerprint=EXCLUDED.fingerprint,platform_id=EXCLUDED.platform_id,patch=EXCLUDED.patch,queue_id=EXCLUDED.queue_id,items=EXCLUDED.items,payload=NULL,data_complete=EXCLUDED.data_complete,detail_version=EXCLUDED.detail_version,kill_participation=EXCLUDED.kill_participation,healing_to_teammates=EXCLUDED.healing_to_teammates,shielding_to_teammates=EXCLUDED.shielding_to_teammates,crowd_control_seconds=EXCLUDED.crowd_control_seconds`, u.GameID(), p.PUUID, u.StartedAt, p.ChampionID, p.Win, p.Kills, p.Deaths, p.Assists, p.Damage, p.DamageTaken, p.Gold, p.Healing, p.Fingerprint(), u.PlatformID, u.Patch, u.QueueID, p.Items, complete, p.DetailVersion, metrics.Participation, metrics.Healing, metrics.Shielding, metrics.Control)
		if err != nil {
			return result, err
		}
		// Existing rows were checked against the normalized payload before replacing
		var team any
		if n, ok := p.Details["teamId"].(json.Number); ok && (n.String() == "100" || n.String() == "200") {
			team = n.String()
		}
		playerName, _ := p.Details["riotIdGameName"].(string)
		if playerName == "" {
			playerName, _ = p.Details["summonerName"].(string)
		}
		playerTag, _ := p.Details["riotIdTagline"].(string)
		if _, err = tx.Exec(ctx, "UPDATE match_participants SET team_id=$3,player_name=$4,player_tag=$5 WHERE game_id=$1 AND puuid=$2", u.GameID(), p.PUUID, team, playerName, playerTag); err != nil {
			return result, err
		}
		// Existing rows were checked against the normalized payload before replacing
		// selection rows; unknown input cannot erase known selections.
		if p.Augments != nil {
			if _, err = tx.Exec(ctx, "DELETE FROM match_augments WHERE game_id=$1 AND puuid=$2", u.GameID(), p.PUUID); err != nil {
				return result, err
			}
			for _, aug := range p.Augments {
				_, err = tx.Exec(ctx, `INSERT INTO match_augments(game_id,puuid,slot,champion_id,augment_id,is_win,platform_id,patch,queue_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`, u.GameID(), p.PUUID, aug.Slot, p.ChampionID, aug.ID, p.Win, u.PlatformID, u.Patch, u.QueueID)
				if err != nil {
					return result, err
				}
			}
		}
	}
	var participantCount int
	if err = tx.QueryRow(ctx, "SELECT count(*) FROM match_participants WHERE game_id=$1", u.GameID()).Scan(&participantCount); err != nil {
		return result, err
	}
	if participantCount > 10 {
		return result, ErrConflict
	}
	if archiveDirty && len(archivedMap) > 0 {
		allParticipants := make([]Participant, 0, len(archivedMap))
		for _, item := range archivedMap {
			allParticipants = append(allParticipants, item)
		}
		if err = saveArchivedParticipants(ctx, tx, u.GameID(), allParticipants); err != nil {
			return result, err
		}
	}
	_, err = tx.Exec(ctx, `UPDATE matches m SET data_complete=(SELECT count(*)=10 AND bool_and(p.data_complete) FROM match_participants p WHERE p.game_id=m.game_id) WHERE m.game_id=$1`, u.GameID())
	if err != nil {
		return result, err
	}
	if changed {
		allPUUIDs := make([]string, 0, len(archivedMap)+len(u.Participants))
		seenPU := map[string]bool{}
		for pu := range archivedMap {
			if !seenPU[pu] {
				seenPU[pu] = true
				allPUUIDs = append(allPUUIDs, pu)
			}
		}
		for _, p := range u.Participants {
			if !seenPU[p.PUUID] {
				seenPU[p.PUUID] = true
				allPUUIDs = append(allPUUIDs, p.PUUID)
			}
		}
		if err = refreshRollupsForMatch(ctx, tx, u.PlatformID, u.QueueID, u.Patch, allPUUIDs); err != nil {
			return result, err
		}
	}
	result.Duplicate = !changed
	return result, tx.Commit(ctx)
}

func decodeStoredJSON(raw []byte, target any) error {
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.UseNumber()
	return decoder.Decode(target)
}

func legacyParticipant(ctx context.Context, tx pgx.Tx, game, puuid string) (Participant, error) {
	p := Participant{PUUID: puuid}
	err := tx.QueryRow(ctx, `SELECT champion_id,is_win,kills,deaths,assists,damage_to_champions,damage_taken,gold_earned,healing FROM match_participants WHERE game_id=$1 AND puuid=$2`, game, puuid).Scan(&p.ChampionID, &p.Win, &p.Kills, &p.Deaths, &p.Assists, &p.Damage, &p.DamageTaken, &p.Gold, &p.Healing)
	if err != nil {
		return p, err
	}
	rows, err := tx.Query(ctx, "SELECT slot,augment_id FROM match_augments WHERE game_id=$1 AND puuid=$2 ORDER BY slot", game, puuid)
	if err != nil {
		return p, err
	}
	defer rows.Close()
	for rows.Next() {
		var a Augment
		if err = rows.Scan(&a.Slot, &a.ID); err != nil {
			return p, err
		}
		p.Augments = append(p.Augments, a)
	}
	return p, rows.Err()
}

func mergeParticipant(old, in Participant) (Participant, error) {
	if old.PUUID != in.PUUID || old.ChampionID != in.ChampionID {
		return old, ErrConflict
	}
	if old.Win != nil && in.Win != nil && *old.Win != *in.Win {
		return old, ErrConflict
	}
	if old.Win == nil {
		old.Win = in.Win
	}
	for _, pair := range []struct {
		target   **int
		incoming *int
	}{{&old.Kills, in.Kills}, {&old.Deaths, in.Deaths}, {&old.Assists, in.Assists}, {&old.Damage, in.Damage}, {&old.DamageTaken, in.DamageTaken}, {&old.Gold, in.Gold}, {&old.Healing, in.Healing}} {
		if *pair.target == nil {
			*pair.target = pair.incoming
		} else if pair.incoming != nil && **pair.target != *pair.incoming {
			return old, ErrConflict
		}
	}
	if old.Items == nil {
		old.Items = in.Items
	} else if in.Items != nil && !reflect.DeepEqual(old.Items, in.Items) {
		return old, ErrConflict
	}
	if old.Augments == nil {
		old.Augments = in.Augments
	} else if in.Augments != nil && !reflect.DeepEqual(old.Augments, in.Augments) {
		return old, ErrConflict
	}
	var err error
	old.DetailVersion, old.Details, err = mergeDetails(old.DetailVersion, old.Details, in.DetailVersion, in.Details)
	if err != nil {
		return old, err
	}
	if participantDetailConsistency(old) != nil {
		return old, ErrConflict
	}
	return old, nil
}
