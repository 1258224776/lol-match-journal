// Package probe inspects local historical data without assuming a game mode schema.
package probe

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"strconv"
	"strings"

	"lol.local/arena/internal/capture"
)

const currentPath = "/lol-summoner/v1/current-summoner"
const platformPath = "/lol-platform-config/v1/namespaces/LoginDataPacket/platformId"

type Fetch func(context.Context, string, url.Values) ([]byte, error)
type Save func(string, []byte) error
type Options struct{ MaxPages, PageSize, MaxDetails int }
type Detail struct {
	GameID                string `json:"game_id"`
	Participants          int    `json:"participants"`
	ParticipantIdentities int    `json:"participant_identities"`
}
type Report struct {
	StopReason     string            `json:"stop_reason"`
	PlatformID     string            `json:"current_platform_id,omitempty"`
	Pages          int               `json:"pages"`
	UniqueGames    int               `json:"unique_games"`
	Details        int               `json:"details_saved"`
	DetailAttempts int               `json:"detail_attempts"`
	QueueIDs       map[string]int    `json:"observed_queue_ids"`
	Versions       map[string]int    `json:"observed_game_versions"`
	MatchPlatforms map[string]int    `json:"observed_match_platforms"`
	Fields         map[string]string `json:"observed_field_types"`
	DetailSamples  []Detail          `json:"detail_samples"`
	Warnings       []string          `json:"warnings"`
}

func Run(ctx context.Context, get Fetch, save Save, opt Options) (Report, error) {
	report := Report{StopReason: "page_limit", QueueIDs: map[string]int{}, Versions: map[string]int{}, MatchPlatforms: map[string]int{}, Fields: map[string]string{}}
	if opt.MaxPages < 1 || opt.MaxPages > 20 || opt.PageSize < 1 || opt.PageSize > 20 || opt.MaxDetails < 0 || opt.MaxDetails > 20 {
		return report, errors.New("probe limits: pages 1..20, page size 1..20, details 0..20")
	}
	initial, err := readIdentity(ctx, get)
	if err != nil {
		return report, err
	}
	platform, err := readPlatform(ctx, get)
	if err != nil {
		report.Warnings = append(report.Warnings, "Current platform endpoint unavailable; platform identity is unverified.")
	}
	report.PlatformID = platform
	same := func() error {
		current, e := readIdentity(ctx, get)
		if e != nil {
			return e
		}
		if current != initial {
			return errors.New("LCU identity changed; response discarded")
		}
		if platform != "" {
			now, e := readPlatform(ctx, get)
			if e != nil || now != platform {
				return errors.New("LCU platform identity changed or unavailable; response discarded")
			}
		}
		return nil
	}
	seen := map[string]bool{}
	begin := 0
	for page := 0; page < opt.MaxPages; page++ {
		if err := ctx.Err(); err != nil {
			return report, err
		}
		if err := same(); err != nil {
			return report, err
		}
		path := "/lol-match-history/v1/products/lol/" + initial + "/matches"
		// Probe an inclusive endIndex contract; the CN client may ignore these
		// parameters. A repeated page must stop rather than imply full history.
		raw, e := get(ctx, path, url.Values{"begIndex": {strconv.Itoa(begin)}, "endIndex": {strconv.Itoa(begin + opt.PageSize - 1)}})
		if e != nil {
			return report, fmt.Errorf("history request failed: %w", e)
		}
		if e = same(); e != nil {
			return report, e
		}
		clean, e := capture.Sanitize(raw)
		if e != nil {
			return report, e
		}
		if e = save(fmt.Sprintf("history-%03d.json", page), clean); e != nil {
			return report, e
		}
		entries, e := parsePage(clean)
		if e != nil {
			return report, e
		}
		report.Pages++
		if len(entries) == 0 {
			report.StopReason = "empty_page"
			break
		}
		novel := 0
		for _, entry := range entries {
			id, e := gameID(entry)
			if e != nil {
				return report, e
			}
			if seen[id] {
				continue
			}
			seen[id] = true
			novel++
			report.UniqueGames++
			report.observe(entry, "history")
			if report.DetailAttempts >= opt.MaxDetails {
				continue
			}
			if e = same(); e != nil {
				return report, e
			}
			report.DetailAttempts++
			detail, e := get(ctx, "/lol-match-history/v1/games/"+id, nil)
			if e != nil {
				report.Warnings = append(report.Warnings, "Detail unavailable for game "+id)
				continue
			}
			if e = same(); e != nil {
				return report, e
			}
			detail, e = capture.Sanitize(detail)
			if e != nil {
				return report, e
			}
			decoded, e := decode(detail)
			if e != nil {
				return report, e
			}
			obj, ok := decoded.(map[string]any)
			if !ok {
				return report, errors.New("unexpected detail schema")
			}
			returned, e := gameID(obj)
			if e != nil || returned != id {
				return report, errors.New("detail gameId mismatch; response discarded")
			}
			if e = save("detail-"+id+".json", detail); e != nil {
				return report, e
			}
			report.observe(obj, "detail")
			report.Details++
			participants, _ := obj["participants"].([]any)
			identities, _ := obj["participantIdentities"].([]any)
			report.DetailSamples = append(report.DetailSamples, Detail{id, len(participants), len(identities)})
		}
		if novel == 0 {
			report.StopReason = "repeated_page"
			break
		}
		begin += len(entries)
	}
	if err := same(); err != nil {
		return report, err
	}
	return report, nil
}

