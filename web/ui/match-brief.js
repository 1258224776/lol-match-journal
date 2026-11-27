/* Authenticated inline reports: fetch only expanded cards, scoped to one identity/account. */
(() => {
  'use strict';
  const U = window.GameUI;
  const {esc, fmt, number, get} = U;
  const value = (p, key) => {
    const v = get(p, key, ({kills:'kills', deaths:'deaths', assists:'assists', totalDamageDealtToChampions:'damage_to_champions', goldEarned:'gold_earned'})[key]);
    return number(v) ? v : null;
  };
  const mine = (p, account) => !!account?.puuid && p.puuid === account.puuid;
  function teams(players, account) {
    const groups = new Map(), known = new Map();
    const teamID = p => {
      const id = get(p, 'teamId');
      return number(id) || typeof id === 'string' && id.trim() ? String(id).trim() : null;
    };
    // Result-only records join an explicit team only when the association is unique.
    for (const p of players) {
      const id = teamID(p);
      if (id === null) continue;
      if (!known.has(id)) known.set(id, new Set());
      if (typeof p.is_win === 'boolean') known.get(id).add(p.is_win);
    }
    for (const p of players) {
      const id = teamID(p), hasResult = typeof p.is_win === 'boolean';
      const candidates = hasResult ? [...known].filter(([, outcomes]) => outcomes.has(p.is_win)) : [];
      const associated = candidates.length === 1 && candidates[0][1].size === 1 ? candidates[0][0] : null;
      const soleKnownOutcome = known.size === 1 ? [...known.values()][0] : null;
      const distinctOpposite = candidates.length === 0 && soleKnownOutcome?.size === 1 && soleKnownOutcome.has(!p.is_win);
      const resultOnlyTeam = hasResult && (!known.size || distinctOpposite);
      const key = id !== null ? 'id:' + id : associated !== null ? 'id:' + associated : resultOnlyTeam ? 'result:' + p.is_win : 'unknown';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(p);
    }
    const list = [...groups].map(([key, members]) => {
      const outcomes = new Set(members.map(p => p.is_win).filter(v => typeof v === 'boolean'));
      return {key, players:members, own:members.some(p => mine(p, account)), uncertain:key === 'unknown', win:key !== 'unknown' && outcomes.size === 1 ? [...outcomes][0] : undefined};
    });
    list.sort((a, b) => Number(b.own) - Number(a.own));
    while (list.length < 2) list.push({key:'uncollected-' + list.length, players:[], own:false});
    return list;
  }
  function playerRow(p, account, patch) {
    const isMe = mine(p, account), name = U.name(p);
    return `<article class="brief-player${isMe ? ' is-me' : ''}" aria-label="${esc(name)}${isMe ? '，本人' : ''}">
      <div class="brief-player-head">${U.tile('champion', p.champion_id, patch)}<div class="brief-identity"><strong class="brief-player-id" title="${esc(name)}">${esc(name)}</strong>${isMe ? '<span class="brief-you">你</span>' : ''}</div><strong class="brief-kda num" aria-label="击杀 ${fmt(value(p,'kills'))}，死亡 ${fmt(value(p,'deaths'))}，助攻 ${fmt(value(p,'assists'))}">${['kills','deaths','assists'].map(key => fmt(value(p, key))).join('<i>/</i>')}</strong></div>
      <div class="brief-build"><div role="group" aria-label="结算装备">${U.itemRow(p.items, patch)}</div><div role="group" aria-label="海克斯强化">${U.augmentRow(p.augments, patch)}</div></div>
    </article>`;
  }
  function render(match, account, summary = {}) {
    const players = Array.isArray(match.participants) ? match.participants : [];
    const groups = teams(players, account), patch = match.patch ?? summary.patch;
    const href = '/match.html?' + new URLSearchParams({id:summary.game_id || match.game_id, account_id:account?.id || ''});
    return `<header class="brief-heading"><span class="brief-heading-label">对局阵容</span><span class="brief-heading-rule" aria-hidden="true"></span><a class="brief-report-link" data-record-link href="${esc(href)}">完整结算 →</a></header>
      <div class="brief-scoreboard" tabindex="0" role="region" aria-label="十人对局简报，可左右滑动查看双方队伍">
        <div class="brief-teams">${groups.map((team, i) => {
          const label = team.uncertain ? '队伍未知' : team.own ? '我方' : groups.some(t => t.own && !t.uncertain) && groups.length === 2 ? '敌方' : '队伍 ' + (i + 1);
          return `<section class="brief-team${team.own ? ' is-own' : ''}${team.uncertain ? ' is-uncertain' : ''}" aria-label="${label}"><h3 class="brief-team-head"><span>${label}</span><small class="num" aria-hidden="true">${String(i+1).padStart(2,'0')} / TEAM</small></h3>${team.players.map(p => playerRow(p, account, patch)).join('')}${!team.players.length ? '<p class="brief-roster-missing">暂无队员记录</p>' : ''}</section>`;
        }).join('')}</div>
      </div>${players.length !== 10 ? `<p class="brief-footnote">已收录 ${players.length} / 10 位玩家</p>` : ''}`;
  }
  const loading = () => '<div class="brief-status" role="status"><span class="loader" aria-hidden="true"></span><span>正在读取十人结算…</span></div>';
  const failed = (id, error) => `<div class="brief-status brief-error" role="alert"><div><strong>简报暂时读取失败</strong><p>${esc(error?.message || '请稍后重试。')}</p></div><button class="btn small" data-brief-retry="${esc(id)}">重试读取 ↻</button></div>`;
  function create({request, onUnauthorized}) {
    let scope = '', generation = 0, account = null, root = null;
    const cache = new Map();
    function invalidate() {generation++; cache.clear();}
    function setScope(userID, selectedAccount) {
      const next = userID && selectedAccount?.id ? JSON.stringify([userID, selectedAccount.id]) : '';
      const changed = scope !== next, hadScope = !!scope;
      if (changed) {invalidate(); scope = next;}
      account = selectedAccount;
      return changed && hadScope;
    }
    function content(summary) {
      const entry = cache.get(summary.game_id);
      return entry?.status === 'ready' ? render(entry.data, account, summary) : entry?.status === 'error' ? failed(summary.game_id, entry.error) : loading();
    }
    function paint(id) {
      const entry = cache.get(id);
      if (!root || !entry) return;
      for (const box of root.querySelectorAll('[data-match-brief]')) {
        if (box.dataset.matchBrief !== id || box.hidden) continue;
        box.dataset.briefState = entry.status;
        box.setAttribute('aria-busy', String(entry.status === 'loading'));
        box.innerHTML = content(entry.summary);
      }
    }
    function load(summary, retry = false) {
      if (!scope || !summary) return;
      const id = summary.game_id, previous = cache.get(id);
      if (previous && !(retry && previous.status === 'error')) return;
      const version = generation, entry = {status:'loading', summary};
      cache.set(id, entry); paint(id);
      Promise.resolve().then(() => request(id)).then(data => {
        if (generation !== version || cache.get(id) !== entry) return;
        entry.status = 'ready'; entry.data = data || {}; paint(id);
      }).catch(error => {
        if (generation !== version || cache.get(id) !== entry) return;
        entry.status = 'error'; entry.error = error;
        if (error.status === 401 && onUnauthorized) {onUnauthorized(); return;}
        paint(id);
      });
    }
    function mount(container, matches) {
      root = container;
      if (!root || !scope) return;
      const summaries = new Map(matches.map(m => [String(m.game_id), m]));
      for (const box of root.querySelectorAll('[data-match-brief]')) {
        if (box.hidden) continue;
        const summary = summaries.get(box.dataset.matchBrief);
        if (!summary) continue;
        if (!cache.has(summary.game_id)) load(summary);
        else if (box.dataset.briefState !== cache.get(summary.game_id).status) paint(summary.game_id);
        else {
          // A pending request is rebound to this freshly rendered node on completion.
          box.setAttribute('aria-busy', String(cache.get(summary.game_id).status === 'loading'));
        }
      }
    }
    return {setScope, invalidate, content, mount, retry:summary => load(summary, true)};
  }
  window.MatchBriefUI = {create, render};
})();
