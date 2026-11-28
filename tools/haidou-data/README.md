# haidou-data

A standalone Go library and command that retrieves public League of Legends
Mayhem (海克斯大乱斗 / 海斗) data. Standard library only; no AI service, API key,
game-client login, database or private match data is used.

Requires Go 1.22 or later. Install the command:

```sh
go install github.com/1258224776/haidou-data/cmd/haidou-data@latest
haidou-data update -out ./data-catalog -aramhex -request-timeout 90s
```

Or clone the repository and run from its directory:

```sh
git clone git@github.com:1258224776/haidou-data.git
cd haidou-data
go test ./...
go run ./cmd/haidou-data update -out .local-data
# Optional noncommercial community sample data:
go run ./cmd/haidou-data update -out .local-data -aramhex -request-timeout 90s
go build -o dist/haidou-data ./cmd/haidou-data
```

The defaults retrieve the current Tencent augment/champion/item catalogue,
overall augment and champion rankings, details for every ranked champion, and
available structured patch notes from 15.21 onward. Missing historical releases
are not synthesized. `-min-patch 16.23` limits patch-note history; `-heroes 14,36`
is an explicit partial-detail mode useful for diagnostics. These options never
request historical statistics or relabel today's data as historical data.

Requests use three workers, a shared 200 ms minimum start interval, 25 second
per-request timeouts, at most three attempts and an 8 MiB response limit. Retry
only applies to network errors, HTTP 429 and HTTP 5xx. The complete update has a
20 minute deadline. Options: `-concurrency`, `-interval`, `-request-timeout`,
`-deadline`. Interrupt cancels outstanding work. Redirects are limited to the
configured public host allowlist. No cookies or credentials are sent.
Large GitHub files can take longer than the 25 second default; the community
example uses a bounded 90 second request timeout for this reason.

## Files and recovery

### Historical augment win rates

```sh
haidou-data history -out ./data-catalog/history -request-timeout 90s
```

This explicit command opts into the noncommercial AramHex source. It discovers
canonical `patches/<patch>/normal` releases from the upstream index, pins one Git
commit, and verifies every consumed file's SHA-256 and byte length. Event rules,
pre-hotfix variants and PBE aliases are excluded. The history index is separate
from the current Tencent index. As of 2026-11-28, verified coverage is client
patches **16.19–16.23** (site labels **26.19–26.23**); earlier win-rate releases
are not invented from current statistics or pick-rate-only sources.

`history/index.json` uses schema `haidou-data-history/v1` and contains newest-first
`snapshots`, each with the normal Snapshot fields, `ruleset`, and `input_sha256`.
Each immutable bundle has `community.champion_augments` and `community.augments`:
the latter sums wins and holder counts across heroes and computes
`100 * sum(wins) / sum(games)`. It never averages hero percentages. A holder can
have multiple augments, so these counts are not distinct match counts; `matches`
is the separate number of valid matches reported by upstream. Pick rates remain
null. Names, rarities, sample windows, source commit and attribution are stored
with the same release. The `official` object is empty in these bundles.

Unchanged input manifests reuse existing snapshots; verified downloads in
`.cache/` can resume an interrupted initial import. Previously saved versions
remain available when upstream stops listing them. Failed checks leave the
previous index intact. `.update.lock` rejects concurrent writers; after a forced
process termination, verify the writer is gone before removing a stale lock.
The command has a 15-minute overall deadline and bounded request retries.

### Official announcements

Run the independent announcement monitor from the module directory:

```sh
go run ./cmd/haidou-data announcements -out .local-data/announcements
```

The initial run follows every page in the Tencent LoL website's 公告 category
and every release in its structured version directory, including combined and
lettered releases. The following runs check the news head and version directory,
page through any gap, and retain previously seen articles and releases. They
use conditional requests where Tencent supplies validators and compare
normalized metadata when it does not. A weekly pass reconciles every news
page. The newest structured release and recent maintenance articles are checked
again after six hours. Use `-full` to reconcile all news pages and recheck
archived release records older than six hours. `-concurrency`, `-interval`,
`-request-timeout` and `-deadline` also apply to this command.

The announcement output directory contains:

- `index.json` with schema `haidou-announcements/v1`, last successful
  `checked_at`, last content change `updated_at`, and newest-first `notices`.
  Each notice preserves its official title, publication date and official link.
  The optional `display_patch` comes from an official headline or an explicit
  release sentence in the article. `client_patch` and `version_key` come from
  the structured directory. When there is no matching website article, the
  directory provides the title, release date and official mobile source link.
- `patches.json`, a compact client-patch-to-display-label object with a key
  for each verified match, e.g. `{"16.23":"26.23"}`.
- `details/<sha256>.json` contains the referenced notice ID and plain-text
  sections. Version sections include nested skill-level changes and champion
  IDs supplied by Tencent. A named mode reflects the official filter. `all`
  indicates that the source supplied no more specific attribution. Standalone
  maintenance articles with accessible viewer text also have detail files.
  Other news entries open the original article.
- `index.json` field `champions[id]` contains the latest structured changes
  for that official champion ID in each available mode. Each row links to its
  own `notice_id`. Classic-mode IDs are retained as Tencent published them.
- `.cache/` holds resumable fetch state and the writer lock. Keep it with the
  archive on the updater host. HTTP clients only need the index, dictionary
  and detail files. Failed upstream checks leave the previous valid index
  readable. Linux, BSD, macOS and Windows release the lock on process exit.

