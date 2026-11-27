"""Build versioned ARAM Mayhem data from public Riot game files archived by CommunityDragon.

Run with Python 3, requests and xxhash. The download cache lives under tmp.
No local game client, player records or credentials are used.
"""
import hashlib
import html
import json
import re
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import requests
import xxhash


ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / 'tmp/mayhem-source'
ART = ROOT / 'web/game-assets/mayhem'
OUTPUT = ROOT / 'web/ui/mayhem-archive.json'
CD = 'https://raw.communitydragon.org/'
PATCHES = [f'15.{i}' for i in range(21, 25)] + [f'16.{i}' for i in range(1, 24)]
ARCHIVE_END = '16.23'
BAND_ORDER = ['KDA', 'Heartsteel', 'TrueDamage', 'Pentakill', 'Disco', 'CafeCuties',
              'Bees', 'CommandLine', 'Worlds', 'Arcade', 'Debonair', 'LaIlusion', 'Maestro']
BAND_NAMES = {'Disco': '太空律动（迪斯科）', 'Debonair': '执事乐队', 'Maestro': '音乐大师'}
# The themed skins come from versioned Data Dragon champion skin tables. Other bands
# have dedicated group illustrations explicitly associated with them by the Event Hub.
SKINS = {'CafeCuties': ('Bard', 17), 'CommandLine': ('MasterYi', 9), 'Disco': ('Lulu', 26),
         'Bees': ('Malzahar', 18), 'Arcade': ('MissFortune', 7), 'Debonair': ('Zed', 31),
         'LaIlusion': ('Draven', 48), 'Maestro': ('Jhin', 0)}
SET_RULES = {
    'Mana': '施放技能时，另一个随机技能返还部分冷却时间。',
    'Ambulance': '朝残血队友移动时，提高移动速度和治疗、护盾强度。',
    'Stacking': '叠加层数时获得额外层数。',
    'Gamble': '小兵有机会掉落属性锻造器，后续档位提高高品质锻造器的机会。',
    'Money': '从击杀和强化符文中获得更多金币。',
    'DiveBomb': '缩短阵亡后的复活时间。',
    'FullyAutomated': '缩短自动施放类强化的冷却时间。',
    'Snowball': '雪球类强化获得技能急速并提高伤害。',
    'Firecracker': '爆竹向附近敌人额外弹射，造成部分原始伤害。',
}


def fetch(path, url):
    if path.exists():
        return path.read_bytes()
    path.parent.mkdir(parents=True, exist_ok=True)
    for attempt in range(4):
        try:
            response = requests.get(url, timeout=(12, 100))
            response.raise_for_status()
            content = response.content
            if not content or content.lstrip().startswith(b'<!DOCTYPE'):
                raise ValueError('Malformed source: ' + url)
            temp = path.with_suffix(path.suffix + '.partial')
            temp.write_bytes(content)
            temp.replace(path)
            return content
        except requests.RequestException as exc:
            if attempt == 3 or getattr(exc.response, 'status_code', None) == 404:
                raise
            time.sleep(2 ** attempt)


def source(key, url, sources):
    data = fetch(CACHE / (key + '.json'), url)
    sources[key] = {'url': url, 'sha256': hashlib.sha256(data).hexdigest()}
    return json.loads(data)


def get_text(entries, key):
    key = (key or '').lower()
    if not key:
        return ''
    # Riot RST v5 stores the low 38 bits of XXH3. JSON keys which the archive
    # had not deciphered at release retain this hash.
    hashed = '{%010x}' % (xxhash.xxh3_64_intdigest(key) & ((1 << 38) - 1))
    return str(entries.get(key) or entries.get(hashed) or '').strip()


def plain(value, data=None):
    value = html.unescape(value)
    value = re.sub(r'<br\s*/?>', ' ', value, flags=re.I)
    value = re.sub(r'<[^>]*>|%i:[^%]+%', '', value)
    value = re.sub(r'\{\{[^{}]+\}\}', '（随游戏状态变化）', value)
    def number(match):
        token = match[1]
        parts = re.fullmatch(r'(\w+)(?:\*([0-9.]+))?', token)
        values = (data or {}).get(parts[1].lower()) if parts else None
        if values and len(set(values)) == 1 and isinstance(values[0], (int, float)):
            result = values[0] * float(parts[2] or 1)
            return f'{result:.4f}'.rstrip('0').rstrip('.')
        return '（动态数值）'
    return re.sub(r'\s+', ' ', re.sub(r'@([^@]+)@', number, value)).strip()


