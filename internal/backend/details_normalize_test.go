package backend

import (
	"bytes"
	"encoding/json"
	"fmt"
	"math"
	"reflect"
	"regexp"
	"strings"
	"sync"
	"testing"
)

// Keep the wire conversion used before the native-tree optimization as an
// independent oracle for JSON spelling, nulls, numeric types and size limits.
func wireDetailNormalization(in map[string]any) (map[string]any, error) {
	raw, err := json.Marshal(in)
	if err != nil || len(raw) > maxDetailBytes {
		return nil, ErrInvalid
	}
	d := json.NewDecoder(bytes.NewReader(raw))
	d.UseNumber()
	var out map[string]any
	if d.Decode(&out) != nil {
		return nil, ErrInvalid
	}
	return normalizeDetails(SettlementDetailVersion, out, participantDetailFields)
}

func TestNormalizeDetailsNativeTreeMatchesWireConversion(t *testing.T) {
	cases := []map[string]any{
		{}, {"challenges": map[string]any{"decimal": json.Number("123.456789012345"), "zero": json.Number("-0"), "exponent": json.Number("1e3"), "empty": json.Number(""), "array": []any{nil, json.Number("2.50")}}},
		{"challenges": map[string]any(nil), "perks": map[string]any{"array": []any(nil), "emptyArray": []any{}, "emptyMap": map[string]any{}}},
		{"riotIdGameName": "\"\\\b\f\t<&>中文\u2028\u2029"}, {"riotIdGameName": string([]byte{'x', 0xff})},
		{"champLevel": int32(18), "challenges": map[string]float64{"decimal": 0.75}},
		{"perks": map[string]any{"ids": []int{1, 2, 3}}},
		{"PlayerScore0": json.Number("1000000000000000")},
		{"PlayerScore0": json.Number("1000000000000001")},
		{"PlayerScore0": json.Number("01")}, {"PlayerScore0": json.Number("+1")},
		{"PlayerScore0": json.Number(" 1")}, {"PlayerScore0": json.Number("1.")},
		{"PlayerScore0": json.Number("NaN")}, {"PlayerScore0": math.Inf(1)},
		{"challenges": map[string]any{"stat": []any{true}}},
		{"perks": map[string]any{"secretField": 1}},
	}
	for i, in := range cases {
		want, wantErr := wireDetailNormalization(in)
		got, gotErr := normalizeDetails(SettlementDetailVersion, in, participantDetailFields)
		if (gotErr != nil) != (wantErr != nil) || (gotErr == nil && !reflect.DeepEqual(got, want)) {
			t.Fatalf("case %d differs from JSON conversion", i)
		}
	}
}

func TestNormalizeDetailsNativeTreeBoundsAndCopies(t *testing.T) {
	for _, escaped := range []bool{false, true} {
		for _, extra := range []int{0, 1} {
			stats := make(map[string]any)
			// Vary escaped characters while keeping the encoded object exactly
			// at the existing 64 KiB boundary, then one byte over it.
			fill := "x"
			if escaped {
				fill = "<"
			}
			for i := 0; i < 70; i++ {
				stats[fmt.Sprintf("field%03d", i)] = strings.Repeat(fill, 100)
			}
			in := map[string]any{"perks": stats}
			for i := 0; ; i++ {
				raw, _ := json.Marshal(in)
				remaining := maxDetailBytes + extra - len(raw)
				if remaining == 0 {
					break
				}
				if remaining < 20 {
					stats["field000"] = stats["field000"].(string) + strings.Repeat("x", remaining)
					continue
				}
				key := fmt.Sprintf("padding%03d", i)
				n := min(1000, remaining-len(key)-6)
				stats[key] = strings.Repeat("x", n)
			}
			_, err := normalizeDetails(1, in, participantDetailFields)
			if (err != nil) != (extra == 1) {
				t.Fatal("encoded detail size boundary changed")
			}
		}
	}
	array := []any{json.Number("0.123456789012345"), nil}
	nested := map[string]any{"values": array}
	in := map[string]any{"perks": nested}
	var wg sync.WaitGroup
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			got, err := normalizeDetails(1, in, participantDetailFields)
			if err != nil {
				t.Error("shared source rejected")
				return
			}
			got["perks"].(map[string]any)["values"].([]any)[0] = "changed"
			got["perks"].(map[string]any)["new"] = true
		}()
	}
	wg.Wait()
	if array[0] != json.Number("0.123456789012345") || len(nested) != 1 || len(in) != 1 {
		t.Fatal("normalization aliased or changed shared source")
	}
	for _, value := range []any{make([]any, 257), map[string]any{"bad-key": 1}} {
		if _, err := normalizeDetails(1, map[string]any{"perks": map[string]any{"value": value}}, participantDetailFields); err == nil {
			t.Fatal("invalid tree accepted")
		}
	}
	cycle := map[string]any{}
	cycle["cycle"] = cycle
	if _, err := normalizeDetails(1, map[string]any{"perks": cycle}, participantDetailFields); err == nil {
		t.Fatal("cyclic tree accepted")
	}
}

