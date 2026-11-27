"""Bounded, read-only SGP backfill experiment for the currently logged-in player.

Connection contracts verified against winer maintainer's sgp.rs/platform-notes.md.
No external dependencies; credentials arrive through stdin and are never saved.
"""
import argparse
import base64
import datetime as dt
import http.client
import json
import pathlib
import re
import ssl
import sys
import time
import urllib.parse

HOSTS = {
    'HN1': 'hn1-k8s-sgp.lol.qq.com', 'HN10': 'hn10-k8s-sgp.lol.qq.com',
    'TJ100': 'tj100-sgp.lol.qq.com', 'TJ101': 'tj101-sgp.lol.qq.com',
    'NJ100': 'nj100-sgp.lol.qq.com', 'GZ100': 'gz100-sgp.lol.qq.com',
    'CQ100': 'cq100-sgp.lol.qq.com', 'BGP2': 'bgp2-k8s-sgp.lol.qq.com',
}


class ProbeError(Exception):
    pass


class HTTPFailure(ProbeError):
    def __init__(self, status):
        self.status = status
        super().__init__('HTTP ' + str(status))


def platform_from_issuer(issuer):
    u = urllib.parse.urlsplit(issuer)
    if u.username or u.password or u.scheme not in ('http', 'https'):
        raise ProbeError('Unsupported entitlement issuer')
    match = re.fullmatch(r'([a-z0-9]+)(?:-k8s)?-bcs-internal\.lol\.qq\.com', u.hostname or '')
    platform = match[1].upper() if match else ''
    if platform not in HOSTS:
        raise ProbeError('Entitlement issuer does not identify a supported Tencent shard')
    return platform


def resolve_platform(issuer, chat):
    candidates = set()
    try:
        candidates.add(platform_from_issuer(issuer))
    except ProbeError:
        pass
    if isinstance(chat, dict):
        for data in (chat, chat.get('lol', {})):
            value = data.get('platformId') if isinstance(data, dict) else None
            if isinstance(value, str) and value.upper() in HOSTS:
                candidates.add(value.upper())
    if len(candidates) == 1:
        return candidates.pop()
    if len(candidates) > 1:
        raise ProbeError('Current platform sources disagree; stopping')
    host = urllib.parse.urlsplit(issuer).hostname or '(absent)'
    # Only the non-secret host is reported, never an entitlement response or URL query.
    host = host if re.fullmatch(r'[A-Za-z0-9.-]{1,160}', host) else '(unrecognized)'
    raise ProbeError('Current platform unavailable from issuer/chat; issuer host: ' + host)


def scrub(v):
    if isinstance(v, dict):
        return {k: ('[REDACTED]' if any(x in k.lower() for x in
                 ('token', 'password', 'secret', 'authorization', 'encryptionkey'))
                 else scrub(value)) for k, value in v.items()}
    if isinstance(v, list):
        return [scrub(x) for x in v]
    return v


def window_exhausted(report):
    return (report.get('stop_reason') == 'empty_page'
            and report.get('end_recheck_empty') is True
            and report.get('oldest_detail_verified') is True
            and report.get('unique_games', 0) > 0)


def description(game):
    players = game['participants']
    fields = ('kills', 'deaths', 'assists', 'totalDamageDealtToChampions',
              'totalDamageTaken', 'goldEarned', 'win', 'item0')
    return {
        'game_id': str(game['gameId']), 'game_created_ms': game['gameCreation'],
        'created_at_shanghai': dt.datetime.fromtimestamp(game['gameCreation'] / 1000,
                               dt.timezone(dt.timedelta(hours=8))).isoformat(),
        'game_version': game.get('gameVersion'), 'queue_id': game['queueId'],
        'participants': len(players),
        'puuids_present': sum(bool(p.get('puuid')) for p in players),
        'nonzero_augments_per_player': [sum(bool(p.get('playerAugment' + str(n)))
                                       for n in range(1, 7)) for p in players],
        'all_players_have_core_stats': all(all(k in p for k in fields) for p in players),
    }


