// Review notes on the text: highlights (4 colours), comments and suggested edits.
// Stored per book in meta.notes; anchored by block index + character offset (robust to re-opening).
// Exports: Word file with real comments / highlights / tracked changes, and highlights for marketing.
import { track } from './stats.js';
import { reviewedDocx, highlightsDocx, normMap } from './docxout.js';

const $ = s => document.querySelector(s);
const COLORS = ['yellow', 'green', 'pink', 'blue'];
const SNIP = 30;
let C;                 // context from app.js
let selRange = null;   // range the toolbar acts on
let filter = 'all';
let tapped = { id: '', at: 0, timer: 0 };

export function initNotes(ctx) {
  C = ctx;
  document.addEventListener('selectionchange', () => { clearTimeout(initNotes.t); initNotes.t = setTimeout(onSelection, 250); });
  C.scroller.addEventListener('scroll', () => { if (!$('#sel-bar').hidden) placeBar(); }, { passive: true });
  const bar = $('#sel-bar');
  bar.addEventListener('pointerdown', e => e.preventDefault()); // keep the selection when tapping the bar
  bar.addEventListener('mousedown', e => e.preventDefault());
  bar.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !selRange) return;
    e.stopPropagation();
    const range = selRange;
    if (b.dataset.color) create(range, { kind: 'hl', hl: true, color: b.dataset.color });
    if (b.dataset.act === 'comment') openEditor({ mode: 'comment', range });
    if (b.dataset.act === 'edit') openEditor({ mode: 'edit', range });
    if (b.dataset.act === 'copy') C.copy(range.toString()).then(() => C.toast('Copied'));
    clearSelection();
  });
  $('#anno-pop').addEventListener('click', onPopClick);
  $('#anno-edit').addEventListener('click', onEditClick);
  $('#notes-panel').addEventListener('click', onPanelClick);
}

/* ================= anchors ================= */
const blockOf = node => {
  const e = node.nodeType === 1 ? node : node.parentElement;
  const b = e?.closest(C.BLOCK_SEL);
  return b && C.content.contains(b) ? b : null;
};
function offsetIn(block, node, off) {
  const r = document.createRange(); r.setStart(block, 0); r.setEnd(node, off);
  return r.toString().length;
}
function pointAt(block, off) {
  const w = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  let n, pos = 0, last = null;
  while ((n = w.nextNode())) {
    const L = n.data.length;
    if (off <= pos + L) return { node: n, offset: off - pos };
    pos += L; last = n;
  }
  return last ? { node: last, offset: last.data.length } : { node: block, offset: 0 };
}
function anchorOf(range) {
  // shrink to text inside blocks
  let sb = blockOf(range.startContainer), eb = blockOf(range.endContainer);
  if (!sb || !eb) return null;
  const blocks = C.cur().blocks;
  const si = blocks.indexOf(sb), ei = blocks.indexOf(eb);
  if (si < 0 || ei < 0) return null;
  const so = offsetIn(sb, range.startContainer, range.startOffset);
  const eo = offsetIn(eb, range.endContainer, range.endOffset);
  const st = sb.textContent, et = eb.textContent;
  // across paragraphs, keep a space where the paragraph break was
  let text;
  if (si === ei) text = range.toString();
  else text = [st.slice(so), ...blocks.slice(si + 1, ei).filter(b => !b.querySelector(C.BLOCK_SEL)).map(b => b.textContent), et.slice(0, eo)].join(' ');
  text = text.replace(/\s+/g, ' ').trim();
  if (!text) return null;
  return {
    sb: si, so, eb: ei, eo, text,
    head: st.slice(so, so + SNIP * 2), tail: et.slice(Math.max(0, eo - SNIP * 2), eo),
    sr: st.length ? so / st.length : 0, er: et.length ? eo / et.length : 1,
  };
}
function rangeOf(n) {
  const blocks = C.cur().blocks;
  const sb = blocks[n.sb], eb = blocks[n.eb];
  if (!sb || !eb) return null;
  const a = pointAt(sb, n.so), b = pointAt(eb, n.eo);
  const r = document.createRange();
  try { r.setStart(a.node, a.offset); r.setEnd(b.node, b.offset); } catch { return null; }
  const got = normMap(r.toString()).t.replace(/ /g, ''), want = normMap(n.text).t.replace(/ /g, '');
  return got === want ? r : null;
}
// trim snippets to the normalised length the Word locator uses
function snippets(a) {
  const h = normMap(a.head).t.slice(0, SNIP), t = normMap(a.tail).t;
  a.head = h; a.tail = t.slice(Math.max(0, t.length - SNIP));
  return a;
}

