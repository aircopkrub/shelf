// Turns the pages of a PDF into flowing text with chapters, so it can be read, listened to and highlighted like any other book.
// A PDF only knows where letters sit on the paper: lines, paragraphs and chapters are worked out from positions and sizes.
import { openPdfDoc, pdfjs } from './pdfview.js';
import { findHeadings, isHeading } from './chapters.js';

export const PDF_TEXT_V = 1;
const NO_SPACE = /[\u0E00-\u0EFF\u1000-\u109F\u1780-\u17FF\u3000-\u9FFF\uFF00-\uFFEF]/;

// Older Thai fonts keep shifted vowels and tone marks at private codes; put the real letters back.
const PUA = { '\uF700': 'ฐ', '\uF70F': 'ญ', '\uF710': '\u0E31', '\uF711': '\u0E4D', '\uF712': '\u0E47' };
'\u0E34\u0E35\u0E36\u0E37'.split('').forEach((c, i) => { PUA[String.fromCharCode(0xF701 + i)] = c; });
for (const at of [0xF705, 0xF70A, 0xF713]) '\u0E48\u0E49\u0E4A\u0E4B\u0E4C'.split('').forEach((c, i) => { PUA[String.fromCharCode(at + i)] = c; });
'\u0E38\u0E39\u0E3A'.split('').forEach((c, i) => { PUA[String.fromCharCode(0xF718 + i)] = c; });
export const tidy = s => s.replace(/[\uF700-\uF71A]/g, c => PUA[c] || c)
  .replace(/[\u0000-\u0008\u000B-\u001F\u00AD\uFFFE\uFFFF]/g, '').replace(/ﬁ/g, 'fi').replace(/ﬂ/g, 'fl').replace(/ﬀ/g, 'ff').replace(/ﬃ/g, 'ffi').replace(/ﬄ/g, 'ffl')
  .replace(/\s+(?=[\u0E31\u0E33-\u0E3A\u0E47-\u0E4E])/g, '')                              // a space before a vowel mark is never real
  .replace(/\u0E4D([\u0E48-\u0E4B]?)\s*\u0E32/g, '$1\u0E33').replace(/([\u0E48-\u0E4B])\u0E4D\s*\u0E32/g, '$1\u0E33') // น + ํ + ้ + า → น้ำ
  .replace(/\s+/g, ' ');

const LEADER = /(?:\.{4,}|…{2,}|(?:\s\.){3,})\s*[\p{Nd}ivxlc]+$/iu; // a line of a printed contents page
const median = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1] || 0; };

async function linesOf(page, lib) {
  const vp = page.getViewport({ scale: 1 }), { items } = await page.getTextContent();
  const lines = []; let cur = null;
  for (const it of items) {
    if (it.str === undefined) continue;
    const m = lib.Util.transform(vp.transform, it.transform), size = Math.hypot(m[2], m[3]) || it.height, x = m[4], y = m[5];
    if (Math.abs(m[1]) > Math.abs(m[0])) continue; // sideways text: watermarks, margins
    if (!it.str.trim()) { if (cur && it.str) cur.space = true; continue; }
    const same = cur && Math.abs(y - cur.y) < Math.max(size, cur.size) * 0.45 && x > cur.x1 - cur.size * 2.5;
    if (!same) { cur = { s: '', x, x1: x, y, size, big: 0, space: false }; lines.push(cur); }
    const gap = x - cur.x1;
    if (cur.s && !/\s$/.test(cur.s) && (cur.space || gap > size * 0.22)) cur.s += ' ';
    cur.space = false;
    cur.s += it.str; cur.x1 = Math.max(cur.x1, x + it.width);
    if (it.str.trim().length > cur.big) { cur.big = it.str.trim().length; cur.size = size; cur.y = Math.abs(y - cur.y) < 2 ? cur.y : y; }
  }
  for (const l of lines) { l.open = l.space || /\s$/.test(l.s); l.s = tidy(l.s).trim(); }
  return { w: vp.width, h: vp.height, lines: lines.filter(l => l.s) };
}

