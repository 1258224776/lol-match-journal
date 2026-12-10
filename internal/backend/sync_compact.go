package backend

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"sort"
	"strings"
	"time"
	"unicode/utf8"
)

const CompactSyncBatchFormat = "fields-v1"
const CompactSyncBatchFormatV2 = "fields-v2"

var ErrCompactTooLarge = errors.New("sync batch too large")
var errCompactTooLarge = ErrCompactTooLarge
var errCompactInvalid = errors.New("invalid compact sync batch")

type compactSyncBatch struct {
	Layouts     [][]string        `json:"layouts"`
	Matches     []json.RawMessage `json:"matches"`
	layoutIndex map[string]int
}

func compactJSON(data []byte, target any) error {
	d := json.NewDecoder(bytes.NewReader(data))
	d.UseNumber()
	d.DisallowUnknownFields()
	if err := d.Decode(target); err != nil {
		return err
	}
	if d.Decode(new(any)) != io.EOF {
		return errCompactInvalid
	}
	return nil
}

// EncodeCompactSyncBatch preserves JSON number tokens and all match fields.
// The caller must advertise fields-v1 with X-Haidou-Batch-Format.
func EncodeCompactSyncBatch(plain []byte) ([]byte, string, error) {
	return encodeCompactSyncBatchLimit(plain, 10)
}

// EncodeCompactSyncBatchV2 supports up to 25 matches per compact gzipped batch
// within the same 2 MiB wire/expanded bounds when negotiated with the server.
func EncodeCompactSyncBatchV2(plain []byte) ([]byte, string, error) {
	return encodeCompactSyncBatchLimit(plain, 25)
}

func compactExpandedLimit(maxMatches int) int {
	if maxMatches > 10 {
		return maxSyncBatchBytesV2
	}
	return maxSyncBatchBytes
}

func encodeCompactSyncBatchLimit(plain []byte, maxMatches int) ([]byte, string, error) {
	if len(plain) > compactExpandedLimit(maxMatches) {
		return nil, "", errCompactTooLarge
	}
	var source struct {
		Matches []json.RawMessage `json:"matches"`
	}
	if err := compactJSON(plain, &source); err != nil {
		return nil, "", err
	}
	c := compactSyncBatch{
		Layouts:     make([][]string, 0, 8),
		Matches:     source.Matches,
		layoutIndex: make(map[string]int, 8),
	}
	if err := c.transform(false, maxMatches); err != nil {
		return nil, "", err
	}
	b, err := json.Marshal(c)
	if err != nil {
		return nil, "", err
	}
	if len(b) > maxSyncBatchBytes {
		return nil, "", errCompactTooLarge
	}
	return EncodeSyncBatch(b)
}

// DecodeCompactSyncBatch accepts decompressed fields-v1 JSON. Both input and
// reconstructed JSON are bounded independently, including dictionary expansion.
func DecodeCompactSyncBatch(data []byte) ([]byte, error) {
	return decodeCompactSyncBatchLimit(data, 10)
}

func DecodeCompactSyncBatchV2(data []byte) ([]byte, error) {
	return decodeCompactSyncBatchLimit(data, 25)
}

func decodeCompactSyncBatchLimit(data []byte, maxMatches int) ([]byte, error) {
	if len(data) > maxSyncBatchBytes {
		return nil, errCompactTooLarge
	}
	var c compactSyncBatch
	if err := compactJSON(data, &c); err != nil {
		return nil, err
	}
	if err := validateCompactLayouts(c.Layouts); err != nil {
		return nil, err
	}
	if err := c.transform(true, maxMatches); err != nil {
		return nil, err
	}
	out, err := json.Marshal(struct {
		Matches []json.RawMessage `json:"matches"`
	}{c.Matches})
	if len(out) > compactExpandedLimit(maxMatches) {
		return nil, errCompactTooLarge
	}
	return out, err
}

func validateCompactLayouts(layouts [][]string) error {
	if len(layouts) > 1024 {
		return errCompactInvalid
	}
	for _, keys := range layouts {
		if len(keys) > 1024 {
			return errCompactInvalid
		}
		seen := make(map[string]bool, len(keys))
		for _, k := range keys {
			if len(k) > 1024 || seen[k] {
				return errCompactInvalid
			}
			seen[k] = true
		}
	}
	return nil
}

