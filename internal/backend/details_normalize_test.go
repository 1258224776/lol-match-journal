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

func TestSettlementNumericArraysPreserve291AndLargerSourceValues(t *testing.T) {
	for _, size := range []int{291, 1024, 3000} {
		for _, fallback := range []bool{false, true} {
			t.Run(fmt.Sprintf("size%d/fallback%t", size, fallback), func(t *testing.T) {
				numbers, values := make([]json.Number, size), make([]any, size)
				for i := range numbers {
					numbers[i] = json.Number(fmt.Sprintf("%d.000000000123", i))
					values[i] = numbers[i]
				}
				var sourceArray any = values
				if fallback {
					sourceArray = numbers
				} // Typed slices exercise JSON fallback.
				source := map[string]any{"challenges": map[string]any{"syntheticTimeline": sourceArray}}
				got, err := ParticipantDetails(source)
				if err != nil {
					t.Fatalf("bounded numeric array rejected: %v", err)
				}
				array := got["challenges"].(map[string]any)["syntheticTimeline"].([]any)
				if !reflect.DeepEqual(array, values) {
					t.Fatal("source array order or numeric precision changed")
				}
				wire, err := wireDetailNormalization(got)
				if err != nil || !reflect.DeepEqual(wire, got) {
					t.Fatal("wire upload changes the accepted detail", err)
				}
				array[size-1] = json.Number("9")
				if values[size-1] != numbers[size-1] {
					t.Fatal("retained array aliases the source")
				}
			})
		}
	}
}

func TestSparseDetailsBudgetIncludesNullableCompletion(t *testing.T) {
	for _, fallback := range []bool{false, true} {
		t.Run(fmt.Sprintf("fallback%t", fallback), func(t *testing.T) {
			array := func(size int) any {
				if fallback {
					out := make([]json.Number, size)
					for i := range out {
						out[i] = json.Number("1")
					}
					return out
				}
				out := make([]any, size)
				for i := range out {
					out[i] = json.Number("1")
				}
				return out
			}
			largest := 4096 - len(participantDetailFields) - 2
			for _, size := range []int{largest, largest + 1, 4093} {
				input := map[string]any{"challenges": map[string]any{"legendaryItemUsed": array(size)}}
				before, _ := json.Marshal(input)
				got, err := normalizeDetails(SettlementDetailVersion, input, participantDetailFields)
				if size > largest {
					if err == nil {
						t.Fatal("nullable completion escaped node budget", size)
					}
					continue
				}
				if err != nil {
					t.Fatal("final node budget boundary rejected", err)
				}
				again, err := normalizeDetails(SettlementDetailVersion, got, participantDetailFields)
				if err != nil || !reflect.DeepEqual(again, got) {
					t.Fatal("sparse completion is not idempotent", err)
				}
				after, _ := json.Marshal(input)
				if !bytes.Equal(before, after) {
					t.Fatal("completion mutated source")
				}
			}
		})
	}
}

func TestSparseDetailsByteBudgetIncludesNullableCompletion(t *testing.T) {
	for _, fallback := range []bool{false, true} {
		for _, extra := range []int{0, 1} {
			t.Run(fmt.Sprintf("fallback%t/extra%d", fallback, extra), func(t *testing.T) {
				var perks any
				if fallback {
					perks = map[string]string{}
				} else {
					perks = map[string]any{}
				}
				put := func(key, value string) {
					if fallback {
						perks.(map[string]string)[key] = value
					} else {
						perks.(map[string]any)[key] = value
					}
				}
				source := map[string]any{"perks": perks}
				for i := 0; ; i++ {
					full := make(map[string]any, len(participantDetailFields))
					for key := range participantDetailFields {
						full[key] = nil
					}
					full["perks"] = perks
					encoded, err := json.Marshal(full)
					if err != nil {
						t.Fatal(err)
					}
					remaining := maxDetailBytes + extra - len(encoded)
					if remaining == 0 {
						break
					}
					key := fmt.Sprintf("field%03d", i)
					// Each new key adds quotes, colon and optionally a comma.
					overhead := len(key) + 5
					if i > 0 {
						overhead++
					}
					n := min(1000, remaining-overhead)
					if n < 0 {
						t.Fatal("invalid byte-boundary fixture", remaining)
					}
					if remaining-overhead-n > 0 && remaining-overhead-n < 20 {
						n -= 20
					}
					put(key, strings.Repeat("x", n))
				}
				before, _ := json.Marshal(source)
				got, err := normalizeDetails(SettlementDetailVersion, source, participantDetailFields)
				if (err != nil) != (extra == 1) {
					t.Fatal("nullable fields escaped serialized byte budget", err)
				}
				if err == nil {
					encoded, _ := json.Marshal(got)
					if len(encoded) != maxDetailBytes {
						t.Fatal("wrong byte boundary", len(encoded))
					}
					again, err := normalizeDetails(SettlementDetailVersion, got, participantDetailFields)
					if err != nil || !reflect.DeepEqual(again, got) {
						t.Fatal("byte-boundary output not idempotent", err)
					}
				}
				after, _ := json.Marshal(source)
				if !bytes.Equal(before, after) {
					t.Fatal("completion mutated source")
				}
			})
		}
	}
}

func TestSettlementLargeArraysRetainGlobalDetailBudgets(t *testing.T) {
	for _, fallback := range []bool{false, true} {
		t.Run(fmt.Sprintf("fallback%t", fallback), func(t *testing.T) {
			array := func(size int, value json.Number) any {
				if fallback {
					out := make([]json.Number, size)
					for i := range out {
						out[i] = value
					}
					return out
				}
				out := make([]any, size)
				for i := range out {
					out[i] = value
				}
				return out
			}
			// Projection includes every reviewed nullable field: root + fields +
			// the numeric array itself + its members must remain <=4096 nodes.
			largest := 4096 - len(participantDetailFields) - 2
			for _, extra := range []int{0, 1} {
				source := map[string]any{"challenges": map[string]any{"syntheticTimeline": array(largest+extra, json.Number("1"))}}
				_, err := ParticipantDetails(source)
				if (err != nil) != (extra == 1) {
					t.Fatal("global node budget changed", largest+extra, err)
				}
			}
			for _, source := range []map[string]any{
				{"challenges": map[string]any{"syntheticTimeline": array(4097, json.Number("1"))}},
				{"challenges": map[string]any{"syntheticTimeline": array(1000, json.Number("0."+strings.Repeat("1", 100)))}},
				{"challenges": map[string]any{"syntheticTimeline": array(291, json.Number("1e100"))}},
				{"challenges": map[string]any{"accessToken": array(291, json.Number("1"))}},
			} {
				if _, err := ParticipantDetails(source); err == nil {
					t.Fatal("array bypassed global size, numeric, or field safety limits")
				}
			}
		})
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
			in := make(map[string]any, len(participantDetailFields))
			for key := range participantDetailFields {
				in[key] = nil
			}
			in["perks"] = stats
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
	for _, value := range []any{make([]any, 4097), map[string]any{"bad-key": 1}} {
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
		remaining := 4096 - len(participantDetailFields) - 17 + extra // root + reviewed fields + 16 arrays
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