Upstream directories: [Tencent LoL news](https://lol.qq.com/news/index.shtml)
and [version list](https://mlol.qt.qq.com/go/database/versionlist?zone=lol&from=h5).

### Statistics snapshots

```text
index.json                   current snapshot and previous snapshots
snapshots/<sha256>.json       immutable normalized bundle
indices/<sha256>.json         immutable historical index
.update.lock                 present only while an update holds the lock
```

A candidate must finish before `index.json` is replaced with a same-directory
atomic rename. Failed fetches or parsing leave the last good index intact. Old
snapshots and indices are retained. Consumers should verify the SHA-256 of the
snapshot's **original bytes**, validate its schema, and use `generated_at` and
per-source timestamps to show staleness. This does not create unavailable past
statistics. The updater never falls back to a current statistic for an old patch.

Only one writer should use an output directory. After a crash, a stale
`.update.lock` may remain; check that its recorded process is no longer running
before removing that one file. Do not run an update directly against a publicly
writable directory. Publish the resulting static files with the application's
normal deployment process.

## Library and schema

Import `github.com/1258224776/haidou-data` (the package name is `haidoudata`).
The package exports `DefaultConfig`, `BuildBundle`,
`Refresh`, `Publish`, all schema types, `Fetcher` and the individual parsers.

```go
config := haidoudata.DefaultConfig()
index, err := haidoudata.Refresh(ctx, "data-catalog", func(ctx context.Context) (*haidoudata.Bundle, error) {
    return haidoudata.BuildBundle(ctx, config)
})
```

Use a bounded context in library integrations. `Refresh` serializes writers;
callers of lower-level `Publish` must serialize them themselves.

The authoritative JSON contract is the exported structs and JSON tags in
`types.go`. Bundle schema is `haidou-data/v1`; index schema is
`haidou-data-index/v1`.

- `catalogue.augments`, `.champions`, `.items`: dictionaries keyed by decimal
  IDs. Descriptions are plain text, unresolved `@variables@` remain explicit,
  and empty descriptions carry `description_missing`. Catalogue game versions
  remain empty when upstream does not declare them. No Arena fallback is used.
- `official.augments` and `.heroes`: arrays of overall rankings. Rates are
  percentages **0–100**; `games: null` means undisclosed, never zero. Augment
  `recommended_heroes` is an upstream list, not joint win-rate evidence.
- `official.champion_details[id]`: `augments`, `builds`, `skill_orders`,
  `synergies`. Hero augment rows contain **pick rate only**, no win-rate field.
  Builds have kinds `core`, `item`, `starting`, `boots`, `completed`; a held item
  or completed build is not an inferred first purchase. Skill orders use
  1=Q, 2=W, 3=E, 4=R and represent the source's priority order. Incomplete
  optional skill rows are omitted with a champion-level warning.
  All expected detail category keys must still be present, and a response with
  no usable augment/build/synergy data is rejected before publication.
- `patches`: actual patch, display name, release date, returned mode, sections,
  entries and original source URL. Old `mode=all` remains `all`; these are full
  version changes, not claimed to be Mayhem-specific. Only `/detail/list`
  category references are fetched; skin/video categories are not included.
  Section keys come from parsed `schemeUrl` query parameters; custom schemes
  are never opened or executed. The exact 16.23 → 26.23 display mapping was
  independently checked against the official announcement and is the only
  display-number override. No arithmetic year mapping exists.
- `sources[id]`: request URL, fetch timestamp, raw-body SHA-256 and license.
  Each data row has `provenance.source_id` and its own patch/date/mode.
- `community` (optional): separately attributed AramHex champion augment
  counts and core builds. Hero augment `pick_rate` is null because the input
  describes end-of-match ownership, not selection. `win_rate` is calculated
  directly from wins/games; upstream rounded rates are cross-checked. The
  current dataset, snapshot time, full builds, window, regions, notes,
  published tag and fixed commit are retained. Files are size/hash verified
  against the manifest at that published commit. Cached mutable download URLs
  are accepted only when their bytes match that pinned manifest exactly;
  otherwise the updater attempts the fixed-commit URL. Inherited builds retain
  their actual patch and do not inherit the latest snapshot's date.

Tencent's actual returned statistics date controls augment and detail rows.
The hero-ranking response currently omits it, so those rows have empty
`stat_date` and `game_patch` plus `requested_stat_date`. Inferring a patch from
the returned date and official release directory is marked `patch_inferred`;
this does not prove a complete game build or historical statistics window.

All strings must be rendered through text APIs or escaped by the consumer.
`PlainText` removes formatting but is **not** an HTML sanitizer for `innerHTML`.
Only HTTPS asset and source URLs are retained.

## Boundaries

Tencent provides no verified per-champion augment win rates or per-row sample
sizes in the consumed endpoints. No joint recommendation rate is produced by
multiplying or averaging unrelated rates. This version does not import
CommunityDragon history, community item holdings, or augment×item datasets.
They need separate
source/format validation. Historical snapshots start when you run the tool.

See `DATA-NOTICES.md`: the code's MIT license does not license Tencent/Riot
content, and optional AramHex data is CC BY-NC 4.0. Code-only releases should
include source/tests/docs/licenses only, with no generated snapshots.
