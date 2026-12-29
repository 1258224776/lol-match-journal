// 16-Screen Flat Borderless Pop-Comic Pure-Scroll Controller with Explicit Data Consent Gate (v5.1)
const deck = document.querySelector('#deck');
const folioEl = document.querySelector('#page-folio');
const progressFill = document.querySelector('#edge-progress-fill');
const soundBtn = document.querySelector('#sound-btn');
const tocSheet = document.querySelector('#toc-sheet');
const posterSheet = document.querySelector('#poster-sheet');
const consentSheet = document.querySelector('#consent-sheet');
const pageWipe = document.querySelector('#page-wipe');
const launchBurst = document.querySelector('#launch-burst');
const mobTicker = document.querySelector('#mob-ticker');
const mobTickerTrack = document.querySelector('#mob-ticker-track');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const CONSENT_STORAGE_KEY = 'haidou_annual_2026_consent_v1:' + String(liveMeta?.account_id || 'demo');

deck.innerHTML = sceneDefs.map(d => d[3]()).join('');
const scenes = Array.from(deck.querySelectorAll('.scene'));
const consentCheck = document.querySelector('#consent-check');
const consentBox = document.querySelector('#consent-box');
const consentWarn = document.querySelector('#consent-warn');

let heroRoulettePlayed = false;
let consented = false;
let pendingAction = null;

function readSavedConsent() {
  try { return localStorage.getItem(CONSENT_STORAGE_KEY) === '1'; } catch { return false; }
}
function saveConsent() {
  try { localStorage.setItem(CONSENT_STORAGE_KEY, '1'); } catch {}
}

// Progressive lazy image hydration + async GPU decode pre-warming (eliminates scroll-in decode hitch!)
function hydrateContainerImages(rootEl) {
  if (!rootEl) return;
  rootEl.querySelectorAll('img[data-src]').forEach(img => {
    const src = img.getAttribute('data-src');
    if (src) {
      img.removeAttribute('data-src');
      img.src = src;
      if (typeof img.decode === 'function') img.decode().catch(() => {});
    }
  });
}

function hydrateWindow(centerIdx) {
  const order = [centerIdx, centerIdx + 1, centerIdx + 2, centerIdx - 1];
  for (const idx of order) {
    if (idx >= 0 && idx < scenes.length) hydrateContainerImages(scenes[idx]);
  }
}

deck.addEventListener('error', e => {
  const img = e.target;
  if (!img || img.tagName !== 'IMG') return;
  const tries = Number(img.dataset.retry || 0);
  const baseSrc = img.dataset.origSrc || img.getAttribute('src') || '';
  if (!baseSrc || baseSrc.startsWith('data:') || tries >= 3) return;
  img.dataset.origSrc = baseSrc;
  img.dataset.retry = String(tries + 1);
  const sep = baseSrc.includes('?') ? '&' : '?';
  setTimeout(() => { img.src = `${baseSrc}${sep}_r=${tries + 1}`; }, 450 * (tries + 1));
}, true);

function setConsent(ok) {
  consented = Boolean(ok);
  if (consentCheck) consentCheck.checked = consented;
  deck.classList.toggle('is-locked', !consented);
  consentBox?.classList.toggle('is-agreed', consented);
  if (consented && consentWarn) consentWarn.textContent = '';
}

function promptConsent(action) {
  if (consented) return true;
  pendingAction = action || { type: 'scene', index: 1 };
  if (consentWarn) consentWarn.textContent = '';
  consentSheet.classList.add('open');
  CinemaAudio.chime('tick');
  return false;
}

consentCheck?.addEventListener('change', () => {
  if (consentCheck.checked && consentWarn) consentWarn.textContent = '';
  consentBox?.classList.toggle('is-agreed', consentCheck.checked);
});

function runCountUps(sceneEl) {
  sceneEl.querySelectorAll('[data-count]').forEach(el => {
    const target = Number(el.dataset.count || 0);
    const suffix = el.dataset.suffix || '';
    const decimals = Number(el.dataset.decimals || 0);
    if (reduceMotion) {
      el.textContent = (decimals ? target.toFixed(decimals) : Math.round(target).toLocaleString('zh-CN')) + suffix;
      return;
    }
    const start = performance.now();
    const duration = 1080;
    function frame(now) {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 4);
      const current = target * eased;
      el.textContent = (decimals ? current.toFixed(decimals) : Math.round(current).toLocaleString('zh-CN')) + suffix;
      if (t < 1) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });
}

