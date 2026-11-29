package gameclient

import (
	"encoding/json"
	"errors"
	"lol.local/arena/internal/backend"
	"sort"
	"time"
)

// SourceError contains code-owned field names and source positions, never data
// values, account identity, credentials, request URLs or raw responses.
type SourceError struct {
	Field     string
	Rule      string
	PageStart int
	Row       int
}

func (e *SourceError) Error() string { return ErrSource.Error() + "（" + e.Field + "）" }
func (e *SourceError) Unwrap() error { return ErrSource }

func diagnosticAt(err error, row int) error {
	var source *SourceError
	if errors.As(err, &source) {
		copy := *source
		copy.Row = row
		return &copy
	}
	if errors.Is(err, ErrSource) {
		return &SourceError{Field: "record", Rule: "invalid", Row: row}
	}
	return err
}

// This slower diagnosis runs only after validation has already failed. Probing
// reviewed fields individually identifies the schema boundary without retaining
// or logging any field value. Unknown/unsafe nested keys report their parent.
func normalizationDiagnostic(u backend.MatchUpload, match map[string]any, players []map[string]any) error {
	inspect := func(source map[string]any, project func(map[string]any) (map[string]any, error)) *SourceError {
		keys := make([]string, 0, len(source))
		for key := range source {
			if backend.SafeSourceField(key) {
				keys = append(keys, key)
			}
		}
		sort.Strings(keys)
		for _, key := range keys {
			if _, err := project(map[string]any{key: source[key]}); err != nil {
				field, rule := key, "invalid"
				if key == "challenges" {
					if v, ok := source[key].(map[string]any); ok {
						// Only report code-reviewed nested names, never arbitrary source keys.
						if stat, present := v["legendaryItemUsed"]; present {
							if _, err := project(map[string]any{"challenges": map[string]any{"legendaryItemUsed": stat}}); err != nil {
								field = "challenges.legendaryItemUsed"
							}
						}
						if n, ok := v["killParticipation"].(json.Number); ok {
							f, e := n.Float64()
							if e != nil || f < 0 || f > 1 {
								field, rule = "challenges.killParticipation", "range"
							}
						}
					}
				}
				return &SourceError{Field: field, Rule: rule}
			}
		}
		return nil
	}
	if d := inspect(match, backend.MatchDetails); d != nil {
		return d
	}
	for _, p := range players {
		if d := inspect(p, backend.ParticipantDetails); d != nil {
			return d
		}
	}
	if u.DurationSeconds < 1 || u.DurationSeconds > 14400 {
		return &SourceError{Field: "gameDuration", Rule: "range"}
	}
	if u.StartedAt.Before(time.Date(2010, 1, 1, 0, 0, 0, 0, time.UTC)) || u.StartedAt.After(time.Now().Add(10*time.Minute)) {
		return &SourceError{Field: "gameCreation", Rule: "range"}
	}
	seen := map[string]bool{}
	for _, p := range u.Participants {
		if p.PUUID == "" || seen[p.PUUID] {
			return &SourceError{Field: "puuid", Rule: "identity"}
		}
		seen[p.PUUID] = true
		slots := map[int]bool{}
		for _, a := range p.Augments {
			if slots[a.Slot] {
				return &SourceError{Field: "augments", Rule: "duplicate"}
			}
			slots[a.Slot] = true
		}
	}
	if !seen[u.CollectorPUUID] {
		return &SourceError{Field: "puuid", Rule: "identity"}
	}
	return &SourceError{Field: "record", Rule: "inconsistent"}
}
