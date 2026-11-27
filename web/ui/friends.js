/* Account-scoped teammate highlights and on-demand stranger honors. */
(() => {
  'use strict';
  const {esc, fmt, tile} = GameUI;
  const honorByInsights = new WeakMap();
  const peerName = peer => peer.name ? peer.name + (peer.tag ? '#' + peer.tag : '') : '同队玩家';
  const winRate = peer => peer.games ? fmt(peer.wins / peer.games * 100, 1) + '%' : '—';
  const when = value => value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString('zh-CN') : '';
  const status = peer => peer.friend_status || (peer.is_friend ? 'manual' : 'unconfirmed');
  const clientStatuses = ['current', 'historical', 'pending_absence'];
  const sources = {
    current: ['当前好友', '出现在最近一次完整的客户端好友列表中'],
    historical: ['历史好友', '曾在客户端好友列表中，连续两次完整同步未见'],
    pending_absence: ['本次未见', '曾在客户端好友列表中，最近一次完整同步未见'],
    manual: ['手动标记', '来自你在网站上的标记'],
    unconfirmed: ['仅共同对局', '来自已同步的同队记录']
  };

  function relation(peer) {
    const key = status(peer), [label, source] = sources[key] || ['关系未知', ''];
    return `<span class="friend-state friend-state-${esc(key)}" title="${esc(source)}">${esc(label)}</span>`;
  }

  function relationshipCell(peer) {
    const fromClient = clientStatuses.includes(status(peer));
    const lastSeen = fromClient && when(peer.friend_last_seen_at);
    const mark = !fromClient || peer.is_friend ? `<button class="btn small friend-mark" data-peer="${esc(peer.puuid)}" data-friend="${!peer.is_friend}">${peer.is_friend ? '取消手动标记' : '手动标记为好友'}</button>` : '';
    return relation(peer) + (lastSeen ? `<small>最近见于 ${esc(lastSeen)}</small>` : '') +
      (fromClient && peer.is_friend ? '<small>另有手动标记</small>' : '') + mark;
  }

  function emptyCard(kind, highlights, minimum) {
    if (kind === 'most' || highlights.reason === 'no_companions') return ['暂无同队记录', '同步战绩，或切换版本看看。'];
    const ties = highlights[kind + '_tie_count'];
    if (ties > 1) return [`${fmt(ties)} 位贡献分并列`, '可以展开同队名单查看各自得分。'];
    if (highlights.reason === 'tied') return ['贡献分并列', '可以展开同队名单查看得分。'];
    if (highlights.reason === 'single_candidate') return ['仅 1 位符合条件', '再有一位队友达到评分门槛即可比较。'];
    return ['评分样本不足', `至少需要 2 位队友各有 ${fmt(minimum)} 场完整评分。`];
  }

  function card(peer, title, kind, highlights, minimum) {
    let content;
    if (peer) {
      const most = kind === 'most';
      content = `<div class="insight-peer">${tile('champion', peer.champion_id, 'all')}<div><strong>${esc(peerName(peer))}</strong>${relation(peer)}</div></div>
        <div class="insight-big num">${most ? fmt(peer.games) : fmt(peer.score, 1)}<small>${most ? '场共同对局' : '/ 100 同队贡献'}</small></div>
        <p>${most ? '' : fmt(peer.games) + ' 场同队 · '}${winRate(peer)} 胜率${most ? '' : ' · ' + fmt(peer.score_games) + ' 场评分'}</p>`;
    } else {
      const [heading, body] = emptyCard(kind, highlights, minimum);
      content = `<h3>${heading}</h3><p>${body}</p>`;
    }
    return `<article class="insight-card ${kind}"><span class="eyebrow">${title}</span>${content}</article>`;
  }

  function syncSummary(sync = {}) {
    const last = when(sync.last_complete_at);
    let title = '客户端好友尚未同步';
    let detail = '登录游戏客户端后，点击同步。';
    if (last) {
      title = '客户端好友';
      detail = `${fmt(sync.current_count || 0)} 位当前好友 · ${fmt(sync.historical_count || 0)} 位历史好友 · ${fmt(sync.pending_count || 0)} 位待复核`;
    }
    if (sync.last_attempt_status === 'unavailable') {
      title = '本次好友列表读取失败';
      detail = last ? '当前显示上次完整同步的好友记录。' : '请登录游戏客户端后重新同步。';
    }
    return `<div class="friend-sync-summary"><div><h3>${title}</h3><p>${detail}</p>${last ? `<small>最近完整同步 ${esc(last)}</small>` : ''}</div><button class="btn small" data-action="sync">同步好友与战绩 ↗</button></div>`;
  }

  function honorContent(honor) {
    if (!honor) return '<p>找出至少同队 2 场、没有好友记录的队友中，与你相遇最多的人。</p>';
    if (honor.reason === 'loading') return '<p>正在查找当前范围的同队记录…</p>';
    if (honor.reason === 'error') return `<p>${esc(honor.message)} <button class="text-link" data-stranger-honor>重新检测</button></p>`;
    if (honor.reason === 'friends_unavailable') return '<p>需要一份完整的客户端好友列表。<button class="text-link" data-action="sync">同步好友与战绩 ↗</button></p>';
    if (honor.reason === 'no_matches') return '<p>当前范围没有符合条件的队友。试试其他版本，或同步更多战绩。</p>';
    const list = honor.items.map(peer => `<li><strong>${esc(peerName(peer))}</strong><span>${fmt(peer.games)} 场同队</span></li>`).join('');
    return `<p>${honor.items.length > 1 ? fmt(honor.items.length) + ' 位队友并列第一' : '与你相遇最多的队友'}</p><ul class="stranger-winners">${list}</ul>`;
  }

  function strangerHonor(data) {
    const honor = honorByInsights.get(data), busy = honor?.reason === 'loading';
    return `<section class="stranger-honor" aria-label="最有缘的陌生人" aria-busy="${busy}"><button type="button" class="stranger-stamp" data-stranger-honor aria-controls="stranger-result"${busy ? ' disabled' : ''}><span class="stranger-spark" aria-hidden="true">✦</span>最有缘的陌生人<span class="stranger-arrow" aria-hidden="true">↗</span></button><div class="stranger-result" id="stranger-result" role="status" aria-live="polite" aria-atomic="true">${honorContent(honor)}</div></section>`;
  }

  function setHonor(data, honor) {
    if (!data) return;
    if (honor) honorByInsights.set(data, honor);
    else honorByInsights.delete(data);
    const result = document.querySelector('#stranger-result');
    if (result) {
      result.innerHTML = honorContent(honor);
      const busy = honor?.reason === 'loading';
      result.parentElement.setAttribute('aria-busy', String(busy));
      result.parentElement.querySelector('.stranger-stamp').disabled = busy;
    }
  }

  function render(data) {
    const highlights = data.highlights || {}, peers = data.companions || [], minimum = data.minimum_games || 5;
    const candidates = highlights.candidate_count ?? peers.filter(peer => peer.games > 0).length;
    const eligible = highlights.eligible_count ?? peers.filter(peer => peer.score_games >= minimum && peer.score != null).length;
    const ranked = eligible >= 2 && (!highlights.reason || highlights.reason === 'ranked');
    const table = peers.map(peer => `<tr><td><span class="inline-hero">${tile('champion', peer.champion_id, 'all')}<span>${esc(peerName(peer))}</span></span></td><td class="num">${fmt(peer.games)}</td><td class="num">${winRate(peer)}</td><td>${peer.score_games >= minimum && peer.score != null ? fmt(peer.score, 1) : '样本不足'}<small>${fmt(peer.score_games)} 场有效</small></td><td class="num">${fmt(peer.kda, 2)}</td><td>${relationshipCell(peer)}</td></tr>`).join('');
    return `<p class="insight-caption friend-ranking-scope">全部同队玩家 · ${fmt(candidates)} 位队友，${fmt(eligible)} 位达到贡献评分门槛</p>
      <div class="insight-cards">${card(highlights.most, '陪你最多', 'most', highlights, minimum)}${card(ranked && highlights.carry, '最 C 伙伴', 'carry', highlights, minimum)}${card(ranked && highlights.rough, '低谷伙伴 · 拉 TA 一把', 'rough', highlights, minimum)}</div>
      ${strangerHonor(data)}
      <details class="insight-method"><summary>贡献分怎么算？</summary><p>输出、承伤、参团、经济、友军治疗护盾和控制各占六分之一。每场与同队玩家比较，至少有 ${fmt(minimum)} 场六项齐全的同队记录才参与排名。</p></details>
      ${syncSummary(data.friend_sync)}
      <details class="companion-list"><summary>查看同队名单 <b>${fmt(peers.length)}</b></summary><p class="friend-update-status" role="status" hidden>正在保存好友标记…</p>
      ${peers.length ? `<div class="insight-table-scroll"><table><thead><tr><th>队友</th><th aria-sort="descending">共同场数 ↓</th><th>共同胜率</th><th>综合贡献</th><th>合计 KDA</th><th>关系来源</th></tr></thead><tbody>${table}</tbody></table></div><p class="insight-caption">按共同场数排序，最多显示 50 位。${data.unknown_team_games ? '另有 ' + fmt(data.unknown_team_games) + ' 场缺少队伍信息。' : ''}</p>` : '<p>暂无同队记录。同步战绩，或切换版本看看。</p>'}</details>`;
  }

  window.FriendsUI = {render, setHonor};
})();