// running titles and page numbers
function dropFurniture(pages) {
  const key = l => l.s.replace(/\p{Nd}+/gu, '#').replace(/\s+/g, '').toLowerCase(), seen = new Map();
  const edge = p => p.lines.filter(l => l.y < p.h * 0.13 || l.y > p.h * 0.88);
  for (const p of pages) for (const k of new Set(edge(p).map(key))) seen.set(k, (seen.get(k) || 0) + 1);
  const often = Math.max(3, pages.length * 0.12);
  const number = /^[\s\-–—|~·.•(\[]*(?:(?:page|หน้า|หน้าที่|p\.)\s*)?(?:\p{Nd}{1,4}|[ivxlc]{1,7})(?:\s*(?:\/|of|จาก)\s*\p{Nd}{1,4})?[\s\-–—|~·.•)\]]*$/iu;
  for (const p of pages) {
    const drop = new Set(edge(p).filter(l => number.test(l.s) || (seen.get(key(l)) >= often && !isHeading(l.s))));
    p.lines = p.lines.filter(l => !drop.has(l));
  }
}

function paragraphs(pages) {
  const sizes = new Map(), gaps = [];
  for (const p of pages) {
    p.lines.forEach((l, i) => {
      const k = Math.round(l.size * 2) / 2; sizes.set(k, (sizes.get(k) || 0) + l.s.length);
      const d = i ? l.y - p.lines[i - 1].y : 0; if (d > 0 && d < l.size * 3.5) gaps.push(d);
    });
  }
  const body = [...sizes].sort((a, b) => b[1] - a[1])[0]?.[0] || 12, step = median(gaps) || body * 1.5;
  const out = []; let last = null, lastPage = null;
  pages.forEach((p, n) => {
    const text = p.lines.filter(l => Math.abs(l.size - body) < body * 0.12 && l.s.length > 12);
    // edges of the text column; odd and even pages can sit differently
    const xs = text.map(l => l.x).sort((a, b) => a - b), left = xs[Math.floor(xs.length * 0.2)] ?? 0, right = Math.max(0, ...text.map(l => l.x1)), width = Math.max(1, right - left);
    p.lines.forEach((l, i) => {
      const prev = i ? p.lines[i - 1] : null, big = l.size > body * 1.12, small = l.size < body * 0.86;
      const mid = Math.abs((l.x + l.x1) / 2 - (left + right) / 2) < width * 0.04 && l.x > left + width * 0.08;
      const indent = l.x > left + body * 0.75 && !mid;
      const full = last && last.end > lastPage.right - lastPage.width * 0.16 && !last.mid; // the line before ran to the edge
      const fresh = !last || LEADER.test(last.t) || LEADER.test(l.s) || big !== last.big || small !== last.small || mid !== last.mid || (big && Math.abs(l.size - last.size) > 1) || indent || !full || (prev && (l.y - prev.y > step * 1.45 || l.y < prev.y - body))
        || (isHeading(l.s) && l.s.length < 60 && l.x1 < right - width * 0.2);
      const joined = last && !fresh ? true : last && prev && big && last.big && Math.abs(l.size - last.size) < 1 && l.y - prev.y < l.size * 2 && !isHeading(l.s) && !isHeading(last.t) && !LEADER.test(last.t);
      if (!joined) { last = { t: l.s, page: n + 1, y: l.y, size: l.size, big, small, mid }; out.push(last); }
      else if (/[A-Za-zÀ-ÿа-я][-‐]$/.test(last.t) && /^\p{Ll}/u.test(l.s)) last.t = last.t.slice(0, -1) + l.s;
      else last.t += (!last.open && !last.t.endsWith('ๆ') && NO_SPACE.test(last.t.at(-1)) && NO_SPACE.test(l.s[0]) ? '' : ' ') + l.s;
      last.end = l.x1; last.open = l.open; lastPage = { right, width };
    });
  });
  return { paras: out, body };
}

