#!/usr/bin/env python3
"""Disposable, bounded HTTP capacity stack; never connects to the business database.

Run prepare/round/cleanup on the Docker host with a locally built server/backend.test.
All credentials and raw results remain under the operator's protected work directory.
"""
import argparse,ipaddress,json,os,pathlib,secrets,subprocess,threading,time,urllib.request
PROJECT='haidou-capacity'
NETWORK=PROJECT+'-edge'
LABEL='haidou.capacity=disposable'

def run(args,**kwargs):
    return subprocess.run(args,check=True,text=True,capture_output=True,timeout=kwargs.pop('timeout',180),**kwargs)
def compose(root,*args,**kwargs):
    return run(['docker','compose','-p',PROJECT,'-f',str(root/'compose.json'),*args],**kwargs)
def existing(root):
    if not root.is_absolute() or not (root/'.capacity-disposable').is_file():
        raise ValueError('Not a prepared disposable capacity directory')
    spec=json.loads((root/'compose.json').read_text())
    if spec.get('name')!=PROJECT or spec['services']['backend']['environment']['DATABASE_NAME']!='lol_verify_capacity_http':
        raise ValueError('Refusing an unexpected test configuration')
    return spec
def prepare(root,source,runtime_project):
    if not root.is_absolute() or root.exists(): raise ValueError('Use a new absolute work directory')
    for name in ('server','backend.test'):
        if not (source/name).is_file(): raise ValueError('Missing local build '+name)
    # Inspect image IDs only, never production environment or credentials.
    images={name:run(['docker','inspect',runtime_project+'-'+name+'-1','--format','{{.Image}}']).stdout.strip() for name in ('postgres','redis','nginx')}
    network=run(['docker','network','create','--label',LABEL,NETWORK]).stdout.strip()
    info=json.loads(run(['docker','network','inspect',network]).stdout)[0]
    cidr=info['IPAM']['Config'][0]['Subnet'];ipaddress.ip_network(cidr)
    root.mkdir(parents=True,mode=0o700)
    (root/'.capacity-disposable').write_text('synthetic-only\n')
    (root/'results').mkdir(mode=0o700);(root/'secrets').mkdir(mode=0o700)
    for name in ('postgres_admin','postgres_app','redis_password','api_token'):
        p=root/'secrets'/name;p.write_text(secrets.token_urlsafe(36));p.chmod(0o444)
    (root/'Dockerfile').write_text('FROM scratch\nCOPY server /server\nUSER 65532:65532\nENTRYPOINT ["/server"]\n')
    import shutil
    shutil.copyfile(source/'server',root/'server');(root/'server').chmod(0o755)
    shutil.copyfile(source/'backend.test',root/'backend.test');(root/'backend.test').chmod(0o755)
    run(['docker','build','--network=none','-t','lol-backend:capacity',str(root)],timeout=120)
    (root/'init.sh').write_text('''#!/bin/sh
set -eu
export CAPACITY_PASSWORD="$(cat /run/secrets/postgres_app)"
psql -v ON_ERROR_STOP=1 -U postgres -d postgres <<'SQL'
\\getenv password CAPACITY_PASSWORD
CREATE ROLE lol_app LOGIN PASSWORD :'password' NOSUPERUSER NOCREATEDB NOCREATEROLE;
CREATE DATABASE lol_verify_capacity_http OWNER lol_app;
REVOKE ALL ON DATABASE lol_verify_capacity_http FROM PUBLIC;
SQL
''');(root/'init.sh').chmod(0o755)
    (root/'nginx.conf').write_text('''worker_processes 1;
pid /tmp/nginx.pid;
error_log /dev/stderr warn;
events { worker_connections 512; }
http {
 access_log off; resolver 127.0.0.11 valid=10s; client_max_body_size 2m;
 client_body_temp_path /tmp/client_temp;
 proxy_temp_path /tmp/proxy_temp;
 fastcgi_temp_path /tmp/fastcgi_temp;
 uwsgi_temp_path /tmp/uwsgi_temp;
 scgi_temp_path /tmp/scgi_temp;
 proxy_http_version 1.1; proxy_request_buffering off;
 map $http_x_capacity_client $capacity_client {
  default $remote_addr;
  "~^198\\.18\\.0\\.[0-9]{1,3}$" $http_x_capacity_client;
 }
 server {
  listen 8081;
  location / { set $api http://backend:8080; proxy_set_header Host $http_host; proxy_set_header X-Real-IP $capacity_client; proxy_set_header X-Forwarded-For ""; proxy_set_header Forwarded ""; proxy_pass $api$request_uri; proxy_read_timeout 75s; }
 }
 server {
  listen 8082;
  location / { set $api http://backend:8080; proxy_set_header Host $http_host; proxy_set_header X-Real-IP $remote_addr; proxy_set_header X-Forwarded-For ""; proxy_set_header Forwarded ""; proxy_pass $api$request_uri; proxy_read_timeout 75s; }
 }
}
''')
    secret_mounts=[str(root/'secrets'/n)+':/run/secrets/'+n+':ro' for n in ('postgres_admin','postgres_app','redis_password','api_token')]
    base={'labels':{'haidou.capacity':'disposable'},'restart':'no','logging':{'driver':'json-file','options':{'max-size':'5m','max-file':'2'}}}
    def svc(**options):return {**base,**options}
    backend_env={'DATABASE_NAME':'lol_verify_capacity_http','COOKIE_SECURE':'false','GOMEMLIMIT':'96MiB','TRUSTED_PROXY_CIDRS':cidr}
    spec={'name':PROJECT,'services':{
      'postgres':svc(image=images['postgres'],mem_limit='384m',memswap_limit='512m',cpus=1,pids_limit=96,environment={'POSTGRES_PASSWORD_FILE':'/run/secrets/postgres_admin'},volumes=secret_mounts+[str(root/'init.sh')+':/docker-entrypoint-initdb.d/capacity.sh:ro','testdata:/var/lib/postgresql/data'],command=['postgres','-c','shared_buffers=96MB','-c','work_mem=2MB','-c','max_connections=30','-c','effective_cache_size=256MB','-c','max_parallel_workers_per_gather=0','-c','maintenance_work_mem=32MB','-c','autovacuum_work_mem=16MB','-c','autovacuum_max_workers=2','-c','max_worker_processes=4','-c','max_wal_size=256MB','-c','min_wal_size=64MB','-c','wal_compression=on','-c','idle_in_transaction_session_timeout=60s','-c','log_min_duration_statement=1000'],networks=['data'],healthcheck={'test':['CMD-SHELL','pg_isready -U postgres'],'interval':'2s','timeout':'3s','retries':40}),
      'redis':svc(image=images['redis'],mem_limit='128m',memswap_limit='192m',cpus=.5,user='999:1000',read_only=True,cap_drop=['ALL'],security_opt=['no-new-privileges:true'],tmpfs=['/data:size=8m,mode=1777','/tmp:size=16m,mode=1777'],volumes=secret_mounts,entrypoint=['/bin/sh','-ec'],command=['exec redis-server --save "" --appendonly no --maxmemory 64mb --maxmemory-policy noeviction --timeout 300 --tcp-keepalive 60 --databases 1 --requirepass "$(cat /run/secrets/redis_password)"'],networks=['data']),
      'backend':svc(image='lol-backend:capacity',mem_limit='128m',memswap_limit='192m',cpus=1,pids_limit=64,user='65532:65532',read_only=True,cap_drop=['ALL'],security_opt=['no-new-privileges:true'],tmpfs=['/tmp:size=8m,mode=1777'],environment=backend_env,volumes=secret_mounts,networks=['edge','data'],depends_on={'postgres':{'condition':'service_healthy'},'redis':{'condition':'service_started'}},healthcheck={'test':['CMD','/server','-healthcheck'],'interval':'3s','timeout':'5s','retries':30}),
      'nginx':svc(image=images['nginx'],mem_limit='64m',memswap_limit='96m',cpus=.5,user='101:101',read_only=True,cap_drop=['ALL'],security_opt=['no-new-privileges:true'],entrypoint=['nginx','-g','daemon off;'],tmpfs=['/tmp:size=16m,mode=1777'],volumes=[str(root/'nginx.conf')+':/etc/nginx/nginx.conf:ro'],networks=['edge'],depends_on={'backend':{'condition':'service_healthy'}}),
      'tester':svc(image='lol-backend:capacity',user='0:0',tmpfs=['/tmp:size=32m,mode=1777'],mem_limit='256m',cpus=1,profiles=['test'],environment={'CAPACITY_TEST':'yes','TEST_DATABASE':'lol_verify_capacity_http','CAPACITY_BASE_URL':'http://nginx:8081'},entrypoint=['/backend.test'],volumes=secret_mounts+[str(root/'backend.test')+':/backend.test:ro',str(root/'results')+':/results'],networks=['edge','data'])
    },'networks':{'edge':{'external':True,'name':NETWORK},'data':{'internal':True}},'volumes':{'testdata':{'labels':{'haidou.capacity':'disposable'}}}}
    (root/'compose.json').write_text(json.dumps(spec,indent=2));compose(root,'up','-d','--wait','--wait-timeout','180',timeout=240)
    print(json.dumps({'prepared':True,'production_database_access':False,'database':'lol_verify_capacity_http'}))
