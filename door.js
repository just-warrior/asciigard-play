// site-src/door.mjs가 만든다. 손으로 고치지 않는다
(() => {
'use strict';
// 다음 막으로 가는 링크: 만들기와 읽기(docs/decisions/0014의 1, 2절). 1막의 끝과 비석, 기다림의 쪽(door.html), 2막이 함께 쓴다.
// 꼴은 `<문>#<막>.<열쇠 43자>.<싣는 것>.<확인값 6자>`이고, 이름 없는 링크에는 싣는 것이 없다: `<문>#<막>.<열쇠>.<확인값>`.
// 한번 나간 링크는 고칠 수 없다: 문의 주소, 꼴, 확인값의 셈을 바꾸면 나간 링크가 모두 끊긴다(tests/act-link.test.ts가 글자까지 지킨다).
const DOOR = 'https://just-warrior.github.io/asciigard-play/door.html';
const CARRIED_V = 1;
/** '#' 뒤의 상한(글자). 1막의 모든 것을 담아도 이것의 10분의 1쯤이다 */
const MAX_LINK = 4000;
/** 따라가는 것. 플레이어의 이름과 별명은 싣지 않는다(4막의 비밀). id는 카드의 길이면 목숨의 것(Life.id), 원래 길이면 저장의 것이다. records는 저장의 story.records와 같은 모양이다 */
/** 받지 못한 까닭. none: 링크 없이 문만 열었다. broken: 잘렸거나 고쳤다. long: 우리가 만든 것일 수 없게 길다. newer: 더 새 파일이 만든 것이라 읽을 수 없다 */
/** carried가 null이면 이름 없는 링크다 */
const isObj = (v         )                               => typeof v === 'object' && v !== null && !Array.isArray(v);
const isWords = (v         )                => Array.isArray(v) && v.every(s => typeof s === 'string');
const isRecords = (v         )                          => isObj(v) && Object.values(v).every(r => isObj(r) && isWords(r.carved) && typeof r.on === 'string');
// btoa와 TextEncoder는 이 폴더(언어에 있는 것만 쓴다)의 형식에 없어 손으로 적는다
const SIX = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
/** UTF-8로 적은 글을 base64url로 */
function pack(text        )         {
  const bytes = encodeURIComponent(text).replace(/%(..)/g, (_, hex        ) => String.fromCharCode(parseInt(hex, 16)));
  let out = '', bits = 0, held = 0;
  for (let i = 0; i < bytes.length; i++) { held = (held << 8 | bytes.charCodeAt(i)) & 0xffff; for (bits += 8; bits >= 6;) out += SIX[held >> (bits -= 6) & 63]; }
  return bits ? out + SIX[held << (6 - bits) & 63] : out;
}
/** UTF-8이 아니면 던진다 */
function unpack(text        )         {
  let out = '', bits = 0, held = 0;
  for (const c of text) { held = (held << 6 | SIX.indexOf(c)) & 0xffff; if ((bits += 6) >= 8) out += `%${(held >> (bits -= 8) & 255).toString(16).padStart(2, '0')}`; }
  return decodeURIComponent(out);
}
/** 확인값: FNV-1a 32비트를 36진수 여섯 자(36⁶ = 2176782336)로. 잘린 것을 알아낼 뿐 고친 것을 막지 못한다. 누르는 순간 주소가 있어야 해서 기다리는 셈(crypto.subtle)을 쓰지 않는다.
 * 영문자와 숫자만이라, 메신저가 주소 끝의 '-'나 '_'를 떼어 내도 다치지 않는다 */
function checkOf(body        )         {
  let h = 0x811c9dc5;
  for (let i = 0; i < body.length; i++) h = Math.imul(h ^ body.charCodeAt(i), 0x01000193);
  return ((h >>> 0) % 2176782336).toString(36).padStart(6, '0');
}
/** 아는 칸만 읽는다. 없는 칸은 빈 값이다. 모르는 이름과 기록, 너무 큰 금화를 거르는 것은 받는 막이 한다 */
function readCarried(text        )                               {
  let o         ;
  try { o = JSON.parse(unpack(text)); } catch { return 'broken'; }
  if (!isObj(o) || !Number.isSafeInteger(o.v) || (o.v          ) < 1) return 'broken';
  const { id, found = [], carved = [], worn = [], records = {}, gold = 0 } = o;
  if (typeof id !== 'string' || !id || !isWords(found) || !isWords(carved) || !isWords(worn) || !isRecords(records) || !Number.isSafeInteger(gold) || (gold          ) < 0) return (o.v          ) > CARRIED_V ? 'newer' : 'broken';
  return { v: CARRIED_V, id, found, carved, worn, records: Object.fromEntries(Object.entries(records).map(([boss, { carved, on }]) => [boss, { carved, on }])), gold: gold           };
}
/** carried가 null이면 이름 없는 링크(방장이 친구에게 주는 것) */
function makeActLink(act        , key        , carried                )         {
  const body = [act, key, ...(carried ? [pack(JSON.stringify(carried))] : [])].join('.');
  return `${DOOR}#${body}.${checkOf(body)}`;
}
/** 주소 전체, '#'부터, '#' 뒤만, 어느 것이든 받는다. 던지지 않는다 */
function readActLink(text        )          {
  const at = text.indexOf('#'), link = (at >= 0 ? text.slice(at + 1) : /^\s*[a-z]+:\/\//i.test(text) ? '' : text).trim();
  if (!link) return { ok: false, why: 'none' };
  if (link.length > MAX_LINK) return { ok: false, why: 'long' };
  const [, body, act, key, load, check] = /^(([1-9]\d?)\.([\w-]{43})(?:\.([\w-]+))?)\.([0-9a-z]{6})$/.exec(link) ?? [];
  if (body === undefined || checkOf(body) !== check) return { ok: false, why: 'broken' };
  const carried = load === undefined ? null : readCarried(load);
  return typeof carried === 'string' ? { ok: false, why: carried } : { ok: true, act: +act, key, carried };
}
const NAMES = {"bif":{"ko":"꼬마 비프","en":"Little Bif"},"jorn":{"ko":"요른","en":"Jorn"},"marta":{"ko":"마르타","en":"Marta"},"nora":{"ko":"노라","en":"Nora"},"tine":{"ko":"티네","en":"Tine"}};
const RECORDS = {"grumbach":{"king":{"ko":"하르겐의 마지막 왕 그룸바크","en":"Grumbach, last king of Hargen"},"gatekeeper":{"ko":"하르겐의 문지기 그룸바크","en":"Grumbach, gatekeeper of Hargen"}}};
// ───────── 문 (site-src/door-page.js) ─────────
// 덩어리(door-2.bin)의 꼴: 새로 뽑은 iv 12바이트, 그 뒤에 AES-256-GCM(gzip(2막의 html)). 확인 16바이트는 끝에 붙는다
const ACT = 2;
const SLOT = '<script type="application/json" id="carried"></script>';

/** 열쇠가 다르거나 덩어리가 상했으면 던진다 */
async function unlock(bin, key) {
  const raw = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const k = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  const zipped = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bin.slice(0, 12) }, k, bin.slice(12));
  return new Uint8Array(await new Response(new Blob([zipped]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}
/** 링크에 실린 JSON 글 그대로. 이름 없는 링크면 null이다. readActLink가 ok인 링크에만 쓴다.
 * readActLink의 carried는 모르는 칸을 버려, 새길 때 쓰면 나중에 늘어난 칸을 잃는다 */
function loadOf(text) {
  const part = text.slice(text.indexOf('#') + 1).trim().split('.');
  return part.length === 4 ? unpack(part[2]) : null;
}
/** 실린 것을 2막의 빈 칸에 적는다. '<'를 바꿔 두어 칸을 빠져나가지 못한다. 실은 것이 없으면 파일은 그대로다 */
function engrave(html, load) {
  if (load === null) return html;
  const json = load.replace(/</g, '\\u003c');
  const done = new TextDecoder().decode(html).replace(SLOT, () => SLOT.replace('></', () => `>${json}</`));
  return new TextEncoder().encode(done);
}

const WORDS = {
  ko: {
    tab: '산길의 문 | Asciigard (아스키가르드)', other: 'English', home: '← 처음으로',
    loading: ['문을 살피는 중', '잠시만 기다리세요.'],
    wait: ['아직 길이 눈에 덮였다', '산길 너머의 2막은 아직 만드는 중입니다. 2막이 나오면 같은 링크가 열립니다. 이 주소를 간직해 두세요.'],
    open: ['길이 열렸다', '내려받은 asciigard-2.html을 더블클릭해 여세요. PC의 Chrome이나 Edge에서 합니다.'],
    none: ['링크 없이 문 앞에 섰습니다', '이 문은 1막을 끝까지 한 사람의 링크로 열립니다. 1막 마을의 이름비에서 산길의 링크를 받아 그 주소를 여세요.'],
    broken: ['링크가 잘렸습니다', '주소의 일부가 빠지거나 바뀌었습니다. 1막 마을의 이름비에서 다시 받아 처음부터 끝까지 붙여 넣으세요.'],
    long: ['링크가 너무 깁니다', '1막이 만든 링크가 이렇게 길 수는 없습니다. 다른 글이 함께 붙었는지 보고, 1막 마을의 이름비에서 다시 받으세요.'],
    newer: ['더 새 버전의 링크입니다', '이 문은 아직 읽지 못합니다. 잠시 뒤 새로 고치고, 그래도 안 되면 1막 마을의 이름비에서 다시 받으세요.'],
    wrong: ['열쇠가 맞지 않습니다', '이 링크로는 길이 열리지 않습니다. 새로 고쳐 보고, 그래도 안 되면 1막 마을의 이름비에서 다시 받으세요.'],
    failed: ['길을 불러오지 못했습니다', '인터넷 연결을 확인하고 새로 고치세요. 링크는 그대로 쓸 수 있습니다.'],
    carried: '실려 온 것', bare: '실려 온 것이 없는 링크입니다. 2막을 빈손으로 시작합니다.',
    names: '되찾은 이름', records: '기록', gold: '금화', nothing: '아직 없음', get: '2막 내려받기',
  },
  en: {
    tab: 'The mountain door | Asciigard', other: '한국어', home: '← Home',
    loading: ['Looking at the door', 'One moment.'],
    wait: ['The path is still under snow', 'Act 2, beyond the mountain path, is still being made. When it is out, this same link will open it. Keep this address.'],
    open: ['The path is open', 'Double-click the downloaded asciigard-2.html. It runs in desktop Chrome or Edge. In-game text is Korean only for now.'],
    none: ['You came to the door without a link', 'This door opens with the link of someone who finished Act 1. Get the mountain path link at the stone in the Act 1 village and open that address.'],
    broken: ['The link is cut off', 'Part of the address is missing or changed. Get it again at the stone in the Act 1 village and paste all of it.'],
    long: ['The link is too long', 'Act 1 never makes a link this long. Check that no other text came along, and get it again at the stone in the Act 1 village.'],
    newer: ['This link is from a newer version', 'This door cannot read it yet. Reload in a little while, and if that fails, get it again at the stone in the Act 1 village.'],
    wrong: ['The key does not fit', 'This link does not open the path. Try reloading, and if that fails, get it again at the stone in the Act 1 village.'],
    failed: ['Could not load the path', 'Check your connection and reload. Your link still works.'],
    carried: 'What you carry', bare: 'This link carries nothing. You start Act 2 empty-handed.',
    names: 'Names won back', records: 'Records', gold: 'Gold', nothing: 'none yet', get: 'Download Act 2',
  },
};
/** 실려 온 것을 [이름표, 말] 줄로. 모르는 이름과 기록은 빼고 센다 */
function rows(carried, lang) {
  const w = WORDS[lang];
  const names = [...new Set(carried.found)].filter(id => Object.hasOwn(NAMES, id)).map(id => NAMES[id][lang]);
  const records = Object.entries(carried.records).filter(([boss, r]) => Object.hasOwn(RECORDS, boss) && Object.hasOwn(RECORDS[boss], r.on)).map(([boss, r]) => RECORDS[boss][r.on][lang]);
  return [[w.names, names.join(', ') || w.nothing], [w.records, records.join(', ') || w.nothing], [w.gold, carried.gold.toLocaleString(lang)]];
}

if (typeof document === 'undefined') { globalThis.DOOR_TEST = { readActLink, unlock, loadOf, engrave, rows, WORDS }; return; }

const el = id => document.getElementById(id);
const link = readActLink(location.href);
let state = !link.ok ? link.why : link.act === ACT ? 'loading' : 'newer';
let lang = /^ko\b/i.test(navigator.language) ? 'ko' : 'en';

function draw() {
  const w = WORDS[lang], [title, say] = w[state];
  document.documentElement.lang = lang;
  document.title = w.tab;
  el('lang').textContent = w.other;
  el('home').textContent = w.home;
  el('door').dataset.state = state;
  el('title').textContent = title;
  el('say').textContent = say;
  el('get').textContent = w.get;
  el('get').hidden = state !== 'open';
  const has = link.ok && ['loading', 'wait', 'open', 'failed'].includes(state);
  el('carried').hidden = !has;
  if (!has) return;
  el('carried-title').textContent = w.carried;
  el('bare').textContent = w.bare;
  el('bare').hidden = !!link.carried;
  el('rows').replaceChildren(...(link.carried ? rows(link.carried, lang) : []).flatMap(([k, v]) => ['dt', 'dd'].map((tag, i) => Object.assign(document.createElement(tag), { textContent: i ? v : k }))));
}

async function look() {
  try {
    const res = await fetch(`door-${ACT}.bin`, { cache: 'no-cache' });
    if (res.status === 404) return 'wait';
    if (!res.ok) return 'failed';
    const bin = new Uint8Array(await res.arrayBuffer());
    let html;
    try { html = await unlock(bin, link.key); } catch { return 'wrong'; }
    el('get').href = URL.createObjectURL(new Blob([engrave(html, loadOf(location.href))], { type: 'text/html' }));
    return 'open';
  } catch { return 'failed'; }
}

el('lang').addEventListener('click', () => { lang = lang === 'ko' ? 'en' : 'ko'; draw(); });
// 같은 창에 다른 링크를 붙여 넣으면 '#'만 바뀌어 쪽이 다시 안 열린다
addEventListener('hashchange', () => location.reload());
draw();
if (state === 'loading') look().then(s => { state = s; draw(); });
})();
