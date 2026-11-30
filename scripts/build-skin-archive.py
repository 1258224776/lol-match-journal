"""Build and verify the CN wardrobe archive. Requires Python 3, requests and Pillow.

python scripts/build-skin-archive.py --refresh-metadata   # regenerate pinned source recipe
python scripts/build-skin-archive.py --originals tmp/wardrobe/originals
python scripts/build-skin-archive.py --inventory-variants --originals tmp/wardrobe/originals
python scripts/build-skin-archive.py --verify --package dist/skin-art.tar
python scripts/build-skin-archive.py --ranking-catalog    # offline, from the published wardrobe index

The checked-in source recipe permits rebuilds after a live Tencent hero file
advances. --originals stores (and reuses) unmodified source bytes by SHA-256.
Use --workers 2 on small hosts, or build locally and serve the static archive.
"""
import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor, as_completed
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import re
import tarfile
import threading
import time
from urllib.parse import urlparse
from uuid import uuid4

from PIL import Image, features
import requests

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
OUT = WEB / "ui/skin-data"
ART = WEB / "skin-art"
RANK_IDS = ROOT / "internal/backend/skin_rank_ids.json"
RANK_SCORES = ROOT / "internal/backend/skin_rank_scores.json"
SCORE_TIERS = {"kNoRarity": ("基础", 10), "kRare": ("稀有", 15), "kEpic": ("史诗", 25),
               "kLegendary": ("传说", 40), "kMythic": ("神话", 60), "kUltimate": ("终极", 80),
               "kExalted": ("圣堂", 120), "kTranscendent": ("殿堂典藏", 160)}
LIMITED_EMBLEMS = {"Limited", "Champion Limited", "Hextech Limited", "Superior Warrior Limited", "LPL Limited"}
LIMITED_BONUS = 10
CACHE = ROOT / "tmp/wardrobe"
TENCENT = "https://game.gtimg.cn/images/lol/act/img"
RIOT = "https://ddragon.leagueoflegends.com/cdn/img/champion/splash"
HOSTS = {"game.gtimg.cn", "raw.communitydragon.org", "ddragon.leagueoflegends.com"}
LOCAL = threading.local()


def read(path):
    return json.loads(path.read_bytes())


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + "." + uuid4().hex + ".tmp")
    try:
        tmp.write_bytes(data)
        tmp.replace(path)
    finally:
        tmp.unlink(missing_ok=True)


