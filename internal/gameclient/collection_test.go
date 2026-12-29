package gameclient

import (
	"context"
	"errors"
	"io"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"
)

func TestCollectionExcludesRentalAndIncompleteFields(t *testing.T) {
	raw := []byte(`[{"inventoryType":"CHAMPION","itemId":4,"owned":true,"ownershipType":"OWNED","rental":false,"f2p":false,"loyalty":false,"expirationDate":""},{"inventoryType":"CHAMPION","itemId":60001,"owned":true,"ownershipType":"OWNED","rental":false,"f2p":false,"loyalty":false,"expirationDate":""},{"inventoryType":"CHAMPION","itemId":3,"owned":true,"ownershipType":"OWNED","rental":true,"f2p":false,"loyalty":false,"expirationDate":""}]`)
	ids, err := decodeOwnedIDs(context.Background(), raw, "CHAMPION")
	if err != nil || !slices.Equal(ids, []int32{4}) {
		t.Fatal(ids, err)
	}
	if _, err := decodeOwnedIDs(context.Background(), []byte(`[{"inventoryType":"CHAMPION","itemId":4}]`), "CHAMPION"); err == nil {
		t.Fatal("partial row accepted")
	}
}

func TestCollectionExcludesClassicSkinsAndParsesAllPurchaseDateFormats(t *testing.T) {
	raw := []byte(`[
		{"inventoryType":"CHAMPION_SKIN","itemId":1001,"owned":true,"ownershipType":"OWNED","rental":false,"f2p":false,"loyalty":false,"expirationDate":"","purchaseDate":"20240512T103000.000Z"},
		{"inventoryType":"CHAMPION_SKIN","itemId":103085,"owned":true,"ownershipType":"OWNED","rental":false,"f2p":false,"loyalty":false,"expirationDate":"","purchaseDate":"2025-11-02T08:15:30.000+0000"},
		{"inventoryType":"CHAMPION_SKIN","itemId":222038,"owned":true,"ownershipType":"OWNED","rental":false,"f2p":false,"loyalty":false,"expirationDate":"","purchaseDate":1735689600000},
		{"inventoryType":"CHAMPION_SKIN","itemId":875045,"owned":true,"ownershipType":"OWNED","rental":false,"f2p":false,"loyalty":false,"expirationDate":"","purchaseDate":null},
		{"inventoryType":"CHAMPION_SKIN","itemId":245057,"owned":true,"ownershipType":"OWNED","rental":false,"f2p":false,"loyalty":false,"expirationDate":"","purchaseDate":"2099-01-01T00:00:00Z"},
		{"inventoryType":"CHAMPION_SKIN","itemId":60001001,"owned":true,"ownershipType":"OWNED","rental":false,"f2p":false,"loyalty":false,"expirationDate":"","purchaseDate":"2025-11-02T08:15:30.000+0000"},
		{"inventoryType":"CHAMPION_SKIN","itemId":60001301,"owned":true,"ownershipType":"OWNED","rental":false,"f2p":false,"loyalty":false,"expirationDate":"","purchaseDate":"2025-11-02T08:15:30.000+0000"}
	]`)
	ids, acquired, err := decodeOwnedInventory(context.Background(), raw, "CHAMPION_SKIN")
	if err != nil {
		t.Fatal(err)
	}
	wantIDs := []int32{1001, 103085, 222038, 245057, 875045}
	if !slices.Equal(ids, wantIDs) {
		t.Fatalf("classic skins must be excluded: got %v want %v", ids, wantIDs)
	}
	if acquired[1001] != time.Date(2024, 5, 12, 10, 30, 0, 0, time.UTC).Unix() {
		t.Fatalf("compact UTC date mismatch: %d", acquired[1001])
	}
	if acquired[103085] != time.Date(2025, 11, 2, 8, 15, 30, 0, time.UTC).Unix() {
		t.Fatalf("+0000 ISO date mismatch: %d", acquired[103085])
	}
	if acquired[222038] != 1735689600 {
		t.Fatalf("epoch ms date mismatch: %d", acquired[222038])
	}
	if acquired[875045] != 0 || acquired[245057] != 0 {
		t.Fatalf("null or future bogus dates should be ignored: %+v", acquired)
	}
	if _, hasClassic := acquired[60001001]; hasClassic {
		t.Fatal("classic skin timestamp leaked")
	}
}

