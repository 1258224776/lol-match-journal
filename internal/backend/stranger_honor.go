package backend

import (
	"context"
	"encoding/json"
)

// StrangerHonor uses a single database snapshot for account ownership, the
// latest roster, and every candidate. A failed roster refresh withholds awards.
func (s *Store) StrangerHonor(ctx context.Context, f MatchFilter) (json.RawMessage, error) {
	if err := validateFilter(f); err != nil {
		return nil, err
	}
	var result json.RawMessage
	err := s.Pool.QueryRow(ctx, `WITH account AS (
 SELECT id,platform_id,puuid FROM user_game_accounts WHERE user_id=$1 AND id=$2
), ready AS (
 SELECT a.* FROM account a JOIN account_friend_sync f ON f.account_id=a.id
 WHERE f.last_attempt_status='complete' AND f.last_complete_at IS NOT NULL
), shared AS (
 SELECT DISTINCT ON (peer.puuid) peer.puuid,peer.player_name AS name,peer.player_tag AS tag,
        count(*) OVER (PARTITION BY peer.puuid) AS games
 FROM ready a
 JOIN match_participants own ON own.puuid=a.puuid
 JOIN matches m ON m.game_id=own.game_id AND m.platform_id=a.platform_id
 JOIN match_participants peer ON peer.game_id=m.game_id AND peer.team_id=own.team_id AND peer.puuid<>own.puuid
 WHERE m.schema_version=2 AND m.queue_id=$3 AND COALESCE(m.duration_seconds,0)>=240 AND ($4='' OR m.patch LIKE replace($4,'*','%'))
 AND NOT EXISTS (SELECT 1 FROM account_friend_relationships r WHERE r.account_id=a.id AND r.puuid=peer.puuid)
 AND NOT EXISTS (SELECT 1 FROM account_companions c WHERE c.account_id=a.id AND c.puuid=peer.puuid AND c.is_friend)
 ORDER BY peer.puuid,m.game_created_at DESC,m.game_id DESC
), leaders AS (
 SELECT puuid,name,tag,games FROM shared WHERE games>=2 ORDER BY games DESC FETCH FIRST 1 ROW WITH TIES
)
SELECT json_build_object(
 'reason',CASE WHEN NOT EXISTS (SELECT 1 FROM ready) THEN 'friends_unavailable'
               WHEN EXISTS (SELECT 1 FROM leaders) THEN 'ranked' ELSE 'no_matches' END,
 'games',COALESCE((SELECT max(games) FROM leaders),0),
 'items',COALESCE((SELECT json_agg(l ORDER BY l.puuid) FROM leaders l),'[]'::json)
) FROM account`, f.UserID, f.AccountID, f.QueueID, f.Patch).Scan(&result)
	return result, dbError(err)
}
