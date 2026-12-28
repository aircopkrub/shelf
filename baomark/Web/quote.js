// A highlight as a picture for social media: the words in quote marks, the book's name below.
import { bao } from './bao.js';
import { haptic } from './native.js';
import { track } from './stats.js';
import { detectLang, isRTL } from './lang.js';

const STYLES = [ // paper, shape in the corner, words, small print
  { name: 'Sky', bg: '#bfe3ff', blob: '#a5d5fb', ink: '#1f2f4a', soft: '#42587a', mark: '#ffb02e' },
  { name: 'Mango', bg: '#ffd98a', blob: '#ffc65c', ink: '#3d2a05', soft: '#6d5014', mark: '#ffffff' },
  { name: 'Guava', bg: '#ffc9d6', blob: '#ffafc3', ink: '#4a1528', soft: '#7d3a51', mark: '#ffffff' },
  { name: 'Pandan', bg: '#cdeccb', blob: '#b0deae', ink: '#173a22', soft: '#3c6548', mark: '#ffb02e' },
  { name: 'Milk', bg: '#ffffff', blob: '#eef5fc', ink: '#1f2f4a', soft: '#62718a', mark: '#ffb02e' },
  { name: 'Night', bg: '#1f2f4a', blob: '#2b4063', ink: '#ffffff', soft: '#b9cbe6', mark: '#ffb02e' },
];
const SHAPES = { post: [1080, 1350], story: [1080, 1920] };
const FONT = 'Mitr, -apple-system, "Noto Sans Thai", "Hiragino Sans", "PingFang SC", sans-serif';

