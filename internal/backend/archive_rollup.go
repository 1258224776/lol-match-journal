package backend

import (
	"bytes"
	"compress/gzip"
	"context"
	"encoding/json"
	"errors"
	"io"
	"sort"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
)

var archiveGzipWriters = sync.Pool{
	New: func() any {
		w, _ := gzip.NewWriterLevel(io.Discard, gzip.DefaultCompression)
		return w
	},
}

// encodeParticipantsArchive stores the complete 10-player participant array in
// gzipped JSON sorted by puuid, matching MatchDetail's exact ordering while
// shrinking storage ~15x compared to per-row JSONB TOAST.
func encodeParticipantsArchive(participants []Participant) ([]byte, error) {
	sorted := append([]Participant(nil), participants...)
	sort.Slice(sorted, func(i, j int) bool { return sorted[i].PUUID < sorted[j].PUUID })
	raw, err := json.Marshal(sorted)
	if err != nil {
		return nil, err
	}
	return gzipCompressBytes(raw)
}

func gzipCompressBytes(raw []byte) ([]byte, error) {
	var buf bytes.Buffer
	buf.Grow(len(raw) / 6)
	w := archiveGzipWriters.Get().(*gzip.Writer)
	w.Reset(&buf)
	_, err := w.Write(raw)
	closeErr := w.Close()
	w.Reset(io.Discard)
	archiveGzipWriters.Put(w)
	if err != nil {
		return nil, err
	}
	if closeErr != nil {
		return nil, closeErr
	}
	return buf.Bytes(), nil
}

// gzipCompressJSONArray streams pre-marshaled JSON object slices directly into
// a gzipped JSON array `[item0,item1,...]`, avoiding a duplicate json.Marshal
// pass and intermediate ~130 KB raw JSON buffer on every ingested match.
func gzipCompressJSONArray(items [][]byte) ([]byte, error) {
	total := 2
	for _, it := range items {
		total += len(it) + 1
	}
	var buf bytes.Buffer
	buf.Grow(total / 6)
	w := archiveGzipWriters.Get().(*gzip.Writer)
	w.Reset(&buf)
	_, err := w.Write([]byte{'['})
	for i, it := range items {
		if err != nil {
			break
		}
		if i > 0 {
			if _, err = w.Write([]byte{','}); err != nil {
				break
			}
		}
		_, err = w.Write(it)
	}
	if err == nil {
		_, err = w.Write([]byte{']'})
	}
	closeErr := w.Close()
	w.Reset(io.Discard)
	archiveGzipWriters.Put(w)
	if err != nil {
		return nil, err
	}
	if closeErr != nil {
		return nil, closeErr
	}
	return buf.Bytes(), nil
}

func decodeParticipantsArchiveRaw(gz []byte) ([]byte, error) {
	r, err := gzip.NewReader(bytes.NewReader(gz))
	if err != nil {
		return nil, err
	}
	defer r.Close()
	return io.ReadAll(io.LimitReader(r, 8*1024*1024))
}

func decodeParticipantsArchive(gz []byte) ([]Participant, error) {
	raw, err := decodeParticipantsArchiveRaw(gz)
	if err != nil {
		return nil, err
	}
	var out []Participant
	if err := decodeStoredJSON(raw, &out); err != nil {
		return nil, err
	}
	return out, nil
}

func loadArchivedParticipantsMap(ctx context.Context, tx pgx.Tx, gameID string) (map[string]Participant, bool, error) {
	var gz []byte
	err := tx.QueryRow(ctx, "SELECT participants_gz FROM match_payload_archive WHERE game_id=$1", gameID).Scan(&gz)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, false, nil
	}
	if err != nil {
		return nil, false, err
	}
	list, err := decodeParticipantsArchive(gz)
	if err != nil {
		return nil, false, err
	}
	out := make(map[string]Participant, len(list))
	for _, p := range list {
		out[p.PUUID] = p
	}
	return out, true, nil
}

func saveArchivedParticipants(ctx context.Context, tx pgx.Tx, gameID string, participants []Participant) error {
	gz, err := encodeParticipantsArchive(participants)
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `INSERT INTO match_payload_archive(game_id, participants_gz, updated_at)
 VALUES($1, $2, now())
 ON CONFLICT(game_id) DO UPDATE SET participants_gz=EXCLUDED.participants_gz, updated_at=now()`, gameID, gz)
	return err
}