/* ================= rendering ================= */
function wrap(n, range) {
  const texts = [];
  const root = range.commonAncestorContainer.nodeType === 3 ? range.commonAncestorContainer.parentNode : range.commonAncestorContainer;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let t;
  while ((t = w.nextNode())) {
    if (!range.intersectsNode(t) || !t.data.length) continue;
    if (!t.data.trim() && !blockOf(t)) continue; // whitespace between blocks
    if (t.parentElement.closest('.chap-mark')) continue;
    texts.push(t);
  }
  const marks = [];
  for (let node of texts) {
    let s = node === range.startContainer ? range.startOffset : 0;
    let e = node === range.endContainer ? range.endOffset : node.data.length;
    if (e <= s) continue;
    if (e < node.data.length) node.splitText(e);
    if (s > 0) node = node.splitText(s);
    const m = document.createElement('mark');
    m.dataset.id = n.id;
    m.className = `nt c-${n.color}${n.kind === 'edit' ? ' ed' : ''}${n.hl ? ' hl' : ''}${n.comment ? ' cm' : ''}`;
    node.parentNode.insertBefore(m, node); m.appendChild(node);
    marks.push(m);
  }
  const last = marks[marks.length - 1];
  if (last) {
    last.classList.add('end');
    if (n.kind === 'edit') last.dataset.new = n.repl ? ` ${n.repl}` : '';
  }
  return marks.length;
}
function unwrap(id) {
  document.querySelectorAll(`#r-content mark[data-id="${id}"]`).forEach(m => {
    const p = m.parentNode;
    while (m.firstChild) p.insertBefore(m.firstChild, m);
    m.remove(); p.normalize();
  });
}
// after a book opens: draw every saved note
export function renderAll() {
  const notes = C.cur().meta.notes || [];
  let lost = 0;
  for (const n of notes) {
    const r = rangeOf(n);
    if (r) wrap(n, r); else { n.lost = true; lost++; }
  }
  if (lost) C.toast(`${lost} note(s) couldn't be placed in this version of the file`);
}

/* ================= selection toolbar ================= */
function onSelection() {
  const sel = window.getSelection();
  if (!C.cur() || C.cur().kind !== 'text' || !sel.rangeCount || sel.isCollapsed) { $('#sel-bar').hidden = true; selRange = null; return; }
  const r = sel.getRangeAt(0);
  if (!C.content.contains(r.commonAncestorContainer) || !r.toString().trim()) { $('#sel-bar').hidden = true; selRange = null; return; }
  selRange = r.cloneRange();
  $('#sel-bar').hidden = false;
  placeBar();
}
function placeBar() {
  if (!selRange) return;
  const rect = selRange.getBoundingClientRect(), bar = $('#sel-bar');
  const h = bar.offsetHeight || 52, vh = window.innerHeight;
  let top = rect.bottom + 14;                       // below: the iPhone menu sits above the selection
  if (top + h > vh - 90) top = rect.top - h - 60;
  top = Math.min(Math.max(60, top), vh - h - 90);
  bar.style.top = `${top}px`;
}
function clearSelection() { window.getSelection().removeAllRanges(); $('#sel-bar').hidden = true; selRange = null; }

