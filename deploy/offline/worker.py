#!/usr/bin/env python3
"""Bounded offline jobs. Never write to/promote the business replica."""
import json
import os
import pathlib
import shutil
import subprocess
import sys
import time
import uuid

from exchange import atomic_json, digest, publish


def run(args, **kwargs):
    return subprocess.run(args, check=True, timeout=kwargs.pop('timeout', 900), **kwargs)


def pg(config, tool):
    return ['docker', 'compose', '-f', config['standby_compose'], 'exec', '-T', 'postgres',
            tool, '-p', str(config['standby_port']), '-U', 'postgres']


def sql(config, statement):
    return subprocess.check_output(pg(config, 'psql') + ['-X', '-qAt', '-v', 'ON_ERROR_STOP=1',
                                   '-d', 'lol', '-c', statement], text=True, timeout=150)


def assert_replica(config):
    if sql(config, 'SELECT pg_is_in_recovery();').strip() != 't':
        raise RuntimeError('Offline jobs require the read-only replica')


def backup(config):
    assert_replica(config)
    root = pathlib.Path(config['backups'])
    root.mkdir(parents=True, exist_ok=True)
    root.chmod(0o700)
    if shutil.disk_usage(root).free < 2 * 1024**3:
        raise RuntimeError('Insufficient backup disk headroom')
    name = 'replica-' + time.strftime('%Y%m%dT%H%M%SZ', time.gmtime()) + '.dump'
    path = root / name
    temp = root / (name + '.incoming')
    try:
        with temp.open('wb') as stream:
            run(pg(config, 'pg_dump') + ['-d', 'lol', '-Fc'], stdout=stream, timeout=1800)
        if not temp.stat().st_size:
            raise RuntimeError('Empty backup')
        with temp.open('rb') as stream:
            run(pg(config, 'pg_restore') + ['--list'], stdin=stream, stdout=subprocess.DEVNULL)
        temp.chmod(0o600)
        temp.replace(path)
        meta = {'file': name, 'sha256': digest(path), 'size': path.stat().st_size,
                'created_at': int(time.time()), 'source': 'independent_replica_dump'}
        atomic_json(root / (name + '.json'), meta)
        atomic_json(root / 'latest.json', meta)
        # Expire only our paired, completed dumps after a new verified dump exists.
        cutoff = time.time() - int(config.get('backup_days', 14)) * 86400
        for old in root.glob('replica-*.dump'):
            if old != path and old.stat().st_mtime < cutoff:
                old.unlink()
                old.with_suffix('.dump.json').unlink(missing_ok=True)
        return meta
    finally:
        temp.unlink(missing_ok=True)


