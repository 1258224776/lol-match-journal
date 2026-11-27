"""Build the Chinese versioned item book. Python 3, standard library only.

Run online to discover Riot build IDs, or use --offline to replay downloaded
inputs in tmp/item-history. Published files contain one starting snapshot per
release group followed by changed rows and deletions. Item art stays on the
exact versioned Riot CDN. Do not update the current Tencent atlas implicitly.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
import gzip
import hashlib
import html
import json
from pathlib import Path
import re
import time
from urllib.error import HTTPError
from urllib.request import Request, urlopen


ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "tmp/item-history"
OUT = ROOT / "web/ui/item-history"
CDN = "https://ddragon.leagueoflegends.com"
MIRROR = "https://raw.communitydragon.org"
NUMERIC = re.compile(r"^\d+\.\d+\.\d+$")
RARITY_START = (10, 23)
UA = "Mozilla/5.0 (compatible; HextechDataArchive/1.0)"


def encode(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode() + b"\n"


def save(path, raw):
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists() and path.read_bytes() == raw:
        return
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_bytes(raw)
    tmp.replace(path)


def read(url):
    for attempt in range(3):
        try:
            request = Request(url, headers={"User-Agent": UA, "Accept-Encoding": "gzip"})
            with urlopen(request, timeout=40) as response:
                raw = response.read()
            return gzip.decompress(raw) if raw[:2] == b"\x1f\x8b" else raw
        except HTTPError as err:
            if err.code in (403, 404) or attempt == 2:
                raise
        except OSError:
            if attempt == 2:
                raise
        time.sleep(attempt + 1)


def item_url(v):
    return f"{CDN}/cdn/{v}/data/zh_CN/item.json"


def snapshot(v, offline):
    path = CACHE / (v + ".json.gz")
    if path.exists():
        raw = gzip.decompress(path.read_bytes())
    elif offline:
        raise FileNotFoundError(path)
    else:
        raw = read(item_url(v))
        data = json.loads(raw)
        if data.get("type") != "item" or not data.get("data"):
            raise ValueError(f"{v}: not an item snapshot")
        save(path, gzip.compress(raw, mtime=0))
    return json.loads(raw), hashlib.sha256(raw).hexdigest()


def version_key(v):
    return tuple(int(n) for n in v.split("."))


def client_fields(patch, offline):
    """Read gameplay epicness, not the stale icon/tooltip frame epicness."""
    path = CACHE / ("client-" + patch + ".json")
    if path.exists():
        return json.loads(path.read_bytes())
    if offline:
        raise FileNotFoundError(path)
    modern = "items.cdtb.bin.json"
    legacy = "global/items/items.bin.json"
    filenames = (modern, legacy) if version_key(patch) >= (13, 11) else (legacy, modern)
    if patch == "12.12":
        # This release stores global/items/items.bin under its WAD path hash.
        filenames = ("unknown/a7a69bc146f256b7.bin.json",) + filenames
    for filename in filenames:
        url = f"{MIRROR}/{patch}/game/{filename}"
        try:
            raw = read(url)
        except HTTPError as err:
            if err.code in (403, 404):
                continue
            raise
        data = json.loads(raw)
        rows = {}
        for key, item in data.items():
            if not re.fullmatch(r"Items/\d+", key) or not isinstance(item, dict):
                continue
            item_id = key.split("/")[1]
            if int(item.get("itemID", item_id)) != int(item_id):
                continue
            rank = item.get("epicness")
            if isinstance(rank, int):
                rows[item_id] = rank
        if len(rows) < 40:
            raise ValueError(f"{url}: item rank fields missing")
        result = {"url": url, "sha256": hashlib.sha256(raw).hexdigest(), "rows": rows}
        save(path, encode(result))
        return result
    raise ValueError(f"{patch}: could not find Riot client item records")


def patch_of(version):
    return version.rsplit(".", 1)[0]


def clean(value):
    text = re.sub(r"<(?:br\s*/?|li|/p|/stats|/li)>", "\n", str(value or ""), flags=re.I)
    text = html.unescape(re.sub(r"<[^>]*>|%i:[^%\s]+%", "", text))
    text = re.sub(r"@[^@\n]+@|\{\{[^}\n]+\}\}", "（动态数值）", text)
    return "\n".join(t.strip() for t in text.splitlines()
                     if t.strip() and not re.fullmatch(r"GeneratedTip_\w+", t.strip()))


def ids(values):
    return [int(i) for i in values or [] if i and str(i).isdigit() and int(i) > 0]


def map_id(name):
    known = {"CrystalScar": "8", "SummonersRift": "1", "TwistedTreeline": "TwistedTreeline"}
    return known.get(name, name.removeprefix("Map"))


def normalize(data, ranks):
    result = {}
    source = data["data"]
    # Early DD releases store only deviations from basic.maps. Later exports
    # provide complete explicit flags per item and retain stale basic defaults.
    sparse_maps = any("maps" not in i for i in source.values())
    for key, i in source.items():
        flags = data.get("basic", {}).get("maps", {}).copy() if sparse_maps else {}
        flags.update(i.get("maps") or {})
        gold = i.get("gold") or {}
        row = {
            "name": clean(i.get("name")), "tags": sorted({t.lower() for t in i.get("tags", []) if t}),
            "maps": sorted({map_id(m) for m, enabled in flags.items() if enabled}),
            "price": gold.get("total"), "sell": gold.get("sell"), "base": gold.get("base"),
            "buyable": bool(gold.get("purchasable"))
        }
        for field, value in [
            ("text", clean(i.get("description"))), ("summary", clean(i.get("plaintext"))),
            ("from", ids(i.get("from"))), ("into", ids(i.get("into"))),
            ("special", int(i.get("specialRecipe") or 0)), ("rank", ranks.get(key)),
            ("hidden", i.get("hideFromAll") or i.get("inStore") is False),
            ("keywords", clean(i.get("colloq")).strip(";")),
            ("champion", i.get("requiredChampion")), ("ally", i.get("requiredAlly")),
        ]:
            if value is not None and value != "" and value != [] and (value or field == "rank"):
                row[field] = value
        image = i.get("image", {}).get("full")
        if image != key + ".png":
            row["iconFile"] = image or ""
        if "<raritymythic>神话被动" in (i.get("description") or "").lower():
            row["mythicPassive"] = True
        result[key] = row
    return result


def publish(versions, builds, clients, offline):
    index = {
        "schema": "haidou-item-history/v1", "locale": "zh_CN", "versionsURL": CDN + "/api/versions.json",
        "builds": [], "clients": {}, "aliasCount": len(versions) - len(builds),
    }
    atlas = json.loads((ROOT / "web/ui/atlas-data/index.json").read_bytes())
    atlas_version = atlas["version"]
    regional_path = ROOT / "web/ui/atlas-data" / atlas_version / "items.json"
    index["atlas"] = {"version": atlas_version, "count": len(json.loads(regional_path.read_bytes())),
                      "url": f"/ui/atlas-data/{atlas_version}/items.json"}
    fit_path = OUT / f"suited-heroes-{atlas_version}.json"
    regional_cache = ROOT / "tmp/atlas-build" / atlas_version / "tencent/items.json"
    tencent = "https://game.gtimg.cn/images/lol/act/img/js/items/items.js"
    if regional_cache.exists() or not (offline and fit_path.exists()):
        if offline and not regional_cache.exists():
            raise FileNotFoundError(regional_cache)
        raw = regional_cache.read_bytes() if regional_cache.exists() else read(tencent)
        regional = json.loads(raw)
        if regional["version"] != patch_of(atlas_version):
            raise ValueError("Regional item source does not match current atlas")
        hero_ids = {i["itemId"]: ids(i["suitHeroId"]) for i in regional["items"]
                    if isinstance(i.get("suitHeroId"), list) and i["suitHeroId"]}
        save(fit_path, encode({"patch": regional["version"], "source": tencent,
                               "observed": regional["fileTime"], "items": hero_ids}))
    index["atlas"]["suitedHeroes"] = fit_path.name
    for patch, metadata in clients.items():
        index["clients"][patch] = {k: metadata[k] for k in ("url", "sha256")}
    group, previous, steps = None, {}, []

    def flush():
        if steps:
            raw = encode(steps)
            digest = hashlib.sha256(raw).hexdigest()[:16]
            name = f"{group}-{digest}.json"
            save(OUT / name, raw)
            for entry in index["builds"][-len(steps):]:
                entry["file"] = name

    for v in builds:
        major, minor, _ = version_key(v)
        new_group = f"{major}-{(minor-1)//6+1}" if major else "early"
        if new_group != group:
            flush()
            group, previous, steps = new_group, {}, []
        data, digest = snapshot(v, offline)
        version = data["version"]
        if version != v and version_key(version)[:2] != version_key(v)[:2]:
            raise ValueError(f"Unrelated release returned for {v}: {version}")
        rows = normalize(data, clients.get(patch_of(v), {}).get("rows", {}))
        changed = {k: row for k, row in rows.items() if previous.get(k) != row}
        removed = sorted(previous.keys() - rows.keys())
        steps.append({"v": v, "set": changed, "del": removed})
        entry = {"v": v, "count": len(rows), "sha256": digest}
        if version != v:
            entry["payload"] = version
        index["builds"].append(entry)
        previous = rows
    flush()
    index["builds"].reverse()
    index["patchCount"] = len({patch_of(v) for v in builds})
    earliest, _ = snapshot(builds[0], offline)
    index["earliest"] = earliest["version"]
    save(OUT / "index.json", encode(index))
    # Earlier content-addressed groups can coexist while a server serves the
    # previous index. Deployment controls retention, not the data generator.
    print(f"{len(builds)} builds, {index['patchCount']} patches, {len(clients)} client rank sources; "
          f"verified {index['earliest']} through {builds[-1]}")


def main():
    parser = argparse.ArgumentParser(__doc__)
    parser.add_argument("--offline", action="store_true")
    parser.add_argument("--jobs", type=int, default=8)
    args = parser.parse_args()
    path = CACHE / "versions.json"
    if not args.offline:
        save(path, read(CDN + "/api/versions.json"))
    versions = json.loads(path.read_bytes())
    builds = sorted((v for v in versions if NUMERIC.fullmatch(v)), key=version_key)
    patches = sorted({patch_of(v) for v in builds if version_key(v)[:2] >= RARITY_START}, key=version_key)
    with ThreadPoolExecutor(max_workers=args.jobs) as pool:
        results = list(pool.map(lambda p: client_fields(p, args.offline), patches))
    publish(versions, builds, dict(zip(patches, results)), args.offline)


if __name__ == "__main__":
    main()
