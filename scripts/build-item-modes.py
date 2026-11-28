"""Build versioned GAME MODE equipment lists from Riot client records.

Never infer a mode from a geographic map flag or an item-ID prefix. The client
GameModeMapData record selects named GameModeItemList records. In particular,
Map12 contains distinct ARAM, KIWI and KIWI_JADE lists. Keep the historical item
payloads untouched; this is a small, independently versioned companion archive.

python scripts/build-item-modes.py [--offline] [--jobs 8]
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import importlib.util
import json
from pathlib import Path
import re
from urllib.error import HTTPError

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / 'tmp/equipment-mode'
OUT = ROOT / 'web/ui/item-history/modes'
spec = importlib.util.spec_from_file_location('history', ROOT / 'scripts/build-item-history.py')
history = importlib.util.module_from_spec(spec)
spec.loader.exec_module(history)
CD = 'https://raw.communitydragon.org/'
# This newer endpoint is not included in mayhem-archive.sources. Pin the exact
# release bytes used by the published mode payloads, just as that archive pins
# localized names. New patches must add their observed hash before publication.
AUGMENT_LIST_HASHES = {
    '16.15': '7efe60c248c6227bf7ab14b9c06ad84a8ebdb4a078663b9f04a9ebeff1ccbe09',
    '16.16': '8133803bbe047d8e0cddecd7cc335357b36cbcfa61603b5efb28d960e4e597b3',
    '16.17': 'bb8b93966dcd95cda71852875cd81ef7e7fd56c22030fe83c46b186c5eb7c473',
    '16.18': 'b8ca228a0bac77fafad300f93b8a63896f632fa12edf3f2f065a19cb1821c7b0',
    '16.19': 'c1408da464e85296fea63c2d9ea0a42802e1786293d9a718a5a37f9b4edf6d3c',
    '16.20': 'c1408da464e85296fea63c2d9ea0a42802e1786293d9a718a5a37f9b4edf6d3c',
    '16.21': 'bdb432a1b7e3e64bbb6a0fa348fc8d3e42014cc0bf3c0b4c249e15fa5f28a8fb',
    '16.22': '652f3661eb200fc4dc26060d68eefd39fcb681e1c6eedcda847efa84af4c9754',
    '16.23': 'ea1126c521487e92f172d8e1992870213cff0077c8d44aeedc41197c2f12a593',
}

# Semantic links, checked against Riot's localized augment descriptions. These
# are equipment affected by the augment, not fabricated item IDs or shop recipes.
UPGRADES = {
    1317: [4004], 1338: [126697, 6697], 1336: [3031], 1320: [6676],
    1319: [3068, 6664], 1318: [3157, 2420, 228002],
    1996: [3057, 3078, 3100, 6662, 3508], 1340: [3222],
    1379: [124011, 4011], 1411: [3075], 2140: [3074],
    2143: [6610], 2157: [6333], 3150: [4646],
}
REWARDS = {
    # Sneakerhead / Jarvan I's (1343 / 1111) excluded at the site owner's request.
    223069: {'augment': 1361, 'requires': [3068, 6664]},
    226668: {'augment': 2141, 'requires': [3074, 6698, 3748]},
    228002: {'augment': 1156, 'requires': [3089, 3157]},
    994403: {'augment': 1154},
}


def granted_items(version, rows, sets, offline):
    """Positive evidence for non-shop inventory, separate from force-load lists.

    Read the selectable rune tree, not the perks archive (which retains removed
    runes). Matching the localized granted item also handles Perfect Timing's
    reused rune ID when it became Triple Tonic.
    """
    dest = CACHE / (version + '-runesReforged.json')
    url = f'{history.CDN}/cdn/{version}/data/zh_CN/runesReforged.json'
    if not dest.exists():
        if offline:
            raise FileNotFoundError(dest)
        history.save(dest, history.read(url))
    raw = dest.read_bytes()
    styles = json.loads(raw)
    if not isinstance(styles, list) or not styles:
        raise ValueError(f'{version}: selectable runes missing')
    grants = {}
    candidates = [2010, 2011, 2150, 2151, 2152, 2403, 2419, 2422]
    for style in styles:
        for slot in style['slots']:
            for rune in slot['runes']:
                description = history.clean(rune.get('longDesc'))
                for item_id in candidates:
                    item = rows.get(str(item_id))
                    if not item or not item.get('name') or history.clean(item['name']) not in description:
                        continue
                    available = [mode for mode in ['sr', 'aram', 'mayhem'] if item_id in sets.get(mode, [])]
                    if available:
                        grants[str(item_id)] = {'modes': available, 'kind': 'rune', 'name': rune['name'],
                                                'text': '符文：' + rune['name'] + '。\n' + description}
    # Genuine inventory consumables. Skill buttons such as Recall and Gangplank
    # R upgrades are deliberately not granted equipment, even if force-loaded.
    for item_id, modes, name, text in [
        (2052, ['aram', 'mayhem'], '魄罗佳肴', '由模式提供，用于喂食魄罗的消耗品。'),
        (3400, list(sets), '你也有份', '派克终极技能结算时提供的金币道具。'),
    ]:
        available = [m for m in modes if item_id in sets.get(m, [])]
        if available and str(item_id) in rows:
            grants[str(item_id)] = {'modes': available, 'kind': 'consumable', 'name': name, 'text': text}
    return grants, {'url': url, 'sha256': hashlib.sha256(raw).hexdigest()}


def mode_source(patch, map_id, offline):
    """Cache only relevant client records plus the original source hash."""
    dest = CACHE / f'{patch}-map{map_id}-lists.json'
    if dest.exists():
        return json.loads(dest.read_bytes())
    if offline:
        raise FileNotFoundError(dest)
    url = f'{CD}{patch}/game/data/maps/shipping/map{map_id}/map{map_id}.bin.json'
    full = CACHE / f'{patch}-map{map_id}.bin.json'
    try:
        raw = full.read_bytes() if full.exists() else history.read(url)
    except HTTPError as err:
        if err.code not in (403, 404):
            raise
        result = {'url': url, 'unavailable': err.code, 'modes': {}}
        history.save(dest, history.encode(result))
        return result
    data = json.loads(raw)
    modes = {}
    for key, row in data.items():
        if not isinstance(row, dict) or row.get('__type') != 'GameModeMapData':
            continue
        # Records before the itemLists schema are explicitly left unverified.
        if not row.get('itemLists'):
            continue
        values = set()
        for ref in row['itemLists']:
            item_list = data.get(ref)
            if not item_list or item_list.get('__type') != 'GameModeItemList':
                raise ValueError(f'{url}: missing referenced item list {ref}')
            for item in item_list.get('mItems', []):
                if re.fullmatch(r'Items/\d+', item):
                    values.add(int(item.split('/')[1]))
        modes[key.rsplit('/', 1)[-1]] = {'key': key, 'ids': sorted(values), 'lists': row['itemLists']}
    result = {'url': url, 'sha256': hashlib.sha256(raw).hexdigest(), 'modes': modes}
    history.save(dest, history.encode(result))
    return result


def client_json(patch, filename, offline, locale='default', allow_missing=False, source=None):
    """Fetch a pinned source; absence is evidence only after an actual 404.

    Cache under this builder's namespace so neither filtering nor offline
    behaviour depends on whether the Mayhem builder happened to run first.
    """
    dest = CACHE / f'{patch}-{filename}'
    url = f'{CD}{patch}/plugins/rcp-be-lol-game-data/global/{locale}/v1/{filename}'
    if source and source.get('url') != url:
        raise ValueError(f'{patch}: pinned client URL does not match {filename}')
    if dest.exists():
        raw = dest.read_bytes()
    else:
        legacy = ROOT / 'tmp/mayhem-source' / f'{patch}-{filename}'
        if legacy.exists():
            raw = legacy.read_bytes()
        elif offline:
            raise FileNotFoundError(f'Missing pinned client source cache: {dest}')
        else:
            try:
                raw = history.read(url)
            except HTTPError as err:
                if err.code != 404 or not allow_missing:
                    raise
                err.close()
                raw = history.encode({'url': url, 'unavailable': 404})
    if source and hashlib.sha256(raw).hexdigest() != source['sha256']:
        raise ValueError(f'{url}: source sha256 does not match pinned archive')
    value = json.loads(raw)
    if isinstance(value, dict):
        if value != {'url': url, 'unavailable': 404} or not allow_missing:
            raise ValueError(f'{url}: required client source is unavailable')
        history.save(dest, raw)
        return None
    if not isinstance(value, list):
        raise ValueError(f'{url}: expected client records')
    history.save(dest, raw)
    return value


def load_upgrades(patch, archive, offline=False):
    entry = archive['patches'].get(patch)
    if not entry:
        return [], {}
    active = {archive['cards'][n]['id']: archive['cards'][n] for n in entry['cards']}
    # A present client record can be disabled by a mode's active augment list.
    # Before 16.15 this endpoint does not exist; the versioned archive already
    # uses the gameplay bin's active AugmentList. Cache the server's 404 so an
    # offline cache miss cannot silently choose that historical fallback.
    early = history.version_key(patch) < (16, 15)
    if not early and patch not in AUGMENT_LIST_HASHES:
        raise ValueError(f'{patch}: pin the active augment-list source hash before building')
    lists_source = None if early else {
        'url': f'{CD}{patch}/plugins/rcp-be-lol-game-data/global/default/v1/augment-lists.json',
        'sha256': AUGMENT_LIST_HASHES[patch]}
    lists = client_json(patch, 'augment-lists.json', offline, allow_missing=early, source=lists_source)
    if lists is not None:
        kiwi = next((x for x in lists if x.get('modeName') == 'KIWI'), None)
        if not kiwi or not isinstance(kiwi.get('augmentList'), list):
            raise ValueError(f'{patch}: client augment lists omit KIWI membership')
        names_source = archive['sources'].get(patch + '-cherry-augments')
        if not names_source:
            raise ValueError(f'{patch}: archive is missing the pinned augment-name source')
        records = client_json(patch, 'cherry-augments.json', offline, locale='zh_cn', source=names_source)
        names = {x['augmentNameId']: x['id'] for x in records if x.get('augmentNameId')}
        active_ids = {names.get(x.rsplit('/', 1)[-1]) for x in kiwi['augmentList']}
        active = {k: v for k, v in active.items() if k in active_ids}
    upgrades = []
    unmapped = [card['name'] for item_id, card in active.items()
                if card['name'].startswith('升级：') and item_id not in UPGRADES and item_id != 1334]
    if unmapped:
        raise ValueError(f'{patch}: equipment upgrades need semantic links: {unmapped}')
    for augment_id, bases in UPGRADES.items():
        card = active.get(augment_id)
        if card:
            upgrades.append({'augment': augment_id, 'name': card['name'], 'text': card['description'], 'bases': bases,
                             'icon': card.get('icon', ''), 'rarity': card.get('rarity', '')})
    rewards = {}
    for item_id, rule in REWARDS.items():
        card = active.get(rule['augment'])
        if card:
            rewards[str(item_id)] = {**rule, 'name': card['name'], 'text': card['description'],
                                    'icon': card.get('icon', ''), 'rarity': card.get('rarity', '')}
    return upgrades, rewards


def build(offline=False, jobs=8):
    index = json.loads((ROOT / 'web/ui/item-history/index.json').read_bytes())
    archive = json.loads((ROOT / 'web/ui/mayhem-archive.json').read_bytes())
    patches = sorted({history.patch_of(b['v']) for b in index['builds']}, key=history.version_key)
    available_path = CACHE / 'patches.json'
    if not available_path.exists():
        if offline:
            raise FileNotFoundError(available_path)
        listing = history.read(CD).decode()
        available = re.findall(r'href="(\d+\.\d+)/"', listing)
        history.save(available_path, history.encode(available))
    available = set(json.loads(available_path.read_bytes()))
    requests = []
    for patch in patches:
        if patch not in available:
            continue
        requests.append((patch, 11))
        if history.version_key(patch) >= (13, 14):
            requests.append((patch, 30))
        if history.version_key(patch) >= (15, 21):
            requests.append((patch, 12))
    results = {}
    with ThreadPoolExecutor(max_workers=jobs) as pool:
        for (patch, map_id), result in zip(requests, pool.map(lambda task: mode_source(*task, offline), requests)):
            results[(patch, map_id)] = result
    output = {'schema': 'haidou-item-modes/v1', 'patches': {}, 'unverified': []}
    for patch in patches:
        sets, sources = {}, []
        for map_id, source_key, target in [(11, 'CLASSIC', 'sr'), (30, 'CHERRY', 'arena'),
                                           (12, 'KIWI', 'mayhem'), (12, 'ARAM', 'aram'),
                                           (12, 'KIWI_JADE', 'classic')]:
            source = results.get((patch, map_id), {})
            mode = source.get('modes', {}).get(source_key)
            if mode:
                sets[target] = mode['ids']
                sources.append({'mode': target, 'url': source['url'], 'sha256': source['sha256'],
                                'key': mode['key'], 'lists': mode['lists']})
        if not sets:
            output['unverified'].append(patch)
            continue
        upgrades, rewards = load_upgrades(patch, archive, offline) if 'mayhem' in sets else ([], {})
        latest = next(b for b in index['builds'] if history.patch_of(b['v']) == patch)
        snapshot, digest = history.snapshot(latest['v'], offline)
        if digest != latest['sha256']:
            raise ValueError(f"{latest['v']}: item snapshot sha256 does not match pinned index")
        rows = snapshot['data']
        grants, rune_source = granted_items(latest['v'], rows, sets, offline)
        if upgrades:
            for upgrade in upgrades:
                upgrade['bases'] = [n for n in upgrade['bases'] if n in sets['mayhem'] and str(n) in rows
                                    and (upgrade['augment'] != 1996 or '咒刃' in rows[str(n)].get('description', ''))]
            upgrades = [x for x in upgrades if x['bases']]
        payload = {'patch': patch, 'modes': sets, 'sources': sources,
                   'upgrades': upgrades, 'rewards': rewards, 'grants': grants,
                   'inventorySource': {'url': history.item_url(latest['v']), 'sha256': digest},
                   'grantSource': rune_source}
        if upgrades or rewards:
            payload['augmentSources'] = [archive['sources'][k] for k in archive['patches'][patch]['sources']]
        raw = history.encode(payload)
        name = patch.replace('.', '-') + '-' + hashlib.sha256(raw).hexdigest()[:16] + '.json'
        history.save(OUT / name, raw)
        output['patches'][patch] = {'file': name, 'modes': list(sets)}
    history.save(OUT / 'index.json', history.encode(output))
    print(f"Mode lists: {len(output['patches'])} verified patches, {len(output['unverified'])} early patches retained without mode inference.")


if __name__ == '__main__':
    parser = argparse.ArgumentParser(__doc__)
    parser.add_argument('--offline', action='store_true')
    parser.add_argument('--jobs', type=int, default=8)
    args = parser.parse_args()
    build(args.offline, args.jobs)