def collect(fetch, save, owner, max_pages=200, queue=2400, on_progress=None):
    report = {'stop_reason': 'page_limit', 'unique_games': 0, 'pages': 0,
              'next_start_index': 0, 'oldest': None, 'newest': None, 'versions': {}}
    seen = set()
    oldest_raw = None
    for page in range(max_pages):
        result = fetch(report['next_start_index'], 20)
        if not isinstance(result, dict) or not isinstance(result.get('games'), list):
            raise ProbeError('Unexpected SGP history response structure')
        rows = result['games']
        if len(rows) > 100:
            raise ProbeError('Server returned too many entries for one page')
        report['pages'] += 1
        # Validate every recorded game before persisting the page.
        games = []
        for entry in rows:
            game = entry.get('json') if isinstance(entry, dict) else None
            if not isinstance(game, dict):
                raise ProbeError('SGP entry has no game object')
            if game.get('gameId') == 0:  # Known unrecorded game placeholder.
                continue
            if not re.fullmatch(r'[1-9][0-9]{0,23}', str(game.get('gameId', ''))):
                raise ProbeError('SGP game ID is invalid')
            if game.get('queueId') != queue:
                raise ProbeError('SGP queue filter was not honored; stopping')
            players = game.get('participants')
            if not isinstance(players, list) or not all(isinstance(p, dict) for p in players):
                raise ProbeError('SGP participant data missing')
            if not any(p.get('puuid') == owner for p in players):
                raise ProbeError('Current player absent from game; stopping')
            if not isinstance(game.get('gameCreation'), int) or game['gameCreation'] <= 0:
                raise ProbeError('SGP creation time missing')
            games.append(game)
        save('page-%04d.json' % page, scrub(result))
        if not rows:
            report['stop_reason'] = 'empty_page'
            break
        novel = 0
        for game in games:
            game_id = str(game['gameId'])
            if game_id in seen:
                continue
            seen.add(game_id)
            novel += 1
            report['unique_games'] += 1
            item = description(game)
            version = str(game.get('gameVersion', 'unknown'))
            report['versions'][version] = report['versions'].get(version, 0) + 1
            if report['oldest'] is None or item['game_created_ms'] < report['oldest']['game_created_ms']:
                report['oldest'], oldest_raw = item, game
            if report['newest'] is None or item['game_created_ms'] > report['newest']['game_created_ms']:
                report['newest'] = item
        if games and novel == 0:
            report['stop_reason'] = 'repeated_page'
            break
        report['next_start_index'] += len(rows)
        if oldest_raw is not None:
            save('oldest-game.json', scrub(oldest_raw))
        # A compact checkpoint preserves progress if network/auth/time limits stop us.
        save('progress.json', report)
        if on_progress:
            on_progress(report)
    return report


def request_json(host, port, path, headers, local=False):
    if local:
        if host != '127.0.0.1':
            raise ProbeError('LCU host must be loopback')
        context = ssl._create_unverified_context()
    else:
        if host not in HOSTS.values() or port != 21019:
            raise ProbeError('Remote server is not allowlisted')
        context = ssl.create_default_context()
    connection = http.client.HTTPSConnection(host, port, context=context, timeout=20)
    try:
        connection.request('GET', path, headers=headers)
        response = connection.getresponse()
        if response.status != 200:
            raise HTTPFailure(response.status)  # Never follow redirects or print bodies.
        payload = response.read(16 * 1024 * 1024 + 1)
        if len(payload) > 16 * 1024 * 1024:
            raise ProbeError('Response exceeded 16 MiB limit')
        return json.loads(payload)
    finally:
        connection.close()


