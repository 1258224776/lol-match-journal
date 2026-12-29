package backend

import (
	"errors"
	"testing"
	"time"
)

func TestPrivateCollectionStorage(t *testing.T) {
	s, ctx := passwordIntegrationStore(t)
	u := passwordIntegrationUser(t, s, "inventory")
	other := passwordIntegrationUser(t, s, "inventory-other")
	id := Identity{PlatformID: "HN1", PUUID: "inventory-" + u.ID}
	acc, err := s.BindAccount(ctx, u.ID, id)
	if err != nil {
		t.Fatal(err)
	}
	c, err := s.ReadCollection(ctx, u.ID, acc.ID)
	if err != nil || c.Available {
		t.Fatal(c, err)
	}
	now := time.Now().UTC()
	snapshot := CollectionUpload{OwnerPUUID: id.PUUID, PlatformID: id.PlatformID, Collection: Collection{Available: true, ObservedAt: &now, ChampionIDs: []int32{12}, SkinIDs: []int32{12001}}}
	if err = s.SaveCollection(ctx, u.ID, acc.ID, snapshot); err != nil {
		t.Fatal(err)
	}
	c, err = s.ReadCollection(ctx, u.ID, acc.ID)
	if err != nil || !c.Available || len(c.SkinIDs) != 1 {
		t.Fatal(c, err)
	}
	if _, err = s.ReadCollection(ctx, other.ID, acc.ID); !errors.Is(err, ErrNotFound) {
		t.Fatal(err)
	}
	if err = s.SaveCollection(ctx, other.ID, acc.ID, snapshot); err == nil {
		t.Fatal("foreign write accepted")
	}
	old := now.Add(-time.Minute)
	snapshot.ObservedAt = &old
	if err = s.SaveCollection(ctx, u.ID, acc.ID, snapshot); !errors.Is(err, ErrConflict) {
		t.Fatal(err)
	}
}

func TestSkinAcquiredAtMergeAndValidation(t *testing.T) {
	obs := time.Date(2026, 12, 28, 12, 0, 0, 0, time.UTC)
	if !validSkinAcquiredAt([]int32{1001, 222038}, map[int32]int64{222038: obs.Unix() - 3600}, obs) {
		t.Fatal("valid skin_acquired_at rejected")
	}
	if validSkinAcquiredAt([]int32{1001}, map[int32]int64{222038: obs.Unix() - 3600}, obs) {
		t.Fatal("unowned skin_acquired_at accepted")
	}
	// Older syncer diff: skin 222038 is newly added on second sync -> stamped with observedUnix
	prevTs := obs.Unix() - 86400
	merged := mergeSkinAcquiredAt([]int32{1001, 222038}, nil, true, []int32{1001}, map[int32]int64{1001: prevTs}, obs.Unix())
	if merged[1001] != prevTs || merged[222038] != obs.Unix() {
		t.Fatalf("unexpected diff merge: %+v", merged)
	}
	// New syncer LCU purchaseDate overrides with exact client timestamp
	lcuTs := obs.Unix() - 7200
	merged2 := mergeSkinAcquiredAt([]int32{1001, 222038}, map[int32]int64{222038: lcuTs}, true, []int32{1001, 222038}, merged, obs.Unix()+60)
	if merged2[222038] != lcuTs || merged2[1001] != prevTs {
		t.Fatalf("unexpected lcu merge: %+v", merged2)
	}
	roundtrip := decodeSkinAcquiredJSON(encodeSkinAcquiredJSON(merged2))
	if roundtrip[222038] != lcuTs || roundtrip[1001] != prevTs {
		t.Fatalf("roundtrip mismatch: %+v", roundtrip)
	}
}