func TestExtractChampionSkinDatesFallback(t *testing.T) {
	now := time.Date(2026, 12, 28, 12, 0, 0, 0, time.UTC)
	raw := []byte(`[
		{"skins":[
			{"id":103085,"ownership":{"owned":true,"rental":{"rented":false,"purchaseDate":1760000000000}},"chromas":[
				{"id":103086,"ownership":{"owned":true,"purchaseDate":"2026-01-15T10:00:00.000+0000"}}
			]},
			{"id":60001301,"ownership":{"owned":true,"rental":{"rented":false,"purchaseDate":1760000000000}}}
		]}
	]`)
	owned := map[int32]struct{}{103085: {}, 103086: {}, 60001301: {}}
	got := extractChampionSkinDates(raw, owned, now)
	if got[103085] != 1760000000 {
		t.Fatalf("rental.purchaseDate ms fallback failed: %+v", got)
	}
	if got[103086] != time.Date(2026, 1, 15, 10, 0, 0, 0, time.UTC).Unix() {
		t.Fatalf("chroma ownership.purchaseDate fallback failed: %+v", got)
	}
	if _, hasClassic := got[60001301]; hasClassic {
		t.Fatal("classic skin should never be enriched")
	}
}

func TestCollectionDiscardsInvalidOrCancelledInventory(t *testing.T) {
	for _, raw := range []string{"null", "[", "[] {}", "[null]", "[][]"} {
		if ids, err := decodeOwnedIDs(context.Background(), []byte(raw), "CHAMPION_SKIN"); err == nil || ids != nil {
			t.Errorf("incomplete inventory accepted: %q", raw)
		}
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if ids, err := decodeOwnedIDs(ctx, []byte("[{}]"), "CHAMPION_SKIN"); !errors.Is(err, context.Canceled) || ids != nil {
		t.Fatalf("cancelled inventory: %v %v", ids, err)
	}
}

func TestCollectionRechecksOwnerBeforeAndAfterLocalInventory(t *testing.T) {
	for _, switchedAt := range []string{"before", "during", "never"} {
		t.Run(switchedAt, func(t *testing.T) {
			c, fixture := newFixtureClient(t)
			transport := c.local.Transport
			inventoryCalls := 0
			c.local.Transport = roundTripFunc(func(req *http.Request) (*http.Response, error) {
				kind, inventory := strings.CutPrefix(req.URL.Path, "/lol-inventory/v2/inventory/")
				if !inventory {
					return transport.RoundTrip(req)
				}
				inventoryCalls++
				if switchedAt == "during" && kind == "CHAMPION_SKIN" {
					fixture.owner.Store("another-player")
				}
				return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader("[]"))}, nil
			})
			if switchedAt == "before" {
				fixture.owner.Store("another-player")
			}
			got, err := c.Collection(context.Background(), fixtureIdentity)
			if switchedAt == "never" {
				if err != nil || !got.Available || got.OwnerPUUID != fixtureIdentity.PUUID || got.PlatformID != fixtureIdentity.PlatformID || got.ChampionIDs == nil || got.SkinIDs == nil || inventoryCalls != 2 {
					t.Fatalf("verified empty inventory: %+v calls=%d err=%v", got, inventoryCalls, err)
				}
			} else if !errors.Is(err, ErrIdentityChanged) || got.Available || switchedAt == "before" && inventoryCalls != 0 {
				t.Fatalf("switched inventory: available=%v calls=%d err=%v", got.Available, inventoryCalls, err)
			}
		})
	}
}
