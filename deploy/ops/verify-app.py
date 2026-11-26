#!/usr/bin/env python3
"""Run compiled PostgreSQL tests and HTTP checks in disposable databases."""
import concurrent.futures
import datetime
import json
import pathlib
import subprocess
import time
import urllib.error
import urllib.request

ROOT = pathlib.Path('/opt/lol')
stamp = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%d%H%M%S')
db = 'lol_verify_' + stamp
container = 'lol-api-verify-' + stamp
def run(args, data=None, check=True):
    p = subprocess.run(args, cwd=ROOT, input=data, text=True, capture_output=True, timeout=240)
    if check and p.returncode:
        raise RuntimeError(str(args[:6]) + '\n' + p.stdout[-2500:] + p.stderr[-2500:])
    return p
def sql(query, name='postgres'):
    return run(['docker','compose','exec','-T','postgres','psql','-U','postgres','-d',name,'-At','-v','ON_ERROR_STOP=1'], query).stdout.strip()
token = (ROOT/'secrets/api_token').read_text().strip()
def request(path, payload=None, auth=True, port=18081):
    r = urllib.request.Request('http://127.0.0.1:'+str(port)+path, data=None if payload is None else json.dumps(payload).encode(), headers={'Content-Type':'application/json', **({'Authorization':'Bearer '+token} if auth else {})})
    try:
        with urllib.request.urlopen(r, timeout=20) as response:
            return response.status, json.load(response)
    except urllib.error.HTTPError as error:
        return error.code, json.load(error)
report = {}
sql('CREATE DATABASE '+db+' OWNER lol_app;')
try:
    result = run(['docker','compose','run','--rm','--no-deps','-e','TEST_DATABASE='+db,'--entrypoint','/app/store.test','backend','-test.v'])
    print(result.stdout)
    report['store_integration'] = result.returncode == 0
    # Clear only synthetic rows in the explicitly disposable database.
    sql('TRUNCATE matches CASCADE;', db)
    run(['docker','compose','run','-d','--no-deps','--name',container,'-p','127.0.0.1:18081:8080','-e','DATABASE_NAME='+db,'backend'])
    for _ in range(30):
        try:
            if request('/readyz',auth=False)[0] == 200: break
        except (OSError, urllib.error.URLError): pass
        time.sleep(1)
    else: raise RuntimeError('verification API did not become ready')
    assert request('/api/v1/summary',auth=False)[0] == 401
    assert request('/api/v1/summary')[1]['matches'] == 0
    sample = {'version':1,'platform_id':'TEST','raw_game_id':'9876543210123456789','started_at':'2026-11-20T10:00:00Z','duration_seconds':600,'mode':'test-arena','patch':'test','collector_puuid':'integration-player','participants':[{'puuid':'integration-player','champion_id':1,'is_win':True,'kills':8,'deaths':3,'assists':12,'damage_to_champions':9000,'damage_taken':12000,'gold_earned':6000,'healing':1500,'augments':[{'slot':1,'augment_id':101}]}],'timeline':[{'second':0,'gold':500,'health':600,'level':1},{'second':5,'gold':600,'health':550,'level':2}]}
    assert request('/api/v1/matches',sample)[1]['participants_added'] == 1
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as executor:
        results = list(executor.map(lambda _:request('/api/v1/matches',sample),range(4)))
    assert all(code==200 and body['duplicate'] for code,body in results)
    assert request('/api/v1/summary')[1]['matches'] == 1
    assert request('/api/v1/augments')[1]['items'][0]['games'] == 1
    assert request('/api/v1/players/integration-player/profile')[1]['kills'] == 8
    assert len(request('/api/v1/matches/TEST:9876543210123456789')[1]['timelines']['integration-player']) == 2
    assert request('/api/v1/matches?limit=0')[0] == 400
    bad = dict(sample, duration_seconds=601)
    assert request('/api/v1/matches',bad)[0] == 409
    report['http_auth_ingest_concurrency_queries_conflicts'] = True
    assert request('/api/v1/summary',port=18080)[0] == 200
    assert request('/api/v1/summary',auth=False,port=80)[0] == 426
    report['public_api_closed_and_tunnel_api_ready'] = True
finally:
    run(['docker','rm','-f',container],check=False)
    sql('DROP DATABASE '+db+' WITH (FORCE);')
report['test_database_removed'] = True
report['production_matches'] = int(sql('SELECT count(*) FROM matches;', 'lol'))
report['tables'] = sql("SELECT string_agg(tablename,',' ORDER BY tablename) FROM pg_tables WHERE schemaname='public';", 'lol')
report['checked_at_utc'] = datetime.datetime.now(datetime.timezone.utc).isoformat()
(ROOT/'application-verification.json').write_text(json.dumps(report,indent=2))
print(json.dumps(report))
