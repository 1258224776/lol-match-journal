// Real-data analytics + Marvel-Handbook Power Grid engine for Hextech Comic Issue #26 (v3 Original).
const isLive = Boolean(liveMeta && !(__embedded.demoMeta && liveMeta === __embedded.demoMeta));
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
const num = n => Math.round(Number(n || 0)).toLocaleString('zh-CN');
const pct = (w, g) => g ? (100 * w / g).toFixed(1) + '%' : '—';
const pctNum = (w, g) => g ? Number((100 * w / g).toFixed(1)) : 0;
const dur = s => pad(Math.floor(s / 60)) + ':' + pad(Math.floor(s % 60));
const hrs = s => {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h} 小时${m ? ' ' + m + ' 分' : ''}` : `${Math.max(1, m)} 分钟`;
};
const sum = (rows, k) => rows.reduce((t, m) => t + Number(m[k] || 0), 0);
const mean = (rows, k) => rows.length ? sum(rows, k) / rows.length : 0;
const bestBy = (rows, k) => rows.reduce((b, m) => (Number(m[k] || 0) > Number(b[k] || 0) ? m : b), rows[0]);
const kdaStr = rows => ((sum(rows, 'k') + sum(rows, 'a')) / Math.max(sum(rows, 'd'), 1)).toFixed(2);
const monthIdx = m => Number(m.at.slice(5, 7)) - 1;
const weekdayIdx = m => (new Date(m.at.slice(0, 10)).getUTCDay() + 6) % 7;
const hourOf = m => Number(m.at.slice(11, 13)) || 0;
const slotIdx = m => Math.floor(hourOf(m) / 4);
const dateCN = atStr => `${Number(atStr.slice(5, 7))} 月 ${Number(atStr.slice(8, 10))} 日`;
const lookup = (kind, id) => catalog[kind]?.[id] || {id, name: '#' + id, key: '', tier: ''};

function timeOfDay(hhmm) {
  const h = Number(String(hhmm || '00').slice(0, 2));
  if (h < 6) return '凌晨';
  if (h < 9) return '清晨';
  if (h < 12) return '上午';
  if (h < 14) return '中午';
  if (h < 18) return '下午';
  if (h < 23) return '晚上';
  return '深夜';
}

function group(rows) {
  const wins = sum(rows, 'win');
  return {rows, games: rows.length, wins, losses: rows.length - wins, rate: pct(wins, rows.length), rateNum: pctNum(wins, rows.length)};
}

function rankBy(rows, field, kind) {
  const map = new Map();
  for (const m of rows) {
    for (const id of new Set([].concat(m[field] || []))) {
      if (id === null || id === undefined || id === '') continue;
      if (!map.has(id)) map.set(id, []);
      map.get(id).push(m);
    }
  }
  return Array.from(map, ([id, list]) => ({
    ...group(list),
    ...(kind ? lookup(kind, id) : {name: String(id), key: ''})
  })).sort((a, b) => b.games - a.games || b.wins - a.wins || String(a.id ?? a.name).localeCompare(String(b.id ?? b.name)));
}

const NON_CORE_RE = /魄罗|之靴|胫甲|板靴|鞋|合剂|药水|饮品|守卫|眼石|药剂/;
const isCoreItem = id => {
  const numId = Number(id);
  if (!numId || numId === 2052) return false;
  const meta = catalog.item?.[numId];
  if (meta) return Boolean(meta.core) && !NON_CORE_RE.test(meta.name || '');
  return false;
};
const isVisibleLoadoutItem = isCoreItem;

function rankCoreItems(rows) {
  const map = new Map();
  for (const m of rows) {
    for (const id of new Set((m.items || []).filter(isCoreItem))) {
      if (!map.has(id)) map.set(id, []);
      map.get(id).push(m);
    }
  }
  return Array.from(map, ([id, list]) => ({
    ...group(list),
    ...lookup('item', id)
  })).sort((a, b) => b.games - a.games || b.wins - a.wins || a.id - b.id);
}

const itemRanks = rows => rankCoreItems(rows);
const heroRanks = rows => rankBy(rows, 'hero', 'champion');
const augmentRanks = rows => rankBy(rows, 'augments', 'augment');
const heroById = id => heroes.find(h => h.id === id);

// Filter out < 4-minute remakes / anti-cheat aborts (matches member_rankings.go duration_seconds >= 240; fallback if all matches < 240s)
const _validMatches = matches.filter(m => Number(m.seconds || 0) >= 240);
if (_validMatches.length > 0) matches = _validMatches;

const all = group(matches);
const heroes = heroRanks(matches);
const totalChampionPool = Number(__embedded.totalChampions) || Object.keys(catalog.champion || {}).length || 173;
const equipment = itemRanks(matches);
const cards = augmentRanks(matches);
const favoriteAug = cards[0] || {id: 0, name: '暂无强化', games: 0, wins: 0, rate: '—', rateNum: 0, tier: '', key: ''};
const augMin = cards.some(c => c.games >= 5) ? 5 : (cards.some(c => c.games >= 3) ? 3 : 1);
const aceAug = cards.filter(c => c.games >= augMin).sort((a, b) => b.rateNum - a.rateNum || b.games - a.games)[0] || favoriteAug;
const partners = rankBy(matches, 'squad');
const totalSeconds = sum(matches, 'seconds');
const totalHours = Math.max(1, Math.round(totalSeconds / 3600));

// Daily activity
const dayMap = new Map();
for (const m of matches) {
  const key = m.at.slice(0, 10);
  dayMap.set(key, (dayMap.get(key) || 0) + 1);
}
const activeDays = dayMap.size;
let peakDayKey = matches[0].at.slice(0, 10), peakDayGames = 0;
for (const [k, cnt] of dayMap.entries()) {
  if (cnt > peakDayGames) { peakDayGames = cnt; peakDayKey = k; }
}
const peakDayCN = dateCN(peakDayKey);

// Single-pass bucketing for months, 4-hour time slots, 24-hour clock, and weekdays (3x faster on 1,000+ match accounts!)
const monthBuckets = Array.from({length: 12}, () => []);
const slotBuckets = Array.from({length: 6}, () => []);
const weekdayBuckets = Array.from({length: 7}, () => []);
const hourCounts = Array(24).fill(0);
for (const m of matches) {
  const mi = monthIdx(m);
  if (mi >= 0 && mi < 12) monthBuckets[mi].push(m);
  const si = slotIdx(m);
  if (si >= 0 && si < 6) slotBuckets[si].push(m);
  const wi = weekdayIdx(m);
  if (wi >= 0 && wi < 7) weekdayBuckets[wi].push(m);
  const hi = hourOf(m);
  if (hi >= 0 && hi < 24) hourCounts[hi]++;
}
const maxHourCount = Math.max(1, ...hourCounts);
const months = monthBuckets.map((rows, idx) => ({index: idx, label: `${idx + 1}月`, ...group(rows), replays: 0}));

// Streaks (best win streak & worst losing streak!), 10-min instant replays, and play sessions
let curStreak = [], bestStreakRows = [];
let curLossStreak = 0, worstStreak = 0;
let sessionEndWins = 0, sessionEndLosses = 0;
for (let i = 0; i < matches.length; i++) {
  const m = matches[i];
  if (m.win) {
    curStreak.push(m);
    if (curStreak.length > bestStreakRows.length) bestStreakRows = curStreak.slice();
    curLossStreak = 0;
  } else {
    curStreak = [];
    curLossStreak++;
    if (curLossStreak > worstStreak) worstStreak = curLossStreak;
  }
  if (i > 0) {
    const prev = matches[i - 1];
    const pause = (Date.parse(m.at) - Date.parse(prev.at)) / 1000 - prev.seconds;
    if (pause >= 0 && pause <= 600) months[monthIdx(m)].replays++;
    if (pause > 2700) { if (prev.win) sessionEndWins++; else sessionEndLosses++; }
  }
}
if (matches.length) { if (matches[matches.length - 1].win) sessionEndWins++; else sessionEndLosses++; }
const sessionTotal = Math.max(1, sessionEndWins + sessionEndLosses);
const leaveWinPct = Math.round(100 * sessionEndWins / sessionTotal);
const bestStreak = bestStreakRows.length;
const replayCount = sum(months, 'replays');
const peakMonth = months.reduce((b, x) => x.games > b.games ? x : b, months[0]);

// Time horizons & late night
const slotDefs = [
  {label: '00–04', tag: '午夜'},
  {label: '04–08', tag: '破晓'},
  {label: '08–12', tag: '上午'},
  {label: '12–16', tag: '午后'},
  {label: '16–20', tag: '黄昏'},
  {label: '20–24', tag: '夜场'},
];
const slots = slotDefs.map((d, i) => ({...d, ...group(slotBuckets[i])}));
const topSlot = bestBy(slots, 'games');
const nightGames = slots[0].games + slots[5].games;
const nightRatio = Math.round(100 * nightGames / Math.max(1, all.games));
const afterMidnightGames = matches.filter(m => hourOf(m) < 6).length;

function lateScore(m) {
  const h = hourOf(m);
  const min = Number(m.at.slice(14, 16)) || 0;
  return (h < 6 ? h + 24 : h) * 60 + min;
}
const midnightMatch = matches.reduce((best, m) => lateScore(m) > lateScore(best) ? m : best, matches[0]);
const midnight = {
  ...midnightMatch, day: dateCN(midnightMatch.at), time: midnightMatch.at.slice(11, 16),
  tod: timeOfDay(midnightMatch.at.slice(11, 16)), heroObj: lookup('champion', midnightMatch.hero)
};

const weekdays = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'].map((label, i) => ({
  label, ...group(weekdayBuckets[i])
}));
const topWeekday = bestBy(weekdays, 'games');

// Tryhard losses vs Carried wins
const tryhardRows = matches.filter(m => !m.win && (m.dmg_rank ? m.dmg_rank === 1 : m.share >= 27));
const carriedRows = matches.filter(m => m.win && (m.dmg_rank ? m.dmg_rank === 5 : (m.share > 0 && m.share <= 14)));
const worstTryhard = tryhardRows.length ? bestBy(tryhardRows, 'damage') : null;
const worstTryhardHero = worstTryhard ? lookup('champion', worstTryhard.hero) : null;
const topCarried = carriedRows.length ? bestBy(carriedRows, 'seconds') : null;
const carriedHero = topCarried ? lookup('champion', topCarried.hero) : null;

// Longest & shortest real matches (remakes < 240s already filtered!)
const longestMatch = bestBy(matches, 'seconds');
const longestHero = lookup('champion', longestMatch.hero);
const winMatches = matches.filter(m => m.win);
const shortestPool = winMatches.length ? winMatches : matches;
const shortestMatch = shortestPool.reduce((b, m) => (Number(m.seconds || 0) < Number(b.seconds || 0) ? m : b), shortestPool[0]);
const shortestHero = lookup('champion', shortestMatch.hero);
const tempoBlitz = {
  ...shortestMatch, day: dateCN(shortestMatch.at), duration: dur(shortestMatch.seconds), heroObj: shortestHero
};
const tempoMarathon = {
  ...longestMatch, day: dateCN(longestMatch.at), duration: dur(longestMatch.seconds), heroObj: longestHero
};

// Ace hero (highest winrate with enough sample) & Worst winrate hero (for Win/Loss screen art)
const aceMin = heroes.some(h => h.games >= 10) ? 10 : (heroes.some(h => h.games >= 5) ? 5 : 1);
const aceHero = heroes.filter(h => h.games >= aceMin).sort((a, b) => b.rateNum - a.rateNum || b.games - a.games)[0] || heroes[0];
const worstLossHero = heroes.filter(h => h.games >= aceMin && h.id !== aceHero.id).sort((a, b) => a.rateNum - b.rateNum || b.losses - a.losses)[0]
  || heroes.find(h => h.id !== aceHero.id) || heroes[0];

// Data-driven opening trio for Screen 01 (skips #1 when >= 4 heroes so #1 stays unspoiled until Screen 05)
const gamesTrioHeroes = heroes.length >= 4 ? heroes.slice(1, 4) : heroes.slice(0, 3);

// Top 3 nemesis enemies
const enemyMap = new Map();
for (const m of matches) {
  for (const eid of new Set(m.enemies || [])) {
    if (!eid) continue;
    if (!enemyMap.has(eid)) enemyMap.set(eid, {id: eid, games: 0, wins: 0});
    const rec = enemyMap.get(eid);
    rec.games++;
    if (m.win) rec.wins++;
  }
}
const enemyList = Array.from(enemyMap.values(), e => ({
  ...e, ...lookup('champion', e.id), rate: pct(e.wins, e.games), rateNum: pctNum(e.wins, e.games)
}));
const enemyMin = enemyList.filter(e => e.games >= 8).length >= 3 ? 8 : (enemyList.filter(e => e.games >= 4).length >= 3 ? 4 : 1);
const topNemesis = enemyList.filter(e => e.games >= enemyMin).sort((a, b) => a.rateNum - b.rateNum || b.games - a.games).slice(0, 3);

// Combat peaks
const bigNight = bestBy(matches, 'damage');
const peakEnd = new Date(Date.parse(bigNight.at) + (bigNight.seconds + 8 * 3600) * 1000).toISOString().slice(11, 16);
const peakHero = lookup('champion', bigNight.hero);
const peak = {
  ...bigNight, day: dateCN(bigNight.at), time: bigNight.at.slice(11, 16),
  tod: timeOfDay(bigNight.at.slice(11, 16)), end: peakEnd, endTod: timeOfDay(peakEnd),
  duration: dur(bigNight.seconds), heroObj: peakHero, kda: [bigNight.k, bigNight.d, bigNight.a]
};
const rawTaken = bestBy(matches, 'taken');
const rawHeal = bestBy(matches, 'heal');
const rawCC = bestBy(matches, 'cc');
const peakTaken = {...rawTaken, heroObj: lookup('champion', rawTaken.hero)};
const peakHeal = {...rawHeal, heroObj: lookup('champion', rawHeal.hero)};
const peakCC = {...rawCC, heroObj: lookup('champion', rawCC.hero)};
const totalHeal = sum(matches, 'heal');
const totalAllySupport = sum(matches, 'ally_heal') + sum(matches, 'ally_shield');
const totalCC = sum(matches, 'cc');
const totalKills = sum(matches, 'k');
const totalDeaths = sum(matches, 'd');
const totalAssists = sum(matches, 'a');
const rawMaxK = bestBy(matches, 'k');
const rawMaxA = bestBy(matches, 'a');
const peakKills = {...rawMaxK, day: dateCN(rawMaxK.at), heroObj: lookup('champion', rawMaxK.hero)};
const peakAssists = {...rawMaxA, day: dateCN(rawMaxA.at), heroObj: lookup('champion', rawMaxA.hero)};
const zeroDeathWinRows = matches.filter(m => m.win && Number(m.d || 0) === 0);
const zeroDeathWins = zeroDeathWinRows.length;
const minWinDeaths = winMatches.length ? Math.min(...winMatches.map(m => Number(m.d || 0))) : 0;
const zeroDeathMatch = zeroDeathWinRows.length
  ? bestBy(zeroDeathWinRows, 'damage')
  : (winMatches.length ? winMatches.reduce((b, m) => (Number(m.d || 0) < Number(b.d || 0) ? m : b), winMatches[0]) : matches[0]);
const zeroDeathHero = lookup('champion', zeroDeathMatch.hero);

// Lucky Charm vs Cursed Duo Partner (same-team repeat squadmates) + each partner's signature hero splash!
function partnerTopHero(p) {
  if (!p || !p.rows || !p.rows.length) return heroes[0];
  const counts = new Map();
  for (const m of p.rows) {
    const hid = m.squad_heroes?.[p.name];
    if (hid) counts.set(hid, (counts.get(hid) || 0) + 1);
  }
  if (counts.size) {
    let bestId = 0, bestN = -1;
    for (const [id, n] of counts.entries()) {
      if (n > bestN) { bestN = n; bestId = id; }
    }
    return lookup('champion', bestId);
  }
  const sharedHeroes = heroRanks(p.rows);
  return sharedHeroes[0] || heroes[0];
}
const luckMinGames = partners.filter(p => p.games >= 5).length >= 2 ? 5
  : (partners.filter(p => p.games >= 3).length >= 2 ? 3 : 2);
const luckPool = partners.filter(p => p.games >= luckMinGames);
const luckyPartner = luckPool.length >= 2
  ? [...luckPool].sort((a, b) => b.rateNum - a.rateNum || b.games - a.games)[0]
  : null;
const cursedPartner = luckPool.length >= 2
  ? [...luckPool].filter(p => p.name !== luckyPartner.name).sort((a, b) => a.rateNum - b.rateNum || b.games - a.games)[0]
  : null;
const luckyPartnerHero = luckyPartner ? partnerTopHero(luckyPartner) : heroes[0];
let cursedPartnerHero = cursedPartner ? partnerTopHero(cursedPartner) : (heroes[1] || heroes[0]);
if (cursedPartner && cursedPartnerHero.id === luckyPartnerHero.id) {
  const alt = heroRanks(cursedPartner.rows).find(h => h.id !== luckyPartnerHero.id) || heroes.find(h => h.id !== luckyPartnerHero.id);
  if (alt) cursedPartnerHero = alt;
}
const totalGold = sum(matches, 'gold');
function itemMeasureWord(name) {
  const s = String(name || '');
  if (/[剑刃刀斧弓枪杖锤镰矛炮弩钩叉匕]/.test(s)) return '把';
  if (/[帽盔冠]/.test(s) || /面具|面罩/.test(s)) return '顶';
  if (/[戒环印徽]/.test(s)) return '枚';
  if (/[书典卷录]/.test(s)) return '本';
  if (/拳套|手套|护手/.test(s)) return '副';
  return '件';
}
const itemBuyCount = itemObj => Math.max(1, Math.floor(totalGold / (Number(itemObj?.price) || 3400)));
const totalDamage = sum(matches, 'damage');
const avgDamage = mean(matches, 'damage');
const avgTaken = mean(matches, 'taken');
const avgShare = mean(matches, 'share');
const avgKP = mean(matches, 'participation');
const maxSelfDeaths = Math.max(0, ...matches.map(m => m.d || 0));
const pentas = matches.filter(m => m.multi >= 5).length;

// Partner & Carry/Int highlights
let partner;
if (partners.length) {
  const p0 = partners[0];
  const shared = bestBy(p0.rows, 'damage');
  const sharedEnd = new Date(Date.parse(shared.at) + (shared.seconds + 8 * 3600) * 1000).toISOString().slice(11, 16);
  const partnerHeroId = shared.squad_heroes?.[p0.name];
  partner = {
    ...p0, myHero: lookup('champion', shared.hero),
    heroObj: partnerHeroId ? lookup('champion', partnerHeroId) : null,
    heroName: partnerHeroId ? lookup('champion', partnerHeroId).name : (isLive ? '' : '蔚'),
    day: dateCN(shared.at), end: sharedEnd, endTod: timeOfDay(sharedEnd), kda: kdaStr(p0.rows)
  };
} else {
  partner = {name: '', games: 0, wins: 0, rate: '—', myHero: peakHero, heroObj: null, heroName: '', day: peak.day, end: peak.end, endTod: peak.endTod, kda: kdaStr(matches)};
}

function enrichMate(raw) {
  if (!raw || !raw.name || !raw.hero) return null;
  return {
    ...raw, heroObj: lookup('champion', raw.hero),
    myHeroObj: raw.my_hero ? lookup('champion', raw.my_hero) : peakHero,
    day: raw.at ? dateCN(raw.at) : ''
  };
}
const carryMate = enrichMate(liveMeta?.carry_mate);
const intMate = enrichMate(liveMeta?.int_mate);

// Quiz options
const quizAugments = (() => {
  if (!isLive) {
    const picked = [1, 0, 2].map(i => cards.find(c => c.id === peak.augments?.[i])).filter(Boolean);
    if (picked.length === 3 && picked.some(c => c.id === favoriteAug.id)) return picked;
  }
  const top = cards.slice(0, 3);
  return top.length === 3 ? [top[1], top[0], top[2]] : top;
})();

// ORIGINAL MARVEL-HANDBOOK 5-AXIS COMIC POWER GRID & HERO ARCHETYPE CARD
const clampScore = (v, lo = 18, hi = 99) => Math.min(hi, Math.max(lo, Math.round(v)));
const powerGrid = [
  {code: 'DMG', label: '火力输出', score: clampScore(avgShare * 3.1)},
  {code: 'TNK', label: '硬扛承伤', score: clampScore(avgTaken / 310)},
  {code: 'SYN', label: '团战粘性', score: clampScore(avgKP * 1.15)},
  {code: 'DEX', label: '英雄广度', score: clampScore((heroes.length / Math.max(1, Math.min(80, totalChampionPool))) * 100)},
  {code: 'HYP', label: '上头指数', score: clampScore((replayCount / Math.max(1, all.games)) * 145 + nightRatio * 0.45)},
];
const comicGrade = all.games >= 300 || pentas >= 2 ? 'UR' : (all.games >= 120 || all.rateNum >= 56 ? 'SSR' : 'SR');
const heroArchetype = (() => {
  if (avgShare >= 26 && avgDamage >= 17000) return {codename: 'APEX CANNON', title: '乱斗主炮手', quote: '别管对面阵容多怪，活着就是把输出表轰穿。'};
  if (nightRatio >= 50 && replayCount >= 20) return {codename: 'NIGHT STALKER', title: '午夜秒开狂魔', quote: '嘴上永远说着最后一把，手却比闹钟还诚实。'};
  if (avgTaken >= 23000 || totalCC / Math.max(1, all.games) >= 24) return {codename: 'IRON BREAKER', title: '前排开团推土机', quote: '雪球中了就不讲道理，先飞进去再和队友商量。'};
  if (partners.length && partner.games >= all.games * 0.22) return {codename: 'SQUAD CAPTAIN', title: '铁血开黑队长', quote: '输赢其次，语音里那帮损友缺一个都不够味。'};
  if (heroes.length >= 30) return {codename: 'WILD CARD', title: '全能整活大师', quote: '骰子摇出谁都能整出花活，海斗没有绝活限制。'};
  return {codename: 'HEXTECH VETERAN', title: '海斗战场老炮儿', quote: '一进局就不虚，每把都要打出自己的漫画名场面。'};
})();

const heroStamps = [];
if (bestStreak >= 3) heroStamps.push(`连胜 ${bestStreak} 场`);
if (pentas > 0) heroStamps.push(`${pentas} 次五杀`);
if (replayCount >= 10) heroStamps.push(`${replayCount} 次秒开`);
if (tryhardRows.length >= 5) heroStamps.push(`${tryhardRows.length} 场尽力局`);
if (heroes.length >= 15) heroStamps.push(`解锁 ${heroes.length} 英雄`);
if (heroStamps.length < 3) heroStamps.push(`全年 ${all.games} 局`, `胜率 ${all.rate}`);

// High-res splash resolver: ALL 173 champions use their unified classic base splash (sp_<id>)!
function heroSplashKey(heroObj) {
  if (!heroObj) return art.sp_222 ? 'sp_222' : 'cat';
  const sp = 'sp_' + heroObj.id;
  if (art[sp]) return sp;
  if (heroObj.key && art[heroObj.key]) return heroObj.key;
  return art.sp_222 ? 'sp_222' : 'cat';
}

const coverHero = (peakHero && peakHero.id !== heroes[0].id) ? peakHero : heroes[0];
const peakMonthHero = heroRanks(peakMonth.rows).find(h => h.id !== coverHero.id && h.id !== heroes[0].id)
  || (longestHero.id !== heroes[0].id ? longestHero : null)
  || heroRanks(peakMonth.rows)[0] || longestHero;

const showcaseKeys = ['arcane', 'duo'];
const heroArtPool = Array.from(new Set([
  ...showcaseKeys.filter(k => art[k]),
  ...heroes.slice(0, 14).map(h => 'sp_' + h.id).filter(k => art[k])
]));

const report = {
  year: liveMeta?.year || 2026,
  player: liveMeta?.player || '今晚不加班',
  region: liveMeta?.region || '艾欧尼亚',
  period: liveMeta?.period || '2026.01.01 – 12.28',
  games: all.games,
  wins: all.wins,
  rate: all.rate,
  augments: quizAugments
};

const state = {
  scene: 0,
  selectedMonth: peakMonth.index,
  heroIdx: 0,
  gearHero: 0,
  gearId: equipment[0]?.id || 0,
  augTier: 'all',
  augSort: 'games',
  augPage: 0,
  augId: cards[0]?.id || 0,
  revealed: new Set(),
  partnerRevealed: false,
  posterTpl: 'issue',
  posterHeroIdx: 0,
  showName: true,
  soundOn: false
};
