// 1080x1920 100% Flat Borderless Pop-Comic Poster Studio (v5 — ZERO shadows, ZERO borders, pure hard-edge blocks)
const posterImgCache = new Map();
function loadPosterImg(key) {
  if (!key || !art[key]) return Promise.resolve(null);
  if (!posterImgCache.has(key)) {
    const img = new Image();
    img.src = art[key];
    posterImgCache.set(key, img.decode().then(() => img).catch(() => null));
  }
  return posterImgCache.get(key);
}

function drawCoverImage(ctx, img, x, y, w, h, filterStr = 'none', focusY = 0.2) {
  if (!img) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  if (filterStr !== 'none') ctx.filter = filterStr;
  const scale = Math.max(w / img.width, h / img.height);
  const dw = img.width * scale, dh = img.height * scale;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) * focusY, dw, dh);
  ctx.restore();
}

function drawBarcode(ctx, x, y, color) {
  const widths = [4, 2, 3, 2, 6, 2, 2, 3, 4, 2, 3, 3, 2, 4, 2, 2, 6, 3, 2, 3, 2, 4, 3];
  ctx.save();
  ctx.fillStyle = color;
  let cx = x;
  widths.forEach((w, i) => {
    if (i % 2 === 0) ctx.fillRect(cx, y, w * 2.1, 46);
    cx += w * 2.4;
  });
  ctx.font = '700 17px monospace';
  ctx.fillText('2026-HAIDOU-026', x, y + 66);
  ctx.restore();
}