def save(path, data):
    write(path, (json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n").encode())


def ranking_ids(index):
    # A positive value is the wearable skin's canonical ID. Zero distinguishes
    # a known base appearance or chroma from a newly released, unknown item.
    ids = {skin["id"]: skin["id"] if skin["kind"] == "skin" else 0 for skin in index["skins"]}
    ids.update({int(key): ids[link["target"]] for key, link in index["aliases"].items()})
    return {str(key): value for key, value in sorted(ids.items())}


def ranking_scores(index):
    base = SCORE_TIERS["kNoRarity"]
    scores = {}
    for skin in index["skins"]:
        if skin["kind"] == "skin":
            points = SCORE_TIERS.get(skin.get("rarity"), base)[1]
            if skin.get("emblem") in LIMITED_EMBLEMS:
                points += LIMITED_BONUS
            scores[str(skin["id"])] = points
    return {"version": "v1", "catalog_version": index["version"], "basis": "本站藏品分 v1 · 按永久皮肤品质累计，指定国服限定徽章每款另加一次分。",
            "reference": "https://www.leagueoflegends.com/en-us/news/dev/skins-101/",
            "archive": "web/ui/skin-data/index.json", "base_points": base[1],
            "tiers": [{"label": label, "points": points} for label, points in SCORE_TIERS.values()],
            "limited_bonus": LIMITED_BONUS, "limited_emblems": sorted(LIMITED_EMBLEMS), "scores": scores}


def write_ranking_catalog(index):
    save(RANK_IDS, ranking_ids(index))
    save(RANK_SCORES, ranking_scores(index))


def get(url):
    addr = urlparse(url)
    if addr.scheme != "https" or addr.hostname not in HOSTS:
        raise ValueError("Unexpected source " + url)
    if not hasattr(LOCAL, "session"):
        LOCAL.session = requests.Session()
        LOCAL.session.headers["User-Agent"] = "Haidou-SkinArchive/1.0"
    for attempt in range(3):
        try:
            response = LOCAL.session.get(url, timeout=(6, 22))
            response.raise_for_status()
            return response.content
        except requests.RequestException as exc:
            if attempt == 2 or (exc.response is not None and exc.response.status_code in (403, 404, 410)):
                raise
            time.sleep(0.3 * (attempt + 1))


def metadata():
    atlas = read(WEB / "ui/atlas-data/index.json")
    version, patch = atlas["version"], atlas["patch"]
    cache = CACHE / patch
    lcu = f"https://raw.communitydragon.org/{patch}/plugins/rcp-be-lol-game-data/global"

    def document(path, url):
        if not path.exists():
            raw = get(url)
            json.loads(raw)
            write(path, raw)
        return read(path)

    skins = document(cache / "skins.json", lcu + "/zh_cn/v1/skins.json")
    lines = document(cache / "skinlines.json", lcu + "/zh_cn/v1/skinlines.json")
    line_names = {str(i["id"]): i["name"] for i in lines if i["name"]}
    chromas, tiers = {}, {}
    for record in skins.values():
        for chroma in record.get("chromas") or []:
            chromas[chroma["id"]] = chroma
        for tier in (record.get("questSkinInfo") or {}).get("tiers") or []:
            tiers[tier["id"]] = (record, tier)

    def cdragon(path):
        prefix = "/lol-game-data/assets/"
        return lcu + "/default/" + path[len(prefix):].lower() if path and path.startswith(prefix) else ""

    def champion(hero):
        hero_id = hero["id"]
        source = f"{TENCENT}/js/hero/{hero_id}.js"
        path = ROOT / f"tmp/atlas-build/{version}/tencent/{hero_id}.json"
        regional = document(path, source)
        if regional.get("version") != patch or int(regional["hero"]["heroId"]) != hero_id:
            raise ValueError("Incompatible CN catalog " + source)
        official = {int(s["skinId"]): s for s in regional["skins"]}
        entries = read(WEB / f"ui/atlas-data/{version}/champions/{hero_id}.json")["skins"]
        rows = []
        for skin in entries:
            key = skin["id"]
            cn = official.get(key, {})
            record = skins.get(str(key), {})
            appearance = record
            if key in tiers:
                record, appearance = tiers[key]
            if "parent" in skin:
                parent = hero_id * 1000 + skin["parent"] % 1000
                if cn and parent != int(cn["chromasBelongId"]):
                    raise ValueError(f"Chroma {key} has inconsistent parent")
                c = chromas.get(key, {})
                row = {"id": key, "hero": hero_id, "name": skin["name"], "kind": "chroma", "parent": parent,
                       "colors": c.get("colors", [])}
                sources = [cdragon(c.get("chromaPath")), cn.get("chromaImg")]
            else:
                ids = [l["id"] for l in record.get("skinLines") or []]
                if not ids and str(cn.get("suitType", "")).isdigit():
                    ids = [int(cn["suitType"])]
                row = {"id": key, "hero": hero_id, "name": skin["name"], "kind": "base" if skin["num"] == 0 else "skin",
                       "lines": ids, "rarity": record.get("rarity") or "", "emblem": cn.get("emblemsName") or ""}
                if key in tiers:
                    row["stage"] = appearance["stage"]
                sources = [cn.get("centerImg"), cdragon(appearance.get("splashPath")),
                           f"{RIOT}/{hero['alias']}_{skin['num']}.jpg", cdragon(appearance.get("uncenteredSplashPath")),
                           cn.get("mainImg")]
            row["sources"] = list(dict.fromkeys(url for url in sources if url))
            if not row["sources"]:
                raise ValueError(f"Missing sources for {key}")
            rows.append(row)
        return rows

    with ThreadPoolExecutor(max_workers=8) as workers:
        rows = sorted((s for batch in workers.map(champion, atlas["champions"]) for s in batch), key=lambda s: s["id"])
    if len(set(s["id"] for s in rows)) != len(rows) or len(rows) != atlas["skin_count"] + atlas["chroma_count"]:
        raise ValueError("Catalog coverage differs from atlas")
    meta = {"schema": "haidou-skin-sources/v1", "version": version,
            "metadata_sources": [lcu + "/zh_cn/v1/skins.json", lcu + "/zh_cn/v1/skinlines.json",
                                 TENCENT + "/js/hero/{id}.js"],
            "heroes": {str(h["id"]): [h["name"], h["title"], h["alias"]] for h in atlas["champions"]},
            "lines": line_names, "skins": rows}
    save(OUT / "sources.json", meta)
    return meta


def add_inventory_variants(meta, documents, lcu):
    """Keep Classic inventory IDs separate; reuse art only via explicit Riot links."""
    meta = json.loads(json.dumps(meta))
    rows = {s['id']: s for s in meta['skins']}
    aliases = dict(meta.get('aliases', {}))
    by_alias = {h[2].lower(): int(k) for k,h in meta['heroes'].items()}
    def asset(path):
        prefix='/lol-game-data/assets/'
        return lcu+'/default/'+path[len(prefix):].lower() if path and path.startswith(prefix) else ''
    def add(raw, hero, parent=None):
        key=raw['id'];target=raw.get('relatedPrimeItemId')
        if key in rows: return
        if target in rows and rows[target].get('edition') != 'classic':
            aliases[str(key)]={'target':target,'edition':'classic','name':raw['name']}
            return
        kind='chroma' if parent is not None else 'base' if raw.get('isBase') else 'skin'
        row={'id':key,'hero':hero,'name':raw['name'],'kind':kind,'edition':'classic'}
        if parent is not None:
            row.update(parent=parent,colors=raw.get('colors',[]))
            candidates=[raw.get('chromaPath')]
        else:
            row.update(lines=[v['id'] for v in raw.get('skinLines') or []],rarity=raw.get('rarity',''),emblem='')
            candidates=[raw.get('splashPath'),raw.get('uncenteredSplashPath')]
        row['sources']=list(dict.fromkeys(asset(p) for p in candidates if asset(p)))
        if not row['sources']:raise ValueError('No verified art for inventory '+str(key))
        rows[key]=row
    for d in documents:
        alias=d['alias']
        linked_heroes={rows[s['relatedPrimeItemId']]['hero'] for s in d['skins'] if s.get('relatedPrimeItemId') in rows}
        hero=by_alias.get(alias[5:].lower()) if alias.startswith('Jade_') else None
        if hero is None and alias.startswith('Jade_') and len(linked_heroes)==1:hero=next(iter(linked_heroes))
        if hero is None or linked_heroes and linked_heroes!={hero}:
            raise ValueError('Unmapped inventory champion '+alias)
        for skin in d['skins']:
            add(skin,hero)
            parent=aliases.get(str(skin['id']),{}).get('target',skin['id'])
            for chroma in skin.get('chromas') or []:add(chroma,hero,parent)
    for key,a in aliases.items():
        if a['target'] not in rows or int(key) in rows:raise ValueError('Invalid inventory link '+key)
    meta.update(skins=sorted(rows.values(),key=lambda s:s['id']),aliases=aliases)
    return meta


def inventory_metadata(meta):
    patch=meta['version'].rsplit('.',1)[0]
    lcu=f'https://raw.communitydragon.org/{patch}/plugins/rcp-be-lol-game-data/global'
    cache=CACHE/patch
    def doc(path,url):
        if not path.exists():
            raw=get(url);json.loads(raw);write(path,raw)
        return read(path)
    summary_url=lcu+'/zh_cn/v1/champion-summary.json'
    summary=doc(cache/'champion-summary.json',summary_url)
    def champion(c):
        return doc(cache/'variant-champions'/str(c['id']),lcu+'/zh_cn/v1/champions/'+str(c['id'])+'.json')
    with ThreadPoolExecutor(max_workers=4) as pool:
        docs=list(pool.map(champion,[c for c in summary if c.get('alias','').startswith('Jade_')]))
    result=add_inventory_variants(meta,docs,lcu)
    result['metadata_sources']=list(dict.fromkeys(result['metadata_sources']+[summary_url,lcu+'/zh_cn/v1/champions/{id}.json']))
    save(OUT/'sources.json',result)
    return result


def archive_image(skin, cache, originals, locked=None):
    recipe = json.dumps([skin["kind"], skin["sources"], "webp-q86-m3-v1"], separators=(",", ":")).encode()
    receipt_file = cache / (str(skin["id"]) + ".json")
    recipe_hash = sha256(recipe).hexdigest()
    if receipt_file.exists():
        old = read(receipt_file)
        if old.get("recipe") == recipe_hash and (not locked or old["image"]["sha256"] == locked["sha256"]):
            record = old["image"]
            locked = locked or record
            image_path = ART / record["file"]
            if (image_path.is_file() and sha256(image_path.read_bytes()).hexdigest() == record["sha256"]
                    and (not originals or (originals / record["source_sha256"]).is_file())):
                return record
    errors = []
    sources = list(skin["sources"])
    original_file = None
    if locked and locked["source"] in sources:
        sources.remove(locked["source"])
        sources.insert(0, locked["source"])
        if originals:
            original_file = originals / locked["source_sha256"]
    else:
        locked = None
    for url in sources:
        try:
            raw = original_file.read_bytes() if original_file and original_file.exists() and url == locked["source"] else get(url)
            raw_digest = sha256(raw).hexdigest()
            if locked and raw_digest != locked["source_sha256"]:
                raise ValueError("Source changed since the pinned release")
            with Image.open(BytesIO(raw)) as im:
                im.load()
                w, h = im.size
                if skin["kind"] == "chroma":
                    if min(w, h) < 64:
                        raise ValueError(f"Undersized model preview {w}x{h}")
                elif w <= h or w < (900 if url == skin["sources"][-1] else 1100) or h < 485:
                    raise ValueError(f"Undersized splash {w}x{h}")
                converted = BytesIO()
                im.save(converted, "WEBP", quality=86, method=3)
            result = converted.getvalue()
            digest = sha256(result).hexdigest()
            file = digest[:2] + "/" + digest + ".webp"
            if originals and not (originals / raw_digest).exists():
                write(originals / raw_digest, raw)
            write(ART / file, result)
            record = {"file": file, "sha256": digest, "bytes": len(result), "width": w, "height": h,
                      "source": url, "source_sha256": raw_digest, "source_bytes": len(raw)}
            save(receipt_file, {"recipe": recipe_hash, "image": record})
            return record
        except (requests.RequestException, OSError, ValueError) as exc:
            errors.append(str(exc))
    raise ValueError(f"{skin['id']}: " + " / ".join(errors))


def build(meta, workers, originals):
    rows = meta["skins"]
    cache = CACHE / meta["version"] / "receipts"
    records, failed = {}, {}
    release = read(OUT / "integrity.json") if (OUT / "integrity.json").exists() else {}
    locked = release.get("images", {}) if release.get("version") == meta["version"] else {}
    with ThreadPoolExecutor(max_workers=workers) as pool:
        jobs = {pool.submit(archive_image, skin, cache, originals, locked.get(str(skin["id"]))): skin["id"] for skin in rows}
        for count, job in enumerate(as_completed(jobs), 1):
            key = jobs[job]
            try:
                records[key] = job.result()
            except Exception as exc:
                failed[key] = str(exc)
                print("FAILED", key, str(exc)[:450], flush=True)
            if count % 300 == 0 or count == len(rows):
                print(f"{count}/{len(rows)} images, {len(failed)} errors", flush=True)
    if failed:
        save(cache.parent / "failures.json", failed)
        raise SystemExit("Incomplete archive, published manifests have been preserved")
    inventory = []
    for row in rows:
        item = {k: v for k, v in row.items() if k != "sources"}
        item["image"] = records[row["id"]]["file"]
        inventory.append(item)
    # Frontend needs only the compact catalog. Checksums and upstream paths live separately.
    index = {"schema": "haidou-wardrobe/v1", "version": meta["version"], "heroes": meta["heroes"],
             "lines": meta["lines"], "skins": inventory, "aliases": meta.get("aliases", {})}
    manifest = {"schema": "haidou-skin-integrity/v1", "version": meta["version"],
                "encoder": {"format": "webp", "quality": 86, "method": 3, "libwebp": features.version("webp")},
                "images": {str(k): records[k] for k in sorted(records)}}
    save(OUT / "integrity.json", manifest)
    save(OUT / "classics.json", {str(s["hero"]): s["image"] for s in inventory if s["kind"] == "base" and s.get('edition') != 'classic'})
    save(OUT / "index.json", index)
    write_ranking_catalog(index)


def verify(package=None, originals=None):
    index = read(OUT / "index.json")
    if read(RANK_IDS) != ranking_ids(index):
        raise ValueError("Skin ranking IDs do not match the wardrobe")
    if read(RANK_SCORES) != ranking_scores(index):
        raise ValueError("Skin scores do not match the wardrobe and scoring rules")
    manifest = read(OUT / "integrity.json")
    source_file = read(OUT / "sources.json")
    images = manifest["images"]
    ids = {str(s["id"]) for s in index["skins"]}
    recipes = {str(s["id"]): s for s in source_file["skins"]}
    if ids != set(images) or ids != set(recipes) or len(ids) != len(index["skins"]):
        raise ValueError("Mismatched inventory, recipes or integrity manifest")
    if len({d["version"] for d in [index, manifest, source_file]}) != 1:
        raise ValueError("Mismatched catalog versions")
    classics = {str(s["hero"]): s["image"] for s in index["skins"] if s["kind"] == "base" and s.get('edition') != 'classic'}
    if set(classics) != set(index["heroes"]) or classics != read(OUT / "classics.json"):
        raise ValueError("Incomplete classic-splash index")
    if index.get('aliases',{}) != source_file.get('aliases',{}):raise ValueError('Inventory links differ')
    for key,link in index.get('aliases',{}).items():
        if not key.isdigit() or key in ids or str(link['target']) not in ids or link['edition']!='classic':
            raise ValueError('Invalid inventory alias '+key)
    files = {}
    for skin in index["skins"]:
        key = str(skin["id"])
        image = images[key]
        if skin["image"] != image["file"] or image["source"] not in recipes[key]["sources"]:
            raise ValueError("Incorrect source link " + key)
        if skin.get("parent") is not None and str(skin["parent"]) not in ids:
            raise ValueError("Missing chroma parent " + key)
        digest = image["sha256"]
        if not re.fullmatch(r"[0-9a-f]{64}", digest) or image["file"] != digest[:2] + "/" + digest + ".webp":
            raise ValueError("Invalid content address " + key)
        if image["file"] not in files:
            data = (ART / image["file"]).read_bytes()
            if len(data) != image["bytes"] or sha256(data).hexdigest() != digest:
                raise ValueError("Invalid local image " + key)
            with Image.open(BytesIO(data)) as im:
                im.load()
                if im.format != "WEBP" or list(im.size) != [image["width"], image["height"]]:
                    raise ValueError("Unexpected image dimensions " + key)
            files[image["file"]] = len(data)
        if originals:
            raw = (originals / image["source_sha256"]).read_bytes()
            if len(raw) != image["source_bytes"] or sha256(raw).hexdigest() != image["source_sha256"]:
                raise ValueError("Invalid original " + key)
    if package:
        package.parent.mkdir(parents=True, exist_ok=True)
        tmp = package.with_suffix(".tmp")
        with tarfile.open(tmp, "w", format=tarfile.USTAR_FORMAT) as bundle:
            for name in sorted(files):
                member = tarfile.TarInfo("skin-art/" + name)
                member.size = files[name]
                with (ART / name).open("rb") as source:
                    bundle.addfile(member, source)
        tmp.replace(package)
    print("Verified", dict(Counter(s["kind"] for s in index["skins"])), len(files), "files,", sum(files.values()), "bytes", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ranking-catalog", action="store_true", help="Rebuild ranking identities and scores from the current wardrobe index")
    parser.add_argument("--refresh-metadata", action="store_true", help="Refresh pinned source recipe only")
    parser.add_argument("--inventory-variants", action="store_true", help="Include verified client inventory variants and explicit artwork links")
    parser.add_argument("--verify", action="store_true", help="Verify the existing archive without network I/O")
    parser.add_argument("--package", type=Path, help="Create a deployment tar from verified current objects only")
    parser.add_argument("--originals", type=Path, help="Keep source bytes or verify an existing raw archive")
    parser.add_argument("--workers", type=int, default=8)
    args = parser.parse_args()
    if args.ranking_catalog:
        write_ranking_catalog(read(OUT / "index.json"))
    elif args.refresh_metadata:
        meta = inventory_metadata(metadata())
        print("Saved", len(meta["skins"]), "source recipes")
    else:
        if not args.verify:
            meta=read(OUT / "sources.json")
            if args.inventory_variants:meta=inventory_metadata(meta)
            build(meta, max(1, args.workers), args.originals)
        verify(args.package, args.originals)
