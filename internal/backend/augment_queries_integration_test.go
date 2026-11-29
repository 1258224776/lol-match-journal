package backend

import (
	"encoding/json"
	"errors"
	"fmt"
	"reflect"
	"strconv"
	"testing"
	"time"
)

func TestAugmentStatsPreservesAccountFiltersAndCounts(t *testing.T) {
	s, ctx := passwordIntegrationStore(t)
	key, err := newID()
	if err != nil {
		t.Fatal(err)
	}
	u, err := s.CreateUser(ctx, "aug_"+key[:16], "test-only")
	if err != nil {
		t.Fatal(err)
	}
	bind := func(platform, puuid string) Account {
		t.Helper()
		a, err := s.BindAccount(ctx, u.ID, Identity{PlatformID: platform, PUUID: puuid})
		if err != nil {
			t.Fatal(err)
		}
		return a
	}
	a := bind("AUG", "augment-"+key)
	other := bind("AUG", "other-"+key)
	region := bind("AUG2", a.PUUID)
	empty := bind("AUG", "empty-"+key)
	sequence := time.Now().UnixNano()
	add := func(account Account, version string, queue, champion int, win bool, own []int) {
		t.Helper()
		sequence++
		m := databaseFixture(strconv.FormatInt(sequence, 10), queue, version)
		m.PlatformID, m.CollectorPUUID = account.PlatformID, account.PUUID
		for i := range m.Participants {
			m.Participants[i].PUUID = fmt.Sprintf("aug-peer-%s-%d", key, i)
			m.Participants[i].Augments = []Augment{}
		}
		m.Participants[0].PUUID = account.PUUID
		m.Participants[0].ChampionID = champion
		m.Participants[0].Win = &win
		for i, id := range own {
			m.Participants[0].Augments = append(m.Participants[0].Augments, Augment{Slot: i + 1, ID: id})
		}
		if queue == 2400 {
			m.Participants[1].Augments = []Augment{{Slot: 1, ID: 2002}}
		}
		if _, err := s.Ingest(ctx, u.ID, account.ID, m); err != nil {
			t.Fatal(err)
		}
	}
	add(a, "16.9.1", 2400, 1, true, []int{1001, 2002})
	add(a, "16.9.2", 2400, 1, false, []int{1001, 2002})
	add(a, "16.10.1", 2400, 3, true, []int{3003})
	add(a, "15.24.1", 2400, 1, true, []int{1001})
	add(a, "", 2400, 1, true, []int{1001})
	add(a, "16.99.1", 450, 1, true, nil)
	add(other, "99.1.1", 2400, 4, true, []int{4004})
	add(region, "99.2.1", 2400, 4, true, []int{4004})
	type count struct {
		ID    int `json:"augment_id"`
		Games int `json:"games"`
		Wins  int `json:"wins"`
	}
	for _, tc := range []struct {
		name, patch, resolved, scope string
		champion, queue              int
		want                         []count
	}{
		{"personal", "16.9", "16.9", "personal", 0, 2400, []count{{1001, 2, 1}, {2002, 2, 1}}},
		{"observed", "16.9", "16.9", "observed", 0, 2400, []count{{2002, 4, 3}, {1001, 2, 1}}},
		{"peer champion", "16.9", "16.9", "observed", 2, 2400, []count{{2002, 2, 2}}},
		{"personal champion", "16.9", "16.9", "personal", 1, 2400, []count{{1001, 2, 1}, {2002, 2, 1}}},
		{"foreign champion", "16.9", "16.9", "personal", 2, 2400, []count{}},
		{"numeric latest", "", "16.10", "personal", 0, 2400, []count{{3003, 1, 1}}},
		{"major latest observed", "16.*", "16.10", "observed", 0, 2400, []count{{2002, 1, 1}, {3003, 1, 1}}},
		{"resolve before champion", "16.*", "16.10", "personal", 1, 2400, []count{}},
		{"older major", "15.*", "15.24", "personal", 0, 2400, []count{{1001, 1, 1}}},
		{"unknown", "unknown", "unknown", "personal", 0, 2400, []count{{1001, 1, 1}}},
		{"missing major", "17.*", "17.*", "observed", 0, 2400, []count{}},
		{"missing exact", "17.1", "17.1", "personal", 0, 2400, []count{}},
		{"different queue", "", "16.99", "observed", 0, 450, []count{}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := MatchFilter{UserID: u.ID, AccountID: a.ID, QueueID: tc.queue, Patch: tc.patch, Limit: 20}
			raw, err := s.AugmentStats(ctx, f, tc.champion, tc.scope)
			if err != nil {
				t.Fatal(err)
			}
			var got struct {
				Patch    string  `json:"patch"`
				Scope    string  `json:"scope"`
				Champion int     `json:"champion_id"`
				Items    []count `json:"items"`
			}
			if err := json.Unmarshal(raw, &got); err != nil {
				t.Fatal(err)
			}
			if got.Patch != tc.resolved || got.Scope != tc.scope || got.Champion != tc.champion || !reflect.DeepEqual(got.Items, tc.want) {
				t.Fatalf("unexpected scoped augment statistics: %s; want %+v", raw, tc)
			}
		})
	}
	f := MatchFilter{UserID: u.ID, AccountID: empty.ID, QueueID: 2400, Limit: 20}
	raw, err := s.AugmentStats(ctx, f, 0, "personal")
	if err != nil {
		t.Fatal(err)
	}
	var noHistory struct {
		Patch string  `json:"patch"`
		Items []count `json:"items"`
	}
	if err := json.Unmarshal(raw, &noHistory); err != nil || noHistory.Patch != "unknown" || len(noHistory.Items) != 0 {
		t.Fatal("empty account fallback", string(raw), err)
	}
	f.AccountID, f.UserID = a.ID, "foreign-user"
	if _, err := s.AugmentStats(ctx, f, 0, "observed"); !errors.Is(err, ErrNotFound) {
		t.Fatal("foreign account readable", err)
	}
}
