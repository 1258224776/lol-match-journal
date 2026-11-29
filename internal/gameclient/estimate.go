package gameclient

import (
	"context"
	"errors"
	"time"

	"lol.local/arena/internal/backend"
)

// CountEstimate describes an observed boundary of the currently readable source,
// not a lifetime game count. It must never decide scan termination or checkpoints.
type CountEstimate struct {
	Total int
	Known bool
	Calls int
}

// EstimateCount is optional and uses the normal identity, pacing and response
// bounds on every read. Callers skip it when a completed checkpoint is available.
func (c *Client) EstimateCount(ctx context.Context, expected backend.Identity) (CountEstimate, error) {
	return estimateCount(ctx, func(ctx context.Context, index int) (Page, error) {
		return c.Page(ctx, expected, index, 1, 2400)
	}, 20*time.Second, 32)
}

func estimateCount(parent context.Context, fetch func(context.Context, int) (Page, error), timeout time.Duration, maxCalls int) (estimate CountEstimate, err error) {
	const maxIndex = 100000
	unknown := errors.New("source count estimate unavailable")
	ctx, cancel := context.WithTimeout(parent, timeout)
	defer cancel()
	defer func() {
		// Parent cancellation is a sync cancellation. Only this optional
		// estimate's own deadline and ordinary source failures are swallowed.
		if parent.Err() != nil {
			err = parent.Err()
		}
		if err == nil {
			return
		}
		estimate.Total, estimate.Known = 0, false
		if !errors.Is(err, ErrIdentityChanged) && !errors.Is(err, ErrIdentity) &&
			!errors.Is(err, ErrPlatform) && !errors.Is(err, ErrInGame) &&
			!errors.Is(err, context.Canceled) && parent.Err() == nil {
			err = nil
		}
	}()
	observed := map[int]string{}
	positions := map[string]int{}
	probe := func(index int) (bool, error) {
		if ctx.Err() != nil {
			return false, ctx.Err()
		}
		if index < 0 || index > maxIndex || estimate.Calls >= maxCalls {
			return false, unknown
		}
		estimate.Calls++
		page, readErr := fetch(ctx, index)
		if readErr != nil {
			return false, readErr
		}
		if ctx.Err() != nil {
			return false, ctx.Err()
		}
		if page.RawCount < 0 || page.RawCount > 1 || len(page.Games) != page.RawCount {
			return false, unknown
		}
		id := ""
		if page.RawCount == 1 {
			id = page.Games[0].RawGameID
			if !backend.ValidRawGameID(id) {
				return false, unknown
			}
			if previous, found := positions[id]; found && previous != index {
				return false, unknown // Source ignored offsets or repeated a row.
			}
			positions[id] = index
		}
		if previous, found := observed[index]; found && previous != id {
			return false, unknown // History changed during the estimate.
		}
		for previous, previousID := range observed {
			if id != "" && previous < index && previousID == "" || id == "" && previous > index && previousID != "" {
				return false, unknown // An observed hole breaks binary search.
			}
		}
		observed[index] = id
		return id != "", nil
	}
	present, err := probe(0)
	if err != nil {
		return estimate, err
	}
	if !present {
		// Confirm an empty prefix and its immediate neighbour. This still
		// describes an observed source window, never a retention guarantee.
		for _, index := range []int{1, 0} {
			present, err = probe(index)
			if err != nil || present {
				return estimate, unknownOr(err, unknown)
			}
		}
		estimate.Known = true
		return estimate, nil
	}
	low, high := 0, 200
	for {
		present, err = probe(high)
		if err != nil {
			return estimate, err
		}
		if !present {
			break
		}
		if high == maxIndex {
			return estimate, unknown // A capped nonempty tail is not a total.
		}
		low, high = high, min(high*2, maxIndex)
	}
	// A further point catches some sparse or transient empty responses before
	// narrowing the boundary. Unobserved gaps cannot be ruled out with a bounded
	// sample; the caller must label every successful result as an estimate.
	if high < maxIndex {
		present, err = probe(min(high*2, maxIndex))
		if err != nil || present {
			return estimate, unknownOr(err, unknown)
		}
	}
	for high-low > 1 {
		middle := low + (high-low)/2
		present, err = probe(middle)
		if err != nil {
			return estimate, err
		}
		if present {
			low = middle
		} else {
			high = middle
		}
	}
	// Recheck the final positive row and the empty boundary. The latter was
	// already empty during search, so this supplies its second observation.
	present, err = probe(low)
	if err != nil || !present {
		return estimate, unknownOr(err, unknown)
	}
	present, err = probe(high)
	if err != nil || present {
		return estimate, unknownOr(err, unknown)
	}
	if high < maxIndex {
		present, err = probe(high + 1)
		if err != nil || present {
			return estimate, unknownOr(err, unknown)
		}
	}
	estimate.Total, estimate.Known = high, true
	return estimate, nil
}

func unknownOr(err, unknown error) error {
	if err != nil {
		return err
	}
	return unknown
}
