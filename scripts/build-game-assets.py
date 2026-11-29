#!/usr/bin/env python3
"""Build local, version-traceable display assets; never retain player credentials."""
from __future__ import annotations

import argparse
import base64
import collections
import concurrent.futures
import ctypes
from ctypes import wintypes
import hashlib
import html
import io
import json
import os
from pathlib import Path
import re
import ssl
import subprocess
import csv
import time
import threading
import urllib.error
import urllib.parse
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "web/game-assets"
CURRENT = "16.23.1"
DDBASE = "https://ddragon.leagueoflegends.com"
CDRAGON = "https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default"


def local_client():
    """Read only same-user/session LeagueClientUx credentials into memory."""
    if os.name != "nt":
        return None
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    advapi = ctypes.WinDLL("advapi32", use_last_error=True)
    ntdll = ctypes.WinDLL("ntdll")
    kernel.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
    kernel.OpenProcess.restype = wintypes.HANDLE
    kernel.CloseHandle.argtypes = [wintypes.HANDLE]
    advapi.OpenProcessToken.argtypes = [wintypes.HANDLE, wintypes.DWORD, ctypes.POINTER(wintypes.HANDLE)]
    advapi.GetTokenInformation.argtypes = [wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p, wintypes.DWORD, ctypes.POINTER(wintypes.DWORD)]
    advapi.GetLengthSid.argtypes = [ctypes.c_void_p]
    ntdll.NtQueryInformationProcess.argtypes = [wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p, wintypes.ULONG, ctypes.POINTER(wintypes.ULONG)]

    def sid(process):
        token = wintypes.HANDLE()
        if not advapi.OpenProcessToken(process, 8, ctypes.byref(token)):
            return None
        try:
            needed = wintypes.DWORD()
            advapi.GetTokenInformation(token, 1, None, 0, ctypes.byref(needed))
            buf = ctypes.create_string_buffer(needed.value)
            if not advapi.GetTokenInformation(token, 1, buf, needed.value, ctypes.byref(needed)):
                return None
            ptr = ctypes.c_void_p.from_buffer(buf).value
            return ctypes.string_at(ptr, advapi.GetLengthSid(ptr))
        finally:
            kernel.CloseHandle(token)

    me = kernel.OpenProcess(0x1000, False, os.getpid())
    own_sid = sid(me)
    kernel.CloseHandle(me)
    if not own_sid:
        return None
    own_session = wintypes.DWORD()
    kernel.ProcessIdToSessionId(os.getpid(), ctypes.byref(own_session))
    rows = subprocess.check_output(["tasklist", "/FI", "IMAGENAME eq LeagueClientUx.exe", "/FO", "CSV", "/NH"], creationflags=0x08000000).decode("utf-8", "replace")
    for row in csv.reader(rows.splitlines()):
        if len(row) < 2 or row[0].lower() != "leagueclientux.exe":
            continue
        pid = int(row[1])
        session = wintypes.DWORD()
        if not kernel.ProcessIdToSessionId(pid, ctypes.byref(session)) or session.value != own_session.value:
            continue
        process = kernel.OpenProcess(0x1000, False, pid)
        if not process:
            continue
        try:
            if sid(process) != own_sid:
                continue
            size = wintypes.ULONG()
            ntdll.NtQueryInformationProcess(process, 60, None, 0, ctypes.byref(size))
            if not 16 <= size.value <= 131072:
                continue
            buf = ctypes.create_string_buffer(size.value)
            if ntdll.NtQueryInformationProcess(process, 60, buf, size.value, ctypes.byref(size)):
                continue
            class UnicodeString(ctypes.Structure):
                _fields_ = [("length", wintypes.USHORT), ("maximum", wintypes.USHORT), ("buffer", ctypes.c_void_p)]
            value = UnicodeString.from_buffer(buf)
            start, end = ctypes.addressof(buf), ctypes.addressof(buf) + len(buf)
            if not start <= value.buffer <= end or value.length > end - value.buffer:
                continue
            command = ctypes.wstring_at(value.buffer, value.length // 2)
            port = re.search(r"--app-port=(\d+)", command)
            token = re.search(r'--remoting-auth-token=([^\s"]+)', command)
            if not port or not token:
                continue
            authorization = "Basic " + base64.b64encode(("riot:" + token.group(1)).encode()).decode()
            base = "https://127.0.0.1:" + port.group(1)
            command = ""
            ctypes.memset(buf, 0, len(buf))
            opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), urllib.request.HTTPSHandler(context=ssl._create_unverified_context()))
            def get(path):
                if not path.startswith("/lol-game-data/assets/") and path != "/lol-patch/v1/game-version":
                    raise ValueError("only static local game assets are permitted")
                request = urllib.request.Request(base + path, headers={"Authorization": authorization})
                with opener.open(request, timeout=20) as response:
                    return response.read(24 * 1024 * 1024)
            return get
        finally:
            kernel.CloseHandle(process)
    return None