/* ================= create / edit / delete ================= */
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
function create(range, props) {
  const a = anchorOf(range);
  if (!a) { C.toast('Select text inside the book'); return null; }
  const m = C.cur().meta;
  const n = { id: uid(), ...snippets(a), at: new Date().toISOString(), author: C.settings.author || '', color: 'yellow', ...props };
  n.ch = C.chapterOf(C.cur().blocks[a.sb]);
  (m.notes = m.notes || []).push(n);
  const r = rangeOf(n);
  if (r) wrap(n, r);
  C.save();
  updateCount();
  track(props.comment ? 'Read.comment' : 'Read.highlight');
  if (props.kind === 'hl' && !props.comment) C.toast('Highlighted. Double tap it to make a picture.');
  return n;
}
function update(n) {
  n.edited = Date.now();
  unwrap(n.id);
  const r = rangeOf(n); if (r) wrap(n, r);
  C.save(); updateCount();
}
function remove(id) {
  const m = C.cur().meta;
  m.notes = (m.notes || []).filter(n => n.id !== id);
  (m.cut ||= {})[id] = Date.now(); // so it also goes away on the reader's other phones
  unwrap(id); C.save(); updateCount();
}
const byId = id => (C.cur().meta.notes || []).find(n => n.id === id);
export function updateCount() {
  const k = (C.cur()?.meta.notes || []).length;
  const b = $('#notes-count'); if (b) { b.textContent = k || ''; b.hidden = !k; }
}

/* ---- tap on a note in the text ---- */
export function handleTap(e) {
  const m = e.target.closest('#r-content mark[data-id]');
  if (!m || !window.getSelection().isCollapsed) return false;
  const n = byId(m.dataset.id); if (!n) return false;
  clearTimeout(tapped.timer);
  if (tapped.id === n.id && Date.now() - tapped.at < 380) { tapped.id = ''; makeQuote(n); return true; } // double tap: a picture to share
  tapped = { id: n.id, at: Date.now(), timer: setTimeout(() => { if (C.cur() && byId(n.id)) { $('#toast').hidden = true; showPop(n); } }, 300) };
  return true;
}
function makeQuote(n) {
  $('#anno-pop').hidden = true; clearSelection();
  C.quote({ text: n.text, title: C.cur().meta.title, author: C.cur().meta.author || '' });
}
const kindLabel = n => n.kind === 'edit' ? 'Suggested edit' : n.comment ? 'Comment' : 'Highlight';
function showPop(n) {
  const p = $('#anno-pop');
  p.dataset.id = n.id;
  p.querySelector('.ap-kind').textContent = kindLabel(n);
  p.querySelector('.ap-quote').textContent = n.text.length > 240 ? n.text.slice(0, 240) + '…' : n.text;
  const body = p.querySelector('.ap-body');
  body.textContent = '';
  if (n.kind === 'edit') { const d = document.createElement('div'); d.className = 'ap-repl'; d.textContent = n.repl ? `Change to: ${n.repl}` : 'Delete this'; body.appendChild(d); }
  if (n.comment) { const d = document.createElement('div'); d.className = 'ap-comment'; d.textContent = n.comment; body.appendChild(d); }
  p.querySelector('.ap-meta').textContent = [n.author, new Date(n.at).toLocaleDateString()].filter(Boolean).join(' · ');
  p.querySelectorAll('[data-color]').forEach(b => b.classList.toggle('on', b.dataset.color === n.color && n.hl));
  p.querySelector('[data-act="edit"]').textContent = n.kind === 'edit' ? 'Change edit' : n.comment ? 'Edit comment' : 'Add comment';
  p.hidden = false;
}
function onPopClick(e) {
  const b = e.target.closest('button'); if (!b) return;
  e.stopPropagation();
  const p = $('#anno-pop'), n = byId(p.dataset.id);
  if (b.dataset.act === 'close' || !n) { p.hidden = true; return; }
  if (b.dataset.act === 'quote') { makeQuote(n); return; }
  if (b.dataset.color) { n.color = b.dataset.color; n.hl = true; update(n); showPop(n); return; }
  if (b.dataset.act === 'edit') { p.hidden = true; openEditor({ mode: n.kind === 'edit' ? 'edit' : 'comment', note: n }); return; }
  if (b.dataset.act === 'delete') { if (confirm('Delete this note?')) { remove(n.id); p.hidden = true; } return; }
}

