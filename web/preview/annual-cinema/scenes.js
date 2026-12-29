// 16 Original 100% Flat Borderless Pop-Comic 16:9 Poster Screens (v5.4 Performance + UX)
// Lazy-hydrated images (data-src) with eager cover priority & automatic network retry!
const artImg = (key, alt = '', eager = false) => {
  const src = art[key];
  if (!src) return '';
  if (eager) return `<img src="${src}" alt="${esc(alt)}" fetchpriority="high" decoding="async" draggable="false">`;
  return `<img data-src="${src}" alt="${esc(alt)}" decoding="async" draggable="false">`;
};

function barcodeSvg() {
  const widths = [3, 1, 2, 1, 4, 1, 1, 2, 3, 1, 2, 2, 1, 3, 1, 1, 4, 2, 1, 2, 1, 3, 2, 1, 3];
  let x = 2;
  const rects = widths.map((w, i) => {
    const r = i % 2 === 0 ? `<rect x="${x}" y="2" width="${w * 1.6}" height="24" fill="currentColor"/>` : '';
    x += w * 1.8;
    return r;
  }).join('');
  return `<svg class="comic-barcode" viewBox="0 0 ${Math.ceil(x + 2)} 34" aria-hidden="true">${rects}<text x="2" y="33" font-size="6.8" font-family="monospace" fill="currentColor">2026-HAIDOU-026</text></svg>`;
}

// 00: COVER — Pure Black Left + Player's Real Cover Hero Right + Giant 2026 + Kinetic Launch CTA
function s00Cover() {
  const coverArt = heroSplashKey(coverHero, 'cat', 'cat');
  return `<section class="scene s-cover is-active is-seen" data-scene="0">
    <div class="cover-right-art">${artImg(coverArt, coverHero.name, true)}</div>
    <div class="cover-slash-accent" aria-hidden="true"></div>
    <div class="cover-dots" aria-hidden="true"></div>
    <div class="pad cover-grid">
      <div class="cover-left">
        <div class="cover-year anim-slam" style="--d:40ms">${report.year}</div>
        <div class="cover-kicker anim" style="--d:100ms"><span class="sfx-flat is-red">POW!</span><span>海斗数据 · 美漫年度特刊</span></div>
        <h1 class="cover-cn anim-slam" style="--d:140ms">再来一局<span>!</span></h1>
        <p class="cover-sub anim" style="--d:210ms">“说好赢一把就睡，结果在海克斯大乱斗打了一整年。”</p>
        <div class="cover-who anim" style="--d:260ms"><b>@${esc(report.player)}</b><span>${esc(report.region)} · ${esc(report.period)}</span></div>
        <div class="cover-btns anim" style="--d:320ms">
          <button class="flat-btn is-lime cover-launch-btn" data-start><span>开启 2026 年度报告</span><em aria-hidden="true">→</em></button>
          <button class="flat-btn is-dark-alt" data-jump-end>直达高清海报</button>
        </div>
        <div class="scroll-cue anim" id="scroll-cue" style="--d:380ms">↓ 点击上方开启，或向下滚动浏览全部 19 幕</div>
      </div>
    </div>
  </section>`;
}

// 01: TOTAL GAMES — Paper Left + Player's Real Hero Strip Montage Right + Volt Lime Diagonal Floor (ZERO #1 spoilers!)
function s01Games() {
  // Mobile-only recent match mosaic wall (bright = win, dim = loss; up to 66 tiles = 11x6)
  const wallMatches = matches.slice(-66).reverse();
  const wallTiles = wallMatches.map(m => {
    const h = lookup('champion', m.hero);
    const src = h.key && art[h.key] ? artImg(h.key, '') : '';
    return `<i class="mmw-tile ${m.win ? 'is-win' : 'is-loss'}">${src}</i>`;
  }).join('');
  return `<section class="scene s-games" data-scene="1">
    <div class="mob-only mob-match-wall" aria-hidden="true">${wallTiles}</div>
    <div class="games-hero-trio" style="--cols:${gamesTrioHeroes.length}" aria-hidden="true">
      ${gamesTrioHeroes.map(h => `<div class="gt-strip">${artImg(heroSplashKey(h, 'cat', 'star'), h.name)}</div>`).join('')}
    </div>
    <div class="games-lime-slab" aria-hidden="true"></div>
    <div class="games-dots" aria-hidden="true"></div>
    <div class="pad games-layout">
      <div class="flat-label is-dark anim" style="--d:40ms">01 // 2026 总出场</div>
      <div class="games-hero anim-slam" style="--d:90ms">
        <span class="mono-giant" data-count="${all.games}">0</span>
        <span class="mono-unit">局</span>
      </div>
      <div class="games-foot anim" style="--d:190ms">
        <p class="mega-copy is-ink"><span class="mob-only">亮格是赢，暗格是输 · </span>今年有 <b>${activeDays} 天</b>来海克斯大乱斗报到，其中 <b>${replayCount} 次</b>打完一局，不到 10 分钟又开了下一把。</p>
      </div>
    </div>
  </section>`;
}

// 02: HOURS & 12-MONTH PULSE — Pure Black + Player's Peak-Month / Longest-Game Hero Cutout + Crisp Flat 12-Month Bars
function s02Hours() {
  const maxM = Math.max(1, ...months.map(m => m.games));
  const sel = months[state.selectedMonth] || peakMonth;
  const hoursArt = heroSplashKey(peakMonthHero, 'cat', 'star');
  return `<section class="scene s-hours" data-scene="2">
    <div class="hours-art-cut" aria-hidden="true">${artImg(hoursArt, peakMonthHero.name)}</div>
    <div class="pad hours-layout">
      <div class="hours-top anim-slam" style="--d:50ms">
        <div class="hours-num-wrap">
          <span class="mono-giant is-white" data-count="${totalHours}">0</span>
          <span class="mono-unit is-lime">小时</span>
        </div>
        <div class="hours-side">
          <span class="flat-label is-lime">02 // 乱斗耗时与月度走势</span>
          <p class="mega-copy"><b>${peakMonth.label}</b>打得最上头（${peakMonth.games} 局），最肝单日 <b>${peakDayCN}</b> 一天干了 <b>${peakDayGames} 局</b>。</p>
          <div class="month-readout" id="dossier-month-detail">
            <b>${sel.label}</b> · ${sel.games ? `${sel.games} 局（${sel.wins} 胜 · 胜率 ${sel.rate}）` : '本月戒网成功'} · 秒开 ${sel.replays} 次
          </div>
        </div>
      </div>

      <div class="flat-12-bars anim" style="--d:170ms">
        ${months.map((m, i) => {
          const h = m.games ? Math.max(10, Math.round(100 * m.games / maxM)) : 3;
          return `<button class="f12-col ${i === state.selectedMonth ? 'is-active' : ''} ${m === peakMonth ? 'is-peak' : ''}" data-month="${i}" style="--i:${i}">
            <span class="f12-val">${m.games || ''}</span>
            <span class="f12-track"><span class="f12-bar" style="height:${h}%"></span></span>
            <span class="f12-mo">${i + 1}月</span>
          </button>`;
        }).join('')}
      </div>
    </div>
  </section>`;
}

