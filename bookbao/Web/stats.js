// Counts what people use, so we know what to fix and what helps. Never titles, text, notes, file names or who someone is.
// The app (Stats.swift) checks every name and value against its own list before anything leaves the phone.
import { native } from './native.js';

let on = localStorage.getItem('stats') !== 'off';
export const statsOn = () => on;
export function setStats(v) { on = v; localStorage.setItem('stats', v ? 'on' : 'off'); if (native) native('statsOn', { on: v }); }
export function track(name, props = {}) {
  if (!on) return;
  if (native) native('track', { event: name, props });
  else (window.__stats ||= []).push([name, props]); // for tests in a browser
}
// 1-5 one by one, then in groups: enough to see where people stop
export const group = n => (n <= 5 ? String(n) : n <= 10 ? '6-10' : n <= 25 ? '11-25' : n <= 100 ? '26-100' : '100+');
