# Equipment mode labels and augment acquisition paths

## Scope

- Remove Classic Mayhem from equipment navigation and hide records available only
  in that mode, including under All. Preserve archived raw source lists.
- Replace the generic shared-mode label with actual mode names. Keep per-mode
  item IDs, stats and recipes separate. Void Immolation and Wooglet's Witchcap
  display 斗魂 / 海斗; the Mayhem Spatula displays 海斗版 · 斗魂 / 海斗 because
  Arena has its own item ID. Do not relabel shared equipment as exclusive.
- Group Mayhem augment rewards/upgrades before ordinary equipment. Exclusivity
  filtering still means exclusive availability, not all augment-granted items.
- Carry the versioned augment ID, name, icon and rarity into equipment metadata.
  Render a three-step acquisition path: obtain the augment, satisfy its equipment
  or quest conditions, obtain the reward or upgraded equipment.
- Move the full item effects below this path for augment equipment, retaining a
  compact required-augment label immediately under the item header.
- Do not display Mayhem quest conditions/ingredient IDs in the Arena view.

## Evidence

Current client item lists contain `223069` and `228002` in Arena and Mayhem;
Spatula has `994403` in Mayhem and `224403` in Arena. The equipment family label
describes availability of the named item; it does not merge these records.

Official notes also establish that these items are not unique to Mayhem:

- Arena's 26.9 additions include Quest: Void Immolation:
  https://www.leagueoflegends.com/en-us/news/game-updates/league-of-legends-patch-26-9-notes/
- Arena's 14.17 fixes include Golden Spatula and Quest: Wooglet's Witchcap:
  https://www.leagueoflegends.com/en-us/news/game-updates/patch-14-17-notes/

The Mayhem acquisition descriptions come from the selected patch's active
augment archive, not from Arena descriptions. Current examples:

| Equipment | Required Mayhem augment | Condition |
| --- | --- | --- |
| 虚空献祭 | 艾卡西亚的陷落 (1361) | 日炎圣盾 + 璀璨回响 |
| 金铲铲 | 海牛阿福的勇士 (1154) | 参与击杀 18 次 |
| 沃格勒特的巫师帽 | 沃格勒特的巫师帽 (1156) | 灭世者的死亡之帽 + 中娅沙漏 |
| 无尽之刃（升级） | 升级：无尽之刃 (1336) | 持有无尽之刃 |

## Validation and release

- Regression first failed on the Classic mode navigation entry and missing
  augment icon metadata, then passed after the implementation.
- `test-item-modes.py`: 6 tests pass, including pinned/offline mode builds.
- `test-item-history.cjs`: 406 historical source/recipe checks plus UI navigation,
  mode-specific scope, required augment names/icons, recipe ingredients and
  Arena isolation pass. Includes mobile and large-text workbench checks.
- `test-item-startup.cjs` and `test-version-audit.cjs`: pass.
- Offline rebuild: 82 verified mode patches, 238 earlier patches without mode
  inference. All 334 historical augment reward/upgrade references have a local
  image and valid rarity; 27 mode payloads changed.
- Live Chromium check: all 22 current Mayhem reward/upgrade paths have the correct
  augment ID/name and a decoded image, Classic is absent, precise scope labels
  match, no page exceptions and no 390px horizontal overflow.
- Deployed `/opt/lol/releases/item-quest-20261128`: 31 changed static files,
  preflight hashes checked, rollback copies retained, temporary upload key revoked.
  No backend, database, user account or match data changes.

See `item-quest-live-20261128.json` and `item-quest-path-20261128.png` for live evidence.
