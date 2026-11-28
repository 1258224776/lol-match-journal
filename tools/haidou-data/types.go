// Package haidoudata downloads and normalizes public Mayhem data without credentials.
package haidoudata

const Schema = "haidou-data/v1"

type Source struct {
	URL       string `json:"url"`
	FetchedAt string `json:"fetched_at"`
	SHA256    string `json:"sha256"`
	License   string `json:"license"`
}
type Provenance struct {
	SourceID          string `json:"source_id"`
	GamePatch         string `json:"game_patch"`
	StatDate          string `json:"stat_date"`
	RequestedStatDate string `json:"requested_stat_date,omitempty"`
	Mode              string `json:"mode"`
	PatchInferred     bool   `json:"patch_inferred"`
}
type Augment struct {
	ID                 int        `json:"id"`
	Name               string     `json:"name"`
	Description        string     `json:"description"`
	Tooltip            string     `json:"tooltip"`
	UnresolvedValues   bool       `json:"unresolved_values"`
	DescriptionMissing bool       `json:"description_missing"`
	Icon               string     `json:"icon"`
	Tier               string     `json:"tier"`
	Mode               string     `json:"mode"`
	Provenance         Provenance `json:"provenance"`
}
type Champion struct {
	ID         int        `json:"id"`
	Name       string     `json:"name"`
	Title      string     `json:"title"`
	Alias      string     `json:"alias"`
	Icon       string     `json:"icon"`
	Provenance Provenance `json:"provenance"`
}
type Item struct {
	ID          int        `json:"id"`
	Name        string     `json:"name"`
	Description string     `json:"description"`
	Icon        string     `json:"icon"`
	Provenance  Provenance `json:"provenance"`
}
type Catalogue struct {
	Augments  map[string]Augment  `json:"augments"`
	Champions map[string]Champion `json:"champions"`
	Items     map[string]Item     `json:"items"`
}
type Rate struct {
	ID                int        `json:"id"`
	PickRate          float64    `json:"pick_rate"`
	WinRate           float64    `json:"win_rate"`
	Games             *int64     `json:"games"`
	Wins              *int64     `json:"wins,omitempty"`
	Rank              int        `json:"rank,omitempty"`
	RecommendedHeroes []int      `json:"recommended_heroes,omitempty"`
	Provenance        Provenance `json:"provenance"`
}

// ChampionAugment deliberately has no win-rate field: Tencent provides pick rate only.
type ChampionAugment struct {
	ID         int        `json:"id"`
	PickRate   float64    `json:"pick_rate"`
	Tier       string     `json:"tier"`
	Rating     string     `json:"rating"`
	Rank       int        `json:"rank"`
	Provenance Provenance `json:"provenance"`
}
type Build struct {
	Kind       string     `json:"kind"`
	Items      []int      `json:"items"`
	PickRate   float64    `json:"pick_rate"`
	WinRate    float64    `json:"win_rate"`
	Games      *int64     `json:"games"`
	Provenance Provenance `json:"provenance"`
}
type SkillOrder struct {
	Order      []int      `json:"order"`
	PickRate   float64    `json:"pick_rate"`
	WinRate    float64    `json:"win_rate"`
	Games      *int64     `json:"games"`
	Provenance Provenance `json:"provenance"`
}
type ChampionDetail struct {
	ID          int               `json:"id"`
	Augments    []ChampionAugment `json:"augments"`
	Builds      []Build           `json:"builds"`
	SkillOrders []SkillOrder      `json:"skill_orders"`
	Synergies   []Rate            `json:"synergies"`
	Provenance  Provenance        `json:"provenance"`
	Warnings    []string          `json:"warnings,omitempty"`
}
type Official struct {
	Source          string                    `json:"source"`
	StatDate        string                    `json:"stat_date"`
	GamePatch       string                    `json:"game_patch"`
	PatchInferred   bool                      `json:"patch_inferred"`
	Augments        []Rate                    `json:"augments"`
	Heroes          []Rate                    `json:"heroes"`
	ChampionDetails map[string]ChampionDetail `json:"champion_details"`
}
type PatchEntry struct {
	ID    string `json:"id"`
	Title string `json:"title"`
	Text  string `json:"text"`
	Icon  string `json:"icon"`
}
type PatchSection struct {
	Key        string       `json:"key"`
	Title      string       `json:"title"`
	Entries    []PatchEntry `json:"entries"`
	Provenance Provenance   `json:"provenance"`
}
type Patch struct {
	Patch        string         `json:"patch"`
	DisplayName  string         `json:"display_name"`
	ReleasedAt   string         `json:"released_at"`
	ReturnedMode string         `json:"returned_mode"`
	Sections     []PatchSection `json:"sections"`
	SourceURL    string         `json:"source_url"`
	Provenance   Provenance     `json:"provenance"`
}
type Community struct {
	Augments         []CommunityRate            `json:"augments,omitempty"`
	Matches          int64                      `json:"matches,omitempty"`
	Source           string                     `json:"source"`
	License          string                     `json:"license"`
	GamePatch        string                     `json:"game_patch"`
	Ruleset          string                     `json:"ruleset"`
	ChampionAugments map[string][]CommunityRate `json:"champion_augments"`
	Builds           map[string][]Build         `json:"builds"`
	SnapshotAt       string                     `json:"snapshot_at"`
	WindowStart      string                     `json:"window_start"`
	WindowEnd        string                     `json:"window_end"`
	GameBuilds       []string                   `json:"game_builds"`
	Regions          []string                   `json:"regions"`
	Notes            []string                   `json:"notes"`
	SourceURL        string                     `json:"source_url"`
	Commit           string                     `json:"commit"`
	Tag              string                     `json:"tag"`
	Sequence         int                        `json:"sequence"`
}
type CommunityRate struct {
	ID         int        `json:"id"`
	PickRate   *float64   `json:"pick_rate"`
	WinRate    float64    `json:"win_rate"`
	Games      int64      `json:"games"`
	Wins       int64      `json:"wins"`
	LowSample  bool       `json:"low_sample"`
	Provenance Provenance `json:"provenance"`
}
type Bundle struct {
	Schema       string            `json:"schema"`
	GeneratedAt  string            `json:"generated_at"`
	GamePatch    string            `json:"game_patch"`
	DisplayPatch string            `json:"display_patch"`
	Catalogue    Catalogue         `json:"catalogue"`
	Official     Official          `json:"official"`
	Patches      []Patch           `json:"patches"`
	Community    *Community        `json:"community,omitempty"`
	Sources      map[string]Source `json:"sources"`
	Warnings     []string          `json:"warnings"`
}
type Snapshot struct {
	File        string `json:"file"`
	SHA256      string `json:"sha256"`
	GeneratedAt string `json:"generated_at"`
	GamePatch   string `json:"game_patch"`
	StatDate    string `json:"stat_date"`
}
type Index struct {
	Schema      string     `json:"schema"`
	GeneratedAt string     `json:"generated_at"`
	Current     Snapshot   `json:"current"`
	History     []Snapshot `json:"history"`
}
