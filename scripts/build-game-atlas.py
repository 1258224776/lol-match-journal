"""Build the Chinese public reference catalog from Riot's versioned Data Dragon.

Run locally. Art stays on the official CDN. Existing same-patch local icons
and Tencent item records are reused when available.
"""
import argparse
import concurrent.futures
import html
import json
from pathlib import Path
import re
import time
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
CDN = "https://ddragon.leagueoflegends.com"
OUT = WEB / "ui/atlas-data"
ROLES = {"Fighter": "战士", "Tank": "坦克", "Mage": "法师", "Assassin": "刺客",
         "Marksman": "射手", "Support": "辅助"}
# Durable role-quest mechanics introduced by the official 26.1 announcement.
# Link and date are shown beside each summary; evolving balance numbers are omitted.
LANE_RULES = {
    "任务：上路": "完成分路任务后，提高经验收益和等级上限，并获得与传送相关的奖励。",
    "任务：中路": "对敌方英雄造成伤害可推进分路任务。完成后可以升级鞋子，并定期获得强化回城。",
    "任务：下路": "补刀可推进分路任务。完成后获得金币奖励，鞋子可移入分路任务栏，腾出一个装备栏位。",
    "任务：辅助": "通过辅助任务装备推进任务。完成后可将控制守卫存入分路任务栏。",
    "任务：打野": "完成打野宠物任务后，在野区及河道获得移动速度加成，击杀大型野怪额外获得金币和经验。",
}


def read_json(path):
    return json.loads(path.read_bytes())


