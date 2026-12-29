"""Build the full-screen Hextech Comic Cinema 2026 Annual Summary.

Default: standalone offline preview (web/preview/haidou-2026-cinema.html).
With --web: CSP-safe production bundle (web/annual/2026.html + hashed external JS/CSS + .gz).
"""

import argparse
import base64
import gzip
import hashlib
import json
import os
import re
from io import BytesIO
from pathlib import Path

from annual_demo import demo_matches, demo_meta

WEB = Path(__file__).resolve().parents[1] / 'web'
PREVIEW = WEB / 'preview'
SOURCE = PREVIEW / 'annual-cinema'
WEB_OUT = WEB / 'annual'
WEB_FONTS = WEB_OUT / 'fonts'


def read(path):
    return path.read_text(encoding='utf-8-sig')


def inline(data, media):
    return f'data:{media};base64,' + base64.b64encode(data).decode('ascii')


def asset(path, web=False):
    if web:
        return os.path.relpath(path, WEB_OUT).replace('\\', '/')
    types = {'.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2'}
    return inline(path.read_bytes(), types[path.suffix])


def subset_woff2(font_path, text, weight=None):
    from fontTools import subset
    from fontTools.ttLib import TTFont
    font = TTFont(font_path, recalcTimestamp=False)
    subsetter = subset.Subsetter()
    subsetter.populate(text=''.join(set(text)))
    subsetter.subset(font)
    if weight is not None:
        from fontTools.varLib.instancer import instantiateVariableFont
        font = instantiateVariableFont(font, {'wght': weight})
    font.flavor = 'woff2'
    buf = BytesIO()
    font.save(buf)
    return buf.getvalue()


def display_font(text, web=False):
    css = ''
    try:
        import fontTools  # noqa: F401
        import brotli  # noqa: F401
    except ImportError:
        return ''
    if web:
        WEB_FONTS.mkdir(parents=True, exist_ok=True)

    # 1. Bangers (American comic book SFX & chapter lettering, 24KB full Latin woff2)
    bangers = SOURCE / 'fonts/Bangers-Regular.woff2'
    if bangers.is_file():
        if web:
            f = WEB_FONTS / 'annual-comic-bangers.woff2'
            f.write_bytes(bangers.read_bytes())
            src = os.path.relpath(f, WEB_OUT).replace('\\', '/')
        else:
            src = inline(bangers.read_bytes(), 'font/woff2')
        css += f'@font-face{{font-family:ComicSFX;src:url("{src}") format("woff2");font-weight:400 900;font-display:swap}}'

    # 2. Smiley Sans Oblique (得意黑 — bold slanted Chinese comic/poster display font)
    smiley = SOURCE / 'fonts/SmileySans-Oblique.ttf'
    smiley_href = ''
    if smiley.is_file():
        chars = ''.join(set(text + '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz!！?？·—–「」%+@#/:：，。、()（） '))
        raw = subset_woff2(smiley, chars)
        if web:
            f = WEB_FONTS / 'annual-smiley-title.woff2'
            f.write_bytes(raw)
            src = os.path.relpath(f, WEB_OUT).replace('\\', '/') + '?v=' + hashlib.sha256(raw).hexdigest()[:8]
            smiley_href = src
        else:
            src = inline(raw, 'font/woff2')
        css += f'@font-face{{font-family:SmileyTitle;src:url("{src}") format("woff2");font-weight:400 900;font-display:swap}}'

    # 3. Noto Sans SC clean body weight (embedded ONLY in standalone offline preview; web uses crisp system CJK to cut 411KB of font downloads!)
    if not web:
        noto = Path(os.environ.get('WINDIR', 'C:/Windows')) / 'Fonts/NotoSansSC-VF.ttf'
        if noto.is_file():
            zh_chars = ''.join(set(ch for ch in text if ord(ch) > 255))
            for weight in (600, 900):
                raw = subset_woff2(noto, zh_chars, weight=weight)
                src = inline(raw, 'font/woff2')
                css += f'@font-face{{font-family:Annual;src:url("{src}") format("woff2");font-weight:{weight};font-display:swap}}'
    return css, smiley_href


NON_CORE_NAME_RE = re.compile(r'魄罗|之靴|胫甲|板靴|鞋|合剂|药水|饮品|守卫|眼石|药剂')


