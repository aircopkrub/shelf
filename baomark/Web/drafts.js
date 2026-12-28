// Books written in the app are kept in the account as a whole: w-<book> (title, order of the chapters), c-<book>_<chapter>
// (one chapter each, so a long novel fits) and p-<book> (its cover). Files a reader uploaded are never stored, see merge.js.
// If one chapter was changed on two phones, both versions stay: the other one becomes a chapter of its own.
import { db } from './db.js';
import { coverSrc } from './db.js';
import { native, toBase64 } from './native.js';
import { mergeInfo, stable, hash, MAX_BYTES } from './merge.js';
import { writer, wordsIn } from './write.js';

export const isDraftKey = k => /^[wcp]-[0-9a-z-]{6,40}(_[0-9a-z-]{6,40})?$/.test(k);
const bookOf = k => k.slice(2).split('_')[0], chapterOf = k => k.split('_')[1];
const ck = (id, c) => `c-${id}_${c}`, body = c => stable({ title: c.title, html: c.html });
const blank = h => !h.replace(/<br>|<\/?p>|\s/g, '');
const newId = () => crypto.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2);

export function toInfo(m, chapters) {
  return { v: 1, title: m.title, titleAt: m.titleAt || 0, author: m.author || '', paint: m.paint || 0, added: m.added || 0, coverAt: m.coverAt || 0, orderAt: m.orderAt || 0, cut: m.cut || {}, chapters: chapters.map(c => ({ id: c.id, at: c.at || 0 })) };
}