func TestDetailKeyGrammarMatchesReviewedPattern(t *testing.T) {
	pattern := regexp.MustCompile(`^[A-Za-z0-9_]{1,96}$`)
	for _, key := range []string{"", "a", strings.Repeat("a", 96), strings.Repeat("a", 97), "中文", "a\nb", "a\u2028b"} {
		if validDetailKey(key) != pattern.MatchString(key) {
			t.Fatal("key grammar changed")
		}
	}
	for c := 0; c < 256; c++ {
		key := "A" + string([]byte{byte(c)}) + "_9"
		if validDetailKey(key) != pattern.MatchString(key) {
			t.Fatal("key byte grammar changed")
		}
	}
	for _, key := range []string{"accessTOKEN", "PasswordValue", "Secret", "Authorization", "Encryption", "accountID", "summonerID", "PUUID", "EMAIL", "IPAddress"} {
		if !unsafeDetailKey(key) {
			t.Fatal("case-folded sensitive key accepted")
		}
	}
}

func TestNormalizeDetailsNativeAllocationBudget(t *testing.T) {
	stats := make(map[string]any, 300)
	for i := 0; i < 300; i++ {
		stats[fmt.Sprintf("syntheticSettlementCounter%03d", i)] = json.Number("1234.56789")
	}
	in := map[string]any{"challenges": stats}
	allocs := testing.AllocsPerRun(3, func() {
		if _, err := normalizeDetails(1, in, participantDetailFields); err != nil {
			t.Fatal("synthetic detail rejected")
		}
	})
	// This allows generous headroom for the cloned maps, but catches restoring
	// per-statistic JSON roundtrips/boxing or heap-allocated lowercase strings.
	if allocs > 100 {
		t.Fatalf("normalization allocation budget exceeded: %.0f", allocs)
	}
}

func TestNormalizeDetailsTreeLimitsRemainInclusive(t *testing.T) {
	for _, extra := range []int{0, 1} {
		arrays := map[string]any{}
		remaining := 4096 - 18 + extra // root + perks + 16 arrays
		for i := 0; i < 16; i++ {
			n := min(256, remaining)
			arrays[fmt.Sprintf("array%02d", i)] = make([]any, n)
			remaining -= n
		}
		if _, err := normalizeDetails(1, map[string]any{"perks": arrays}, participantDetailFields); (err != nil) != (extra == 1) {
			t.Fatal("node limit changed")
		}
		var nested any
		for i := 0; i < 7+extra; i++ {
			nested = map[string]any{"child": nested}
		}
		if _, err := normalizeDetails(1, map[string]any{"perks": nested}, participantDetailFields); (err != nil) != (extra == 1) {
			t.Fatal("depth limit changed")
		}
		wide := make(map[string]any, 512+extra)
		for i := 0; i < 512+extra; i++ {
			wide[fmt.Sprintf("field%03d", i)] = nil
		}
		if _, err := normalizeDetails(1, map[string]any{"perks": wide}, participantDetailFields); (err != nil) != (extra == 1) {
			t.Fatal("object width limit changed")
		}
	}
}

func FuzzDetailTreeCopyMatchesJSON(f *testing.F) {
	for _, seed := range []string{`null`, `{"value":0.123456789012345}`, `{"value":[true,null,"<&>\u2028\t"]}`, `{"unsafeToken":1}`, `{"a":{"b":{"c":{}}}}`} {
		f.Add(seed)
	}
	f.Fuzz(func(t *testing.T, raw string) {
		if len(raw) > 128*1024 {
			t.Skip()
		}
		d := json.NewDecoder(strings.NewReader(raw))
		d.UseNumber()
		var value any
		if d.Decode(&value) != nil {
			return
		}
		encoded, encodeErr := json.Marshal(value)
		nodes := 0
		wantValid := encodeErr == nil && len(encoded) <= maxDetailBytes && validateDetailTree(value, 0, &nodes) == nil
		walk := detailTreeCopy{}
		got, native, err := walk.copy(value, 0)
		if !native || (err == nil) != wantValid {
			t.Fatal("native JSON tree acceptance differs from wire validation")
		}
		if err == nil && (walk.bytes != len(encoded) || !reflect.DeepEqual(got, value)) {
			t.Fatal("native JSON tree size or values differ from wire conversion")
		}
	})
}

func FuzzDetailNumberSyntaxMatchesJSON(f *testing.F) {
	for _, seed := range []string{"", "0", "-0", "01", "1.25e-9", "1E+15", " 1", "NaN", "1e999", "1.", "-"} {
		f.Add(seed)
	}
	f.Fuzz(func(t *testing.T, raw string) {
		if len(raw) > maxDetailBytes {
			t.Skip()
		}
		_, err := json.Marshal(json.Number(raw))
		if raw == "" {
			raw = "0"
		}
		if validDetailNumber(raw) != (err == nil) {
			t.Fatal("number grammar differs from encoding/json")
		}
	})
}
