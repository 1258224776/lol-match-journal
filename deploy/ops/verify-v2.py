#!/usr/bin/env python3
"""Exercise v2 through Nginx with disposable users, PG databases and Redis keys.

Run on the test host after building the selected image. Never prints credentials.
"""
import concurrent.futures
import copy
import datetime
import http.cookiejar
import json
import os
import pathlib
import secrets
import subprocess
import tempfile
import time
import urllib.error
import urllib.request

ROOT = pathlib.Path('/opt/lol')
STAMP = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%d%H%M%S')
DB = 'lol_verify_http_' + STAMP
APP = 'lol-v2-verify-' + STAMP
PROXY = APP + '-nginx'
BASE = 'http://127.0.0.1:18082'
ADMIN = (ROOT / 'secrets/api_token').read_text().strip()
REPORT = {}
STAGE = pathlib.Path(os.environ.get('LOL_VERIFY_STAGE', str(ROOT / 'releases/backend-v2-20261126')))
IMAGE = os.environ.get('LOL_VERIFY_IMAGE', 'lol-backend:0.4')


def run(args, data=None, check=True):
    p = subprocess.run(args, cwd=ROOT, input=data, text=True,
                       capture_output=True, timeout=120)
    if check and p.returncode:
        raise RuntimeError('verification command failed: ' + args[0] + '\n' + p.stderr[-1500:])
    return p


def sql(query, db='postgres'):
    return run(['docker', 'compose', 'exec', '-T', 'postgres', 'psql', '-U',
                'postgres', '-d', db, '-At', '-v', 'ON_ERROR_STOP=1'], query).stdout.strip()


def request(path, body=None, client=None, token=None, csrf=None, expected=200, origin=BASE):
    headers = {'Content-Type': 'application/json', 'Origin': origin,
               'Sec-Fetch-Site': 'same-origin'}
    if token:
        headers['Authorization'] = 'Bearer ' + token
    if csrf:
        headers['X-CSRF-Token'] = csrf
    req = urllib.request.Request(BASE + path, headers=headers,
                                 data=None if body is None else json.dumps(body).encode())
    try:
        response = (client or urllib.request.build_opener()).open(req, timeout=20)
    except urllib.error.HTTPError as e:
        response = e
    with response:
        code = response.code
        raw = response.read()
        value = json.loads(raw)
        assert code == expected, f'{path}: expected {expected}, got {code}'
        return value


def register(name):
    invite = request('/api/v2/admin/invites', {}, token=ADMIN, expected=201)['invite']
    jar = http.cookiejar.CookieJar()
    client = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
    password = secrets.token_urlsafe(24)
    result = request('/api/v2/auth/register', {'username': name, 'password': password,
                                              'invite': invite}, client, expected=201)
    cookie = next(iter(jar))
    assert cookie.name == 'lol_session' and cookie.path == '/api/v2'
    assert cookie.has_nonstandard_attr('HttpOnly')
    assert cookie.get_nonstandard_attr('SameSite') == 'Strict'
    return client, result['csrf'], password


def start_sync(client, csrf, queue=2400, account=None):
    body = {'queue_id': queue}
    if account:
        body['account_id'] = account
    ticket = request('/api/v2/sync/tickets', body, client, csrf=csrf, expected=201)
    claimed = request('/api/v2/sync/claim', {'ticket': ticket['ticket']})
    request('/api/v2/sync/claim', {'ticket': ticket['ticket']}, expected=410)
    return claimed['sync_token'], claimed['job']['id']


IDENTITY = {'platform_id': 'TEST', 'puuid': 'v2-player-0', 'game_name': 'Synthetic'}


def fixture(game_id, queue=2400, version='16.23.1'):
    return {'schema_version': 2, 'platform_id': 'TEST', 'raw_game_id': str(game_id),
            'started_at': '2026-11-20T10:00:00Z', 'duration_seconds': 1200,
            'queue_id': queue, 'game_mode': 'KIWI' if queue == 2400 else 'ARAM',
            'map_id': 12, 'game_type': 'MATCHED_GAME', 'game_version_raw': version,
            'collector_puuid': IDENTITY['puuid'], 'detail_version': 1, 'details': {}, 'participants': [
                {'puuid': 'v2-player-' + str(i), 'champion_id': i + 1, 'is_win': i < 5,
                 'kills': 5, 'deaths': 4, 'assists': 10, 'damage_to_champions': 20000,
                 'damage_taken': 18000, 'gold_earned': 12000, 'healing': 200,
                 'items': [1001, 0, 0, 0, 0, 0, 0], 'detail_version': 1, 'details': {},
                 'augments': [{'slot': 1, 'augment_id': 101}] if queue == 2400 else []}
                for i in range(10)]}


