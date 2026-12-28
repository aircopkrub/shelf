// The optional account: keeps your place, notes and finished books, so another phone can carry on.
// Without signing in nothing here runs and nothing is sent. The book files themselves never leave the phone.
// Swift (App/Account.swift) does the talking to Apple, Google and Firebase; tests put their own `__cloud` in its place.
import { bao, hop } from './bao.js';
import { native, onNative, haptic } from './native.js';
import { track } from './stats.js';
import { db } from './db.js';
import { syncDrafts, isDraftKey } from './drafts.js';
import { toRecord, toMeta, merge, stable, hash, MAX_BYTES } from './merge.js';

const call = native ? async (name, args) => JSON.parse(await native(name, args) || 'null') : (name, args) => window.__cloud(name, args);
// what this phone knows about the account: rev = per book, the version it last saw there
let state = JSON.parse(localStorage.getItem('account') || '{}');
const keep = () => localStorage.setItem('account', JSON.stringify(state));
let C, possible = false, google = false, problem = '', running = null, again = false, timer = 0, due = 0;
const asked = new Set(); // books with a "go there?" question on screen

export const signedIn = () => !!state.email;
export const canSignIn = () => possible;
const text = err => String(err?.message || err);

export async function initAccount(ctx) {
  C = ctx;
  onNative('signedOut', () => { forget(); C.toast('You were signed out. Sign in again to keep saving your place.', 5000); });
  if (!native && !window.__cloud) return;
  try {
    const a = await call('account'); possible = a.possible; google = a.google;
    if (possible && a.email) { state.email = a.email; state.with = a.with; keep(); sync(); } else if (state.email) await forget();
  } catch (err) { console.warn('Account', err); }
  C.refresh();
}

/* ---------- the same book on another phone is recognised by its file ---------- */
export async function sumOf(m) {
  if (m.sum) return m.sum;
  if (native) return native('sum', { id: m.id });
  const blob = await db.getFile(m.id); if (!blob) return null;
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))].map(b => b.toString(16).padStart(2, '0')).join('');
}
// a book was just added: was it here, or on another phone, before?
export async function adopt(meta) {
  meta.sum = await sumOf(meta).catch(() => null);
  if (!meta.sum) return null;
  const old = (await db.allMeta()).filter(m => m.id !== meta.id && m.sum === meta.sum && (m.gone || m.away));
  let rec = toRecord(meta);
  for (const m of old) rec = merge(rec, toRecord(m), true);
  await db.putMeta(old.length ? { ...toMeta(meta, rec), title: rec.title } : meta);
  for (const m of old) await db.remove(m.id);
  return old.length ? rec : null;
}

/* ---------- saving ---------- */
// soon: after a note or a finished chapter. slow: while turning pages.
export function nudge(ms = 4000) {
  if (!signedIn()) return;
  const t = Date.now() + ms;
  if (timer && due <= t) return;
  clearTimeout(timer); due = t; timer = setTimeout(() => { timer = 0; sync(); }, ms);
}
export function sync() {
  if (!signedIn()) return Promise.resolve();
  if (running) { again = true; return running; }
  clearTimeout(timer); timer = 0;
  const who = state.email;
  running = go(who).then(() => { if (state.email === who) { problem = ''; state.saved = Date.now(); keep(); } }, err => {
    const why = text(err); console.warn('Saving to the account', why);
    if (state.email === who) problem = /too big/.test(why) ? why : /offline/i.test(why) ? 'No internet right now. Your place is safe on this phone and will be saved later.' : 'Saving didn\'t work. Baomark will try again.';
  }).finally(() => { running = null; draw(); if (again) { again = false; nudge(1500); } });
  draw();
  return running;
}