/* ---- comment / edit sheet ---- */
let editing = null;
function openEditor({ mode, range, note }) {
  const s = $('#anno-edit');
  const quote = note ? note.text : range.toString().replace(/\s+/g, ' ').trim();
  editing = { mode, range: range ? range.cloneRange() : null, note };
  s.querySelector('.ae-title').textContent = mode === 'edit' ? 'Suggest an edit' : 'Comment';
  s.querySelector('.ae-quote').textContent = quote.length > 200 ? quote.slice(0, 200) + '…' : quote;
  s.querySelector('.ae-repl-row').hidden = mode !== 'edit';
  s.querySelector('#ae-repl').value = note ? (note.repl || '') : (mode === 'edit' ? quote : '');
  s.querySelector('#ae-comment').value = note?.comment || '';
  s.querySelector('#ae-comment').placeholder = mode === 'edit' ? 'Why? (optional)' : 'Write a comment…';
  s.querySelector('#ae-name').value = C.settings.author || '';
  s.querySelector('.ae-name-row').hidden = !!C.settings.author;
  s.hidden = false;
  setTimeout(() => (mode === 'edit' ? s.querySelector('#ae-repl') : s.querySelector('#ae-comment')).focus(), 50);
}
function onEditClick(e) {
  const b = e.target.closest('button'); if (!b) return;
  e.stopPropagation();
  const s = $('#anno-edit');
  if (b.dataset.act === 'cancel') { s.hidden = true; editing = null; return; }
  if (b.dataset.act !== 'save' || !editing) return;
  const name = s.querySelector('#ae-name').value.trim();
  if (name && name !== C.settings.author) { C.settings.author = name; C.saveSettings(); }
  const comment = s.querySelector('#ae-comment').value.trim();
  const repl = s.querySelector('#ae-repl').value.trim();
  if (editing.mode === 'comment' && !comment && !editing.note) { C.toast('Write a comment first'); return; }
  if (editing.note) {
    const n = editing.note;
    n.comment = comment;
    if (editing.mode === 'edit') n.repl = repl;
    if (!n.author) n.author = C.settings.author || '';
    update(n);
  } else if (editing.mode === 'edit') {
    if (repl === editing.range.toString().replace(/\s+/g, ' ').trim()) { C.toast('Change the text to suggest an edit'); return; }
    create(editing.range, { kind: 'edit', color: 'pink', repl, comment });
  } else {
    create(editing.range, { kind: 'hl', hl: false, color: 'yellow', comment });
  }
  s.hidden = true; editing = null;
}

