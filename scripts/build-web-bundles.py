"""Bundle existing plain CSS/JS without npm; keep source order and readable files.

Run after editing the files listed in web/ui/bundle-sources.json or web/app.js.
--check verifies that the committed entry point and bundles match their sources.
"""
from pathlib import Path
import argparse
import hashlib
import json
import re
import gzip

ROOT = Path(__file__).resolve().parents[1] / 'web'


def write_asset(target, content, check):
    if check:
        assert target.exists() and target.read_bytes() == content, 'Rebuild web assets: ' + target.name
    else:
        target.parent.mkdir(exist_ok=True, parents=True)
        target.write_bytes(content)
        target.with_name(target.name + '.gz').write_bytes(gzip.compress(content, mtime=0))


def bundle(sources, check, resources):
    tags = []
    for kind in ('css', 'js'):
        chunks = ['window.SiteResources=Object.freeze(' + json.dumps(resources) + ');'] if kind == 'js' else []
        for name in sources[kind]:
            source = (ROOT / name.lstrip('/')).resolve()
            if not source.is_relative_to(ROOT.resolve()) or source.suffix != '.' + kind:
                raise ValueError('Invalid bundle source: ' + name)
            text = source.read_text(encoding='utf-8-sig').replace('\r\n', '\n')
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
        write_asset(target, content, check)
        tags.append('<link rel="stylesheet" href="/bundles/' + name + '">' if kind == 'css' else
                    '<script src="/bundles/' + name + '" defer></script>')
    return tags


def entry(name, tags, marker, check):
    page = ROOT / name
    original = page.read_text(encoding='utf-8')
    rendered, count = re.subn('<!-- ' + marker + ':start -->.*?<!-- ' + marker + ':end -->',
                             '<!-- ' + marker + ':start -->\n' + '\n'.join(tags) + '\n<!-- ' + marker + ':end -->',
                             original, flags=re.S)
    assert count == 1, 'Missing bundle markers'
    if check:
        assert original == rendered, 'Rebuild web entry point'
    else:
        page.write_text(rendered, encoding='utf-8', newline='\n')


def build(check=False):
    # Only shipped public game references, never sessions or account/match records.
    resources = {}
    for source in ('game-assets/manifest.json', 'ui/mayhem-archive.json'):
        # Canonical LF bytes keep the same digest on Windows and Linux checkouts.
        content = (ROOT / source).read_text(encoding='utf-8').encode('utf-8')
        target = ROOT / 'game-assets/snapshots' / (hashlib.sha256(content).hexdigest() + '.json')
        write_asset(target, content, check)
        resources['/' + source] = '/' + target.relative_to(ROOT).as_posix()
    sources = json.loads((ROOT / 'ui/bundle-sources.json').read_text(encoding='utf-8'))
    tags = bundle(sources, check, resources)
    app_hash = hashlib.sha256((ROOT / 'app.js').read_text(encoding='utf-8').encode('utf-8')).hexdigest()[:20]
    tags.append('<script src="/app.js?v=' + app_hash + '" defer></script>')
    entry('index.html', tags, 'site-bundle', check)
    match_sources = json.loads((ROOT / 'ui/match-bundle-sources.json').read_text(encoding='utf-8'))
    match_tags = bundle(match_sources, check, resources)
    match_tags += ['<link rel="preload" as="fetch" crossorigin href="' + url + '">' for url in resources.values()]
    entry('match.html', match_tags, 'match-bundle', check)
    # Keep the same menu on both pages without an extra fragment fetch or duplicated source.
    homepage = (ROOT / 'index.html').read_text(encoding='utf-8')
    drawer = re.search(r'<dialog id="navDrawer".*?</dialog>', homepage, flags=re.S)[0]
    entry('match.html', [drawer], 'shared-navigation', check)
    if not check:
        for name in ('style.css', 'ui/entry-comic.js', 'index.html', 'match.html'):
            source = ROOT / name
            source.with_suffix(source.suffix + '.gz').write_bytes(gzip.compress(source.read_bytes(), mtime=0))
    print('PASS: bundles match sources' if check else 'Built homepage + match bundles and immutable public references.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--check', action='store_true')
    build(parser.parse_args().check)
