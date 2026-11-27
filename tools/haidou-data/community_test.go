package haidoudata

import (
	"context"
	"net/http"
	"testing"
)

func TestCommunityCountsAndInheritedBuildPatch(t *testing.T) {
	p := Provenance{GamePatch: "16.23", SourceID: "community.augments"}
	rows, e := ParseCommunityAugments([]byte(`{"14":{"1001":{"games":100,"wins":53,"win_rate":0.53,"low_sample":true}}}`), p)
	if e != nil || rows["14"][0].WinRate != 53 || rows["14"][0].Games != 100 || rows["14"][0].PickRate != nil {
		t.Fatalf("%+v %v", rows, e)
	}
	if _, e = ParseCommunityAugments([]byte(`{"14":{"1001":{"games":10,"wins":20,"win_rate":0.5}}}`), p); e == nil {
		t.Fatal("accepted impossible counts")
	}
	meta := CommunityMeta{}
	meta.Components.Core.ReusedFrom.Patch = "16.22"
	meta.Components.Core.HeroOverrides = map[string]struct {
		Patch string `json:"patch"`
	}{"517": {Patch: "16.23"}}
	builds, e := ParseCommunityBuilds([]byte(`{"14":[{"games":100,"wins":53,"items":["3084","2502","3083"],"pick":0.1,"win":0.53}],"517":[{"games":100,"wins":53,"items":["3084","2502","3083"],"pick":0.1,"win":0.53}]}`), p, meta)
	if e != nil || builds["14"][0].Provenance.GamePatch != "16.22" || builds["517"][0].Provenance.GamePatch != "16.23" {
		t.Fatalf("%+v %v", builds, e)
	}
}
func TestManifestRejectsHashMismatch(t *testing.T) {
	if e := VerifyFile([]byte(`{}`), ManifestFile{SHA256: "0000000000000000000000000000000000000000000000000000000000000000", Size: 2}); e == nil {
		t.Fatal("accepted wrong digest")
	}
	if e := VerifyFile([]byte(`{}`), ManifestFile{SHA256: hash([]byte(`{}`)), Size: 2}); e != nil {
		t.Fatal(e)
	}
}

func TestVerifiedFetchFallsBackWhenMutableBytesDiffer(t *testing.T) {
	f := testFetcher(t, func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/main" {
			w.Write([]byte(`{"changed":true}`))
			return
		}
		w.Write([]byte(`{}`))
	})
	b, src, e := FetchVerified(context.Background(), f, f.TestBaseURL+"/main", f.TestBaseURL+"/pinned", ManifestFile{SHA256: hash([]byte(`{}`)), Size: 2})
	if e != nil || string(b) != "{}" || src.URL != f.TestBaseURL+"/pinned" {
		t.Fatalf("%s %+v %v", b, src, e)
	}
}
