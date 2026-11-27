-- JSONB settlement payloads are deliberately retained intact. Project only the
-- four additional radar inputs so profile reads never repeatedly detoast them.
ALTER TABLE match_participants
 ADD COLUMN kill_participation double precision,
 ADD COLUMN healing_to_teammates double precision,
 ADD COLUMN shielding_to_teammates double precision,
 ADD COLUMN crowd_control_seconds double precision;

-- jsonb_to_record expands each detail object once. The MATERIALIZED CTE holds
-- only keys and four numbers, not the large challenge/mission/settlement JSON.
WITH projected AS MATERIALIZED (
 SELECT p.game_id,p.puuid,
  CASE WHEN jsonb_typeof(d.challenges->'killParticipation')='number'
   THEN (d.challenges->>'killParticipation')::double precision ELSE NULL END AS participation,
  CASE WHEN jsonb_typeof(d."totalHealsOnTeammates")='number'
   THEN (d."totalHealsOnTeammates"#>>'{}')::double precision ELSE NULL END AS healing,
  CASE WHEN jsonb_typeof(d."totalDamageShieldedOnTeammates")='number'
   THEN (d."totalDamageShieldedOnTeammates"#>>'{}')::double precision ELSE NULL END AS shielding,
  CASE WHEN jsonb_typeof(d."timeCCingOthers")='number'
   THEN (d."timeCCingOthers"#>>'{}')::double precision ELSE NULL END AS control
 FROM match_participants p
 CROSS JOIN LATERAL jsonb_to_record(COALESCE(NULLIF(p.payload->'details','null'::jsonb),'{}'::jsonb))
  AS d(challenges jsonb,"totalHealsOnTeammates" jsonb,"totalDamageShieldedOnTeammates" jsonb,"timeCCingOthers" jsonb)
)
UPDATE match_participants p SET
 kill_participation=CASE WHEN v.participation BETWEEN 0 AND 1 THEN v.participation ELSE NULL END,
 healing_to_teammates=CASE WHEN v.healing>=0 THEN v.healing ELSE NULL END,
 shielding_to_teammates=CASE WHEN v.shielding>=0 THEN v.shielding ELSE NULL END,
 crowd_control_seconds=CASE WHEN v.control>=0 THEN v.control ELSE NULL END
FROM projected v WHERE p.game_id=v.game_id AND p.puuid=v.puuid;