def checks():
    a, acsrf, apass = register('verify_alice')
    b, bcsrf, _ = register('verify_bob')
    request('/api/v2/accounts', expected=401)
    request('/api/v2/sync/tickets', {'queue_id': 2400}, a, expected=403)
    request('/api/v2/sync/tickets', {'queue_id': 2400}, a, csrf=acsrf,
            origin='https://other.invalid', expected=403)
    request('/api/v1/summary', token=ADMIN, expected=410)
    sync, job = start_sync(a, acsrf)
    pending = request('/api/v2/sync/identity', IDENTITY, token=sync)
    assert pending['state'] == 'needs_binding'
    request('/api/v2/sync/diff', {'game_ids': ['100']}, token=sync, expected=409)
    request('/api/v2/sync/' + job, client=b, expected=404)
    request('/api/v2/sync/' + job + '/confirm', {}, b, csrf=bcsrf, expected=404)
    bound = request('/api/v2/sync/' + job + '/confirm', {}, a, csrf=acsrf)
    account = bound['account_id']
    assert bound['state'] == 'ready'
    request('/api/v2/sync/identity', dict(IDENTITY, puuid='other'), token=sync, expected=409)
    # A second website user cannot claim the same game identity.
    bs, bj = start_sync(b, bcsrf)
    request('/api/v2/sync/identity', IDENTITY, token=bs)
    request('/api/v2/sync/' + bj + '/confirm', {}, b, csrf=bcsrf, expected=409)
    query = '?account_id=' + account
    request('/api/v2/matches' + query, client=b, expected=404)
    request('/api/v2/sync/tickets', {'queue_id': 2400, 'account_id': account},
            b, csrf=bcsrf, expected=404)
    REPORT['cookie_csrf_invite_identity_and_ownership'] = True

    missing = request('/api/v2/sync/diff', {'game_ids': ['100']}, token=sync)
    assert missing['missing'][0]['reason'] == 'missing'
    full = fixture(100)
    partial = copy.deepcopy(full)
    partial['participants'] = partial['participants'][:1]
    partial['participants'][0]['damage_to_champions'] = None
    assert request('/api/v2/sync/batch', {'matches': [partial]}, token=sync)['results'][0]['status'] == 'stored'
    assert request('/api/v2/sync/diff', {'game_ids': ['100']}, token=sync)['missing'][0]['reason'] == 'incomplete'
    assert request('/api/v2/sync/batch', {'matches': [full]}, token=sync)['results'][0]['status'] == 'stored'
    assert not request('/api/v2/sync/diff', {'game_ids': ['100']}, token=sync)['missing']
    # A match stored by 0.3 must request its detail projection once, then enrich idempotently.
    legacy = fixture(104)
    legacy.pop('details'); legacy.pop('detail_version')
    for p in legacy['participants']:
        p.pop('details'); p.pop('detail_version')
    request('/api/v2/sync/batch', {'matches': [legacy]}, token=sync)
    assert request('/api/v2/sync/diff', {'game_ids': ['104']}, token=sync)['missing'][0]['reason'] == 'details_upgrade'
    assert request('/api/v2/sync/batch', {'matches': [fixture(104)]}, token=sync)['results'][0]['status'] == 'stored'
    assert not request('/api/v2/sync/diff', {'game_ids': ['104']}, token=sync)['missing']
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        repeats = list(pool.map(lambda _: request('/api/v2/sync/batch', {'matches': [full]}, token=sync), range(4)))
    assert all(x['results'][0]['status'] == 'duplicate' for x in repeats)
    conflicting = copy.deepcopy(full)
    conflicting['participants'][0]['kills'] = 99
    assert request('/api/v2/sync/batch', {'matches': [conflicting]}, token=sync)['results'][0]['status'] == 'conflict'
    request('/api/v2/sync/batch', {'matches': [fixture(101, 450)]}, token=sync, expected=400)
    request('/api/v2/sync/batch', {'matches': [fixture(102, version='16.22.1'),
                                             fixture(103, version='unresolved')]}, token=sync)
    aram, _ = start_sync(a, acsrf, 450, account)
    assert request('/api/v2/sync/identity', IDENTITY, token=aram)['state'] == 'ready'
    request('/api/v2/sync/batch', {'matches': [fixture(101, 450)]}, token=aram)
    page = request('/api/v2/matches' + query + '&limit=1', client=a)
    assert len(page['items']) == 1 and page['next_cursor']
    nextpage = request('/api/v2/matches' + query + '&limit=1&cursor=' + page['next_cursor'], client=a)
    assert page['items'][0]['game_id'] != nextpage['items'][0]['game_id']
    assert len(request('/api/v2/matches' + query + '&patch=16.23', client=a)['items']) == 2
    assert len(request('/api/v2/matches' + query + '&patch=unknown', client=a)['items']) == 1
    assert len(request('/api/v2/matches' + query + '&queue_id=450', client=a)['items']) == 1
    profile = request('/api/v2/profile' + query + '&patch=16.23', client=a)
    assert profile['games'] == 2 and profile['wins'] == 2 and profile['kills'] == 5
    assert profile['favorite_champion']['champion_id'] == 1 and profile['favorite_champion']['games'] == 2
    assert len(profile['radar']['dimensions']) == 6 and profile['radar']['official'] is False
    assert request('/api/v2/patches' + query, client=a)['items'] == ['16.23', '16.22', 'unknown']
    detail = request('/api/v2/matches/TEST:100', client=a)
    assert len(detail['participants']) == 10 and detail['detail_version'] == 1
    assert all(p['detail_version'] == 1 and isinstance(p['details'], dict) for p in detail['participants'])
    request('/api/v2/matches/TEST:100', client=b, expected=404)
    progress = request('/api/v2/sync/progress', {'scanned': 20, 'pages': 1, 'skipped': 12}, token=sync)
    assert progress['scanned'] == 20 and progress['skipped'] == 12
    request('/api/v2/sync/progress', {'scanned': 19, 'pages': 1, 'skipped': 12}, token=sync, expected=400)
    assert request('/api/v2/sync/status', token=sync)['state'] == 'ready'
    assert request('/api/v2/sync/complete', {'stop_reason': 'empty_page'}, token=sync)['state'] == 'completed'
    receipt = request('/api/v2/sync/status', token=sync)
    assert receipt['state'] == 'completed' and receipt['stop_reason'] == 'empty_page'
    request('/api/v2/sync/diff', {'game_ids': ['100']}, token=sync, expected=401)
    assert request('/api/v2/sync/' + job, client=a)['state'] == 'completed'
    request('/api/v2/auth/logout', {}, a, csrf=acsrf)
    request('/api/v2/accounts', client=a, expected=401)
    acsrf = request('/api/v2/auth/login', {'username': 'verify_alice', 'password': apass}, a)['csrf']
    assert len(request('/api/v2/accounts', client=a)['items']) == 1
    REPORT['diff_completion_concurrent_idempotency_conflicts_modes_patches_queries_logout'] = True

    # Real password change with two browser sessions, active sync and unclaimed ticket.
    # This database and all credentials are disposable; production users are untouched.
    second = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    request('/api/v2/auth/login', {'username': 'verify_alice', 'password': apass}, second)
    ticket = request('/api/v2/sync/tickets', {'queue_id': 2400}, a, csrf=acsrf, expected=201)
    newpass = secrets.token_urlsafe(24)
    change = {'current_password': apass, 'new_password': newpass}
    request('/api/v2/auth/password', change, a, expected=403)
    wrong = request('/api/v2/auth/password', {**change, 'current_password': 'synthetic-wrong-password'}, a, csrf=acsrf, expected=400)
    assert wrong['error'] == 'current password is incorrect'
    assert request('/api/v2/auth/password', change, a, csrf=acsrf) == {'changed': True, 'reauthenticate': True}
    request('/api/v2/auth/me', client=a, expected=401)
    request('/api/v2/auth/me', client=second, expected=401)
    request('/api/v2/sync/status', token=aram, expected=401)
    request('/api/v2/sync/claim', {'ticket': ticket['ticket']}, expected=401)
    request('/api/v2/auth/login', {'username': 'verify_alice', 'password': apass}, a, expected=401)
    request('/api/v2/auth/login', {'username': 'verify_alice', 'password': newpass}, a)
    assert request('/api/v2/auth/me', client=a)['username'] == 'verify_alice'
    assert len(request('/api/v2/accounts', client=a)['items']) == 1
    assert len(request('/api/v2/matches/TEST:100', client=a)['participants']) == 10
    assert request('/api/v2/auth/me', client=b)['username'] == 'verify_bob'
    REPORT['password_change_two_browsers_sync_and_ticket_revoked'] = True
    REPORT['new_password_login_username_and_saved_matches_preserved'] = True
    REPORT['other_user_session_unchanged'] = True