def test_round(root,test,settings,label,max_seconds=1500):
    existing(root)
    if not label.replace('-','').replace('_','').isalnum():raise ValueError('Invalid label')
    if not 60<=max_seconds<=14400:raise ValueError('Test deadline must be 60..14400 seconds')
    args=['docker','compose','-p',PROJECT,'-f',str(root/'compose.json'),'run','--rm','-T','--name',PROJECT+'-runner']
    for setting in settings:
        if not setting.startswith('CAPACITY_') or '=' not in setting:raise ValueError('Only capacity test settings are accepted')
        args+=['-e',setting]
    args+=['-e','CAPACITY_LABEL='+label,'tester','-test.run','^'+test+'$','-test.v','-test.timeout='+str(max_seconds)+'s']
    log=root/'results'/(label+'.log');metrics=[];stop=threading.Event()
    def monitor():
        failures=0
        while not stop.is_set():
            sample={'at':time.time()}
            try:
                with urllib.request.urlopen('http://127.0.0.1:18080/readyz',timeout=4) as response:sample['production_ready']=response.status==200
                failures=0
            except Exception:sample['production_ready']=False;failures+=1
            try:sample['containers']=run(['docker','stats','--no-stream','--format','{{json .}}'],timeout=8).stdout.splitlines()
            except Exception:sample['metrics_unavailable']=True
            metrics.append(sample)
            if failures>=2:
                subprocess.run(['docker','stop','-t','5',PROJECT+'-runner'],capture_output=True,timeout=20)
                sample['stopped_for_production_health']=True;return
            stop.wait(3)
    watcher=threading.Thread(target=monitor,daemon=True);watcher.start()
    try:
        with log.open('w') as output:result=subprocess.run(args,text=True,stdout=output,stderr=subprocess.STDOUT,timeout=max_seconds+50)
    except subprocess.TimeoutExpired:
        # Killing the compose CLI alone does not stop its container.
        subprocess.run(['docker','stop','-t','5',PROJECT+'-runner'],capture_output=True,timeout=20)
        raise
    finally:
        stop.set();watcher.join(timeout=15)
        (root/'results'/(label+'-metrics.json')).write_text(json.dumps(metrics))
    print(json.dumps({'round':label,'exit_code':result.returncode,'production_health_checks':len(metrics),'production_healthy':all(m['production_ready'] for m in metrics)}))
    print(log.read_text()[-9000:])
    return result.returncode
