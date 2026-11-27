package backend

import (
	"net/url"
	"testing"
)

func TestPatchFilterMajorAndMinor(t *testing.T) {
	for _, patch := range []string{"", "unknown", "15.*", "16.*", "16.1", "16.10", "160.1"} {
		t.Run(patch, func(t *testing.T) {
			f := MatchFilter{UserID: "u1", AccountID: "account1", QueueID: 2400, Patch: patch, Limit: 20}
			if err := validateFilter(f); err != nil {
				t.Fatal(err)
			}
			h, repo, _ := newHTTPFixture()
			w := httpRequest(h, "GET", "/api/v2/matches?account_id=account1&patch="+url.QueryEscape(patch), "", "browser1", "", "")
			if w.Code != 200 || repo.lastFilter.Patch != patch {
				t.Fatal(w.Code, repo.lastFilter)
			}
		})
	}
	for _, patch := range []string{"16", "*", "16.%", "16._", "16.1*", "16.*.1", "16.1.1", "x.*", "1000.*"} {
		f := MatchFilter{UserID: "u1", AccountID: "account1", QueueID: 2400, Patch: patch, Limit: 20}
		if validateFilter(f) == nil {
			t.Fatalf("accepted invalid filter %q", patch)
		}
		h, repo, _ := newHTTPFixture()
		w := httpRequest(h, "GET", "/api/v2/matches?account_id=account1&patch="+url.QueryEscape(patch), "", "browser1", "", "")
		if w.Code != 400 || repo.lastFilter.UserID != "" {
			t.Fatalf("invalid %q reached store: %d", patch, w.Code)
		}
	}
}
