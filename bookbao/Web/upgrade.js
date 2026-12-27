// The free shelf holds 5 books. Paying once, through Apple, takes the limit away.
import { bao, hop } from './bao.js';
import { native, onNative, haptic } from './native.js';

export const FREE_BOOKS = 5;
// In a browser there is no shop, so no limit either. "?limit" turns it on for testing.
const shop = { owned: native ? localStorage.getItem('plus') === '1' : !new URLSearchParams(location.search).has('limit'), price: '', loaded: !native };
let ready, toast = () => {}, changed = () => {}, bought = null;
const known = new Promise(r => { ready = r; setTimeout(r, 3000); }); // never keep a reader waiting for the shop
if (!native) ready();

export const unlimited = () => shop.owned;
export const shopKnown = () => known;
const counted = items => items.filter(m => m.type !== 'draft').length; // your own writing is always free
export const roomFor = items => (shop.owned ? Infinity : Math.max(0, FREE_BOOKS - counted(items)));
export const shelfLine = items => (shop.owned ? '' : `${counted(items)} of ${FREE_BOOKS} free books`);

export function initShop(ctx) { toast = ctx.toast; changed = ctx.changed; if (native) native('shopLoad'); }

const SAY = {
  unavailable: 'The App Store can\'t be reached right now. Please try again later.',
  pending: 'Waiting for approval. Your books unlock by themselves once it\'s approved.',
  failed: 'The payment didn\'t go through, so nothing was unlocked.',
  nothing: 'No earlier purchase was found for this Apple Account.',
};
onNative('shop', e => {
  const before = shop.owned;
  Object.assign(shop, { owned: e.owned, price: (e.price || shop.price).replace(/[.,]00(?!\d)/, ''), loaded: shop.loaded || e.loaded });
  localStorage.setItem('plus', e.owned ? '1' : '0');
  ready();
  if (before !== e.owned) changed();
  const root = document.getElementById('upgrade');
  if (root) { root.classList.remove('working'); label(root); }
  if (SAY[e.result]) toast(SAY[e.result], 5000);
  if (e.owned && root) {
    const then = bought; closeUpgrade(); haptic('success');
    toast(e.result === 'restored' ? 'Welcome back! Unlimited books are on.' : 'Thank you! Add as many books as you like.', 4000);
    then?.();
  }
});

const label = root => { root.querySelector('[data-u=buy]').textContent = shop.price ? `Unlock for ${shop.price}` : shop.loaded ? 'Try again' : 'Asking the App Store…'; root.querySelector('.up-once').textContent = shop.price || !shop.loaded ? 'Pay once. No subscription.' : 'The App Store can\'t be reached right now.'; };

export function closeUpgrade() { const u = document.getElementById('upgrade'); u?.remove(); bought = null; return !!u; }
// waiting: how many books didn't fit; then: what to do once it is paid
export function showUpgrade({ full = true, waiting = 0, then } = {}) {
  closeUpgrade(); bought = then || null;
  const root = document.createElement('section'); root.id = 'upgrade'; root.className = 'upgrade'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Unlimited books');
  root.innerHTML = `<div class="up-pic"><div class="up-books" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div><button class="up-bao" type="button" aria-label="Bao">${bao('party')}</button></div>
    <h2>${full ? 'Your shelf is full' : 'Unlimited books'}</h2>
    <p class="up-line"></p>
    <ul><li>As many books as your phone can hold</li><li>Your own writing is always free</li><li>One payment covers all your iPhones and iPads</li></ul>
    <div class="up-acts"><p class="up-once"></p><button class="btn primary" type="button" data-u="buy"></button><button class="btn" type="button" data-u="close">Not now</button><button class="up-restore" type="button" data-u="restore">I already paid</button></div>`;
  root.querySelector('.up-line').textContent = full
    ? `${waiting ? `${waiting === 1 ? 'One book' : `${waiting} books`} didn't fit. ` : ''}Bookbao is free for ${FREE_BOOKS} books at a time. Remove one to make room, or unlock unlimited books.`
    : `Bookbao is free for ${FREE_BOOKS} books at a time. Unlock it once and keep them all.`;
  root.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.classList.contains('up-bao')) { hop(b); haptic('light'); return; }
    if (b.dataset.u === 'close') return void closeUpgrade();
    root.classList.add('working'); // until Apple answers
    if (!native) { root.classList.remove('working'); return; }
    native(b.dataset.u === 'restore' ? 'shopRestore' : shop.price ? 'shopBuy' : 'shopLoad');
  });
  document.getElementById('toast').hidden = true;
  document.body.append(root); label(root);
  if (native && !shop.price) native('shopLoad');
}
