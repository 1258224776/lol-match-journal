#!/usr/bin/env python3
"""Publish data-only generations; the primary pulls and atomically accepts them."""
import ctypes
import hashlib
import json
import os
import pathlib
import re
import shutil
import subprocess
import time
import uuid

GENERATION = r'[0-9]{8}T[0-9]{6}Z-[a-f0-9]{8}'
MAX_BYTES = 1024 * 1024 * 1024


def digest(path):
    h = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            h.update(block)
    return h.hexdigest()


def atomic_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name('.' + path.name + '.tmp')
    tmp.write_text(json.dumps(value, ensure_ascii=False, sort_keys=True), encoding='utf-8')
    tmp.chmod(0o644)
    tmp.replace(path)


def safe_path(name, channel):
    p = pathlib.PurePosixPath(name)
    if (channel not in ('catalog', 'stats') or not name or p.is_absolute() or
            str(p) != name or '\\' in name or any(ord(x) < 32 or ord(x) == 127 for x in name) or any(x.startswith('.') for x in p.parts)):
        raise ValueError('Invalid data path')
    if p.suffix.lower() not in ('.json', '.png', '.jpg', '.jpeg', '.webp', '.avif'):
        raise ValueError('Only data and raster images can be published')
    if channel == 'stats' and name != 'offline/index.json':
        raise ValueError('Statistics path is restricted')
    if channel == 'catalog' and p.parts[0] == 'offline':
        raise ValueError('Catalog cannot replace statistics')
    return p


def validate_file(path):
    if path.is_symlink() or not path.is_file():
        raise ValueError('Expected a regular data file')
    if path.suffix.lower() == '.json':
        json.loads(path.read_text(encoding='utf-8'))


def expire_generations(parent, current):
    for old in parent.iterdir():
        if (old.name != current and re.fullmatch(GENERATION, old.name) and
                old.is_dir() and not old.is_symlink() and time.time() - old.stat().st_mtime > 86400):
            shutil.rmtree(old)


def publish(source, export, channel):
    parent = export / channel
    parent.mkdir(parents=True, exist_ok=True)
    export.chmod(0o755)
    parent.chmod(0o755)
    previous_pointer = None
    previous = None
    previous_files = {}
    if (parent / 'latest.json').exists():
        previous_pointer = json.loads((parent / 'latest.json').read_text())
        if not re.fullmatch(GENERATION, previous_pointer.get('generation', '')):
            raise ValueError('Invalid previous generation')
        previous = parent / previous_pointer['generation']
        previous_files = verify_manifest(previous, previous_pointer, channel)['files']
    generation = time.strftime('%Y%m%dT%H%M%SZ', time.gmtime()) + '-' + uuid.uuid4().hex[:8]
    stage = parent / ('.' + generation)
    (stage / 'files').mkdir(parents=True)
    try:
        files = {}
        total = 0
        all_reused = previous is not None
        for source_file in sorted(source.rglob('*')):
            name = source_file.relative_to(source).as_posix()
            if any(part.startswith('.') for part in pathlib.PurePosixPath(name).parts):
                continue  # updater caches/locks are private implementation details
            if source_file.is_symlink():
                raise ValueError('Symlinks are not publishable')
            if not source_file.is_file():
                continue
            safe_path(name, channel)
            validate_file(source_file)
            total += source_file.stat().st_size
            if total > MAX_BYTES:
                raise ValueError('Generation exceeds configured size bound')
            destination = stage / 'files' / name
            destination.parent.mkdir(parents=True, exist_ok=True)
            metadata = {'size': source_file.stat().st_size, 'sha256': digest(source_file)}
            old = previous / 'files' / name if previous else None
            if (old and previous_files.get(name) == metadata and not old.is_symlink() and
                    old.is_file() and digest(old) == metadata['sha256']):
                os.link(old, destination)
            else:
                all_reused = False
                shutil.copyfile(source_file, destination)
            destination.chmod(0o644)
            files[name] = {'size': destination.stat().st_size, 'sha256': digest(destination)}
        if not files:
            raise ValueError('Empty generations cannot replace good data')
        if all_reused and files == previous_files:
            expire_generations(parent, previous_pointer['generation'])
            return previous_pointer
        manifest = {'schema': 1, 'channel': channel, 'generation': generation,
                    'created_at': int(time.time()), 'files': files}
        atomic_json(stage / 'manifest.json', manifest)
        pointer = {'generation': generation, 'sha256': digest(stage / 'manifest.json')}
        for directory in [stage, *(p for p in stage.rglob('*') if p.is_dir())]:
            directory.chmod(0o755)
        stage.replace(parent / generation)
        if previous:
            os.utime(previous, None)  # retirement time, so pinned pulls retain a full day
        atomic_json(parent / 'latest.json', pointer)
        # Immutable generations allow in-flight pulls to finish. Keep a day's outputs.
        expire_generations(parent, generation)
        return pointer
    finally:
        if stage.exists():
            shutil.rmtree(stage)


