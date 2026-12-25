// 제목의 큰 글자와 버전 줄
'use strict';
(() => {
  // 고른 언어를 게임, 안내서, 막의 링크 쪽과 함께 쓰는 자리에 적는다: 언어 단추를 눌렀거나 ?lang=으로 왔을 때
  const keepLang = lang => { try { localStorage.setItem('asciigard.lang', lang); } catch { /* 저장이 막힌 브라우저 */ } };
  const asked = /[?&]lang=(ko|en)(?=&|$)/.exec(location.search)?.[1];
  if (asked) keepLang(asked);
  for (const a of document.querySelectorAll('a.lang, a.other')) a.addEventListener('click', () => keepLang(a.lang));
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches || /[?&]og\b/.test(location.search);

  // ───────── 버전 ─────────
  // version.json은 올리는 스크립트가 게임 파일 곁에 둔다. 못 읽으면 그 줄은 숨은 채다
  const line = document.querySelector('[data-version]');
  if (line && location.protocol !== 'file:') fetch(line.dataset.version, { cache: 'no-cache' }) // 내려받아 연 화면에서는 읽을 수 없다
    .then(r => (r.ok ? r.json() : Promise.reject()))
    .then(v => {
      if (typeof v.version !== 'string' || typeof v.date !== 'string') return;
      line.textContent = line.dataset.text.replace('{v}', v.version).replace('{d}', v.date);
      line.hidden = false;
    })
    .catch(() => {});

  // ───────── 제목 ─────────
  // 글꼴로 한 번 그려 본 자리에 글자를 채운다. 게임의 제목처럼 위는 밝고 아래는 붉다
  const cv = document.getElementById('logo');
  if (!cv) return;
  const word = 'Asciigard', COLS = 92, ROWS = 24;
  const FONT = '"Cascadia Mono",Consolas,Menlo,"DejaVu Sans Mono",monospace';
  const mask = Object.assign(document.createElement('canvas'), { width: COLS * 4, height: ROWS * 4 });
  const m = mask.getContext('2d', { willReadFrequently: true });
  m.font = `bold 100px ${FONT}`;
  const wide = m.measureText(word).width, fit = Math.min((COLS * 4 - 8) / wide, ROWS * 4 / 100 * 1.02);
  m.setTransform(fit, 0, 0, fit * 1.0, COLS * 2, ROWS * 4 * .76);
  m.textAlign = 'center'; m.fillStyle = '#fff'; m.fillText(word, 0, 0);
  const d = m.getImageData(0, 0, mask.width, mask.height).data;
  const at = (c, r) => {
    let n = 0;
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) n += d[((r * 4 + y) * mask.width + c * 4 + x) * 4 + 3];
    return n / (16 * 255);
  };
  const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  const cells = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const v = at(c, r);
    if (v < .18) continue;
    const set = v > .85 ? '@@#&%8B$' : v > .55 ? '%#*+=o' : ":;'`.^\"";
    cells.push({ c, r, v, set, ch: set[(hash(c, r) * set.length) | 0], when: (c / COLS) * .9 + hash(r, c) * .35 });
  }
  const mix = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));
  const tone = r => { const k = r / ROWS; return `rgb(${k < .5 ? mix([255, 226, 170], [255, 148, 62], k * 2) : mix([255, 148, 62], [176, 62, 38], k * 2 - 1)})`; };

  let cw = 0, ch = 0, x = null, glow = null;
  function size() {
    const box = cv.parentElement.clientWidth, dpr = Math.min(devicePixelRatio || 1, 2);
    cw = box * dpr / COLS; ch = cw * 1.55;
    cv.width = Math.round(box * dpr); cv.height = Math.round(ch * ROWS);
    x = cv.getContext('2d');
    glow = Object.assign(document.createElement('canvas'), { width: cv.width, height: cv.height });
    const g = glow.getContext('2d');
    if ('filter' in g) {
      g.filter = `blur(${Math.max(2, cw)}px)`;
      for (const q of cells) { g.fillStyle = q.v > .55 ? '#c4541c' : '#00000000'; g.fillRect(q.c * cw, q.r * ch, cw, ch); }
    }
  }
  function paint(t) {
    x.clearRect(0, 0, cv.width, cv.height);
    x.globalAlpha = Math.min(1, t) * (.55 + .07 * Math.sin(t * 2.3)); x.drawImage(glow, 0, 0); x.globalAlpha = 1;
    x.font = `bold ${ch * 1.04}px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle';
    for (const q of cells) {
      const age = still ? 9 : t - q.when;
      if (age < 0) continue;
      const X = (q.c + .5) * cw, Y = (q.r + .52) * ch;
      // 가끔 한 글자가 번졌다가 다시 써진다
      const turn = !still && t > 2 && hash(q.c * 3 + Math.floor(t * 5), q.r) > .9965;
      x.fillStyle = '#0a0608'; x.fillText(q.ch, X + cw * .22, Y + ch * .12);
      x.fillStyle = age < .12 ? '#fff6d8' : turn ? '#ffe39a' : tone(q.r);
      const glyph = age < .12 || turn ? q.set[(hash(q.c, Math.floor(t * 30)) * q.set.length) | 0] : q.ch;
      x.fillText(glyph, X, Y); x.fillText(glyph, X + .5, Y);
    }
  }
  size(); paint(0);
  addEventListener('resize', () => { if (Math.abs(cv.parentElement.clientWidth * Math.min(devicePixelRatio || 1, 2) - cv.width) > 2) { size(); paint(99); } });
  document.documentElement.classList.add('logo');
  if (still) { paint(99); return; }
  const from = performance.now();
  let drawn = 0;
  (function loop(now) {
    // 30번이면 넉넉하고, 화면 밖이면 쉰다
    if (now - drawn > 32 && scrollY < innerHeight) { drawn = now; paint((now - from) / 1000); }
    requestAnimationFrame(loop);
  })(from);
})();
