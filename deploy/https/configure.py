#!/usr/bin/env python3
"""Promote the existing private Compose site to HTTPS without replacing resources/data."""
import argparse
import datetime
import json
import os
from pathlib import Path
import re
import shutil
import subprocess

import yaml


def run(*args):
    subprocess.run(args, check=True)


def render(source, domain):
    # Reuse the complete current static/cache/API configuration.
    marker = '    server {\n        listen 8080 default_server;'
    private_marker = '    server {\n        listen 8081;'
    assert source.count(marker) == source.count(private_marker) == 1
    prefix = source[:source.index(marker)]
    private = source[source.index(private_marker):].rstrip()
    assert private.endswith('\n}')
    private = private[:-2]  # remove only the outer http closing brace
    public = f'''    server {{
        listen 8080 default_server;
        server_name {domain} www.{domain};
        location = /healthz {{ access_log off; default_type text/plain; return 200 "ok\\n"; }}
        location ^~ /.well-known/acme-challenge/ {{ root /srv/www; try_files $uri =404; }}
        location / {{ return 308 https://{domain}$request_uri; }}
    }}
    server {{
        listen 8443 ssl default_server;
        ssl_reject_handshake on;
    }}
    server {{
        listen 8443 ssl;
        http2 on;
        server_name www.{domain};
        ssl_certificate /etc/nginx/tls/fullchain.pem;
        ssl_certificate_key /etc/nginx/tls/privkey.pem;
        return 308 https://{domain}$request_uri;
    }}
'''
    tls = private.replace('listen 8081;', 'listen 8443 ssl;\n        http2 on;', 1).replace(
        'server_name _;', f'''server_name {domain};
        ssl_certificate /etc/nginx/tls/fullchain.pem;
        ssl_certificate_key /etc/nginx/tls/privkey.pem;
        add_header Strict-Transport-Security "max-age=2592000" always;''', 1)
    # Large executable is a mutable release URL: always revalidate it.
    return (prefix + '    ssl_protocols TLSv1.2 TLSv1.3;\n'
            '    ssl_session_cache shared:TLS:5m;\n    ssl_session_timeout 1d;\n'
            '    ssl_session_tickets off;\n' + public + private + '\n' + tls + '\n}\n')


def main():
    p = argparse.ArgumentParser()
    p.add_argument('action', choices=['prepare', 'activate', 'rollback'])
    p.add_argument('--root', default='/opt/lol')
    p.add_argument('--domain', required=True)
    a = p.parse_args()
    if not re.fullmatch(r'[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,63}', a.domain):
        raise SystemExit('Invalid domain')
    root = Path(a.root).resolve()
    if not re.fullmatch(r'/[a-zA-Z0-9/_-]+', str(root)):
        raise SystemExit('Application root must be a plain absolute path')
    os.chdir(root)
    nginx = root/'nginx/nginx.conf'
    compose = root/'compose.yaml'
    state_dir = Path('/var/lib/haidou-https')
    state_dir.mkdir(mode=0o700, exist_ok=True)
    state_file = state_dir/'state.json'
    if a.action == 'prepare':
        if state_file.exists():
            raise SystemExit('HTTPS deployment state already exists; inspect before repeating')
        backup = Path('/var/backups/lol')/('https-'+datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ'))
        backup.mkdir(mode=0o700)
        for file in (nginx, compose):
            shutil.copy2(file, backup/file.name)
        state_file.write_text(json.dumps({'root': str(root), 'domain': a.domain, 'backup': str(backup), 'phase': 'prepared'}))
        state_file.chmod(0o600)
        source = nginx.read_text()
        marker = '        location /api/ { default_type application/json;'
        assert source.count(marker) == 1
        source = source.replace(marker, '        location ^~ /.well-known/acme-challenge/ { root /srv/www; try_files $uri =404; }\n'+marker)
        (root/'web/.well-known/acme-challenge').mkdir(parents=True, exist_ok=True)
        nginx.write_text(source)  # retain inode: Docker bind mount
        try:
            run('docker', 'exec', 'lol-nginx-1', 'nginx', '-t')
            run('docker', 'exec', 'lol-nginx-1', 'nginx', '-s', 'reload')
        except Exception:
            nginx.write_bytes((backup/'nginx.conf').read_bytes())
            state_file.unlink()
            raise
        print(json.dumps({'prepared': True, 'backup': str(backup)}))
        return
    state = json.loads(state_file.read_text())
    assert state['root'] == str(root) and state['domain'] == a.domain
    backup = Path(state['backup'])
    if a.action == 'rollback':
        nginx.write_bytes((backup/'nginx.conf').read_bytes())
        compose.write_bytes((backup/'compose.yaml').read_bytes())
        run('docker', 'compose', 'up', '-d', '--no-deps', '--wait', 'backend', 'nginx')
        state['phase'] = 'rolled_back'
    else:
        assert state['phase'] == 'prepared', 'Inspect existing activation before repeating'
        lineage = Path('/etc/letsencrypt/live')/a.domain
        run('openssl', 'x509', '-in', str(lineage/'fullchain.pem'), '-checkend', '86400', '-noout')
        tls = root/'nginx/tls'
        tls.mkdir(mode=0o750, exist_ok=True)
        os.chown(tls, 0, 101)
        for name, mode in [('fullchain.pem', 0o644), ('privkey.pem', 0o640)]:
            shutil.copyfile(lineage/name, tls/name)
            os.chown(tls/name, 0, 101)
            (tls/name).chmod(mode)
        original = yaml.safe_load((backup/'compose.yaml').read_text())
        services = original['services']
        services['nginx']['ports'].append('443:8443')
        services['nginx']['volumes'].append('./nginx/tls:/etc/nginx/tls:ro')
        services['backend']['environment']['COOKIE_SECURE'] = 'true'
        nginx.write_text(render((backup/'nginx.conf').read_text(), a.domain))
        compose.write_text(yaml.safe_dump(original, sort_keys=False))
        try:
            run('docker', 'compose', 'config', '-q')
            run('docker', 'compose', 'run', '--rm', '--no-deps', '--entrypoint', 'nginx', 'nginx', '-t')
            run('docker', 'compose', 'up', '-d', '--no-deps', '--wait', '--wait-timeout', '120', 'backend', 'nginx')
        except Exception:
            nginx.write_bytes((backup/'nginx.conf').read_bytes())
            compose.write_bytes((backup/'compose.yaml').read_bytes())
            run('docker', 'compose', 'up', '-d', '--no-deps', 'backend', 'nginx')
            raise
        settings = Path('/etc/haidou-https.conf')
        settings.write_text(f'SITE_DOMAIN={a.domain}\nAPP_ROOT={root}\n')
        settings.chmod(0o600)
        hook = Path('/etc/letsencrypt/renewal-hooks/deploy/haidou-nginx')
        hook.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(Path(__file__).with_name('renew-certificate.sh'), hook)
        hook.chmod(0o700)
        run('systemctl', 'enable', '--now', 'certbot.timer')
        state['phase'] = 'active'
    state_file.write_text(json.dumps(state))
    print(json.dumps({'phase': state['phase'], 'backup': str(backup)}))


if __name__ == '__main__':
    main()
