package backend

import (
	"errors"
	"testing"
	"time"
)

func TestFriendObservationFreshness(t *testing.T) {
	now := time.Now().UTC()
	latest := now.Add(-10 * time.Second)
	for _, tc := range []struct {
		at   time.Time
		want error
	}{
		{now, nil}, {now.Add(59 * time.Second), nil}, {now.Add(61 * time.Second), ErrInvalid},
		{now.Add(-31 * time.Minute), ErrInvalid}, {latest, ErrConflict}, {latest.Add(-time.Microsecond), ErrConflict},
	} {
		if e := validateFriendObservation(tc.at, now, &latest); !errors.Is(e, tc.want) {
			t.Fatalf("at=%s got=%v want=%v", tc.at, e, tc.want)
		}
	}
}
