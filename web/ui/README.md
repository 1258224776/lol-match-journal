# Production visual resources

The portraits, item icons, illustration and Barlow font files were copied from the reviewed local preview. `sources.json` preserves their official source URLs and `OFL.txt` preserves the font license.

`champions.json` is a reduced dictionary from Riot Data Dragon's `16.23.1/data/zh_CN/champion.json`. Its `source`, `resource_version` and `patch` fields record provenance and mapping. Character labels and icons are used only for raw match patch `16.23`; other patches show numeric IDs. Common portraits and equipment icons are local. Other mapped icons may load from the same fixed official CDN version, with numeric IDs retained when loading fails.

No account, match, ranking or AI fixture data is shipped here. `favicon.svg` is the original project monogram.
