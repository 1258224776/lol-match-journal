-- The source can report one augment ID in multiple distinct slots. Retain all
-- source rows and the (game_id,puuid,slot) primary key; only ID uniqueness changes.
ALTER TABLE match_augments DROP CONSTRAINT match_augments_game_id_puuid_augment_id_key;
