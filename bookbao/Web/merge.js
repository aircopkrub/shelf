// What an account keeps for one book, and how two phones' versions become one. No network and no page in here,
// so tools/test_merge.mjs can test it. The same two versions give the same result whichever phone does it.
export const MAX_BYTES = 900000; // Firestore holds 1 MB in one record

const max = (a, b) => Math.max(a || 0, b || 0);
const when = n => n.edited || Date.parse(n.at) || 0;
// the same content always gives the same text, whatever order things were added in
export function stable(v) {
  if (Array.isArray(v)) return `[${v.map(x => stable(x ?? null)).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`;
  return JSON.stringify(v ?? null);
}
export function hash(s) { let a = 5381, b = 52711; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = (a * 33) ^ c; b = (b * 31) ^ c; } return `${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}-${s.length}`; }

const READ = ['pos', 'page', 'textPage', 'mode', 'progress', 'done', 'doneV', 'chapters', 'chLabel', 'finished', 'finishedAt'];
const ABOUT = ['added', 'type', 'author', 'fileName', 'size', 'pages']; // a phone may have its own (a renamed file); `kept` is what the account has, so phones don't take turns correcting it

// the phone's own record of a book -> what the account keeps. Never the book's text or its cover.
export function toRecord(m) {
  const r = { v: 1, title: m.title, titleAt: m.titleAt || 0, started: m.started || 0, opened: m.opened || 0, unfin: m.unfin || 0, cut: m.cut || {}, read: { at: m.readAt || 0, reset: m.resetAt || 0 } };
  for (const k of ABOUT) { const v = m.kept?.[k] ?? m[k]; if (v !== undefined) r[k] = v; }
  for (const k of READ) if (m[k] !== undefined && m[k] !== null) r.read[k] = m[k];
  r.finishes = [...(m.finishes || (m.finished ? [m.finishedAt || m.added || 0] : []))].sort((a, b) => a - b);
  r.notes = (m.notes || []).map(({ lost, ...n }) => n).sort((a, b) => (a.id < b.id ? -1 : 1));
  return r;
}
// ...and back into the phone's record. Things only this phone knows (id, cover, sum) are left alone.
export function toMeta(m, r) {
  const out = { ...m, title: r.title, titleAt: r.titleAt, started: r.started, opened: r.opened, unfin: r.unfin, cut: r.cut, readAt: r.read.at, resetAt: r.read.reset, finishes: r.finishes, notes: r.notes, kept: {} };
  for (const k of ABOUT) if (r[k] !== undefined) { out.kept[k] = r[k]; out[k] ??= r[k]; }
  for (const k of READ) { if (r.read[k] !== undefined) out[k] = r.read[k]; else delete out[k]; }
  return out;
}

// first: these two have never met (a new phone that was already used a little). Then the place further on wins,
// because "opened it to have a look" must not throw away half a book. After that, the latest place wins.
export function merge(a, b, first = false) {
  const pick = (x, y, by) => { const p = by(x), q = by(y); return p > q ? x : q > p ? y : stable(x) >= stable(y) ? x : y; };
  const far = first && a.read.reset === b.read.reset;
  const read = { ...(a.read.reset !== b.read.reset ? pick(a, b, r => r.read.reset) : pick(a, b, r => (far ? r.read.progress || 0 : r.read.at))).read };
  if (far) read.at = max(a.read.at, b.read.at);
  const unfin = max(a.unfin, b.unfin);
  if (a.read.reset === b.read.reset) { // "Start over" on one phone clears the chapters on both
    if (a.read.doneV === b.read.doneV && a.read.chapters === b.read.chapters) {
      const done = [...new Set([...(a.read.done || []), ...(b.read.done || [])])].sort((x, y) => x - y);
      if (done.length || read.done) read.done = done;
    }
    if (a.read.finished || b.read.finished) { read.finished = true; read.finishedAt = max(a.read.finished && a.read.finishedAt, b.read.finished && b.read.finishedAt); }
  }
  if (read.finished && unfin && (read.finishedAt || 0) <= unfin) read.finished = false; // taken off the finished shelf
  const cut = {};
  for (const c of [a.cut, b.cut]) for (const id in c || {}) cut[id] = max(cut[id], c[id]);
  const notes = new Map();
  for (const n of [...a.notes, ...b.notes]) { const had = notes.get(n.id); notes.set(n.id, had ? pick(had, n, when) : n); }
  for (const id in cut) if (notes.has(id) && when(notes.get(id)) <= cut[id]) notes.delete(id);
  const t = pick(a, b, r => r.titleAt || 0), base = pick(a, b, r => r.added ? -r.added : -Infinity);
  const start = [a.started, b.started].filter(Boolean);
  return {
    ...Object.fromEntries([...ABOUT, 'v'].map(k => [k, base[k] ?? a[k] ?? b[k]]).filter(([, v]) => v !== undefined)),
    title: t.title, titleAt: max(a.titleAt, b.titleAt),
    started: start.length ? Math.min(...start) : 0, opened: max(a.opened, b.opened), unfin, cut, read,
    finishes: [...new Set([...a.finishes, ...b.finishes])].filter(x => x > unfin).sort((x, y) => x - y),
    notes: [...notes.values()].sort((x, y) => (x.id < y.id ? -1 : 1)),
  };
}
