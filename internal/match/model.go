package match

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"regexp"
	"time"
)

type Upload struct {
	Version        int           `json:"version"`
	PlatformID     string        `json:"platform_id"`
	RawGameID      string        `json:"raw_game_id"`
	StartedAt      time.Time     `json:"started_at"`
	Duration       int           `json:"duration_seconds"`
	Mode           string        `json:"mode"`
	Patch          string        `json:"patch"`
	CollectorPUUID string        `json:"collector_puuid"`
	Participants   []Participant `json:"participants"`
	Timeline       []Sample      `json:"timeline"`
}
type Participant struct {
	PUUID       string    `json:"puuid"`
	ChampionID  int       `json:"champion_id"`
	Win         *bool     `json:"is_win"`
	Placement   *int      `json:"placement"`
	Kills       *int      `json:"kills"`
	Deaths      *int      `json:"deaths"`
	Assists     *int      `json:"assists"`
	Damage      *int      `json:"damage_to_champions"`
	DamageTaken *int      `json:"damage_taken"`
	Gold        *int      `json:"gold_earned"`
	Healing     *int      `json:"healing"`
	Augments    []Augment `json:"augments"`
}
type Augment struct {
	Slot int `json:"slot"`
	ID   int `json:"augment_id"`
}

// Samples describe only the collector's perspective. Unknown values stay null.
type Sample struct {
	Second int  `json:"second"`
	Gold   *int `json:"gold"`
	Level  *int `json:"level"`
	Health *int `json:"health"`
}

var platformRE = regexp.MustCompile(`^[A-Z0-9_-]{2,20}$`)
var gameRE = regexp.MustCompile(`^[0-9]{1,24}$`)
var playerRE = regexp.MustCompile(`^[A-Za-z0-9_-]{1,128}$`)

func (u Upload) GameID() string { return u.PlatformID + ":" + u.RawGameID }
func (u Upload) Validate() error {
	if u.Version != 1 {
		return fmt.Errorf("version must be 1")
	}
	if !platformRE.MatchString(u.PlatformID) || !gameRE.MatchString(u.RawGameID) {
		return fmt.Errorf("invalid platform_id or raw_game_id")
	}
	if u.StartedAt.Before(time.Date(2010, 1, 1, 0, 0, 0, 0, time.UTC)) || u.StartedAt.After(time.Now().Add(10*time.Minute)) {
		return fmt.Errorf("invalid started_at")
	}
	if u.Duration < 1 || u.Duration > 14400 || len(u.Mode) < 1 || len(u.Mode) > 64 || len(u.Patch) < 1 || len(u.Patch) > 32 {
		return fmt.Errorf("invalid match metadata")
	}
	if len(u.Participants) < 1 || len(u.Participants) > 32 || len(u.Timeline) > 2881 {
		return fmt.Errorf("invalid participant or sample count")
	}
	seen := map[string]bool{}
	for _, p := range u.Participants {
		if !playerRE.MatchString(p.PUUID) || seen[p.PUUID] || p.ChampionID < 1 || p.ChampionID > 100000 || p.Win == nil {
			return fmt.Errorf("invalid or duplicate participant")
		}
		seen[p.PUUID] = true
		for _, v := range []*int{p.Kills, p.Deaths, p.Assists, p.Damage, p.DamageTaken, p.Gold, p.Healing} {
			if v != nil && (*v < 0 || *v > 100000000) {
				return fmt.Errorf("stat outside allowed range")
			}
		}
		if p.Placement != nil && (*p.Placement < 1 || *p.Placement > 32) {
			return fmt.Errorf("invalid placement")
		}
		slots := map[int]bool{}
		ids := map[int]bool{}
		if len(p.Augments) > 8 {
			return fmt.Errorf("too many augments")
		}
		for _, a := range p.Augments {
			if a.Slot < 1 || a.Slot > 8 || a.ID < 1 || a.ID > 10000000 || slots[a.Slot] || ids[a.ID] {
				return fmt.Errorf("invalid or duplicate augment")
			}
			slots[a.Slot] = true
			ids[a.ID] = true
		}
	}
	if !seen[u.CollectorPUUID] {
		return fmt.Errorf("collector must be a participant")
	}
	last := -1
	for _, s := range u.Timeline {
		if s.Second <= last || s.Second < 0 || s.Second > u.Duration {
			return fmt.Errorf("timeline must be ordered and within match")
		}
		last = s.Second
		for _, v := range []*int{s.Gold, s.Level, s.Health} {
			if v != nil && (*v < 0 || *v > 100000000) {
				return fmt.Errorf("invalid sample")
			}
		}
	}
	return nil
}
func Hash(v any) string {
	b, _ := json.Marshal(v)
	h := sha256.Sum256(b)
	return hex.EncodeToString(h[:])
}
func (u Upload) MetadataHash() string {
	return Hash(struct {
		Platform, ID, Started, Mode, Patch string
		Duration                           int
	}{u.PlatformID, u.RawGameID, u.StartedAt.UTC().Format(time.RFC3339Nano), u.Mode, u.Patch, u.Duration})
}