def save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    raw = (json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n").encode()
    if path.is_file() and path.read_bytes() == raw:
        return
    tmp = path.with_suffix(".tmp")
    tmp.write_bytes(raw)
    tmp.replace(path)


def download(url):
    for attempt in range(4):
        try:
            with urlopen(Request(url, headers={"User-Agent": "HextechData-Atlas/1.0"}), timeout=18) as response:
                return json.loads(response.read())
        except OSError:
            if attempt == 3:
                raise
            time.sleep(1 + attempt)


def clean(value):
    lines = re.sub(r"<(?:br\s*/?|/p|/stats|/li)>", "\n", str(value or ""), flags=re.I)
    plain = html.unescape(re.sub(r"<[^>]*>|%i:[^%\s]+%", "", lines))
    plain = re.sub(r"@[^@\n]+@|\{\{[^}\n]+\}\}", "（动态数值）", plain)
    return "\n".join(line.strip() for line in plain.splitlines()
                     if line.strip() and not re.fullmatch(r"\s*GeneratedTip_\w+\s*", line))


def build(version):
    if not re.fullmatch(r"\d+\.\d+\.\d+", version):
        raise ValueError("Expected a full Data Dragon version")
    base = f"{CDN}/cdn/{version}"
    patch = version.rsplit(".", 1)[0]
    cache = ROOT / "tmp/atlas-build" / version
    directory = OUT / version

    def riot(name):
        cached = cache / (name + ".json")
        if cached.exists():
            return read_json(cached)["data"]
        value = download(f"{base}/data/zh_CN/{name}.json")
        if value.get("version") != version or not value.get("data"):
            raise ValueError(f"Unexpected payload for {name}")
        save(cached, value)
        return value["data"]

    local_path = WEB / "game-assets/manifest.json"
    local = read_json(local_path) if local_path.is_file() else {}
    assets = local.get("current", {}) if local.get("currentPatch") == patch else {}

    def icon(kind, id_, filename):
        entry = assets.get(kind, {}).get(str(id_), {})
        url = entry.get("icon", "")
        if url.startswith("/game-assets/images/") and (WEB / url[1:]).is_file():
            return url
        return f"{base}/img/{kind}/{filename}"

    def champion(data):
        alias = data["id"]
        row = riot("champion/" + alias)[alias]
        id_ = int(row["key"])
        tencent_file = cache / "tencent" / f"{id_}.json"
        if tencent_file.is_file():
            regional = read_json(tencent_file)
        else:
            regional = download(f"https://game.gtimg.cn/images/lol/act/img/js/hero/{id_}.js")
            if regional.get("version") == patch and int(regional["hero"]["heroId"]) == id_:
                save(tencent_file, regional)
        regional_skins = {int(s["skinId"]): s for s in regional.get("skins", [])} if regional.get("version") == patch else {}
        abilities = []
        for key, ability in [("被动", row["passive"]), *zip("QWER", row["spells"])]:
            group = "passive" if key == "被动" else "spell"
            abilities.append({"key": key, "name": ability["name"], "text": clean(ability["description"]),
                              "image": f"{base}/img/{group}/{ability['image']['full']}"})
        skins = []
        for skin in row["skins"]:
            entry = {"id": int(skin["id"]), "num": skin["num"],
                     "name": "经典原画" if skin["num"] == 0 else skin["name"]}
            if skin.get("parentSkin") is not None:
                entry["parent"] = skin["parentSkin"]
            regional_skin = regional_skins.pop(entry["id"], {})
            for key, field in [("art", "centerImg"), ("text", "description")]:
                value = regional_skin.get(field)
                if value and (key != "art" or value.startswith("https://game.gtimg.cn/")):
                    entry[key] = clean(value)
            if regional_skin.get("mainImg", "").startswith("https://game.gtimg.cn/"):
                entry["alternate_art"] = regional_skin["mainImg"]
            skins.append(entry)
        # Include any new regional skins ahead of the international CDN release.
        for skin_id, skin in regional_skins.items():
            record = {"id": skin_id, "num": skin_id % 1000, "name": skin["name"]}
            if int(skin.get("chromasBelongId") or 0):
                record["parent"] = int(skin["chromasBelongId"]) % 1000
            if skin.get("centerImg", "").startswith("https://game.gtimg.cn/"):
                record["art"] = skin["centerImg"]
            if skin.get("mainImg", "").startswith("https://game.gtimg.cn/"):
                record["alternate_art"] = skin["mainImg"]
            if skin.get("description"):
                record["text"] = clean(skin["description"])
            skins.append(record)
        summary = {"id": id_, "name": row["title"], "title": row["name"], "alias": alias,
                   "roles": [ROLES.get(tag, tag) for tag in row["tags"]],
                   "image": icon("champion", id_, row["image"]["full"])}
        base_art = assets.get("champion", {}).get(str(id_), {}).get("splash")
        if base_art and base_art.startswith("/game-assets/images/") and (WEB / base_art[1:]).is_file():
            summary["art"] = base_art
        save(directory / "champions" / f"{id_}.json",
             {"id": id_, "bio": clean(row["lore"]), "abilities": abilities, "skins": skins})
        return summary, sum("parent" not in s for s in skins), sum("parent" in s for s in skins)

    champions = list(riot("champion").values())
    with concurrent.futures.ThreadPoolExecutor(max_workers=10) as workers:
        details = list(workers.map(champion, champions))

    regional_items = cache / "tencent/items.json"
    regional = read_json(regional_items) if regional_items.is_file() else download("https://game.gtimg.cn/images/lol/act/img/js/items/items.js")
    if regional.get("version") == patch:
        save(regional_items, regional)
    tencent = regional["items"] if regional.get("version") == patch else []
    items = {}
    for id_, raw in riot("item").items():
        item = {"id": int(id_), "name": clean(raw["name"]), "text": clean(raw.get("description")),
                "summary": clean(raw.get("plaintext")), "tags": raw["tags"], "maps": [int(m) for m, ok in raw["maps"].items() if ok],
                "price": raw["gold"]["total"], "buyable": raw["gold"]["purchasable"], "sell": raw["gold"]["sell"],
                "image": icon("item", id_, raw["image"]["full"])}
        if raw.get("from"):
            item["from"] = [int(i) for i in raw["from"]]
        if not (item["text"] or item["summary"]):
            stat_labels = {"FlatHPPoolMod": "生命值", "FlatArmorMod": "护甲", "FlatSpellBlockMod": "魔法抗性"}
            values = [f"{label} +{raw['stats'][k]:g}" for k, label in stat_labels.items() if k in raw.get("stats", {})]
            if values:
                item["summary"] = "装备属性：" + "、".join(values) + "。"
        items[id_] = item
    for raw in tencent:
        id_ = str(raw["itemId"])
        if not id_.isdigit():
            continue
        if id_ not in items:
            items[id_] = {"id": int(id_), "name": raw["name"], "image": raw["iconPath"], "source": "国服道具目录",
                          "tags": raw.get("types", []), "price": int(raw["total"]), "sell": int(raw["sell"]),
                          "from": [int(i) for i in raw.get("from", []) if i.isdigit()]}
            # The regional catalog retains these seasonal items. Its image URLs
            # return 404. The same IDs and names have official art in 16.7.1.
            if 5000 <= int(id_) <= 5006:
                items[id_]["image"] = f"{CDN}/cdn/16.7.1/img/item/{id_}.png"
                items[id_]["image_version"] = "16.7.1"
        item = items[id_]
        if raw.get("item_desc") or not item.get("text"):
            item["text"] = clean(raw.get("item_desc") or raw.get("description"))
        mode = clean(raw.get("brawl_mode_desc"))
        if mode and mode != item["text"]:
            item["brawl_text"] = mode
        if raw.get("maps"):
            item["map_names"] = raw["maps"]
        if raw.get("keywords"):
            item["keywords"] = raw["keywords"]
    for item in items.values():
        if not item.get("text") and item["name"] in LANE_RULES:
            item["text"] = LANE_RULES[item["name"]]
            item["reference"] = {"label": "26.1 分路任务说明", "url": "https://lol.qq.com/gicp/news/410/37074870.html"}
    records = sorted(items.values(), key=lambda r: r["id"])
    save(directory / "items.json", records)
    manifest = {"schema": "haidou-atlas/v1", "version": version, "patch": patch,
                "champions": sorted((c for c, _, _ in details), key=lambda c: c["id"]),
                "item_count": len(records), "skin_count": sum(s for _, s, _ in details),
                "chroma_count": sum(c for _, _, c in details)}
    save(OUT / "index.json", manifest)
    print(f"{version}: {len(champions)} champions, {len(records)} items, {manifest['skin_count']} skins including defaults, {manifest['chroma_count']} chromas")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(__doc__)
    parser.add_argument("--version", help="Riot resource version, defaults to latest published")
    args = parser.parse_args()
    build(args.version or download(CDN + "/api/versions.json")[0])