def request_bytes(url):
    if not url.startswith((DDBASE + "/", "https://raw.communitydragon.org/")):
        raise ValueError("unapproved asset origin")
    request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 HextechData-StaticAssetBuilder/0.4"})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(request, timeout=18) as response:
                return response.read(24 * 1024 * 1024)
        except urllib.error.HTTPError as error:
            if error.code not in (429, 500, 502, 503, 504) or attempt == 2:
                raise
        except (OSError, ConnectionError):
            if attempt == 2:
                raise
        time.sleep(attempt + 1)


def aggregate(directory):
    counts = collections.Counter()
    used = {kind: set() for kind in ("champion", "item", "augment", "spell", "rune")}
    by_patch = {}
    matches = set()
    for path in sorted(Path(directory).glob("page-*.json")):
        for row in json.loads(path.read_text(encoding="utf-8")).get("games", []):
            game = row.get("json", {})
            game_id = game.get("gameId")
            if not game_id or game_id in matches:
                continue
            matches.add(game_id)
            patch = ".".join(str(game.get("gameVersion", "unknown")).split(".")[:2])
            counts[patch] += 1
            patch_ids = by_patch.setdefault(patch, {kind: set() for kind in used})
            for p in game.get("participants", []):
                values = {"champion": [p.get("championId", 0)], "item": [p.get(f"item{i}", 0) for i in range(7)], "augment": [p.get(f"playerAugment{i}", 0) for i in range(1, 7)], "spell": [p.get(f"spell{i}Id", 0) for i in (1, 2)], "rune": []}
                for style in p.get("perks", {}).get("styles", []):
                    values["rune"].extend(s.get("perk", 0) for s in style.get("selections", []))
                for kind, ids in values.items():
                    positive = {int(i) for i in ids if i and int(i) > 0}
                    used[kind].update(positive)
                    patch_ids[kind].update(positive)
    return {"matches": len(matches), "patches": dict(counts), "used": {k: sorted(v) for k, v in used.items()}, "byPatch": {p: {k: sorted(v) for k, v in kinds.items()} for p, kinds in by_patch.items()}}


def text_only(value):
    value = re.sub(r"<(?:br|/p|/mainText|/stats)[^>]*>", "\n", str(value or ""), flags=re.I)
    value = re.sub(r"%i:[^%\s]+%", "", value, flags=re.I)
    value = re.sub(r"@[^@\n]+@|\{\{[^}\n]+\}\}", "（动态数值）", value)
    return html.unescape(re.sub(r"<[^>]*>", "", value)).strip()


