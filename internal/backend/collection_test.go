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
