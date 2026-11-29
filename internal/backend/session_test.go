package backend

import (
	"context"
	"encoding/json"
	"errors"
	"math"
	"strings"
	"testing"
)

func TestSessionRejectsInvalidWorkBeforePersistence(t *testing.T) {
	for _, work := range []SyncWorkProgress{
		{EstimatedTotal: -1}, {EstimatedTotal: 100001}, {Covered: -1}, {Covered: 100001},
		{PageTotal: -1}, {PageTotal: 201}, {PageDone: -1}, {PageTotal: 2, PageDone: 3},
		{Rate: -1}, {Rate: 100001}, {Rate: math.NaN()}, {Rate: math.Inf(1)}, {Rate: math.Inf(-1)},
		{ETASeconds: -1}, {ETASeconds: 14401}, {EstimateKind: "unsafe"},
	} {
		// No Redis connection exists: rejecting these values must precede writes.
		s := &redisSessions{}
		if err := s.UpdateJob(context.Background(), SyncJob{Work: &work}, 1); !errors.Is(err, ErrInvalid) {
			t.Fatalf("invalid session work accepted: %+v %v", work, err)
		}
	}
	if err := (&redisSessions{}).UpdateJob(context.Background(), SyncJob{WorkAt: -1}, 1); !errors.Is(err, ErrInvalid) {
		t.Fatal("negative server receipt time accepted", err)
	}
}

func TestSyncJobLegacyWorkJSONCompatibility(t *testing.T) {
	var legacy SyncJob
	if err := json.Unmarshal([]byte(`{"id":"legacy","state":"ready","uploaded":10,"scanned":20}`), &legacy); err != nil || legacy.Work != nil || legacy.WorkAt != 0 {
		t.Fatal("legacy job requires work metadata", err)
	}
	encoded, err := json.Marshal(legacy)
	if err != nil || strings.Contains(string(encoded), `"work"`) || strings.Contains(string(encoded), `"work_at_ms"`) {
		t.Fatal("absent telemetry must remain omitted", err)
	}
}