def cleanup(root):
    existing(root)
    # Project and volume ownership are checked before deleting disposable data.
    for name in ('haidou-capacity_testdata',):
        info=json.loads(run(['docker','volume','inspect',name]).stdout)[0]
        if info.get('Labels',{}).get('haidou.capacity')!='disposable':raise ValueError('Unexpected volume ownership')
    compose(root,'--profile','test','down','-v','--remove-orphans',timeout=120)
    info=json.loads(run(['docker','network','inspect',NETWORK]).stdout)[0]
    if info.get('Labels',{}).get('haidou.capacity')!='disposable':raise ValueError('Unexpected network ownership')
    run(['docker','network','rm',NETWORK]);print('Disposable stack removed; reports preserved')
if __name__=='__main__':
    os.umask(0o077)
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('action',choices=['prepare','round','cleanup']);parser.add_argument('--work-root',type=pathlib.Path,required=True);parser.add_argument('--source',type=pathlib.Path);parser.add_argument('--runtime-project',default='lol');parser.add_argument('--test',default='TestCapacitySmoke');parser.add_argument('--label',default='smoke');parser.add_argument('--setting',action='append',default=[])
    parser.add_argument('--max-seconds',type=int,default=1500)
    a=parser.parse_args()
    if a.action=='prepare':prepare(a.work_root,a.source,a.runtime_project)
    elif a.action=='cleanup':cleanup(a.work_root)
    else:raise SystemExit(test_round(a.work_root,a.test,a.setting,a.label,a.max_seconds))
