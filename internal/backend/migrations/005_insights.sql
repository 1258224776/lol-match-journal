ALTER TABLE match_participants ADD COLUMN team_id integer,
 ADD COLUMN player_name text NOT NULL DEFAULT '', ADD COLUMN player_tag text NOT NULL DEFAULT '';
WITH names AS MATERIALIZED (
 SELECT p.game_id,p.puuid,d."teamId",d."riotIdGameName",d."riotIdTagline",d."summonerName"
 FROM match_participants p CROSS JOIN LATERAL jsonb_to_record(COALESCE(NULLIF(p.payload->'details','null'::jsonb),'{}'::jsonb))
 AS d("teamId" jsonb,"riotIdGameName" text,"riotIdTagline" text,"summonerName" text)
)
UPDATE match_participants p SET team_id=CASE WHEN n."teamId" IN ('100'::jsonb,'200'::jsonb) THEN (n."teamId"#>>'{}')::integer END,
 player_name=COALESCE(n."riotIdGameName",n."summonerName",''),player_tag=COALESCE(n."riotIdTagline",'')
FROM names n WHERE p.game_id=n.game_id AND p.puuid=n.puuid;
CREATE TABLE account_companions (
 account_id text NOT NULL REFERENCES user_game_accounts(id) ON DELETE CASCADE,
 puuid text NOT NULL, is_friend boolean NOT NULL, PRIMARY KEY(account_id,puuid)
);