// 03: WIN / LOSS DIAGONAL SLASH — Player's Ace Winrate Hero (Lime) vs Player's Toughest Loss Hero (Black) + Exact-Angle Crimson Ribbon
function s03WinLoss() {
  const winArt = heroSplashKey(aceHero, 'cat', 'star');
  const lossObj = worstTryhardHero || worstLossHero;
  const lossArt = heroSplashKey(lossObj, 'cat', 'night');
  return `<section class="scene s-winloss" data-scene="3">
    <div class="wl-win-art" aria-hidden="true"><div class="wl-win-frame">${artImg(winArt, aceHero.name)}</div></div>
    <div class="wl-black-half" aria-hidden="true">
      <div class="wl-loss-art"><div class="wl-loss-frame">${artImg(lossArt, lossObj.name)}</div></div>
    </div>
    <div class="wl-slash-ribbon" aria-hidden="true">
      <span class="wl-ribbon-full">WIN RATE ${all.rate} // 最长 ${bestStreak} 连胜${worstStreak >= 2 ? ` · 最长 ${worstStreak} 连跪` : ''} // KDA ${kdaStr(matches)}</span>
      <span class="wl-ribbon-mob">WIN RATE ${all.rate} // 最长 ${bestStreak} 连胜${worstStreak >= 2 ? ` · ${worstStreak} 连跪` : ''}</span>
    </div>
    <div class="pad wl-layout">
      <div class="wl-wins anim-slam" style="--d:60ms">
        <span class="flat-label is-dark">03 // 全年胜负</span>
        <div class="wl-big is-ink"><strong data-count="${all.wins}">0</strong><b>胜</b></div>
      </div>
      <div class="wl-losses anim-slam" style="--d:160ms">
        <div class="wl-big is-white"><strong data-count="${all.losses}">0</strong><b>负</b></div>
        <p class="wl-note">手感最烫连赢 <b>${bestStreak} 局</b>${worstStreak >= 2 ? `，最头铁连跪 <b>${worstStreak} 局</b>还不肯睡` : ''}，场均 KDA <b>${kdaStr(matches)}</b>。</p>
      </div>
    </div>
  </section>`;
}

