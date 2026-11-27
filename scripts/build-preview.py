"""Build the standalone HTML prototype; all assets remain offline-capable."""
import base64
import html as html_tools
import json
import mimetypes
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PREVIEW = ROOT / 'web' / 'preview'
ASSET_DIR = PREVIEW / 'assets'
manifest = json.loads((ASSET_DIR / 'manifest.json').read_text(encoding='utf-8-sig'))


def data_url(name):
    path = ASSET_DIR / name
    mime = mimetypes.guess_type(name)[0] or 'application/octet-stream'
    return 'data:' + mime + ';base64,' + base64.b64encode(path.read_bytes()).decode()


fonts = '\n'.join(
    '@font-face{font-family:Barlow;font-style:' + style + ';font-weight:' + weight +
    ';font-display:swap;src:url("' + data_url(manifest['fonts'][key]) + '") format("truetype");}'
    for key, style, weight in [('bold', 'normal', '700'), ('italic', 'italic', '800')]
)
replacements = {
    '/*__FONTS__*/': fonts,
    '/*__CSS__*/': '\n'.join((PREVIEW / f).read_text(encoding='utf-8') for f in ['preview.css', 'sections.css']),
    '/*__ASSETS__*/': 'const ASSETS = ' + json.dumps({k: data_url(v) for k, v in manifest['images'].items()}) + ';',
    '/*__ECHARTS__*/': 'data:application/javascript;base64,' + base64.b64encode((ROOT / 'web/vendor/echarts/echarts.min.js').read_bytes()).decode(),
    '/*__SECTIONS__*/': (PREVIEW / 'sections.js').read_text(encoding='utf-8'),
    '/*__APP__*/': (PREVIEW / 'preview.js').read_text(encoding='utf-8'),
}
html = (PREVIEW / 'index.template.html').read_text(encoding='utf-8')
for marker, replacement in replacements.items():
    assert html.count(marker) == 1, marker
    html = html.replace(marker, replacement)
licenses = '\n\n'.join(path.read_text(encoding='utf-8') for path in [ROOT / 'web/vendor/echarts/LICENSE', ROOT / 'web/vendor/echarts/NOTICE', ASSET_DIR / 'OFL.txt'])
html = html.replace('</body>', '<template id="third-party-licenses"><pre>' + html_tools.escape(licenses) + '</pre></template>\n</body>')
output = PREVIEW / 'hextech-data.html'
output.write_text(html, encoding='utf-8')
print(f'Built: {output} ({output.stat().st_size:,} bytes)')