created = False
with tempfile.TemporaryDirectory(prefix='lol-v2-verify-') as temp:
    conf = pathlib.Path(temp) / 'nginx.conf'
    # Test the shipped Nginx config, replacing only the isolated upstream name.
    conf.write_text((STAGE / 'nginx.conf').read_text().replace('http://backend:8080', 'http://' + APP + ':8080'))
    try:
        sql('CREATE DATABASE ' + DB + ' OWNER lol_app;')
        created = True
        args = ['docker', 'create', '--name', APP, '--network', 'lol_data', '--read-only',
                '--memory', '128m', '--pids-limit', '64', '--cap-drop', 'ALL',
                '--security-opt', 'no-new-privileges', '-e', 'DATABASE_NAME=' + DB,
                '-e', 'COOKIE_SECURE=false', '-e', 'GOMEMLIMIT=96MiB']
        for secret in ['api_token', 'postgres_app', 'redis_password']:
            args += ['-v', str(ROOT / 'secrets' / secret) + ':/run/secrets/' + secret + ':ro']
        run(args + [IMAGE])
        run(['docker', 'network', 'connect', 'lol_edge', APP])
        run(['docker', 'start', APP])
        config = json.loads(run(['docker', 'compose', 'config', '--format', 'json']).stdout)
        run(['docker', 'run', '-d', '--name', PROXY, '--network', 'lol_edge',
             '--memory', '64m', '--read-only', '--user', '101:101', '--cap-drop', 'ALL',
             '--security-opt', 'no-new-privileges', '--tmpfs', '/tmp:size=16m,mode=1777',
             '-p', '127.0.0.1:18082:8081', '-v', str(conf) + ':/etc/nginx/nginx.conf:ro',
             '--entrypoint', 'nginx', config['services']['nginx']['image'], '-g', 'daemon off;'])
        for _ in range(30):
            try:
                request('/readyz')
                break
            except (AssertionError, ValueError, OSError, urllib.error.URLError):
                time.sleep(1)
        else:
            raise RuntimeError('temporary API not ready')
        checks()
    finally:
        run(['docker', 'rm', '-f', PROXY, APP], check=False)
        if created:
            sql('DROP DATABASE ' + DB + ' WITH (FORCE);')
        # One narrowly scoped Redis namespace; never FLUSHDB/FLUSHALL.
        lua = "local c='0'; local n=0; repeat local r=redis.call('SCAN',c,'MATCH',ARGV[1],'COUNT',100); c=r[1]; for _,k in ipairs(r[2]) do n=n+redis.call('DEL',k) end until c=='0'; return n"
        run(['docker', 'compose', 'exec', '-T', 'redis', 'sh', '-ec',
             'export REDISCLI_AUTH="$(cat /run/secrets/redis_password)"; exec redis-cli "$@"',
             'sh', 'EVAL', lua, '0', 'lol:v2:' + DB + ':*'])
REPORT['temporary_database_containers_and_sessions_removed'] = True
REPORT['checked_at_utc'] = datetime.datetime.now(datetime.timezone.utc).isoformat()
(STAGE / 'http-verification.json').write_text(json.dumps(REPORT, indent=2))
print(json.dumps(REPORT))
