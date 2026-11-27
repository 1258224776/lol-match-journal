package gameclient

import (
	"slices"
	"testing"
)

func TestCollectionExcludesRentalAndIncompleteFields(t *testing.T) {
	raw := []byte(`[{"inventoryType":"CHAMPION","itemId":4,"owned":true,"ownershipType":"OWNED","rental":false,"f2p":false,"loyalty":false,"expirationDate":""},{"inventoryType":"CHAMPION","itemId":3,"owned":true,"ownershipType":"OWNED","rental":true,"f2p":false,"loyalty":false,"expirationDate":""}]`)
	ids, err := decodeOwnedIDs(raw, "CHAMPION")
	if err != nil || !slices.Equal(ids, []int32{4}) {
		t.Fatal(ids, err)
	}
	if _, err := decodeOwnedIDs([]byte(`[{"inventoryType":"CHAMPION","itemId":4}]`), "CHAMPION"); err == nil {
		t.Fatal("partial row accepted")
	}
}