type patchRollupDelta struct {
	platform, puuid, patch string
	queue                  int
	games, wins, complete  int64
	killsSum, deathsSum    float64
	killsN, deathsN        int64
	assistsSum             float64
	assistsN               int64
	dpmSum, tpmSum         float64
	dpmN, tpmN             int64
	gpmSum, hpmSum         float64
	gpmN, hpmN             int64
	earliest, latest       time.Time
	radarScores, radarRaw  [6]float64
	radarN                 [6]int64
	rankGames, rankWins    int64
	rankDamageSum          int64
	rankDamageN            int64
	rankTakenSum           int64
	rankTakenN             int64
	rankAssistsMax         *int
	rankAssistsN           int64
	rankDurationMax        *int
	rankDurationN          int64
}

type champRollupDelta struct {
	platform, puuid, patch string
	queue, champion        int
	games, wins, decided   int64
	latest                 time.Time
	rankGames              int64
}

func matchRankEligible(u MatchUpload, p Participant) bool {
	if u.QueueID != 2400 || u.DurationSeconds < 240 || p.Win == nil {
		return false
	}
	if u.Details != nil {
		if raw, ok := u.Details["endOfGameResult"]; ok && raw != nil {
			if s, ok := raw.(string); !ok || s != "GameComplete" {
				return false
			}
		}
	}
	return true
}

func computeParticipantRadarRows(u MatchUpload, ownerPUUID string) []radarRow {
	if len(u.Participants) != 10 || u.DurationSeconds <= 0 {
		return nil
	}
	dur := float64(u.DurationSeconds)
	rows := make([]radarRow, 0, 10)
	for _, p := range u.Participants {
		m := participantRadarValues(p)
		var vals [6]*float64
		if p.Damage != nil {
			v := float64(*p.Damage) * 60.0 / dur
			vals[0] = &v
		}
		if p.DamageTaken != nil {
			v := float64(*p.DamageTaken) * 60.0 / dur
			vals[1] = &v
		}
		if m.Participation != nil {
			v := *m.Participation * 100.0
			vals[2] = &v
		}
		if p.Gold != nil {
			v := float64(*p.Gold) * 60.0 / dur
			vals[3] = &v
		}
		if m.Healing != nil && m.Shielding != nil {
			v := (*m.Healing + *m.Shielding) * 60.0 / dur
			vals[4] = &v
		}
		if m.Control != nil {
			v := *m.Control * 60.0 / dur
			vals[5] = &v
		}
		rows = append(rows, radarRow{Owner: p.PUUID == ownerPUUID, Values: vals})
	}
	return rows
}