def game_image(path):
    path = path.lower()
    if re.fullmatch(r'\{[0-9a-f]{16}\}', path):
        return 'game/unknown/' + path[1:-1] + '.png'
    return 'game/' + re.sub(r'\.(?:tex|dds)$', '.png', path)


def assetspec(url, target, label=''):
    return {'url': url, 'file': target, 'label': label}


def icon_asset(key, path, patch, media):
    path = game_image(path)
    if path not in media:
        filename = 'icon-' + hashlib.sha256(path.encode()).hexdigest()[:16] + '.png'
        media[path] = assetspec(CD + patch + '/' + path, filename)
    return '/game-assets/mayhem/' + media[path]['file']


def read_patch(patch, sources, media, art_by_band, classic=False):
    early = PATCHES.index(patch) < PATCHES.index('16.2')
    filename = 'kiwi_jade' if classic else 'augments' if early else 'kiwi'
    key = ('classic-' if classic else 'oldall-' if early else 'mode-') + patch
    data = source(key, CD + patch + '/game/maps/modespecificdata/' + filename + '.bin.json', sources)
    localization_key = 'translations-' + patch
    entries = source(localization_key, CD + patch + '/game/zh_cn/data/menu/en_us/lol.stringtable.json', sources)['entries']
    names_key = patch + '-cherry-augments'
    card_names = {v['id']: v for v in source(names_key, CD + patch +
        '/plugins/rcp-be-lol-game-data/global/zh_cn/v1/cherry-augments.json', sources)}
    root = next((v for v in data.values() if isinstance(v, dict) and
                 ('AugmentList' in v or '{9bfe08c0}' in v)), {})
    keys = root.get('AugmentList') or root.get('{9bfe08c0}') or [
        k for k, v in data.items() if isinstance(v, dict) and v.get('__type') == 'AugmentData']
    records, rule_slots, bands, sets = [], {}, [], []
    for k in keys:
        row = data[k]
        id_ = row['AugmentPlatformId']
        if row['AugmentNameId'].startswith('GoH_PentakillAug_'):
            rule_slots[str(id_)] = row['AugmentNameId'].split('_')[-1]
            continue
        localized = card_names.get(id_, {})
        name = get_text(entries, row.get('NameTra')) or localized.get('nameTRA', '')
        assert name.strip() and row.get('__type') == 'AugmentData', (key, id_)
        spell = data.get(row.get('RootSpell'), {}).get('mSpell', {})
        values = {str(v.get('mName', v.get('name', ''))).lower(): v.get('mValues', v.get('values'))
                  for v in spell.get('DataValues', [])}
        desc = get_text(entries, row.get('DescriptionTra')) or get_text(entries, row.get('AugmentTooltipTra'))
        # Public card data can carry an unresolved localization key for one option.
        if name == row.get('NameTra'):
            raise ValueError('Unresolved name ' + key + ' ' + str(id_))
        icon = row['AugmentLargeIconPath']
        if icon.startswith('{'):
            small = localized.get('augmentSmallIconPath', '').lower().removeprefix('/lol-game-data/assets/')
            candidate = small.replace('_small.', '_large.').replace('.png', '.tex')
            if candidate and '{' + xxhash.xxh64_hexdigest(candidate) + '}' == icon:
                icon = candidate
            elif small.startswith('assets/'):
                icon = small
        records.append({'id': id_, 'name': plain(name), 'description': plain(desc, values),
                        'rarity': ['silver', 'gold', 'prism'][row.get('rarity', 0)],
                        'icon': icon_asset(k, icon, patch, media)})
    active_members = {data[k]['AugmentNameId'].lower(): data[k]['AugmentPlatformId'] for k in keys}
    for uid in root.get('{988fea51}', []):
        row = data[uid]
        family = row['{3a942548}'].removeprefix('AugmentSet_')
        members = []
        for path in row['augments']:
            member = data.get(path, {}).get('AugmentNameId', path.split('/')[-1]).lower()
            if member in active_members:
                members.append(active_members[member])
        sets.append({'key': family, 'name': get_text(entries, row.get('{0746ade9}')).removesuffix(' 套装'),
                     'effect': SET_RULES[family], 'members': members,
                     'icon': icon_asset(uid, row['{4217d741}'], patch, media)})
    for uid, row in data.items():
        if not isinstance(row, dict) or 'EventIconPath' not in row:
            continue
        tra = row['DefaultTra']
        code = tra['title'].split('_')[2]
        description = plain(get_text(entries, tra['{3b7aa707}']))
        if code == 'Maestro':
            description = '每轮强化提供四个选项，可以从中选择一个。'
        if code == 'TrueDamage' and patch == '16.23':
            description += '每队每局最多获得一个棱彩锻造器。'
        if code == 'Worlds':
            experience = 60 if patch == '16.23' else 30
            description = f'全员等级上限提高到21级，获得{experience}%额外经验；达到21级时再选一个强化。'
        assert description and code in BAND_ORDER, (key, uid)
        bands.append({'key': code, 'name': BAND_NAMES.get(code) or get_text(entries, tra['title']),
                      'effect': description, 'icon': icon_asset(uid, row['EventIconPath'], patch, media),
                      'art': art_by_band[code], 'record': uid})
    bands.sort(key=lambda v: BAND_ORDER.index(v['key']))
    return {'cards': sorted(records, key=lambda v: v['id']), 'ruleSlots': rule_slots, 'bands': bands,
            'sets': sets, 'sources': [key, localization_key, names_key]}


