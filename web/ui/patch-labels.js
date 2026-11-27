/* The selection values remain client keys. Visible labels follow the published notices. */
(() => {
  const labels = new Map(), majors = new Map();
  const ready = fetch('/data-catalog/announcements/patches.json', {cache:'no-cache'})
    .then(response => response.ok ? response.json() : null)
    .then(patches => {
      for (const [key, label] of Object.entries(patches || {})) {
        if (!/^\d+\.\d+$/.test(key) || typeof label !== 'string' || !/^\d+[.\dA-Za-z-]*$/.test(label)) continue;
        labels.set(key, label);
        majors.set(key.split('.')[0], label.split('.')[0]);
      }
    }).catch(() => {});
  function major(value) { return majors.get(String(value)) || '客户端 '+value; }
  function name(value) {
    if (value === 'all') return '全部版本';
    if (value === 'unknown') return '版本未知';
    if (!value) return '—';
    if (String(value).endsWith('.*')) return major(value.split('.')[0])+' 系列';
    return labels.get(value) || '客户端 '+value;
  }
  window.PatchLabels = {ready, name, major};
})();
