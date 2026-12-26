// 도감의 그림과 고르기. 그림은 게임에서 읽은 글자 격자(dex-*.js)를 캔버스에 찍은 것이다
'use strict';
(() => {
  // 고른 언어를 게임, 안내서, 막의 링크 쪽과 함께 쓰는 자리에 적는다: 언어 단추를 눌렀거나 ?lang=으로 왔을 때
  const keepLang = lang => { try { localStorage.setItem('asciigard.lang', lang); } catch { /* 저장이 막힌 브라우저 */ } };
  const asked = /[?&]lang=(ko|en)(?=&|$)/.exec(location.search)?.[1];
  if (asked) keepLang(asked);
  for (const a of document.querySelectorAll('a.lang, a.other')) a.addEventListener('click', () => keepLang(a.lang));
  const FONT = '"Cascadia Mono",Consolas,Menlo,"DejaVu Sans Mono",monospace';
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  document.documentElement.classList.add('js');

  // ───────── 고르기와 거르기 (그림이 없어도 움직인다) ─────────
  const sections = [...document.querySelectorAll('.klass')], picks = [...document.querySelectorAll('[data-pick]')];
  function choose(scroll) {
    if (!picks.length) return;
    const found = sections.find(s => s.id === location.hash.slice(1)) ?? sections[0];
    for (const s of sections) s.classList.toggle('chosen', s === found);
    for (const a of picks) a.setAttribute('aria-current', String(a.dataset.pick === found.id));
    if (scroll && location.hash.slice(1) === found.id) found.scrollIntoView({ behavior: still.matches ? 'auto' : 'smooth' });
  }
  addEventListener('hashchange', () => choose(true));
  choose(true);

  const entries = [...document.querySelectorAll('.entry')], search = document.querySelector('#q');
  const count = document.querySelector('.count'), none = document.querySelector('.none'), active = {};
  function filter() {
    const q = (search?.value ?? '').trim().toLowerCase();
    let shown = 0;
    for (const e of entries) {
      const ok = Object.entries(active).every(([kind, v]) => {
        if (!v) return true;
        // 옷과 장신구(all)는 어느 직업이나 입는다
        const own = e.dataset[kind].split(' ');
        return own.includes(v) || own.includes('all');
      }) && (!q || e.textContent.toLowerCase().includes(q));
      e.hidden = !ok;
      if (ok) shown++;
    }
    if (count) count.textContent = count.dataset.count.replace('{n}', shown);
    if (none) none.hidden = shown > 0;
  }
  for (const b of document.querySelectorAll('button[data-filter]')) b.addEventListener('click', () => {
    active[b.dataset.filter] = b.dataset.value;
    for (const other of b.parentElement.children) other.setAttribute('aria-pressed', String(other === b));
    filter();
  });
  search?.addEventListener('input', filter);

  // ───────── 그림 ─────────
  if (!window.DecompressionStream) return;
  async function inflate(b64) {
    const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  }
  const sets = new Map();
  /** 한 벌의 장들: 장마다 [x, y, 글자, 색]. 장은 앞 장과 XOR로 담겨 있다 */
  function load(key) {
    if (!sets.has(key)) sets.set(key, (async () => {
      const [file, id] = key.split(':'), data = window[file], L = data.sets[id], n = L.cols * L.rows, frames = [];
      let prev = null;
      for (const f of L.f) {
        const d = await inflate(f);
        if (prev) for (let i = 0; i < d.length; i++) d[i] ^= prev[i];
        prev = d;
        const list = [];
        for (let r = 0; r < L.rows; r++) for (let c = 0; c < L.cols; c++) {
          const i = r * L.cols + c;
          if (d[i]) list.push([c * L.cw - ((r + L.par) & 1) * (L.cw >> 1), (L.rows - 1 - r) * L.ch, d[i], d[n + i], L.name && d[2 * n + i]]);
        }
        frames.push(list);
      }
      const colors = [null, ...(L.pal ?? data.pal).match(/.{6}/g).map(h => `#${h}`)];
      return { frames, colors, legend: L.name && L, cw: L.cw, ch: L.ch, w: L.cols * L.cw + (L.cw >> 1), h: L.rows * L.ch };
    })());
    return sets.get(key);
  }
  function bake(set, frame, k) {
    const page = Object.assign(document.createElement('canvas'), { width: Math.ceil(set.w * k), height: Math.ceil(set.h * k) }), p = page.getContext('2d');
    const { cw, ch } = set;
    p.font = `bold ${Math.min(ch * .98, cw * 1.85) * k}px ${FONT}`; p.textAlign = 'center'; p.textBaseline = 'middle';
    for (const [x, y, g, c] of set.frames[frame]) {
      p.fillStyle = set.colors[c];
      const text = String.fromCharCode(32 + g), X = (x + (cw >> 1) + cw / 2) * k, Y = (y + ch * .54) * k;
      p.fillText(text, X, Y); p.fillText(text, X + k / 4, Y);
    }
    if (set.legend) bloom(page, set, frame, k);
    return page;
  }

  // ───────── 전설 무기 ─────────
  /** 게임처럼 빛 칸의 둘레가 번진다: 작은 판에 빛 칸만 칠해 늘려 얹는다(ctx.filter가 없는 브라우저도 같다) */
  function bloom(page, set, frame, k) {
    const p = page.getContext('2d');
    for (const [shrink, strength] of [[5, .5], [14, .55]]) {
      const small = Object.assign(document.createElement('canvas'), { width: Math.ceil(page.width / shrink), height: Math.ceil(page.height / shrink) }), q = small.getContext('2d');
      for (const [x, y, , c, hot] of set.frames[frame]) if (hot) { q.fillStyle = set.colors[c]; q.fillRect((x + (set.cw >> 1)) * k / shrink, y * k / shrink, set.cw * k / shrink, set.ch * k / shrink); }
      p.save(); p.globalCompositeOperation = 'lighter'; p.globalAlpha = strength; p.imageSmoothingQuality = 'high';
      p.drawImage(small, 0, 0, small.width * shrink, small.height * shrink); p.restore();
    }
  }
  const fr = v => v - Math.floor(v);
  /** 제 이름이 손에서 끝으로 흘러 오르고 끝에 불티가 선다(src/view/grade-fx.ts의 drawWeapon과 같은 식) */
  const flows = new WeakMap(); // 그림판 → 칸의 수 n, 막내 칸의 차례 k, 그 칸이 난 때 t
  /** 무기의 길이에 겹치지 않고 들어가는 만큼의 칸(grade-fx.ts의 slots와 같은 규칙) */
  function slots(key, dx, dy, s, wide, cap, clock) {
    const len = Math.hypot(dx, dy), apart = .8 * Math.min((wide ? .9 : .55) * s * len / (Math.abs(dx) || 1e-9), s * len / (Math.abs(dy) || 1e-9));
    const room = 1.05 * len / (apart || 1), was = flows.get(key), fit = v => Math.max(1, Math.min(cap, Math.floor(v)));
    const n = !was ? fit(room) : room >= was.n + 1.15 ? fit(room - .15) : room < was.n - .15 ? fit(room + .15) : Math.min(was.n, cap);
    let now = was;
    if (!now || clock < now.t || (clock - now.t) * .45 > 1) { const at = Math.floor(clock * .45 * n); now = { n, k: at, t: at / (.45 * n) }; }
    const born = Math.floor((clock - now.t) * .45 * now.n + 1e-9);
    now.k += born; now.t += born / (.45 * now.n);
    if (now.n !== n) { now.t = clock - (clock - now.t) * now.n / n; now.n = n; }
    flows.set(key, now);
    return { n, k: now.k, u: (clock - now.t) * .45 };
  }
  function inscribe(x, set, frame, k, name, clock) {
    const L = set.legend, letters = [...name].filter(c => c !== ' ');
    const [bx, by, tx, ty] = L.name[frame], [sx, sy, ssize] = L.spark, s = L.size * k;
    x.save(); x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
    // 칸마다 제 글자를 들고 흐르고, 읽는 차례는 왼쪽에서 오른쪽(가파르게 선 무기는 위에서 아래)이다
    const at = slots(x, (tx - bx) * k, (ty - by) * k, s, letters.some(c => c.charCodeAt(0) >= 0x2e80), Math.min(4, Math.max(3, letters.length)), clock);
    const n = at.n, ring = letters.length + 1, step = (tx - bx) + .8 * (ty - by) >= 0 ? -1 : 1;
    for (let j = 0; j < n; j++) {
      const u = at.u + j / n, ch = letters[((step * (at.k - j)) % ring + ring) % ring], v = .05 + u * 1.05;
      if (ch === undefined) continue;
      const X = (bx + (tx - bx) * v) * k, Y = (by + (ty - by) * v) * k;
      x.globalAlpha = Math.max(0, Math.min(1, 5 * u, 5 * (1 - u)));
      x.font = `900 ${s * (ch.charCodeAt(0) >= 0x2e80 ? .9 : .85)}px ${FONT}`;
      x.strokeStyle = '#000'; x.lineWidth = s * .2; x.shadowBlur = 0; x.strokeText(ch, X, Y);
      x.shadowColor = L.c; x.shadowBlur = s * .35; x.fillStyle = L.c; x.fillText(ch, X, Y); x.shadowBlur = 0; x.fillText(ch, X, Y);
    }
    x.shadowColor = L.sc; x.shadowBlur = ssize * k * .3; x.fillStyle = L.sc; x.font = `bold ${ssize * k}px ${FONT}`;
    for (let i = 0; i < 4; i++) {
      const u = fr(clock * 1.3 + i * .27);
      x.globalAlpha = (1 - u) * .9;
      x.fillText(i % 2 ? '*' : "'", (tx + Math.sin(i * 2.4 + clock * 2) * sx) * k, (ty - u * sy) * k);
    }
    x.restore();
  }

  // 모드: still 그대로, spin 저절로 돈다, turn 돌고 끌면 손으로, breathe 숨 쉰다, hover 가리키면 돈다, foe 숨 쉬고 가리키면 공격
  const PERIOD = { spin: 700, turn: 700, hover: 550, breathe: 450, foe: 450 };
  const figures = [];
  class Figure {
    constructor(cv) {
      this.cv = cv; this.mode = cv.dataset.mode; this.key = cv.dataset.art;
      this.home = Number(cv.dataset.start ?? 0); this.frame = this.home; this.seen = false; this.on = false; this.held = false; this.due = 0; this.baked = new Map();
    }
    async paint() {
      if (!this.seen) return;
      const key = this.key, set = await load(key);
      if (key !== this.key) return;
      const count = set.frames.length, frame = this.mode === 'foe' && this.on ? count - 1 : this.frame % (this.mode === 'foe' ? count - 1 : count);
      const k = Math.min(2, Math.max(1, (this.cv.clientHeight * devicePixelRatio) / set.h));
      const id = `${key},${frame},${k.toFixed(2)}`;
      if (!this.baked.has(id)) this.baked.set(id, bake(set, frame, k));
      const page = this.baked.get(id), x = this.cv.getContext('2d');
      if (this.cv.width !== page.width || this.cv.height !== page.height) { this.cv.width = page.width; this.cv.height = page.height; }
      else x.clearRect(0, 0, page.width, page.height);
      x.drawImage(page, 0, 0);
      this.legend = !!set.legend;
      // 움직임을 줄인 화면에서는 흐르지 않고 한 자리에 적혀 있다
      if (set.legend) inscribe(x, set, frame, k, this.cv.dataset.name ?? this.cv.getAttribute('aria-label'), still.matches ? .3 : performance.now() / 1000);
    }
    moving() {
      if (!this.seen || still.matches || this.held) return false;
      if (this.mode === 'hover') return this.on;
      if (this.mode === 'foe') return !this.on;
      return this.mode in PERIOD;
    }
    point(on) {
      if (this.on === on) return;
      this.on = on;
      if (this.mode === 'hover' && !on) this.frame = this.home;
      this.due = performance.now() + PERIOD.hover;
      if (this.mode === 'hover' && on && !still.matches) this.frame = this.home + 1;
      this.paint();
    }
  }

  const watch = new IntersectionObserver(es => {
    for (const e of es) {
      const f = e.target.figure;
      f.seen = e.isIntersecting;
      f.paint();
    }
  }, { rootMargin: '200px' });

  for (const cv of document.querySelectorAll('canvas[data-art]')) {
    const f = new Figure(cv);
    cv.figure = f;
    figures.push(f);
    watch.observe(cv);
    // 고르는 칸의 그림은 칸(링크)을 가리키면 움직인다
    const spot = cv.closest('[data-pick]') ?? cv;
    if (f.mode === 'hover' || f.mode === 'foe') {
      spot.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') f.point(true); });
      spot.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') f.point(false); });
      cv.addEventListener('focus', () => f.point(true));
      cv.addEventListener('blur', () => f.point(false));
      if (spot === cv) cv.addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') f.point(!f.on); });
    }
    if (f.mode === 'turn') {
      // 옆으로 끌면 돌아간다. 한 번 끈 뒤에는 저절로 돌지 않는다
      let from = null;
      cv.addEventListener('pointerdown', e => { from = e.clientX; f.held = true; cv.setPointerCapture(e.pointerId); });
      cv.addEventListener('pointermove', e => {
        if (from === null || Math.abs(e.clientX - from) < 36) return;
        f.frame = (f.frame + (e.clientX > from ? 1 : 5)) % 6; from = e.clientX; f.paint();
      });
      for (const type of ['pointerup', 'pointercancel']) cv.addEventListener(type, () => { from = null; });
      const buttons = [...cv.parentElement.querySelectorAll('button[data-hand]')];
      for (const b of buttons) b.addEventListener('click', () => {
        f.key = b.dataset.hand;
        for (const other of buttons) other.setAttribute('aria-pressed', String(other === b));
        f.paint();
      });
    }
  }

  // 이름은 그림이 돌지 않아도 흐른다
  setInterval(() => {
    if (document.hidden || still.matches) return;
    for (const f of figures) if (f.legend && f.seen) f.paint();
  }, 66);
  setInterval(() => {
    if (document.hidden) return;
    const now = performance.now();
    for (const f of figures) {
      if (!f.moving() || now < f.due) continue;
      f.due = now + PERIOD[f.mode];
      f.frame++;
      f.paint();
    }
  }, 100);
  window.dexReady = true;
})();
