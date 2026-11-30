package backend

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"sort"
)

const CompactSyncBatchFormat = "fields-v1"

var errCompactTooLarge = errors.New("sync batch too large")
var errCompactInvalid = errors.New("invalid compact sync batch")

type compactSyncBatch struct {
	Layouts [][]string        `json:"layouts"`
	Matches []json.RawMessage `json:"matches"`
}

func compactJSON(data []byte, target any) error {
	d := json.NewDecoder(bytes.NewReader(data))
	d.UseNumber()
	d.DisallowUnknownFields()
	if err := d.Decode(target); err != nil {
		return err
	}
	if d.Decode(new(any)) != io.EOF {
		return errCompactInvalid
	}
	return nil
}

// EncodeCompactSyncBatch preserves JSON number tokens and all match fields.
// The caller must advertise fields-v1 with X-Haidou-Batch-Format.
func EncodeCompactSyncBatch(plain []byte) ([]byte, string, error) {
	if len(plain) > maxSyncBatchBytes {
		return nil, "", errCompactTooLarge
	}
	var source struct {
		Matches []json.RawMessage `json:"matches"`
	}
	if err := compactJSON(plain, &source); err != nil {
		return nil, "", err
	}
	c := compactSyncBatch{Layouts: make([][]string, 0), Matches: source.Matches}
	if err := c.transform(false); err != nil {
		return nil, "", err
	}
	b, err := json.Marshal(c)
	if err != nil {
		return nil, "", err
	}
	return EncodeSyncBatch(b)
}

// DecodeCompactSyncBatch accepts decompressed fields-v1 JSON. Both input and
// reconstructed JSON are bounded independently, including dictionary expansion.
func DecodeCompactSyncBatch(data []byte) ([]byte, error) {
	if len(data) > maxSyncBatchBytes {
		return nil, errCompactTooLarge
	}
	var c compactSyncBatch
	if err := compactJSON(data, &c); err != nil {
		return nil, err
	}
	if len(c.Layouts) > 1024 {
		return nil, errCompactInvalid
	}
	for _, keys := range c.Layouts {
		if len(keys) > 1024 {
			return nil, errCompactInvalid
		}
		seen := make(map[string]bool, len(keys))
		for _, k := range keys {
			if len(k) > 1024 || seen[k] {
				return nil, errCompactInvalid
			}
			seen[k] = true
		}
	}
	if err := c.transform(true); err != nil {
		return nil, err
	}
	out, err := json.Marshal(struct {
		Matches []json.RawMessage `json:"matches"`
	}{c.Matches})
	if len(out) > maxSyncBatchBytes {
		return nil, errCompactTooLarge
	}
	return out, err
}

func (c *compactSyncBatch) transform(decode bool) error {
	if len(c.Matches) < 1 || len(c.Matches) > 10 {
		return errCompactInvalid
	}
	budget := 0
	for i, raw := range c.Matches {
		var match map[string]json.RawMessage
		if err := compactJSON(raw, &match); err != nil || match == nil {
			return errCompactInvalid
		}
		if p, ok := match["participants"]; ok && !bytes.Equal(bytes.TrimSpace(p), []byte("null")) {
			var participants []map[string]json.RawMessage
			if err := compactJSON(p, &participants); err != nil {
				return errCompactInvalid
			}
			for _, participant := range participants {
				if participant == nil {
					return errCompactInvalid
				}
				if detail, ok := participant["details"]; ok {
					b, err := c.object(detail, true, decode)
					if err != nil {
						return err
					}
					budget += len(b)
					if budget > maxSyncBatchBytes {
						return errCompactTooLarge
					}
					participant["details"] = b
				}
			}
			b, err := json.Marshal(participants)
			if err != nil {
				return err
			}
			match["participants"] = b
		}
		b, err := json.Marshal(match)
		if err != nil {
			return err
		}
		c.Matches[i] = b
	}
	return nil
}

func (c *compactSyncBatch) object(raw json.RawMessage, recurse, decode bool) (json.RawMessage, error) {
	if bytes.Equal(bytes.TrimSpace(raw), []byte("null")) {
		return raw, nil
	}
	var obj map[string]json.RawMessage
	if decode {
		var packed struct {
			S *int              `json:"s"`
			V []json.RawMessage `json:"v"`
		}
		if err := compactJSON(raw, &packed); err != nil || packed.S == nil || *packed.S < 0 || *packed.S >= len(c.Layouts) || packed.V == nil {
			return nil, errCompactInvalid
		}
		keys := c.Layouts[*packed.S]
		if len(keys) != len(packed.V) {
			return nil, errCompactInvalid
		}
		size := 2
		obj = make(map[string]json.RawMessage, len(keys))
		for i, k := range keys {
			encoded, _ := json.Marshal(k)
			size += len(encoded) + len(packed.V[i]) + 2
			if size > maxSyncBatchBytes {
				return nil, errCompactTooLarge
			}
			obj[k] = packed.V[i]
		}
	} else {
		if err := compactJSON(raw, &obj); err != nil || obj == nil || len(obj) > 1024 {
			return nil, errCompactInvalid
		}
	}
	if recurse {
		for _, k := range []string{"challenges", "missions"} {
			if v, ok := obj[k]; ok && len(bytes.TrimSpace(v)) > 0 && bytes.TrimSpace(v)[0] == '{' {
				b, err := c.object(v, false, decode)
				if err != nil {
					return nil, err
				}
				obj[k] = b
			}
		}
	}
	if decode {
		return json.Marshal(obj)
	}
	keys := make([]string, 0, len(obj))
	for k := range obj {
		if len(k) > 1024 {
			return nil, errCompactInvalid
		}
		keys = append(keys, k)
	}
	sort.Strings(keys)
	index := -1
	for i, existing := range c.Layouts {
		if len(existing) != len(keys) {
			continue
		}
		equal := true
		for j, k := range keys {
			if existing[j] != k {
				equal = false
				break
			}
		}
		if equal {
			index = i
			break
		}
	}
	if index < 0 {
		if len(c.Layouts) >= 1024 {
			return nil, errCompactInvalid
		}
		index = len(c.Layouts)
		c.Layouts = append(c.Layouts, keys)
	}
	values := make([]json.RawMessage, len(keys))
	for i, k := range keys {
		values[i] = obj[k]
	}
	return json.Marshal(struct {
		S int               `json:"s"`
		V []json.RawMessage `json:"v"`
	}{index, values})
}