async function go(who) {
  const same = () => { if (state.email !== who) throw new Error('signed out meanwhile'); };
  const byKey = new Map();
  for (const m of await db.allMeta()) {
    if (m.type === 'draft') continue;
    if (!m.sum) {
      const sum = await sumOf(m).catch(() => null); if (!sum) continue;
      const now = await db.getMeta(m.id); if (!now) continue;
      if (C.cur()?.meta.id === m.id) C.cur().meta.sum = sum;
      m.sum = now.sum = sum; await db.putMeta(now);
    }
    if (!byKey.has(m.sum)) byKey.set(m.sum, []);
    byKey.get(m.sum).push(m.id);
  }
  same();
  let changed = false, held = false;
  const all = (await call('cloudChanges', { since: state.since || '' })).docs, docs = all.filter(d => !isDraftKey(d.key));
  same();
  let last = state.since || '';
  for (const d of all) if (d.at > last) last = d.at;
  for (const d of docs) {
    if (state.rev?.[d.key]?.t === d.rev) continue;
    const r = await receive(d, byKey);
    if (r === null) held = true; else changed ||= r;
  }
  const own = await syncDrafts({ state, keep, call, same, C }, all.filter(d => isDraftKey(d.key)));
  held ||= own.held; changed ||= own.changed;
  // a little overlap, for two phones saving in the same moment
  if (!held && last) { state.since = last; keep(); }

  let big = own.big && `"${own.big}" is too big to save to your account. It is still on this phone.`;
  for (const [key, ids] of byKey) {
    if (asked.has(key)) continue;
    for (let tries = 0; tries < 4; tries++) {
      const metas = (await Promise.all(ids.map(id => (C.cur()?.meta.id === id ? C.cur().meta : db.getMeta(id))))).filter(Boolean);
      if (!metas.length) break;
      const rec = metas.map(toRecord).reduce((a, b) => merge(a, b)), data = stable(rec), h = hash(data), known = state.rev?.[key];
      if (known?.h === h) break;
      if (new TextEncoder().encode(data).length > MAX_BYTES) { big = `The notes in "${rec.title}" are too big to save to your account. They are still on this phone.`; break; }
      // a note that was there last time and wasn't deleted by anyone must not get lost: look again first
      const missing = known?.n?.some(id => !rec.cut[id] && !rec.notes.some(n => n.id === id));
      const r = missing ? { conflict: true } : await call('cloudPut', { key, data, rev: known?.t || '' });
      same();
      if (!r.conflict) { known_(key, r.rev, h, rec); break; }
      const d = await call('cloudGet', { key }); same();
      if (!d) { delete state.rev?.[key]; continue; }
      const got = await receive(d, byKey); if (got === null) break;
      changed ||= got;
    }
  }
  if (changed) C.refresh();
  if (big) throw new Error(big);
}
function known_(key, t, h, rec) { (state.rev ||= {})[key] = { t, h, n: rec.notes.map(n => n.id) }; keep(); }