function runHeroRoulette(force = false) {
  const veil = document.querySelector('#hero-roulette');
  const img = document.querySelector('#roulette-img');
  if (!veil || (!force && heroRoulettePlayed) || reduceMotion) {
    veil?.classList.add('done');
    return;
  }
  heroRoulettePlayed = true;
  const pool = heroes.slice(0, 6).map(h => art[h.key]).filter(Boolean);
  if (pool.length < 2) { veil.classList.add('done'); return; }
  veil.classList.remove('done');
  let step = 0;
  function nextTick() {
    img.src = pool[step % pool.length];
    CinemaAudio.chime('tick');
    step++;
    if (step < 10) setTimeout(nextTick, 55 + step * 14);
    else {
      img.src = art[heroes[0].key] || pool[0];
      CinemaAudio.chime('reveal');
      setTimeout(() => veil.classList.add('done'), 260);
    }
  }
  nextTick();
}

let wipeTimer = 0;
function triggerPageWipe(dir) {
  if (!pageWipe || reduceMotion) return;
  clearTimeout(wipeTimer);
  pageWipe.classList.remove('run-down', 'run-up');
  void pageWipe.offsetWidth;
  pageWipe.classList.add(dir >= 0 ? 'run-down' : 'run-up');
  wipeTimer = setTimeout(() => pageWipe.classList.remove('run-down', 'run-up'), 660);
}

let launchTimer = 0;
let launchTargetIdx = 1;
let launchState = 'idle'; // 'idle' | 'closing' | 'waiting' | 'opening'

function playLaunchSequence(targetIdx = 1) {
  if (!launchBurst || reduceMotion) {
    goTo(targetIdx, true, true);
    return;
  }
  clearTimeout(launchTimer);
  launchTargetIdx = targetIdx;
  launchState = 'closing';
  hydrateWindow(targetIdx);
  launchBurst.classList.remove('is-waiting', 'is-opening');
  void launchBurst.offsetWidth;
  launchBurst.classList.add('is-waiting');
  CinemaAudio.chime('flip');
  // Once closed (~560ms), snap deck cleanly behind the curtain & wait for user click to tear open!
  launchTimer = setTimeout(() => {
    if (launchState !== 'closing') return;
    launchState = 'waiting';
    programmaticLockUntil = performance.now() + 900;
    deck.scrollTo({ top: launchTargetIdx * deck.clientHeight, behavior: 'instant' });
  }, 560);
}

function finishLaunchReveal() {
  if (!launchBurst || (launchState !== 'waiting' && launchState !== 'closing')) return;
  clearTimeout(launchTimer);
  launchState = 'opening';
  programmaticLockUntil = performance.now() + 950;
  deck.scrollTo({ top: launchTargetIdx * deck.clientHeight, behavior: 'instant' });
  activateScene(launchTargetIdx, true, true);
  CinemaAudio.chime('reveal');
  launchBurst.classList.remove('is-waiting');
  launchBurst.classList.add('is-opening');
  launchTimer = setTimeout(() => {
    launchBurst.classList.remove('is-opening');
    launchState = 'idle';
  }, 880);
}

launchBurst?.addEventListener('click', () => finishLaunchReveal());

function activateScene(index, silent = false, skipWipe = false) {
  const prev = state.scene;
  const clamped = Math.max(0, Math.min(scenes.length - 1, index));
  const changed = clamped !== prev;
  state.scene = clamped;
  hydrateWindow(clamped);
  if (changed && !skipWipe) triggerPageWipe(clamped > prev ? 1 : -1);
  scenes.forEach((el, i) => {
    const active = i === clamped;
    el.classList.toggle('is-active', active);
    if (active) el.classList.add('is-seen');
    // GPU culling: hide far-away off-screen scene contents (|i - clamped| > 2) while preserving exact scroll height
    el.classList.toggle('is-far', i !== 0 && Math.abs(i - clamped) > 2);
  });
  const def = sceneDefs[clamped];
  document.body.dataset.chrome = def[2];
  if (mobTicker && mobTickerTrack) {
    mobTicker.classList.toggle('is-hidden', clamped === 0);
    if (clamped > 0) {
      const seg = `${pad(clamped + 1)} / ${pad(scenes.length)} · ${def[0]} · ${def[1]}`;
      mobTickerTrack.textContent = `${seg}   ///   ${seg}   ///   ${seg}   ///   ${seg}`;
    }
  }
  if (folioEl) folioEl.textContent = `${pad(clamped + 1)} / ${pad(scenes.length)}`;
  if (progressFill) progressFill.style.width = `${((clamped + 1) / scenes.length) * 100}%`;
  if (changed && !silent) CinemaAudio.chime(clamped === scenes.length - 1 ? 'reveal' : 'step');
  if (changed || clamped === 0) runCountUps(scenes[clamped]);
  if (location.hash !== '#' + (clamped + 1)) {
    try { history.replaceState(null, '', '#' + (clamped + 1)); } catch {}
  }
}