async function renderCinemaPoster(showName, tpl = 'issue', heroIdx = 0) {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext('2d');
  const pickedHero = heroes[heroIdx] || heroes[0];
  const bgKey = heroSplashKey(pickedHero);
  const [heroBg, heroIcon] = await Promise.all([
    loadPosterImg(bgKey),
    loadPosterImg(pickedHero.key),
    document.fonts.load('900 56px SmileyTitle', '海斗年度特刊').catch(() => {}),
    document.fonts.load('400 44px ComicSFX', 'HEXTECH ARAM').catch(() => {}),
    document.fonts.load('900 56px Annual', '海斗年度特刊').catch(() => {}),
    document.fonts.load('italic 900 72px Barlow').catch(() => {})
  ]);

  const titleFont = 'SmileyTitle,Annual,"Noto Sans SC","Microsoft YaHei",sans-serif';
  const comicFont = 'ComicSFX,Barlow,Impact,sans-serif';
  const cn = 'Annual,"Noto Sans SC","Microsoft YaHei",sans-serif';
  const numFont = 'Barlow,Impact,sans-serif';
  const playerLine = showName ? `@${report.player} · ${report.region}` : `2026 海斗玩家 · ${report.region}`;

  if (tpl === 'card') {
    // EDITION 2: PURE FLAT BLACK & LIME POWER ARCHIVE (Hard horizontal cut — ZERO blur fades!)
    ctx.fillStyle = '#08080b';
    ctx.fillRect(0, 0, 1080, 1920);
    // Top solid masthead band
    ctx.fillStyle = '#ccff00';
    ctx.fillRect(0, 0, 1080, 126);
    ctx.fillStyle = '#08080b';
    ctx.font = `400 62px ${comicFont}`;
    ctx.fillText('HEXTECH ARAM // ISSUE #26', 54, 86);
    ctx.fillStyle = '#ff2a5f';
    ctx.fillRect(880, 0, 200, 126);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = `400 66px ${comicFont}`;
    ctx.fillText(comicGrade, 980, 88);
    ctx.textAlign = 'left';

    // Hard-edge clean hero panel (edge-to-edge full width!)
    drawCoverImage(ctx, heroBg, 0, 126, 1080, 740, 'contrast(1.14) saturate(1.16)', 0.14);

    // Solid black lower monolith
    ctx.fillStyle = '#08080b';
    ctx.fillRect(0, 866, 1080, 1054);

    ctx.fillStyle = '#ccff00';
    ctx.font = `400 38px ${comicFont}`;
    ctx.fillText(heroArchetype.codename, 56, 944);
    ctx.fillStyle = '#f5f1e6';
    ctx.font = `900 124px ${titleFont}`;
    ctx.fillText(heroArchetype.title, 54, 1066, 972);
    ctx.fillStyle = '#ffe135';
    ctx.font = `700 30px ${cn}`;
    ctx.fillText(`“${heroArchetype.quote}”`, 56, 1134, 968);

    // Pure flat 5-axis Marvel Power Grid
    powerGrid.forEach((p, idx) => {
      const py = 1200 + idx * 82;
      ctx.fillStyle = '#ccff00';
      ctx.font = `400 34px ${comicFont}`;
      ctx.fillText(p.code, 56, py + 40);
      ctx.fillStyle = '#f5f1e6';
      ctx.font = `700 28px ${cn}`;
      ctx.fillText(p.label, 150, py + 38);
      const segs = Math.max(1, Math.min(7, Math.round(p.score / 14.2)));
      for (let s = 0; s < 7; s++) {
        ctx.fillStyle = s < segs ? (idx === 4 ? '#ff2a5f' : '#ccff00') : '#1c1c24';
        ctx.fillRect(314 + s * 86, py + 10, 72, 34);
      }
      ctx.fillStyle = '#ffe135';
      ctx.font = `italic 900 40px ${numFont}`;
      ctx.textAlign = 'right';
      ctx.fillText(String(p.score), 1024, py + 42);
      ctx.textAlign = 'left';
    });

    // Flat lime bottom stat bar
    ctx.fillStyle = '#ccff00';
    ctx.fillRect(0, 1656, 1080, 166);
    const kpis = [[`${all.games} 局`, '全年局数'], [`${totalHours}h`, '乱斗时长'], [all.rate, '总胜率'], [pickedHero.name, '封面主角']];
    kpis.forEach(([v, l], i) => {
      const cx = 135 + i * 270;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#08080b';
      ctx.font = i === 3 ? `900 42px ${titleFont}` : `italic 900 54px ${numFont}`;
      ctx.fillText(v, cx, 1738, 240);
      ctx.font = `700 24px ${cn}`;
      ctx.fillText(l, cx, 1784);
    });
    ctx.textAlign = 'left';
  } else {
    // EDITION 1: PURE FLAT POP-COMIC ISSUE COVER (Hard diagonal slash, ZERO blurry gradients!)
    ctx.fillStyle = '#f5f1e6';
    ctx.fillRect(0, 0, 1080, 1920);

    // Solid black top masthead
    ctx.fillStyle = '#08080b';
    ctx.fillRect(0, 0, 1080, 218);
    ctx.fillStyle = '#ccff00';
    ctx.fillRect(0, 0, 182, 218);
    ctx.fillStyle = '#08080b';
    ctx.textAlign = 'center';
    ctx.font = `italic 900 76px ${numFont}`;
    ctx.fillText('H×', 91, 114);
    ctx.fillStyle = '#ff2a5f';
    ctx.font = `400 42px ${comicFont}`;
    ctx.fillText('#26', 91, 178);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f5f1e6';
    ctx.font = `400 116px ${comicFont}`;
    ctx.fillText('HEXTECH ARAM', 214, 134);
    ctx.fillStyle = '#ccff00';
    ctx.font = `700 26px ${cn}`;
    ctx.fillText(`海斗数据 ${report.year} 年度特刊 · ${report.period}`, 216, 186);

    // Hard diagonal cut hero panel edge-to-edge
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, 218);
    ctx.lineTo(1080, 218);
    ctx.lineTo(1080, 1080);
    ctx.lineTo(0, 1210);
    ctx.closePath();
    ctx.clip();
    drawCoverImage(ctx, heroBg, 0, 218, 1080, 1000, 'contrast(1.14) saturate(1.16)', 0.14);
    ctx.restore();

    // Solid flat crimson POW! slab
    ctx.save();
    ctx.translate(932, 304);
    ctx.rotate(0.1);
    ctx.fillStyle = '#ff2a5f';
    ctx.fillRect(-90, -40, 180, 80);
    ctx.fillStyle = '#ffffff';
    ctx.font = `400 50px ${comicFont}`;
    ctx.textAlign = 'center';
    ctx.fillText('POW!', 0, 16);
    ctx.restore();
    ctx.textAlign = 'left';

    // Diagonal electric-lime ribbon cutting cleanly across the cover seam
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, 1196);
    ctx.lineTo(1080, 1066);
    ctx.lineTo(1080, 1140);
    ctx.lineTo(0, 1270);
    ctx.closePath();
    ctx.fillStyle = '#ccff00';
    ctx.fill();
    ctx.restore();

    // Giant solid black title on pure comic paper
    ctx.fillStyle = '#08080b';
    ctx.font = `900 154px ${titleFont}`;
    ctx.fillText('再来一局!', 54, 1408);
    ctx.fillStyle = '#ff2a5f';
    ctx.font = `900 52px ${titleFont}`;
    ctx.fillText(`${heroArchetype.title} · ${pickedHero.name}`, 58, 1484, 720);
    ctx.fillStyle = '#08080b';
    ctx.font = `700 28px ${cn}`;
    ctx.fillText(playerLine, 58, 1536);

    // Flat solid 4-block edge-to-edge stat strip
    const blocks = [
      [String(all.games), '全年局数', '#08080b', '#ccff00'],
      [`${totalHours}h`, '乱斗时长', '#ccff00', '#08080b'],
      [all.rate, '总胜率', '#ff2a5f', '#ffffff'],
      [`${bestStreak}连胜`, '最长连胜', '#08080b', '#f5f1e6'],
    ];
    blocks.forEach(([v, l, bg, fg], i) => {
      const bx = i * 270;
      ctx.fillStyle = bg;
      ctx.fillRect(bx, 1580, 270, 200);
      ctx.textAlign = 'center';
      ctx.fillStyle = fg;
      ctx.font = i === 3 ? `900 58px ${titleFont}` : `italic 900 72px ${numFont}`;
      ctx.fillText(v, bx + 135, 1692, 240);
      ctx.font = `700 24px ${cn}`;
      ctx.fillText(l, bx + 135, 1744);
    });
    ctx.textAlign = 'left';

    if (heroIcon) ctx.drawImage(heroIcon, 780, 1344, 108, 108);
    drawBarcode(ctx, 738, 1474, '#08080b');
  }

  // Minimal colophon
  ctx.fillStyle = tpl === 'issue' ? '#08080b' : 'rgba(245,241,230,0.62)';
  ctx.font = `700 24px ${cn}`;
  ctx.fillText(isLive ? `HAIDOU DATA · ${report.period}` : 'DEMO EDITION · ISSUE #26', 54, 1878);
  ctx.textAlign = 'right';
  ctx.fillStyle = tpl === 'issue' ? '#08080b' : '#ccff00';
  ctx.font = `italic 900 30px ${numFont}`;
  ctx.fillText('HAIDOUDATA.TOP', 1026, 1878);
  ctx.textAlign = 'left';

  return canvas.toDataURL('image/png');
}
