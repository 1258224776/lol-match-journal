"""Deterministic browser projections; canonical downloadable snapshots stay intact."""
import hashlib
import json
import pathlib
import re
import os
import tempfile
import gc


def write(path, value):
    raw = json.dumps(value, ensure_ascii=False, separators=(',', ':')).encode()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.parent.chmod(0o755)
    fd, temp = tempfile.mkstemp(prefix='.view-', dir=path.parent)
    try:
        with os.fdopen(fd, 'wb') as stream:
            stream.write(raw)
        os.chmod(temp, 0o644)
        os.replace(temp, path)  # avoid writing through the staging tree's hardlinks
    finally:
        if os.path.exists(temp):
            os.unlink(temp)
    return hashlib.sha256(raw).hexdigest()


def materialize(root):
    root = pathlib.Path(root)
    made = 0
    for base in (root, root / 'history'):
        index_path = base / 'index.json'
        if not index_path.is_file():
            continue
        index = json.loads(index_path.read_text(encoding='utf-8'))
        entries = ([index['current'], *index.get('history', [])] if 'current' in index else index.get('snapshots', []))
        for entry in entries:
            digest = entry.get('sha256', '')
            if not re.fullmatch('[a-f0-9]{64}', digest) or entry.get('file') != 'snapshots/' + digest + '.json':
                raise ValueError('Invalid source snapshot')
            target = base / 'browser-v1' / (digest + '.json')
            if target.exists():
                continue  # versioned projections are immutable and survive later imports
            raw = (base / entry['file']).read_bytes()
            if hashlib.sha256(raw).hexdigest() != digest:
                raise ValueError('Snapshot checksum mismatch')
            full = json.loads(raw)
            del raw
            if full.get('schema') != 'haidou-data/v1' or full.get('game_patch') != entry.get('game_patch'):
                raise ValueError('Snapshot scope mismatch')
            summary = {**full, 'patches': [], 'catalogue': {**full['catalogue'], 'items': {}},
                       'official': {**full['official'], 'champion_details': {}, 'heroes': []}}
            community = full.get('community')
            if community:
                summary['community'] = {**community, 'champion_augments': {}, 'builds': {}}
            def save(value):
                encoded = json.dumps(value, ensure_ascii=False, separators=(',', ':')).encode()
                key = hashlib.sha256(encoded).hexdigest()
                file = 'snapshots/' + key + '.json'
                if not (base / file).exists():
                    write(base / file, value)
                return {'file': file, 'sha256': key}
            views = {'schema': 'haidou-browser-views/v1', 'source_sha256': digest,
                     'summary': save(summary), 'notes': save(full.get('patches', [])), 'heroes': {}}
            for hero, rows in (community or {}).get('champion_augments', {}).items():
                if not re.fullmatch('[1-9][0-9]{0,6}', hero):
                    raise ValueError('Invalid champion ID')
                views['heroes'][hero] = save(rows)
            write(target, views)  # publish pointers only after all checked content exists
            made += 1
            # Release a full historical export before parsing the next one. The
            # offline importer runs with a bounded memory allowance.
            del full, summary, community, views
            gc.collect()
    return made


if __name__ == '__main__':
    import sys
    print('Browser projections created:', materialize(sys.argv[1]))
