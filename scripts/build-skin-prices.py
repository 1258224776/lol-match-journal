"""Snapshot public CN shop list prices for permanently owned, individual skins."""
import argparse
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
import json
import math
from pathlib import Path
import time
import unicodedata
from urllib.parse import urlencode
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
SHOP = "https://daoju.qq.com/lol/"
CATALOG = "https://djcapp.game.qq.com/daoju/igw/main/"
DETAIL = "https://apps.game.qq.com/daoju/igw/main"


def fetch(url, service, **params):
    query = urlencode({"_service": service, "_biz_code": "lol", "_app_id": 1003,
                       "appSource": "pc", **params})
    request = Request(url + "?" + query, headers={"Accept": "application/json"})
    for attempt in range(3):
        try:
            with urlopen(request, timeout=15) as reply:
                payload = json.load(reply)
            if payload.get("ret") != 0 or not isinstance(payload.get("data"), dict):
                raise ValueError("Unexpected storefront response")
            return payload["data"]
        except (OSError, ValueError):
            if attempt == 2:
                raise
            time.sleep(1 + attempt)


def name_key(name):
    return "".join(unicodedata.normalize("NFKC", name).casefold().split())


def public_listings():
    def page(n):
        return fetch(CATALOG, "app.goods.list.sort", appVersion=140, cate_id=17,
                     order_field="time", sort_type="desc", page_num=n, page_size=16)

    first = page(1)
    count = int(first["totalCount"])
    if not 0 < count <= 20000:
        raise ValueError("Unexpected skin listing count")
    rows = list(first["list"])
    for n in range(2, math.ceil(count / 16) + 1):
        rows.extend(page(n)["list"])
    if len({row["iGoodsId"] for row in rows}) != count:
        raise ValueError("Storefront changed during pagination; retry the snapshot")
    return rows


def build(index):
    # Match a unique full name, including its champion where present. Exclude
    # ambiguous names, alternative modes, chromas, timed products and bundles.
    names = defaultdict(set)
    for skin in index["skins"]:
        if skin["kind"] == "skin":
            names[name_key(skin["name"])].add(skin["id"])
    candidates = [r for r in public_listings() if r["iCategoryId"] == 17
                  and len(names.get(name_key(r["sGoodsName"]), ())) == 1]

    def permanent(row):
        goods = fetch(DETAIL, "goods.app.detail.query", iGoodsId=row["iGoodsId"])
        if (goods.get("iGoodsId") != row["iGoodsId"] or goods.get("iCategoryId") != 17
                or goods.get("isCombinPkg") != 0 or goods.get("pkgList")
                or goods.get("sTimeDesc", "").strip() != "永久"
                or name_key(goods["sGoodsName"]) != name_key(row["sGoodsName"])):
            return None
        cents = goods.get("iOrgPrice")  # Store's public oldPrice = iOrgPrice / 100 QB.
        if type(cents) is not int or cents <= 0:
            return None  # A zero commerce field alone does not prove a free skin.
        return next(iter(names[name_key(row["sGoodsName"])])), cents

    offers = defaultdict(set)
    with ThreadPoolExecutor(max_workers=3) as pool:
        for result in pool.map(permanent, candidates):
            if result:
                skin_id, cents = result
                offers[skin_id].add(cents)
    prices = {}
    for skin_id, values in sorted(offers.items()):
        if len(values) == 1:
            cents = next(iter(values))
            prices[str(skin_id)] = cents // 100 if cents % 100 == 0 else cents / 100
    if not prices:
        raise ValueError("No verified permanent-skin offers")
    return {"unit": "Q币", "basis": "腾讯道聚城永久单款皮肤公开原价",
            "as_of": datetime.now().astimezone().date().isoformat(),
            "source": SHOP, "prices": prices}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path,
                        default=ROOT / "internal/backend/skin_reference_prices.json")
    args = parser.parse_args()
    index = json.loads((ROOT / "web/ui/skin-data/index.json").read_text("utf-8"))
    catalog = build(index)
    # A failed refresh must leave the previously published catalogue intact.
    target = args.output.with_suffix(".json.new")
    target.write_text(json.dumps(catalog, ensure_ascii=False, separators=(",", ":")) + "\n",
                      encoding="utf-8", newline="\n")
    target.replace(args.output)
    print(f"Verified {len(catalog['prices'])} permanent skin prices")