let programmaticLockUntil = 0;
function goTo(index, silent = false, instant = false) {
  const prev = state.scene;
  const clamped = Math.max(0, Math.min(scenes.length - 1, index));
  if (clamped > 0 && !promptConsent({ type: 'scene', index: clamped })) return;
  const multiJump = Math.abs(clamped - prev) > 1;
  programmaticLockUntil = performance.now() + ((instant || multiJump) ? 180 : 620);
  activateScene(clamped, silent, instant);
  const top = clamped * deck.clientHeight;
  deck.scrollTo({ top, behavior: (instant || multiJump || reduceMotion) ? 'instant' : 'smooth' });
}

// Immediate IntersectionObserver sync so scrolling back to Page 1 (or dragging scrollbar) NEVER lags or blanks!
if ('IntersectionObserver' in window) {
  const io = new IntersectionObserver(entries => {
    if (!consented || performance.now() < programmaticLockUntil) return;
    for (const entry of entries) {
      if (entry.isIntersecting && entry.intersectionRatio >= 0.55) {
        const idx = Number(entry.target.dataset.scene);
        if (Number.isInteger(idx) && idx !== state.scene) activateScene(idx, false, true);
      }
    }
  }, { root: deck, threshold: [0.55] });
  scenes.forEach(s => io.observe(s));
}

// Sync active screen cleanly on native touch/trackpad/scrollbar scrolling
let scrollDebounce = 0;
deck.addEventListener('scroll', () => {
  if (!consented) {
    if (deck.scrollTop > 0) deck.scrollTop = 0;
    return;
  }
  const h = deck.clientHeight || window.innerHeight || 1;
  const approx = Math.max(0, Math.min(scenes.length - 1, Math.round(deck.scrollTop / h)));
  if (progressFill) {
    const pctScroll = Math.min(100, Math.max(100 / scenes.length, ((deck.scrollTop + h) / (scenes.length * h)) * 100));
    progressFill.style.width = pctScroll.toFixed(2) + '%';
  }
  if (performance.now() < programmaticLockUntil) return;
  clearTimeout(scrollDebounce);
  scrollDebounce = setTimeout(() => {
    if (approx !== state.scene) activateScene(approx);
  }, 55);
}, { passive: true });

// Touch swipe up on locked Cover prompts consent modal immediately on mobile!
let touchStartY = 0;
deck.addEventListener('touchstart', e => {
  if (e.touches && e.touches.length) touchStartY = e.touches[0].clientY;
}, { passive: true });
deck.addEventListener('touchend', e => {
  if (consented) return;
  if (tocSheet.classList.contains('open') || posterSheet.classList.contains('open') || consentSheet.classList.contains('open')) return;
  const endY = e.changedTouches && e.changedTouches.length ? e.changedTouches[0].clientY : touchStartY;
  if (touchStartY - endY > 42) {
    promptConsent({ type: 'scene', index: 1 });
  }
}, { passive: true });

// Balanced mouse-wheel & trackpad paging: ignores tiny twitches, absorbs touchpad inertia, 1 gesture = 1 screen!
let wheelLockUntil = 0;
let wheelAccum = 0;
let wheelResetTimer = 0;
let lastWheelTime = 0;
let lastWheelAbs = 0;
let wheelGestureLocked = false;

