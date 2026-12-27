// Which language is this text? Used for the read-aloud voice, line breaks, hyphens and Word files.
const SCRIPTS = {
  th: /[\u0E00-\u0E7F]/g, lo: /[\u0E80-\u0EFF]/g, km: /[\u1780-\u17FF]/g, my: /[\u1000-\u109F]/g,
  kana: /[\u3040-\u30FF]/g, han: /[\u3400-\u9FFF]/g, ko: /[\uAC00-\uD7AF]/g,
  cyr: /[\u0400-\u04FF]/g, el: /[\u0370-\u03FF]/g, he: /[\u0590-\u05FF]/g, arab: /[\u0600-\u06FF]/g,
  deva: /[\u0900-\u097F]/g, bn: /[\u0980-\u09FF]/g, pa: /[\u0A00-\u0A7F]/g, gu: /[\u0A80-\u0AFF]/g, ta: /[\u0B80-\u0BFF]/g,
  te: /[\u0C00-\u0C7F]/g, kn: /[\u0C80-\u0CFF]/g, ml: /[\u0D00-\u0D7F]/g, si: /[\u0D80-\u0DFF]/g,
  ka: /[\u10A0-\u10FF]/g, hy: /[\u0530-\u058F]/g, latin: /[A-Za-z\u00C0-\u024F\u1E00-\u1EFF]/g,
};
const FAMILY = {
  cyr: ['ru', 'uk', 'be', 'bg', 'sr', 'mk', 'kk', 'mn'], arab: ['ar', 'fa', 'ur'], deva: ['hi', 'mr', 'ne'], han: ['zh', 'ja'],
  latin: ['en', 'es', 'pt', 'fr', 'it', 'ca', 'gl', 'eu', 'de', 'nl', 'af', 'sv', 'da', 'no', 'nb', 'nn', 'is', 'fi', 'et', 'lv', 'lt', 'pl', 'cs', 'sk', 'hr', 'sl', 'hu', 'ro', 'sq', 'tr', 'az', 'uz', 'vi', 'id', 'ms', 'tl', 'fil', 'sw', 'la', 'eo'],
};
// very common little words
const COMMON = {
  en: 'the and of to was that he she his her had with you for not', es: 'el la que los las una por con para se no su del pero está', pt: 'que não uma os com para se ele ela do da em um mas você',
  fr: 'le les des une est dans que qui pas elle il pour sur avec je', it: 'il che di non una per della sono con gli si era più lei ma', ca: 'els amb una que per va és seva però dels', de: 'der die und das ist nicht sie ich ein mit den zu es war auf',
  nl: 'de het een van en dat niet ze hij was met zijn op ik haar', sv: 'och att det som en på är inte han hon var jag med för den', da: 'og at det en på er ikke han hun var jeg med af til den', nb: 'og at det en på er ikke han hun var jeg med av til hadde',
  fi: 'ja on ei hän se että oli mutta kun hänen niin mitä ole kuin', et: 'ja ei on ta see et oli ma aga kui mis nii', pl: 'się nie na to jest że jak ale był była do co tak jego', cs: 'se že na to je ale jsem byl bylo jak když ona není by', sk: 'sa že na to je ale som bol bolo ako keď nie by',
  hr: 'je se da na što nije ali kao bio sam ona bilo', hu: 'az hogy nem és egy volt meg csak ez már mint is', ro: 'și că nu este în la pe cu mai era din sa lui', tr: 'bir ve bu da için çok ne ama gibi daha o değil onun',
  id: 'yang dan di itu dengan tidak dari ini untuk aku dia ke ada akan', ms: 'yang dan di itu dengan tidak dari ini untuk saya dia ke ialah awak', vi: 'và của là không có một người cho đã tôi anh cô được trong', tl: 'ang ng sa na mga at ay hindi ko siya ito', sw: 'na ya wa kwa ni katika za hii yake',
};
const WORD_LANG = new Map();
for (const [l, ws] of Object.entries(COMMON)) for (const w of ws.split(' ')) WORD_LANG.set(w, [...(WORD_LANG.get(w) || []), l]);
const count = (t, re) => (t.match(re) || []).length;
const base = tag => (tag || '').toLowerCase().split(/[-_]/)[0];

