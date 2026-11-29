-- Read member statistics without fetching every teammate's settlement payload.
CREATE INDEX participants_member_ranking_idx
ON match_participants(platform_id,puuid,queue_id,game_id)
INCLUDE (is_win,damage_to_champions,damage_taken)
WHERE queue_id=2400;
