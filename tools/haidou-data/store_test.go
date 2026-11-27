package haidoudata

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"testing"
)

func TestSnapshotImmutableAndFailureKeepsIndex(t *testing.T) {
	out := t.TempDir()
	b := &Bundle{Schema: Schema, GeneratedAt: "2026-11-27T01:00:00Z", GamePatch: "16.23", Official: Official{StatDate: "2026-11-26"}}
	first, e := Publish(out, b)
	if e != nil {
		t.Fatal(e)
	}
	before, _ := os.ReadFile(filepath.Join(out, "index.json"))
	_, e = Refresh(context.Background(), out, func(context.Context) (*Bundle, error) { return nil, errors.New("upstream failed") })
	if e == nil {
		t.Fatal("missing failure")
	}
	after, _ := os.ReadFile(filepath.Join(out, "index.json"))
	if string(after) != string(before) {
		t.Fatal("failure replaced good index")
	}
	b.GeneratedAt = "2026-11-28T01:00:00Z"
	second, e := Publish(out, b)
	if e != nil {
		t.Fatal(e)
	}
	if len(second.History) != 1 || second.History[0] != first.Current {
		t.Fatalf("missing history %+v", second)
	}
	if _, e = os.Stat(filepath.Join(out, filepath.FromSlash(first.Current.File))); e != nil {
		t.Fatal("lost immutable snapshot")
	}
}

func TestDroppedChampionResponseCannotReplaceGoodSnapshot(t *testing.T) {
	out := t.TempDir()
	good := &Bundle{Schema: Schema, GeneratedAt: "2026-11-27T01:00:00Z"}
	if _, e := Publish(out, good); e != nil {
		t.Fatal(e)
	}
	before, _ := os.ReadFile(filepath.Join(out, "index.json"))
	for _, raw := range [][]byte{wrapODP(map[string]string{"dtstatdate": "20261126"}), wrapDetail(map[string]string{"dtstatdate": "20261126"})} {
		_, e := Refresh(context.Background(), out, func(context.Context) (*Bundle, error) {
			_, err := ParseChampionDetail(raw, 14, Provenance{})
			if err != nil {
				return nil, err
			}
			return &Bundle{Schema: Schema, GeneratedAt: "2026-11-28T01:00:00Z"}, nil
		})
		if e == nil {
			t.Fatal("published structurally empty champion response")
		}
		after, _ := os.ReadFile(filepath.Join(out, "index.json"))
		if string(after) != string(before) {
			t.Fatal("malformed detail replaced current index")
		}
	}
}
