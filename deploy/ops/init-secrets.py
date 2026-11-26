#!/usr/bin/env python3
"""Generate missing credentials on the server; never print their values."""
import os
import pathlib
import secrets

if os.geteuid() != 0:
    raise SystemExit('Run as root on the cloud server')
root = pathlib.Path('/opt/lol/secrets')
if root.is_symlink():
    raise SystemExit('Refusing symlink secret directory')
root.mkdir(mode=0o700, parents=True, exist_ok=True)
root.chmod(0o700)
for name in ('postgres_admin', 'postgres_app', 'redis_password', 'api_token'):
    path = root / name
    if path.is_symlink():
        raise SystemExit('Refusing symlink credential')
    if not path.exists():
        with path.open('x') as stream:
            stream.write(secrets.token_hex(32) + '\n')
    path.chmod(0o444)
print('Credential files ready; existing values preserved.')