// updateRollupsFreshBatch incrementally applies newly inserted matches to
// account_patch_rollup and account_champion_rollup for any bound accounts
// participating in those matches, inside the same transaction.
func updateRollupsFreshBatch(ctx context.Context, tx pgx.Tx, uploads []MatchUpload, completes []bool) error {
	if len(uploads) == 0 {
		return nil
	}
	byPlatform := map[string]map[string]bool{}
	for _, u := range uploads {
		m := byPlatform[u.PlatformID]
		if m == nil {
			m = map[string]bool{}
			byPlatform[u.PlatformID] = m
		}
		for _, p := range u.Participants {
			m[p.PUUID] = true
		}
	}
	bound := map[[2]string]bool{}
	for plat, set := range byPlatform {
		puuids := make([]string, 0, len(set))
		for pu := range set {
			puuids = append(puuids, pu)
		}
		rows, err := tx.Query(ctx, `SELECT a.puuid FROM user_game_accounts a
 JOIN account_rollup_state s ON s.platform_id=a.platform_id AND s.puuid=a.puuid
 WHERE a.platform_id=$1 AND a.puuid=ANY($2::text[])`, plat, puuids)
		if err != nil {
			return err
		}
		for rows.Next() {
			var pu string
			if err = rows.Scan(&pu); err != nil {
				rows.Close()
				return err
			}
			bound[[2]string{plat, pu}] = true
		}
		if err = rows.Err(); err != nil {
			rows.Close()
			return err
		}
		rows.Close()
	}
	if len(bound) == 0 {
		return nil
	}
	byPlatBound := map[string][]string{}
	for pair := range bound {
		byPlatBound[pair[0]] = append(byPlatBound[pair[0]], pair[1])
	}
	for plat, puuids := range byPlatBound {
		sort.Strings(puuids)
		if err := invalidateAccountSnapshotsTx(ctx, tx, plat, puuids, ""); err != nil {
			return err
		}
	}

	type patchKey struct {
		platform, puuid, patch string
		queue                  int
	}
	type champKey struct {
		platform, puuid, patch string
		queue, champion        int
	}
	patchDeltas := map[patchKey]*patchRollupDelta{}
	champDeltas := map[champKey]*champRollupDelta{}

	for idx, u := range uploads {
		if u.DurationSeconds < 240 {
			continue
		}
		comp := completes[idx]
		dur := float64(u.DurationSeconds)
		for _, p := range u.Participants {
			if !bound[[2]string{u.PlatformID, p.PUUID}] {
				continue
			}
			pk := patchKey{u.PlatformID, p.PUUID, u.Patch, u.QueueID}
			pd := patchDeltas[pk]
			if pd == nil {
				pd = &patchRollupDelta{platform: u.PlatformID, puuid: p.PUUID, queue: u.QueueID, patch: u.Patch, earliest: u.StartedAt, latest: u.StartedAt}
				patchDeltas[pk] = pd
			}
			pd.games++
			if p.Win != nil && *p.Win {
				pd.wins++
			}
			if comp {
				pd.complete++
			}
			if p.Kills != nil {
				pd.killsSum += float64(*p.Kills)
				pd.killsN++
			}
			if p.Deaths != nil {
				pd.deathsSum += float64(*p.Deaths)
				pd.deathsN++
			}
			if p.Assists != nil {
				pd.assistsSum += float64(*p.Assists)
				pd.assistsN++
			}
			if dur > 0 {
				if p.Damage != nil {
					pd.dpmSum += float64(*p.Damage) * 60.0 / dur
					pd.dpmN++
				}
				if p.DamageTaken != nil {
					pd.tpmSum += float64(*p.DamageTaken) * 60.0 / dur
					pd.tpmN++
				}
				if p.Gold != nil {
					pd.gpmSum += float64(*p.Gold) * 60.0 / dur
					pd.gpmN++
				}
				if p.Healing != nil {
					pd.hpmSum += float64(*p.Healing) * 60.0 / dur
					pd.hpmN++
				}
			}
			if u.StartedAt.Before(pd.earliest) {
				pd.earliest = u.StartedAt
			}
			if u.StartedAt.After(pd.latest) {
				pd.latest = u.StartedAt
			}
			if rRows := computeParticipantRadarRows(u, p.PUUID); rRows != nil {
				acc := newRadarAccumulator()
				acc.addMatch(rRows)
				for d := 0; d < 6; d++ {
					pd.radarScores[d] += acc.scores[d]
					pd.radarRaw[d] += acc.raw[d]
					pd.radarN[d] += int64(acc.samples[d])
				}
			}
			rankOK := matchRankEligible(u, p)
			if rankOK {
				pd.rankGames++
				if p.Win != nil && *p.Win {
					pd.rankWins++
				}
				if p.Damage != nil {
					pd.rankDamageSum += int64(*p.Damage)
					pd.rankDamageN++
				}
				if p.DamageTaken != nil {
					pd.rankTakenSum += int64(*p.DamageTaken)
					pd.rankTakenN++
				}
				if p.Assists != nil {
					if pd.rankAssistsMax == nil || *p.Assists > *pd.rankAssistsMax {
						v := *p.Assists
						pd.rankAssistsMax = &v
					}
					pd.rankAssistsN++
				}
				if pd.rankDurationMax == nil || u.DurationSeconds > *pd.rankDurationMax {
					v := u.DurationSeconds
					pd.rankDurationMax = &v
				}
				pd.rankDurationN++
			}

			ck := champKey{u.PlatformID, p.PUUID, u.Patch, u.QueueID, p.ChampionID}
			cd := champDeltas[ck]
			if cd == nil {
				cd = &champRollupDelta{platform: u.PlatformID, puuid: p.PUUID, queue: u.QueueID, patch: u.Patch, champion: p.ChampionID, latest: u.StartedAt}
				champDeltas[ck] = cd
			}
			cd.games++
			if p.Win != nil {
				cd.decided++
				if *p.Win {
					cd.wins++
				}
			}
			if u.StartedAt.After(cd.latest) {
				cd.latest = u.StartedAt
			}
			if rankOK {
				cd.rankGames++
			}
		}
	}

	// Deterministic lock order avoids deadlocks under concurrent batch uploads.
	pKeys := make([]patchKey, 0, len(patchDeltas))
	for k := range patchDeltas {
		pKeys = append(pKeys, k)
	}
	sort.Slice(pKeys, func(i, j int) bool {
		if pKeys[i].platform != pKeys[j].platform {
			return pKeys[i].platform < pKeys[j].platform
		}
		if pKeys[i].puuid != pKeys[j].puuid {
			return pKeys[i].puuid < pKeys[j].puuid
		}
		if pKeys[i].queue != pKeys[j].queue {
			return pKeys[i].queue < pKeys[j].queue
		}
		return pKeys[i].patch < pKeys[j].patch
	})

	if n := len(pKeys); n > 0 {
		pPlatform := make([]string, n)
		pPuuid := make([]string, n)
		pQueue := make([]int32, n)
		pPatch := make([]string, n)
		pGames := make([]int64, n)
		pWins := make([]int64, n)
		pComplete := make([]int64, n)
		pKillsSum := make([]float64, n)
		pKillsN := make([]int64, n)
		pDeathsSum := make([]float64, n)
		pDeathsN := make([]int64, n)
		pAssistsSum := make([]float64, n)
		pAssistsN := make([]int64, n)
		pDpmSum := make([]float64, n)
		pDpmN := make([]int64, n)
		pTpmSum := make([]float64, n)
		pTpmN := make([]int64, n)
		pGpmSum := make([]float64, n)
		pGpmN := make([]int64, n)
		pHpmSum := make([]float64, n)
		pHpmN := make([]int64, n)
		pEarliest := make([]time.Time, n)
		pLatest := make([]time.Time, n)
		var pRScore [6][]float64
		var pRRaw [6][]float64
		var pRN [6][]int64
		for d := 0; d < 6; d++ {
			pRScore[d] = make([]float64, n)
			pRRaw[d] = make([]float64, n)
			pRN[d] = make([]int64, n)
		}
		pRankGames := make([]int64, n)
		pRankWins := make([]int64, n)
		pRankDmgSum := make([]int64, n)
		pRankDmgN := make([]int64, n)
		pRankTakenSum := make([]int64, n)
		pRankTakenN := make([]int64, n)
		pRankAssistsMax := make([]*int, n)
		pRankAssistsN := make([]int64, n)
		pRankDurMax := make([]*int, n)
		pRankDurN := make([]int64, n)
		for i, k := range pKeys {
			d := patchDeltas[k]
			pPlatform[i], pPuuid[i], pQueue[i], pPatch[i] = d.platform, d.puuid, int32(d.queue), d.patch
			pGames[i], pWins[i], pComplete[i] = d.games, d.wins, d.complete
			pKillsSum[i], pKillsN[i] = d.killsSum, d.killsN
			pDeathsSum[i], pDeathsN[i] = d.deathsSum, d.deathsN
			pAssistsSum[i], pAssistsN[i] = d.assistsSum, d.assistsN
			pDpmSum[i], pDpmN[i] = d.dpmSum, d.dpmN
			pTpmSum[i], pTpmN[i] = d.tpmSum, d.tpmN
			pGpmSum[i], pGpmN[i] = d.gpmSum, d.gpmN
			pHpmSum[i], pHpmN[i] = d.hpmSum, d.hpmN
			pEarliest[i], pLatest[i] = d.earliest, d.latest
			for dim := 0; dim < 6; dim++ {
				pRScore[dim][i] = d.radarScores[dim]
				pRRaw[dim][i] = d.radarRaw[dim]
				pRN[dim][i] = d.radarN[dim]
			}
			pRankGames[i], pRankWins[i] = d.rankGames, d.rankWins
			pRankDmgSum[i], pRankDmgN[i] = d.rankDamageSum, d.rankDamageN
			pRankTakenSum[i], pRankTakenN[i] = d.rankTakenSum, d.rankTakenN
			pRankAssistsMax[i], pRankAssistsN[i] = d.rankAssistsMax, d.rankAssistsN
			pRankDurMax[i], pRankDurN[i] = d.rankDurationMax, d.rankDurationN
		}
		if _, err := tx.Exec(ctx, `INSERT INTO account_patch_rollup(
 platform_id, puuid, queue_id, patch,
 games, wins, complete_games,
 kills_sum, kills_n, deaths_sum, deaths_n, assists_sum, assists_n,
 dpm_sum, dpm_n, tpm_sum, tpm_n, gpm_sum, gpm_n, hpm_sum, hpm_n,
 earliest_match, latest_match,
 radar_damage_score, radar_damage_raw, radar_damage_n,
 radar_taken_score, radar_taken_raw, radar_taken_n,
 radar_part_score, radar_part_raw, radar_part_n,
 radar_gold_score, radar_gold_raw, radar_gold_n,
 radar_heal_score, radar_heal_raw, radar_heal_n,
 radar_ctrl_score, radar_ctrl_raw, radar_ctrl_n,
 rank_games, rank_wins, rank_damage_sum, rank_damage_n,
 rank_taken_sum, rank_taken_n, rank_assists_max, rank_assists_n,
 rank_duration_max, rank_duration_n, updated_at
) SELECT
 t.platform_id, t.puuid, t.queue_id, t.patch,
 t.games, t.wins, t.complete_games,
 t.kills_sum, t.kills_n, t.deaths_sum, t.deaths_n, t.assists_sum, t.assists_n,
 t.dpm_sum, t.dpm_n, t.tpm_sum, t.tpm_n, t.gpm_sum, t.gpm_n, t.hpm_sum, t.hpm_n,
 t.earliest_match, t.latest_match,
 t.radar_damage_score, t.radar_damage_raw, t.radar_damage_n,
 t.radar_taken_score, t.radar_taken_raw, t.radar_taken_n,
 t.radar_part_score, t.radar_part_raw, t.radar_part_n,
 t.radar_gold_score, t.radar_gold_raw, t.radar_gold_n,
 t.radar_heal_score, t.radar_heal_raw, t.radar_heal_n,
 t.radar_ctrl_score, t.radar_ctrl_raw, t.radar_ctrl_n,
 t.rank_games, t.rank_wins, t.rank_damage_sum, t.rank_damage_n,
 t.rank_taken_sum, t.rank_taken_n, t.rank_assists_max, t.rank_assists_n,
 t.rank_duration_max, t.rank_duration_n, now()
FROM unnest(
 $1::text[], $2::text[], $3::int[], $4::text[],
 $5::bigint[], $6::bigint[], $7::bigint[],
 $8::double precision[], $9::bigint[], $10::double precision[], $11::bigint[], $12::double precision[], $13::bigint[],
 $14::double precision[], $15::bigint[], $16::double precision[], $17::bigint[], $18::double precision[], $19::bigint[], $20::double precision[], $21::bigint[],
 $22::timestamptz[], $23::timestamptz[],
 $24::double precision[], $25::double precision[], $26::bigint[],
 $27::double precision[], $28::double precision[], $29::bigint[],
 $30::double precision[], $31::double precision[], $32::bigint[],
 $33::double precision[], $34::double precision[], $35::bigint[],
 $36::double precision[], $37::double precision[], $38::bigint[],
 $39::double precision[], $40::double precision[], $41::bigint[],
 $42::bigint[], $43::bigint[], $44::bigint[], $45::bigint[],
 $46::bigint[], $47::bigint[], $48::int[], $49::bigint[],
 $50::int[], $51::bigint[]
) AS t(
 platform_id, puuid, queue_id, patch,
 games, wins, complete_games,
 kills_sum, kills_n, deaths_sum, deaths_n, assists_sum, assists_n,
 dpm_sum, dpm_n, tpm_sum, tpm_n, gpm_sum, gpm_n, hpm_sum, hpm_n,
 earliest_match, latest_match,
 radar_damage_score, radar_damage_raw, radar_damage_n,
 radar_taken_score, radar_taken_raw, radar_taken_n,
 radar_part_score, radar_part_raw, radar_part_n,
 radar_gold_score, radar_gold_raw, radar_gold_n,
 radar_heal_score, radar_heal_raw, radar_heal_n,
 radar_ctrl_score, radar_ctrl_raw, radar_ctrl_n,
 rank_games, rank_wins, rank_damage_sum, rank_damage_n,
 rank_taken_sum, rank_taken_n, rank_assists_max, rank_assists_n,
 rank_duration_max, rank_duration_n
)
ON CONFLICT (platform_id, puuid, queue_id, patch) DO UPDATE SET
 games = account_patch_rollup.games + EXCLUDED.games,
 wins = account_patch_rollup.wins + EXCLUDED.wins,
 complete_games = account_patch_rollup.complete_games + EXCLUDED.complete_games,
 kills_sum = account_patch_rollup.kills_sum + EXCLUDED.kills_sum,
 kills_n = account_patch_rollup.kills_n + EXCLUDED.kills_n,
 deaths_sum = account_patch_rollup.deaths_sum + EXCLUDED.deaths_sum,
 deaths_n = account_patch_rollup.deaths_n + EXCLUDED.deaths_n,
 assists_sum = account_patch_rollup.assists_sum + EXCLUDED.assists_sum,
 assists_n = account_patch_rollup.assists_n + EXCLUDED.assists_n,
 dpm_sum = account_patch_rollup.dpm_sum + EXCLUDED.dpm_sum,
 dpm_n = account_patch_rollup.dpm_n + EXCLUDED.dpm_n,
 tpm_sum = account_patch_rollup.tpm_sum + EXCLUDED.tpm_sum,
 tpm_n = account_patch_rollup.tpm_n + EXCLUDED.tpm_n,
 gpm_sum = account_patch_rollup.gpm_sum + EXCLUDED.gpm_sum,
 gpm_n = account_patch_rollup.gpm_n + EXCLUDED.gpm_n,
 hpm_sum = account_patch_rollup.hpm_sum + EXCLUDED.hpm_sum,
 hpm_n = account_patch_rollup.hpm_n + EXCLUDED.hpm_n,
 earliest_match = LEAST(account_patch_rollup.earliest_match, EXCLUDED.earliest_match),
 latest_match = GREATEST(account_patch_rollup.latest_match, EXCLUDED.latest_match),
 radar_damage_score = account_patch_rollup.radar_damage_score + EXCLUDED.radar_damage_score,
 radar_damage_raw = account_patch_rollup.radar_damage_raw + EXCLUDED.radar_damage_raw,
 radar_damage_n = account_patch_rollup.radar_damage_n + EXCLUDED.radar_damage_n,
 radar_taken_score = account_patch_rollup.radar_taken_score + EXCLUDED.radar_taken_score,
 radar_taken_raw = account_patch_rollup.radar_taken_raw + EXCLUDED.radar_taken_raw,
 radar_taken_n = account_patch_rollup.radar_taken_n + EXCLUDED.radar_taken_n,
 radar_part_score = account_patch_rollup.radar_part_score + EXCLUDED.radar_part_score,
 radar_part_raw = account_patch_rollup.radar_part_raw + EXCLUDED.radar_part_raw,
 radar_part_n = account_patch_rollup.radar_part_n + EXCLUDED.radar_part_n,
 radar_gold_score = account_patch_rollup.radar_gold_score + EXCLUDED.radar_gold_score,
 radar_gold_raw = account_patch_rollup.radar_gold_raw + EXCLUDED.radar_gold_raw,
 radar_gold_n = account_patch_rollup.radar_gold_n + EXCLUDED.radar_gold_n,
 radar_heal_score = account_patch_rollup.radar_heal_score + EXCLUDED.radar_heal_score,
 radar_heal_raw = account_patch_rollup.radar_heal_raw + EXCLUDED.radar_heal_raw,
 radar_heal_n = account_patch_rollup.radar_heal_n + EXCLUDED.radar_heal_n,
 radar_ctrl_score = account_patch_rollup.radar_ctrl_score + EXCLUDED.radar_ctrl_score,
 radar_ctrl_raw = account_patch_rollup.radar_ctrl_raw + EXCLUDED.radar_ctrl_raw,
 radar_ctrl_n = account_patch_rollup.radar_ctrl_n + EXCLUDED.radar_ctrl_n,
 rank_games = account_patch_rollup.rank_games + EXCLUDED.rank_games,
 rank_wins = account_patch_rollup.rank_wins + EXCLUDED.rank_wins,
 rank_damage_sum = account_patch_rollup.rank_damage_sum + EXCLUDED.rank_damage_sum,
 rank_damage_n = account_patch_rollup.rank_damage_n + EXCLUDED.rank_damage_n,
 rank_taken_sum = account_patch_rollup.rank_taken_sum + EXCLUDED.rank_taken_sum,
 rank_taken_n = account_patch_rollup.rank_taken_n + EXCLUDED.rank_taken_n,
 rank_assists_max = GREATEST(account_patch_rollup.rank_assists_max, EXCLUDED.rank_assists_max),
 rank_assists_n = account_patch_rollup.rank_assists_n + EXCLUDED.rank_assists_n,
 rank_duration_max = GREATEST(account_patch_rollup.rank_duration_max, EXCLUDED.rank_duration_max),
 rank_duration_n = account_patch_rollup.rank_duration_n + EXCLUDED.rank_duration_n,
 updated_at = now()`,
			pPlatform, pPuuid, pQueue, pPatch,
			pGames, pWins, pComplete,
			pKillsSum, pKillsN, pDeathsSum, pDeathsN, pAssistsSum, pAssistsN,
			pDpmSum, pDpmN, pTpmSum, pTpmN, pGpmSum, pGpmN, pHpmSum, pHpmN,
			pEarliest, pLatest,
			pRScore[0], pRRaw[0], pRN[0],
			pRScore[1], pRRaw[1], pRN[1],
			pRScore[2], pRRaw[2], pRN[2],
			pRScore[3], pRRaw[3], pRN[3],
			pRScore[4], pRRaw[4], pRN[4],
			pRScore[5], pRRaw[5], pRN[5],
			pRankGames, pRankWins, pRankDmgSum, pRankDmgN,
			pRankTakenSum, pRankTakenN, pRankAssistsMax, pRankAssistsN,
			pRankDurMax, pRankDurN); err != nil {
			return err
		}
	}

	cKeys := make([]champKey, 0, len(champDeltas))
	for k := range champDeltas {
		cKeys = append(cKeys, k)
	}
	sort.Slice(cKeys, func(i, j int) bool {
		if cKeys[i].platform != cKeys[j].platform {
			return cKeys[i].platform < cKeys[j].platform
		}
		if cKeys[i].puuid != cKeys[j].puuid {
			return cKeys[i].puuid < cKeys[j].puuid
		}
		if cKeys[i].queue != cKeys[j].queue {
			return cKeys[i].queue < cKeys[j].queue
		}
		if cKeys[i].patch != cKeys[j].patch {
			return cKeys[i].patch < cKeys[j].patch
		}
		return cKeys[i].champion < cKeys[j].champion
	})
	if n := len(cKeys); n > 0 {
		cPlatform := make([]string, n)
		cPuuid := make([]string, n)
		cQueue := make([]int32, n)
		cPatch := make([]string, n)
		cChamp := make([]int32, n)
		cGames := make([]int64, n)
		cWins := make([]int64, n)
		cDecided := make([]int64, n)
		cLatest := make([]time.Time, n)
		cRankGames := make([]int64, n)
		for i, k := range cKeys {
			d := champDeltas[k]
			cPlatform[i], cPuuid[i], cQueue[i], cPatch[i], cChamp[i] = d.platform, d.puuid, int32(d.queue), d.patch, int32(d.champion)
			cGames[i], cWins[i], cDecided[i], cLatest[i], cRankGames[i] = d.games, d.wins, d.decided, d.latest, d.rankGames
		}
		if _, err := tx.Exec(ctx, `INSERT INTO account_champion_rollup(
 platform_id, puuid, queue_id, patch, champion_id,
 games, wins, decided_games, latest_match, rank_games
) SELECT
 t.platform_id, t.puuid, t.queue_id, t.patch, t.champion_id,
 t.games, t.wins, t.decided_games, t.latest_match, t.rank_games
FROM unnest(
 $1::text[], $2::text[], $3::int[], $4::text[], $5::int[],
 $6::bigint[], $7::bigint[], $8::bigint[], $9::timestamptz[], $10::bigint[]
) AS t(platform_id, puuid, queue_id, patch, champion_id, games, wins, decided_games, latest_match, rank_games)
ON CONFLICT (platform_id, puuid, queue_id, patch, champion_id) DO UPDATE SET
 games = account_champion_rollup.games + EXCLUDED.games,
 wins = account_champion_rollup.wins + EXCLUDED.wins,
 decided_games = account_champion_rollup.decided_games + EXCLUDED.decided_games,
 latest_match = GREATEST(account_champion_rollup.latest_match, EXCLUDED.latest_match),
 rank_games = account_champion_rollup.rank_games + EXCLUDED.rank_games`,
			cPlatform, cPuuid, cQueue, cPatch, cChamp,
			cGames, cWins, cDecided, cLatest, cRankGames); err != nil {
			return err
		}
	}
	return nil
}