// DecodeCompactSyncBatchInto directly decodes a fields-v1/fields-v2 compact
// batch into []MatchUpload in a single pass, eliminating the 2 MiB intermediate
// JSON re-serialization and re-parsing while enforcing identical unknown-field,
// depth, layout, number-token, and expanded-byte limits.
func DecodeCompactSyncBatchInto(data []byte, maxMatches int, out *[]MatchUpload) error {
	if len(data) > maxSyncBatchBytes {
		return errCompactTooLarge
	}
	var c compactSyncBatch
	if err := compactJSON(data, &c); err != nil {
		return err
	}
	if err := validateCompactLayouts(c.Layouts); err != nil {
		return err
	}
	if len(c.Matches) < 1 || len(c.Matches) > maxMatches {
		return errCompactInvalid
	}
	// Precompute quoted JSON key byte lengths per layout for fast budget checks.
	layoutKeyBytes := make([][]int, len(c.Layouts))
	for i, keys := range c.Layouts {
		lens := make([]int, len(keys))
		for j, k := range keys {
			encoded, _ := json.Marshal(k)
			lens[j] = len(encoded)
		}
		layoutKeyBytes[i] = lens
	}

	type compactParticipant struct {
		PUUID         string          `json:"puuid"`
		ChampionID    int             `json:"champion_id"`
		Win           *bool           `json:"is_win"`
		Kills         *int            `json:"kills"`
		Deaths        *int            `json:"deaths"`
		Assists       *int            `json:"assists"`
		Damage        *int            `json:"damage_to_champions"`
		DamageTaken   *int            `json:"damage_taken"`
		Gold          *int            `json:"gold_earned"`
		Healing       *int            `json:"healing"`
		Items         []int           `json:"items"`
		Augments      []Augment       `json:"augments"`
		DetailVersion int             `json:"detail_version"`
		Details       json.RawMessage `json:"details"`
	}
	type compactMatch struct {
		SchemaVersion   int                   `json:"schema_version"`
		PlatformID      string                `json:"platform_id"`
		RawGameID       string                `json:"raw_game_id"`
		StartedAt       time.Time             `json:"started_at"`
		DurationSeconds int                   `json:"duration_seconds"`
		QueueID         int                   `json:"queue_id"`
		GameMode        string                `json:"game_mode"`
		MapID           int                   `json:"map_id"`
		GameType        string                `json:"game_type"`
		GameVersionRaw  string                `json:"game_version_raw"`
		CollectorPUUID  string                `json:"collector_puuid"`
		Participants    []*compactParticipant `json:"participants"`
		DetailVersion   int                   `json:"detail_version"`
		Details         map[string]any        `json:"details"`
	}

	maxExpanded := compactExpandedLimit(maxMatches)
	expandedBudget := len(data)
	detailsBudget := 0
	matches := make([]MatchUpload, len(c.Matches))
	for i, rawMatch := range c.Matches {
		trimmedMatch := bytes.TrimSpace(rawMatch)
		if len(trimmedMatch) == 0 || trimmedMatch[0] != '{' {
			return errCompactInvalid
		}
		var cm compactMatch
		if err := compactJSON(trimmedMatch, &cm); err != nil {
			return errCompactInvalid
		}
		m := MatchUpload{
			SchemaVersion:   cm.SchemaVersion,
			PlatformID:      cm.PlatformID,
			RawGameID:       cm.RawGameID,
			StartedAt:       cm.StartedAt,
			DurationSeconds: cm.DurationSeconds,
			QueueID:         cm.QueueID,
			GameMode:        cm.GameMode,
			MapID:           cm.MapID,
			GameType:        cm.GameType,
			GameVersionRaw:  cm.GameVersionRaw,
			CollectorPUUID:  cm.CollectorPUUID,
			DetailVersion:   cm.DetailVersion,
			Details:         cm.Details,
		}
		if cm.Participants != nil {
			m.Participants = make([]Participant, len(cm.Participants))
			for j, cp := range cm.Participants {
				if cp == nil {
					return errCompactInvalid
				}
				var details map[string]any
				if len(cp.Details) > 0 && !bytes.Equal(bytes.TrimSpace(cp.Details), []byte("null")) {
					var objSize int
					var err error
					details, objSize, err = decodeCompactObjectDirect(cp.Details, c.Layouts, layoutKeyBytes, maxExpanded, true)
					if err != nil {
						return err
					}
					detailsBudget += objSize
					if delta := objSize - len(cp.Details); delta > 0 {
						expandedBudget += delta
					}
					if detailsBudget > maxExpanded || expandedBudget > maxExpanded {
						return errCompactTooLarge
					}
				}
				m.Participants[j] = Participant{
					PUUID:         cp.PUUID,
					ChampionID:    cp.ChampionID,
					Win:           cp.Win,
					Kills:         cp.Kills,
					Deaths:        cp.Deaths,
					Assists:       cp.Assists,
					Damage:        cp.Damage,
					DamageTaken:   cp.DamageTaken,
					Gold:          cp.Gold,
					Healing:       cp.Healing,
					Items:         cp.Items,
					Augments:      cp.Augments,
					DetailVersion: cp.DetailVersion,
					Details:       details,
				}
			}
		}
		matches[i] = m
	}
	*out = matches
	return nil
}

