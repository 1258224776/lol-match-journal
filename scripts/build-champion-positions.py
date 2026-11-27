"""Save Tencent's published lane assignments for the current champion atlas."""
import json
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1] / 'web/ui/atlas-data'
POSITIONS = {'top': 'TOP', 'jungle': 'JUNGLE', 'mid': 'MIDDLE', 'bottom': 'BOTTOM', 'support': 'SUPPORT'}
GUIDE = 'https://lol.qq.com/act/lbp/common/guides/guideschampion_position.js'
RANK = 'https://mlol.qt.qq.com/go/battle_info/odp_proxy/lol_101strategy'
NOTES = {
    '72': (['jungle', 'top'], 'https://www.leagueoflegends.com/en-us/news/game-updates/patch-14-8-notes/'),
    '77': (['jungle', 'top'], 'https://www.leagueoflegends.com/en-ph/news/game-updates/patch-14-20-notes/'),
    '133': (['top', 'jungle'], 'https://www.leagueoflegends.com/en-au/news/game-updates/league-of-legends-patch-26-10-notes/'),
    '427': (['jungle'], 'https://www.leagueoflegends.com/en-ph/news/game-updates/patch-13-15-notes/'),
}


def build():
    atlas = json.loads((ROOT / 'index.json').read_bytes())
    heroes = {str(h['id']): [] for h in atlas['champions']}
    with urlopen(GUIDE, timeout=30) as r:
        script = r.read().decode('utf-8-sig').split('=', 1)[1].lstrip()
        guide, _ = json.JSONDecoder().raw_decode(script)
    if guide.get('gameVer') != atlas['patch']:
        raise ValueError('Champion guide and atlas are from different patches')
    for hero, weights in guide['list'].items():
        if hero in heroes:
            heroes[hero] = [key for key in POSITIONS if int(weights.get(key, 0)) > 0]
    for lane, key in POSITIONS.items():
        params = urlencode(dict(version_id=atlas['patch'], itier=255, lane=key, sort_metric=1, sort_order=2))
        with urlopen(RANK + '?' + params, timeout=30) as r:
            result = json.load(r)['data']['result']
        ranking = json.loads(result) if isinstance(result, str) else result
        for row in ranking['datadetails'].split('#'):
            if not row:
                continue
            fields = row.split('_')
            if fields[3] != key:
                raise ValueError('Ranked lane did not match requested lane')
            hero = fields[1]
            if hero in heroes and lane not in heroes[hero]:
                heroes[hero].append(lane)
    note_sources = {}
    for hero, (lanes, url) in NOTES.items():
        if hero in heroes and not heroes[hero]:
            heroes[hero] = lanes
            note_sources[hero] = url
    out = ROOT / atlas['version'] / 'positions.json'
    tmp = out.with_suffix('.tmp')
    tmp.write_text(json.dumps(dict(patch=atlas['patch'], observed=guide['date'], sources=[GUIDE, RANK], note_sources=note_sources, champions=heroes), separators=(',', ':')), encoding='utf-8')
    tmp.replace(out)
    print('Champions with positions:', sum(bool(v) for v in heroes.values()), '/', len(heroes))


if __name__ == '__main__':
    build()