def load_core_item_meta():
    """Return (core_item_ids, item_prices) from AramHex builds & Riot 16.23 item-history."""
    core = set()
    prices = {}
    # Source 1: AramHex curated complete_equipment classification
    builds_idx = WEB / 'data-catalog/builds/index.json'
    if builds_idx.is_file():
        b_items = json.loads(read(builds_idx)).get('items', {})
        for k, v in b_items.items():
            if v.get('total'):
                prices[int(k)] = int(v['total'])
            if v.get('category') == 'complete_equipment' and not NON_CORE_NAME_RE.search(v.get('name', '')):
                core.add(int(k))
    # Source 2: Latest Riot 16.23.1 item-history snapshot (rank 5=Legendary, 6=Mythic, 9=Prismatic)
    ih_idx = WEB / 'ui/item-history/index.json'
    if ih_idx.is_file():
        ih = json.loads(read(ih_idx))
        latest_file = WEB / 'ui/item-history' / ih['builds'][0]['file']
        if latest_file.is_file():
            items = {}
            for entry in json.loads(read(latest_file)):
                items.update(entry.get('set', {}))
                for removed in entry.get('del', []):
                    items.pop(removed, None)
            for k, v in items.items():
                if v.get('price'):
                    prices[int(k)] = int(v['price'])
                tags = set(v.get('tags') or [])
                if v.get('rank') not in (5, 6, 9):
                    continue
                if tags & {'boots', 'consumable', 'trinket'}:
                    continue
                if NON_CORE_NAME_RE.search(v.get('name', '')):
                    continue
                core.add(int(k))
    # Hard safety exclusions (Poro-Snax & common boots IDs)
    core.difference_update({1001, 1111, 2052, 2422, 3005, 3006, 3008, 3009, 3010, 3020, 3047, 3111, 3117, 3158, 3170, 3171, 3172, 3173, 3174, 3175})
    return core, prices