func decodeCompactLeafValue(trimmed []byte) (any, error) {
	if len(trimmed) == 0 {
		return nil, errCompactInvalid
	}
	switch trimmed[0] {
	case 'n':
		if bytes.Equal(trimmed, []byte("null")) {
			return nil, nil
		}
	case 't':
		if bytes.Equal(trimmed, []byte("true")) {
			return true, nil
		}
	case 'f':
		if bytes.Equal(trimmed, []byte("false")) {
			return false, nil
		}
	case '"':
		if len(trimmed) >= 2 && trimmed[len(trimmed)-1] == '"' {
			inner := trimmed[1 : len(trimmed)-1]
			if bytes.IndexByte(inner, '\\') < 0 && utf8.Valid(inner) {
				return string(inner), nil
			}
		}
		var s string
		if err := json.Unmarshal(trimmed, &s); err != nil {
			return nil, errCompactInvalid
		}
		return s, nil
	case '-', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9':
		// Fast interning for the most common Riot numeric stat tokens.
		switch string(trimmed) {
		case "0":
			return json.Number("0"), nil
		case "1":
			return json.Number("1"), nil
		case "2":
			return json.Number("2"), nil
		case "100":
			return json.Number("100"), nil
		case "200":
			return json.Number("200"), nil
		}
		return json.Number(string(trimmed)), nil
	}
	var val any
	d := json.NewDecoder(bytes.NewReader(trimmed))
	d.UseNumber()
	if err := d.Decode(&val); err != nil {
		return nil, errCompactInvalid
	}
	if d.Decode(new(any)) != io.EOF {
		return nil, errCompactInvalid
	}
	return val, nil
}

func decodeCompactObjectDirect(raw json.RawMessage, layouts [][]string, layoutKeyBytes [][]int, maxExpanded int, recurse bool) (map[string]any, int, error) {
	var packed struct {
		S *int              `json:"s"`
		V []json.RawMessage `json:"v"`
	}
	if err := compactJSON(raw, &packed); err != nil || packed.S == nil || *packed.S < 0 || *packed.S >= len(layouts) || packed.V == nil {
		return nil, 0, errCompactInvalid
	}
	keys := layouts[*packed.S]
	keyLens := layoutKeyBytes[*packed.S]
	if len(keys) != len(packed.V) {
		return nil, 0, errCompactInvalid
	}
	size := 2
	obj := make(map[string]any, len(keys))
	for i, k := range keys {
		trimmed := bytes.TrimSpace(packed.V[i])
		if recurse && (k == "challenges" || k == "missions") && len(trimmed) > 0 && trimmed[0] == '{' {
			sub, subSize, err := decodeCompactObjectDirect(trimmed, layouts, layoutKeyBytes, maxExpanded, false)
			if err != nil {
				return nil, 0, err
			}
			size += keyLens[i] + subSize + 2
			if size > maxExpanded {
				return nil, 0, errCompactTooLarge
			}
			obj[k] = sub
			continue
		}
		size += keyLens[i] + len(trimmed) + 2
		if size > maxExpanded {
			return nil, 0, errCompactTooLarge
		}
		val, err := decodeCompactLeafValue(trimmed)
		if err != nil {
			return nil, 0, err
		}
		obj[k] = val
	}
	return obj, size, nil
}