def drill(config):
    root = pathlib.Path(config['backups'])
    meta = json.loads((root / 'latest.json').read_text())
    name = meta['file']
    if pathlib.Path(name).name != name or not name.startswith('replica-') or not name.endswith('.dump'):
        raise ValueError('Invalid backup name')
    path = root / name
    if digest(path) != meta['sha256']:
        raise ValueError('Backup checksum mismatch')
    if shutil.disk_usage(root).free < max(2 * 1024**3, meta['size'] * 12):
        raise RuntimeError('Insufficient isolated restore space')
    container = 'haidou-offline-drill-' + uuid.uuid4().hex[:10]
    try:
        run(['docker', 'run', '-d', '--name', container, '--label', 'haidou.offline=restore-drill',
             '--network', 'none', '--memory', '256m', '--memory-swap', '384m', '--cpus', '0.5',
             '--pids-limit', '96', '--security-opt', 'no-new-privileges:true',
             '-e', 'POSTGRES_HOST_AUTH_METHOD=trust', '-e', 'PGDATA=/var/lib/postgresql/data',
             config['postgres_image'], 'postgres', '-c', 'shared_buffers=32MB', '-c', 'max_connections=10'],
            stdout=subprocess.DEVNULL)
        for _ in range(60):
            check = subprocess.run(['docker', 'exec', container, 'pg_isready', '-U', 'postgres'],
                                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=5)
            if check.returncode == 0:
                break
            time.sleep(1)
        else:
            raise RuntimeError('Restore container did not become ready')
        run(['docker', 'exec', container, 'createdb', '-U', 'postgres', 'restore_check'])
        with path.open('rb') as stream:
            run(['docker', 'exec', '-i', container, 'pg_restore', '-U', 'postgres', '-d', 'restore_check',
                 '--no-owner', '--no-acl', '--exit-on-error'], stdin=stream, timeout=1800)
        # Constraints are recreated by pg_restore; additionally inspect expected business tables.
        query = "SELECT json_build_object('users',(SELECT count(*) FROM users),'accounts',(SELECT count(*) FROM user_game_accounts),'matches',(SELECT count(*) FROM matches),'participants',(SELECT count(*) FROM match_participants),'augments',(SELECT count(*) FROM match_augments),'orphan_participants',(SELECT count(*) FROM match_participants p LEFT JOIN matches m USING(game_id) WHERE m.game_id IS NULL));"
        counts = json.loads(subprocess.check_output(['docker', 'exec', container, 'psql', '-XAt',
                            '-U', 'postgres', '-d', 'restore_check', '-c', query], text=True, timeout=60))
        if counts['orphan_participants']:
            raise RuntimeError('Restore integrity check failed')
        return {'backup': name, 'sha256': meta['sha256'], 'counts': counts, 'restored': True}
    finally:
        # Random per-run name and label ensure we only remove this disposable container/volume.
        info = subprocess.run(['docker', 'inspect', '--format', '{{index .Config.Labels "haidou.offline"}}',
                               container], capture_output=True, text=True, timeout=10)
        if info.returncode == 0 and info.stdout.strip() == 'restore-drill':
            run(['docker', 'rm', '-fv', container], stdout=subprocess.DEVNULL, timeout=90)


def stats(config):
    assert_replica(config)
    result = json.loads(sql(config, pathlib.Path(__file__).with_name('stats.sql').read_text()))
    if result.get('schema') != 'haidou-offline-stats/v1':
        raise ValueError('Statistics schema mismatch')
    root = pathlib.Path(config['work']) / 'stats'
    atomic_json(root / 'offline/index.json', result)
    return publish(root, pathlib.Path(config['export']), 'stats')


def catalog(config, job):
    root = pathlib.Path(config['work']) / 'catalog'
    root.mkdir(parents=True, exist_ok=True)
    binary = config['data_binary']
    if job == 'data':
        args = ['update', '-out', str(root), '-aramhex', '-deadline', '10m', '-concurrency', '2']
    elif job == 'announcements':
        args = ['announcements', '-out', str(root / 'announcements'), '-deadline', '35m', '-concurrency', '2']
    elif job == 'history':
        binary = config['history_binary']
        args = ['history', '-out', str(root / 'history'), '-deadline', '15m']
    else:
        raise ValueError('Unknown catalog job')
    run([binary, *args, '-interval', '500ms', '-request-timeout', '90s'], timeout=2200)
    return publish(root, pathlib.Path(config['export']), 'catalog')


def main():
    import fcntl
    job, file = sys.argv[1:]
    if job not in ('backup', 'drill', 'stats', 'data', 'history', 'announcements', 'publish'):
        raise SystemExit('Unknown offline job')
    config = json.loads(pathlib.Path(file).read_text())
    os.umask(0o077)
    with open('/run/lock/haidou-offline-work.lock', 'w') as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | (0 if job in ('backup', 'drill') else fcntl.LOCK_NB))
        except BlockingIOError:
            print('Another offline job is running; this timer will retry on its next run')
            return
        result = {'job': job, 'started_at': int(time.time())}
        try:
            if job == 'backup':
                detail = backup(config)
            elif job == 'drill':
                detail = drill(config)
            elif job == 'stats':
                detail = stats(config)
            elif job == 'publish':
                detail = publish(pathlib.Path(config['work']) / 'catalog', pathlib.Path(config['export']), 'catalog')
            else:
                detail = catalog(config, job)
            result.update(ok=True, result=detail)
        except Exception as error:
            result.update(ok=False, error_type=type(error).__name__)
        result['finished_at'] = int(time.time())
        atomic_json(pathlib.Path(config['work']) / 'status' / (job + '.json'), result)
        print(json.dumps(result))
        return 0 if result['ok'] else 1


if __name__ == '__main__':
    sys.exit(main())
