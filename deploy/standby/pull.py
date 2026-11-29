#!/usr/bin/env python3
"""Pull a manifest-pinned snapshot; only publish it locally after verification."""
import hashlib, json, os, pathlib, re, shutil, subprocess, time
ROOT = pathlib.Path('/var/lib/haidou-standby')
SSH = 'ssh -F /opt/lol/standby/ssh_config'
PATTERN = r'[0-9]{8}T[0-9]{6}Z-[a-f0-9]{8}'
def digest(path):
    h=hashlib.sha256()
    with path.open('rb') as f:
        for chunk in iter(lambda:f.read(1024*1024),b''): h.update(chunk)
    return h.hexdigest()
def atomic_json(path,value):
    temporary=path.with_name(path.name+'.tmp')
    temporary.write_text(json.dumps(value,sort_keys=True)); temporary.chmod(0o600); os.replace(temporary,path)
def fetch(remote,local,extra=()):
    subprocess.run(['rsync','-a','--checksum','--timeout=120','-e',SSH,*extra,'haidou-primary:'+remote,str(local)],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=1200)
def relative(name):
    p=pathlib.PurePosixPath(name)
    if p.is_absolute() or '..' in p.parts or str(p)!=name: raise ValueError('Invalid manifest path')
    return p
def pull():
    for p in (ROOT,ROOT/'snapshots',ROOT/'images'): p.mkdir(parents=True,exist_ok=True); p.chmod(0o700)
    fetch('latest.json',ROOT/'latest.incoming.json')
    pointer=json.loads((ROOT/'latest.incoming.json').read_text())
    generation=pointer['generation']
    assert re.fullmatch(PATTERN,generation)
    assert 0 <= time.time()-pointer['checked_at'] < 600, 'Primary publisher is stale'
    current=json.loads((ROOT/'current.json').read_text()) if (ROOT/'current.json').exists() else None
    dest=ROOT/'snapshots'/generation
    if current and current['generation']==generation:
        atomic_json(ROOT/'pull-status.json',{'ok':True,'checked_at':int(time.time()),'generation':generation,'changed':False,'primary_checked_at':pointer['checked_at']})
        return
    staging=ROOT/'snapshots'/('.'+generation+'.incoming')
    staging.mkdir(exist_ok=True)
    extra=['--delete','--delay-updates']
    if current: extra += ['--link-dest='+str(ROOT/'snapshots'/current['generation'])]
    elif (ROOT/'seed').is_dir(): extra += ['--link-dest='+str(ROOT/'seed')]
    fetch('snapshots/'+generation+'/',str(staging)+'/',extra)
    assert digest(staging/'manifest.json')==pointer['manifest_sha256'],'Snapshot manifest mismatch'
    manifest=json.loads((staging/'manifest.json').read_text())
    assert manifest['generation']==generation
    expected=set(manifest['files'])|{'manifest.json'}
    actual={p.relative_to(staging).as_posix() for p in staging.rglob('*') if p.is_file()}
    assert actual==expected, 'Snapshot file set mismatch'
    for path in staging.rglob('*'):
        if path.is_symlink(): raise ValueError('Unexpected symlink')
    for name,meta in manifest['files'].items():
        file=staging/relative(name)
        assert file.stat().st_size==meta['size'] and digest(file)==meta['sha256'],'Snapshot content mismatch'
    for meta in manifest['images'].values():
        assert re.fullmatch(r'sha256:[a-f0-9]{64}',meta['id'])
        installed=subprocess.run(['docker','image','inspect','--format','{{.Id}}',meta['id']],capture_output=True,text=True,timeout=15)
        if installed.returncode==0 and installed.stdout.strip()==meta['id']:
            continue
        name=meta['archive']
        assert re.fullmatch(r'[a-f0-9]{64}\.tar\.gz',name)
        archive=ROOT/'images'/name
        if not archive.exists() or digest(archive)!=meta['sha256']:
            temporary=archive.with_suffix('.incoming')
            fetch('images/'+name,temporary)
            assert temporary.stat().st_size==meta['size'] and digest(temporary)==meta['sha256'],'Image content mismatch'
            os.replace(temporary,archive)
    if not dest.exists(): os.replace(staging,dest)
    else: shutil.rmtree(staging)
    atomic_json(ROOT/'current.json',pointer)
    atomic_json(ROOT/'pull-status.json',{'ok':True,'checked_at':int(time.time()),'generation':generation,'changed':True,'files':len(manifest['files']),'primary_checked_at':pointer['checked_at']})
    snapshots=sorted(p for p in (ROOT/'snapshots').iterdir() if re.fullmatch(PATTERN,p.name) and p.is_dir())
    for old in snapshots[:-4]: shutil.rmtree(old)
    print(json.dumps({'ok':True,'generation':generation,'files':len(manifest['files'])}))
if __name__=='__main__':
    import fcntl
    os.umask(0o077)
    with open('/run/lock/haidou-standby-pull.lock','w') as lock:
        try: fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError: raise SystemExit(0)
        try: pull()
        except Exception as error:
            atomic_json(ROOT/'pull-status.json',{'ok':False,'checked_at':int(time.time()),'error_type':type(error).__name__})
            raise SystemExit('Standby file pull failed; last verified snapshot is preserved')