def artwork(matches, web=False):
    skin_catalog = json.loads(read(WEB / 'ui/skin-data/index.json'))
    skins = {e['id']: e['image'] for e in skin_catalog['skins']}
    base_splashes = {e['hero']: e['image'] for e in skin_catalog['skins'] if e.get('kind') == 'base'}
    covers = {
        'cat': 222038, 'arcane': 222060, 'duo': 254048
    }
    images = {k: asset(WEB / 'skin-art' / skins[s], web=web) for k, s in covers.items()}
    images['mark'] = asset(WEB / 'ui/favicon.svg', web=web)
    archive = json.loads(read(WEB / 'game-assets/manifest.json'))['current']
    core_item_ids, item_prices = load_core_item_meta()
    catalog = {}
    if web:
        sources = (
            ('champion', [int(k) for k in archive['champion'].keys()]),
            ('item', [int(k) for k in archive['item'].keys()]),
            ('augment', [int(k) for k in archive['augment'].keys()]),
        )
    else:
        meta = demo_meta()
        extra_heroes = {meta['carry_mate']['hero'], meta['int_mate']['hero']}
        extra_enemies = {e for m in matches for e in m.get('enemies', [])}
        sources = (
            ('champion', {m['hero'] for m in matches} | extra_heroes | extra_enemies),
            ('item', {i for m in matches for i in m['items']} | {3031, 3084}),
            ('augment', {a for m in matches for a in m['augments']}),
        )
    for kind, ids in sources:
        catalog[kind] = {}
        for code in sorted(ids):
            entry = archive[kind][str(code)]
            key = entry['alias'] if kind == 'champion' else ('item' if kind == 'item' else '') + str(code)
            images[key] = asset(WEB / entry['icon'].lstrip('/'), web=web)
            catalog[kind][code] = {'id': code, 'name': entry['name'], 'key': key}
            if kind == 'item':
                if code in core_item_ids:
                    catalog[kind][code]['core'] = 1
                if item_prices.get(code, 0) > 0:
                    catalog[kind][code]['price'] = item_prices[code]
            if kind == 'champion' and code in base_splashes:
                sp_path = WEB / 'skin-art' / base_splashes[code]
                if sp_path.is_file():
                    images[f'sp_{code}'] = asset(sp_path, web=web)
            if kind == 'augment':
                catalog[kind][code]['tier'] = entry['rarityLabel']
    return images, catalog, len(archive['champion'])


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--web', action='store_true')
    web = parser.parse_args().web

    template = read(SOURCE / 'index.template.html')
    style = read(SOURCE / 'cinema.css')
    scripts = '\n'.join(read(SOURCE / n) for n in ('audio.js', 'stats.js', 'scenes.js', 'poster.js', 'engine.js'))
    matches = demo_matches()
    assets, catalog, total_champions = artwork(matches, web=web)
    meta_demo = None if web else demo_meta()
    data = json.dumps({'matches': [] if web else matches, 'catalog': catalog, 'totalChampions': total_champions, 'demoMeta': meta_demo}, ensure_ascii=False, separators=(',', ':'))
    entry_js_src = read(SOURCE / 'entry.js') if (SOURCE / 'entry.js').is_file() else ''
    zh_font, smiley_href = display_font(template + style + scripts + entry_js_src + data, web=web)

    font_css = (
        f"@font-face{{font-family:Barlow;font-weight:700 900;src:url('{asset(WEB / 'ui/barlow-bold.woff2', web=web)}') format('woff2');font-display:swap}}\n"
        f"@font-face{{font-family:Barlow;font-weight:700 900;font-style:italic;src:url('{asset(WEB / 'ui/barlow-italic.woff2', web=web)}') format('woff2');font-display:swap}}\n"
        + zh_font + '\n' + style
    )

    if web:
        boot = """
const pre = document.querySelector('#preloader');
const preTag = document.querySelector('.loader-tag');
const deckEl = document.querySelector('#deck');
function showFallback(title, desc, ctaLabel, ctaHref, allowRetry) {
  pre?.classList.add('done');
  deckEl.innerHTML = '<section class="scene is-active is-seen" style="background:var(--ink);color:var(--paper)"><div class="pad" style="justify-content:center;align-items:center;text-align:center;gap:14px">'
    + '<div class="flat-label is-yellow" style="align-self:center">HEXTECH DATA · ISSUE #26</div>'
    + '<h2 style="margin:0;font-family:var(--font-display);font-size:clamp(34px,7vw,56px);font-weight:400">' + title + '</h2>'
    + '<p style="margin:0;max-width:360px;font-size:15px;color:var(--muted-dark)">' + desc + '</p>'
    + '<div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center;margin-top:12px">'
    + (allowRetry ? '<button type="button" class="flat-btn is-lime" id="annual-retry-btn">重新加载 ↻</button>' : '')
    + '<a class="flat-btn ' + (allowRetry ? 'is-dark-alt' : 'is-lime') + '" href="' + ctaHref + '">' + ctaLabel + '</a>'
    + '</div></div></section>';
  document.querySelector('#annual-retry-btn')?.addEventListener('click', () => location.reload());
}
const params = new URLSearchParams(location.search);
const qs = params.get('account_id') ? ('?account_id=' + encodeURIComponent(params.get('account_id'))) : '';
async function fetchAnnualWithRetry(attempt = 1) {
  if (preTag) preTag.textContent = attempt > 1 ? 'NETWORK RETRY · 正在重试读取…' : 'LOADING 2026 DATA…';
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 16000);
  try {
    const res = await fetch('/api/v2/annual/2026' + qs, {credentials: 'same-origin', cache: 'no-store', signal: ctrl.signal});
    clearTimeout(timer);
    if (res.status === 401) { showFallback('先登录海斗数据', '登录后即可开启你的 2026 全屏海斗年度特刊。', '返回首页登录 →', '/', false); return; }
    if (!res.ok) {
      if (res.status >= 500 && attempt < 2) { await new Promise(r => setTimeout(r, 700)); return fetchAnnualWithRetry(attempt + 1); }
      throw new Error('读取年度数据失败（' + res.status + '）');
    }
    const payload = await res.json();
    if (!Array.isArray(payload.matches) || !payload.matches.length) {
      showFallback('还没有 2026 年海斗战绩', '同步你的海克斯大乱斗对局后，就能生成专属年度全屏特刊。', '返回首页同步战绩 →', '/', false);
      return;
    }
    bootCinema(payload.matches, payload);
  } catch (err) {
    clearTimeout(timer);
    if (attempt < 2) { await new Promise(r => setTimeout(r, 700)); return fetchAnnualWithRetry(attempt + 1); }
    showFallback('暂时无法读取年度数据', (err && err.name === 'AbortError') ? '当前网络较慢，请点击重试。' : (err.message || '请稍后重试。'), '返回首页 →', '/', true);
  }
}
fetchAnnualWithRetry();
"""
    else:
        boot = "bootCinema(__embedded.matches, __embedded.demoMeta);"

    js_body = (
        "(() => {\n'use strict';\n"
        f"const art = {json.dumps(assets, ensure_ascii=False, separators=(',', ':'))};\n"
        f"const __embedded = {data};\n"
        "const catalog = __embedded.catalog;\n"
        "function bootCinema(matches, liveMeta) {\n"
        f"{scripts}\n"
        "}\n"
        f"{boot}\n"
        "})();\n"
    )

    og_image = f'<meta property="og:image" content="{assets["cat"]}">\n' if web else ''
    preload = (f'<link rel="preload" as="font" type="font/woff2" href="{smiley_href}" crossorigin>\n' if (web and smiley_href) else '')

    if web:
        WEB_OUT.mkdir(parents=True, exist_ok=True)
        for stale in WEB_OUT.glob('annual-2026.*'):
            stale.unlink()
        for stale in WEB_OUT.glob('entry-2026.*'):
            stale.unlink()
        css_bytes = font_css.encode('utf-8')
        css_name = f'annual-2026.{hashlib.sha256(css_bytes).hexdigest()[:12]}.css'
        (WEB_OUT / css_name).write_bytes(css_bytes)
        (WEB_OUT / (css_name + '.gz')).write_bytes(gzip.compress(css_bytes, compresslevel=9, mtime=0))
        js_bytes = js_body.encode('utf-8')
        js_name = f'annual-2026.{hashlib.sha256(js_bytes).hexdigest()[:12]}.js'
        (WEB_OUT / js_name).write_bytes(js_bytes)
        (WEB_OUT / (js_name + '.gz')).write_bytes(gzip.compress(js_bytes, compresslevel=9, mtime=0))
        style_tag = f'<link rel="stylesheet" href="{css_name}">'
        script_tag = f'<script src="{js_name}" defer></script>'

        # Homepage A+C comic invite modal + bottom-right capsule bundle (+ ultra-slim 12KB entry font!)
        smiley_ttf = SOURCE / 'fonts/SmileySans-Oblique.ttf'
        if smiley_ttf.is_file():
            entry_chars = read(SOURCE / 'entry.js') + '再来一局海斗数据年度特刊限时开放年报2026!！·→✦'
            (WEB_FONTS / 'entry-smiley.woff2').write_bytes(subset_woff2(smiley_ttf, entry_chars))
            print('annual/fonts/entry-smiley.woff2', (WEB_FONTS / 'entry-smiley.woff2').stat().st_size, 'bytes')
        entry_css = read(SOURCE / 'entry.css').encode('utf-8')
        entry_css_name = f'entry-2026.{hashlib.sha256(entry_css).hexdigest()[:12]}.css'
        (WEB_OUT / entry_css_name).write_bytes(entry_css)
        (WEB_OUT / (entry_css_name + '.gz')).write_bytes(gzip.compress(entry_css, compresslevel=9, mtime=0))
        hero_web_path = '/' + assets['cat'].lstrip('./')
        entry_js = read(SOURCE / 'entry.js').replace('%%ENTRY_HERO_ART%%', hero_web_path).encode('utf-8')
        entry_js_name = f'entry-2026.{hashlib.sha256(entry_js).hexdigest()[:12]}.js'
        (WEB_OUT / entry_js_name).write_bytes(entry_js)
        (WEB_OUT / (entry_js_name + '.gz')).write_bytes(gzip.compress(entry_js, compresslevel=9, mtime=0))
        print('annual/' + entry_css_name, len(entry_css), 'bytes')
        print('annual/' + entry_js_name, len(entry_js), 'bytes')
    else:
        style_tag = f'<style>\n{font_css}\n</style>'
        script_tag = f'<script>\n{js_body}</script>'

    blocks = {
        '%%OG_IMAGE%%': og_image,
        '%%PRELOAD%%': preload,
        '%%FAVICON%%': assets['mark'],
        '%%STYLE_TAG%%': style_tag,
        '%%SCRIPT_TAG%%': script_tag,
    }
    for k, v in blocks.items():
        if template.count(k) != 1:
            raise ValueError(k)
        template = template.replace(k, v)

    out = (WEB_OUT / '2026.html') if web else (PREVIEW / 'haidou-2026-cinema.html')
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(template, encoding='utf-8')
    if web:
        out.with_name(out.name + '.gz').write_bytes(gzip.compress(template.encode('utf-8'), compresslevel=9, mtime=0))
    print(out.relative_to(WEB).as_posix(), out.stat().st_size, 'bytes')


if __name__ == '__main__':
    main()
