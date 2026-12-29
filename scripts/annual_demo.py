"""Deterministic fictional matches for the offline 2026 yearbook. No account input."""

from collections import Counter
from datetime import datetime, timedelta
from random import Random

# Matches, wins and starts within 10 minutes of the last game ending.
MONTHS = [(8, 4, 3), (13, 8, 5), (15, 9, 5), (12, 7, 5), (21, 12, 8), (13, 9, 4),
          (22, 11, 8), (24, 14, 10), (19, 10, 8), (23, 13, 9), (32, 20, 18), (22, 14, 9)]
# Champion, matches, wins, play style, pool of possible final inventory items.
ROSTER = [
    (222, 42, 26, 'carry', [3031, 3085, 3006, 3072, 3094, 6676, 3036, 6672]),
    (103, 30, 19, 'mage', [3118, 3020, 3089, 4645, 3157, 3135, 6655, 4628]),
    (875, 18, 10, 'front', [3084, 2501, 3047, 3053, 3083, 3748, 3075, 3065]),
    (99, 16, 10, 'mage', [6655, 3020, 3089, 4645, 3135, 4628, 3157, 3102]),
    (236, 15, 8, 'carry', [3031, 3508, 3006, 6676, 3072, 6675, 3036, 3094]),
    (245, 13, 8, 'mage', [3100, 3020, 3089, 3157, 4645, 3135, 3152, 3115]),
    (89, 12, 7, 'front', [3084, 3111, 3075, 3083, 3110, 6665, 3065, 3143]),
    (81, 11, 6, 'carry', [3078, 3004, 3158, 6694, 3072, 3161, 6692, 3153]),
    (21, 10, 6, 'carry', [6676, 3031, 3006, 3072, 3036, 3142, 6694, 3094]),
    (254, 9, 5, 'front', [3078, 3047, 3071, 3053, 6333, 6610, 3075, 3065]),
    (145, 8, 5, 'carry', [3124, 3006, 6672, 3115, 3089, 3085, 3153, 3091]),
    (115, 7, 3, 'mage', [6655, 3020, 3089, 4645, 3135, 6653, 3157, 4628]),
    (157, 6, 4, 'carry', [3031, 3006, 3153, 3072, 6673, 6333, 3046, 3053]),
    (22, 6, 3, 'carry', [3006, 3085, 3031, 6672, 3072, 3153, 3094, 3036]),
    (238, 5, 2, 'carry', [3142, 3158, 6692, 6694, 3071, 6676, 3161, 6333]),
    (36, 5, 3, 'front', [3084, 3047, 3083, 3065, 3075, 2501, 3748, 6665]),
    (63, 4, 2, 'mage', [6653, 3020, 3116, 3089, 3135, 3165, 3157, 4645]),
    (45, 3, 2, 'mage', [3089, 3020, 6655, 3135, 3157, 3102, 4645, 4628]),
    (67, 2, 1, 'carry', [3153, 3006, 3124, 6672, 3091, 3072, 3046, 6673]),
    (412, 2, 1, 'front', [3084, 3111, 3075, 3065, 6665, 3110, 3083, 3143]),
]
# Only these four familiar teammates are named in the demo.
TEAMMATES = [('今晚早点睡', 63, 39), ('给我留个血包', 38, 26), ('魄罗饲养员', 26, 14), ('闪现接雪球', 17, 6)]
PEAK = datetime(2026, 11, 19, 1, 17)
PEAK_ITEMS = [3006, 3031, 3085, 3072, 3094, 6676]
QUIZ = [(1225, 36, 24), (1048, 23, 12), (1133, 29, 16)]
OTHERS = [1001, 1002, 1005, 1006, 1007, 1011, 1013, 1018, 1020, 1022, 1025, 1026, 1027, 1028,
          1029, 1030, 1034, 1036, 1037, 1038, 1041, 1044, 1045, 1046, 1047, 1051, 1054, 1057,
          1058, 1060, 1062, 1063, 1067, 1068, 1071, 1073, 1074, 1077, 1079, 1080, 1081, 1084,
          1087, 1088, 1092, 1097, 1098, 1103, 1105, 1112, 1113, 1115, 1116, 1118, 1129, 1138,
          1149, 1150, 1151, 1152, 1170, 1181, 1187, 1195, 1204, 1211]


def schedule(rng):
    for month, (games, wins, replays) in enumerate(MONTHS, 1):
        days = list(range(1, 29))
        if month == 11:
            days.remove(19)
            days.remove(18)
        sessions = games - replays
        starts = [datetime(2026, month, day, rng.choice([0, 9, 12, 14, 16, 18, 19, 20, 20, 21, 21, 21, 22, 22, 23]), rng.randrange(60))
                  for day in rng.sample(days, sessions - int(month == 11))]
        if month == 11:
            starts.append(PEAK)
        lengths = [1] * sessions
        for _ in range(replays):
            possible = [i for i, start in enumerate(starts) if lengths[i] < 4 and start != PEAK]
            lengths[rng.choice(possible)] += 1
        results = [True] * (wins - int(month == 11)) + [False] * (games - wins)
        rng.shuffle(results)
        for start, length in zip(starts, lengths):
            for _ in range(length):
                high = start == PEAK
                seconds = 1391 if high else int(rng.triangular(501, 1900, 1030))
                yield start, seconds, True if high else results.pop()
                start += timedelta(seconds=seconds + rng.randint(95, 590))


