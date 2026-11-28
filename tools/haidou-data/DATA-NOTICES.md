# Data and artwork notices

The MIT license covers this adapter's original code, documentation and synthetic
test fixtures. It does **not** license fetched game data, descriptions, icons,
announcements or third-party statistical datasets.

## Tencent / Riot

The default adapter reads public endpoints used by Tencent's official League of
Legends websites. These are not a documented, guaranteed developer OpenAPI. No
open redistribution license was verified for the text, game data or artwork.
Preserve attribution and evaluate permitted redistribution separately from use
of this software. Icon URLs are retained; artwork is not bundled.

- https://101.qq.com/
- https://lol.qq.com/
- https://www.riotgames.com/en/legal
- https://developer.riotgames.com/docs/lol

## AramHex (explicitly opt in with `-aramhex` or the `history` command)

Source and attribution: **czgreat / AramHex**, https://github.com/czgreat/aramhex-data

License: **Creative Commons Attribution–NonCommercial 4.0 International**,
https://creativecommons.org/licenses/by-nc/4.0/

Upstream license: https://github.com/czgreat/aramhex-data/blob/main/LICENSE

The adapter transforms the dataset into percentages and a common JSON schema;
raw counts are retained. This is a modification of the source data. Attribution,
license, source commit/tag, observation window and limitations are included in
the output. This is a sample of Chinese-server matches, not official complete
server coverage. Noncommercial restrictions apply independently of the code's
MIT license. Core builds may originate in an older patch; each row records the
actual patch from upstream component metadata.

Historical aggregate augment rates are an additional transformation: sum each
augment's wins and end-of-game holder counts across heroes, then divide. They
are neither official full-server rates nor an average of hero percentages.

Do not place downloaded snapshots, caches, artwork or third-party data in a
code-only release under the code license. `.local-data/` and `dist/` are ignored.
