// Covers: a picture the reader chose, the book's own, or a plain one in a friendly colour with the title on it.
import { coverSrc } from './db.js';

const PAINT = [['#ffd98a', '#ffc65c'], ['#ffc1b3', '#ffa592'], ['#bfe6c6', '#9bd6a8'], ['#bcdcff', '#97c6f7'], ['#f5c6dd', '#ecaacb'], ['#d9e58f', '#c5d56c']];
const hue = s => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
// a book written in the app keeps its colour while its title changes
const paint = m => PAINT[(m.paint ?? hue(m.title)) % PAINT.length];

export function coverEl(m) {
  const cover = document.createElement('span');
  cover.className = 'cover';
  const src = coverSrc(m);
  if (src) {
    const img = new Image(); img.src = src; img.alt = ''; cover.appendChild(img);
  } else {
    const [c1, c2] = paint(m);
    const g = document.createElement('span'); g.className = 'gen';
    g.style.background = `radial-gradient(circle at 78% 104%, ${c2} 0 46%, transparent 46.6%) ${c1}`;
    g.innerHTML = '<span></span><small></small>';
    g.firstChild.textContent = m.title; g.lastChild.textContent = m.author || '';
    cover.appendChild(g);
  }
  return cover;
}

const toJpeg = (canvas, q = 0.86) => new Promise((res, rej) => canvas.toBlob(b => (b ? res(b) : rej(new Error('Could not make the picture'))), 'image/jpeg', q));
async function picture(blob) {
  const url = URL.createObjectURL(blob);
  try { const img = new Image(); img.src = url; await img.decode(); return img; } finally { setTimeout(() => URL.revokeObjectURL(url), 5000); }
}
// a photo from the phone, made small enough to keep
export async function shrinkCover(file, max = 1400) {
  const img = await picture(file).catch(() => { throw new Error('That picture could not be opened'); });
  const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
  return toJpeg(c);
}

// The cover as a picture file, for EPUB and PDF. The plain one is drawn at full size.
export async function coverJpeg(m) {
  const src = coverSrc(m);
  if (src) return shrinkCover(await (await fetch(src)).blob(), 2400);
  const W = 1200, H = 1800, c = document.createElement('canvas'), x = c.getContext('2d'), [c1, c2] = paint(m);
  c.width = W; c.height = H;
  await Promise.all(['500 120px Mitr', '400 60px Mitr'].map(f => document.fonts.load(f, m.title + (m.author || '') || 'A'))).catch(() => {});
  x.fillStyle = c1; x.fillRect(0, 0, W, H);
  x.fillStyle = c2; x.beginPath(); x.arc(W * 0.78, H * 1.04, H * 0.42, 0, 7); x.fill();
  x.fillStyle = '#1f2f4a'; x.textBaseline = 'top';
  const words = typeof Intl.Segmenter === 'function' ? [...new Intl.Segmenter(undefined, { granularity: 'word' }).segment(m.title)].map(s => s.segment) : m.title.split(/(?<=\s)/);
  let size = 132, rows;
  for (;; size -= 12) {
    x.font = `500 ${size}px Mitr, sans-serif`; rows = [''];
    for (const w of words) { if (rows.at(-1) && x.measureText(rows.at(-1) + w.trimEnd()).width > W - 220) rows.push(w.trimStart()); else rows[rows.length - 1] += w; }
    if (size <= 60 || (rows.length <= 5 && rows.every(r => x.measureText(r.trim()).width <= W - 220))) break;
  }
  rows.slice(0, 9).forEach((r, i) => x.fillText(r.trim(), 110, 150 + i * size * 1.36));
  if (m.author) { x.font = '400 60px Mitr, sans-serif'; x.fillText(m.author, 110, H - 190, W - 220); }
  return toJpeg(c, 0.92);
}
