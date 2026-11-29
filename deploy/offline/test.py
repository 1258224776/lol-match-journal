#!/usr/bin/env python3
"""Run synthetic integration tests on the auxiliary host in disposable containers."""
import json
import os
import pathlib
import secrets
import subprocess
import sys
import time
import uuid


def main(config):
    import fcntl
    os.umask(0o077)
    with open('/run/lock/haidou-offline-work.lock', 'w') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        suffix = uuid.uuid4().hex[:10]
        project = 'haidou-offline-test-' + suffix
        root = pathlib.Path(config['work']) / 'tests' / suffix
        root.mkdir(parents=True)
        binary = pathlib.Path(config['test_binary'])
        if not binary.is_file():
            raise ValueError('Build and install the Linux integration test binary first')
        for name in ('postgres_admin', 'postgres_app', 'redis_password'):
            p = root / name
            p.write_text(secrets.token_urlsafe(32))
            p.chmod(0o444)
        database = 'lol_verify_offline_' + suffix
        init = root / 'init.sh'
        init.write_text('''#!/bin/sh
set -eu
export APP_PASSWORD="$(cat /run/secrets/postgres_app)"
psql -v ON_ERROR_STOP=1 -U postgres -d postgres <<'SQL'
\\getenv password APP_PASSWORD
CREATE ROLE lol_app LOGIN PASSWORD :'password' NOSUPERUSER NOCREATEDB NOCREATEROLE;
CREATE DATABASE DATABASE OWNER lol_app;
SQL
'''.replace('DATABASE OWNER', database + ' OWNER'))
        init.chmod(0o755)
        mounts = [str(root / n) + ':/run/secrets/' + n + ':ro' for n in ('postgres_admin', 'postgres_app', 'redis_password')]
        base = {'labels': {'haidou.offline': 'synthetic-test'}, 'restart': 'no', 'cpus': 0.5, 'pids_limit': 96,
                'security_opt': ['no-new-privileges:true'], 'logging': {'driver': 'json-file', 'options': {'max-size': '5m', 'max-file': '1'}}}
        spec = {'name': project, 'services': {
            'postgres': {**base, 'image': config['postgres_image'], 'mem_limit': '256m',
                'environment': {'POSTGRES_PASSWORD_FILE': '/run/secrets/postgres_admin'},
                'volumes': mounts + [str(init) + ':/docker-entrypoint-initdb.d/init.sh:ro', 'testdata:/var/lib/postgresql/data'],
                'command': ['postgres', '-c', 'shared_buffers=32MB', '-c', 'work_mem=2MB', '-c', 'max_connections=20'],
                'healthcheck': {'test': ['CMD-SHELL', 'pg_isready -U postgres'], 'interval': '2s', 'timeout': '3s', 'retries': 40}},
            'redis': {**base, 'image': config['redis_image'], 'mem_limit': '80m', 'volumes': mounts,
                'entrypoint': ['/bin/sh', '-ec'], 'command': ['exec redis-server --save "" --appendonly no --maxmemory 32mb --requirepass "$(cat /run/secrets/redis_password)"']},
            'tester': {**base, 'image': config['postgres_image'], 'mem_limit': '256m', 'profiles': ['test'],
                'environment': {'TEST_DATABASE': database, 'TEST_REDIS_PREFIX': database, 'CAPACITY_TEST': 'no'},
                'entrypoint': ['/backend.test'], 'volumes': mounts + [str(binary) + ':/backend.test:ro']}
            }, 'networks': {'default': {'internal': True}}, 'volumes': {'testdata': {'labels': {'haidou.offline': 'synthetic-test'}}}}
        file = root / 'compose.json'
        file.write_text(json.dumps(spec))
        compose = ['docker', 'compose', '-p', project, '-f', str(file)]
        result = {'started_at': int(time.time()), 'ok': False, 'synthetic_only': True}
        try:
            subprocess.run(compose + ['up', '-d', '--wait', '--wait-timeout', '120'], check=True, timeout=180)
            for label, flags in (('migration', ['-test.run', '^TestV2DatabaseIntegration$']),
                                 ('full', ['-test.skip', '^TestV2DatabaseIntegration$'])):
                with (root / (label + '.log')).open('w') as output:
                    subprocess.run(compose + ['run', '--rm', '-T', 'tester', *flags, '-test.v', '-test.timeout=12m'],
                                   check=True, timeout=780, stdout=output, stderr=subprocess.STDOUT)
            result['ok'] = True
        finally:
            # This random project owns only its isolated containers/network/volume.
            check = json.loads(file.read_text())
            if check['name'] != project or check['services']['tester']['environment']['TEST_DATABASE'] != database:
                raise RuntimeError('Disposable project identity changed')
            subprocess.run(compose + ['--profile', 'test', 'down', '-v'], check=True, timeout=120)
            for name in ('postgres_admin', 'postgres_app', 'redis_password'):
                (root / name).unlink(missing_ok=True)
            result['finished_at'] = int(time.time())
            (root / 'result.json').write_text(json.dumps(result))
            print(json.dumps(result))


if __name__ == '__main__':
    main(json.loads(pathlib.Path(sys.argv[1]).read_text()))