def demo_matches():
    rng = Random(20261119)
    rows = []
    pool = {True: [], False: []}
    for hero, games, wins, _, _ in ROSTER:
        pool[True].extend([hero] * (wins - int(hero == 222)))
        pool[False].extend([hero] * (games - wins))
    for ids in pool.values():
        rng.shuffle(ids)
    for start, seconds, win in sorted(schedule(rng)):
        high = start == PEAK
        hero = 222 if high else pool[win].pop()
        _, _, _, style, options = next(entry for entry in ROSTER if entry[0] == hero)
        front = style == 'front'
        size = min(6, max(3, round(seconds / 245) + rng.choice([0, 0, 1])))
        chosen = [i for i, item in enumerate(options) if rng.random() < (.92 if i < 2 else .62 if i < 5 else .32)]
        while len(chosen) < size:
            chosen.append(rng.choice([i for i in range(len(options)) if i not in chosen]))
        items = [options[i] for i in chosen[:size]]
        k = rng.randint(2, 13) + 3 * win + int(seconds / 470) - 3 * front
        d = rng.randint(3, 10) + 2 * (not win) + front
        a = rng.randint(7, 23) + 4 * win + 4 * front
        damage = int(seconds * rng.uniform(8 if front else 11, 18 if front else 21))
        if high:
            k, d, a, damage, items = 22, 6, 19, 38620, PEAK_ITEMS
        share = 34.5 if high else round(min(37, damage / seconds * rng.uniform(1.05, 1.7)), 1)
        multi = rng.choices([1, 2, 3, 4, 5], [38, 38, 17, 6, 1])[0]
        dmg_rank = 1 if (high or share >= 28) else (5 if share < 14 else rng.choices([1, 2, 3, 4, 5], [14, 24, 28, 22, 12])[0])
        heal = int(seconds * rng.uniform(14 if front else 3, 42 if front else 11))
        if hero == 36:
            heal = int(seconds * rng.uniform(35, 68))
        taken = int(seconds * rng.uniform(22 if front else 10, 39 if front else 22))
        if hero == 89:
            taken = int(seconds * rng.uniform(38, 56))
        enemies_pool = [e[0] for e in ROSTER if e[0] != hero]
        enemies = sorted(rng.sample(enemies_pool, 5))
        rows.append(dict(at=start.isoformat() + '+08:00', seconds=seconds, win=win, hero=hero,
                         items=items, augments=[], squad=[], enemies=enemies, k=k, d=d, a=a,
                         damage=damage, dmg_rank=dmg_rank, share=share,
                         taken=taken,
                         heal=heal, ally_heal=rng.randint(0, 6500) if hero in (99, 412) else 0,
                         ally_shield=rng.randint(0, 8200) if hero in (99, 89) else 0,
                         gold=int(seconds * rng.uniform(10, 14)), cc=rng.randint(5, 51 if front else 26),
                         participation=round(100 * (k + a) / (k + a + rng.randint(3, 20)), 1),
                         multi=min(k, multi)))
    peak = next(row for row in rows if row['at'].startswith(PEAK.isoformat()))

    def assign(field, key, games, wins, include_peak):
        if include_peak:
            peak[field].append(key)
        for win, count in ((True, wins - int(include_peak)), (False, games - wins)):
            candidates = [r for r in rows if r is not peak and r['win'] == win]
            for row in rng.sample(candidates, count):
                row[field].append(key)

    for id_, games, wins in QUIZ:
        assign('augments', id_, games, wins, True)
    for idx, (name, games, wins) in enumerate(TEAMMATES):
        assign('squad', name, games, wins, idx == 0)
    for row in rows:
        if row is not peak:
            slots = 3 if row['seconds'] < 1000 else 4
            row['augments'].extend(rng.sample(OTHERS, slots - len(row['augments'])))
    # Give 2 realistic clean wins a 0-death showcase in demo preview
    zero_candidates = [r for r in rows if r is not peak and r['win'] and r['seconds'] < 900][:2]
    for r in zero_candidates:
        r['d'] = 0
    assert max(rows, key=lambda row: row['damage']) is peak
    assert Counter(i for r in rows for i in r['augments']).most_common(1) == [(1225, 36)]
    return rows


def demo_meta():
    return {
        'year': 2026,
        'player': '今晚不加班',
        'region': '艾欧尼亚',
        'period': '2026.01.01 – 12.28',
        'carry_mate': {
            'name': '今晚早点睡', 'hero': 875, 'my_hero': 222, 'at': '2026-08-14T22:40:00+08:00',
            'win': True, 'k': 24, 'd': 7, 'a': 28, 'damage': 68420, 'share': 38.4,
        },
        'int_mate': {
            'name': '闪现接雪球', 'hero': 63, 'my_hero': 103, 'at': '2026-06-02T23:18:00+08:00',
            'win': False, 'k': 1, 'd': 16, 'a': 4, 'damage': 9420, 'share': 8.2,
        },
    }