// 04: MIDNIGHT LATE SHIFT — Pure Black Left + Hard-Cut High-Contrast Midnight Hero Splash Right + Mobile 24h Radar Clock
function renderMobileClockDial() {
  const lateHour = Number(midnight.time.slice(0, 2)) || 0;
  const cx = 160, cy = 160, rIn = 84;
  const bars = hourCounts.map((cnt, h) => {
    const angle = (h * 15 - 90) * Math.PI / 180;
    const ratio = cnt ? Math.max(0.18, cnt / maxHourCount) : 0.08;
    const len = 10 + ratio * 46;
    const x1 = cx + Math.cos(angle) * rIn;
    const y1 = cy + Math.sin(angle) * rIn;
    const x2 = cx + Math.cos(angle) * (rIn + len);
    const y2 = cy + Math.sin(angle) * (rIn + len);
    const isLate = h === lateHour;
    const isNight = h < 6 || h >= 22;
    const stroke = isLate ? '#ff2a5f' : (cnt > 0 ? (isNight ? '#ccff00' : '#ffe135') : 'rgba(245,241,230,0.18)');
    const sw = isLate ? 11 : 8;
    return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="butt"/>`;
  }).join('');
  return `<div class="mob-only mob-clock-wrap anim-slam" style="--d:90ms">
    <svg class="mob-clock-svg" viewBox="0 0 320 320" aria-hidden="true">
      <circle cx="160" cy="160" r="80" fill="#08080b" stroke="rgba(204,255,0,0.35)" stroke-width="2" stroke-dasharray="6 5"/>
      ${bars}
      <text x="160" y="18" text-anchor="middle" fill="#ccff00" font-size="13" font-weight="900">0点</text>
      <text x="304" y="165" text-anchor="middle" fill="rgba(245,241,230,0.72)" font-size="12" font-weight="800">6点</text>
      <text x="160" y="312" text-anchor="middle" fill="rgba(245,241,230,0.72)" font-size="12" font-weight="800">12点</text>
      <text x="18" y="165" text-anchor="middle" fill="rgba(245,241,230,0.72)" font-size="12" font-weight="800">18点</text>
    </svg>
    <div class="mob-clock-center">
      <b>${midnight.time}</b>
      <span>${midnight.tod} · ${esc(midnight.heroObj.name)}</span>
    </div>
  </div>`;
}

function s04Midnight() {
  const nightSplash = heroSplashKey(midnight.heroObj, 'night', 'night');
  return `<section class="scene s-midnight" data-scene="4">
    <div class="mid-right-art">${artImg(nightSplash, midnight.heroObj.name)}</div>
    <div class="pad mid-layout">
      <div class="mid-left">
        <div class="mid-top-row anim" style="--d:50ms">
          <span class="sfx-flat is-red">LATE SHIFT!</span>
          <span class="flat-label is-yellow">${midnight.day}${midnight.tod}</span>
        </div>
        ${renderMobileClockDial()}
        <div class="mid-giant-time anim-slam" style="--d:100ms">${midnight.time}</div>
        <p class="mega-copy anim" style="--d:170ms">今年最晚的一局，你用 <b>${esc(midnight.heroObj.name)}</b> 打到 ${midnight.tod} ${midnight.time}${midnight.win ? '，还稳稳赢了' : '，虽败犹荣'}。${afterMidnightGames > 0 ? `零点到六点共出战 <b>${afterMidnightGames} 局</b>。` : '今年作息克制，很少通宵。'}</p>
        <div class="mid-leave anim" style="--d:240ms">
          <div class="mid-leave-head">
            <span>下线前最后一把</span>
            <b>${leaveWinPct}% 赢着下线</b>
            <small>${topWeekday.label}最爱开（${topWeekday.games}局） · 主场${topSlot.tag}</small>
          </div>
          <div class="mid-leave-bar">
            <div class="mlb-w" style="width:${leaveWinPct}%">赢走 ${sessionEndWins}</div>
            <div class="mlb-l" style="width:${100 - leaveWinPct}%">输走 ${sessionEndLosses}</div>
          </div>
        </div>
        <div class="story-cue anim" style="--d:300ms">下一幕 · 揭晓你的 2026 年度本命主角 ↓</div>
      </div>
    </div>
  </section>`;
}

// 05: PROTAGONIST REVEAL — Guided Suspense Teaser -> Comic Roulette -> Bright Hero + Top 5 Cast
function s05Protagonist() {
  const focus = heroes[state.heroIdx] || heroes[0];
  const topH = heroes[0];
  const sp = heroSplashKey(focus, 'cat', 'battle');
  const unlocked = state.revealed.has('hero');
  return `<section class="scene s-protag ${unlocked ? 'is-unveiled' : ''}" data-scene="5">
    <div class="suspense-veil ${unlocked ? 'done' : ''}" id="hero-veil">
      <span class="flat-label is-lime">05 // 悬念揭晓 · 年度本命主角</span>
      <h3 class="sv-title">今年你点亮了 <b>${heroes.length}</b> 位英雄</h3>
      <p class="sv-clue">但有一位你整整选了 <b>${topH.games} 局</b>，胜率打出 <b>${topH.rate}</b>——还记得是谁吗？</p>
      <button type="button" class="flat-btn is-lime sv-btn" data-reveal="hero">揭晓 2026 年度本命 →</button>
    </div>
    <div class="roulette-veil done" id="hero-roulette">
      <div class="roulette-box"><img id="roulette-img" data-src="${art[heroes[0].key] || art.cat}" alt="" decoding="async"></div>
      <div class="roulette-label">LOCKING MAIN CAST…</div>
    </div>
    <div class="protag-left-art" id="hero-backdrop">${artImg(sp, focus.name)}</div>

    <div class="pad protag-layout">
      <div class="protag-right">
        <span class="flat-label is-lime anim" style="--d:50ms">05 // 2026 年度本命主角</span>
        <div class="protag-code anim" style="--d:90ms" id="hero-code">MAIN CAST · ${esc((focus.key || 'MVP').toUpperCase())}</div>
        <h2 class="protag-name anim-slam" style="--d:120ms" id="hero-name">${esc(focus.name)}</h2>
        <div class="protag-big-stat anim" style="--d:180ms" id="hero-medal">
          <strong>${focus.games} 局</strong>
          <span>胜率 <b>${focus.rate}</b> · ${focus.wins} 胜 · KDA ${kdaStr(focus.rows)}</span>
        </div>
        <div class="protag-strip anim" style="--d:240ms">
          ${heroes.slice(0, 5).map((h, i) => `<button class="ps-btn ${i === state.heroIdx ? 'active' : ''}" data-pick-hero="${i}" style="--i:${i}">
            ${artImg(h.key, h.name)}
            <b>${esc(h.name)}</b>
            <span>${h.games} 局</span>
          </button>`).join('')}
        </div>
      </div>
    </div>
  </section>`;
}

// 06: HERO POOL & TOP CAST — Crisp Pure Paper + Giant Pool Number + Flat Edge-to-Edge Ranking
function s06Pool() {
  return `<section class="scene s-pool" data-scene="6">
    <div class="pad pool-layout">
      <div class="pool-left anim-slam" style="--d:60ms">
        <span class="flat-label is-dark">06 // 英雄池与常玩榜</span>
        <div class="pool-giant"><strong>${heroes.length}</strong><span>/ ${totalChampionPool}</span></div>
        <p class="mega-copy is-ink">今年一共点亮 <b>${heroes.length} 位英雄</b>，还有 ${Math.max(0, totalChampionPool - heroes.length)} 位等着下次随机到。</p>
        <div class="ace-flat">
          <div class="ace-splash">${artImg(heroSplashKey(aceHero), aceHero.name)}</div>
          <div class="ace-meta-row">
            <span class="sfx-flat is-red is-sm">ACE 胜率王牌</span>
            <div class="ace-flat-row">
              ${artImg(aceHero.key, aceHero.name)}
              <div><b>${esc(aceHero.name)}</b><span>${aceHero.games} 局 ${aceHero.wins} 胜 · <strong>${aceHero.rate}</strong></span></div>
            </div>
          </div>
        </div>
        <div class="story-cue is-paper">下一幕 · 引爆今年最高伤害名场面 ↓</div>
      </div>

      <div class="pool-right anim" style="--d:160ms">
        <div class="flat-rank-list">
          ${heroes.slice(0, 7).map((h, i) => `<div class="fr-row ${i === 0 ? 'is-top' : ''}" style="--i:${i}">
            <i>0${i + 1}</i>
            ${artImg(h.key, h.name)}
            <b>${esc(h.name)}</b>
            <span>${h.games} 局</span>
            <strong>${h.rate}</strong>
          </div>`).join('')}
        </div>
      </div>
    </div>
  </section>`;
}

// 07: PEAK DAMAGE — Guided Suspense Teaser -> Bright Crisp Full-Color Hero Top + Solid Black Bottom
function s07PeakDamage() {
  const peakArt = heroSplashKey(peakHero);
  const peakVisibleItems = (peak.items || []).filter(isVisibleLoadoutItem);
  const unlocked = state.revealed.has('peak');
  return `<section class="scene s-peak ${unlocked ? 'is-unveiled' : ''}" data-scene="7">
    <div class="suspense-veil ${unlocked ? 'done' : ''}" id="peak-veil">
      <span class="flat-label is-yellow">07 // 悬念揭晓 · 最高伤害之夜</span>
      <h3 class="sv-title">${peak.day} · 激战 <b>${peak.duration}</b></h3>
      <p class="sv-clue">这一把你打出了 <b>${peak.kda.join(' / ')}</b>，独自包办全队 <b>${peak.share}%</b> 输出——</p>
      <button type="button" class="flat-btn is-lime sv-btn" data-reveal="peak">引爆最高伤害名场面 →</button>
    </div>
    <div class="peak-top-art">
      ${artImg(peakArt, peakHero.name)}
      <div class="peak-seam-bar" aria-hidden="true"></div>
    </div>
    <div class="pad peak-layout">
      <div class="peak-bottom">
        <div class="peak-sfx-row anim" style="--d:60ms">
          <span class="sfx-flat is-lime-sfx">KRA-KOOM!</span>
          <span class="flat-label is-yellow">07 // 你的单局最高伤害 · ${peak.day}</span>
        </div>
        <div class="peak-num-row anim-slam" style="--d:110ms">
          <strong data-count="${peak.damage}">0</strong>
          <div class="peak-meta">
            <b>${esc(peakHero.name)} · ${peak.kda.join(' / ')}</b>
            <span>占全队输出 <em>${peak.share}%</em> · 耗时 ${peak.duration}${peak.win ? ' · 直接轰穿防线取胜' : ' · 虽败但打出统治爆发'}</span>
          </div>
        </div>
        <div class="peak-loadout anim" style="--d:190ms">
          ${peakVisibleItems.map((id, idx) => { const o = lookup('item', id); return o.key ? `<span class="pk-ico" style="--i:${idx}" title="${esc(o.name)}">${artImg(o.key, o.name)}</span>` : ''; }).join('')}
          ${(peak.augments || []).filter(id => lookup('augment', id).key).slice(0, 4).map((id, idx) => { const o = lookup('augment', id); return `<span class="pk-ico is-aug" style="--i:${peakVisibleItems.length + idx}" title="${esc(o.name)}">${artImg(o.key, o.name)}</span>`; }).join('')}
        </div>
      </div>
    </div>
  </section>`;
}

// 08: LIGHTNING SPLIT — Full-Height Comic Lightning Splitting Player's Real Tryhard Hero (Crimson) vs Carried Hero (Lime)!
function s08Duel() {
  const thHero = worstTryhardHero || worstLossHero;
  const carryObj = carriedHero || aceHero;
  return `<section class="scene s-duel" data-scene="8">
    <div class="duel-left-solid" aria-hidden="true">${artImg(heroSplashKey(thHero, 'cat', 'night'), thHero.name)}</div>
    <div class="duel-right-solid" aria-hidden="true">${artImg(heroSplashKey(carryObj, 'cat', 'star'), carryObj.name)}</div>
    <svg class="duel-bolt-svg" viewBox="0 0 140 900" preserveAspectRatio="none" aria-hidden="true">
      <polygon points="96,0 14,420 66,420 20,900 126,360 72,360" fill="#08080b"/>
      <polygon points="92,0 24,412 72,412 28,900 116,368 68,368" fill="#ffe135"/>
    </svg>
    <svg class="mob-only mob-duel-bolt" viewBox="0 0 400 44" preserveAspectRatio="none" aria-hidden="true">
      <polygon points="0,24 148,4 138,22 258,2 246,24 400,14 400,30 232,40 242,20 124,42 134,22 0,34" fill="#08080b"/>
      <polygon points="0,26 144,9 135,24 254,7 243,25 400,18 400,26 236,35 245,19 128,36 137,21 0,31" fill="#ffe135"/>
    </svg>
    <div class="pad duel-grid">
      <div class="duel-col is-left anim-slam" style="--d:60ms">
        <span class="flat-label is-dark">08 // 输出第 1 仍输</span>
        <div class="duel-huge is-white" data-count="${tryhardRows.length}">0</div>
        <div class="duel-tag is-white">尽力局</div>
        <p class="duel-copy is-white">${worstTryhard ? `最冤一局：${dateCN(worstTryhard.at)} <b>${esc(thHero.name)}</b> 打了 <b>${num(worstTryhard.damage)}</b> 伤害（${worstTryhard.k}/${worstTryhard.d}/${worstTryhard.a}），还是没守住。` : '今年顺风局居多，没怎么白打工。'}</p>
      </div>
      <div class="duel-col is-right anim-slam" style="--d:150ms">
        <span class="flat-label is-dark">输出垫底照赢</span>
        <div class="duel-huge is-ink" data-count="${carriedRows.length}">0</div>
        <div class="duel-tag is-ink">躺赢局</div>
        <p class="duel-copy is-ink">${carriedRows.length >= 10 ? '兄弟们太能 C，把你稳稳抬进了胜利界面。' : '躺赢局不多，大多胜场都靠自己实打实拼出来。'}</p>
      </div>
    </div>
  </section>`;
}

// 09: THREE EXTREME MONOLITHS — Symmetric 3-Column Triptych with Unobstructed Top Hero Splashes (Paper / Lime / Black)
function s09Extremes() {
  return `<section class="scene s-tri" data-scene="9">
    <div class="tri-col is-paper anim-slam" style="--d:50ms">
      <div class="tri-art">${artImg(heroSplashKey(peakTaken.heroObj), peakTaken.heroObj.name)}</div>
      <div class="tri-body">
        <span class="flat-label is-dark">09 // 单局最能扛</span>
        <div class="tri-num">${num(peakTaken.taken)}</div>
        <div class="tri-hero">${artImg(peakTaken.heroObj.key, peakTaken.heroObj.name)}<b>${esc(peakTaken.heroObj.name)}</b></div>
        <p>单局硬吃最高伤害，前排站得像座山。</p>
      </div>
    </div>
    <div class="tri-col is-lime anim-slam" style="--d:130ms">
      <div class="tri-art">${artImg(heroSplashKey(peakHeal.heroObj), peakHeal.heroObj.name)}</div>
      <div class="tri-body">
        <span class="flat-label is-dark">单局最能奶 · 再生父母</span>
        <div class="tri-num">+${num(peakHeal.heal)}</div>
        <div class="tri-hero">${artImg(peakHeal.heroObj.key, peakHeal.heroObj.name)}<b>${esc(peakHeal.heroObj.name)}</b></div>
        <p>${totalAllySupport >= 10000 ? `全年为队友奶盾 <b>${num(Math.round(totalAllySupport / 10000))} 万</b>（总治疗 ${num(Math.round(totalHeal / 10000))} 万），全队再生父母。` : `全年累计回血 <b>${num(Math.round(totalHeal / 10000))} 万</b>，打完还满血。`}</p>
      </div>
    </div>
    <div class="tri-col is-black anim-slam" style="--d:210ms">
      <div class="tri-art">${artImg(heroSplashKey(peakCC.heroObj), peakCC.heroObj.name)}</div>
      <div class="tri-body">
        <span class="flat-label is-red">全年总控制</span>
        <div class="tri-num is-lime-txt">${num(totalCC)}<small>秒</small></div>
        <div class="tri-hero">${artImg(peakCC.heroObj.key, peakCC.heroObj.name)}<b>${esc(peakCC.heroObj.name)}</b></div>
        <p>单局最高控住对面 <b>${peakCC.cc} 秒</b>，想走根本走不掉。</p>
      </div>
    </div>
  </section>`;
}

// 10: COMBAT LEDGER — Total K/D/A Monoliths + 3 Symmetric Hero-Splash Record Cards (Max Kills / Max Assists / 0-Death Wins!)
function s10CombatLedger() {
  return `<section class="scene s-ledger" data-scene="10">
    <div class="pad ledger-layout">
      <div class="ledger-head anim" style="--d:40ms">
        <span class="flat-label is-lime">10 // 2026 全年战损账本</span>
        <span class="ledger-sub">全年累计击杀、阵亡、助攻与大乱斗极限战绩</span>
      </div>
      <div class="ledger-kda-grid">
        <div class="lk-slab is-lime" style="--i:0">
          <span>TOTAL KILLS · 全年总击杀</span>
          <strong data-count="${totalKills}">0</strong>
        </div>
        <div class="lk-slab is-red" style="--i:1">
          <span>TOTAL DEATHS · 全年阵亡</span>
          <strong data-count="${totalDeaths}">0</strong>
        </div>
        <div class="lk-slab is-paper" style="--i:2">
          <span>TOTAL ASSISTS · 全年总助攻</span>
          <strong data-count="${totalAssists}">0</strong>
        </div>
      </div>
      <div class="ledger-records">
        <div class="lr-card" style="--i:0">
          <div class="lr-art">${artImg(heroSplashKey(peakKills.heroObj), peakKills.heroObj.name)}</div>
          <div class="lr-body">
            <span class="flat-label is-yellow">单局杀疯纪录</span>
            <div class="lr-big"><strong>${peakKills.k}</strong><small>杀</small></div>
            <div class="lr-meta"><b>${esc(peakKills.heroObj.name)}</b><span>${peakKills.day} · ${peakKills.k}/${peakKills.d}/${peakKills.a}</span></div>
          </div>
        </div>
        <div class="lr-card" style="--i:1">
          <div class="lr-art">${artImg(heroSplashKey(peakAssists.heroObj), peakAssists.heroObj.name)}</div>
          <div class="lr-body">
            <span class="flat-label is-lime">单局助攻王</span>
            <div class="lr-big"><strong>${peakAssists.a}</strong><small>助攻</small></div>
            <div class="lr-meta"><b>${esc(peakAssists.heroObj.name)}</b><span>${peakAssists.day} · ${peakAssists.k}/${peakAssists.d}/${peakAssists.a}</span></div>
          </div>
        </div>
        <div class="lr-card is-accent" style="--i:2">
          <div class="lr-art">${artImg(heroSplashKey(zeroDeathHero), zeroDeathHero.name)}</div>
          <div class="lr-body">
            <span class="flat-label is-red">${zeroDeathWins > 0 ? '0 死不死战神局' : '最低阵亡胜局'}</span>
            <div class="lr-big"><strong>${zeroDeathWins > 0 ? zeroDeathWins : minWinDeaths}</strong><small>${zeroDeathWins > 0 ? '场' : '死'}</small></div>
            <p class="lr-note">${zeroDeathWins > 0 ? `整把一次没死还赢了 <b>${zeroDeathWins} 次</b>（代表：${esc(zeroDeathHero.name)}）` : '主打一个敢打敢拼，从不苟在塔后混战绩。'}</p>
          </div>
        </div>
      </div>
    </div>
  </section>`;
}

// 11: BLITZ VS MARATHON — Shortest Real Stomp Win vs Longest Epic Marathon Game!
function s11TempoSplit() {
  const blitzArt = heroSplashKey(tempoBlitz.heroObj);
  const maraArt = heroSplashKey(tempoMarathon.heroObj);
  return `<section class="scene s-tempo" data-scene="11">
    <div class="tempo-half is-blitz">
      <div class="tempo-art">${artImg(blitzArt, tempoBlitz.heroObj.name)}</div>
      <div class="tempo-body">
        <span class="flat-label is-dark">11 // ${tempoBlitz.win ? '最快平推胜局' : '最快结束一局'}</span>
        <span class="sfx-flat is-red is-sm">BLITZ!</span>
        <div class="tempo-clock is-ink">${tempoBlitz.duration}</div>
        <p class="tempo-desc is-ink">${tempoBlitz.day} · <b>${esc(tempoBlitz.heroObj.name)}</b>（${tempoBlitz.k}/${tempoBlitz.d}/${tempoBlitz.a}）<br>对面还没热身，水晶已经没了。</p>
      </div>
    </div>
    <div class="tempo-half is-marathon">
      <div class="tempo-art">${artImg(maraArt, tempoMarathon.heroObj.name)}</div>
      <div class="tempo-body">
        <span class="flat-label is-lime">最长史诗膀胱局</span>
        <span class="sfx-flat is-lime-sfx is-sm">OVERTIME!</span>
        <div class="tempo-clock is-white">${tempoMarathon.duration}</div>
        <p class="tempo-desc is-white">${tempoMarathon.day} · <b>${esc(tempoMarathon.heroObj.name)}</b>（${tempoMarathon.k}/${tempoMarathon.d}/${tempoMarathon.a}）${tempoMarathon.win ? '· 熬到最后拿下了！' : '· 鏖战到底虽败犹荣。'}</p>
        <div class="story-cue">下一幕 · 揭晓全年最头疼的对手 ↓</div>
      </div>
    </div>
  </section>`;
}

// 12: ARCH-NEMESIS — Guided Wanted-Poster Suspense -> Crisp B&W Villain Left + Solid Black Right
function s12Villain() {
  const lead = topNemesis[0];
  if (!lead) {
    return `<section class="scene s-villain" data-scene="12">
      <div class="pad" style="justify-content:center">
        <span class="flat-label is-yellow">12 // 全年最头疼的对手</span>
        <h2 class="protag-name">暂无头号克星</h2>
        <p class="mega-copy">已同步的对局样本还不多，多打几局就能揪出专克你的英雄。</p>
      </div>
    </section>`;
  }
  const leadArt = heroSplashKey(lead, 'battle');
  const unlocked = state.revealed.has('nemesis');
  return `<section class="scene s-villain ${unlocked ? 'is-unveiled' : ''}" data-scene="12">
    <div class="suspense-veil is-red-veil ${unlocked ? 'done' : ''}" id="nemesis-veil">
      <span class="flat-label is-yellow">12 // 悬念揭晓 · 全年最头疼的对手</span>
      <h3 class="sv-title">今年对面出现 TA <b>${lead.games} 次</b></h3>
      <p class="sv-clue">你只赢下 <b>${lead.wins} 局</b>，对阵胜率跌到 <b>${lead.rate}</b>——谁专克你？</p>
      <button type="button" class="flat-btn is-red-cta sv-btn" data-reveal="nemesis">掀开宿敌通缉令 →</button>
    </div>
    <div class="vil-left-art">
      ${artImg(leadArt, lead.name)}
      <div class="vil-lock-flash" aria-hidden="true"></div>
      <svg class="vil-marks" viewBox="0 0 400 400" preserveAspectRatio="none" aria-hidden="true">
        <path d="M24 62V24h38M338 24h38v38M376 338v38h-38M62 376H24v-38" fill="none" stroke="#ff2a5f" stroke-width="6"/>
      </svg>
    </div>
    <div class="pad vil-layout">
      <div class="vil-right">
        <div class="vil-head-row anim" style="--d:50ms">
          <span class="flat-label is-yellow">12 // 全年最头疼的对手</span>
          <span class="sfx-flat is-red is-sm">NEMESIS!</span>
        </div>
        <h2 class="vil-name anim-slam" style="--d:100ms">${esc(lead.name)}</h2>
        <div class="vil-blocks anim" style="--d:160ms">
          <div class="vb is-red" style="--i:0"><strong>${lead.rate}</strong><span>对阵胜率</span></div>
          <div class="vb is-ink" style="--i:1"><strong>${lead.games}</strong><span>遭遇局数</span></div>
          <div class="vb is-ink" style="--i:2"><strong>${lead.wins}</strong><span>你赢了</span></div>
        </div>
        <p class="vil-desc anim" style="--d:210ms">今年对面只要选出 <b>${esc(lead.name)}</b>，你打得最吃力——遭遇 ${lead.games} 局只赢了 ${lead.wins} 局。</p>
        ${topNemesis.length > 1 ? `<div class="vil-others anim" style="--d:260ms">
          ${topNemesis.slice(1).map((e, i) => `<div><i>#${i + 2}</i>${artImg(e.key, e.name)}<b>${esc(e.name)}</b><span>${e.games} 局</span><strong>${e.rate}</strong></div>`).join('')}
        </div>` : ''}
        <div class="story-cue anim" style="--d:310ms">下一幕 · 揭幕你的全年海克斯强化档案 ↓</div>
      </div>
    </div>
  </section>`;
}

// 11: FULL HEXTECH AUGMENT ARCHIVE — Spotlight + Filterable Complete Augment Data Wall (No guessing!)
function augTierClass(tier) {
  if (tier === '棱彩') return 'is-prism';
  if (tier === '黄金') return 'is-gold';
  return 'is-silver';
}

function renderAugmentArchive() {
  const tierCounts = { all: cards.length, '棱彩': 0, '黄金': 0, '白银': 0 };
  for (const c of cards) {
    if (c.tier && c.tier in tierCounts) tierCounts[c.tier]++;
  }
  let filtered = state.augTier === 'all' ? cards.slice() : cards.filter(c => c.tier === state.augTier);
  if (state.augSort === 'rate') {
    filtered.sort((a, b) => b.rateNum - a.rateNum || b.games - a.games || a.id - b.id);
  } else {
    filtered.sort((a, b) => b.games - a.games || b.wins - a.wins || a.id - b.id);
  }
  const pageSize = 7;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const curPage = Math.max(0, Math.min(totalPages - 1, state.augPage || 0));
  const pageItems = filtered.slice(curPage * pageSize, (curPage + 1) * pageSize);
  const active = filtered.find(c => c.id === state.augId) || pageItems[0] || favoriteAug;
  const maxGames = Math.max(1, ...filtered.map(c => c.games));
  const tierTabs = [
    ['all', `全部 ${tierCounts.all}`],
    ['棱彩', `棱彩 ${tierCounts['棱彩']}`],
    ['黄金', `黄金 ${tierCounts['黄金']}`],
    ['白银', `白银 ${tierCounts['白银']}`],
  ].filter(([k]) => k === 'all' || tierCounts[k] > 0);

  return `
    <div class="aug-left">
      <span class="flat-label is-yellow">13 // 2026 海克斯强化档案</span>
      ${active && active.games > 0 ? `
        <div class="aug-hero-head">
          <div class="aug-hero-pic ${augTierClass(active.tier)}">${artImg(active.key, active.name)}</div>
          <div class="aug-hero-meta">
            <span class="aug-tier-tag ${augTierClass(active.tier)}">${esc(active.tier || '海克斯')}</span>
            <h2 class="aug-hero-name">${esc(active.name)}</h2>
          </div>
        </div>
        <div class="aug-hero-nums"><strong>${active.games} 局</strong><span>${active.wins} 胜 · 胜率 <b>${active.rate}</b></span></div>
      ` : '<h2 class="aug-hero-name">暂无强化记录</h2>'}
      <div class="aug-summary-strip">
        <div><strong>${cards.length}</strong><span>全年选过海克斯种数</span></div>
        <div><strong>${aceAug.games ? aceAug.rate : '—'}</strong><span>胜率王牌 · ${esc(aceAug.name)}</span></div>
      </div>
      <p class="aug-tip">支持按品质与胜率翻阅你今年选过的全部 ${cards.length} 种海克斯，点任意一条查看详情。</p>
    </div>
    <div class="aug-right">
      <div class="aug-toolbar">
        <div class="aug-tabs">
          ${tierTabs.map(([k, label]) => `<button type="button" class="aug-tab ${state.augTier === k ? 'active' : ''}" data-aug-tier="${k}">${label}</button>`).join('')}
        </div>
        <div class="aug-sorts">
          <button type="button" class="aug-sort-btn ${state.augSort === 'games' ? 'active' : ''}" data-aug-sort="games">按次数</button>
          <button type="button" class="aug-sort-btn ${state.augSort === 'rate' ? 'active' : ''}" data-aug-sort="rate">按胜率</button>
        </div>
      </div>
      <div class="aug-list">
        ${pageItems.length ? pageItems.map((c, idx) => {
          const rank = curPage * pageSize + idx + 1;
          const wPct = Math.max(6, Math.round(100 * c.games / maxGames));
          return `<button type="button" class="aug-row ${active && c.id === active.id ? 'active' : ''}" data-aug-item="${c.id}" style="--i:${idx}">
            <span class="aug-bar-bg" style="width:${wPct}%" aria-hidden="true"></span>
            <i>${pad(rank)}</i>
            ${artImg(c.key, c.name)}
            <b>${esc(c.name)}</b>
            <em class="aug-tier-mini ${augTierClass(c.tier)}">${esc(c.tier || '强化')}</em>
            <span class="aug-wr">${c.rate}</span>
            <strong>${c.games} 局</strong>
          </button>`;
        }).join('') : '<div class="aug-empty">该品质暂无选择记录</div>'}
      </div>
      ${totalPages > 1 ? `<div class="aug-pager">
        <button type="button" class="aug-page-btn" data-aug-page="${curPage - 1}" ${curPage <= 0 ? 'disabled' : ''}>← 上一页</button>
        <span>第 <b>${curPage + 1}</b> / ${totalPages} 页 · 共 ${filtered.length} 种</span>
        <button type="button" class="aug-page-btn" data-aug-page="${curPage + 1}" ${curPage >= totalPages - 1 ? 'disabled' : ''}>下一页 →</button>
      </div>` : ''}
    </div>`;
}

function renderAugVeilOrbit() {
  const pool = cards.filter(c => c.key && art[c.key]);
  if (!pool.length) return '';
  // 3 concentric Pop-Comic rings (10 + 16 + 22 = 48 augments filling the entire 16:9 comic poster!)
  const makeRing = (count, offset, cls) => {
    const nodes = [];
    for (let i = 0; i < count; i++) {
      const c = pool[(offset + i) % pool.length];
      const deg = (360 / count) * i;
      nodes.push(`<div class="ao-spoke" style="--deg:${deg}deg"><span class="ao-tile ${augTierClass(c.tier)}">${artImg(c.key, '')}</span></div>`);
    }
    return `<div class="ao-ring ${cls}">${nodes.join('')}</div>`;
  };
  // Comic action burst rays (16 crisp radial speed lines)
  const rays = Array.from({length: 16}, (_, i) => {
    const a = (i * 22.5) * Math.PI / 180;
    const x1 = 500 + Math.cos(a) * 190, y1 = 500 + Math.sin(a) * 190;
    const x2 = 500 + Math.cos(a) * 500, y2 = 500 + Math.sin(a) * 500;
    return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${i % 2 === 0 ? 'rgba(204,255,0,0.16)' : 'rgba(255,42,95,0.14)'}" stroke-width="${i % 2 === 0 ? 2 : 1.2}"/>`;
  }).join('');
  return `<div class="aug-astrolabe" aria-hidden="true">
    <svg class="ao-reticle" viewBox="0 0 1000 1000" fill="none">
      ${rays}
      <circle cx="500" cy="500" r="245" stroke="rgba(204,255,0,0.34)" stroke-width="2" stroke-dasharray="10 10"/>
      <circle cx="500" cy="500" r="350" stroke="rgba(255,225,53,0.28)" stroke-width="1.6"/>
      <circle cx="500" cy="500" r="460" stroke="rgba(255,42,95,0.30)" stroke-width="2" stroke-dasharray="16 10"/>
    </svg>
    ${makeRing(10, 0, 'is-inner')}
    ${makeRing(16, 10, 'is-mid')}
    ${makeRing(22, 26, 'is-outer')}
  </div>`;
}

function s13Augments() {
  const unlocked = state.revealed.has('aug') || cards.length === 0;
  return `<section class="scene s-blueprint ${unlocked ? 'is-unveiled' : ''}" data-scene="13">
    ${cards.length > 0 ? `<div class="suspense-veil is-bp-veil ${unlocked ? 'done' : ''}" id="aug-veil">
      ${renderAugVeilOrbit()}
      <div class="sv-core">
        <div class="sv-badges"><span class="sfx-flat is-red is-sm">HEXTECH!</span><span class="flat-label is-yellow">13 // 悬念揭晓 · 海克斯强化档案</span></div>
        <h3 class="sv-title">今年一共挑过 <b>${cards.length}</b> 种海克斯</h3>
        <p class="sv-clue">有一张你见一次拿一次，整整拿了 <b>${favoriteAug.games} 局</b>（胜率 <b>${favoriteAug.rate}</b>）——</p>
        <button type="button" class="flat-btn is-lime sv-btn" data-reveal="aug">揭幕全部海克斯数据 →</button>
      </div>
    </div>` : ''}
    <div class="pad aug-layout" id="aug-body">${renderAugmentArchive()}</div>
  </section>`;
}

// 12: CORE ARSENAL & GOLD — Left Solid Volt Lime Slab (Hero Item + Gold) + Right Pure Black List (ZERO boots/Poro!)
function renderArsenalList() {
  const focusHero = state.gearHero ? heroById(state.gearHero) : null;
  const list = focusHero ? itemRanks(focusHero.rows) : equipment;
  const topList = list.slice(0, 5);
  const active = list.find(x => x.id === state.gearId) || topList[0];
  const heroTabs = [{id: 0, name: '全部'}, ...heroes.slice(0, 4)];
  const activeBuyCount = active ? itemBuyCount(active) : Math.max(1, Math.floor(totalGold / 3500));
  const activeUnit = active ? itemMeasureWord(active.name) : '把';
  const activeItemName = active ? active.name : '无尽之刃';
  const activeWallTiles = active && active.key && art[active.key]
    ? Array.from({length: 24}, () => `<img src="${art[active.key]}" alt="" decoding="async" draggable="false">`).join('')
    : '';
  return `
    <div class="arm-left">
      ${activeWallTiles ? `<div class="mob-only mob-item-wall" aria-hidden="true">${activeWallTiles}</div>` : ''}
      <span class="flat-label is-dark">14 // 招牌成装武器架</span>
      ${active ? `
        <div class="arm-hero-row">
          <div class="arm-hero-pic">${artImg(active.key, active.name)}</div>
          <div class="arm-hero-txt">
            <h2 class="arm-hero-name">${esc(active.name)}</h2>
            <div class="arm-hero-nums"><strong>${active.games} 局</strong><span>${active.wins} 胜 · 胜率 ${active.rate}</span></div>
          </div>
        </div>
      ` : '<h2 class="arm-hero-name">暂无记录</h2>'}
      <div class="arm-gold-line" id="arm-gold-line">全年打钱 <b>${num(Math.round(totalGold / 10000))} 万</b> · ≈ 可买 <b>${num(activeBuyCount)}</b> ${activeUnit}<b>${esc(activeItemName)}</b></div>
    </div>
    <div class="arm-right">
      <div class="arm-tabs">
        ${heroTabs.map(h => `<button class="arm-tab ${state.gearHero === h.id ? 'active' : ''}" data-gear-hero="${h.id}">${esc(h.name)}</button>`).join('')}
      </div>
      <div class="arm-rows">
        ${topList.map((it, i) => `<button class="arm-row ${active && it.id === active.id ? 'active' : ''}" data-gear-item="${it.id}" style="--i:${i}">
          <i>0${i + 1}</i>
          ${artImg(it.key, it.name)}
          <b>${esc(it.name)}</b>
          <span>${it.rate}</span>
          <strong>${it.games} 局</strong>
        </button>`).join('')}
      </div>
      <div class="story-cue">下一幕 · 撕开封条，看看凌晨谁一直陪着你 ↓</div>
    </div>`;
}

function s14Arsenal() {
  return `<section class="scene s-arsenal" data-scene="14">
    <div class="arm-split" id="armory-body">${renderArsenalList()}</div>
  </section>`;
}

// 15: PARTNERS — Dedicated FULL-SCREEN Jinx × Vi Hard Split + Tear-Off Hazard Tape!
function s15Partner() {
  const hasSquad = partners.length > 0;
  const heroNote = hasSquad
    ? (partner.heroName ? `那局你选了 ${esc(partner.myHero.name)}，TA 选了 ${esc(partner.heroName)}，打完已是${partner.endTod} ${partner.end}。` : `${partner.day}${partner.endTod} ${partner.end}，你们又一起打完了一局。`)
    : '已同步的对局里暂无高频同队记录，下次拉上熟人开黑这里就会记住你们的默契。';
  return `<section class="scene s-partner" data-scene="15">
    <div class="pt-art-row">
      <div class="pt-jinx">${artImg('arcane', '金克丝')}<span class="flat-bubble b-l">最后一把？</span></div>
      <div class="pt-vi">${artImg('duo', '蔚')}<span class="flat-bubble b-r">行，再来一把！</span></div>
    </div>
    <div class="pt-bar">
      <div class="pt-bar-inner anim-slam" style="--d:90ms">
        <span class="flat-label is-lime">15 // 年度同队头号拍档</span>
        ${hasSquad ? `
          <div class="pt-seal-box">
            <div class="pt-name">「${esc(partner.name)}」</div>
            <button class="hazard-tape-btn ${state.partnerRevealed ? 'torn' : ''}" id="partner-seal" data-unseal>
              <span>撕开封条 · 揭晓是谁 →</span>
            </button>
          </div>
          <div class="pt-meta">
            <span><b>${partner.games}</b> 局同队</span>
            <span><b>${partner.wins}</b> 局共胜</span>
            <span>胜率 <b>${partner.rate}</b></span>
          </div>
          <p class="pt-note">${heroNote}</p>
          ${partners.length > 1 ? `<div class="pt-others">${partners.slice(1, 4).map((p, i) => `<span>0${i + 2} ${esc(p.name)} <b>${p.games}局</b></span>`).join('')}</div>` : ''}
        ` : `<div class="pt-name">独行峡谷狠人</div><p class="pt-note">${heroNote}</p>`}
      </div>
    </div>
  </section>`;
}

// 16: CARRY VS TILT — Dedicated Full-Screen Hard Split (Lime Carry Left vs Crimson B&W Tilt Right)
function s16Mates() {
  return `<section class="scene s-mates" data-scene="16">
    <div class="mate-half is-carry anim-slam" style="--d:60ms">
      ${carryMate ? `
        <div class="mh-art">${artImg(heroSplashKey(carryMate.heroObj, 'fist'), carryMate.heroObj.name)}<span class="flat-bubble b-carry">躺好，这把看我 C！</span></div>
        <div class="mh-slab is-lime">
          <span class="flat-label is-dark">16 // 最强大腿队友 · ${esc(carryMate.name)}</span>
          <div class="mh-big">${num(carryMate.damage)}<span>队友伤害 · 占队 ${carryMate.share}%</span></div>
          <p>${carryMate.day} 队友用 <b>${esc(carryMate.heroObj.name)}</b>（${carryMate.k}/${carryMate.d}/${carryMate.a}）轰穿全场，你玩 ${esc(carryMate.myHeroObj.name)}${carryMate.win === false ? ' 差一步翻盘' : ' 躺得明明白白'}。</p>
        </div>
      ` : `<div class="mh-slab is-lime" style="flex:1;justify-content:center"><span class="flat-label is-dark">16 // CARRY MODE</span><div class="mh-big">${num(avgDamage)}<span>场均伤害</span></div><p>大多数局都靠自己硬扛。</p></div>`}
    </div>

    <div class="mate-half is-oops anim-slam" style="--d:150ms">
      ${intMate ? `
        <div class="mh-art is-mono">${artImg(heroSplashKey(intMate.heroObj, 'night'), intMate.heroObj.name)}<span class="flat-bubble b-oops">这波我的，下把一定…</span></div>
        <div class="mh-slab is-red">
          <span class="flat-label is-dark">头号战犯队友 · ${esc(intMate.name)}</span>
          <div class="mh-big is-white">${intMate.k} / ${intMate.d} / ${intMate.a}</div>
          <p>${intMate.day} 队友用 <b>${esc(intMate.heroObj.name)}</b> 贡献名场面。别笑，你自己最多的一把也死了 <b>${maxSelfDeaths} 次</b>。</p>
        </div>
      ` : `<div class="mh-slab is-red" style="flex:1;justify-content:center"><span class="flat-label is-dark">NO EXCUSES</span><div class="mh-big is-white">最多 ${maxSelfDeaths} 死</div><p>整体算稳健老哥。</p></div>`}
    </div>
  </section>`;
}

// 17: LUCKY CHARM VS CURSED DUO — Highest-Winrate Friend vs Lowest-Winrate Friend (1-Tap Group-Chat Reveal!)
function s17LuckyCursed() {
  const hasPair = Boolean(luckyPartner && cursedPartner);
  const unlocked = state.revealed.has('luck') || !hasPair;
  return `<section class="scene s-luck ${unlocked ? 'is-unveiled' : ''}" data-scene="17">
    ${hasPair ? `<div class="suspense-veil ${unlocked ? 'done' : ''}" id="luck-veil">
      <span class="flat-label is-lime">17 // 悬念揭晓 · 开黑福星 VS 快乐内鬼</span>
      <h3 class="sv-title">同队 ≥ ${luckMinGames} 局的熟人里</h3>
      <p class="sv-clue">有人带你胜率飙到 <b>${luckyPartner.rate}</b>，有人陪你跌到 <b>${cursedPartner.rate}</b>——发群里之前先看看是谁？</p>
      <button type="button" class="flat-btn is-lime sv-btn" data-reveal="luck">揭晓开黑福星与快乐内鬼 →</button>
    </div>` : ''}
    ${hasPair ? `
      <div class="luck-half is-lucky">
        <div class="luck-art">${artImg(heroSplashKey(luckyPartnerHero), luckyPartnerHero.name)}<span class="flat-bubble b-carry">抱紧这根锦鲤，稳赢！</span></div>
        <div class="luck-body">
          <div class="luck-head-row"><span class="flat-label is-dark">17 // 年度上分福星</span><span class="sfx-flat is-red is-sm">LUCKY STAR!</span></div>
          <div class="luck-rate is-ink">${luckyPartner.rate}</div>
          <h2 class="luck-name is-ink">「${esc(luckyPartner.name)}」</h2>
          <div class="luck-stat is-ink">同队 <b>${luckyPartner.games} 局</b> · 共赢 <b>${luckyPartner.wins} 局</b></div>
          <p class="luck-quote is-ink">和 TA 排一起胜率稳得一批，开黑头号大腿锦鲤！</p>
        </div>
      </div>
      <div class="luck-half is-cursed">
        <div class="luck-art is-mono">${artImg(heroSplashKey(cursedPartnerHero), cursedPartnerHero.name)}<span class="flat-bubble b-oops">菜归菜，下把还叫我！</span></div>
        <div class="luck-body">
          <div class="luck-head-row"><span class="flat-label is-yellow">年度快乐内鬼</span><span class="sfx-flat is-ink-sfx is-sm">WHOOPS!</span></div>
          <div class="luck-rate is-white">${cursedPartner.rate}</div>
          <h2 class="luck-name is-white">「${esc(cursedPartner.name)}」</h2>
          <div class="luck-stat is-white">同队 <b>${cursedPartner.games} 局</b> · 只赢 <b>${cursedPartner.wins} 局</b></div>
          <p class="luck-quote is-white">嘴上嫌弃战绩，但下把开黑还是第一时间拉 TA！</p>
        </div>
      </div>
    ` : `<div class="pad" style="justify-content:center;align-items:center;text-align:center;gap:14px">
      <span class="flat-label is-lime">17 // 独行乱斗狠人</span>
      <h2 class="protag-name">单排靠自己</h2>
      <p class="mega-copy">今年高频同队熟人不多，没有固定福星也没有内鬼，全凭自己硬 C。</p>
    </div>`}
  </section>`;
}

// 18: POWER GRID & FINALE — Left Solid Black Marvel Power Grid + Right Solid Paper Back Cover
function s18Finale() {
  const mainHero = heroes[0];
  return `<section class="scene s-finale" data-scene="18">
    <div class="fin-left anim-slam" style="--d:60ms">
      <div class="fin-grade-row">
        <span class="sfx-flat is-red">${comicGrade}</span>
        <span class="fin-code">${heroArchetype.codename}</span>
      </div>
      <h2 class="fin-arch">${heroArchetype.title}</h2>
      <p class="fin-quote">「${heroArchetype.quote}」</p>
      <div class="power-open-grid">
        ${powerGrid.map(p => {
          const segs = Math.max(1, Math.min(7, Math.round(p.score / 14.2)));
          return `<div class="pg-row">
            <span class="pg-code">${p.code}</span>
            <span class="pg-label">${p.label}</span>
            <div class="pg-blocks">${Array.from({length: 7}, (_, idx) => `<i class="${idx < segs ? 'on' : ''}" style="--i:${idx}"></i>`).join('')}</div>
            <strong class="pg-val">${p.score}</strong>
          </div>`;
        }).join('')}
      </div>
      <div class="fin-tags">${heroStamps.slice(0, 3).map(s => `<i>${esc(s)}</i>`).join('')}</div>
    </div>

    <div class="fin-right anim" style="--d:160ms">
      <span class="flat-label is-dark">18 // 2026 年度终章 · 明年继续</span>
      <h2 class="fin-title">明年，<br><mark>再来一局？</mark></h2>
      <div class="fin-kpis">
        <div style="--i:0"><strong>${all.games}</strong><span>总局数</span></div>
        <div style="--i:1"><strong>${totalHours}h</strong><span>总时长</span></div>
        <div style="--i:2"><strong>${all.rate}</strong><span>总胜率</span></div>
        <div style="--i:3"><strong>${esc(mainHero.name)}</strong><span>年度本命</span></div>
      </div>
      <div class="fin-actions">
        <button class="flat-btn is-lime" data-open-poster>生成 1080×1920 无框纪念海报 →</button>
        <div class="fin-sub-btns">
          <button class="flat-btn is-paper-alt" data-replay>从封面再翻一遍</button>
          <a class="flat-btn is-paper-alt" href="/">返回海斗数据</a>
        </div>
      </div>
      <div class="fin-foot"><span>@${esc(report.player)} · ${esc(report.region)}</span>${barcodeSvg()}</div>
    </div>
  </section>`;
}

// [title, subtitle, chromeTone ('dark' = light text on dark top | 'light' = dark text on paper/lime top), renderFn]
const sceneDefs = [
  ['特刊封面', 'ISSUE #26 · 再来一局！', 'dark', s00Cover],
  ['全年局数', '海斗全年出勤记录', 'light', s01Games],
  ['乱斗耗时', '12 个月开黑走势', 'dark', s02Hours],
  ['全年胜负', '连胜巅峰与连跪头铁夜', 'light', s03WinLoss],
  ['最晚一局', '午夜开黑与下线习惯', 'dark', s04Midnight],
  ['年度本命', '破幅主角与 Top 5', 'dark', s05Protagonist],
  ['英雄图鉴', '解锁进度与胜率王牌', 'light', s06Pool],
  ['最高伤害', 'KRA-KOOM! 个人最高输出', 'dark', s07PeakDamage],
  ['闪电对劈', '尽力局 VS 躺赢局', 'dark', s08Duel],
  ['三大极限', '最能扛 · 奶盾再生父母 · 控制', 'light', s09Extremes],
  ['战损账本', '总 KDA · 最高杀/助攻 · 0 死局', 'dark', s10CombatLedger],
  ['极速与鏖战', '最快平推 VS 史诗膀胱局', 'light', s11TempoSplit],
  ['最头疼对手', '对阵最吃力的头号宿敌', 'dark', s12Villain],
  ['海克斯档案', '星环仪揭幕与全量强化库', 'dark', s13Augments],
  ['招牌成装', '核心武器架与动态金币换算', 'light', s14Arsenal],
  ['双城拍档', '金克丝×蔚与撕封条揭晓', 'dark', s15Partner],
  ['大腿与战犯', '最强大腿队友 VS 头号战犯', 'dark', s16Mates],
  ['福星与内鬼', '上分锦鲤 VS 快乐内鬼', 'light', s17LuckyCursed],
  ['能力封底', '五维能力格与高清海报', 'dark', s18Finale],
];