def illustrations(sources, media):
    hub = source('kiwi-hub', CD + ARCHIVE_END + '/plugins/rcp-be-lol-game-data/global/zh_cn/v1/kiwi-hub.json', sources)
    art = {}
    for group in hub[0]['modesObjectiveGroupList']['ModesObjectiveGroups']:
        path = group['displayData']['backgroundImagePath'].split('/lol-game-data/assets/')[1].lower()
        code = next(b for b in BAND_ORDER if b.lower() == Path(path).name.split('_')[0])
        media[code] = assetspec(CD + ARCHIVE_END + '/plugins/rcp-be-lol-game-data/global/default/' + path,
                                'band-' + code + '.png', '巨星之路活动原画')
    for code, (champion, number) in SKINS.items():
        dd = source(champion, 'https://ddragon.leagueoflegends.com/cdn/16.23.1/data/zh_CN/champion/' + champion + '.json', sources)
        skin = next(s for s in dd['data'][champion]['skins'] if s['num'] == number)
        caption = '登场成员 · 戏命师 烬' if number == 0 else '主题皮肤 · ' + skin['name']
        media[code] = assetspec(f'https://ddragon.leagueoflegends.com/cdn/img/champion/splash/{champion}_{number}.jpg',
                                'band-' + code + '.jpg', caption)
    for code in BAND_ORDER:
        art[code] = {'image': '/game-assets/mayhem/' + media[code]['file'], 'caption': media[code]['label']}
    return art


def main():
    sources, media, patches, dictionary, seen = {}, {}, {}, [], {}
    art = illustrations(sources, media)
    for patch, classic in [(p, False) for p in PATCHES] + [('16.15', True), ('16.16', True)]:
        entry = read_patch(patch, sources, media, art, classic)
        indexes = []
        for card in entry.pop('cards'):
            key = json.dumps(card, sort_keys=True, ensure_ascii=False)
            if key not in seen:
                seen[key] = len(dictionary)
                dictionary.append(card)
            indexes.append(seen[key])
        entry['cards'] = indexes
        patches[patch + ('-classic' if classic else '')] = entry
    def download(spec):
        body = fetch(ART / spec['file'], spec['url'])
        assert body.startswith((b'\x89PNG\r\n\x1a\n', b'\xff\xd8\xff')), spec['url']
        spec['sha256'] = hashlib.sha256(body).hexdigest()
    with ThreadPoolExecutor(max_workers=8) as pool:
        list(pool.map(download, media.values()))
    data = {'schema': 1, 'patches': patches, 'cards': dictionary, 'sources': sources,
            'media': {v['file']: {'url': v['url'], 'sha256': v['sha256']} for v in media.values()}}
    temp = OUTPUT.with_suffix('.tmp')
    temp.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    temp.replace(OUTPUT)
    print(f'{len(patches)} catalogues, {len(dictionary)} distinct card revisions, {len(media)} illustrations and icons.')


if __name__ == '__main__':
    main()
