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
const NAMES = {"bif":{"ko":"꼬마 비프","en":"Little Bif"},"jorn":{"ko":"요른","en":"Jorn"},"judit":{"ko":"유디트","en":"Judit"},"marta":{"ko":"마르타","en":"Marta"},"nora":{"ko":"노라","en":"Nora"},"tine":{"ko":"티네","en":"Tine"}};
const RECORDS = {"grumbach":{"king":{"ko":"하르겐의 마지막 왕 그룸바크","en":"Grumbach, last king of Hargen"},"gatekeeper":{"ko":"하르겐의 문지기 그룸바크","en":"Grumbach, gatekeeper of Hargen"}}};
// ───────── 문 (site-src/door-page.js) ─────────
// 덩어리(door-<막>.bin)의 꼴: 새로 뽑은 iv 12바이트, 그 뒤에 AES-256-GCM(gzip(그 막의 html)). 확인 16바이트는 끝에 붙는다
// 문이 아는 막. 덩어리가 아직 없으면(404) 그 막은 '만드는 중'으로 보인다
const ACTS = [2, 3];
// 웹에서 바로 하는 쪽(door-<막>.html)이 있는 막. 없는 막은 파일로 받기만 있다
const WEB = [2, 3];
const SLOT = '<script type="application/json" id="carried"></script>';
// 언어를 적어 두는 자리. 게임, 홈페이지, 안내서가 함께 쓴다
const LANG = 'asciigard.lang';
const storage = () => { try { return localStorage; } catch { return null; } };
/** 언어를 고르는 차례: 주소의 ?lang=(고른 것으로 적는다), 적힌 것, 하던 캐릭터가 있으면 한국어, 브라우저의 말 */
function langOf(search, store, language) {
  const asked = /[?&]lang=(ko|en)(?=&|$)/.exec(search ?? '')?.[1];
  if (asked) { keepLang(store, asked); return asked; }
  try {
    const kept = store.getItem(LANG);
    if (kept === 'ko' || kept === 'en') return kept;
    for (let i = 0; i < store.length; i++) if (/^asciigard\.(a\d+\.)?(hero\.|life(\.bak)?$)/.test(store.key(i))) return 'ko';
  } catch { /* 저장이 막혔으면 브라우저의 말만 본다 */ }
  return /^ko\b/i.test(language) ? 'ko' : 'en';
}
function keepLang(store, lang) {
  try { store.setItem(LANG, lang); } catch { /* 적지 못하면 이번 쪽에서만 바뀐다 */ }
}

// 웹에서 연 쪽이 마지막 링크를 적어 두는 자리. 새로 고침과 즐겨찾기는 이것으로 연다
const keptAt = act => `asciigard.door.${act}`;
/** 웹에서 여는 쪽이 무엇으로 열지 고른다. hash는 '#<링크>', '#join=<코드>&<링크>', '#join=<코드>' 또는 ''이고, 앞 막에서 방째로 넘어온 것은 join 대신 host(방장)나 with(손님)다(as로 돌려준다). kept는 적어 둔 것.
 * 실린 것이 있는 링크가 적어 둔 것을 덮고, 이름 없는 링크는 적어 둔 것이 없을 때만 쓴다. keep은 새로 적을 것(없으면 null) */
