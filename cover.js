// 표지: 게임에서 뽑아 온 글자 격자(art.js)를 다시 찍고, 불꽃, 풀, 안개, 커서 둘레를 움직인다.
'use strict';
(() => {
  const A = window.ART, BG = '#04050a';
  const FONT = '"Cascadia Mono",Consolas,Menlo,"DejaVu Sans Mono",monospace';
  const PAL = [null, ...A.pal.match(/.{6}/g).map(h => [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)))];
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const og = /[?&]og\b/.test(location.search);
  if (og) document.documentElement.classList.add('og');
  window.coverStats = { frames: 0, ms: 0 };
  const css = c => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
  const make = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.ceil(w)), height: Math.max(1, Math.ceil(h)) });
  const rnd = (a, b) => a + Math.random() * (b - a);
  const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };

  // ───────── 풀기 ─────────
  async function inflate(b64) {
    const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  }
  /** 층 하나를 장마다의 칸 목록으로. 칸의 자리는 1600x900의 점이다 */
  async function cells(L, body) {
    const n = L.cols * L.rows, out = [];
    let prev = null;
    for (const f of L.f) {
      const d = await inflate(f);
      if (prev) for (let i = 0; i < d.length; i++) d[i] ^= prev[i];
      prev = d;
      const list = [];
      for (let r = 0; r < L.rows; r++) for (let c = 0; c < L.cols; c++) {
        const i = r * L.cols + c;
        if (!d[i]) continue;
        const x = c * L.cw - L.ox - (body ? ((r + L.par) & 1) * (L.cw >> 1) : 0), y = A.h - (r * L.ch - L.oy) - L.ch;
        list.push({ x, y, c, r, g: d[i], k: d[n + i] });
      }
      out.push(list);
    }
    return out;
  }

  // ───────── 글자 도장 ─────────
  // 글자를 색마다 한 번만 찍어 두고 옮겨 찍는다
  const stamps = new Map();
  function stamp(g, k, w, h, color) {
    const key = `${g},${k},${w},${h},${color ?? ''}`;
    let s = stamps.get(key);
    if (!s) {
      s = make(w, h);
      const x = s.getContext('2d');
      x.font = `bold ${Math.min(h * .98, w * 1.85)}px ${FONT}`;
      x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillStyle = color ?? css(PAL[k]);
      x.fillText(String.fromCharCode(32 + g), w / 2, h * .54);
      stamps.set(key, s);
      if (stamps.size > 9000) stamps.clear();
    }
    return s;
  }

  const scene = document.getElementById('scene');
  const ctx = scene.getContext('2d', { alpha: false });
  // 어둠은 움직이지 않으니 따로 한 장을 겹쳐 둔다(브라우저가 합치는 편이 매번 그리는 것보다 가볍다)
  const shade = scene.insertAdjacentElement('afterend', document.createElement('canvas'));
  shade.className = 'shade'; shade.setAttribute('aria-hidden', 'true');
  let land, hero, boss, grass, fires, landAt;
  /** art의 점 → 캔버스의 점: X = ax + x * s */
  let s = 1, ax = 0, ay = 0, W = 0, H = 0, dpr = 1;
  let base, fog, heroImg = [], bossImg, eyeImg, eyeAt = [];
  const embers = [], mouse = { x: -1e4, y: -1e4, on: 0 };
  /** 캔버스의 점 수 상한. 느린 PC는 돌리면서 줄인다 */
  let dots = 8.3e6, slow = 0;

  function layout() {
    const box = scene.parentElement.getBoundingClientRect();
    dpr = Math.min(devicePixelRatio || 1, 2);
    dpr = Math.min(dpr, Math.sqrt(dots / (box.width * box.height)) || 1); // 4K의 점 수까지는 화면의 점 그대로(늘리면 흐려진다)
    W = scene.width = Math.round(box.width * dpr); H = scene.height = Math.round(box.height * dpr);
    // 넓은 화면은 꽉 채우고, 좁고 긴 화면은 세 영웅(art의 가운데 약 560점)이 다 보이게 줄인다
    const tall = W / H < 1.2;
    s = tall ? Math.max(W / 640, Math.min(W / 540, H * .82 / A.h)) : Math.max(W / A.w, H / A.h);
    ax = W / 2 - A.w / 2 * s;
    // 좁고 긴 화면은 영웅이 가운데 조금 아래에 오게 하고(아래는 단추의 자리), 넓은 화면은 발이 단추 위에 오게 한다
    ay = tall ? H * .57 - 585 * s : Math.max(H - A.h * s, Math.min(0, H * .74 - 690 * s));
    build();
  }

  // ───────── 안 움직이는 것은 한 번만 ─────────
  const px = (x, y) => [Math.round(ax + x * s), Math.round(ay + y * s)];
  const size = (w, h) => [Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s))];
  /** 칸 목록을 잘라 낸 그림 한 장으로. back은 뒤를 덮는 어둠 */
  function sheet(list, cw, ch, { color, back = true, glow = 0 } = {}) {
    if (!list.length) return null;
    const pad = 18, x0 = Math.min(...list.map(c => c.x)) - pad, y0 = Math.min(...list.map(c => c.y)) - pad;
    const x1 = Math.max(...list.map(c => c.x)) + cw + pad, y1 = Math.max(...list.map(c => c.y)) + ch + pad;
    const cv = make((x1 - x0) * s, (y1 - y0) * s), x = cv.getContext('2d'), [w, h] = size(cw, ch);
    if (back) {
      x.fillStyle = 'rgba(2,3,7,.5)';
      for (const c of list) x.fillRect((c.x - x0 - 2) * s, (c.y - y0 - 2) * s, (cw + 4) * s, (ch + 4) * s);
      x.fillStyle = BG;
      for (const c of list) x.fillRect((c.x - x0) * s, (c.y - y0) * s, cw * s + .7, ch * s + .7);
    }
    const ink = make(cv.width, cv.height), ix = ink.getContext('2d');
    for (const c of list) ix.drawImage(stamp(c.g, c.k, w, h, color?.(c)), Math.round((c.x - x0) * s), Math.round((c.y - y0) * s));
    x.drawImage(ink, 0, 0); x.drawImage(ink, 0, 0); // 두 번 찍어 획을 또렷하게
    if (glow && 'filter' in x) { x.globalCompositeOperation = 'lighter'; x.globalAlpha = glow; x.filter = `blur(${Math.max(1, 4 * s)}px)`; x.drawImage(ink, 0, 0); }
    return { cv, x: x0, y: y0 };
  }
  const put = (p, dy = 0) => p && ctx.drawImage(p.cv, Math.round(ax + p.x * s), Math.round(ay + (p.y + dy) * s));

  /** 지형: 칸이 삼만 개라 도장 대신 색마다 모아 바로 찍는다. 칸 바닥에 같은 색을 옅게 깔아 벽과 바닥이 면으로 읽힌다 */
  function ground(b) {
    const w = A.land.cw * s, h = A.land.ch * s, byColor = new Map();
    for (const c of land[0]) {
      const x = ax + c.x * s, y = ay + c.y * s;
      if (x < -w || y < -h || x > W || y > H) continue;
      if (!byColor.has(c.k)) byColor.set(c.k, []);
      byColor.get(c.k).push([x, y, String.fromCharCode(32 + c.g)]);
    }
    b.font = `bold ${Math.min(h * .98, w * 1.85)}px ${FONT}`; b.textAlign = 'center'; b.textBaseline = 'middle';
    for (const [k, list] of byColor) {
      const lit = PAL[k].map(v => Math.min(255, v * 1.18 + 3));
      b.fillStyle = css(lit); b.globalAlpha = .18;
      for (const [x, y] of list) b.fillRect(x, y, w + .5, h + .5);
      b.globalAlpha = 1;
      for (const [x, y, ch] of list) b.fillText(ch, x + w / 2, y + h * .54);
    }
  }

  function build() {
    stamps.clear();
    base = make(W, H);
    const b = base.getContext('2d');
    b.fillStyle = BG; b.fillRect(0, 0, W, H);
    ground(b);
    if ('filter' in b) { b.globalCompositeOperation = 'lighter'; b.globalAlpha = .3; b.filter = `blur(${Math.max(2, 7 * s)}px)`; b.drawImage(base, 0, 0); b.filter = 'none'; }
    // 뒤의 어둠: 보스의 그림자가 서고 세 영웅이 배경에서 떨어져 앞에 선다
    b.globalCompositeOperation = 'source-over'; b.globalAlpha = 1;
    b.setTransform(330 * s, 0, 0, 290 * s, ax + A.w / 2 * s, ay + 470 * s);
    const pool = b.createRadialGradient(0, 0, 0, 0, 0, 1);
    pool.addColorStop(0, 'rgba(2,3,8,.74)'); pool.addColorStop(.62, 'rgba(2,3,8,.5)'); pool.addColorStop(1, 'rgba(2,3,8,0)');
    b.fillStyle = pool; b.fillRect(-1, -1, 2, 2); b.setTransform(1, 0, 0, 1, 0, 0);

    heroImg = hero.map(list => sheet(list, A.hero.cw, A.hero.ch, { glow: .75 }));
    // 보스는 실루엣과 눈만: 뒤의 달빛이 가장자리를 긋는다. 눈이 제목과 영웅 사이에 오게 줄여 내려놓는다
    const body = boss[0].filter(c => c.x > 320 && c.x < 1280);
    const has = new Set(body.map(c => `${c.c},${c.r}`));
    const edge = c => !has.has(`${c.c},${c.r + 1}`) || !has.has(`${c.c - 1},${c.r}`) || !has.has(`${c.c + 1},${c.r}`) || !has.has(`${c.c},${c.r + 2}`);
    // 눈: 머리 둘레의 샛노란 칸
    const eyes = body.filter(c => { const [r, g, bl] = PAL[c.k]; return r > 205 && g > 155 && bl < 130 && c.y < 400 && Math.abs(c.x - A.w / 2) < 150; });
    const mid = eyes.reduce((n, c) => n + c.y, 0) / eyes.length, K = .8, bw = A.boss.cw * K, bh = A.boss.ch * K;
    const moved = c => ({ ...c, x: A.w / 2 + (c.x - A.w / 2) * K, y: 372 + (c.y - mid) * K, from: c });
    bossImg = sheet(body.map(moved), bw, bh, { color: c => { const [r, g, bl] = PAL[c.k], l = (r * 3 + g * 5 + bl) / 9 / 255; return edge(c.from) ? css([70 + l * 90, 100 + l * 110, 140 + l * 90]) : css([15 + l * 34, 22 + l * 46, 36 + l * 58]); } });
    // 눈마다의 빛: 왼눈과 오른눈의 가운데
    const lit = eyes.map(moved), half = lit.reduce((n, c) => n + c.x, 0) / lit.length;
    eyeAt = [lit.filter(c => c.x < half), lit.filter(c => c.x >= half)].filter(e => e.length).map(e => [0, 1].map(i => e.reduce((n, c) => n + (i ? c.y + bh / 2 : c.x + bw / 2), 0) / e.length));
    eyeImg = sheet(eyes.map(moved), bw, bh, { color: () => '#ffd23f', back: false, glow: 1 });

    plant();

    // 가장자리의 어둠과 위아래(제목과 단추가 읽히게)
    shade.width = W; shade.height = H;
    const v = shade.getContext('2d');
    const round = v.createRadialGradient(W / 2, H * .58, Math.min(W, H) * .28, W / 2, H * .55, Math.max(W, H) * .72);
    round.addColorStop(0, 'rgba(3,4,8,0)'); round.addColorStop(1, 'rgba(3,4,8,.74)');
    v.fillStyle = round; v.fillRect(0, 0, W, H);
    const down = v.createLinearGradient(0, 0, 0, H);
    down.addColorStop(0, 'rgba(4,5,10,.82)'); down.addColorStop(.3, 'rgba(4,5,10,.18)'); down.addColorStop(.42, 'rgba(4,5,10,0)');
    down.addColorStop(.76, 'rgba(4,5,10,0)'); down.addColorStop(.93, 'rgba(4,5,10,.82)'); down.addColorStop(1, BG);
    v.fillStyle = down; v.fillRect(0, 0, W, H);
    // 제목 뒤
    v.setTransform(1, 0, 0, .46, W / 2, H * .17);
    const behind = v.createRadialGradient(0, 0, 0, 0, 0, Math.min(W * .62, H * .55));
    behind.addColorStop(0, 'rgba(4,5,10,.72)'); behind.addColorStop(.6, 'rgba(4,5,10,.45)'); behind.addColorStop(1, 'rgba(4,5,10,0)');
    v.fillStyle = behind; v.fillRect(-W, -H, W * 2, H * 2);
    v.setTransform(1, 0, 0, 1, 0, 0);

    // 안개: 옅은 글자가 뭉쳐 흘러간다
    const [fw, fh] = size(10, 16);
    fog = make(W * 1.5, 260 * s);
    const f = fog.getContext('2d'), marks = [126 - 32, 39 - 32, 58 - 32, 46 - 32, 45 - 32];
    for (let y = 0; y < fog.height; y += fh) for (let x = 0; x < fog.width; x += fw) {
      const u = x / s, q = y / s, n = hash(Math.floor(u / 130), Math.floor(q / 60)) * .6 + .4 * Math.sin(u * .013 + q * .03) - Math.abs(q - 130) / 190;
      if (n < .05 || hash(x, y) > n + .25) continue;
      f.globalAlpha = Math.min(.34, n * .42);
      f.drawImage(stamp(marks[(hash(y, x) * marks.length) | 0], 0, fw, fh, '#93a6c8'), x, y);
    }
  }

  // ───────── 움직이는 것 ─────────
  // 풀은 수가 많아, 기울기마다 한 번 구워 둔 글자판 한 장에서 옮겨 찍는다(한 장에서 찍어야 한꺼번에 그려진다)
  // 글자는 넷으로, 색은 열여섯으로, 길이는 6점씩 묶어 판 한 장에 다 들어가게 한다. / | \ !는 같은 획을 기울인 것이다
  const TILT = 13, LEAN = .2;
  let blade = [];
  /** 색 열여섯 개(k-평균) */
  function shades(list) {
    let mid = Array.from({ length: 16 }, (_, i) => list[Math.floor((i + .5) / 16 * list.length)]);
    const near = c => { let n = 0, d = 1e9; for (let i = 0; i < mid.length; i++) { const e = (mid[i][0] - c[0]) ** 2 + (mid[i][1] - c[1]) ** 2 + (mid[i][2] - c[2]) ** 2; if (e < d) { d = e; n = i; } } return n; };
    for (let turn = 0; turn < 6; turn++) {
      const sum = mid.map(() => [0, 0, 0, 0]);
      for (const c of list) { const t = sum[near(c)]; t[0] += c[0]; t[1] += c[1]; t[2] += c[2]; t[3]++; }
      mid = mid.map((m, i) => (sum[i][3] ? [0, 1, 2].map(j => sum[i][j] / sum[i][3]) : m));
    }
    return c => css(mid[near(c)]);
  }
  function plant() {
    const thin = W / dpr < 700 ? 2 : 1, kinds = new Map();
    const lum = c => c[0] * 3 + c[1] * 5 + c[2], shade = shades(grass.map(g => PAL[g.k]).sort((a, b) => lum(a) - lum(b)));
    blade = [];
    for (let i = 0; i < grass.length; i += thin) {
      const g = grass[i], X = ax + g.x * s, Y = ay + g.y * s, step = 6 * Math.max(1, Math.round(s)), len = Math.max(6, Math.round(g.len * s / step) * step); // 큰 화면은 길이를 덜 가른다(판이 커진다)
      if (X < -len || X > W + len || Y < 0 || Y > H + len) continue;
      const ch = String.fromCharCode(32 + g.g), stroke = '/|\\!'.includes(ch);
      const mark = stroke ? '|' : ch === '(' || ch === ')' ? ch : '*', color = shade(PAL[g.k]), key = `${mark}${len}${color}`;
      let kind = kinds.get(key);
      if (!kind) kinds.set(key, kind = { ch: mark, len, color, w: Math.ceil(len * 1.4) + 2, h: Math.ceil(len * 1.25) + 2, at: null });
      const rot = g.rot + (ch === '/' ? .45 : ch === '\\' ? -.45 : 0);
      blade.push({ X, Y, len, kind, rot, p: g.p, wave: g.x * .012, gust: g.x * .006 + g.y * .004 });
    }
    // 한 번에 다 굽는다(찍으면서 구우면 판이 바뀔 때마다 느려진다). 큰 판 하나는 GPU에서 느려 2048칸짜리 여러 장에 나눈다
    const SIDE = 2048, pages = [];
    let x = SIDE, y = SIDE, row = 0;
    for (const k of kinds.values()) k.at = Array.from({ length: TILT }, () => {
      if (x + k.w > SIDE) { x = 0; y += row; row = 0; }
      if (y + k.h > SIDE) { pages.push(make(SIDE, SIDE)); x = 0; y = 0; row = 0; }
      const at = { page: pages[pages.length - 1], x, y }; x += k.w; row = Math.max(row, k.h); return at;
    });
    for (const k of kinds.values()) k.at.forEach((at, i) => {
      const a = at.page.getContext('2d');
      a.textAlign = 'center'; a.textBaseline = 'alphabetic'; a.font = `${k.len * .9}px ${FONT}`; a.fillStyle = k.color;
      a.setTransform(1, 0, 0, 1, at.x + k.w / 2, at.y + k.h - k.len * .3); a.rotate((i - (TILT >> 1)) * LEAN); a.fillText(k.ch, 0, -k.len * .12);
    });
    // 셋 가운데 하나만 흔들리고 나머지는 바탕에 굽는다. 다 흔들면 큰 화면에서 프레임이 떨어진다
    const b = base.getContext('2d');
    for (let i = 0; i < blade.length; i++) if (i % 3) stand(b, blade[i], blade[i].rot);
    blade = blade.filter((_, i) => !(i % 3));
    window.coverStats.blades = `${blade.length} ${kinds.size} ${pages.length}`;
  }
  function stand(to, g, a) {
    const i = Math.max(0, Math.min(TILT - 1, Math.round(a / LEAN) + (TILT >> 1))), k = g.kind, at = k.at[i];
    to.drawImage(at.page, at.x, at.y, k.w, k.h, Math.round(g.X - k.w / 2), Math.round(g.Y - k.h + g.len * .3), k.w, k.h);
  }
  function blades(t) {
    const R = 130 * dpr;
    for (const g of blade) {
      let a = g.rot + Math.sin(t * 2.3 + g.p + g.wave) * .09 + Math.sin(t * .7 - g.gust) * .14;
      if (mouse.on > .02) {
        const dx = g.X - mouse.x, dy = g.Y - g.len * .5 - mouse.y;
        if (dx < R && dx > -R && dy < R && dy > -R) { const d = Math.hypot(dx, dy); if (d < R) a += (dx < 0 ? -1 : 1) * (1 - d / R) * 1.25 * mouse.on; }
      }
      stand(ctx, g, a);
    }
  }

  /** 커서 둘레: 등불처럼 밝아지고 글자가 고쳐 써진다 */
  function lantern(t) {
    if (mouse.on < .02) return;
    const R = 115 * dpr, { cw, ch, cols } = A.land, [w, h] = size(cw, ch);
    const ux = (mouse.x - ax) / s, uy = (mouse.y - ay) / s, ur = R / s;
    const c0 = Math.floor((ux - ur + A.land.ox) / cw), c1 = Math.ceil((ux + ur + A.land.ox) / cw);
    const r0 = Math.floor((A.h - uy - ur + A.land.oy) / ch), r1 = Math.ceil((A.h - uy + ur + A.land.oy) / ch);
    ctx.globalCompositeOperation = 'lighter';
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const cell = landAt[r * cols + c];
      if (!cell || c < 0 || c >= cols) continue;
      const [x, y] = px(cell.x, cell.y), d = Math.hypot(x + w / 2 - mouse.x, y + h / 2 - mouse.y);
      if (d >= R) continue;
      const k = 1 - d / R, turn = hash(c, r + Math.floor(t * 7 + hash(c, r) * 9));
      ctx.globalAlpha = Math.min(1, k * 1.5) * mouse.on;
      ctx.drawImage(stamp(turn < .16 ? 1 + ((turn * 6 * 94) | 0) % 94 : cell.g, turn < .03 ? 0 : cell.k, w, h, turn < .03 ? '#ffd76a' : undefined), x, y);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }

  /** 번짐: 가끔 한 자리의 글자가 지워졌다가 금빛으로 다시 써진다 */
  let smear = null, nextSmear = 3;
  function smears(t) {
    if (!smear && t > nextSmear) { const side = Math.random() < .5; smear = { x: side ? rnd(220, 520) : rnd(1080, 1380), y: rnd(330, 700), r: rnd(55, 90), t }; }
    if (!smear) return;
    const age = t - smear.t;
    if (age > 3.4) { smear = null; nextSmear = t + rnd(3, 7); return; }
    const { cw, ch, cols } = A.land, [w, h] = size(cw, ch), R = smear.r;
    const c0 = Math.floor((smear.x - R + A.land.ox) / cw), c1 = Math.ceil((smear.x + R + A.land.ox) / cw);
    const r0 = Math.floor((A.h - smear.y - R + A.land.oy) / ch), r1 = Math.ceil((A.h - smear.y + R + A.land.oy) / ch);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const cell = landAt[r * cols + c];
      if (!cell) continue;
      const d = Math.hypot(cell.x - smear.x, (cell.y - smear.y) * 1.4) / R, n = hash(c * 3, r * 7);
      if (d + n * .35 > Math.min(1, age / .9)) continue;
      const back = 1.7 + n * 1.3; // 이 칸이 다시 써지는 때
      if (age > back + .25) continue;
      const [x, y] = px(cell.x, cell.y);
      ctx.fillStyle = BG; ctx.fillRect(x, y, w + 1, h + 1);
      if (age > back) ctx.drawImage(stamp(cell.g, 0, w, h, '#ffe39a'), x, y);
      else if (n < .07) ctx.drawImage(stamp(1 + ((n * 1300) | 0) % 94, 0, w, h, '#4a3a66'), x, y);
    }
  }

  function flames(t, dt) {
    ctx.globalCompositeOperation = 'lighter';
    fires.forEach(([fx, fy], i) => {
      const [x, y] = px(fx, fy), k = .8 + .12 * Math.sin(t * 9 + i * 2) + .08 * Math.sin(t * 23 + i * 5) + (still.matches ? 0 : rnd(-.04, .04)), R = 170 * s * k;
      const g = ctx.createRadialGradient(x, y + 10 * s, 0, x, y + 10 * s, R);
      g.addColorStop(0, `rgba(255,140,40,${.34 * k})`); g.addColorStop(.4, `rgba(200,70,20,${.13 * k})`); g.addColorStop(1, 'rgba(120,30,0,0)');
      ctx.fillStyle = g; ctx.fillRect(x - R, y - R, R * 2, R * 2 + 10 * s);
      if (dt && Math.random() < dt * 16) embers.push({ x: fx + rnd(-18, 18), y: fy + rnd(-20, 10), vx: rnd(-10, 14), vy: rnd(-80, -40), age: 0, life: rnd(.8, 2.2), g: ["'", '.', '*', '^', '`'][(Math.random() * 5) | 0].charCodeAt(0) - 32 });
    });
    const [w, h] = size(9, 15);
    for (let i = embers.length - 1; i >= 0; i--) {
      const e = embers[i];
      e.age += dt; e.x += (e.vx + Math.sin(e.age * 5 + i) * 14) * dt; e.y += e.vy * dt;
      if (mouse.on) { const [X, Y] = px(e.x, e.y), dx = X - mouse.x, dy = Y - mouse.y, d = Math.hypot(dx, dy); if (d < 120 * dpr && d > 1) { e.x += dx / d * 90 * dt; e.y += dy / d * 90 * dt; } }
      if (e.age > e.life) { embers.splice(i, 1); continue; }
      const k = e.age / e.life, [X, Y] = px(e.x, e.y);
      ctx.globalAlpha = 1 - k;
      ctx.drawImage(stamp(e.g, 0, w, h, k < .3 ? '#fff0b0' : k < .65 ? '#ffa030' : '#c0401c'), X, Y);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }

  function paint(t, dt) {
    mouse.on += (mouse.want - mouse.on) * Math.min(1, dt * 7);
    ctx.drawImage(base, 0, 0);
    if (!still.matches && !og) smears(t);
    lantern(t);
    blades(t);
    put(bossImg, Math.sin(t * .9) * 4);
    const open = Math.sin(t * .53) > .985 ? .1 : .82 + .18 * Math.sin(t * 2.1);
    ctx.globalCompositeOperation = 'lighter';
    for (const [x, y] of eyeAt) {
      const [X, Y] = px(x, y + Math.sin(t * .9) * 4), R = 34 * s, g = ctx.createRadialGradient(X, Y, 0, X, Y, R);
      g.addColorStop(0, `rgba(255,170,30,${.55 * open})`); g.addColorStop(1, 'rgba(255,80,0,0)');
      ctx.fillStyle = g; ctx.fillRect(X - R, Y - R, R * 2, R * 2);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = open;
    put(eyeImg, Math.sin(t * .9) * 4);
    ctx.globalAlpha = 1;
    // 숨: 0..7..1을 오간다
    const step = Math.floor(t / .14) % (heroImg.length * 2 - 2);
    put(heroImg[step < heroImg.length ? step : heroImg.length * 2 - 2 - step]);
    flames(t, dt);
    for (const [y, speed, from] of [[600, 16, 0], [720, -26, .37]]) {
      const span = fog.width - W, p = ((t * speed * s + from * fog.width) % fog.width + fog.width) % fog.width;
      ctx.drawImage(fog, -p, ay + y * s - fog.height / 2);
      if (p > span) ctx.drawImage(fog, fog.width - p, ay + y * s - fog.height / 2);
    }
  }

  // ───────── 직업 셋의 작은 모습 ─────────
  // 게임에서 영웅을 하나씩 따로 세워 뽑은 것
  function portrait(cv, list) {
    const { cw, ch } = A.solo[0], k = 2;
    const x0 = Math.min(...list.map(c => c.x)), x1 = Math.max(...list.map(c => c.x)) + cw, y0 = Math.min(...list.map(c => c.y)), y1 = Math.max(...list.map(c => c.y)) + ch;
    const x = cv.getContext('2d');
    cv.width = (x1 - x0) * k; cv.height = (y1 - y0) * k;
    for (const c of list) { const q = stamp(c.g, c.k, cw * k, ch * k); x.drawImage(q, (c.x - x0) * k, (c.y - y0) * k); x.drawImage(q, (c.x - x0) * k, (c.y - y0) * k); }
  }

  // ───────── 돌리기 ─────────
  let last = 0, clock = 0, running = false, seen = true;
  const stats = window.coverStats;
  function frame(now) {
    if (!running) return;
    const dt = Math.max(0, Math.min(.05, (now - last) / 1000 || 0)); last = now; clock += dt; // 첫 화면의 때는 play()보다 앞설 수 있다
    const from = performance.now();
    paint(clock, dt);
    stats.frames++; stats.ms += performance.now() - from;
    // 3초 내내 27프레임에 못 미치면 점을 반으로. 1920x1080보다 작게는 줄이지 않는다
    slow = dt > 1 / 27 ? slow + dt : Math.max(0, slow - dt);
    if (slow > 3 && W * H > 2.1e6) { slow = 0; dots = W * H / 2; layout(); }
    requestAnimationFrame(frame);
  }
  function play() {
    const want = seen && !document.hidden && !still.matches && !og;
    if (want && !running) { running = true; last = performance.now(); requestAnimationFrame(frame); }
    if (!want) running = false;
    if (!want && base) paint(1.3, 0);
  }

  async function start() {
    const [l, h, b, g, one] = await Promise.all([cells(A.land), cells(A.hero, true), cells(A.boss, true), inflate(A.grass), Promise.all(A.solo.map(L => cells(L, true)))]);
    land = l; hero = h; boss = b; fires = A.fires;
    landAt = new Array(A.land.cols * A.land.rows);
    for (const c of land[0]) landAt[c.r * A.land.cols + c.c] = c;
    grass = [];
    for (let i = 0; i < g.length; i += 7) grass.push({ x: (g[i] | g[i + 1] << 8) - 100, y: (g[i + 2] | g[i + 3] << 8) - 100, len: g[i + 4], g: '/|\\()!o*.+'.charCodeAt(g[i + 5]) - 32, k: g[i + 6], rot: (hash(i, 3) - .5) * .6, p: hash(i, 7) * 6.28 });
    mouse.want = 0;
    layout();
    for (const cv of document.querySelectorAll('canvas[data-hero]')) portrait(cv, one[Number(cv.dataset.hero)][0].filter(c => Math.abs(c.x - A.w / 2) < 260 && c.y > 250 && c.y < 820)); // 구석의 불티는 뺀다
    document.documentElement.classList.add('drawn');
    let timer = 0, width = scene.parentElement.clientWidth, height = scene.parentElement.clientHeight;
    addEventListener('resize', () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const w = scene.parentElement.clientWidth, h = scene.parentElement.clientHeight;
        // 휴대폰은 훑을 때마다 주소 줄이 접혀 높이만 조금 바뀐다. 그때는 다시 만들지 않는다
        if (w === width && Math.abs(h - height) < 90) return;
        width = w; height = h; layout(); if (!running) paint(1.3, 0);
      }, 150);
    });
    const at = e => { const r = scene.getBoundingClientRect(); mouse.x = (e.clientX - r.left) * dpr; mouse.y = (e.clientY - r.top) * dpr; mouse.want = still.matches ? 0 : 1; };
    const hero0 = scene.parentElement;
    hero0.addEventListener('pointermove', at, { passive: true });
    hero0.addEventListener('pointerdown', at, { passive: true });
    hero0.addEventListener('pointerleave', () => { mouse.want = 0; });
    hero0.addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') mouse.want = 0; });
    const shown = new Map();
    const watch = new IntersectionObserver(es => { for (const e of es) shown.set(e.target, e.isIntersecting); seen = [...shown.values()].some(Boolean); play(); });
    watch.observe(document.querySelector('.cover'));
    document.addEventListener('visibilitychange', play);
    still.addEventListener('change', play);
    play();
    window.coverReady = true;
  }
  if (window.DecompressionStream) start();
})();