deck.addEventListener('wheel', e => {
  if (tocSheet.classList.contains('open') || posterSheet.classList.contains('open') || consentSheet.classList.contains('open')) return;
  const now = performance.now();
  const absY = Math.abs(e.deltaY);
  if (absY < 4) return;
  if (!consented) {
    if (e.deltaY > 28) {
      e.preventDefault();
      promptConsent({ type: 'scene', index: 1 });
    }
    return;
  }
  e.preventDefault();

  // Detect fresh gesture after a brief pause (> 200ms) or a sharp re-acceleration
  const gap = now - lastWheelTime;
  const isNewImpulse = gap > 200 || (gap > 60 && absY > lastWheelAbs * 1.45 + 18);
  if (isNewImpulse && now >= wheelLockUntil) {
    wheelGestureLocked = false;
    wheelAccum = 0;
  }
  lastWheelTime = now;
  lastWheelAbs = absY;

  if (now < wheelLockUntil || wheelGestureLocked) return;

  // Normalize line/page wheel modes to pixels and accumulate until deliberate threshold (85px)
  const deltaPx = e.deltaMode === 1 ? e.deltaY * 32 : (e.deltaMode === 2 ? e.deltaY * 300 : e.deltaY);
  if ((wheelAccum > 0 && deltaPx < 0) || (wheelAccum < 0 && deltaPx > 0)) wheelAccum = 0;
  wheelAccum += deltaPx;
  clearTimeout(wheelResetTimer);
  wheelResetTimer = setTimeout(() => { wheelAccum = 0; wheelGestureLocked = false; }, 190);

  if (Math.abs(wheelAccum) < 85) return;

  const dir = wheelAccum > 0 ? 1 : -1;
  wheelAccum = 0;
  wheelGestureLocked = true;
  wheelLockUntil = now + 820;
  goTo(state.scene + dir);
}, { passive: false });

window.addEventListener('keydown', e => {
  if (launchState === 'waiting' || launchState === 'closing') {
    if (['Enter', ' ', 'ArrowDown', 'PageDown'].includes(e.key)) {
      e.preventDefault();
      finishLaunchReveal();
    }
    return;
  }
  if (tocSheet.classList.contains('open') || posterSheet.classList.contains('open') || consentSheet.classList.contains('open')) {
    if (e.key === 'Escape') {
      tocSheet.classList.remove('open');
      posterSheet.classList.remove('open');
      consentSheet.classList.remove('open');
    }
    return;
  }
  if (['ArrowDown', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); goTo(state.scene + 1); }
  else if (['ArrowUp', 'PageUp'].includes(e.key)) { e.preventDefault(); goTo(state.scene - 1); }
  else if (e.key === 'Home') { e.preventDefault(); goTo(0); }
  else if (e.key === 'End') { e.preventDefault(); goTo(scenes.length - 1); }
});

window.addEventListener('hashchange', () => {
  const n = Number(location.hash.slice(1));
  if (Number.isInteger(n) && n >= 1 && n <= scenes.length && n - 1 !== state.scene) {
    if (n > 1 && !promptConsent({ type: 'scene', index: n - 1 })) return;
    goTo(n - 1, true, true);
  }
});

function openToc() {
  if (!promptConsent({ type: 'toc' })) return;
  const grid = document.querySelector('#toc-grid');
  grid.innerHTML = sceneDefs.map(([title, sub], i) =>
    `<button class="toc-item ${i === state.scene ? 'current' : ''}" data-toc-jump="${i}">
      <i>${pad(i + 1)} / ${pad(sceneDefs.length)}</i>
      <b>${esc(title)}</b>
      <small>${esc(sub)}</small>
    </button>`
  ).join('');
  tocSheet.classList.add('open');
}

function renderPosterHeroPicker() {
  const wrap = document.querySelector('#poster-heroes');
  if (!wrap) return;
  wrap.innerHTML = heroes.slice(0, 5).map((h, i) =>
    `<button type="button" class="poster-hero-btn ${i === state.posterHeroIdx ? 'active' : ''}" data-poster-hero="${i}" title="${esc(h.name)}">${artImg(h.key, h.name, true)}</button>`
  ).join('');
}

let currentPosterDataUrl = '';
async function refreshPoster() {
  const box = document.querySelector('#poster-preview');
  const dlBtn = document.querySelector('#poster-save');
  box.innerHTML = '<span style="font-size:13px;opacity:0.75">正在油印高清海报…</span>';
  dlBtn.disabled = true;
  currentPosterDataUrl = await renderCinemaPoster(state.showName, state.posterTpl, state.posterHeroIdx);
  const img = new Image();
  img.src = currentPosterDataUrl;
  img.alt = '2026 海斗特刊高清海报';
  box.replaceChildren(img);
  dlBtn.disabled = false;
}

function updateSoundUI() {
  const on = CinemaAudio.isEnabled();
  soundBtn.classList.toggle('active', on);
  soundBtn.setAttribute('aria-pressed', String(on));
}