def build(args):
    from PIL import Image
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "images").mkdir(exist_ok=True)
    coverage = aggregate(args.samples)
    print("aggregate", coverage["matches"], "matches", {k: len(v) for k, v in coverage["used"].items()}, flush=True)
    get = local_client()
    if not get:
        raise SystemExit("A running same-user League client is needed for Chinese static assets; no login tokens are saved.")
    client_version = json.loads(get("/lol-patch/v1/game-version"))
    current_patch = ".".join(client_version.split(".")[:2])
    sources, failures = [], []
    lock = threading.Lock()
    asset_cache = {}

    def local_json(name):
        path = "/lol-game-data/assets/v1/" + name + ".json"
        data = get(path)
        sources.append({"source": "installed Tencent League client", "path": path, "version": client_version, "sha256": hashlib.sha256(data).hexdigest()})
        return json.loads(data)

    def image_file(source, splash=False):
        cache_key = source + ("|splash" if splash else "|icon")
        if cache_key in asset_cache:
            return asset_cache[cache_key]
        try:
            data = get(source) if source.startswith("/lol-game-data/assets/") else request_bytes(source)
            original_hash = hashlib.sha256(data).hexdigest()
            with Image.open(io.BytesIO(data)) as image:
                image.load()
                image.thumbnail((960, 540) if splash else (128, 128), Image.Resampling.LANCZOS)
                image = image.convert("RGB" if splash else "RGBA")
                encoded = io.BytesIO()
                image.save(encoded, "WEBP", quality=72 if splash else 87, method=4)
                blob = encoded.getvalue()
                width, height = image.size
            digest = hashlib.sha256(blob).hexdigest()
            path = OUT / "images" / (digest[:24] + ".webp")
            with lock:
                if not path.exists():
                    path.write_bytes(blob)
                sources.append({"asset": "/game-assets/images/" + path.name, "source": source, "version": client_version if source.startswith("/") else CURRENT, "originalSha256": original_hash, "sha256": digest, "width": width, "height": height})
            result = "/game-assets/images/" + path.name
            asset_cache[cache_key] = result
            return result
        except Exception as error:
            with lock:
                failures.append({"source": source, "error": type(error).__name__})
            return "/game-assets/unknown.svg"

    types = ("champion", "item", "augment", "spell", "rune")
    manifest = {"schemaVersion": 1, "currentVersion": client_version, "currentPatch": current_patch, "locale": "zh_CN", "current": {kind: {} for kind in types}, "versions": {}}
    local_data = {name: local_json(name) for name in ("champion-summary", "items", "cherry-augments", "summoner-spells", "perks")}
    # Data Dragon contains ordinary League champions; the client summary also
    # includes non-player and mode variants that are not part of this interface.
    champion_url = f"{DDBASE}/cdn/{CURRENT}/data/zh_CN/champion.json"
    try:
        raw = request_bytes(champion_url)
        champions = json.loads(raw)["data"]
        sources.append({"source": champion_url, "version": CURRENT, "sha256": hashlib.sha256(raw).hexdigest()})
    except Exception as error:
        champions = {str(row["id"]): {"key": str(row["id"]), "name": row["name"]} for row in local_data["champion-summary"] if 0 < row["id"] < 1000}
        failures.append({"source": champion_url, "error": type(error).__name__})
    champion_ids = {int(value["key"]) for value in champions.values()} | set(coverage["used"]["champion"])
    champion_summary = {row["id"]: row for row in local_data["champion-summary"]}
    dd_champions = {int(row["key"]): row for row in champions.values()}
    jobs = []

    def champion_record(ident):
        summary = champion_summary.get(ident)
        if not summary:
            return
        detail = local_json(f"champions/{ident}")
        dd = dd_champions.get(ident, {})
        skin = next((s for s in detail.get("skins", []) if s.get("isBase")), None)
        icon = image_file(summary["squarePortraitPath"])
        splash = image_file(skin["splashPath"], True) if skin else icon
        # zh_CN Data Dragon uses name=epithet/title=personal name. Normalize
        # our display API to name=Jinx and title=the Loose Cannon.
        manifest["current"]["champion"][str(ident)] = {"id": ident, "name": dd.get("title") or detail.get("title") or detail["name"], "title": dd.get("name", detail["name"]), "alias": detail.get("alias", ""), "description": text_only(detail.get("shortBio")), "icon": icon, "splash": splash, "sourceVersion": client_version, "sourcePatch": current_patch, "iconSourceVersion": client_version}

    def static_record(kind, row):
        ident = row["id"]
        if ident <= 0:
            return
        name = row.get("name", row.get("nameTRA", ""))
        if not name:
            return
        icon_path = row.get("iconPath", row.get("augmentLargeIconPath", ""))
        description = row.get("description") or row.get("longDesc") or row.get("summaryDescription") or ""
        record = {"id": ident, "name": name, "description": text_only(description), "descriptionAvailable": bool(description), "icon": image_file(icon_path), "sourceVersion": client_version, "sourcePatch": current_patch, "iconSourceVersion": client_version}
        if kind == "augment":
            record["rarity"] = {"kSilver": "silver", "kGold": "gold", "kPrismatic": "prism", "kEventChoice": "event"}.get(row.get("rarity"), "unknown")
            record["rarityLabel"] = {"silver": "白银", "gold": "黄金", "prism": "棱彩", "event": "特殊选择"}.get(record["rarity"], "未知品质")
            record["mode"] = "ARAM_MAYHEM" if row.get("augmentNameId", "").startswith("ARAM_") else "ARENA"
        manifest["current"][kind][str(ident)] = record

    with concurrent.futures.ThreadPoolExecutor(max_workers=10) as pool:
        jobs.extend(pool.submit(champion_record, ident) for ident in sorted(champion_ids))
        for kind, name in (("item", "items"), ("augment", "cherry-augments"), ("spell", "summoner-spells"), ("rune", "perks")):
            jobs.extend(pool.submit(static_record, kind, row) for row in local_data[name])
        for index, future in enumerate(concurrent.futures.as_completed(jobs), 1):
            future.result()
            if index % 200 == 0:
                print("local assets", index, "/", len(jobs), flush=True)
    print("current maps", {k: len(v) for k, v in manifest["current"].items()}, flush=True)

    versions = json.loads(request_bytes(DDBASE + "/api/versions.json"))
    patch_version = {}
    for version in versions:
        patch_version.setdefault(".".join(version.split(".")[:2]), version)

    def historical_metadata(patch, kind):
        version = patch_version.get(patch)
        if not version:
            return patch, kind, {}
        file = {"champion": "champion", "item": "item", "spell": "summoner", "rune": "runesReforged"}[kind]
        url = f"{DDBASE}/cdn/{version}/data/zh_CN/{file}.json"
        try:
            raw = request_bytes(url)
            data = json.loads(raw)
            with lock:
                sources.append({"source": url, "version": version, "sha256": hashlib.sha256(raw).hexdigest()})
            result = {}
            if kind == "rune":
                rows = [rune for style in data for slot in style["slots"] for rune in slot["runes"]]
                keyed = {str(row["id"]): row for row in rows}
            else:
                keyed = {str(row["key"] if kind in ("champion", "spell") else key): row for key, row in data["data"].items()}
            # Retain metadata for all observed IDs in each patch. Additional
            # unseen IDs still resolve against the complete current catalogue.
            for ident in coverage["byPatch"][patch][kind]:
                row = keyed.get(str(ident))
                if not row:
                    continue
                record = {"name": row["name"], "sourceVersion": version, "sourcePatch": patch}
                if kind == "champion":
                    record["name"], record["title"] = row.get("title") or row["name"], row["name"]
                else:
                    record["description"] = text_only(row.get("description", row.get("longDesc", "")))
                if str(ident) not in manifest["current"][kind] and kind == "item":
                    # Retired items can disappear from the current client. Keep
                    # their verified historical ID/name/icon rather than leave
                    # valid old games with an unmapped slot.
                    historical_icon = f"{DDBASE}/cdn/{version}/img/item/{row['image']['full']}"
                    record["icon"] = image_file(historical_icon)
                    record["iconSourceVersion"] = version
                    with lock:
                        manifest["current"][kind].setdefault(str(ident), {"id": ident, **record})
                result[str(ident)] = record
            return patch, kind, result
        except Exception as error:
            with lock:
                failures.append({"source": url, "error": type(error).__name__})
            return patch, kind, {}

    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        futures = [pool.submit(historical_metadata, patch, kind) for patch in coverage["patches"] for kind in ("champion", "item", "spell", "rune")]
        for index, future in enumerate(concurrent.futures.as_completed(futures), 1):
            patch, kind, records = future.result()
            manifest["versions"].setdefault(patch, {})[kind] = records
            if index % 16 == 0:
                print("historical metadata", index, "/", len(futures), flush=True)

    report = {"generatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "sourceGameVersion": client_version, "samples": {"matches": coverage["matches"], "patches": coverage["patches"]}, "coverage": {}, "historicalMetadata": {}, "limitations": ["Current icon and splash artwork may be used for historical records; iconSourceVersion identifies it.", "Augment source has no description text. Effects are not invented.", "No player identifiers, credentials, raw matches, or per-match details are included."]}
    for kind, ids in coverage["used"].items():
        mapped = manifest["current"][kind]
        missing = [ident for ident in ids if str(ident) not in mapped or mapped[str(ident)]["icon"].endswith("unknown.svg")]
        report["coverage"][kind] = {"observedIDs": len(ids), "mappedIDs": len(ids)-len(missing), "missingIDs": missing, "catalogueEntries": len(mapped)}
    for patch, kinds in coverage["byPatch"].items():
        report["historicalMetadata"][patch] = {kind: {"observed": len(ids), "exactMetadata": len(manifest["versions"].get(patch, {}).get(kind, {})) if kind != "augment" else (len(ids) if patch == current_patch else 0)} for kind, ids in kinds.items()}
    referenced = set()
    for kinds in [manifest["current"]]:
        for records in kinds.values():
            for record in records.values():
                for field in ("icon", "splash"):
                    if record.get(field, "").startswith("/game-assets/images/"):
                        referenced.add(record[field])
    for name in referenced:
        with Image.open(ROOT / "web" / name.lstrip("/")) as image:
            image.verify()
    report["validation"] = {"referencedImages": len(referenced), "validImages": len(referenced), "failedDownloads": failures, "imageBytes": sum((ROOT / "web" / name.lstrip("/")).stat().st_size for name in referenced)}
    (OUT / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    from build_entry_heroes import build_entry_heroes
    build_entry_heroes(manifest)
    (OUT / "coverage.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    (OUT / "sources.json").write_text(json.dumps(sources, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("coverage", json.dumps(report["coverage"], ensure_ascii=True), flush=True)
    print("validated images", len(referenced), "MiB", round(report["validation"]["imageBytes"] / 1048576, 2), "download failures", len(failures), flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--samples", default=str(ROOT / "samples/private/depth-20261126T063336Z-b1a12410"))
    parser.add_argument("--probe", action="store_true")
    args = parser.parse_args()
    if args.probe:
        get = local_client()
        print("local_static_available", bool(get))
        if get:
            for name in ["cherry-augments", "kiwi-augments", "items", "champion-summary", "perks", "summoner-spells"]:
                try:
                    data = json.loads(get("/lol-game-data/assets/v1/" + name + ".json"))
                    print(name, "count", len(data), "first", json.dumps(data[:1] if isinstance(data, list) else list(data)[:5], ensure_ascii=True)[:1800])
                except Exception as error:
                    print(name, "unavailable", type(error).__name__)
        return
    build(args)


if __name__ == "__main__":
    main()