// A = { state, keep, call, same, C }: what account.js shares with this file
export async function syncDrafts(A, docs) {
  const { state, keep, call, same, C } = A, rev = (state.rev ||= {}), gone = (state.gone ||= {});
  let changed = false, held = false, big = ''; const both = [];
  const know = (key, t, h) => { rev[key] = { t, h }; };
  const forget = id => { for (const k in rev) if (isDraftKey(k) && bookOf(k) === id) delete rev[k]; };
  const inUse = id => C.opening() === id || C.cur()?.meta.id === id || (writer.id() === id && writer.typing());
  const load = async id => { const meta = await db.getMeta(id), file = meta && await db.getFile(id); return file ? { meta, chapters: JSON.parse(await file.text()).chapters } : null; };

  // docs: what is new in the account for this one book. true = this phone changed, null = not now, it is being used
  async function receive(id, docs) {
    if (inUse(id)) return null;
    let w = docs.find(d => d.key[0] === 'w'), info = w && JSON.parse(w.data);
    if (gone[id]) { // deleted here a moment ago, unless someone wrote in it after that
      if (!info?.chapters?.some(c => c.at > gone[id])) { if (w) know(w.key, w.rev, ''); return false; }
      delete gone[id]; forget(id); docs = [w];
    }
    let mine = await load(id); const fresh = !mine;
    if (info?.deleted) {
      if (mine && mine.chapters.some(c => (c.at || 0) > info.deleted)) { forget(id); know(w.key, w.rev, ''); return false; } // written in since: it lives on
      if (mine) { if (inUse(id)) return null; if (writer.id() === id) await writer.leave(); await db.remove(id); }
      forget(id); know(w.key, w.rev, 'gone'); return !!mine;
    }
    if (fresh) {
      if (!info) { w = await call('cloudGet', { key: `w-${id}` }); info = w && JSON.parse(w.data); if (!info || info.deleted) return false; }
      mine = { meta: { id, type: 'draft', title: info.title, author: info.author, paint: info.paint, added: info.added, opened: 0, progress: 0, fileName: '', size: 0 }, chapters: [] };
    }
    const next = info ? (fresh ? info : mergeInfo(toInfo(mine.meta, mine.chapters), info)) : toInfo(mine.meta, mine.chapters);
    const have = new Map(mine.chapters.map(c => [c.id, c])), learnt = [], copies = new Map();
    const texts = docs.filter(d => d.key[0] === 'c');
    for (const c of next.chapters) if (!have.has(c.id) && !texts.some(d => chapterOf(d.key) === c.id)) { const d = await call('cloudGet', { key: ck(id, c.id) }); if (d) texts.push(d); }
    for (const d of texts) {
      const c = chapterOf(d.key), old = have.get(c), r = JSON.parse(d.data), rh = hash(d.data), lh = old && hash(body(old)), base = rev[d.key]?.h;
      if (!next.chapters.some(x => x.id === c)) continue; // deleted, or its book isn't up to date yet
      learnt.push([d.key, d.rev, rh]);
      if (rh === lh || (old && rh === base)) continue;
      if (old && lh !== base && !blank(old.html) && old.html !== r.html) {
        if (blank(r.html)) continue;
        copies.set(c, { id: newId(), title: `${old.title} (second version)`, html: old.html, at: Date.now() }); both.push(old.title);
      }
      have.set(c, { id: c, title: r.title, html: r.html, at: old?.at });
    }
    const pic = next.coverAt && next.coverAt !== (mine.meta.coverAt || 0) ? await call('cloudGet', { key: `p-${id}` }) : null;
    same();
    const chapters = next.chapters.filter(c => have.has(c.id)).flatMap(c => [{ ...have.get(c.id), at: c.at }, ...(copies.has(c.id) ? [copies.get(c.id)] : [])]);
    if (inUse(id)) return null; // opened while we were asking
    const text = JSON.stringify({ v: 1, chapters }), before = JSON.stringify({ v: 1, chapters: mine.chapters });
    const about = { title: next.title, titleAt: next.titleAt, author: next.author, paint: next.paint, added: next.added, orderAt: copies.size ? Date.now() : next.orderAt, cut: next.cut, chapters: chapters.length, words: chapters.reduce((n, c) => n + wordsIn(c.html), 0), size: new Blob([text]).size };
    const latest = fresh ? mine.meta : await db.getMeta(id);
    if (!latest || inUse(id)) return null;
    const meta = { ...latest, ...about }, differs = fresh || text !== before || ['title', 'author', 'paint', 'orderAt'].some(k => (latest[k] ?? 0) !== (about[k] ?? 0));
    if (fresh) await db.create(meta, new Blob([text]));
    else if (writer.id() === id) await writer.take(about, chapters); // its list of chapters is on screen
    else await Promise.all([db.putFile(id, new Blob([text])), db.putMeta(meta)]);
    if (pic) { // the cover last, it is saved apart
      const p = JSON.parse(pic.data), b = await (await fetch(`data:image/jpeg;base64,${p.jpeg}`)).blob(), m = await db.getMeta(id);
      if (m) { await db.setCover(m, b); m.coverAt = p.at; await db.putMeta(m); if (writer.id() === id) writer.cover(m); know(pic.key, pic.rev, String(p.at)); }
    }
    if (w) know(w.key, w.rev, hash(w.data));
    for (const [k, t, h] of learnt) know(k, t, h);
    keep();
    return differs || !!pic;
  }

  // saves one record; when the account has something newer, that is taken in first. false = later
  async function send(id, key, make) {
    for (let tries = 0; tries < 4; tries++) {
      const now = await make(); if (!now || rev[key]?.h === now.h) return true;
      if (new TextEncoder().encode(now.data).length > MAX_BYTES) { big = now.name; return true; }
      const r = await call('cloudPut', { key, data: now.data, rev: rev[key]?.t || '' }); same();
      if (!r.conflict) { know(key, r.rev, now.h); keep(); return true; }
      const d = await call('cloudGet', { key }); same();
      if (!d) { delete rev[key]; continue; }
      if (key[0] === 'p') { know(key, d.rev, ''); continue; } // the newest cover wins
      const got = await receive(id, [d]); if (got === null) return false;
      changed ||= got;
      if (rev[key]?.t !== d.rev) return true; // it was deleted there
    }
    return false;
  }

  const groups = new Map();
  for (const d of docs) if (rev[d.key]?.t !== d.rev) { const id = bookOf(d.key); if (!groups.has(id)) groups.set(id, []); groups.get(id).push(d); }
  for (const [id, list] of groups) { const r = await receive(id, list); same(); if (r === null) held = true; else changed ||= r; }

  // deleted on this phone
  for (const id in gone) {
    const key = `w-${id}`;
    for (let tries = 0; tries < 4; tries++) {
      const r = await call('cloudPut', { key, data: stable({ v: 1, deleted: gone[id] }), rev: rev[key]?.t || '' }); same();
      if (!r.conflict) {
        for (const k of Object.keys(rev)) if (isDraftKey(k) && k !== key && bookOf(k) === id) { await call('cloudDrop', { key: k }); same(); }
        forget(id); know(key, r.rev, 'gone'); break;
      }
      const d = await call('cloudGet', { key }); same();
      if (!d) { delete rev[key]; continue; }
      const there = JSON.parse(d.data);
      if (there.chapters?.some(c => c.at > gone[id])) { delete gone[id]; forget(id); changed = !!await receive(id, [d]) || changed; break; } // written in on another phone since: keep it
      know(key, d.rev, ''); for (const c of there.chapters || []) rev[ck(id, c.id)] ||= { t: '', h: '' };
    }
    if (rev[key]?.h === 'gone') delete gone[id];
    keep();
  }

  for (const { id, type } of await db.allMeta()) {
    if (type !== 'draft' || gone[id]) continue;
    const first = await load(id); if (!first) continue;
    let ok = true;
    for (const { id: c } of first.chapters) ok = ok && await send(id, ck(id, c), async () => { const x = (await load(id))?.chapters.find(x => x.id === c); return x && { data: body(x), h: hash(body(x)), name: x.title }; });
    ok = ok && await send(id, `p-${id}`, async () => {
      const m = await db.getMeta(id); if (!m?.coverAt) return null;
      const h = String(m.coverAt); if (rev[`p-${id}`]?.h === h) return null;
      const b = native ? await (await fetch(coverSrc(m))).blob() : m.ownCover; return b && { data: stable({ at: m.coverAt, jpeg: await toBase64(b) }), h, name: `the cover of ${m.title}` };
    });
    ok = ok && await send(id, `w-${id}`, async () => { const x = await load(id); if (!x) return null; const data = stable(toInfo(x.meta, x.chapters)); return { data, h: hash(data), name: x.meta.title }; });
    if (!ok) { held = true; continue; }
    for (const c in (await db.getMeta(id))?.cut || {}) if (rev[ck(id, c)] && !(await load(id))?.chapters.some(x => x.id === c)) { await call('cloudDrop', { key: ck(id, c) }); same(); delete rev[ck(id, c)]; keep(); }
  }
  if (both.length) C.toast(`"${both[0]}" was changed on two phones. Both versions are in your book.`, 6000);
  return { changed, held, big };
}