def verify_manifest(snapshot, pointer, channel):
    if not re.fullmatch(GENERATION, pointer.get('generation', '')):
        raise ValueError('Invalid generation')
    if digest(snapshot / 'manifest.json') != pointer.get('sha256'):
        raise ValueError('Manifest checksum mismatch')
    manifest = json.loads((snapshot / 'manifest.json').read_text())
    if (manifest.get('schema') != 1 or manifest.get('channel') != channel or
            manifest.get('generation') != pointer['generation']):
        raise ValueError('Manifest identity mismatch')
    if type(manifest.get('created_at')) is not int or not 0 < manifest['created_at'] <= time.time() + 300:
        raise ValueError('Invalid generation timestamp')
    files = manifest['files']
    if (not files or len(files) > 20000 or
            any(type(m.get('size')) is not int or not 0 <= m['size'] <= 128 * 1024**2 or
                not re.fullmatch('[a-f0-9]{64}', m.get('sha256', '')) for m in files.values()) or
            sum(m['size'] for m in files.values()) > MAX_BYTES):
        raise ValueError('Generation size is invalid')
    for name in files:
        safe_path(name, channel)
    return manifest


def verify(snapshot, pointer, channel):
    manifest = verify_manifest(snapshot, pointer, channel)
    files = manifest['files']
    actual = set()
    for p in snapshot.rglob('*'):
        if p.is_symlink():
            raise ValueError('Unexpected symlink')
        if p.is_file():
            actual.add(p.relative_to(snapshot).as_posix())
    if actual != {'manifest.json'} | {'files/' + n for n in files}:
        raise ValueError('Unexpected files in generation')
    for name, meta in files.items():
        path = snapshot / 'files' / safe_path(name, channel)
        validate_file(path)
        if path.stat().st_size != meta['size'] or digest(path) != meta['sha256']:
            raise ValueError('Data checksum mismatch')
    return manifest


def prepare(live, snapshot, manifest):
    stage = live.with_name('.' + live.name + '-' + uuid.uuid4().hex)
    try:
        if live.is_symlink() or any(p.is_symlink() for p in live.rglob('*')):
            raise ValueError('Live data tree must not contain symlinks')
        if live.exists():
            shutil.copytree(live, stage, copy_function=os.link)
        else:
            stage.mkdir(parents=True)
        for name in manifest['files']:
            target = stage / name
            target.parent.mkdir(parents=True, exist_ok=True)
            temp = target.with_name('.' + target.name + '.incoming')
            shutil.copyfile(snapshot / 'files' / name, temp)
            temp.chmod(0o644)
            temp.replace(target)  # never write through a hardlink to the live tree
        for folder in [stage, *(p for p in stage.rglob('*') if p.is_dir())]:
            folder.chmod(0o755)
        return stage
    except Exception:
        if stage.exists():
            shutil.rmtree(stage)
        raise


