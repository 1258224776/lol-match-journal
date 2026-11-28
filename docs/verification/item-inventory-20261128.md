# Equipment catalogue: player inventory and quest rewards

## Problem and correction

The client mode `itemLists` are force-load lists. They include real equipment,
turret/minion mechanics, skill buttons and retired records. Membership alone was
incorrectly treated as proof that players could obtain an item. Rank 7 also sent
quest reward equipment to the starting/special category.

The catalogue now requires a visible, purchasable item or positive evidence of
another acquisition path: an active quest reward, an obtainable transformation,
a selectable rune granting the named item, or an explicit inventory consumable.
Raw source records and raw mode membership remain intact for reproducibility.
Missing evidence is not a claim that a record never existed in the game.

- Exclude Recall/disabled Recall, turret and minion mechanics, Gangplank upgrade
  buttons, and inactive shop records from player equipment results and links.
- Put Void Immolation (`223069`) in finished equipment, show its quest reward
  acquisition and connect Sunfire Aegis (`3068`) and Hollow Radiance (`6664`).
- Put Jarvan I's Boots (`1111`) in finished quest equipment and connect six boots.
- Retain Guardian starters, consumables, rune grants, transformations and the
  existing augment-upgraded items. Rename the starting filter to 起始 / 消耗.
- Resolve rune grants from each version's selectable rune tree and its localized
  description; an archived or reused rune ID is not sufficient. This excludes
  Minion Dematerializer in 26.23 while retaining Triple Tonic's three elixirs.
- Keep the large library title, compact equipment cards and split recipe workbench.

## Sources and limits

- Riot 26.3 notes explicitly describe Void Immolation's conversion:
  https://www.leagueoflegends.com/en-us/news/game-updates/patch-26-3-notes/
- Riot 26.6 notes distinguish recall effects and fix Ornn erroneously seeing
  Void Immolation in his passive shop:
  https://www.leagueoflegends.com/en-us/news/game-updates/league-of-legends-patch-26-6-notes/
- Version-specific Data Dragon item and selectable rune snapshots; current runes:
  https://ddragon.leagueoflegends.com/cdn/16.23.1/data/zh_CN/runesReforged.json
- Versioned client mode lists and active augment records are preserved with hashes
  in `web/ui/item-history/modes/`. Each of 82 verified mode snapshots now also pins
  its item and rune source URL/hash. Earlier patches without mode evidence remain
  unverified; no current mode membership is projected backwards.

The game data version 16.23.1 is displayed as 26.23, following the project's client
version convention. No universal shop availability is inferred from a mode's raw
loading list or from an old recipe alone.

## Validation

- A failing browser regression first reproduced internal item `1500` in Mayhem.
- `python scripts/test-item-modes.py`: 6 tests passed, including selectable rune
  matching, reused IDs, source mode isolation and offline fixture behavior.
- `node scripts/test-item-history.cjs`: passed, including all 406 source snapshots,
  recipe references, Void Immolation/Jarvan quests, excluded internals, historical
  views, mode variants, responsive workbench and large text.
- `node scripts/test-item-startup.cjs`: passed with internal-item exclusion.
- `node scripts/test-game-atlas.cjs` and `node scripts/test-version-audit.cjs`: passed.
- Online mode rebuild and offline reproducibility rebuild: 82 verified patches,
  238 earlier patches without mode evidence.
- Browser check against the deployed private test site: 223 Mayhem equipment,
  inventory items and upgrade views; 21 starting/consumable entries. Applying the
  attack filter gives exactly five: 愤怒合剂、帽子饮品、守护者之刃、守护者战锤、
  属性加成. Counts describe this catalogue view, not a shop item count guarantee.
- Void Immolation is selectable under finished equipment, with the reward label
  and both ingredient nodes. No browser exceptions or 390px page overflow.

## Deployment

Static release `/opt/lol/releases/item-inventory-20261128` installed 85 verified
files (82 immutable mode snapshots, mode index, equipment UI and cache-busted HTML).
Existing live file hashes were checked before replacement; previous files were
backed up and the upload key was revoked. Health, served assets and live browser
checks passed. Backend, database, accounts and match records were not modified.