// Something newer from the account. true = the phone changed, null = not now (the book is just opening).
async function receive(d, byKey) {
  const remote = JSON.parse(d.data), first = !state.rev?.[d.key];
  let changed = false;
  const ids = byKey.get(d.key) || [];
  if (ids.some(id => C.opening() === id) || asked.has(d.key)) return null;
  for (const id of ids) {
    const open = C.cur()?.meta.id === id ? C.cur().meta : null;
    const m = open || await db.getMeta(id); if (!m) continue;
    if (!open && (C.opening() === id || C.cur()?.meta.id === id)) return null; // opened this very moment
    const mine = toRecord(m), both = merge(mine, remote, first);
    if (stable(both) === stable(mine)) continue;
    changed = true;
    if (!open) { await db.putMeta({ ...toMeta(m, both), ...(m.gone || m.away ? place(both) : {}) }); continue; }
    // the book is on screen: notes come in quietly, but nobody's page jumps without asking
    const moved = stable(both.read.pos ?? null) !== stable(mine.read.pos ?? null) || (both.read.page || 1) !== (mine.read.page || 1);
    const next = toMeta(m, both);
    if (moved && both.read.at !== mine.read.at) {
      for (const k of ['pos', 'page', 'textPage', 'mode', 'progress', 'readAt']) if (m[k] === undefined) delete next[k]; else next[k] = m[k];
      asked.add(d.key);
      C.ask(both.read, there => {
        asked.delete(d.key);
        if (there) Object.assign(m, toMeta(m, both)); else m.readAt = Date.now();
        db.putMeta(m); if (there) C.show(m); nudge(1000);
      });
    }
    const notes = stable(m.notes || []) !== stable(next.notes);
    for (const k in m) if (!(k in next)) delete m[k];
    Object.assign(m, next); await db.putMeta(m);
    if (notes) C.notesChanged();
  }
  if (!ids.length) { // not on this phone: finished ones count, others wait for their file
    const id = crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${d.key.slice(0, 12)}`;
    await db.addMeta({ ...toMeta({ id, sum: d.key }, remote), ...place(remote), borrowed: true });
    byKey.set(d.key, [id]); changed = true;
  }
  known_(d.key, d.rev, hash(stable(remote)), remote);
  return changed;
}
const place = r => (r.finishes.length ? { gone: true, away: false } : { gone: false, away: true });

// a book written here was deleted: also from the account and the other phones
export function draftDeleted(id) { if (!signedIn()) return; (state.gone ||= {})[id] = Date.now(); keep(); nudge(300); }

/* ---------- signing in and out ---------- */
const maker = () => (state.with === 'apple' ? 'Apple' : 'Google');
async function signIn(root, w) {
  root.classList.add('working');
  try {
    const a = await call('signIn', { with: w });
    if (!a?.email) return; // closed Apple's or Google's page
    state = { email: a.email, with: a.with }; keep(); haptic('success'); track('Account.signedIn');
    draw(); await sync(); C.refresh();
  } catch (err) { C.toast(/offline/i.test(text(err)) ? 'No internet right now. Please try again later.' : /other way/.test(text(err)) ? `This email already has a Baomark account. Please sign in with ${w === 'apple' ? 'Google' : 'Apple'}.` : 'Signing in didn\'t work. Please try again.', 5000); console.warn(text(err)); } finally { root.classList.remove('working'); draw(); }
}
// this phone goes back to how it is without an account; the books on it stay, with their notes and places
async function forget() {
  state = {}; keep(); problem = ''; clearTimeout(timer); timer = 0;
  for (const m of await db.allMeta()) {
    if (m.away) await db.remove(m.id);
    else if (m.gone && m.borrowed) await db.remove(m.id);
    else if (m.gone && m.notes?.length) await db.putMeta({ ...m, notes: [] });
  }
  C.refresh(); draw();
}
async function signOut() {
  await Promise.race([sync(), new Promise(r => setTimeout(r, 6000))]);
  if (problem && !confirm('The newest changes could not be saved to your account. Sign out anyway?')) return;
  await call('signOut'); await forget(); track('Account.signedOut');
  C.toast('Signed out. Your books stay on this phone.', 4000);
}
async function deleteAccount(root) {
  if (!confirm(`Delete your account? Everything saved in it is erased for good. The books on this phone stay. ${maker()} will ask you to sign in once more.`)) return;
  root.classList.add('working');
  try {
    const r = await call('deleteAccount');
    if (r?.cancelled) return;
    await forget(); track('Account.deleted'); C.toast('Your account and everything in it is deleted.', 5000);
  } catch (err) { C.toast(/other/.test(text(err)) ? `That was a different ${maker()} account, so nothing was deleted.` : 'Deleting didn\'t finish. Please try again.', 5000); } finally { root.classList.remove('working'); draw(); }
}

const waiting = async () => (await db.allMeta()).filter(m => m.away).sort((a, b) => b.opened - a.opened);
export function closeAccount() { const a = document.getElementById('account'); a?.remove(); return !!a; }
const A = '<svg viewBox="0 0 24 24" width="21" height="21" fill="currentColor" aria-hidden="true"><path d="M17.050 20.280c-.98.95-2.050.8-3.080.35-1.090-.46-2.090-.48-3.240 0-1.440.62-2.200.44-3.060-.35C2.790 15.250 3.510 7.590 9.050 7.310c1.350.07 2.290.74 3.080.8 1.180-.24 2.310-.93 3.570-.84 1.510.12 2.650.72 3.400 1.800-3.120 1.870-2.380 5.980.48 7.130-.57 1.500-1.310 2.990-2.540 4.090zM12.030 7.250c-.15-2.230 1.660-4.070 3.740-4.250.29 2.580-2.340 4.500-3.740 4.250z"/></svg>';
const G = '<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#EA4335" d="M24 9.500c3.540 0 6.710 1.220 9.210 3.600l6.850-6.850C35.900 2.380 30.470 0 24 0 14.620 0 6.510 5.380 2.560 13.220l7.980 6.190C12.430 13.720 17.740 9.500 24 9.500z"/><path fill="#4285F4" d="M46.980 24.550c0-1.570-.15-3.090-.38-4.550H24v9.020h12.940c-.58 2.960-2.260 5.480-4.780 7.180l7.730 6c4.510-4.180 7.090-10.360 7.090-17.650z"/><path fill="#FBBC05" d="M10.530 28.590c-.48-1.450-.76-2.990-.76-4.590s.27-3.140.76-4.590l-7.980-6.190C.92 16.460 0 20.120 0 24c0 3.880.92 7.540 2.560 10.780l7.970-6.190z"/><path fill="#34A853" d="M24 48c6.480 0 11.930-2.130 15.890-5.810l-7.730-6c-2.150 1.450-4.920 2.300-8.160 2.300-6.260 0-11.570-4.220-13.470-9.910l-7.980 6.190C6.510 42.620 14.620 48 24 48z"/></svg>';
export function showAccount() {
  closeAccount(); track('Account.shown');
  const root = document.createElement('section'); root.id = 'account'; root.className = 'upgrade account'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Account');
  root.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.classList.contains('up-bao')) { hop(b); haptic('light'); return; }
    const a = b.dataset.u;
    if (a === 'close') closeAccount();
    if (a === 'apple' || a === 'google') signIn(root, a);
    if (a === 'now') sync();
    if (a === 'out') { b.disabled = true; await signOut().catch(err => { console.warn(err); C.toast('Signing out didn\'t work. Please try again.'); }); b.disabled = false; }
    if (a === 'delete') deleteAccount(root);
    if (b.dataset.forget && confirm(`Forget "${b.dataset.title}"? Your place and notes in it are erased from your account.`)) {
      try { await call('cloudDrop', { key: b.dataset.forget }); await db.remove(b.dataset.id); delete state.rev?.[b.dataset.forget]; keep(); draw(); } catch { C.toast('That didn\'t work. Please try again.'); }
    }
  });
  document.getElementById('toast').hidden = true;
  document.body.append(root); draw();
}
async function draw() {
  const root = document.getElementById('account'); if (!root) return;
  const list = signedIn() ? await waiting() : [];
  if (!signedIn()) {
    root.innerHTML = `<button class="up-bao" type="button" aria-label="Bao">${bao('wave')}</button>
      <h2>Keep your place on any phone</h2><p class="up-line">Sign in if you'd like Bao to remember for you. Baomark works just the same without it.</p>
      <ul><li>Your place in every book</li><li>Your highlights and notes</li><li>How many books you've finished</li><li>The books you write in Baomark</li></ul>
      <div class="up-acts"><p class="up-small">Files you upload are never stored. On a new phone, add the same file and carry on from the same page. Only you can see what's saved.</p>
      <button class="btn with apple" type="button" data-u="apple">${A}<span>Sign in with Apple</span></button>${google ? `<button class="btn with google" type="button" data-u="google">${G}<span>Sign in with Google</span></button>` : ''}<button class="btn" type="button" data-u="close">Not now</button></div>`;
    return;
  }
  root.innerHTML = `<button class="up-bao" type="button" aria-label="Bao">${bao('read')}</button>
    <h2>Bao has your place</h2><p class="up-line a-who"></p><p class="a-state"></p><div class="a-wait"></div>
    <div class="up-acts"><button class="btn primary" type="button" data-u="close">Done</button><button class="btn" type="button" data-u="now">Save now</button>
    <div class="a-row"><button class="up-restore" type="button" data-u="out">Sign out</button><button class="up-restore a-del" type="button" data-u="delete">Delete my account</button></div></div>`;
  root.querySelector('.a-who').textContent = state.email;
  root.querySelector('.a-state').textContent = running ? 'Saving…' : problem || (state.saved ? `Saved ${ago(state.saved)}. Files you upload are only on this phone.` : '');
  if (list.length) {
    const w = root.querySelector('.a-wait'), h = document.createElement('h3'), p = document.createElement('p');
    h.textContent = 'Waiting for their file'; p.textContent = 'Add the same file on this phone and you carry on from here.'; w.append(h, p);
    for (const m of list) {
      const row = document.createElement('div'), t = document.createElement('span'), b = document.createElement('b'), s = document.createElement('small'), x = document.createElement('button');
      row.className = 'a-book'; b.textContent = m.title;
      s.textContent = [m.fileName, `${Math.round((m.progress || 0) * 100)}%`, m.notes?.length ? `${m.notes.length} note${m.notes.length === 1 ? '' : 's'}` : ''].filter(Boolean).join(', ');
      x.type = 'button'; x.textContent = 'Forget'; x.dataset.forget = m.sum; x.dataset.id = m.id; x.dataset.title = m.title;
      t.append(b, s); row.append(t, x); w.append(row);
    }
  }
}
const ago = t => { const n = Math.round((Date.now() - t) / 60000); return n < 1 ? 'just now' : n < 60 ? `${n} minute${n === 1 ? '' : 's'} ago` : `at ${new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`; };
