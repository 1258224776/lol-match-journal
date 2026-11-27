package probe

import (
	"context"
	"encoding/json"
	"fmt"
	"net/url"
	"strings"
	"testing"
)

func TestHistoryProbeKeepsIDsAndInspectsFields(t *testing.T) {
	saved := map[string][]byte{}
	calls := 0
	get := func(_ context.Context, path string, q url.Values) ([]byte, error) {
		switch {
		case path == currentPath:
			return []byte(`{"puuid":"account-a"}`), nil
		case path == platformPath:
			return []byte(`"HN1"`), nil
		case strings.Contains(path, "/matches"):
			calls++
			if calls == 1 {
				if q.Get("begIndex") != "0" || q.Get("endIndex") != "19" {
					t.Fatal(q)
				}
				return []byte(`{"games":{"games":[{"gameId":9007199254740993,"queueId":777,"gameVersion":"16.22.123"}]}}`), nil
			}
			if q.Get("begIndex") != "1" {
				t.Fatal("must advance by actual returned count", q)
			}
			return []byte(`{"games":{"games":[]}}`), nil
		case strings.HasSuffix(path, "/9007199254740993"):
			return []byte(`{"gameId":9007199254740993,"queueId":777,"gameVersion":"16.22.123","participants":[{"stats":{"playerAugment1":123,"totalDamageDealtToChampions":42}}]}`), nil
		}
		return nil, fmt.Errorf("unexpected endpoint")
	}
	report, err := Run(context.Background(), get, func(name string, b []byte) error { saved[name] = b; return nil }, Options{MaxPages: 3, PageSize: 20, MaxDetails: 3})
	if err != nil {
		t.Fatal(err)
	}
	if report.StopReason != "empty_page" || report.UniqueGames != 1 || report.Details != 1 || report.PlatformID != "HN1" {
		t.Fatalf("%+v", report)
	}
	if saved["detail-9007199254740993.json"] == nil {
		t.Fatal("ID precision lost")
	}
	b, _ := json.Marshal(report)
	if !strings.Contains(string(b), "playerAugment1") || strings.Contains(string(b), "account-a") {
		t.Fatal("report must show shape, not account identity")
	}
}

func TestIdentityChangeRejectsPageBeforeSaving(t *testing.T) {
	reads := 0
	saved := false
	get := func(_ context.Context, path string, _ url.Values) ([]byte, error) {
		if path == currentPath {
			reads++
			if reads >= 3 {
				return []byte(`{"puuid":"b"}`), nil
			}
			return []byte(`{"puuid":"a"}`), nil
		}
		if path == platformPath {
			return []byte(`"HN1"`), nil
		}
		return []byte(`{"games":{"games":[{"gameId":1}]}}`), nil
	}
	_, err := Run(context.Background(), get, func(string, []byte) error { saved = true; return nil }, Options{MaxPages: 2, PageSize: 20, MaxDetails: 1})
	if err == nil || !strings.Contains(err.Error(), "identity changed") || saved {
		t.Fatal("changed account data was accepted", err)
	}
}

func TestDetailMismatchNeverSaved(t *testing.T) {
	get := func(_ context.Context, path string, _ url.Values) ([]byte, error) {
		if path == currentPath {
			return []byte(`{"puuid":"a"}`), nil
		}
		if path == platformPath {
			return []byte(`"HN1"`), nil
		}
		if strings.Contains(path, "/matches") {
			return []byte(`{"games":{"games":[{"gameId":1}]}}`), nil
		}
		return []byte(`{"gameId":2}`), nil
	}
	savedDetail := false
	_, err := Run(context.Background(), get, func(name string, _ []byte) error {
		if strings.HasPrefix(name, "detail-") {
			savedDetail = true
		}
		return nil
	}, Options{MaxPages: 1, PageSize: 20, MaxDetails: 1})
	if err == nil || savedDetail {
		t.Fatal("mismatched detail accepted", err)
	}
}

func TestRepeatedPageStopsWithoutUnboundedRequests(t *testing.T) {
	calls := 0
	get := func(_ context.Context, path string, _ url.Values) ([]byte, error) {
		if path == currentPath {
			return []byte(`{"puuid":"a"}`), nil
		}
		if path == platformPath {
			return []byte(`"HN1"`), nil
		}
		calls++
		return []byte(`{"games":{"games":[{"gameId":"1"}]}}`), nil
	}
	report, err := Run(context.Background(), get, func(string, []byte) error { return nil }, Options{MaxPages: 20, PageSize: 20, MaxDetails: 0})
	if err != nil || report.StopReason != "repeated_page" || calls != 2 {
		t.Fatal(report, err, calls)
	}
}

func TestUnknownHistoryShapeIsNotEmptySuccess(t *testing.T) {
	get := func(_ context.Context, path string, _ url.Values) ([]byte, error) {
		if path == currentPath {
			return []byte(`{"puuid":"a"}`), nil
		}
		if path == platformPath {
			return nil, fmt.Errorf("unsupported")
		}
		return []byte(`{"unexpected":[]}`), nil
	}
	_, err := Run(context.Background(), get, func(string, []byte) error { return nil }, Options{MaxPages: 1, PageSize: 20})
	if err == nil {
		t.Fatal("unknown schema accepted")
	}
}

func TestPageBudgetIsNotReportedAsHistoryLimit(t *testing.T) {
	get := func(_ context.Context, path string, _ url.Values) ([]byte, error) {
		if path == currentPath {
			return []byte(`{"puuid":"a"}`), nil
		}
		if path == platformPath {
			return []byte(`"HN1"`), nil
		}
		return []byte(`{"games":{"games":[{"gameId":1}]}}`), nil
	}
	report, err := Run(context.Background(), get, func(string, []byte) error { return nil }, Options{MaxPages: 1, PageSize: 20})
	if err != nil || report.StopReason != "page_limit" {
		t.Fatal(report, err)
	}
}