// refreshRollupsForMatch recomputes exact rollup slices for any bound accounts
// touched by a merged/updated match.
func refreshRollupsForMatch(ctx context.Context, tx pgx.Tx, platform string, queue int, patch string, puuids []string) error {
	if len(puuids) == 0 {
		return nil
	}
	rows, err := tx.Query(ctx, `SELECT DISTINCT a.puuid FROM user_game_accounts a
 JOIN account_rollup_state s ON s.platform_id=a.platform_id AND s.puuid=a.puuid
 WHERE a.platform_id=$1 AND a.puuid=ANY($2::text[]) ORDER BY a.puuid`, platform, puuids)
	if err != nil {
		return err
	}
	var targets []string
	for rows.Next() {
		var pu string
		if err = rows.Scan(&pu); err != nil {
			rows.Close()
			return err
		}
		targets = append(targets, pu)
	}
	if err = rows.Err(); err != nil {
		rows.Close()
		return err
	}
	rows.Close()
	for _, pu := range targets {
		if _, err = tx.Exec(ctx, `SELECT refresh_account_patch_rollup($1,$2,$3,$4)`, platform, pu, queue, patch); err != nil {
			return err
		}
	}
	if err = invalidateAccountSnapshotsTx(ctx, tx, platform, targets, ""); err != nil {
		return err
	}
	return nil
}