function topScript(t) {
  let best = '', n = 0;
  for (const [k, re] of Object.entries(SCRIPTS)) { const c = count(t, re) * (k === 'latin' ? 0.35 : 1); if (c > n) { n = c; best = k; } } // a few letters say more than a Latin word
  return best;
}
function fromScript(s, t, hint) {
  const h = base(hint);
  if (s === 'kana') return 'ja';
  if (s === 'han') return count(t, SCRIPTS.kana) > count(t, SCRIPTS.han) * 0.05 || h === 'ja' ? 'ja' : count(t, /[這個們說來時為對後過還開見長無會發]/g) > count(t, /[这个们说来时为对后过还开见长无会发]/g) ? 'zh-TW' : 'zh-CN';
  if (FAMILY[s]?.includes(h) && s !== 'latin') return h;
  if (s === 'cyr') return /[іїєґ]/i.test(t) ? (/ў/i.test(t) ? 'be' : 'uk') : /[ђћљњџј]/i.test(t) ? 'sr' : /[әұқғң]/i.test(t) ? 'kk' : /[өү]/i.test(t) ? 'mn' : count(t, /ъ/gi) > t.length * 0.006 && !/[ыэ]/i.test(t) ? 'bg' : 'ru';
  if (s === 'arab') return /[ٹڈڑے]/.test(t) ? 'ur' : /[پچژگ]/.test(t) ? 'fa' : 'ar';
  if (s === 'deva') return /ळ|आहे/.test(t) ? 'mr' : 'hi';
  return s;
}
export function detectLang(text, hint = '') {
  const t = text.length > 24000 ? text.slice(0, 12000) + text.slice(text.length >> 1, (text.length >> 1) + 12000) : text;
  const s = topScript(t), h = base(hint);
  if (!s) return h || 'en';
  if (s !== 'latin') return fromScript(s, t, hint);
  const score = {};
  let words = 0;
  for (const w of t.toLowerCase().match(/[a-z\u00C0-\u024F\u1E00-\u1EFF]+/g) || []) { words++; for (const l of WORD_LANG.get(w) || []) score[l] = (score[l] || 0) + 1; }
  const [best] = Object.entries(score).sort((a, b) => b[1] - a[1] || (b[0] === h) - (a[0] === h));
  if (best && words > 40 && best[1] > words * 0.08 && best[1] > (score[h] || 0) * 1.15) return best[0];
  return FAMILY.latin.includes(h) ? h : best && words > 8 ? best[0] : 'en';
}
// language of a short piece inside a book ("ใช้ iPhone ทุกวัน" stays Thai; an English line in a Thai book is English)
export function pieceLang(text, bookLang) {
  if (SCRIPTS.th.test(text)) { SCRIPTS.th.lastIndex = 0; return 'th'; }
  const s = topScript(text), b = base(bookLang);
  if (!s) return bookLang;
  if (s === 'latin') return FAMILY.latin.includes(b) ? bookLang : 'en';
  if (s === 'han' && (b === 'zh' || b === 'ja')) return bookLang;
  if (FAMILY[s]?.includes(b)) return bookLang;
  return fromScript(s, text, bookLang);
}
export const isRTL = lang => /^(ar|fa|ur|he)/.test(lang || '');
export function langName(lang) { try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(base(lang)); } catch { return base(lang).toUpperCase(); } }
export const sameLang = (a, b) => { const x = base(a), y = base(b); return x === y || ['no nb nn', 'tl fil', 'id ms'].some(g => g.split(' ').includes(x) && g.split(' ').includes(y)); };

