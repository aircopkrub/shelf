// The last page of a book: its whole cover, as big as the screen allows, and Bao being proud.
import { bao, hop } from './bao.js';
import { haptic } from './native.js';
import { coverEl } from './covers.js';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const BITS = ['#ffb02e', '#ff8f7a', '#7cc4ff', '#8fd6a3', '#f3a6cb', '#ffffff'];

// buttons: [{ label, primary, run }]; every one closes the screen first
export function showFinish(meta, { head, line, buttons }) {
  closeFinish();
  const root = el('section', 'finish'); root.id = 'finish'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', head);
  const rain = el('div', 'fin-rain'); rain.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 44; i++) {
    const b = el('i'); const s = 7 + Math.random() * 8;
    b.style.cssText = `left:${Math.random() * 100}%;width:${s}px;height:${s * (Math.random() < 0.5 ? 1 : 1.7)}px;background:${BITS[i % BITS.length]};border-radius:${Math.random() < 0.4 ? '50%' : '3px'};animation-delay:${0.35 + Math.random() * 1.5}s;animation-duration:${2.6 + Math.random() * 2}s;--drift:${Math.round(Math.random() * 120 - 60)}px;--turn:${Math.round(360 + Math.random() * 540)}deg`;
    rain.append(b);
  }
  const book = el('div', 'fin-book'); book.append(coverEl(meta), el('span', 'fin-shine'));
  const img = book.querySelector('img'); // the whole picture, whatever its shape
  if (img) { const fit = () => { if (img.naturalWidth) book.style.setProperty('--ratio', img.naturalWidth / img.naturalHeight); }; img.addEventListener('load', fit); fit(); }
  const face = el('button', 'fin-bao'); face.type = 'button'; face.setAttribute('aria-label', 'Bao'); face.innerHTML = bao('party');
  face.onclick = () => { hop(face); haptic('light'); };
  const text = el('div', 'fin-text'); text.append(el('h2', '', head), el('p', 'fin-title', meta.title), el('p', 'fin-line', line));
  const acts = el('div', 'fin-acts');
  for (const b of buttons) { const x = el('button', 'btn' + (b.primary ? ' primary' : ''), b.label); x.type = 'button'; x.onclick = () => { closeFinish(); b.run?.(); }; acts.append(x); }
  const stage = el('div', 'fin-stage'); stage.append(book, face);
  root.append(rain, stage, text, acts);
  document.body.append(root);
  haptic('success'); setTimeout(() => { if (root.isConnected) { hop(face); haptic('light'); } }, 1100);
}
export function closeFinish() { const f = document.getElementById('finish'); f?.remove(); return !!f; }
