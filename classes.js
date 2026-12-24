// 직업 소개의 도는 모습: 게임에서 뽑은 글자 격자(heroes.js)를 방향마다 한 장씩 찍는다
'use strict';
(() => {
  const A = window.HEROES, FONT = '"Cascadia Mono",Consolas,Menlo,"DejaVu Sans Mono",monospace';
  const PAL = [null, ...A.pal.match(/.{6}/g).map(h => `#${h}`)];
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const K = 2; // 그림의 점 하나를 캔버스 두 칸으로(화면에서 줄여 보인다)

  async function inflate(b64) {
    const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  }
  /** 한 벌(무기 하나)의 장들: 장마다 [x, y, 글자, 색] */
  async function frames(L) {
    const n = L.cols * L.rows, out = [];
    let prev = null;
    for (const f of L.f) {
      const d = await inflate(f);
      if (prev) for (let i = 0; i < d.length; i++) d[i] ^= prev[i];
      prev = d;
      const list = [];
      for (let r = 0; r < L.rows; r++) for (let c = 0; c < L.cols; c++) {
        const i = r * L.cols + c;
        if (d[i]) list.push([c * L.cw - L.ox - ((r + L.par) & 1) * (L.cw >> 1), A.h - (r * L.ch - L.oy) - L.ch, d[i], d[n + i]]);
      }
      out.push(list);
    }
    return { list: out, cw: L.cw, ch: L.ch };
  }

  async function figure(cv, index) {
    const hands = await Promise.all([frames(A.sets[index * 2]), frames(A.sets[index * 2 + 1])]);
    // 무기마다 모든 방향이 들어가는 틀 하나: 돌려도 영웅이 안 튄다
    const { cw, ch } = hands[0];
    const boxes = hands.map(hd => {
      const all = hd.list.flat(), xs = all.map(c => c[0]), ys = all.map(c => c[1]), x0 = Math.min(...xs), y0 = Math.min(...ys);
      return { x0, y0, w: Math.max(...xs) + cw - x0, h: Math.max(...ys) + ch - y0 };
    });
    const x = cv.getContext('2d'), baked = new Map();
    function bake(hand, turn) {
      const { x0, y0, w, h } = boxes[hand];
      const page = Object.assign(document.createElement('canvas'), { width: w * K, height: h * K }), p = page.getContext('2d');
      p.font = `bold ${Math.min(ch * .98, cw * 1.85) * K}px ${FONT}`; p.textAlign = 'center'; p.textBaseline = 'middle';
      for (const [cx, cy, g, k] of hands[hand].list[turn]) {
        p.fillStyle = PAL[k];
        const text = String.fromCharCode(32 + g), X = (cx - x0 + cw / 2) * K, Y = (cy - y0 + ch * .54) * K;
        p.fillText(text, X, Y); p.fillText(text, X + .5, Y);
      }
      return page;
    }
    let hand = 0, turn = 0;
    const paint = () => {
      const key = `${hand},${turn}`;
      if (!baked.has(key)) baked.set(key, bake(hand, turn));
      const page = baked.get(key);
      if (cv.width !== page.width || cv.height !== page.height) { cv.width = page.width; cv.height = page.height; }
      else x.clearRect(0, 0, cv.width, cv.height);
      x.drawImage(page, 0, 0);
    };
    const step = by => { const n = hands[hand].list.length; turn = ((turn + by) % n + n) % n; paint(); };
    paint();

    // 옆으로 끌면 돌아간다. 한 번 끈 뒤에는 저절로 돌지 않는다
    let from = null, held = false;
    cv.addEventListener('pointerdown', e => { from = e.clientX; held = true; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', e => { if (from === null || Math.abs(e.clientX - from) < 36) return; step(e.clientX > from ? 1 : -1); from = e.clientX; });
    for (const type of ['pointerup', 'pointercancel']) cv.addEventListener(type, () => { from = null; });
    const buttons = [...cv.parentElement.querySelectorAll('button[data-hand]')];
    for (const b of buttons) b.addEventListener('click', () => {
      hand = Number(b.dataset.hand);
      for (const other of buttons) other.setAttribute('aria-pressed', String(other === b));
      paint();
    });
    let seen = false;
    new IntersectionObserver(es => { seen = es.at(-1).isIntersecting; }).observe(cv);
    setInterval(() => { if (seen && !held && !still.matches && !document.hidden) step(1); }, 700);
  }

  if (window.DecompressionStream) {
    Promise.all([...document.querySelectorAll('canvas[data-turn]')].map(cv => figure(cv, Number(cv.dataset.turn)))).then(() => { window.classesReady = true; });
  }
})();
