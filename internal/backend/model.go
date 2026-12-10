package backend

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
)

type MatchUpload struct {
	SchemaVersion     int            `json:"schema_version"`
	PlatformID        string         `json:"platform_id"`
	RawGameID         string         `json:"raw_game_id"`
	StartedAt         time.Time      `json:"started_at"`
	DurationSeconds   int            `json:"duration_seconds"`
	QueueID           int            `json:"queue_id"`
	GameMode          string         `json:"game_mode"`
	MapID             int            `json:"map_id"`
	GameType          string         `json:"game_type"`
	GameVersionRaw    string         `json:"game_version_raw"`
	CollectorPUUID    string         `json:"collector_puuid"`
	Participants      []Participant  `json:"participants"`
	DetailVersion     int            `json:"detail_version"`
	Details           map[string]any `json:"details"`
	Patch             string         `json:"-"`
	ModeClass         string         `json:"-"`
	ClassifierVersion int            `json:"-"`
}
type Participant struct {
	PUUID         string         `json:"puuid"`
	ChampionID    int            `json:"champion_id"`
	Win           *bool          `json:"is_win"`
	Kills         *int           `json:"kills"`
	Deaths        *int           `json:"deaths"`
	Assists       *int           `json:"assists"`
	Damage        *int           `json:"damage_to_champions"`
	DamageTaken   *int           `json:"damage_taken"`
	Gold          *int           `json:"gold_earned"`
	Healing       *int           `json:"healing"`
	Items         []int          `json:"items"`
	Augments      []Augment      `json:"augments"`
	DetailVersion int            `json:"detail_version"`
	Details       map[string]any `json:"details"`
}
type Augment struct {
	Slot int `json:"slot"`
	ID   int `json:"augment_id"`
}
type QueueRule struct {
	ID       int    `json:"queue_id"`
	Class    string `json:"mode_class"`
	GameMode string `json:"game_mode"`
	MapID    int    `json:"map_id"`
}

var queueRules = []QueueRule{
	{2400, "hextech_aram", "KIWI", 12}, {450, "aram", "ARAM", 12}, {65, "aram", "ARAM", 12},
	{420, "rift_ranked_solo", "CLASSIC", 11}, {440, "rift_ranked_flex", "CLASSIC", 11},
	{400, "rift_normal_draft", "CLASSIC", 11}, {430, "rift_normal_blind", "CLASSIC", 11},
	{480, "rift_swiftplay", "CLASSIC", 11}, {490, "rift_quickplay", "CLASSIC", 11},
}

func SupportedQueue(id int) bool {
	for _, q := range queueRules {
		if q.ID == id {
			return true
		}
	}
	return false
}
func QueueRules() []QueueRule { return append([]QueueRule(nil), queueRules...) }
func Classify(queue int, mode string, mapID int, gameType string) (string, error) {
	if gameType != "MATCHED_GAME" {
		return "", fmt.Errorf("%w: custom/tutorial games are not enabled", ErrInvalid)
	}
	for _, q := range queueRules {
		if q.ID == queue {
			if q.GameMode != mode || q.MapID != mapID {
				return "", fmt.Errorf("%w: queue/mode/map conflict", ErrInvalid)
			}
			return q.Class, nil
		}
	}
	return "", fmt.Errorf("%w: unsupported queue; retain source for later adaptation", ErrInvalid)
}

var identityPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{1,128}$`)
var platformPattern = regexp.MustCompile(`^[A-Z0-9_-]{2,20}$`)
var rawIDPattern = regexp.MustCompile(`^[1-9][0-9]{0,23}$`)
var patchPattern = regexp.MustCompile(`^([1-9][0-9]?)\.([0-9]{1,2})(?:\.[0-9]{1,12}){1,3}$`)

func (i Identity) Validate() error {
	if !platformPattern.MatchString(i.PlatformID) || !identityPattern.MatchString(i.PUUID) || len(i.GameName) > 128 || len(i.TagLine) > 32 {
		return fmt.Errorf("%w: invalid game identity", ErrInvalid)
	}
	return nil
}
func ValidRawGameID(s string) bool { return rawIDPattern.MatchString(s) }
func NormalizePatch(raw string) string {
	m := patchPattern.FindStringSubmatch(raw)
	if m == nil {
		return "unknown"
	}
	major, _ := strconv.Atoi(m[1])
	minor, _ := strconv.Atoi(m[2])
	return fmt.Sprintf("%d.%d", major, minor)
}
func (u *MatchUpload) Normalize() error {
	return u.normalize(false)
}

func (u *MatchUpload) normalizeOwned() error {
	return u.normalize(true)
}

func (u *MatchUpload) normalize(owned bool) error {
	if u.SchemaVersion != 2 {
		return fmt.Errorf("%w: schema_version must be 2", ErrInvalid)
	}
	var detailErr error
	if owned {
		u.Details, detailErr = normalizeDetailsOwned(u.DetailVersion, u.Details, matchDetailFields)
	} else {
		u.Details, detailErr = normalizeDetails(u.DetailVersion, u.Details, matchDetailFields)
	}
	if detailErr != nil {
		return detailErr
	}
	if err := matchDetailConsistency(*u); err != nil {
		return err
	}
	if err := (Identity{PlatformID: u.PlatformID, PUUID: u.CollectorPUUID}).Validate(); err != nil {
		return err
	}
	if !ValidRawGameID(u.RawGameID) || u.StartedAt.Before(time.Date(2010, 1, 1, 0, 0, 0, 0, time.UTC)) || u.StartedAt.After(time.Now().Add(10*time.Minute)) || u.DurationSeconds < 1 || u.DurationSeconds > 14400 {
		return fmt.Errorf("%w: invalid match ID/time/duration", ErrInvalid)
	}
	if len(u.GameVersionRaw) > 64 || strings.ContainsAny(u.GameVersionRaw, "\x00\r\n") {
		return fmt.Errorf("%w: invalid raw version", ErrInvalid)
	}
	mode, err := Classify(u.QueueID, u.GameMode, u.MapID, u.GameType)
	if err != nil {
		return err
	}
	u.ModeClass = mode
	u.ClassifierVersion = 1
	u.Patch = NormalizePatch(u.GameVersionRaw)
	if len(u.Participants) < 1 || len(u.Participants) > 10 {
		return fmt.Errorf("%w: expected 1..10 participants", ErrInvalid)
	}
	seen := map[string]bool{}
	for n := range u.Participants {
		p := &u.Participants[n]
		if owned {
			p.Details, detailErr = normalizeDetailsOwned(p.DetailVersion, p.Details, participantDetailFields)
		} else {
			p.Details, detailErr = normalizeDetails(p.DetailVersion, p.Details, participantDetailFields)
		}
		if detailErr != nil {
			return detailErr
		}
		if err := participantDetailConsistency(*p); err != nil {
			return err
		}
		if !identityPattern.MatchString(p.PUUID) || seen[p.PUUID] || p.ChampionID < 1 || p.ChampionID > 100000 || p.Win == nil {
			return fmt.Errorf("%w: invalid/duplicate participant", ErrInvalid)
		}
		seen[p.PUUID] = true
		for _, v := range []*int{p.Kills, p.Deaths, p.Assists, p.Damage, p.DamageTaken, p.Gold, p.Healing} {
			if v != nil && (*v < 0 || *v > 100000000) {
				return fmt.Errorf("%w: invalid participant statistic", ErrInvalid)
			}
		}
		if p.Items != nil && len(p.Items) != 7 {
			return fmt.Errorf("%w: items must contain seven slots or null", ErrInvalid)
		}
		for _, id := range p.Items {
			if id < 0 || id > 10000000 {
				return fmt.Errorf("%w: invalid item ID", ErrInvalid)
			}
		}
		if u.QueueID != 2400 {
			if len(p.Augments) > 0 {
				return fmt.Errorf("%w: augments not supported in this queue", ErrInvalid)
			}
			p.Augments = []Augment{}
		}
		if len(p.Augments) > 6 {
			return fmt.Errorf("%w: at most six augment slots", ErrInvalid)
		}
		slots := map[int]bool{}
		for _, a := range p.Augments {
			// Source slots are unique; the source may report the same ID in
			// different slots. Retain each slot without assigning it a meaning.
			if a.Slot < 1 || a.Slot > 6 || a.ID < 1 || a.ID > 10000000 || slots[a.Slot] {
				return fmt.Errorf("%w: invalid/duplicate augment", ErrInvalid)
			}
			slots[a.Slot] = true
		}
		sort.Slice(p.Augments, func(a, b int) bool { return p.Augments[a].Slot < p.Augments[b].Slot })
	}
	if !seen[u.CollectorPUUID] {
		return fmt.Errorf("%w: collector must be a participant", ErrInvalid)
	}
	sort.Slice(u.Participants, func(i, j int) bool { return u.Participants[i].PUUID < u.Participants[j].PUUID })
	return nil
}
func (u MatchUpload) GameID() string { return u.PlatformID + ":" + u.RawGameID }
func hashJSON(v any) string {
	b, _ := json.Marshal(v)
	h := sha256.Sum256(b)
	return hex.EncodeToString(h[:])
}
func (u MatchUpload) MetadataHash() string {
	// Collector identity and player subsets differ between teammates' uploads.
	return hashJSON([]any{u.SchemaVersion, u.PlatformID, u.RawGameID, u.StartedAt.UTC(), u.DurationSeconds, u.QueueID, u.GameMode, u.MapID, u.GameType, u.GameVersionRaw})
}
func (p Participant) Complete() bool {
	return p.Win != nil && p.Kills != nil && p.Deaths != nil && p.Assists != nil && p.Damage != nil && p.DamageTaken != nil && p.Gold != nil && len(p.Items) == 7
}
func (p Participant) Fingerprint() string { return hashJSON(p) }
