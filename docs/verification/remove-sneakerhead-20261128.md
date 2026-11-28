# Remove Sneakerhead from the catalogue

The owner explicitly requested removing 王中王，靴中靴. The augment browser now
omits the stable key `quest_sneakerhead` from current and historical catalogue
views. Equipment browsing omits its reward 嘉文一世之靴 (`1111`), including all-mode
searches and recipe nodes. The mode builder no longer publishes its reward link.

This is a requested presentation exclusion, not a fabricated release-date claim.
Raw versioned client archives and previously recorded match data remain intact.

Validation:

- Regression initially reproduced the unwanted catalogue card.
- Equipment history browser regression passes (406 source/recipe checks).
- Augment browser passes: 27 source patches remain complete, displayed catalogue
  has 311 historical identities and 237 current entries after this exclusion.
- Mode builder tests: 6 pass; offline mode rebuild succeeds.
- Live browser verifies missing current/historical augment search results,
  missing all-mode reward search results and preserved Void Immolation path.
- Static deployment `/opt/lol/releases/remove-sneakerhead-20261128`: 31 changed
  files, preflight hash checks, rollback backup and revoked temporary upload key.
  No backend, account or database changes.
