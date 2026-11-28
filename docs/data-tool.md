# Public Mayhem data tool

The standalone module lives in `tools/haidou-data`; its README and exported
`types.go` document the complete reusable contract. It uses only the Go standard
library and does not read the private website's environment, credentials,
accounts, player records or database.

From `tools/haidou-data`:

```sh
go test ./...
go run ./cmd/haidou-data update -out ../../web/data-catalog -aramhex -request-timeout 90s
go run ./cmd/haidou-data announcements -out ../../web/data-catalog/announcements
go run ./cmd/haidou-data history -out ../../web/data-catalog/history
```

Omit `-aramhex` to retrieve only Tencent public data. The optional AramHex source
must retain attribution and CC BY-NC 4.0 conditions. Tencent/Riot content is
separately attributed and has no verified open redistribution license. See
`tools/haidou-data/DATA-NOTICES.md` before publishing generated data.

Default coverage is all ranked champions and available patch-note entries from
15.21 onward. Requests are bounded by time, size, concurrency and retries. Each
successful run creates an immutable content-hash JSON snapshot, archives its
index, and atomically advances `index.json`. Failed updates retain the last
good index. The server can run the binary on a low-frequency schedule with a
20 minute process budget; `-deadline` is the matching in-process bound. Overlap
is rejected using an exclusive output-directory lock.

Website consumers read `index.json`, validate `schema`, retrieve
`current.file`, verify `current.sha256`, then render the bundle as text. Rates
are percentages, unknown sample sizes are null, and source-specific dates and
patches must remain visible. The official hero-augment list has pick rates and
ratings only. Optional community wins/games are a separate sample population.
Do not use an empty source patch as proof that a description applies to an old
personal match. The preexisting historical ID catalogue must remain available.

The official hero ranking currently omits a returned date: rows record
`requested_stat_date` while `stat_date` and `game_patch` remain empty. Current
augment and individual champion endpoints return a date; their release-date
patch mapping is marked inferred. Old patch responses with `mode=all` remain
all-mode announcements. Exact source builds are available only where upstream
declares them, currently the optional community dataset.

The separate announcement command follows all pages of the official announcement
category and the complete structured release directory. It gathers available
maintenance article bodies, hero and ability changes, and links to Tencent's own
articles. Its index, client/display label dictionary and detail format are
documented in the standalone README. The statistics command does not import Arena descriptions
or label unsupported joint statistics as win rates. Synthetic tests contain no
downloaded source payloads. Exclude `.local-data`, `dist`, generated snapshots,
private history and deployment configuration when preparing a public archive.

## Historical win-rate archive

The independent `history` command verifies canonical AramHex normal-rule releases,
preserves the source's sample windows and stores aggregate holder win rates and
hero-specific rates. As verified on 2026-11-28, releases 16.19 through 16.23 are
available (displayed as 26.19 through 26.23). No 15.x historical win-rate dataset
has been verified. Tencent's current endpoint ignores old date requests; it is
not used to backfill historical rates.

The website combines the available version menus but keeps statistical
populations separate. `自动匹配` uses an exact official snapshot when one exists,
otherwise the selected version's community snapshot. Users can explicitly select
`公开整体榜` or `社区样本`. Hero detail always uses its own version's community
counts. Unknown versions and unavailable populations show an empty state.

`deploy/systemd/haidou-history.service` runs the standalone binary installed as
`/opt/lol/tools/haidou-history`; its timer checks daily at 08:00 Asia/Shanghai,
with up to 15 minutes of jitter. It has a separate lock/index from the existing
current-statistics and announcement jobs. The archive must be writable by
`haidou-data`; the binary and service units are root-owned. Its 192 MiB cap and
15-minute deadline bound server resource use. Unchanged datasets reuse content
hashes and downloaded files. Source licensing and transformation attribution
appear in the website's consolidated footer notice.

Validated on 2026-11-27: all 16 tests passed, `go vet` passed, and Windows/Linux
amd64 binaries built. A complete live update with `-aramhex -request-timeout 90s
-deadline 10m` produced 173 champion details, 234 overall augment rates, 26
available patch-note versions, 24,183 community hero-augment rows and 510 core
builds. The catalogue contains 239 non-PBE augments, 173 champions and 706 items.
The source directory omits 16.4; the tool does not synthesize it. The final
14,002,432-byte bundle's SHA-256 is
`c36c80bdb87b4d01da3500179539b37864b8a101a027c27378f56c2334158d9a`.
GitHub large-file transfers sometimes exceeded the default 25 seconds, so the
community-enabled scheduled command should use the validated 90 second timeout.
All source timestamps remain in the bundle; this validation record is not a
promise that the data remains current. Race instrumentation was unavailable in
the local Windows toolchain because CGO was disabled.

## Announcement monitor on the website host

Install the same standalone binary at `/opt/lol/tools/haidou-data`. The
service account used by the statistics job can own the separate archive. The
news monitor checks every 15 minutes. The two jobs use distinct locks and
output indices.

```sh
install -d -m 0755 -o haidou-data -g haidou-data /opt/lol/web/data-catalog/announcements
install -m 0644 deploy/systemd/haidou-announcements.service deploy/systemd/haidou-announcements.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now haidou-announcements.timer
systemctl start haidou-announcements.service
systemctl list-timers haidou-announcements.timer
```

The first run populates the archive automatically. To use an already populated
archive, copy its `index.json`, `patches.json`, `details/` and `.cache/` with
the service account as owner. An ordinary poll then needs just the two Tencent
directory checks. The static website serves the index and detail JSON under
`/data-catalog/announcements/`. Last-success and last-content-change timestamps
remain distinct when an upstream check returns identical data.