/* ---------- old text files that don't say how they were saved ---------- */
const share = (t, re) => count(t, re) / Math.max(1, count(t, /[^\x00-\x7F]/g));
const OLD = [
  ['windows-874', t => { const marks = count(t, /[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/g), ok = count(t, /[\u0E01-\u0E2E\u0E31\u0E34-\u0E39\u0E47-\u0E4C][\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/g); return share(t, SCRIPTS.th) * (marks > 3 ? Math.max(0, 1 - 4 * (1 - ok / marks)) : 0.3) * Math.min(1, share(t, /[านรอกเงมยลวดท่้ัี]/g) / 0.5); }],
  ['gb18030', t => share(t, /[的一是不了在人有我他这中大来上个到说们为子和你地出道也时得就那要下以会自着去之过家对可她里后小么心多天而能好都然没起还看]/g) / 0.33],
  ['big5', t => share(t, /[的一是不了在人有我他這中大來上個到說們為子和你地出道也時得就那要下以會自著去之過家對可她裡後小麼心多天而能好都然沒起還看]/g) / 0.33],
  ['shift_jis', t => share(t, /[\u3041-\u3093]/g) / 0.4],
  ['euc-jp', t => share(t, /[\u3041-\u3093]/g) / 0.4],
  ['euc-kr', t => share(t, /[이다는을의에가고하지은를어나도그아로한기사서니게있]/g) / 0.33],
  ['windows-1251', t => share(t, /[оеаинтсрвлкм]/g) / 0.62 * alphabet(t, SCRIPTS.cyr)],
  ['koi8-r', t => share(t, /[оеаинтсрвлкм]/g) / 0.62 * alphabet(t, SCRIPTS.cyr)],
  ['windows-1253', t => share(t, /[αοιετσνηυρςάέίόή]/g) / 0.68 * alphabet(t, SCRIPTS.el)],
  ['windows-1255', t => share(t, /[יוהלארתבמש]/g) / 0.62 * alphabet(t, SCRIPTS.he)],
  ['windows-1256', t => share(t, /[اليونمرتبهع]/g) / 0.62 * alphabet(t, SCRIPTS.arab)],
  ['windows-1250', t => (share(t, /[ąęłżźśćńěščřžůťďőűăţşáéíóöüý„”“–—…’]/gi) > 0.9 ? 0.6 + Math.min(0.2, share(t, /[ąęłżśćńěščřžůőű]/g) / 4) : 0) * light(t)],
  ['windows-1254', t => (share(t, /[ıİğĞşŞçÇöÖüÜâ“”‘’–—…]/g) > 0.95 ? 0.6 + Math.min(0.25, share(t, /[ığş]/g) / 2) : 0) * light(t)],
  ['windows-1252', t => (share(t, /[à-öø-üß¿¡«»“”‘’–—…ÉÀÇÊÓÚÁÍÑÄÖÜœŒ°ºª\u00A0]/g) > 0.9 ? 0.7 : 0.05) * light(t)],
];
// a whole text in another alphabet: nearly all its letters, and no capitals in the middle of words
const alphabet = (t, re) => share(t, re) ** 2 * Math.min(1, count(t, re) / (1 + count(t, /[A-Za-z]/g))) * Math.max(0, 1 - 8 * share(t, /\p{Ll}\p{Lu}/gu));
const light = t => (count(t, /[^\x00-\x7F]/g) < t.length * 0.22 ? 1 : 0); // European text is mostly plain letters
export function decodeText(buf) {
  const b = new Uint8Array(buf), dec = (enc, x = b) => new TextDecoder(enc).decode(x);
  if (b[0] === 0xFF && b[1] === 0xFE) return dec('utf-16le');
  if (b[0] === 0xFE && b[1] === 0xFF) return dec('utf-16be');
  const head = b.subarray(0, 4000); let even = 0, odd = 0;
  for (let i = 0; i < head.length; i++) if (!head[i]) { if (i % 2) odd++; else even++; }
  if (odd + even > head.length * 0.02) return dec(odd > even ? 'utf-16le' : 'utf-16be');
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b).replace(/^\uFEFF/, ''); } catch { /* not UTF-8 */ }
  let cut = Math.min(b.length, 60000); while (cut < b.length && b[cut - 1] !== 10) cut++; // never split a two-byte letter
  const part = b.subarray(0, cut);
  const utf = dec('utf-8', part); // UTF-8 with a damaged byte or two is still UTF-8
  if (count(utf, /\uFFFD/g) < count(utf, /[^\x00-\x7F]/g) * 0.02) return dec('utf-8').replace(/^\uFEFF/, '');
  let best = 'windows-1252', top = 0;
  for (const [enc, score] of OLD) {
    let t; try { t = dec(enc, part); } catch { continue; }
    const s = Math.min(1, score(t)) * Math.max(0, 1 - 20 * share(t, /[\uFFFD\u0080-\u009F\uE000-\uF8FF]/g));
    if (s > top + 1e-6) { top = s; best = enc; }
  }
  return dec(best);
}
