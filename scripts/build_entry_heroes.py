"""Build a small public carousel index from verified, existing champion artwork."""
import json
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]

def build_entry_heroes(manifest=None, root=ROOT):
    web = root / 'web'
    if manifest is None:
        manifest = json.loads((web / 'game-assets/manifest.json').read_text(encoding='utf-8'))
    heroes, seen = [], set()
    for hero in sorted(manifest['current']['champion'].values(), key=lambda h: int(h['id'])):
        src = hero.get('splash', '')
        if not src.startswith('/game-assets/images/') or src in seen:
            continue
        file = (web / src.lstrip('/')).resolve()
        if not file.is_relative_to((web / 'game-assets/images').resolve()) or not file.is_file():
            continue
        with Image.open(file) as image:
            width, height = image.size
            image.verify()
        if width < 900 or height < 500:
            continue
        heroes.append({'id': int(hero['id']), 'name': hero['name'], 'title': hero.get('title', ''), 'alias': hero.get('alias', ''), 'src': src})
        seen.add(src)
    if len(heroes) < 4:
        raise ValueError('Need at least four verified full-size hero images')
    target = web / 'ui/hero-rotation.json'
    target.write_text(json.dumps({'schema': 1, 'heroes': heroes}, ensure_ascii=False, separators=(',', ':'))+'\n', encoding='utf-8')
    return len(heroes)

if __name__ == '__main__':
    print('Verified carousel heroes:', build_entry_heroes())