func readIdentity(ctx context.Context, get Fetch) (string, error) {
	b, e := get(ctx, currentPath, nil)
	if e != nil {
		return "", errors.New("cannot read current LCU account; log in and retry")
	}
	var account struct {
		PUUID string `json:"puuid"`
	}
	if json.Unmarshal(b, &account) != nil || !validIdentity(account.PUUID) {
		return "", errors.New("current account has no usable PUUID")
	}
	return account.PUUID, nil
}
func validIdentity(s string) bool {
	if len(s) < 1 || len(s) > 256 {
		return false
	}
	for _, c := range s {
		if !(c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' || c >= '0' && c <= '9' || c == '-' || c == '_') {
			return false
		}
	}
	return true
}
func readPlatform(ctx context.Context, get Fetch) (string, error) {
	b, e := get(ctx, platformPath, nil)
	if e != nil {
		return "", e
	}
	var value string
	if json.Unmarshal(b, &value) != nil || !validIdentity(value) || len(value) > 64 {
		return "", errors.New("platform endpoint has an unexpected shape")
	}
	return value, nil
}
func decode(b []byte) (any, error) {
	d := json.NewDecoder(bytes.NewReader(b))
	d.UseNumber()
	var v any
	err := d.Decode(&v)
	return v, err
}
func parsePage(b []byte) ([]map[string]any, error) {
	v, e := decode(b)
	if e != nil {
		return nil, e
	}
	root, ok := v.(map[string]any)
	if !ok {
		return nil, errors.New("unknown history schema: expected games.games array")
	}
	container, ok := root["games"].(map[string]any)
	if !ok {
		return nil, errors.New("unknown history schema: expected games.games array")
	}
	entries, ok := container["games"].([]any)
	if !ok {
		return nil, errors.New("unknown history schema: expected games.games array")
	}
	// A probe must remain bounded even if an endpoint ignores the requested range.
	if len(entries) > 100 {
		return nil, errors.New("history page exceeds 100 entries; inspect saved raw response")
	}
	result := make([]map[string]any, 0, len(entries))
	for _, v := range entries {
		entry, ok := v.(map[string]any)
		if !ok {
			return nil, errors.New("unexpected history entry")
		}
		result = append(result, entry)
	}
	return result, nil
}
func gameID(entry map[string]any) (string, error) {
	var id string
	switch v := entry["gameId"].(type) {
	case string:
		id = v
	case json.Number:
		id = v.String()
	}
	if !capture.ValidID(id) {
		return "", errors.New("invalid or missing historical gameId")
	}
	return id, nil
}
func (r *Report) observe(entry map[string]any, prefix string) {
	// These counts describe observations, including both list and detail responses.
	for key, dest := range map[string]map[string]int{"queueId": r.QueueIDs, "gameVersion": r.Versions, "platformId": r.MatchPlatforms} {
		var value string
		switch v := entry[key].(type) {
		case string:
			value = v
		case json.Number:
			value = v.String()
		}
		if value != "" && len(value) <= 128 {
			dest[value]++
		}
	}
	var visit func(any, string, int)
	visit = func(v any, path string, depth int) {
		if depth > 24 {
			return
		}
		switch x := v.(type) {
		case map[string]any:
			for k, value := range x {
				if len(k) <= 128 && len(r.Fields) < 4096 {
					visit(value, path+"."+k, depth+1)
				}
			}
		case []any:
			for _, value := range x {
				visit(value, path+"[]", depth+1)
			}
		default:
			kind := "null"
			switch x.(type) {
			case string:
				kind = "string"
			case json.Number:
				kind = "number"
			case bool:
				kind = "boolean"
			}
			old := r.Fields[path]
			if old == "" {
				r.Fields[path] = kind
			} else if !strings.Contains(old, kind) {
				r.Fields[path] = old + "|" + kind
			}
		}
	}
	visit(entry, prefix, 0)
}
