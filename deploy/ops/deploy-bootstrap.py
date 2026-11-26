#!/usr/bin/env python3
"""Install an already compiled release. No source compilation or secret export."""
import datetime
import os
import pathlib
import secrets
import shutil
import subprocess
import sys

ROOT = pathlib.Path('/opt/lol')
stage = pathlib.Path(sys.argv[1]).resolve()
if os.geteuid() != 0 or not stage.is_relative_to('/opt/lol/staging'):
    raise SystemExit('Expected root and a release under /opt/lol/staging')
stamp = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
backup = ROOT / 'config-backups' / stamp
backup.mkdir(parents=True, mode=0o700)
for name in ('compose.yaml', 'nginx/nginx.conf'):
    dest = backup / name
    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(ROOT / name, dest)
subprocess.run(['/opt/lol/ops/backup.sh'], cwd=ROOT, check=True)
secret = ROOT / 'secrets/api_token'
if not secret.exists():
    with secret.open('x') as f:
        f.write(secrets.token_hex(32) + '\n')
    secret.chmod(0o444)
for rel in ('backend', 'web'):
    shutil.copytree(stage / rel, ROOT / rel, dirs_exist_ok=True)
for p in (ROOT / 'backend').iterdir():
    p.chmod(0o755 if p.name in ('server', 'store.test') else 0o644)
subprocess.run(['docker', 'build', '--network=none', '-t', 'lol-backend:0.1', 'backend'], cwd=ROOT, check=True)
for name in ('compose.yaml', 'nginx/nginx.conf'):
    shutil.copy2(stage / name, ROOT / name)
try:
    subprocess.run(['docker', 'compose', 'config', '-q'], cwd=ROOT, check=True)
    subprocess.run(['docker', 'compose', 'up', '-d', '--wait', '--wait-timeout', '180'], cwd=ROOT, check=True, timeout=240)
    # A bind-mounted configuration can change without recreation; force reload.
    subprocess.run(['docker', 'compose', 'exec', '-T', 'nginx', 'nginx', '-t'], cwd=ROOT, check=True)
    subprocess.run(['docker', 'compose', 'exec', '-T', 'nginx', 'nginx', '-s', 'reload'], cwd=ROOT, check=True)
except Exception:
    for name in ('compose.yaml', 'nginx/nginx.conf'):
        shutil.copy2(backup / name, ROOT / name)
    subprocess.run(['docker', 'compose', 'up', '-d', '--wait'], cwd=ROOT, check=False)
    raise
for name in ('ops/verify-infra.py', 'ops/verify-app.py', 'README.md'):
    if (stage / name).exists():
        shutil.copy2(stage / name, ROOT / name)
print('Release installed. Configuration backup:', backup)