document.addEventListener('click', e => {
  const el = e.target.closest('button');
  if (!el) {
    if (e.target === tocSheet) tocSheet.classList.remove('open');
    if (e.target === posterSheet) posterSheet.classList.remove('open');
    if (e.target === consentSheet) consentSheet.classList.remove('open');
    return;
  }
  if ('agreeConsent' in el.dataset) {
    if (consentCheck && !consentCheck.checked) {
      if (consentWarn) consentWarn.textContent = '请先勾选上方的确认框，再继续开启年度报告';
      consentBox?.classList.remove('is-shake');
      void consentBox?.offsetWidth;
      consentBox?.classList.add('is-shake');
      CinemaAudio.chime('tick');
      return;
    }
    consentSheet.classList.remove('open');
    saveConsent();
    setConsent(true);
    CinemaAudio.start();
    updateSoundUI();
    const act = pendingAction || { type: 'launch', index: 1 };
    pendingAction = null;
    if (act.type === 'toc') openToc();
    else if (act.type === 'poster') { renderPosterHeroPicker(); posterSheet.classList.add('open'); refreshPoster(); }
    else if (act.type === 'launch') playLaunchSequence(act.index ?? 1);
    else goTo(act.index ?? 1, true);
    return;
  }
  if ('start' in el.dataset) {
    if (!promptConsent({ type: 'launch', index: 1 })) return;
    CinemaAudio.start();
    updateSoundUI();
    playLaunchSequence(1);
    return;
  }
  if ('replay' in el.dataset) {
    heroRoulettePlayed = false;
    state.revealed.clear();
    scenes.forEach((sc, idx) => { if (idx > 0) sc.classList.remove('is-seen', 'is-unveiled'); });
    ['#hero-veil', '#peak-veil', '#nemesis-veil', '#aug-veil', '#luck-veil'].forEach(sel => document.querySelector(sel)?.classList.remove('done'));
    document.querySelector('#hero-roulette')?.classList.add('done');
    goTo(0);
    return;
  }
  if ('reveal' in el.dataset) {
    const kind = el.dataset.reveal;
    state.revealed.add(kind);
    if (kind === 'hero') {
      document.querySelector('#hero-veil')?.classList.add('done');
      document.querySelector('.s-protag')?.classList.add('is-unveiled');
      runHeroRoulette(true);
    } else if (kind === 'peak') {
      const sc = document.querySelector('.s-peak');
      document.querySelector('#peak-veil')?.classList.add('done');
      sc?.classList.add('is-unveiled');
      CinemaAudio.chime('reveal');
      if (sc) runCountUps(sc);
    } else if (kind === 'nemesis') {
      document.querySelector('#nemesis-veil')?.classList.add('done');
      document.querySelector('.s-villain')?.classList.add('is-unveiled');
      CinemaAudio.chime('reveal');
    } else if (kind === 'aug') {
      document.querySelector('#aug-veil')?.classList.add('done');
      document.querySelector('.s-blueprint')?.classList.add('is-unveiled');
      CinemaAudio.chime('reveal');
    } else if (kind === 'luck') {
      document.querySelector('#luck-veil')?.classList.add('done');
      document.querySelector('.s-luck')?.classList.add('is-unveiled');
      CinemaAudio.chime('reveal');
    }
    return;
  }
  if ('jumpEnd' in el.dataset) { goTo(scenes.length - 1); return; }
  if ('jump' in el.dataset) { goTo(Number(el.dataset.jump)); return; }
  if ('tocJump' in el.dataset) { tocSheet.classList.remove('open'); goTo(Number(el.dataset.tocJump)); return; }
  if (el.id === 'sound-btn') { CinemaAudio.toggle(); updateSoundUI(); return; }
  if (el.id === 'toc-btn') { openToc(); return; }
  if ('closeSheet' in el.dataset) {
    tocSheet.classList.remove('open');
    posterSheet.classList.remove('open');
    consentSheet.classList.remove('open');
    return;
  }

  // Screen 02: 12-month flat bar select
  if ('month' in el.dataset) {
    state.selectedMonth = Number(el.dataset.month);
    CinemaAudio.chime('tick');
    deck.querySelectorAll('.f12-col').forEach((c, idx) => c.classList.toggle('is-active', idx === state.selectedMonth));
    const sel = months[state.selectedMonth];
    const det = document.querySelector('#dossier-month-detail');
    if (det && sel) {
      det.innerHTML = `<b>${sel.label}</b> · ${sel.games ? `${sel.games} 局（${sel.wins} 胜 · 胜率 ${sel.rate}）` : '本月戒网成功'} · 秒开 ${sel.replays} 次`;
    }
    return;
  }

  // Screen 05: Protagonist cast switch
  if ('pickHero' in el.dataset) {
    state.heroIdx = Number(el.dataset.pickHero);
    CinemaAudio.chime('flip');
    const h = heroes[state.heroIdx] || heroes[0];
    const backdrop = document.querySelector('#hero-backdrop');
    if (backdrop) {
      backdrop.innerHTML = artImg(heroSplashKey(h, 'cat', 'battle'), h.name, true);
      backdrop.classList.remove('is-switching');
      void backdrop.offsetWidth;
      backdrop.classList.add('is-switching');
    }
    document.querySelector('#hero-code').textContent = 'MAIN CAST · ' + (h.key || 'MVP').toUpperCase();
    document.querySelector('#hero-name').textContent = h.name;
    document.querySelector('#hero-medal').innerHTML = `<strong>${h.games} 局</strong><span>胜率 <b>${h.rate}</b> · ${h.wins} 胜 · KDA ${kdaStr(h.rows)}</span>`;
    deck.querySelectorAll('[data-pick-hero]').forEach((b, i) => b.classList.toggle('active', i === state.heroIdx));
    return;
  }

  // Screen 11: Full Hextech Augment Archive (filter by tier, sort by games/winrate, paginate all augments, spotlight any)
  if ('augTier' in el.dataset || 'augSort' in el.dataset || 'augItem' in el.dataset || 'augPage' in el.dataset) {
    if ('augTier' in el.dataset) {
      state.augTier = el.dataset.augTier;
      state.augPage = 0;
      state.augId = 0;
    } else if ('augSort' in el.dataset) {
      state.augSort = el.dataset.augSort;
      state.augPage = 0;
    } else if ('augPage' in el.dataset) {
      state.augPage = Math.max(0, Number(el.dataset.augPage) || 0);
    } else {
      state.augId = Number(el.dataset.augItem);
    }
    CinemaAudio.chime('tick');
    const ab = document.querySelector('#aug-body');
    ab.innerHTML = renderAugmentArchive();
    hydrateContainerImages(ab);
    return;
  }

  // Screen 12: Core Item Arsenal
  if ('gearHero' in el.dataset || 'gearItem' in el.dataset) {
    if ('gearHero' in el.dataset) {
      state.gearHero = Number(el.dataset.gearHero);
      const fh = heroById(state.gearHero);
      const list = fh ? itemRanks(fh.rows) : equipment;
      state.gearId = list[0]?.id || 0;
    } else {
      state.gearId = Number(el.dataset.gearItem);
    }
    CinemaAudio.chime('tick');
    const ab = document.querySelector('#armory-body');
    ab.innerHTML = renderArsenalList();
    hydrateContainerImages(ab);
    return;
  }

  // Screen 13: Tear partner hazard tape
  if ('unseal' in el.dataset) {
    state.partnerRevealed = true;
    el.classList.add('torn');
    CinemaAudio.chime('peel');
    return;
  }

  // Poster Studio
  if ('openPoster' in el.dataset) {
    if (!promptConsent({ type: 'poster' })) return;
    CinemaAudio.chime('flip');
    renderPosterHeroPicker();
    posterSheet.classList.add('open');
    refreshPoster();
    return;
  }
  if ('posterTpl' in el.dataset) {
    state.posterTpl = el.dataset.posterTpl;
    posterSheet.querySelectorAll('[data-poster-tpl]').forEach(b => b.classList.toggle('active', b.dataset.posterTpl === state.posterTpl));
    CinemaAudio.chime('tick');
    refreshPoster();
    return;
  }
  if ('posterHero' in el.dataset) {
    state.posterHeroIdx = Number(el.dataset.posterHero);
    renderPosterHeroPicker();
    CinemaAudio.chime('tick');
    refreshPoster();
    return;
  }
  if (el.id === 'poster-save' && currentPosterDataUrl) {
    const a = document.createElement('a');
    a.href = currentPosterDataUrl;
    a.download = `海斗2026年报-${state.posterTpl}.png`;
    a.click();
  }
});

document.querySelector('#poster-name-toggle')?.addEventListener('change', e => {
  state.showName = e.target.checked;
  refreshPoster();
});

(function runPreloader() {
  const pre = document.querySelector('#preloader');
  const pctEl = document.querySelector('#loader-pct');
  setConsent(readSavedConsent());
  activateScene(0, true, true);
  if (reduceMotion) {
    pre?.classList.add('done');
    return;
  }
  if (pctEl) pctEl.textContent = '100%';
  requestAnimationFrame(() => setTimeout(() => pre?.classList.add('done'), 90));
})();
