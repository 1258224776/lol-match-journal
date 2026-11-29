package backend

// NormalizeSettlementSource projects reviewed settlement fields and then runs
// the same complete validation as a wire upload. Sources must follow the current
// participant order. Normalize clones all retained nested values before success;
// no trusted/normalized flag is stored on the mutable result.
func (u *MatchUpload) NormalizeSettlementSource(match map[string]any, players []map[string]any) error {
	if match == nil || len(players) != len(u.Participants) || len(players) < 1 || len(players) > 10 {
		return ErrInvalid
	}
	for _, player := range players {
		if player == nil {
			return ErrInvalid
		}
	}
	u.DetailVersion = SettlementDetailVersion
	u.Details = settlementProjection(match, matchDetailFields)
	for i := range u.Participants {
		u.Participants[i].DetailVersion = SettlementDetailVersion
		u.Participants[i].Details = settlementProjection(players[i], participantDetailFields)
	}
	return u.Normalize()
}

// These temporary maps are never exposed as normalized data. Leaving nested
// values attached only until Normalize avoids cloning and validating them twice.
func settlementProjection(source map[string]any, fields map[string]byte) map[string]any {
	out := make(map[string]any, len(fields))
	for key := range fields {
		out[key] = source[key]
	}
	return out
}
