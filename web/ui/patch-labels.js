/* Client keys stay unchanged; release labels use one season numbering system. */
(() => {
  const labels = new Map(), majors = new Map();
  // Riot's published 2025/2026 releases use 25/26; assets still use 15/16.
  // Apply this before article aliases so older national-server titles cannot
  // make a season switch between two numbering systems (or depend on fetch).
  const seasons = {'15':'25','16':'26','25':'25','26':'26'};
  function release(value) {
    const match=/^(15|16|25|26)\.(\d+)$/.exec(String(value));
    return match ? seasons[match[1]]+'.'+Number(match[2]) : '';
  }
  const ready = fetch('/data-catalog/announcements/patches.json', {cache:'no-cache'})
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
  window.PatchLabels = {ready, name, major};
})();
