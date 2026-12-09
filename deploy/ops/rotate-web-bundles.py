#!/usr/bin/env python3
"""Archive obsolete content-addressed bundles after a successful web release."""
import argparse
import fcntl
import json
from pathlib import Path
import re
import time

ASSET = r'site\.[a-f0-9]{20}\.(?:css|js)'


def rotate(web, state, archive):
    # Both entry points share the bundle directory. Observe a complete release
    # before rotating, and keep the last three observed release sets.
    active = set()
    for page in ('index.html', 'match.html'):
        paths = re.findall(r'/bundles/(' + ASSET + r')["?]', (web / page).read_text())
        if {Path(name).suffix for name in paths} != {'.css', '.js'}:
            raise ValueError('Missing bundle references in ' + page)
        active.update(paths)
    bundles = web / 'bundles'
    if not all((bundles / name).is_file() for name in active):
        raise ValueError('A published bundle is missing')
    state.mkdir(mode=0o700, parents=True, exist_ok=True)
    with (state / 'lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        history_file = state / 'history.json'
        history = json.loads(history_file.read_text()) if history_file.exists() else []
        current = sorted(active)
        if not history or current != history[-1]:
            history = (history + [current])[-3:]
            temp = state / 'history.tmp'
            temp.write_text(json.dumps(history) + '\n')
            temp.replace(history_file)
        if len(history) < 3:
            return 0
        keep = set().union(*history)
        cutoff = time.time() - 7 * 86400
        moved = 0
        for path in bundles.iterdir():
            name = path.name.removesuffix('.gz')
            if not re.fullmatch(ASSET, name) or name in keep or path.is_symlink() or not path.is_file():
                continue
            if path.stat().st_mtime >= cutoff:
                continue
            archive.mkdir(mode=0o700, parents=True, exist_ok=True)
            dest = archive / path.name
            if dest.exists() and dest.read_bytes() != path.read_bytes():
                raise ValueError('Archive conflict for ' + path.name)
            path.replace(dest)
            moved += 1
        return moved


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--web', type=Path, default=Path('/opt/lol/web'))
    parser.add_argument('--state', type=Path, default=Path('/var/lib/haidou-bundles'))
    parser.add_argument('--archive', type=Path, default=Path('/var/backups/lol/archived-bundles'))
    args = parser.parse_args()
    print('Archived bundle files:', rotate(args.web, args.state, args.archive))
