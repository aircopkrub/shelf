import { native, toBase64 } from './native.js';
// Tiny IndexedDB wrapper. Two stores:
//   meta  — one small record per item (title, type, progress, cover…), listed in the library
//   files — the original file Blob, loaded only when the item is opened
const DB_NAME = 'bookbao';
const DB_VER = 1;
const urls = new Map();
let dbp;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VER);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('files')) db.createObjectStore('files');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

function tx(store, mode, fn) {
  return open().then(db => new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    let out;
    t.oncomplete = () => resolve(out);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('Transaction aborted'));
    const r = fn(t.objectStore(store));
    if (r) r.onsuccess = () => { out = r.result; };
  }));
}

const web = {
  allMeta: () => tx('meta', 'readonly', s => s.getAll()),
  getMeta: id => tx('meta', 'readonly', s => s.get(id)),
  putMeta: m => tx('meta', 'readwrite', s => s.put(m)),
  getFile: id => tx('files', 'readonly', s => s.get(id)),
  async add(meta, blob) {
    const d = await open();
    return new Promise((resolve, reject) => {
      const t = d.transaction(['meta', 'files'], 'readwrite');
      t.objectStore('files').put(blob, meta.id);
      t.objectStore('meta').put(meta);
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error || new Error('Could not save (storage full?)'));
    });
  },
  putFile: (id, blob) => tx('files', 'readwrite', s => s.put(blob, id)),
  create: (meta, blob) => web.add(meta, blob),
  async setCover(m, blob) { if (blob) m.ownCover = blob; else delete m.ownCover; m.coverAt = blob ? Date.now() : 0; urls.delete(m.id); await web.putMeta(m); },
  getText: async id => tx('files', 'readonly', s => s.get(`${id}-text`)),
  putText: (id, json) => tx('files', 'readwrite', s => s.put(json, `${id}-text`)),
  // a finished book leaves its cover and its place in the count behind
  async retire(m, as = { gone: true, notes: [] }) { await tx('files', 'readwrite', s => s.delete(m.id)); await tx('files', 'readwrite', s => s.delete(`${m.id}-text`)); await web.putMeta({ ...m, ...as }); },
  addMeta: m => web.putMeta(m), // a book known from the account, without its file
  async remove(id) {
    const d = await open();
    return new Promise((resolve, reject) => {
      const t = d.transaction(['meta', 'files'], 'readwrite');
      t.objectStore('files').delete(id);
      t.objectStore('files').delete(`${id}-text`);
      t.objectStore('meta').delete(id);
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error);
    });
  },
};

// In the app: real files in the app's own storage, kept by Swift (App/Store.swift).
const app = {
  allMeta: async () => JSON.parse(await native('allMeta')),
  getMeta: async id => JSON.parse(await native('getMeta', { id })),
  putMeta: ({ cover, ...m }) => native('putMeta', { id: m.id, json: JSON.stringify(m) }),
  getFile: async id => { const r = await fetch(`_book/${id}`); return r.ok ? r.blob() : null; },
  async add({ cover, ...m }, token) { // token = the imported file waiting in the inbox
    m.hasCover = !!cover;
    await native('addBook', { id: m.id, token, json: JSON.stringify(m), cover: cover ? await toBase64(cover) : '' });
  },
  // books written in the app
  create: async (meta, blob) => native('newBook', { id: meta.id, json: JSON.stringify(meta), text: await blob.text() }),
  putFile: async (id, blob) => native('saveBook', { id, text: await blob.text() }),
  // the words of a PDF, worked out once
  getText: async id => { const r = await fetch(`_book/${id}-text`); return r.ok ? r.text() : null; },
  putText: (id, json) => native('putText', { id, text: json }),
  async retire(m, as = { gone: true, notes: [] }) { await app.putMeta({ ...m, ...as }); await native('retireBook', { id: m.id }); },
  addMeta: m => native('addMeta', { id: m.id, json: JSON.stringify(m) }),
  // a cover the reader chose sits beside the book's own, so the original can come back
  async setCover(m, blob) {
    await native('setCover', { id: m.id, data: blob ? await toBase64(blob) : '' });
    m.coverAt = blob ? Date.now() : 0;
    await app.putMeta(m);
  },
  remove: id => native('removeBook', { id }),
};
export const db = native ? app : web;

export function coverSrc(m) {
  if (native) return m.coverAt ? `_cover/${m.id}-own?${m.coverAt}` : m.hasCover ? `_cover/${m.id}` : '';
  const pic = m.ownCover || m.cover;
  if (!pic) return '';
  if (!urls.has(m.id)) urls.set(m.id, URL.createObjectURL(pic));
  return urls.get(m.id);
}
