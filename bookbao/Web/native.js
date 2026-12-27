// Bridge to the iPhone app. In a plain browser `native` is null and everything falls back to web features,
// which is also how the page is tested without a Mac.
const h = window.webkit?.messageHandlers?.bao;
export const native = h ? (name, args = {}) => h.postMessage({ name, ...args }) : null;
export const haptic = kind => { if (native) native('haptic', { kind }); };

const handlers = new Map();
export const onNative = (type, fn) => handlers.set(type, fn);
window.bao = { on: e => handlers.get(e.type)?.(e) }; // called by the app

export const toBase64 = blob => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(r.result.slice(r.result.indexOf(',') + 1));
  r.onerror = () => rej(r.error);
  r.readAsDataURL(blob);
});