/* ================= notes panel ================= */
export function openNotesPanel() {
  $('#anno-pop').hidden = true;
  renderPanel();
  C.openPanel('#notes-panel');
}
function inFilter(n) {
  if (filter === 'all') return true;
  if (filter === 'hl') return n.hl;
  if (filter === 'comment') return !!n.comment;
  if (filter === 'edit') return n.kind === 'edit';
  return n.hl && n.color === filter;
}
const ordered = () => (C.cur().meta.notes || []).slice().sort((a, b) => a.sb - b.sb || a.so - b.so);
function renderPanel() {
  const p = $('#notes-panel');
  p.querySelectorAll('[data-filter]').forEach(b => b.classList.toggle('active', b.dataset.filter === filter));
  const list = p.querySelector('.notes-list');
  list.textContent = '';
  const items = ordered().filter(inFilter);
  p.querySelector('.notes-who').textContent = C.settings.author ? `Commenting as ${C.settings.author}` : 'Set your name';
  if (!items.length) { list.innerHTML = '<li class="empty">Nothing yet. Select text in the book to highlight, comment or suggest an edit.</li>'; return; }
  for (const n of items) {
    const li = document.createElement('li');
    li.className = `note-item c-${n.color}`; li.dataset.id = n.id;
    const k = document.createElement('div'); k.className = 'ni-kind'; k.textContent = `${kindLabel(n)}${n.ch ? ' · ' + n.ch : ''}${n.lost ? ' · not found' : ''}`;
    const q = document.createElement('div'); q.className = 'ni-quote'; q.textContent = n.text;
    li.append(k, q);
    if (n.kind === 'edit') { const d = document.createElement('div'); d.className = 'ni-repl'; d.textContent = n.repl ? `Change to: ${n.repl}` : 'Delete this'; li.appendChild(d); }
    if (n.comment) { const d = document.createElement('div'); d.className = 'ni-comment'; d.textContent = n.comment; li.appendChild(d); }
    list.appendChild(li);
  }
}
async function onPanelClick(e) {
  const f = e.target.closest('[data-filter]');
  if (f) { filter = f.dataset.filter; renderPanel(); return; }
  if (e.target.closest('.notes-who')) {
    const name = prompt('Your name for comments', C.settings.author || '');
    if (name !== null) { C.settings.author = name.trim(); C.saveSettings(); renderPanel(); }
    return;
  }
  const act = e.target.closest('[data-nact]')?.dataset.nact;
  if (act === 'word') return exportWord();
  if (act === 'hl-word') return exportHighlights('word');
  if (act === 'hl-copy') return exportHighlights('copy');
  const li = e.target.closest('.note-item');
  if (li) {
    const m = document.querySelector(`#r-content mark[data-id="${li.dataset.id}"]`);
    if (!m) { C.toast('This note is no longer in the text'); return; }
    C.closePanels();
    C.jumpToEl(m);
    m.classList.add('flash'); setTimeout(() => m.classList.remove('flash'), 1600);
  }
}

/* ================= exports ================= */
async function exportWord() {
  const cur = C.cur(), notes = (cur.meta.notes || []).filter(n => !n.lost);
  if (!notes.length) { C.toast('No notes to export yet'); return; }
  C.busy(true, 'Making Word file…');
  try {
    const isDocx = cur.meta.type === 'docx';
    const blocks = cur.blocks.map(b => ({ text: b.textContent, head: b.matches('h1,h2,h3,[data-head]'), container: !!b.querySelector(C.BLOCK_SEL) || b.matches('img,svg,hr,tr') }));
    const { blob, placed, missed } = await reviewedDocx({ source: isDocx ? cur.blob : null, blocks, notes, author: C.settings.author, lang: cur.lang });
    const base = (cur.meta.fileName || cur.meta.title).replace(/\.(docx|epub|txt)$/i, '');
    const who = (C.settings.author || '').replace(/[\\/:*?"<>|.()]/g, '').trim();
    await C.share(blob, `${base} - reviewed${who ? ' by ' + who : ''}.docx`);
    C.toast(missed.length ? `${placed} notes in Word · ${missed.length} couldn't be placed` : `${placed} notes in the Word file`, 3500);
  } catch (err) {
    console.error(err); C.toast('Could not make the Word file: ' + err.message, 4000);
  } finally { C.busy(false); }
}
async function exportHighlights(how) {
  const cur = C.cur();
  const items = ordered().filter(n => n.hl && (filter === 'all' || filter === 'hl' || filter === n.color || filter === 'comment' && n.comment));
  if (!items.length) { C.toast('No highlights yet'); return; }
  if (how === 'copy') {
    const txt = items.map(n => `“${n.text}”${n.ch ? `\n— ${n.ch}` : ''}${n.comment ? `\n(${n.comment})` : ''}`).join('\n\n');
    await C.copy(`${cur.meta.title}\n\n${txt}`);
    C.toast(`Copied ${items.length} highlights`);
    return;
  }
  C.busy(true, 'Making Word file…');
  try {
    const blob = await highlightsDocx({ title: cur.meta.title, author: cur.meta.author, items, lang: cur.lang });
    await C.share(blob, `${cur.meta.title} - highlights.docx`);
  } finally { C.busy(false); }
}
