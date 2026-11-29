#!/usr/bin/env python3
"""Prepare a verified application directory for manual failover; never promote PG."""
import argparse, gzip, hashlib, json, os, pathlib, re, shutil, subprocess, tempfile
ROOT=pathlib.Path('/var/lib/haidou-standby')
def digest(path):
    h=hashlib.sha256()
    with path.open('rb') as f:
        for block in iter(lambda:f.read(1024*1024),b''): h.update(block)
    return h.hexdigest()
def prepare(destination):
    destination=pathlib.Path(destination)
    if not destination.is_absolute() or destination.exists(): raise ValueError('Use a new absolute destination directory')
    if not destination.parent.is_dir(): raise ValueError('Destination parent must exist')
    pointer=json.loads((ROOT/'current.json').read_text())
    if not re.fullmatch(r'[0-9]{8}T[0-9]{6}Z-[a-f0-9]{8}',pointer['generation']): raise ValueError('Invalid snapshot generation')
    snapshot=ROOT/'snapshots'/pointer['generation']
    if digest(snapshot/'manifest.json')!=pointer['manifest_sha256']: raise ValueError('Manifest mismatch')
    manifest=json.loads((snapshot/'manifest.json').read_text())
    files=[]
    for name,meta in manifest['files'].items():
        relative=pathlib.PurePosixPath(name)
        if relative.is_absolute() or '..' in relative.parts: raise ValueError('Invalid path')
        source=snapshot/relative
        if source.is_symlink() or digest(source)!=meta['sha256']: raise ValueError('Snapshot mismatch')
        if relative.parts[0]=='runtime': files.append((source,pathlib.Path(*relative.parts[1:]),meta['mode']))
    services={}
    for name,meta in manifest['images'].items():
        if name not in ('backend','nginx','postgres','redis') or not re.fullmatch(r'sha256:[a-f0-9]{64}',meta['id']): raise ValueError('Invalid image')
        result=subprocess.run(['docker','image','inspect','--format','{{.Id}}',meta['id']],capture_output=True,text=True)
        if result.returncode!=0 or result.stdout.strip()!=meta['id']:
            archive=ROOT/'images'/meta['archive']
            if digest(archive)!=meta['sha256']: raise ValueError('Image archive mismatch')
            process=subprocess.Popen(['docker','image','load'],stdin=subprocess.PIPE,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
            with gzip.open(archive,'rb') as f: shutil.copyfileobj(f,process.stdin)
            process.stdin.close()
            if process.wait(): raise ValueError('Could not load image')
        tag='haidou-recovery-'+name+':'+meta['id'][7:19]
        subprocess.run(['docker','image','tag',meta['id'],tag],check=True)
        services[name]={'image':tag,'pull_policy':'never'}
    staging=pathlib.Path(tempfile.mkdtemp(prefix='.haidou-recovery-',dir=destination.parent))
    try:
        for source,relative,mode in files:
            target=staging/relative; target.parent.mkdir(parents=True,exist_ok=True); shutil.copyfile(source,target); target.chmod(mode)
        # Restore directory traversal for web/static serving and keep secrets private.
        for path in staging.rglob('*'):
            if path.is_dir(): path.chmod(0o755)
        if (staging/'secrets').exists(): (staging/'secrets').chmod(0o700)
        (staging/'standby-runtime.override.json').write_text(json.dumps({'services':services,'volumes':{'postgres_data':{'external':True,'name':'haidou_standby_pgdata'}}},indent=2))
        unit="""[Unit]
Description=Haidou application after manually fenced failover
Requires=docker.service
After=docker.service network-online.target
Wants=network-online.target
[Service]
Type=oneshot
RemainAfterExit=yes
WorkingDirectory=/opt/lol
ExecStart=/usr/bin/docker compose -f compose.yaml -f standby-runtime.override.json up -d --wait --wait-timeout 180
ExecStop=/usr/bin/docker compose -f compose.yaml -f standby-runtime.override.json stop
TimeoutStartSec=240
TimeoutStopSec=120
[Install]
WantedBy=multi-user.target
"""
        (staging/'lol-stack-after-failover.service').write_text(unit)
        subprocess.run(['docker','compose','--project-directory',str(staging),'-f',str(staging/'compose.yaml'),'-f',str(staging/'standby-runtime.override.json'),'config','--quiet'],check=True,stdout=subprocess.DEVNULL)
        staging.chmod(0o755); os.replace(staging,destination)
        print(json.dumps({'prepared':str(destination),'generation':pointer['generation'],'files':len(files),'database_promoted':False}))
    finally:
        if staging.exists(): shutil.rmtree(staging)
if __name__=='__main__':
    os.umask(0o077)
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--destination',required=True)
    args=parser.parse_args()
    prepare(args.destination)