function pick(hash, kept, act) {
  const [, way, code = '', first] = /^(?:(join|host|with)=([^&]*)&?)?(.*)$/.exec(hash.replace(/^#/, '')), as = way && way !== 'join' ? { as: way } : {};
  const here = readActLink('#' + first), old = readActLink(kept ?? '');
  const mine = here.ok && here.act === act, had = old.ok && old.act === act;
  if (mine && (here.carried || !had)) return { link: '#' + first, code, keep: '#' + first, ...as };
  if (had) return { link: kept, code, keep: null, ...as };
  // 방 링크(#join=)에 막의 링크가 없거나 잘려 있으면 방 링크가 잘린 것이다
  const cut = /^#?(join|host|with)=/.test(hash) && (here.why === 'none' || here.why === 'broken');
  return { why: here.ok ? 'none' : cut ? 'room' : here.why };
}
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

// 말은 막마다 다르다. act가 null이면 링크를 읽지 못해 막을 모른다. 공개 페이지라 뒤의 막의 이름, 사람, 보스는 적지 않는다
const WORDS = {
  ko: act => {
    const from = `${act === 3 ? 2 : 1}막 마을의 비석`, stone = '링크를 받은 마을의 비석';
    const again = `새로 고쳐 보세요. 그래도 안 되면 링크를 보낸 사람에게 다시 받으세요. 직접 ${act === 3 ? 2 : 1}막을 했으면 ${from}에서 다시 받아도 됩니다.`;
    return {
      tab: `${act ? `${act}막` : '다음 막'} 시작하기 | Asciigard (아스키가르드)`, other: 'English', home: '← 처음으로',
      loading: ['링크를 확인하는 중', '잠시만 기다리세요.'],
      wait: act === 3 ? ['3막은 아직 없습니다', '3막은 아직 만드는 중입니다. 다 만들면 같은 링크로 할 수 있습니다. 이 주소를 저장해 두세요.']
        : ['2막은 아직 없습니다', '2막은 아직 만드는 중입니다. 다 만들면 같은 링크로 할 수 있습니다. 이 주소를 저장해 두세요.'],
      open: [`${act}막을 할 수 있습니다`, `내려받은 asciigard-${act}.html을 더블클릭해 여세요. PC의 Chrome이나 Edge에서 합니다.`],
      none: ['링크가 필요합니다', '한 막의 마지막 보스를 잡으면 다음 막으로 가는 링크를 받습니다. 그 막의 마을에 있는 비석에서 링크를 받아 여세요.'],
      broken: ['링크가 잘렸습니다', `주소의 일부가 빠지거나 바뀌었습니다. 링크를 준 사람에게 다시 받거나 ${stone}에서 다시 받아, 처음부터 끝까지 붙여 넣으세요.`],
      long: ['링크가 너무 깁니다', `주소 뒤에 다른 글이 붙었는지 확인하세요. 그래도 안 되면 ${stone}에서 다시 받으세요.`],
      newer: ['더 새 버전의 링크입니다', `잠시 뒤에 이 페이지를 새로 고치세요. 그래도 안 되면 ${stone}에서 다시 받으세요.`],
      wrong: ['이 링크로는 열 수 없습니다', again],
      failed: ['게임을 불러오지 못했습니다', '인터넷 연결을 확인하고 새로 고치세요. 링크는 그대로 쓸 수 있습니다.'],
      carried: '가져온 것', bare: `이 링크에는 이름, 기록, 금화가 없습니다. ${act}막을 처음부터 시작합니다.`,
      names: '되찾은 이름', records: '기록', gold: '금화', nothing: '아직 없음', get: `${act}막 내려받기`,
      more: n => `그 밖에 ${n}개`, count: n => `${n}개`,
      old: ['브라우저가 오래됐습니다', '아이폰은 iOS 16.4부터 됩니다. 브라우저를 새 것으로 바꾼 뒤 이 주소를 다시 여세요.'],
      openWeb: '버튼을 누르면 이 브라우저에서 바로 시작합니다.', play: '여기서 바로 하기', file: '파일로 받기',
      filenote: `파일은 내려받은 asciigard-${act}.html을 더블클릭해 여세요. PC의 Chrome이나 Edge에서 합니다. 파일과 웹은 저장이 따로입니다.`,
      run: {
        opening: '게임을 여는 중', door: '링크 확인하는 페이지로', none: '링크가 없습니다. 마을의 비석에서 받은 링크로 여세요.',
        broken: '링크가 잘렸습니다. 보낸 사람에게 다시 받으세요.', long: '링크가 너무 깁니다. 보낸 사람에게 다시 받으세요.',
        newer: '더 새 버전의 링크입니다. 잠시 뒤 새로 고치세요.', wait: `${act}막은 아직 만드는 중입니다. 이 주소를 저장해 두세요.`,
        failed: '불러오지 못했습니다. 인터넷 연결을 확인하고 새로 고치세요.',
        wrong: `이 링크로는 열 수 없습니다. ${again}`,
        room: '방 링크가 잘렸습니다. 방을 연 친구에게 전체 링크를 다시 받으세요.',
        old: '브라우저가 오래됐습니다. 아이폰은 iOS 16.4부터 됩니다.',
      },
    };
  },
  en: act => {
    const from = `stone in the Act ${act === 3 ? 2 : 1} village`, stone = 'stone in the village where you got the link';
    const again = `Reload the page. If that fails, ask the person who sent the link to send it again. If you played Act ${act === 3 ? 2 : 1} yourself, you can also get it again at the ${from}.`;
    return {
      tab: `Start ${act ? `Act ${act}` : 'the next act'} | Asciigard`, other: '한국어', home: '← Home',
      loading: ['Checking your link', 'One moment.'],
      wait: act === 3 ? ['Act 3 is not out yet', 'Act 3 is still being made. When it is out, you can play it with this same link. Save this address.']
        : ['Act 2 is not out yet', 'Act 2 is still being made. When it is out, you can play it with this same link. Save this address.'],
      open: [`Act ${act} is ready to play`, `Double-click the downloaded asciigard-${act}.html. It runs in desktop Chrome or Edge.`],
      none: ['You need a link', 'When you beat the last boss of an act, you get a link to the next one. Get it at the stone in the village of that act and open it.'],
      broken: ['The link is cut off', `Part of the address is missing or changed. Ask the person who sent it, or get it again at the ${stone}. Then paste all of it.`],
      long: ['The link is too long', `Check that no other text is attached to the address. If that is not it, get the link again at the ${stone}.`],
      newer: ['This link is from a newer version', `Reload this page in a little while. If that fails, get the link again at the ${stone}.`],
      wrong: ['This link does not work', again],
      failed: ['Could not load the game', 'Check your connection and reload. Your link still works.'],
      carried: 'What you bring', bare: `This link has no names, records or gold. You start Act ${act} from the beginning.`,
      names: 'Names found', records: 'Records', gold: 'Gold', nothing: 'none yet', get: `Download Act ${act}`,
      more: n => `and ${n} more`, count: n => `${n}`,
      old: ['Your browser is too old', 'iPhones need iOS 16.4 or later. Update the browser and open this address again.'],
      openWeb: 'Press the button and the game starts in this browser.', play: 'Play here', file: 'Download the file',
      filenote: `For the file, double-click the downloaded asciigard-${act}.html. It runs in desktop Chrome or Edge. The file and the web keep separate saves.`,
      run: {
        opening: 'Opening the game', door: 'Check the link', none: 'There is no link. Open the link you got at the village stone.',
        broken: 'The link is cut off. Ask the person who sent it.', long: 'The link is too long. Ask the person who sent it.',
        newer: 'This link is from a newer version. Reload in a little while.', wait: `Act ${act} is still being made. Save this address.`,
        failed: 'Could not load. Check your connection and reload.',
        wrong: `This link does not work. ${again}`,
        room: 'The room link is cut off. Ask the friend who opened the room to send the whole link again.',
        old: 'Your browser is too old. iPhones need iOS 16.4 or later.',
      },
    };
  },
};
/** 실려 온 것을 [이름표, 말] 줄로. 이 페이지가 모르는 이름과 기록은 수만 말한다 */
function rows(carried, lang) {
  const w = WORDS[lang](null);
  const found = [...new Set(carried.found)], names = found.filter(id => Object.hasOwn(NAMES, id)).map(id => NAMES[id][lang]);
  const all = Object.entries(carried.records), records = all.filter(([boss, r]) => Object.hasOwn(RECORDS, boss) && Object.hasOwn(RECORDS[boss], r.on)).map(([boss, r]) => RECORDS[boss][r.on][lang]);
  const list = (known, total) => [...known, ...(total > known.length ? [(known.length ? w.more : w.count)(total - known.length)] : [])].join(', ') || w.nothing;
  return [[w.names, list(names, found.length)], [w.records, list(records, all.length)], [w.gold, carried.gold.toLocaleString(lang)]];
}

if (typeof document === 'undefined') { globalThis.DOOR_TEST = { langOf, readActLink, unlock, loadOf, engrave, rows, pick, WORDS }; return; }

/** door-<막>.html: 덩어리를 풀어 이 쪽에 써 넣는다. 써 넣은 뒤에는 이 쪽이 게임이다. 이 쪽에는 CSP가 없다(남아서 게임의 스크립트를 막는다) */
async function run(act) {
  const el = id => document.getElementById(id);
  let lang = langOf(location.search, storage(), navigator.language), shown = 'opening';
  const say = key => {
    const words = WORDS[lang](act);
    shown = key;
    document.documentElement.lang = lang;
    document.title = lang === 'ko' ? 'Asciigard (아스키가르드)' : 'Asciigard';
    el('lang').textContent = words.other;
    el('door').textContent = words.run.door;
    el('say').textContent = words.run[key];
  };
  el('lang').addEventListener('click', () => { lang = lang === 'ko' ? 'en' : 'ko'; keepLang(storage(), lang); say(shown); });
  say(shown);
  let kept = null;
  try { kept = localStorage.getItem(keptAt(act)); } catch { /* 저장이 막혔으면 주소의 링크만 있다 */ }
  const got = pick(location.hash, kept, act);
  if (got.why) return say(got.why);
  el('door').href = `door.html${got.link}`;
  try {
    const res = await fetch(`door-${act}.bin`, { cache: 'no-cache' });
    if (res.status === 404) return say('wait');
    if (!res.ok) return say('failed');
    if (typeof DecompressionStream === 'undefined') return say('old');
    const bin = new Uint8Array(await res.arrayBuffer());
    let html;
    try { html = await unlock(bin, readActLink(got.link).key); } catch { return say('wrong'); }
    const game = new TextDecoder().decode(engrave(html, loadOf(got.link)));
    let saved = !got.keep;
    if (got.keep) try { localStorage.setItem(keptAt(act), got.keep); saved = true; } catch { /* 적지 못하면 주소를 그대로 둔다: 새로 고침이 된다 */ }
    if (saved) history.replaceState(null, '', `${location.pathname}${location.search}${got.code ? `#${got.as ?? 'join'}=${got.code}` : ''}`);
    document.open(); document.write(game); document.close();
  } catch { say('failed'); }
}
const opener = Number(document.body?.dataset?.act) || 0;
if (opener) { run(opener); return; }

const el = id => document.getElementById(id);
const link = readActLink(location.href);
const act = link.ok && ACTS.includes(link.act) ? link.act : null;
let state = !link.ok ? link.why : act ? 'loading' : 'newer';
let lang = langOf(location.search, storage(), navigator.language);

function draw() {
  const w = WORDS[lang](act), [title, say] = w[state];
  document.documentElement.lang = lang;
  document.title = w.tab;
  el('lang').textContent = w.other;
  el('home').textContent = w.home;
  el('home').href = lang === 'ko' ? './' : 'en/';
  el('door').dataset.state = state;
  el('title').textContent = title;
  const web = state === 'open' && WEB.includes(act), phone = typeof matchMedia === 'function' && matchMedia('(hover: none) and (pointer: coarse)').matches;
  el('say').textContent = web ? w.openWeb : say;
  el('play').textContent = w.play;
  el('play').hidden = !web;
  if (web) el('play').href = `door-${act}.html${location.href.slice(location.href.indexOf('#'))}`;
  // 웹에서 할 수 있으면 파일은 곁의 길이다. 폰은 내려받은 파일을 열 수 없어 숨긴다
  el('get').textContent = web ? w.file : w.get;
  el('get').className = web ? 'btn small' : 'btn go';
  el('filenote').textContent = w.filenote;
  el('filenote').hidden = !web || phone;
  if (act) el('get').download = `asciigard-${act}.html`;
  el('get').hidden = state !== 'open' || (web && phone);
  const has = !!act && ['loading', 'wait', 'open', 'failed', 'old'].includes(state);
  el('carried').hidden = !has;
  if (!has) return;
  el('carried-title').textContent = w.carried;
  el('bare').textContent = w.bare;
  el('bare').hidden = !!link.carried;
  el('rows').replaceChildren(...(link.carried ? rows(link.carried, lang) : []).flatMap(([k, v]) => ['dt', 'dd'].map((tag, i) => Object.assign(document.createElement(tag), { textContent: i ? v : k }))));
}

async function look() {
  try {
    const res = await fetch(`door-${act}.bin`, { cache: 'no-cache' });
    if (res.status === 404) return 'wait';
    if (!res.ok) return 'failed';
    // 없으면 풀 수 없다. 열쇠가 틀린 것으로 말하지 않는다
    if (typeof DecompressionStream === 'undefined') return 'old';
    const bin = new Uint8Array(await res.arrayBuffer());
    let html;
    try { html = await unlock(bin, link.key); } catch { return 'wrong'; }
    el('get').href = URL.createObjectURL(new Blob([engrave(html, loadOf(location.href))], { type: 'text/html' }));
    return 'open';
  } catch { return 'failed'; }
}

el('lang').addEventListener('click', () => { lang = lang === 'ko' ? 'en' : 'ko'; keepLang(storage(), lang); draw(); });
// 같은 창에 다른 링크를 붙여 넣으면 '#'만 바뀌어 쪽이 다시 안 열린다
addEventListener('hashchange', () => location.reload());
draw();
if (state === 'loading') look().then(s => { state = s; draw(); });
})();
