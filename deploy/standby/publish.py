#!/usr/bin/env python3
"""Publish protected, immutable runtime snapshots for the read-only standby."""
import fcntl, gzip, grp, hashlib, json, os, pathlib, re, shutil, subprocess, time, uuid
ROOT = pathlib.Path('/opt/lol')
EXPORT = pathlib.Path('/var/lib/haidou-replica/export')
GROUP = grp.getgrnam('haidou-replica').gr_gid
KEEP = 24
PREPARED_DIRECTORIES = set()
ALLOWED = ('compose.yaml', '.env', 'backend', 'nginx', 'postgres', 'redis', 'secrets', 'ops', 'tools', 'systemd', 'web', 'offline')

def digest(path):
    h = hashlib.sha256()
    with path.open('rb') as f:
        for chunk in iter(lambda:f.read(1024*1024), b''): h.update(chunk)
    return h.hexdigest()

def directory(path):
    if path in PREPARED_DIRECTORIES:
        return
    path.mkdir(parents=True, exist_ok=True)
    # Parents created by mkdir(parents=True) inherit root's restrictive umask.
    # Every directory inside the export must be traversable by its reader group.
    current = path
    while current == EXPORT or EXPORT in current.parents:
        if current in PREPARED_DIRECTORIES:
            break
        os.chown(current, 0, GROUP)
        current.chmod(0o750)
        PREPARED_DIRECTORIES.add(current)
        current = current.parent

def protect(path):
    os.chown(path, 0, GROUP)
    path.chmod(0o640)

def atomic_json(path, value):
    temp = path.with_name(path.name+'.tmp')
    temp.write_text(json.dumps(value, sort_keys=True))
    protect(temp)
    os.replace(temp, path)

def run(args):
    return subprocess.check_output(args, text=True).strip()

def source_files():
    entries = {}
    for name in ALLOWED:
        base = ROOT/name
        if not base.exists(): continue
        paths = [base] if base.is_file() else sorted(base.rglob('*'))
        for path in paths:
            if path.is_symlink(): raise RuntimeError('Symlinks are not supported in runtime snapshots')
            if not path.is_file() or path.name.endswith('.tmp') or path == ROOT/'secrets/replication_password': continue
            entries['runtime/'+path.relative_to(ROOT).as_posix()] = path
    backups = pathlib.Path('/var/backups/lol/postgres')
    for path in sorted(backups.glob('lol-*.dump*')):
        if path.suffix in ('.dump', '.sha256') and not path.is_symlink():
            entries['backups/'+path.name] = path
    return entries

def publish():
    for path in (EXPORT, EXPORT/'snapshots', EXPORT/'images'):
        directory(path)
    previous_pointer = json.loads((EXPORT/'latest.json').read_text()) if (EXPORT/'latest.json').is_file() else None
    previous = EXPORT/'snapshots'/previous_pointer['generation'] if previous_pointer else None
    previous_manifest = json.loads((previous/'manifest.json').read_text()) if previous else {'files':{}, 'images':{}}
    sources = source_files()
    files = {name:{'sha256':digest(path), 'size':path.stat().st_size, 'mode':path.stat().st_mode & 0o777} for name,path in sources.items()}
    images = {}
    for service in ('backend','nginx','postgres','redis'):
        info = json.loads(run(['docker','inspect','lol-'+service+'-1']))[0]
        image_id = info['Image']
        assert re.fullmatch(r'sha256:[a-f0-9]{64}',image_id)
        archive = EXPORT/'images'/(image_id[7:]+'.tar.gz')
        if not archive.exists():
            temporary = archive.with_suffix('.tmp')
            process = subprocess.Popen(['docker','image','save',image_id], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
            with gzip.open(temporary, 'wb', compresslevel=1) as target:
                shutil.copyfileobj(process.stdout, target, 1024*1024)
            if process.wait(): raise RuntimeError('Image export failed')
            protect(temporary)
            os.replace(temporary, archive)
        images[service] = {'id':image_id,'reference':info['Config']['Image'],'archive':archive.name,'sha256':digest(archive),'size':archive.stat().st_size}
    now = int(time.time())
    if files == previous_manifest['files'] and images == previous_manifest['images']:
        previous_pointer['checked_at'] = now
        atomic_json(EXPORT/'latest.json', previous_pointer)
        print(json.dumps({'changed':False,'generation':previous_pointer['generation'],'checked_at':now}))
        return
    generation = time.strftime('%Y%m%dT%H%M%SZ',time.gmtime())+'-'+uuid.uuid4().hex[:8]
    staging = EXPORT/'snapshots'/('.'+generation+'.incoming')
    directory(staging)
    try:
        for name, source in sources.items():
            destination = staging/name
            directory(destination.parent)
            old = previous/name if previous else None
            if old and previous_manifest['files'].get(name) == files[name]:
                os.link(old, destination)
            else:
                shutil.copyfile(source, destination)
                protect(destination)
                if digest(destination) != files[name]['sha256']:
                    raise RuntimeError('Runtime changed while snapshot was being built; retry later: '+name)
        # A second inventory catches files replaced/added during snapshot construction.
        current = source_files()
        if set(current) != set(sources) or any(digest(current[n]) != files[n]['sha256'] for n in current):
            raise RuntimeError('Runtime changed during snapshot; retry later')
        for service, meta in images.items():
            active = json.loads(run(['docker','inspect','lol-'+service+'-1']))[0]
            if active['Image'] != meta['id']:
                raise RuntimeError('Container version changed during snapshot; retry later')
        manifest = {'generation':generation,'created_at':now,'files':files,'images':images}
        atomic_json(staging/'manifest.json',manifest)
        final = EXPORT/'snapshots'/generation
        os.replace(staging,final)
        atomic_json(EXPORT/'latest.json',{'generation':generation,'manifest_sha256':digest(final/'manifest.json'),'published_at':now,'checked_at':now})
        snapshots = sorted(p for p in (EXPORT/'snapshots').iterdir() if re.fullmatch(r'[0-9]{8}T[0-9]{6}Z-[a-f0-9]{8}',p.name) and p.is_dir())
        for old in snapshots[:-KEEP]: shutil.rmtree(old)
        print(json.dumps({'changed':True,'generation':generation,'files':len(files),'checked_at':now}))
    finally:
        if staging.exists(): shutil.rmtree(staging)

if __name__ == '__main__':
    with open('/run/lock/haidou-replica-publish.lock','w') as lock:
        try: fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError: raise SystemExit(0)
        publish()