async function outlineOf(doc) {
  const flat = [];
  const walk = async (items, level) => {
    for (const it of items || []) {
      let page = 0, y = null;
      try {
        const dest = typeof it.dest === 'string' ? await doc.getDestination(it.dest) : it.dest;
        if (dest) { page = (typeof dest[0] === 'number' ? dest[0] : await doc.getPageIndex(dest[0])) + 1; y = dest[1]?.name === 'XYZ' ? dest[3] : /FitB?H/.test(dest[1]?.name) ? dest[2] : null; }
      } catch { /* a broken link in the file */ }
      const label = tidy(it.title || '').trim();
      if (page && label) flat.push({ label, page, y, level });
      if (level < 2) await walk(it.items, level + 1);
    }
  };
  await walk(await doc.getOutline().catch(() => null), 0);
  const top = flat.filter(e => e.level === 0);
  if (top.length === 1 && flat.length > 2) { flat.splice(flat.indexOf(top[0]), 1); flat.forEach(e => { e.level--; }); } // everything hangs under the book's own name
  return flat.sort((a, b) => a.page - b.page || 0);
}

// Some files (iPhones make them) lose Thai letters when they are saved: "เ(า)น+น". Symbols stuck between Thai letters give it away.
function scrambled(pages) {
  const t = pages.flatMap(p => p.lines.map(l => l.s)).join('\n'), thai = (t.match(/[\u0E00-\u0E7F]/g) || []).length;
  if (thai < 30) return /[\uE000-\uF6FF\uFFFD]/.test(t) && t.match(/[\uE000-\uF6FF\uFFFD]/g).length > t.length * 0.03;
  return (t.match(/(?<=[\u0E00-\u0E7F])[!#$%&*+:;<=>?@A-Z[\\\]^_`{|}~\uFFFD\uE000-\uF6FF]+(?=[\u0E00-\u0E7F])/g) || []).length > thai * 0.015;
}

// The same book, with the letters read off the page pictures by the phone.
// tries: lists of languages; the one that reads a page from the middle best is used for the whole book.
export async function scanPdf(blob, scanPage, tries, onProgress = () => true) {
  const doc = await openPdfDoc(blob);
  try {
    const outline = await outlineOf(doc), pages = [];
    const n = doc.numPages;
    let langs = tries[0];
    if (tries.length > 1) {
      for (const at of new Set([Math.ceil(n / 2), Math.ceil(n / 4), 1])) {
        let best = 0;
        for (const t of tries) {
          if (onProgress(0, n) === false) return null;
          const { score } = await scanPage(at, t); if (score > best) { best = score; langs = t; }
        }
        if (best > 60) break; // an empty page or a picture says nothing; look at another one
      }
    }
    let next = 1, stopped = false;
    const work = async () => {
      while (next <= n && !stopped) {
        const i = next++;
        if (onProgress(i, n) === false) { stopped = true; return; } // stopped by the reader
        const p = await scanPage(i, langs);
        pages[i - 1] = { w: p.w, h: p.h, lines: rows(p.lines) };
      }
    };
    await Promise.all([work(), work()]); // two pages at a time
    if (stopped) return null;
    // boxes around letters vary with tall and hanging letters: treat nearly equal heights as one size
    const body = median(pages.flatMap(p => p.lines.map(l => l.size)));
    for (const p of pages) for (const l of p.lines) l.size = l.size > body * 1.5 ? l.size : body;
    return finish(pages, outline, pages.map(p => p.h));
  } finally { doc.destroy(); }
}
function rows(found) {
  const out = [];
  for (const l of found.map(l => ({ ...l, s: tidy(l.s).trim(), open: false })).filter(l => l.s).sort((a, b) => a.y - b.y)) {
    const row = out.find(o => Math.abs(o.y - l.y) < Math.min(o.size, l.size) * 0.45);
    if (!row) out.push(l);
    else { const [a, b] = row.x <= l.x ? [row, l] : [l, row]; Object.assign(row, { s: `${a.s} ${b.s}`, x: a.x, x1: Math.max(a.x1, b.x1), size: Math.max(a.size, b.size) }); }
  }
  return out;
}
function finish(pages, outline, heights) {
  dropFurniture(pages);
  const { paras, body } = paragraphs(pages);
  markChapters(paras, body, outline, heights);
  const out = paras.map(p => ({ t: p.t, p: p.page, ...(p.h ? { h: p.h, ...(p.label ? { l: p.label } : {}) } : {}) }));
  return { v: PDF_TEXT_V, poor: '', paras: out, toc: out.filter(p => p.h).map(p => ({ label: p.l || p.t, page: p.p, level: p.h - 1 })) };
}

// → { v, poor: '' | 'scan' | 'scrambled', paras: [{ t, p: page, h: level+1 if it is a title }], toc: [{ label, page, level }] }
export async function readPdf(blob, onProgress = () => {}) {
  const lib = await pdfjs(), doc = await openPdfDoc(blob);
  try {
    const pages = [], outline = await outlineOf(doc);
    let chars = 0;
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i), p = await linesOf(page, lib);
      p.lines.forEach(l => { chars += l.s.length; });
      pages.push(p); page.cleanup(); onProgress(i, doc.numPages);
    }
    const heights = pages.map(p => p.h);
    const poor = chars < doc.numPages * 15 ? 'scan' : scrambled(pages) ? 'scrambled' : '';
    if (poor) return { v: PDF_TEXT_V, poor, thai: poor === 'scrambled', paras: [], toc: outline.map(({ label, page, level }) => ({ label, page, level })) };
    return finish(pages, outline, heights);
  } finally { doc.destroy(); }
}

function markChapters(paras, body, outline, heights) {
  const norm = s => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');
  const titleAfter = i => { // "บทที่ 1" and, right under it, the chapter's name
    const a = paras[i], b = paras[i + 1];
    if (b && b.page === a.page && b.t.length <= 80 && !b.h && !isHeading(b.t) && (b.size > body * 1.12 || (b.mid && a.mid)) && !/^\p{Nd}+$/u.test(b.t)) { a.t = `${a.t} ${b.t}`; paras.splice(i + 1, 1); }
  };
  // 1. the file's own contents list
  if (outline.length >= 2) {
    let from = 0;
    for (const e of outline) {
      const want = norm(e.label), top = e.y === null ? 0 : heights[e.page - 1] - e.y - 4;
      const here = paras.map((p, i) => ({ p, i })).filter(x => x.i >= from && x.p.page === e.page && !x.p.h);
      const near = here.find(x => { const t = norm(x.p.t); return t && x.p.t.length < 140 && (t === want || want.startsWith(t) && t.length > 2 || t.startsWith(want)); });
      let i = near?.i ?? here.find(x => x.p.y >= top)?.i ?? paras.findIndex((p, k) => k >= from && p.page >= e.page && !p.h);
      if (i < 0) continue;
      if (near) { // the title can be spread over two or three lines
        while (paras[i + 1]?.page === e.page && norm(paras[i].t) !== want && want.startsWith(norm(paras[i].t + paras[i + 1].t))) { paras[i].t += ' ' + paras[i + 1].t; paras.splice(i + 1, 1); }
        paras[i].h = e.level + 1; paras[i].label = e.label;
      } else paras.splice(i, 0, { t: e.label, page: e.page, y: top, size: body, h: e.level + 1 });
      from = i + 1;
    }
    if (paras.filter(p => p.h === 1).length >= 2) return;
    paras.forEach(p => { delete p.h; delete p.label; });
  }
  // 2. chapter words, in any language, or plain 1, 2, 3
  const hits = findHeadings(paras.map(p => (LEADER.test(p.t) ? '…' : p.t)));
  if (hits.size >= 2) {
    const heads = [...hits].map(i => paras[i]);
    heads.forEach(p => { p.h = 1; });
    heads.forEach(p => titleAfter(paras.indexOf(p)));
    return;
  }
  // 3. large print that comes back now and then
  const large = paras.filter(p => p.size > body * 1.3 && p.t.length <= 90 && /\p{L}/u.test(p.t));
  const size = Math.round(median(large.map(p => p.size))), same = large.filter(p => Math.abs(p.size - size) < 1.2);
  if (same.length >= 2 && same.length <= heights.length * 0.8) same.forEach(p => { p.h = 1; });
}

// the same shape as loadBook() in formats.js
export function pdfBook(data) {
  const root = document.createElement('div'), sec = document.createElement('section'), toc = [];
  sec.className = 'chap'; sec.id = 'c0'; root.append(sec);
  for (const p of data.paras) {
    const e = document.createElement(p.h ? (p.h === 1 ? 'h2' : 'h3') : 'p');
    e.textContent = p.t; e.dataset.page = p.p;
    if (p.h) { e.id = `t-${toc.length}`; toc.push({ label: (p.l || p.t).slice(0, 120), id: e.id, level: p.h - 1 }); }
    sec.append(e);
  }
  return { root, toc, dispose() {} };
}
