package gameclient

import (
	"context"
	"errors"
	"io"
	"net/http"
	"slices"
	"strings"
	"testing"
)

func TestCollectionExcludesRentalAndIncompleteFields(t *testing.T) {
	raw := []byte(`[{"inventoryType":"CHAMPION","itemId":4,"owned":true,"ownershipType":"OWNED","rental":false,"f2p":false,"loyalty":false,"expirationDate":""},{"inventoryType":"CHAMPION","itemId":3,"owned":true,"ownershipType":"OWNED","rental":true,"f2p":false,"loyalty":false,"expirationDate":""}]`)
	ids, err := decodeOwnedIDs(context.Background(), raw, "CHAMPION")
	if err != nil || !slices.Equal(ids, []int32{4}) {
		t.Fatal(ids, err)
	}
	if _, err := decodeOwnedIDs(context.Background(), []byte(`[{"inventoryType":"CHAMPION","itemId":4}]`), "CHAMPION"); err == nil {
		t.Fatal("partial row accepted")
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
