package backend

import "math"

type companionHighlights struct {
	Most           *companion `json:"most"`
	Carry          *companion `json:"carry"`
	Rough          *companion `json:"rough"`
	ConfirmedOnly  bool       `json:"confirmed_only"`
	Scope          string     `json:"scope"`
	CandidateCount int        `json:"candidate_count"`
	EligibleCount  int        `json:"eligible_count"`
	Reason         string     `json:"reason"`
	CarryTieCount  int        `json:"carry_tie_count"`
	RoughTieCount  int        `json:"rough_tie_count"`
}

func knownFriend(c *companion) bool {
	return c.Friend || c.FriendStatus == "current" || c.FriendStatus == "historical" || c.FriendStatus == "pending_absence" || c.FriendStatus == "manual"
}

func rankCompanions(companions []*companion) companionHighlights {
	h := companionHighlights{Scope: "companions", Reason: "no_companions"}
	var best, worst *companion
	var high, low float64
	for _, c := range companions {
		if c.Games == 0 {
			continue
		}
		h.CandidateCount++
		if h.Most == nil || c.Games > h.Most.Games || c.Games == h.Most.Games && (c.Last.After(h.Most.Last) || c.Last.Equal(h.Most.Last) && c.PUUID < h.Most.PUUID) {
			h.Most = c
		}
		if c.ScoreGames < 5 || c.Score == nil {
			continue
		}
		h.EligibleCount++
		score := math.Round(*c.Score*10) / 10
		if best == nil || score > high {
			best = c
			high = score
			h.CarryTieCount = 1
		} else if score == high {
			h.CarryTieCount++
		}
		if worst == nil || score < low {
			worst = c
			low = score
			h.RoughTieCount = 1
		} else if score == low {
			h.RoughTieCount++
		}
	}
	if h.CandidateCount == 0 {
		return h
	}
	if h.EligibleCount == 0 {
		h.Reason = "insufficient_samples"
		return h
	}
	if h.EligibleCount == 1 {
		h.Reason = "single_candidate"
		return h
	}
	if high == low {
		h.Reason = "tied"
		return h
	}
	h.Reason = "ranked"
	if h.CarryTieCount == 1 {
		h.Carry = best
	}
	if h.RoughTieCount == 1 {
		h.Rough = worst
	}
	return h
}
