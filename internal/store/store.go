package store

import (
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"sort"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"lol.local/arena/internal/match"
)

//go:embed schema.sql
var schema string
var ErrConflict = errors.New("upload conflicts with stored match")
var ErrNotFound = errors.New("match not found")

type Store struct{ Pool *pgxpool.Pool }

func (s *Store) Migrate(ctx context.Context) error {
	tx, e := s.Pool.Begin(ctx)
	if e != nil {
		return e
	}
	defer tx.Rollback(ctx)
	if _, e = tx.Exec(ctx, "SELECT pg_advisory_xact_lock(782346129)"); e != nil {
		return e
	}
	var version *string
	if e = tx.QueryRow(ctx, "SELECT obj_description(oid,'pg_namespace') FROM pg_namespace WHERE nspname='public'").Scan(&version); e != nil {
		return e
	}
	expected := "lol-schema-v1:" + match.Hash(schema)
	if version != nil && *version == expected {
		return tx.Commit(ctx)
	}
	var tables int
	if e = tx.QueryRow(ctx, "SELECT count(*) FROM information_schema.tables WHERE table_schema='public'").Scan(&tables); e != nil {
		return e
	}
	if tables != 0 {
		return fmt.Errorf("unrecognized database schema; explicit migration required")
	}
	if _, e = tx.Exec(ctx, schema); e != nil {
		return e
	}
	if _, e = tx.Exec(ctx, "COMMENT ON SCHEMA public IS '"+expected+"'"); e != nil {
		return e
	}
	return tx.Commit(ctx)
}

type IngestResult struct {
	GameID    string `json:"game_id"`
	Added     int    `json:"participants_added"`
	Duplicate bool   `json:"duplicate"`
}

func (s *Store) Ingest(ctx context.Context, u match.Upload) (IngestResult, error) {
	result := IngestResult{GameID: u.GameID()}
	if e := u.Validate(); e != nil {
		return result, e
	}
	tx, e := s.Pool.Begin(ctx)
	if e != nil {
		return result, e
	}
	defer tx.Rollback(ctx)
	_, e = tx.Exec(ctx, `INSERT INTO matches(game_id,platform_id,raw_game_id,game_created_at,duration_seconds,mode,patch,fingerprint) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING`, u.GameID(), u.PlatformID, u.RawGameID, u.StartedAt, u.Duration, u.Mode, u.Patch, u.MetadataHash())
	if e != nil {
		return result, e
	}
	var fingerprint string
	if e = tx.QueryRow(ctx, "SELECT fingerprint FROM matches WHERE game_id=$1 FOR UPDATE", u.GameID()).Scan(&fingerprint); e != nil {
		return result, e
	}
	if fingerprint != u.MetadataHash() {
		return result, ErrConflict
	}
	for _, p := range u.Participants {
		// Selection order is encoded by slot, not the JSON array order.
		sort.Slice(p.Augments, func(i, j int) bool { return p.Augments[i].Slot < p.Augments[j].Slot })
		if p.Augments == nil {
			p.Augments = []match.Augment{}
		}
		hash := match.Hash(p)
		e = tx.QueryRow(ctx, "SELECT fingerprint FROM match_participants WHERE game_id=$1 AND puuid=$2", u.GameID(), p.PUUID).Scan(&fingerprint)
		if e == nil {
			if hash != fingerprint {
				return result, ErrConflict
			}
			continue
		}
		if !errors.Is(e, pgx.ErrNoRows) {
			return result, e
		}
		_, e = tx.Exec(ctx, `INSERT INTO match_participants(game_id,puuid,game_created_at,champion_id,is_win,placement,kills,deaths,assists,damage_to_champions,damage_taken,gold_earned,healing,fingerprint) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`, u.GameID(), p.PUUID, u.StartedAt, p.ChampionID, p.Win, p.Placement, p.Kills, p.Deaths, p.Assists, p.Damage, p.DamageTaken, p.Gold, p.Healing, hash)
		if e != nil {
			return result, e
		}
		for _, a := range p.Augments {
			_, e = tx.Exec(ctx, `INSERT INTO match_augments(game_id,puuid,slot,champion_id,augment_id,is_win) VALUES($1,$2,$3,$4,$5,$6)`, u.GameID(), p.PUUID, a.Slot, p.ChampionID, a.ID, p.Win)
			if e != nil {
				return result, e
			}
		}
		result.Added++
	}
	addedTimeline := false
	if len(u.Timeline) > 0 {
		_, e = tx.Exec(ctx, "INSERT INTO match_timelines(game_id) VALUES($1) ON CONFLICT DO NOTHING", u.GameID())
		if e != nil {
			return result, e
		}
		var existing []byte
		e = tx.QueryRow(ctx, "SELECT samples_by_puuid -> $2 FROM match_timelines WHERE game_id=$1", u.GameID(), u.CollectorPUUID).Scan(&existing)
		if e != nil {
			return result, e
		}
		if len(existing) > 0 {
			var samples []match.Sample
			if e = json.Unmarshal(existing, &samples); e != nil {
				return result, e
			}
			if match.Hash(samples) != match.Hash(u.Timeline) {
				return result, ErrConflict
			}
		} else {
			data, _ := json.Marshal(u.Timeline)
			_, e = tx.Exec(ctx, "UPDATE match_timelines SET samples_by_puuid=jsonb_set(samples_by_puuid,ARRAY[$2::text],$3::jsonb) WHERE game_id=$1", u.GameID(), u.CollectorPUUID, data)
			if e != nil {
				return result, e
			}
			addedTimeline = true
		}
	}
	result.Duplicate = result.Added == 0 && !addedTimeline
	return result, tx.Commit(ctx)
}
