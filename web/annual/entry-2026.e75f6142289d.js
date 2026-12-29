(() => {
  'use strict';
  const SEEN_KEY = 'haidou_annual_2026_invite_seen_v1';
  const HIDE_CAP_KEY = 'haidou_annual_2026_capsule_hidden';
  const HERO_ART = '/skin-art/c7/c7280c5d5b7855c5f1f48a4ba5f724f708ddd625e45e0520c1c4c73c371f323c.webp';

  function annualHref(baseUrl) {
    const sel = document.getElementById('accountSelect');
    const acc = sel && sel.value && sel.value !== 'all' ? sel.value : '';
    if (!acc) return baseUrl;
    const sep = baseUrl.includes('?') ? '&' : '?';
    return baseUrl + sep + 'account_id=' + encodeURIComponent(acc);
  }

  function formatRemain(endIso) {
    const endMs = Date.parse(endIso || '');
    if (!Number.isFinite(endMs)) return { text: '限时开放', short: '限时开放' };
    const diff = endMs - Date.now();
    if (diff <= 0) return null;
    const days = Math.max(1, Math.ceil(diff / 86400000));
    const d = new Date(endMs);
    const md = `${d.getMonth() + 1}.${d.getDate()}`;
    return { text: `剩 ${days} 天 · ${md} 截止`, short: `限时至 ${md}` };
  }

  function injectTopbarEntry(baseUrl) {
    const nav = document.querySelector('.desktop-nav');
    if (!nav || nav.querySelector('.ha-topbar-annual')) return;
    const link = document.createElement('a');
    link.href = baseUrl;
    link.className = 'nav-link ha-topbar-annual';
    link.setAttribute('aria-label', '2026 海斗年度报告（限时）');
    link.title = '打开你的 2026 海斗年度总结（限时开放）';
    link.innerHTML =
      '<i class="ha-tb-spark" aria-hidden="true">✦</i>' +
      '<b class="ha-tb-year">2026</b>' +
      '<span>年报</span>' +
      '<em class="ha-tb-dot" aria-hidden="true"></em>';
    link.addEventListener('click', () => { link.href = annualHref(baseUrl); });
    nav.appendChild(link);
  }

  function injectSidebarEntry(baseUrl) {
    const firstGroup = document.querySelector('#navDrawer .nav-group');
    if (!firstGroup || firstGroup.querySelector('.ha-nav-annual')) return;
    const link = document.createElement('a');
    link.href = baseUrl;
    link.className = 'nav-entry ha-nav-annual';
    link.setAttribute('aria-label', '2026 海斗年度总结（限时）');
    link.title = '2026 海斗年度总结（限时）';
    link.innerHTML = '<span aria-hidden="true">★</span>'
      + '<span class="nav-entry-name">2026 年度总结<em class="ha-nav-badge">限时</em></span>'
      + '<span class="nav-entry-short" aria-hidden="true">年度</span>'
      + '<span class="nav-entry-arrow" aria-hidden="true">↗</span>';
    link.addEventListener('click', () => { link.href = annualHref(baseUrl); });
    const firstBtn = firstGroup.querySelector('.nav-entry');
    if (firstBtn && firstBtn.nextSibling) firstGroup.insertBefore(link, firstBtn.nextSibling);
    else firstGroup.appendChild(link);
  }

  function mountEntry(cfg) {
    const baseUrl = cfg.url || '/annual/2026.html';
    const remain = formatRemain(cfg.end_at);
    if (!remain) return;

    injectTopbarEntry(baseUrl);
    injectSidebarEntry(baseUrl);

    // 1. Build docked bottom-right comic capsule
    const capWrap = document.createElement('div');
    capWrap.className = 'ha-capsule-wrap';
    capWrap.innerHTML =
      `<a class="ha-capsule" href="${baseUrl}" title="随时可回看，同步新战绩后自动更新">` +
        `<span class="ha-capsule-avatar"><img src="${HERO_ART}" alt="" draggable="false"></span>` +
        `<span class="ha-capsule-text">` +
          `<b>2026 年度特刊<span class="ha-capsule-tag">限时</span></b>` +
          `<small>${remain.short} · 再来一局！</small>` +
        `</span>` +
        `<span class="ha-capsule-arrow" aria-hidden="true">→</span>` +
      `</a>` +
      `<button type="button" class="ha-capsule-hide" aria-label="本次访问隐藏年度特刊挂件" title="暂时收起">×</button>`;

    const capLink = capWrap.querySelector('.ha-capsule');
    capLink.addEventListener('click', () => { capLink.href = annualHref(baseUrl); });
    capWrap.querySelector('.ha-capsule-hide').addEventListener('click', () => {
      capWrap.classList.remove('is-visible');
      try { sessionStorage.setItem(HIDE_CAP_KEY, '1'); } catch {}
    });
    document.body.appendChild(capWrap);

    function showCapsule() {
      let hidden = false;
      try { hidden = sessionStorage.getItem(HIDE_CAP_KEY) === '1'; } catch {}
      if (!hidden) requestAnimationFrame(() => capWrap.classList.add('is-visible'));
    }

    // 2. First-visit centered comic invite modal (shown ONCE per browser)
    let seen = false;
    try { seen = localStorage.getItem(SEEN_KEY) === '1'; } catch {}
    if (seen) {
      showCapsule();
      return;
    }

    const backdrop = document.createElement('div');
    backdrop.className = 'ha-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-label', '2026 海斗年度总结限时开启');
    backdrop.innerHTML =
      `<div class="ha-modal">` +
        `<div class="ha-hero">` +
          `<img src="${HERO_ART}" alt="2026 海斗年度特刊" draggable="false">` +
          `<span class="ha-tape"><b>ISSUE #26</b><span>海斗数据年度特刊</span></span>` +
          `<button type="button" class="ha-close" aria-label="关闭邀请卡">×</button>` +
          `<h2 class="ha-hero-title">再来一局<em>!</em></h2>` +
          `<span class="ha-countdown">${remain.text}</span>` +
        `</div>` +
        `<div class="ha-body">` +
          `<p class="ha-lead">你的 <b>2026 海斗年度总结</b> 已整理好——本命英雄、全年战损、极速与膀胱局、海克斯星环与开黑福星内鬼，19 幕全屏美漫一次看爽。</p>` +
          `<div class="ha-sync-note"><i>TIP</i><span>刚打完对局？先点「同步战绩」再看，新对局会实时算进去。</span></div>` +
          `<div class="ha-actions">` +
            `<a class="ha-btn-primary" href="${baseUrl}">立即翻开特刊 →</a>` +
            `<button type="button" class="ha-btn-secondary" data-ha-sync>先同步战绩</button>` +
          `</div>` +
        `</div>` +
      `</div>`;

    let closed = false;
    function dismissModal() {
      if (closed) return;
      closed = true;
      try { localStorage.setItem(SEEN_KEY, '1'); } catch {}
      backdrop.classList.remove('is-open');
      setTimeout(() => backdrop.remove(), 260);
      showCapsule();
    }

    const goBtn = backdrop.querySelector('.ha-btn-primary');
    goBtn.addEventListener('click', () => {
      try { localStorage.setItem(SEEN_KEY, '1'); } catch {}
      goBtn.href = annualHref(baseUrl);
    });
    backdrop.querySelector('.ha-close').addEventListener('click', dismissModal);
    backdrop.addEventListener('click', e => { if (e.target === backdrop) dismissModal(); });
    backdrop.querySelector('[data-ha-sync]').addEventListener('click', () => {
      dismissModal();
      const syncBtn = document.querySelector('[data-action="sync"]');
      if (syncBtn) syncBtn.click();
    });
    window.addEventListener('keydown', function onKey(e) {
      if (e.key === 'Escape' && !closed) {
        dismissModal();
        window.removeEventListener('keydown', onKey);
      }
    });

    // Wait briefly so main page & update notice paint cleanly, and never interrupt an already-open dialog
    setTimeout(() => {
      if (document.querySelector('dialog[open]')) {
        showCapsule();
        return;
      }
      document.body.appendChild(backdrop);
      requestAnimationFrame(() => backdrop.classList.add('is-open'));
    }, 820);
  }

  fetch('/api/v2/site-config', { credentials: 'same-origin', cache: 'no-store' })
    .then(r => (r.ok ? r.json() : null))
    .then(data => {
      const cfg = data && data.annual_summary;
      if (!cfg || !cfg.enabled) return;
      const now = Date.now();
      const start = Date.parse(cfg.start_at || '');
      const end = Date.parse(cfg.end_at || '');
      if (Number.isFinite(start) && now < start) return;
      if (Number.isFinite(end) && now > end) return;
      mountEntry(cfg);
    })
    .catch(() => {});
})();