func (c *compactSyncBatch) transform(decode bool, maxMatches int) error {
	if len(c.Matches) < 1 || len(c.Matches) > maxMatches {
		return errCompactInvalid
	}
	maxBudget := compactExpandedLimit(maxMatches)
	budget := 0
	for i, raw := range c.Matches {
		var match map[string]json.RawMessage
		if err := compactJSON(raw, &match); err != nil || match == nil {
			return errCompactInvalid
		}
		if p, ok := match["participants"]; ok && !bytes.Equal(bytes.TrimSpace(p), []byte("null")) {
			var participants []map[string]json.RawMessage
			if err := compactJSON(p, &participants); err != nil {
				return errCompactInvalid
			}
			for _, participant := range participants {
				if participant == nil {
					return errCompactInvalid
				}
				if detail, ok := participant["details"]; ok {
					b, err := c.object(detail, true, decode, maxBudget)
					if err != nil {
						return err
					}
					budget += len(b)
					if budget > maxBudget {
						return errCompactTooLarge
					}
					participant["details"] = b
				}
			}
			b, err := json.Marshal(participants)
			if err != nil {
				return err
			}
			match["participants"] = b
		}
		b, err := json.Marshal(match)
		if err != nil {
			return err
		}
		c.Matches[i] = b
	}
	return nil
}

func (c *compactSyncBatch) object(raw json.RawMessage, recurse, decode bool, maxBudget int) (json.RawMessage, error) {
	if bytes.Equal(bytes.TrimSpace(raw), []byte("null")) {
		return raw, nil
	}
	var obj map[string]json.RawMessage
	if decode {
		var packed struct {
			S *int              `json:"s"`
			V []json.RawMessage `json:"v"`
		}
		if err := compactJSON(raw, &packed); err != nil || packed.S == nil || *packed.S < 0 || *packed.S >= len(c.Layouts) || packed.V == nil {
			return nil, errCompactInvalid
		}
		keys := c.Layouts[*packed.S]
		if len(keys) != len(packed.V) {
			return nil, errCompactInvalid
		}
		size := 2
		obj = make(map[string]json.RawMessage, len(keys))
		for i, k := range keys {
			encoded, _ := json.Marshal(k)
			size += len(encoded) + len(packed.V[i]) + 2
			if size > maxBudget {
				return nil, errCompactTooLarge
			}
			obj[k] = packed.V[i]
		}
	} else {
		if err := compactJSON(raw, &obj); err != nil || obj == nil || len(obj) > 1024 {
			return nil, errCompactInvalid
		}
	}
	if recurse {
		for _, k := range []string{"challenges", "missions"} {
			if v, ok := obj[k]; ok && len(bytes.TrimSpace(v)) > 0 && bytes.TrimSpace(v)[0] == '{' {
				b, err := c.object(v, false, decode, maxBudget)
				if err != nil {
					return nil, err
				}
				obj[k] = b
			}
		}
	}
	if decode {
		return json.Marshal(obj)
	}
	keys := make([]string, 0, len(obj))
	for k := range obj {
		if len(k) > 1024 {
			return nil, errCompactInvalid
		}
		keys = append(keys, k)
	}
	sort.Strings(keys)
	sig := strings.Join(keys, "\x00")
	index, found := c.layoutIndex[sig]
	if !found {
		if len(c.Layouts) >= 1024 {
			return nil, errCompactInvalid
		}
		index = len(c.Layouts)
		c.Layouts = append(c.Layouts, keys)
		if c.layoutIndex == nil {
			c.layoutIndex = make(map[string]int, 8)
		}
		c.layoutIndex[sig] = index
	}
	values := make([]json.RawMessage, len(keys))
	for i, k := range keys {
		values[i] = obj[k]
	}
	return json.Marshal(struct {
		S int               `json:"s"`
		V []json.RawMessage `json:"v"`
	}{index, values})
}