def run():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', required=True)
    parser.add_argument('--max-pages', type=int, default=200)
    args = parser.parse_args()
    if not 1 <= args.max_pages <= 500:
        raise ProbeError('max-pages must be 1..500')
    parts = sys.stdin.buffer.read(4097).decode('utf-8-sig').strip().split(':')
    if len(parts) != 5 or parts[4] != 'https' or not parts[2].isdigit() or not parts[3]:
        raise ProbeError('Invalid LCU connection input')
    port = int(parts[2])
    if not 1 <= port <= 65535:
        raise ProbeError('Invalid LCU port')
    local_headers = {'Authorization': 'Basic ' + base64.b64encode(('riot:' + parts[3]).encode()).decode()}
    parts = None
    deadline = time.monotonic() + 600

    def local(path):
        if time.monotonic() > deadline:
            raise ProbeError('Ten-minute request budget reached; partial files retained')
        return request_json('127.0.0.1', port, path, local_headers, local=True)

    current = local('/lol-summoner/v1/current-summoner')
    owner = current.get('puuid')
    if not isinstance(owner, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,256}', owner):
        raise ProbeError('No current logged-in PUUID')
    entitlement = local('/entitlements/v1/token')
    def current_platform(ent):
        try:
            chat = local('/lol-chat/v1/me')
        except ProbeError:
            chat = {}
        return resolve_platform(ent.get('issuer', ''), chat)

    platform = current_platform(entitlement)
    entitlement = None
    try:
        version = local('/lol-patch/v1/game-version')
    except ProbeError:
        version = ''
    ua = ('LeagueOfLegendsClient/' + version.split('+')[0] + ' (rcp-be-lol-match-history)'
          if isinstance(version, str) and re.fullmatch(r'[A-Za-z0-9.+_-]{1,120}', version)
          else 'lol-history-depth-probe/1.0')
    out = pathlib.Path(args.out)
    out.mkdir(parents=True, exist_ok=False)
    written = 0

    def save(name, obj):
        nonlocal written
        encoded = json.dumps(obj, ensure_ascii=False, indent=2).encode('utf-8')
        written += len(encoded)
        if written > 512 * 1024 * 1024:
            raise ProbeError('512 MiB output budget reached; partial files retained')
        (out / name).write_bytes(encoded)

    def guard():
        if local('/lol-summoner/v1/current-summoner').get('puuid') != owner:
            raise ProbeError('Logged-in account changed; response discarded')
        ent = local('/entitlements/v1/token')
        if current_platform(ent) != platform:
            raise ProbeError('Logged-in platform changed; response discarded')
        token = ent.get('accessToken')
        if not isinstance(token, str) or not token:
            raise ProbeError('No usable entitlement access token')
        return token

    def remote(path):
        for attempt in range(3):
            token = guard()
            headers = {'Authorization': 'Bearer ' + token, 'Accept': 'application/json', 'User-Agent': ua}
            try:
                value = request_json(HOSTS[platform], 21019, path, headers)
                guard()  # Discard the response if login changed during the request.
                return value
            except HTTPFailure as exc:
                if exc.status not in (429, 502, 503, 504) or attempt == 2:
                    raise
                time.sleep(2 ** (attempt + 1))
            finally:
                token = None
                headers = None

    def fetch(start, count):
        time.sleep(0.5)
        query = urllib.parse.urlencode({'startIndex': start, 'count': count, 'tag': 'q_2400'})
        return remote('/match-history-query/v1/products/lol/player/' + owner + '/SUMMARY?' + query)

    print('Private output:', out, flush=True)
    print('Querying current account on', platform, '(queue 2400 only).', flush=True)
    try:
        report = collect(fetch, save, owner, max_pages=args.max_pages,
                         on_progress=lambda r: print('Games:', r['unique_games'], 'oldest:',
                         r['oldest']['created_at_shanghai'] if r['oldest'] else 'none', flush=True))
        report['platform'] = platform
        report['oldest_detail_verified'] = False
        save('scan-report.json', report)
        if report['oldest']:
            game_id = report['oldest']['game_id']
            single = remote('/match-history-query/v1/products/lol/' + platform + '_' + game_id + '/SUMMARY')
            game = single.get('json') if isinstance(single, dict) else None
            if not isinstance(game, dict) or str(game.get('gameId')) != game_id or game.get('queueId') != 2400:
                raise ProbeError('Oldest detail ID or mode mismatch')
            if not any(p.get('puuid') == owner for p in game.get('participants', [])):
                raise ProbeError('Current player absent from oldest detail')
            report['oldest_detail_verified'] = True
            report['oldest_detail'] = description(game)
            save('oldest-detail-verified.json', scrub(single))
        if report['stop_reason'] == 'empty_page':
            again = fetch(report['next_start_index'], 1)
            report['end_recheck_empty'] = isinstance(again, dict) and again.get('games') == []
        report['accessible_window_exhausted'] = window_exhausted(report)
        save('report.json', report)
        print('DONE:', report['unique_games'], 'games;', report['stop_reason'], flush=True)
        if report['oldest']:
            print('Oldest retrieved:', report['oldest']['created_at_shanghai'], 'patch',
                  report['oldest']['game_version'], 'detail verified:', report['oldest_detail_verified'])
        print('Accessible window end verified:', report['accessible_window_exhausted'])
        print('This is the currently accessible history, not proof of lifetime completeness.')
    except Exception as exc:
        safe = str(exc) if isinstance(exc, ProbeError) else type(exc).__name__
        save('failure.json', {'error': safe, 'meaning': 'Partial run; not proof of the oldest accessible game.'})
        raise ProbeError(safe) from None


if __name__ == '__main__':
    try:
        run()
    except Exception as exc:
        print('FAILED:', str(exc) if isinstance(exc, ProbeError) else type(exc).__name__, file=sys.stderr)
        sys.exit(1)
