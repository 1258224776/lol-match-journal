package haidoudata

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
)

// Refresh holds a local update lock across fetch, validation and publication.
// Failed fetches never write the current index. A crash can leave the lock file;
// remove it only after confirming that no updater is running.
func Refresh(ctx context.Context, out string, build func(context.Context) (*Bundle, error)) (*Index, error) {
	if e := os.MkdirAll(out, 0755); e != nil {
		return nil, e
	}
	lock := filepath.Join(out, ".update.lock")
	f, e := os.OpenFile(lock, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
	if e != nil {
		return nil, fmt.Errorf("update lock: %w", e)
	}
	fmt.Fprintln(f, os.Getpid())
	f.Close()
	defer os.Remove(lock)
	b, e := build(ctx)
	if e != nil {
		return nil, e
	}
	if e = ctx.Err(); e != nil {
		return nil, e
	}
	return Publish(out, b)
}

// Publish stores immutable content and archived indices, then atomically replaces
// index.json. Caller must serialize publishers (Refresh provides that lock).
func Publish(out string, b *Bundle) (*Index, error) {
	if b == nil || b.Schema != Schema || b.GeneratedAt == "" {
		return nil, errors.New("invalid bundle")
	}
	raw, e := json.Marshal(b)
	if e != nil {
		return nil, e
	}
	digest := hash(raw)
	file := "snapshots/" + digest + ".json"
	if e = immutable(filepath.Join(out, filepath.FromSlash(file)), raw); e != nil {
		return nil, e
	}
	idx := &Index{Schema: "haidou-data-index/v1", GeneratedAt: b.GeneratedAt, Current: Snapshot{File: file, SHA256: digest, GeneratedAt: b.GeneratedAt, GamePatch: b.GamePatch, StatDate: b.Official.StatDate}, History: []Snapshot{}}
	old, e := os.ReadFile(filepath.Join(out, "index.json"))
	if e == nil {
		var prev Index
		if e = json.Unmarshal(old, &prev); e != nil {
			return nil, fmt.Errorf("existing index invalid: %w", e)
		}
		if prev.Schema != idx.Schema {
			return nil, errors.New("existing index schema mismatch")
		}
		if prev.Current.SHA256 != digest {
			idx.History = append(idx.History, prev.Current)
		}
		idx.History = append(idx.History, prev.History...)
		if e = immutable(filepath.Join(out, "indices", hash(old)+".json"), old); e != nil {
			return nil, e
		}
	} else if !os.IsNotExist(e) {
		return nil, e
	}
	data, e := json.MarshalIndent(idx, "", "  ")
	if e != nil {
		return nil, e
	}
	if e = immutable(filepath.Join(out, "indices", hash(data)+".json"), data); e != nil {
		return nil, e
	}
	if e = atomicWrite(filepath.Join(out, "index.json"), data); e != nil {
		return nil, e
	}
	return idx, nil
}
func immutable(path string, data []byte) error {
	if e := os.MkdirAll(filepath.Dir(path), 0755); e != nil {
		return e
	}
	if old, e := os.ReadFile(path); e == nil {
		if hash(old) != hash(data) {
			return errors.New("immutable content collision")
		}
		return nil
	} else if !os.IsNotExist(e) {
		return e
	}
	return atomicWrite(path, data)
}
func atomicWrite(path string, data []byte) error {
	f, e := os.CreateTemp(filepath.Dir(path), ".pending-")
	if e != nil {
		return e
	}
	name := f.Name()
	defer os.Remove(name)
	if _, e = f.Write(data); e != nil {
		f.Close()
		return e
	}
	if e = f.Sync(); e != nil {
		f.Close()
		return e
	}
	if e = f.Chmod(0644); e != nil {
		f.Close()
		return e
	}
	if e = f.Close(); e != nil {
		return e
	}
	return os.Rename(name, path)
}