func (s *Store) refreshRollupsForAccount(ctx context.Context, platform, puuid string) error {
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	rows, err := tx.Query(ctx, `SELECT DISTINCT m.queue_id, m.patch
 FROM match_participants p JOIN matches m ON m.game_id=p.game_id
 WHERE p.puuid=$2 AND m.platform_id=$1 AND m.schema_version=2`, platform, puuid)
	if err != nil {
		return err
	}
	type qp struct {
		queue int
		patch string
	}
	var slices []qp
	for rows.Next() {
		var item qp
		if err = rows.Scan(&item.queue, &item.patch); err != nil {
			rows.Close()
			return err
		}
		slices = append(slices, item)
	}
	if err = rows.Err(); err != nil {
		rows.Close()
		return err
	}
	rows.Close()
	for _, item := range slices {
		if _, err = tx.Exec(ctx, `SELECT refresh_account_patch_rollup($1,$2,$3,$4)`, platform, puuid, item.queue, item.patch); err != nil {
			return err
		}
	}
	if _, err = tx.Exec(ctx, `INSERT INTO account_rollup_state(platform_id,puuid,synced_at) VALUES($1,$2,now())
 ON CONFLICT(platform_id,puuid) DO UPDATE SET synced_at=now()`, platform, puuid); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (s *Store) accountRollupReady(ctx context.Context, platform, puuid string) (bool, error) {
	var ok bool
	err := s.Pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM account_rollup_state WHERE platform_id=$1 AND puuid=$2)`, platform, puuid).Scan(&ok)
	return ok, err
}

// BackfillPayloadArchive losslessly compresses legacy match_participants.payload
// rows into match_payload_archive, verifies gunzip equality, and clears legacy
// TOAST columns so hot scans stay in shared_buffers.
func (s *Store) BackfillPayloadArchive(ctx context.Context, clearLegacy bool) (archived int, bytesRaw int64, bytesGz int64, err error) {
	rows, err := s.Pool.Query(ctx, `SELECT DISTINCT p.game_id
 FROM match_participants p
 LEFT JOIN match_payload_archive a ON a.game_id=p.game_id
 WHERE p.payload IS NOT NULL AND a.game_id IS NULL
 ORDER BY p.game_id`)
	if err != nil {
		return 0, 0, 0, err
	}
	var ids []string
	for rows.Next() {
		var id string
		if err = rows.Scan(&id); err != nil {
			rows.Close()
			return 0, 0, 0, err
		}
		ids = append(ids, id)
	}
	if err = rows.Err(); err != nil {
		rows.Close()
		return 0, 0, 0, err
	}
	rows.Close()

	for _, id := range ids {
		var raw []byte
		err = s.Pool.QueryRow(ctx, `SELECT COALESCE(jsonb_agg(p.payload ORDER BY p.puuid),'[]'::jsonb)
 FROM match_participants p WHERE p.game_id=$1 AND p.payload IS NOT NULL`, id).Scan(&raw)
		if err != nil {
			return archived, bytesRaw, bytesGz, err
		}
		gz, err := gzipCompressBytes(raw)
		if err != nil {
			return archived, bytesRaw, bytesGz, err
		}
		// Verify lossless round-trip before persisting and clearing TOAST.
		check, err := decodeParticipantsArchiveRaw(gz)
		if err != nil || !bytes.Equal(check, raw) {
			return archived, bytesRaw, bytesGz, errors.New("archive round-trip verification failed for " + id)
		}
		tx, err := s.Pool.Begin(ctx)
		if err != nil {
			return archived, bytesRaw, bytesGz, err
		}
		if _, err = tx.Exec(ctx, `INSERT INTO match_payload_archive(game_id, participants_gz, updated_at)
 VALUES($1,$2,now()) ON CONFLICT(game_id) DO NOTHING`, id, gz); err != nil {
			tx.Rollback(ctx)
			return archived, bytesRaw, bytesGz, err
		}
		if clearLegacy {
			if _, err = tx.Exec(ctx, `UPDATE match_participants SET payload=NULL WHERE game_id=$1`, id); err != nil {
				tx.Rollback(ctx)
				return archived, bytesRaw, bytesGz, err
			}
		}
		if err = tx.Commit(ctx); err != nil {
			return archived, bytesRaw, bytesGz, err
		}
		archived++
		bytesRaw += int64(len(raw))
		bytesGz += int64(len(gz))
	}
	return archived, bytesRaw, bytesGz, nil
}
