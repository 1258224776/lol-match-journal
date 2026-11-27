/* Authenticated inline reports: fetch only expanded cards, scoped to one identity/account. */
(() => {
  'use strict';
  const U = window.GameUI;
  const {esc, fmt, number, get, seconds} = U;
  const value = (p, key) => {
    const v = get(p, key, ({kills:'kills', deaths:'deaths', assists:'assists', totalDamageDealtToChampions:'damage_to_champions', goldEarned:'gold_earned'})[key]);
    return number(v) ? v : null;
  };
  const total = (players, key) => {
    const values = players.map(p => value(p, key));
    return values.length === 5 && values.every(number) ? values.reduce((a, b) => a + b, 0) : null;
  };
  const mine = (p, account) => !!account?.puuid && p.puuid === account.puuid;
  const result = win => win === true ? '胜利' : win === false ? '失败' : '胜负未知';
  const teamTotal = (team, key) => team.uncertain ? null : total(team.players, key);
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
  function playerRow(p, team, account, patch) {
    const isMe = mine(p, account), damage = value(p, 'totalDamageDealtToChampions');
    const damageTotal = teamTotal(team, 'totalDamageDealtToChampions');
    const share = number(damage) && number(damageTotal) && damageTotal > 0 ? damage / damageTotal * 100 : null;
    const name = U.name(p), hero = U.asset('champion', p.champion_id, patch);
    return `<article class="brief-player${isMe ? ' is-me' : ''}" aria-label="${esc(name)}${isMe ? '，本人' : ''}">
      <div class="brief-player-head">${U.tile('champion', p.champion_id, patch)}<div class="brief-player-name"><strong title="${esc(name)}">${esc(name)}</strong><small>${esc(hero.name)}${isMe ? '<em>你</em>' : ''}</small></div><strong class="brief-kda num" aria-label="击杀 ${fmt(value(p,'kills'))}，死亡 ${fmt(value(p,'deaths'))}，助攻 ${fmt(value(p,'assists'))}">${['kills','deaths','assists'].map(key => fmt(value(p, key))).join('<i>/</i>')}</strong></div>
      <div class="brief-damage"><span>伤害 <b class="brief-damage-value num">${fmt(damage)}</b></span><span class="brief-damage-bar" aria-hidden="true">${number(share) ? `<i style="width:${Math.max(0, Math.min(100, share))}%"></i>` : ''}</span><span class="brief-share">队伍占比 ${number(share) ? fmt(share, 1) + '%' : '—'}</span></div>
      <div class="brief-build"><div role="group" aria-label="结算装备">${U.itemRow(p.items, patch)}</div><div role="group" aria-label="海克斯强化">${U.augmentRow(p.augments, patch)}</div></div>
    </article>`;
  }
  function render(match, account, summary = {}) {
    const players = Array.isArray(match.participants) ? match.participants : [];
    const groups = teams(players, account), own = players.find(p => mine(p, account));
    const win = own?.is_win ?? summary.is_win, patch = match.patch ?? summary.patch;
    const duration = number(match.duration_seconds) && match.duration_seconds > 0 ? match.duration_seconds : null;
    const href = '/match.html?' + new URLSearchParams({id:summary.game_id || match.game_id, account_id:account?.id || ''});
    return `<header class="brief-heading"><div><span class="brief-result ${win === true ? 'is-win' : win === false ? 'is-loss' : ''}">${result(win)}</span><span class="brief-duration num">时长 ${seconds(duration)}</span></div><a class="brief-report-link" data-record-link href="${esc(href)}">完整结算 <b aria-hidden="true">↗</b></a></header>
      ${window.MayhemEras?.matchRules(match,patch)||''}<div class="brief-scoreboard" tabindex="0" role="region" aria-label="十人对局简报，可左右滑动查看双方队伍">
        <div class="brief-teams">${groups.map((team, i) => {
          const label = team.uncertain ? '队伍未知' : team.own ? '我方' : groups.some(t => t.own && !t.uncertain) && groups.length === 2 ? '敌方' : '队伍 ' + (i + 1);
          return `<section class="brief-team${team.win === true ? ' is-win' : team.win === false ? ' is-loss' : ''}" aria-label="${label}"><header class="brief-team-head"><div><h3>${label}</h3><span>${result(team.win)}</span></div><div class="brief-team-totals"><span>击杀 <b class="num" data-total="kills">${fmt(teamTotal(team, 'kills'))}</b></span><span>经济 <b class="num" data-total="gold">${fmt(teamTotal(team, 'goldEarned'))}</b></span></div></header>${team.players.map(p => playerRow(p, team, account, patch)).join('')}${team.uncertain ? '<p class="brief-roster-missing">队伍信息不足，暂不计入团队总量。</p>' : team.players.length < 5 ? `<p class="brief-roster-missing">已采集 ${team.players.length} / 5 位玩家，其余记录待补齐。</p>` : ''}</section>`;
        }).join('')}</div>
      </div><p class="brief-footnote">${players.length === 10 ? '十人结算' : `已采集 ${players.length} / 10 位玩家`}<span>左右滑动查看双方 · 图标可查看装备与海克斯说明</span></p>`;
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
