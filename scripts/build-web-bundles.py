"""Bundle existing plain CSS/JS without npm; keep source order and readable files.

Run after editing the files listed in web/ui/bundle-sources.json or web/app.js.
--check verifies that the committed entry point and bundles match their sources.
"""
from pathlib import Path
import argparse
import hashlib
import json
import re

ROOT = Path(__file__).resolve().parents[1] / 'web'


def build(check=False):
    sources = json.loads((ROOT / 'ui/bundle-sources.json').read_text(encoding='utf-8'))
    tags = []
    for kind in ('css', 'js'):
        chunks = []
        for name in sources[kind]:
            source = (ROOT / name.lstrip('/')).resolve()
            if not source.is_relative_to(ROOT.resolve()) or source.suffix != '.' + kind:
                raise ValueError('Invalid bundle source: ' + name)
            text = source.read_text(encoding='utf-8').replace('\r\n', '\n')
            if kind == 'css':
                # Relative CSS resources must keep resolving from the source directory.
                def url(match):
                    value = match[1].strip(' \"\'')
                    if value.startswith(('/', '#', 'data:', 'https:', 'http:')):
                        return match[0]
                    return 'url("/' + (source.parent / value).resolve().relative_to(ROOT.resolve()).as_posix() + '")'
                text = re.sub(r'url\(([^)]+)\)', url, text)
            chunks.append('/* ' + name + ' */\n' + text + ('\n;' if kind == 'js' else ''))
        content = ('\n'.join(chunks) + '\n').encode('utf-8')
        name = 'site.' + hashlib.sha256(content).hexdigest()[:20] + '.' + kind
        target = ROOT / 'bundles' / name
        if check:
            assert target.exists() and target.read_bytes() == content, 'Rebuild web bundles: ' + name
        else:
            target.parent.mkdir(exist_ok=True)
            target.write_bytes(content)
        tags.append('<link rel="stylesheet" href="/bundles/' + name + '">' if kind == 'css' else
                    '<script src="/bundles/' + name + '" defer></script>')
    app_hash = hashlib.sha256((ROOT / 'app.js').read_text(encoding='utf-8').encode('utf-8')).hexdigest()[:20]
    tags.append('<script src="/app.js?v=' + app_hash + '" defer></script>')
    page = ROOT / 'index.html'
    original = page.read_text(encoding='utf-8')
    rendered, count = re.subn(r'<!-- site-bundle:start -->.*?<!-- site-bundle:end -->',
                             '<!-- site-bundle:start -->\n' + '\n'.join(tags) + '\n<!-- site-bundle:end -->',
                             original, flags=re.S)
    assert count == 1, 'Missing bundle markers'
    if check:
        assert original == rendered, 'Rebuild web entry point'
    else:
        page.write_text(rendered, encoding='utf-8', newline='\n')
    print('PASS: bundles match sources' if check else 'Built CSS + UI bundles; app remains independently testable.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--check', action='store_true')
    build(parser.parse_args().check)