// words that may start a new line; closing marks stay with the word before, opening marks with the word after
function pieces(text, lang) {
  if (typeof Intl.Segmenter !== 'function') return text.split(/(?<=\s)/);
  const out = []; let hold = '';
  for (const { segment: s, isWordLike } of new Intl.Segmenter(lang, { granularity: 'word' }).segment(text)) {
    if (/^[“‘"'«「『（(\[]+$/.test(s) && (!out.length || /\s$/.test(out.at(-1)))) { hold += s; continue; }
    if (out.length && !hold && (!isWordLike || /^ๆ/.test(s) || /[-’']$/.test(out.at(-1)))) { out[out.length - 1] += s; continue; }
    out.push(hold + s); hold = '';
  }
  if (hold) out.push(hold);
  return out;
}
function wrap(x, words, width) {
  const rows = [''];
  for (const w of words) { if (rows.at(-1) && x.measureText(rows.at(-1) + w.trimEnd()).width > width) rows.push(w); else rows[rows.length - 1] += w; }
  return rows.map(r => r.trim());
}
// even lines look better than one word left alone at the end
function balanced(x, words, width) {
  const n = wrap(x, words, width).length; if (n < 2) return wrap(x, words, width);
  let lo = width * 0.5, hi = width;
  for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2; if (wrap(x, words, m).length > n) lo = m; else hi = m; }
  return wrap(x, words, hi);
}

let bun;
async function bunPicture() {
  if (bun) return bun;
  const svg = bao('read').replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="636" height="588" ');
  const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); await img.decode();
  return (bun = img);
}

export async function drawQuote(canvas, { text, title, author }, style, shape) {
  const [W, H] = SHAPES[shape], x = canvas.getContext('2d'), M = 104, room = W - 2 * M;
  await Promise.all(['500', '400'].map(w => document.fonts.load(`${w} 60px Mitr`, text + title + (author || '')))).catch(() => {});
  const lang = detectLang(text), rtl = isRTL(lang), thai = /[\u0E00-\u0EFF\u1780-\u17FF\u1000-\u109F]/.test(text);
  let words = text.replace(/[\u200B\uFEFF]/g, '').replace(/\s+/g, ' ').trim();
  const pairs = [['“', '”'], ['"', '"'], ['「', '」'], ['『', '』'], ['«', '»']];
  for (const [a, b] of pairs) if (words.startsWith(a) && words.endsWith(b) && !words.slice(1, -1).includes(a) && words.length > 2) words = words.slice(1, -1); // the book already had quote marks
  canvas.width = W; canvas.height = H;
  x.fillStyle = style.bg; x.fillRect(0, 0, W, H);
  x.fillStyle = style.blob; x.beginPath(); x.arc(W * 0.86, H * 1.02, W * 0.5, 0, 7); x.fill();
  x.direction = rtl ? 'rtl' : 'ltr'; x.textAlign = 'start'; x.textBaseline = 'alphabetic';
  const left = rtl ? W - M : M, lead = thai ? 1.56 : 1.38;

  // the book's name, up to two lines, and the author
  x.font = `500 46px ${FONT}`;
  let name = wrap(x, pieces(title, detectLang(title)), room - 240); if (name.length > 2) { name = name.slice(0, 2); name[1] += '…'; }
  const foot = name.length * 64 + (author ? 56 : 0), footTop = H - (shape === 'story' ? 330 : 120) - foot;

  // the quote, as large as fits
  const top = shape === 'story' ? 330 : 118, markH = 118, space = footTop - 70 - top - markH;
  let size = 96, rows, cut = false;
  for (;; size -= 2) {
    x.font = `500 ${size}px ${FONT}`; rows = balanced(x, pieces(words, lang), room);
    if (rows.length * size * lead <= space && rows.every(r => x.measureText(r).width <= room + 2)) break;
    if (size <= 34) { const fit = Math.floor(space / (size * lead)); rows = wrap(x, pieces(words, lang), room); if (rows.length > fit) { rows = rows.slice(0, fit); rows[fit - 1] = rows[fit - 1].replace(/[\s.,]*$/, '…'); cut = true; } break; }
  }
  rows[rows.length - 1] += '”';
  const tall = rows.length * size * lead, y0 = top + markH + (space - tall) * (shape === 'story' ? 0.42 : 0.36);
  x.fillStyle = style.mark; x.font = `600 250px Georgia, ${FONT}`; x.fillText('“', left - (rtl ? -12 : 12), y0 + 62);
  x.fillStyle = style.ink; x.font = `500 ${size}px ${FONT}`;
  rows.forEach((r, i) => x.fillText(r, left, y0 + size * lead * (i + 0.74)));

  x.fillStyle = style.mark; x.fillRect(rtl ? left - 72 : left, footTop - 34, 72, 9);
  x.fillStyle = style.ink; x.font = `500 46px ${FONT}`; name.forEach((r, i) => x.fillText(r, left, footTop + 50 + i * 64));
  if (author) { x.fillStyle = style.soft; x.font = `400 36px ${FONT}`; x.fillText(author, left, footTop + name.length * 64 + 44, room - 240); }
  const b = await bunPicture(), bw = 208, bh = bw * b.height / b.width;
  x.drawImage(b, rtl ? M - 30 : W - M - bw + 40, footTop + foot - bh + 14, bw, bh);
  return { cut };
}

let last = { style: 0, shape: 'post' };
export function closeQuote() { const q = document.getElementById('quote'); q?.remove(); return !!q; }
export async function showQuote(q, { share, toast }) {
  closeQuote(); track('Quote.opened');
  const root = document.createElement('section'); root.id = 'quote'; root.className = 'quote'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Quote picture');
  root.innerHTML = `<header><b>Share this quote</b><button class="round sm" type="button" data-q="close" aria-label="Close"><svg class="ic" aria-hidden="true"><use href="#i-x"/></svg></button></header>
    <div class="q-stage"><canvas role="img"></canvas></div>
    <div class="q-colors">${STYLES.map((s, i) => `<button type="button" data-style="${i}" aria-label="${s.name}" style="--c:${s.bg};--b:${s.blob}"></button>`).join('')}</div>
    <div class="q-shapes"><button type="button" class="chip" data-shape="post">Post</button><button type="button" class="chip" data-shape="story">Story</button></div>
    <button type="button" class="btn primary" data-q="share"><svg class="ic" aria-hidden="true"><use href="#i-share"/></svg> Share picture</button>`;
  const canvas = root.querySelector('canvas'); canvas.setAttribute('aria-label', `“${q.text}” ${q.title}`);
  let turn = 0;
  const draw = async () => {
    const t = ++turn, next = document.createElement('canvas');
    root.querySelectorAll('[data-style]').forEach(b => b.classList.toggle('on', +b.dataset.style === last.style));
    root.querySelectorAll('[data-shape]').forEach(b => b.classList.toggle('active', b.dataset.shape === last.shape));
    const { cut } = await drawQuote(next, q, STYLES[last.style], last.shape);
    if (t !== turn) return;
    canvas.width = next.width; canvas.height = next.height; canvas.getContext('2d').drawImage(next, 0, 0);
    if (cut) toast('This is a long one. The end is cut off to keep it readable.', 4000);
  };
  root.addEventListener('click', async e => {
    e.stopPropagation();
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.q === 'close') return closeQuote();
    if (b.dataset.style) { last = { ...last, style: +b.dataset.style }; haptic('select'); return draw(); }
    if (b.dataset.shape) { last = { ...last, shape: b.dataset.shape }; haptic('select'); return draw(); }
    if (b.dataset.q === 'share') {
      track('Quote.shared', { size: last.shape, style: STYLES[last.style].name });
      const blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
      share(blob, `${q.title.replace(/[\\/:*?"<>|]/g, ' ').trim().slice(0, 60) || 'Book'} quote.png`);
    }
  });
  document.body.append(root);
  await draw();
}
