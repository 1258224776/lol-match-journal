package backend

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"

	"github.com/jackc/pgx/v5"
)

// Called only after this transaction has inserted the parent match. Existing
// matches retain the field-by-field conflict and merge path in Ingest.
func freshParticipantRows(u MatchUpload) ([][]any, [][]any, bool, error) {
	participants := make([][]any, 0, len(u.Participants))
	augments := make([][]any, 0, len(u.Participants)*4)
	complete := len(u.Participants) == 10
	for _, p := range u.Participants {
		encoded, err := json.Marshal(p)
		if err != nil {
			return nil, nil, false, err
		}
		digest := sha256.Sum256(encoded)
		fingerprint := hex.EncodeToString(digest[:])
		valid := p.Complete() && (u.QueueID != 2400 || p.Augments != nil)
		complete = complete && valid
		metrics := participantRadarValues(p)
		var team any
		if n, ok := p.Details["teamId"].(json.Number); ok {
			if n.String() == "100" {
				team = int32(100)
			} else if n.String() == "200" {
				team = int32(200)
			}
		}
		name, _ := p.Details["riotIdGameName"].(string)
		if name == "" {
			name, _ = p.Details["summonerName"].(string)
		}
		tag, _ := p.Details["riotIdTagline"].(string)
		participants = append(participants, []any{u.GameID(), p.PUUID, u.StartedAt, p.ChampionID, p.Win, p.Kills, p.Deaths, p.Assists, p.Damage, p.DamageTaken, p.Gold, p.Healing, fingerprint, u.PlatformID, u.Patch, u.QueueID, p.Items, encoded, valid, p.DetailVersion, metrics.Participation, metrics.Healing, metrics.Shielding, metrics.Control, team, name, tag})
		for _, a := range p.Augments {
			augments = append(augments, []any{u.GameID(), p.PUUID, a.Slot, p.ChampionID, a.ID, p.Win, u.PlatformID, u.Patch, u.QueueID})
		}
	}
	return participants, augments, complete, nil
}

func copyParticipantRows(ctx context.Context, tx pgx.Tx, participants, augments [][]any) error {
	columns := []string{"game_id", "puuid", "game_created_at", "champion_id", "is_win", "kills", "deaths", "assists", "damage_to_champions", "damage_taken", "gold_earned", "healing", "fingerprint", "platform_id", "patch", "queue_id", "items", "payload", "data_complete", "detail_version", "kill_participation", "healing_to_teammates", "shielding_to_teammates", "crowd_control_seconds", "team_id", "player_name", "player_tag"}
	if _, err := tx.CopyFrom(ctx, pgx.Identifier{"match_participants"}, columns, pgx.CopyFromRows(participants)); err != nil {
		return err
	}
	if len(augments) > 0 {
		columns = []string{"game_id", "puuid", "slot", "champion_id", "augment_id", "is_win", "platform_id", "patch", "queue_id"}
		if _, err := tx.CopyFrom(ctx, pgx.Identifier{"match_augments"}, columns, pgx.CopyFromRows(augments)); err != nil {
			return err
		}
	}
	return nil
}

func ingestNewParticipants(ctx context.Context, tx pgx.Tx, u MatchUpload) error {
	participants, augments, complete, err := freshParticipantRows(u)
	if err != nil {
		return err
	}
	if err = copyParticipantRows(ctx, tx, participants, augments); err != nil {
		return err
	}
	var details any
	if u.Details != nil {
		encoded, err := json.Marshal(u.Details)
		if err != nil {
			return err
		}
		details = encoded
	}
	_, err = tx.Exec(ctx, "UPDATE matches SET detail_version=$2,details=$3,data_complete=$4 WHERE game_id=$1", u.GameID(), u.DetailVersion, details, complete)
	return err
}