def activate(stage, live):
    if not live.exists():
        stage.replace(live)
        return
    # Linux renameat2(RENAME_EXCHANGE) makes the entire data tree switch at once.
    libc = ctypes.CDLL(None, use_errno=True)
    rename = libc.renameat2
    rename.argtypes = [ctypes.c_int, ctypes.c_char_p, ctypes.c_int, ctypes.c_char_p, ctypes.c_uint]
    if rename(-100, os.fsencode(stage), -100, os.fsencode(live), 2):
        raise OSError(ctypes.get_errno(), 'Atomic data activation failed')


def commit(stage, live, status_file, accepted):
    existed = live.exists()
    activate(stage, live)
    try:
        atomic_json(status_file, accepted)
    except Exception:
        if existed:
            activate(stage, live)  # exchange the previous live tree back
        else:
            live.replace(stage)
        raise
    if stage.exists():
        shutil.rmtree(stage)


def pull(config):
    root = pathlib.Path(config['receive_root'])
    root.mkdir(parents=True, exist_ok=True)
    root.chmod(0o700)
    live = pathlib.Path(config['live_catalog'])
    status_file = root / 'accepted.json'
    accepted = json.loads(status_file.read_text()) if status_file.exists() else {}
    results = {}
    def fetch(remote, local, names=None):
        extra = ['--files-from=-'] if names is not None else ['--max-size=4m']
        subprocess.run(['rsync', '-rt', '--checksum', '--timeout=120', '--max-size=128m', *extra,
                        '-e', 'ssh -F ' + config['ssh_config'],
                        'haidou-offline:' + remote, str(local)], check=True, timeout=900,
                       input=('\n'.join(names) + '\n').encode() if names is not None else None,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for channel in ('catalog', 'stats'):
        stage = None
        try:
            pointer_file = root / (channel + '.json')
            fetch(channel + '/latest.json', pointer_file)
            pointer = json.loads(pointer_file.read_text())
            if not re.fullmatch(GENERATION, pointer.get('generation', '')):
                raise ValueError('Invalid generation')
            previous = accepted.get(channel, {})
            if previous.get('generation') == pointer['generation']:
                results[channel] = {'changed': False, **previous}
                continue
            snapshot = root / channel
            snapshot.mkdir(exist_ok=True)
            remote = channel + '/' + pointer['generation'] + '/'
            (snapshot / 'manifest.json').unlink(missing_ok=True)
            fetch(remote + 'manifest.json', snapshot / 'manifest.json')
            manifest = verify_manifest(snapshot, pointer, channel)
            if manifest['created_at'] < previous.get('created_at', 0):
                raise ValueError('Refusing older offline results')
            files_root = snapshot / 'files'
            files_root.mkdir(exist_ok=True)
            expected = set(manifest['files'])
            for cached in files_root.rglob('*'):
                if cached.is_symlink() or (cached.is_file() and cached.relative_to(files_root).as_posix() not in expected):
                    cached.unlink()
            # Check the bounded manifest before downloading only its validated files.
            # Reuse the last verified files so ordinary updates transfer changed data.
            fetch(remote + 'files/', str(files_root) + '/', sorted(expected))
            verify(snapshot, pointer, channel)
            stage = prepare(live, snapshot, manifest)
            if channel == 'catalog':
                from web_views import materialize
                materialize(stage)
            next_accepted = {**accepted, channel: {**pointer, 'created_at': manifest['created_at'], 'accepted_at': int(time.time())}}
            commit(stage, live, status_file, next_accepted)
            accepted = next_accepted
            results[channel] = {'changed': True, **accepted[channel]}
        except Exception as error:
            results[channel] = {'error_type': type(error).__name__}
        finally:
            if stage and stage.exists():
                shutil.rmtree(stage)
    atomic_json(root / 'status.json', {'checked_at': int(time.time()), 'channels': results})
    print(json.dumps(results))
    if any('error_type' in r for r in results.values()):
        raise RuntimeError('An offline result was unavailable; retained previous data')


if __name__ == '__main__':
    import fcntl
    import sys
    with open('/run/lock/haidou-offline-pull.lock', 'w') as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise SystemExit(0)
        pull(json.loads(pathlib.Path(sys.argv[1]).read_text()))
