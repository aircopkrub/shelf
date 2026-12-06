// Tiny IndexedDB wrapper. Two stores:
//   meta  — one small record per item (title, type, progress, cover…), listed on the shelf
//   files — the original file Blob, loaded only when the item is opened
const DB_NAME = 'shelf-reader';
const DB_VER = 1;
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

export const db = {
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
  async remove(id) {
    const d = await open();
    return new Promise((resolve, reject) => {
      const t = d.transaction(['meta', 'files'], 'readwrite');
      t.objectStore('files').delete(id);
      t.objectStore('meta').delete(id);
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error);
    });
  },
};
