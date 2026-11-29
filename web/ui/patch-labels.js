/* Client keys stay unchanged; release labels use one season numbering system. */
(() => {
  const labels = new Map(), majors = new Map();
  // Product naming: 2025 uses client 15.x, 2026 uses 26.x.
  // Client/API/resource keys remain 15.x / 16.x; never rewrite stored data.
  const seasons = {'15':'15','16':'26','25':'15','26':'26'};
  function release(value) {
    const match=/^(15|16|25|26)\.(\d+)(?:\.\d+)*$/.exec(String(value));
    return match ? seasons[match[1]]+'.'+Number(match[2]) : '';
  }
  const ready = fetch('/data-catalog/announcements/patches.json', {cache:'no-cache',signal:AbortSignal.timeout(5000)})
    .then(response => response.ok ? response.json() : null)
    .then(patches => {
      for (const [key, label] of Object.entries(patches || {})) {
        if (!/^\d+\.\d+$/.test(key) || typeof label !== 'string' || !/^\d+[.\dA-Za-z-]*$/.test(label)) continue;
        labels.set(key, label);
        majors.set(key.split('.')[0], label.split('.')[0]);
      }
    }).catch(() => {});
  function major(value) { return seasons[String(value)] || majors.get(String(value)) || String(value); }
  function name(value) {
    if (value === 'all') return '全部版本';
    if (value === 'unknown') return '版本未知';
    if (!value) return '—';
    if (String(value).endsWith('.*')) return major(value.split('.')[0])+' 系列';
    return release(value) || labels.get(value) || String(value);
  }
  function series(value) {
    const m=String(value).split('.')[0],label=major(m);
    return (['15','25'].includes(m)?'2025 · ':['16','26'].includes(m)?'2026 · ':'')+label+' 系列';
  }
  window.PatchLabels = {ready, name, major, series};
})();
