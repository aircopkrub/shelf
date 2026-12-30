import { db } from './db.js';
import { coverEl, shrinkCover } from './covers.js';
import { showFinish, closeFinish } from './finish.js';
import { initWriting, newBook, openWriting, backWriting, isWriting, chooseExport } from './write.js';
import { detectLang, pieceLang, isRTL, langName, sameLang } from './lang.js';
import { native, haptic, onNative, toBase64 } from './native.js';
import { bao, hop } from './bao.js';
import { detectType, baseName, readMeta, loadBook } from './formats.js';
import { readPdf, scanPdf, pdfBook, PDF_TEXT_V } from './pdftext.js';
import { track, group, statsOn, setStats } from './stats.js';
import { initShop, shopKnown, roomFor, countShelf, askToPay, showUpgrade, closeUpgrade } from './upgrade.js';
import { initAccount, draftDeleted, showAccount, closeAccount, signedIn, canSignIn, nudge, sync, adopt } from './account.js';
import { showQuote, closeQuote } from './quote.js';
import { PdfViewer, pdfThumbnail } from './pdfview.js';
import { initNotes, renderAll as renderNotes, handleTap as noteTap, openNotesPanel, updateCount as updateNoteCount } from './notes.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

/* ================= settings ================= */
const APP_VERSION = '0.7.1';
const DEFAULTS = { size: 19, line: 1.7, margin: 6, font: 'sans', theme: 'light', align: 'start', dim: 0, tap: 'off', indent: 'small' };
const settings = { ...DEFAULTS, ...JSON.parse(localStorage.getItem('reader-settings') || '{}') };
// one-time: side-tap scrolling used to default to on; it caused accidental jumps while reading
if (!settings.m1) { settings.tap = 'off'; settings.m1 = 1; localStorage.setItem('reader-settings', JSON.stringify(settings)); }
const saveSettings = () => localStorage.setItem('reader-settings', JSON.stringify(settings));

const THEME_COLORS = { light: '#ffffff', sepia: '#f6ead2', green: '#dff0db', dark: '#222b3a', black: '#000000' };
function applyTheme() {
  document.body.dataset.theme = settings.theme;
  document.querySelector('meta[name=theme-color]').content = THEME_COLORS[settings.theme];
  if (native) native('theme', { bg: THEME_COLORS[settings.theme], dark: settings.theme === 'dark' || settings.theme === 'black' });
}
applyTheme();

/* ================= ui helpers ================= */
let toastTimer;
function toast(msg, ms = 2600, cls = '') {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false; t.className = 'toast ' + cls;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}
function busy(on, text = 'Opening…') { $('#busy').hidden = !on; $('#busy-text').textContent = text; }
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const fmtSize = b => b > 1e9 ? (b / 1e9).toFixed(1) + ' GB' : b > 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB';
const IS_IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const icon = n => `<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;

/* ================= library ================= */
let tab = 'books';
let items = [], finished = []; // finished: every book read to the end, also ones deleted since
const finishesOf = m => m.finishes || (m.finished ? [m.finishedAt || m.opened || m.added] : []);
function markFinished(m) { const f = finishesOf(m); m.finished = true; m.finishedAt = m.readAt = Date.now(); m.finishes = [...f, m.finishedAt]; nudge(); track('Book.finished', { kind: m.type, books: group(finished.length + 1) }); }

async function refreshLibrary() {
  const all = await db.allMeta();
  items = all.filter(m => !m.gone && !m.away); // away: only known from the account, its file isn't here
  finished = all.filter(m => m.type !== 'draft' && finishesOf(m).length);
  countShelf(items);
  const n = finished.length;
  $('#btn-done').hidden = !n; $('#btn-done span').innerHTML = `${n}<i> finished</i>`; $('#btn-done').setAttribute('aria-label', `${n} finished`);
  renderGrid();
  renderHello();
  const total = items.reduce((n, m) => n + (m.size || 0), 0);
  $('#btn-unlock').hidden = !askToPay();
  const me = $('#btn-account'); me.hidden = !canSignIn(); me.classList.toggle('on', signedIn()); me.setAttribute('aria-label', signedIn() ? 'Your account' : 'Sign in to keep your place');
  $('#btn-stats').textContent = `Help improve Baomark: ${statsOn() ? 'on' : 'off'}`;
  $('#storage-info').textContent = items.length ? `${items.length} file${items.length === 1 ? '' : 's'}, ${fmtSize(total)}. ${signedIn() ? 'Uploaded files are only on this phone.' : 'Kept only on this phone.'} Baomark ${APP_VERSION}` : `Baomark ${APP_VERSION}`;
}

const pctOf = m => (m.finished ? 100 : Math.round((m.progress || 0) * 100));

const shelfOf = m => (m.type === 'pdf' ? 'pdf' : m.type === 'draft' ? 'write' : 'books');

function renderGrid() {
  const q = $('#search').value.trim().toLowerCase();
  const sort = $('#sort').value;
  let list = items.filter(m => q || tab === shelfOf(m)); // a search looks everywhere
  if (q) list = list.filter(m => (m.title + ' ' + (m.author || '')).toLowerCase().includes(q));
  list.sort((a, b) => sort === 'title' ? a.title.localeCompare(b.title, ['th', 'en'])
    : sort === 'added' ? b.added - a.added
    : (b.opened || b.added) - (a.opened || a.added));

  const grid = $('#grid');
  grid.textContent = '';
  $('#empty').hidden = list.length > 0;
  if (!list.length) {
    $('.empty-bao').innerHTML = bao('sleep');
    $('.empty-title').textContent = q ? 'No book by that name' : tab === 'pdf' ? 'No PDFs yet' : tab === 'write' ? 'Nothing written yet' : 'No books yet';
    $('#empty p:last-child').textContent = !q && tab === 'write' ? 'Tap Add a book, then Write a book, to start your own book, chapter by chapter. Send it out as Word, EPUB or PDF whenever you like.' : 'Add an EPUB, Word, text or PDF file from your phone. It stays on this phone and works with no internet.';
  }
  for (const m of list) {
    const card = document.createElement('div');
    card.className = 'card' + (m.finished && m.type !== 'draft' ? ' finished' : '');
    card.dataset.id = m.id;
    const open = document.createElement('button');
    open.className = 'open'; open.type = 'button';
    open.appendChild(coverEl(m));
    const t = document.createElement('span'); t.className = 't'; t.textContent = m.title; open.appendChild(t);
    card.appendChild(open);
    const row = document.createElement('div'); row.className = 'c-meta';
    const draft = m.type === 'draft', p = draft ? 0 : pctOf(m), a = document.createElement('span'); a.className = 'a';
    if (draft) a.textContent = `${(m.words || 0).toLocaleString('en')} words`;
    else if (m.finished) a.innerHTML = icon('check') + 'Finished';
    else if (!m.opened) a.textContent = 'New';
    else if (m.type === 'pdf' && m.mode !== 'text') a.textContent = `${p}%`;
    else if (m.chapters > 1 && !m.done?.length) a.textContent = 'Started';
    else if (m.chapters > 1) a.textContent = `${(m.done || []).length} of ${m.chapters} ch.`;
    else a.textContent = `${p}%`;
    const more = document.createElement('button');
    more.className = 'more'; more.type = 'button'; more.innerHTML = icon('more'); more.setAttribute('aria-label', `Options for ${m.title}`);
    row.append(a, more); card.appendChild(row);
    if (p > 0 && !m.finished) {
      const bar = document.createElement('div'); bar.className = 'bar-prog'; bar.innerHTML = `<i style="width:${p}%"></i>`;
      open.querySelector('.cover').appendChild(bar);
    }
    grid.appendChild(card);
  }
}

/* ---- Bao and the book you're in the middle of ---- */
let nowReading = null, sayAt = 0;
function lines() {
  const m = nowReading, h = new Date().getHours();
  if (!items.length) return ['Hi, I\'m Bao! Give me a book and I\'ll keep your page.'];
  const out = [];
  if (m?.type === 'draft') out.push(m.words ? `${m.words.toLocaleString('en')} words so far. What happens next?` : 'A blank page! My favourite.');
  else if (m && m.chapters > 1) {
    const left = m.chapters - (m.done || []).length;
    out.push(left === 1 ? 'One last chapter. I\'m not ready!' : left === m.chapters ? 'Fresh book! Let\'s go.' : `${left} chapters to go. No rush.`);
  } else if (m) out.push('I kept your page warm.');
  out.push(h < 5 || h >= 22 ? 'Just one more chapter, then sleep.' : h < 11 ? 'Morning! A few pages with coffee?' : h < 17 ? 'Good time for a chapter.' : 'Long day? Let\'s read.');
  const done = finished.length;
  if (done) out.push(done === 1 ? 'You finished a whole book. Proud of you.' : `${done} books finished. Proud of you.`);
  out.push('Too tired to read? Open a book and tap Listen.');
  return out;
}
function renderHello() {
  nowReading = items.filter(m => m.opened && (!m.finished || m.type === 'draft')).sort((a, b) => b.opened - a.opened)[0] || null;
  $('#lib-bao').innerHTML = bao(items.length ? 'read' : 'wave');
  const all = lines();
  $('#bubble').textContent = all[sayAt % all.length];
  const c = $('#continue'), m = nowReading;
  c.hidden = !m;
  if (!m) return;
  c.querySelector('.c-cover').replaceChildren(coverEl(m));
  c.querySelector('b').textContent = m.title;
  c.querySelector('.c-ch').textContent = m.type === 'pdf' && m.mode !== 'text' ? `Page ${m.page || 1} of ${m.pages || '?'}` : m.chLabel || m.author || '';
  const draft = m.type === 'draft';
  c.querySelector('.c-text small').textContent = draft ? 'Keep writing' : 'Keep reading';
  c.querySelector('.c-bar').hidden = draft;
  if (draft) { c.querySelector('.c-pct').textContent = `${(m.words || 0).toLocaleString('en')} words`; return; }
  c.querySelector('.c-bar i').style.width = pctOf(m) + '%';
  c.querySelector('.c-pct').textContent = pctOf(m) + '%';
}
$('#continue').addEventListener('click', () => { if (nowReading) openItem(nowReading.id); });
$('#lib-bao').addEventListener('click', () => {
  sayAt++; const all = lines();
  $('#bubble').textContent = all[sayAt % all.length];
  $('#bubble').animate([{ transform: 'scale(.92)', opacity: .3 }, { transform: 'none', opacity: 1 }], { duration: 220, easing: 'ease-out' });
  hop($('#lib-bao')); haptic('light');
});
const showSearch = on => {
  $('.lib-search').hidden = !on; $('#library').classList.toggle('searching', on);
  if (on) $('#search').focus(); else { $('#search').value = ''; renderGrid(); }
};
$('#btn-search').addEventListener('click', () => showSearch(true));
$('#search-x').addEventListener('click', () => showSearch(false));

$('#grid').addEventListener('click', e => {
  const card = e.target.closest('.card');
  if (!card) return;
  if (e.target.closest('.more')) { showMenu(card.dataset.id); return; }
  openItem(card.dataset.id);
});
$('#grid').addEventListener('contextmenu', e => {
  const card = e.target.closest('.card');
  if (card) { e.preventDefault(); showMenu(card.dataset.id); }
});

function closeMenu() { $$('.menu, .menu-scrim').forEach(m => m.remove()); }
function showMenu(id) {
  closeMenu();
  const m = items.find(x => x.id === id);
  const scrim = document.createElement('div'); scrim.className = 'menu-scrim'; scrim.addEventListener('click', closeMenu);
  const menu = document.createElement('div');
  menu.className = 'menu';
  const draft = m.type === 'draft';
  menu.innerHTML = `<div class="menu-head"><div><b></b><small></small></div></div>
    ${draft ? '<button data-a="open">Write</button><button data-a="read">Read</button>' : '<button data-a="open">Read</button><button data-a="rename">Rename</button>'}
    <button data-a="cover">Change the cover</button>${m.coverAt && !draft ? '<button data-a="uncover">Use the original cover</button>' : ''}
    ${m.finished && !draft ? '<button data-a="party">See the finished cover</button>' : ''}${!m.finished && !draft ? '<button data-a="finish">Mark as finished</button>' : ''}
    ${draft ? '<button data-a="export">Export as Word, EPUB, PDF…</button>' : '<button data-a="save">Share a copy</button><button data-a="reset">Start over from page one</button>'}
    <button data-a="delete" class="danger">Delete</button><button data-a="close" class="quiet">Close</button>`;
  menu.querySelector('.menu-head').prepend(coverEl(m));
  menu.querySelector('b').textContent = m.title;
  menu.querySelector('small').textContent = [m.author, { epub: 'EPUB', docx: 'Word', txt: 'Text', pdf: 'PDF', draft: 'Written here' }[m.type], fmtSize(m.size)].filter(Boolean).join(' · ');
  document.body.append(scrim, menu);
  menu.addEventListener('click', async e => {
    const a = e.target.dataset.a;
    if (!a) return;
    closeMenu();
    if (a === 'open') openItem(id);
    if (a === 'read') openItem(id, true);
    if (a === 'cover') changeCover(m, refreshLibrary);
    if (a === 'uncover') { await db.setCover(m, null); refreshLibrary(); }
    if (a === 'finish') { markFinished(m); m.progress = 1; await db.putMeta(m); await refreshLibrary(); celebrate(m, true, finished.length); }
    if (a === 'party') celebrate(m, true);
    if (a === 'export') chooseExport(m);
    if (a === 'rename') {
      const t = prompt('New title', m.title);
      if (t && t.trim()) { m.title = t.trim(); m.titleAt = Date.now(); await db.putMeta(m); refreshLibrary(); nudge(); }
    }
    if (a === 'reset' && confirm('Start this book over? Your place and finished chapters are cleared. Notes stay.')) {
      m.progress = 0; m.pos = null; m.page = 1; m.done = []; m.finishes = finishesOf(m); m.finished = false; m.chLabel = ''; m.resetAt = m.readAt = Date.now(); await db.putMeta(m); refreshLibrary(); nudge();
    }
    if (a === 'save') saveCopy(m);
    const kept = !draft && finishesOf(m).length;
    if (a === 'delete' && confirm(`Delete "${m.title}" from ${signedIn() && draft ? 'this phone and your account' : 'this phone'}? ${draft ? 'Everything written in it goes too.' : signedIn() ? 'Your place and notes stay in your account.' : 'Its notes go too.'}${kept ? ' It stays in your finished count.' : ''}`)) { m.finishes = finishesOf(m); if (signedIn() && !draft) { await db.retire(m, kept ? { gone: true } : { away: true }); } else if (kept) await db.retire(m); else { await db.remove(id); if (draft) draftDeleted(id); } track('Book.deleted', { kind: m.type }); refreshLibrary(); nudge(); }
  });
}

// a short list of choices: [label, run, class, hint]
function sheet(title, options) {
  closeMenu();
  const scrim = document.createElement('div'); scrim.className = 'menu-scrim'; scrim.addEventListener('click', closeMenu);
  const menu = document.createElement('div'); menu.className = 'menu';
  menu.innerHTML = '<div class="menu-head"><div><b></b></div></div>';
  menu.querySelector('b').textContent = title;
  for (const [label, run, cls = '', hint] of [...options.filter(Boolean), ['Close', null, 'quiet']]) {
    const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.textContent = label;
    if (hint) { const s = document.createElement('small'); s.textContent = hint; b.append(s); }
    b.addEventListener('click', () => { closeMenu(); run?.(); });
    menu.append(b);
  }
  document.body.append(scrim, menu);
}

/* ---- covers ---- */
let coverFor = null;
function changeCover(m, after) { // the phone offers its photos, the camera and Files
  coverFor = { m, after };
  $('#cover-input').value = '';
  $('#cover-input').click();
}
$('#cover-input').addEventListener('change', async e => {
  const file = e.target.files[0], job = coverFor;
  if (!file || !job) return;
  busy(true, 'Changing the cover…');
  try { await db.setCover(job.m, await shrinkCover(file)); track('Cover.changed'); haptic('success'); await job.after(); } catch (err) { console.error(err); toast(err.message || 'Could not use that picture', 4000); } finally { busy(false); }
});

/* ---- a book is done: its whole cover, big ---- */
const daysSince = t => Math.max(1, Math.ceil((Date.now() - t) / 864e5));
function celebrate(m, again = false, place = 0) {
  $('#toast').hidden = true;
  const n = m.type === 'pdf' ? m.pages : m.chapters, what = m.type === 'pdf' ? 'pages' : n === 1 ? 'chapter' : 'chapters';
  const days = m.finishedAt && m.started ? Math.max(1, Math.ceil((m.finishedAt - m.started) / 864e5)) : 0;
  const rank = again ? place : finished.filter(x => x.id !== m.id).length + 1;
  const line = [rank && `Finished book number ${rank}`, n > 1 && `${n} ${what}`, days && (days === 1 ? 'read in one day' : `read in ${days} days`)].filter(Boolean).join(', ');
  showFinish(m, { head: 'You finished it!', line: line && line[0].toUpperCase() + line.slice(1), buttons: again ? [{ label: 'Close', primary: true }]
    : [{ label: 'Back to my books', primary: true, run: closeItem }, { label: 'Stay on this page' }] });
}
function finishWriting(m) {
  m.wroteAt = Date.now(); db.putMeta(m);
  showFinish(m, { head: 'You wrote a book!', line: `${m.chapters} chapter${m.chapters === 1 ? '' : 's'}, ${m.words.toLocaleString('en')} words, ${daysSince(m.added)} day${daysSince(m.added) === 1 ? '' : 's'}`, buttons: [{ label: 'Export it', primary: true, run: () => chooseExport(m) }, { label: 'Keep writing' }] });
}

/* ---- every book you finished ---- */
function openShelf() {
  const year = new Date().getFullYear(), at = m => Math.max(...finishesOf(m)), n = finished.length;
  const thisYear = finished.filter(m => new Date(at(m)).getFullYear() === year).length, month = finished.filter(m => { const d = new Date(at(m)); return d.getFullYear() === year && d.getMonth() === new Date().getMonth(); }).length;
  $('.s-bao').innerHTML = bao('party'); $('.s-num').textContent = n.toLocaleString('en'); $('.s-word').textContent = n === 1 ? 'book finished' : 'books finished';
  $('.s-more').textContent = `${thisYear} this year, ${month} this month`;
  const list = $('#s-list'); list.textContent = '';
  let group = null, grid;
  for (const m of [...finished].sort((a, b) => at(b) - at(a))) {
    const d = new Date(at(m)), label = d.toLocaleDateString('en', { month: 'long', year: 'numeric' });
    if (label !== group) { group = label; const h = document.createElement('h2'); h.textContent = label; grid = document.createElement('div'); grid.className = 'grid'; list.append(h, grid); }
    const b = document.createElement('button'); b.type = 'button'; b.className = 'open';
    const t = document.createElement('span'); t.className = 't'; t.textContent = m.title;
    const s = document.createElement('span'); s.className = 'a'; const times = finishesOf(m).length;
    s.textContent = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + (times > 1 ? `, read ${times} times` : '');
    b.append(coverEl(m), t, s);
    b.addEventListener('click', () => sheet(m.title, [
      ['See the finished cover', () => celebrate(m, true)], !m.gone && ['Read it again', () => { showView('library'); openItem(m.id); }],
      ['Take it off this shelf', async () => {
        if (!confirm(`Take "${m.title}" out of your finished count?`)) return;
        m.finished = false; m.finishes = []; m.unfin = Date.now();
        if (!m.gone) await db.putMeta(m); else if (signedIn()) await db.putMeta({ ...m, gone: false, away: true }); else await db.remove(m.id);
        nudge();
        await refreshLibrary(); if (finished.length) openShelf(); else showView('library');
      }, 'danger'],
    ]));
    grid.append(b);
  }
  showView('shelf'); $('#shelf').scrollTop = 0;
}
$('#btn-done').addEventListener('click', openShelf);
$('#shelf').addEventListener('click', e => { if (e.target.closest('[data-sact]')) showView('library'); });

async function saveCopy(m) {
  if (native) return native('shareBook', { id: m.id, file: m.fileName || `${m.title}.${m.type}` });
  const blob = await db.getFile(m.id);
  return shareBlob(blob, m.fileName || `${m.title}.${m.type}`, m.title);
}
function offerShare(file, title) {
  const b = $('#share-ready');
  b.querySelector('span').textContent = file.name;
  b.hidden = false;
  b.onclick = async e => {
    if (e.target.closest('[data-x]')) { b.hidden = true; return; }
    try { await navigator.share({ files: [file], title }); } catch {}
    b.hidden = true;
  };
}
async function shareBlob(blob, name, title = name) {
  if (native) return native('share', { file: name, data: await toBase64(blob) });
  const m = { title };
  // iPhone: the share sheet offers "Save to Files", Books, AirDrop…
  if (navigator.canShare) {
    const file = new File([blob], name, { type: blob.type || 'application/octet-stream' });
    if (navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: m.title }); return; }
      catch (err) {
        if (err.name === 'AbortError') return;
        // iOS only opens the share sheet straight from a tap; after a slow export, ask for one more tap
        if (err.name === 'NotAllowedError') { offerShare(file, m.title); return; }
      }
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

$$('.tab').forEach(b => b.addEventListener('click', () => {
  showTab(b.dataset.tab);
  renderGrid();
}));
function showTab(t) { tab = t; $$('.tab').forEach(x => x.classList.toggle('active', x.dataset.tab === t)); }
$('#search').addEventListener('input', renderGrid);
$('#sort').addEventListener('change', () => { localStorage.setItem('reader-sort', $('#sort').value); renderGrid(); });
$('#sort').value = localStorage.getItem('reader-sort') || 'recent';

/* ---------- adding files ---------- */
// iOS Files greys out .epub/.docx for some type filters, so let every file be picked there and validate after.
if (IS_IOS) $('#file-input').removeAttribute('accept');
const pick = async () => { await shopKnown(); if (!roomFor(items)) return showUpgrade({ from: 'add' });  if (native) native('pick'); else $('#file-input').click(); };
const addMenu = on => { $('.add-bar').classList.toggle('open', on); $('#add-more').hidden = $('#add-scrim').hidden = !on; $('#btn-add').setAttribute('aria-expanded', on); $('.add-word').textContent = on ? 'Close' : 'Add a book'; };
$('#btn-add').addEventListener('click', () => { haptic('light'); addMenu($('#add-more').hidden); });
$('#add-scrim').addEventListener('click', () => addMenu(false));
$('#btn-upload').addEventListener('click', () => { addMenu(false); pick(); });
$('#btn-write').addEventListener('click', () => addMenu(false) || newBook().catch(err => { console.error(err); toast('Could not start a book', 4000); }));
$('#file-input').addEventListener('change', e => { addFiles([...e.target.files]); e.target.value = ''; });

let dragDepth = 0;
window.addEventListener('dragenter', e => { if (e.dataTransfer?.types.includes('Files') && !$('#library').hidden) { dragDepth++; $('#drop-hint').hidden = false; } });
window.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('#drop-hint').hidden = true; } });
window.addEventListener('dragover', e => e.preventDefault());
window.addEventListener('drop', e => {
  e.preventDefault(); dragDepth = 0; $('#drop-hint').hidden = true;
  if (e.dataTransfer?.files.length) addFiles([...e.dataTransfer.files]);
});

async function addFiles(files) {
  await shopKnown();
  let added = 0, again = null, lastType = null, room = roomFor(items);
  const over = []; // past the free ones; they stay where they are
  const errors = [];
  for (const file of files) {
    busy(true, `Adding ${file.name}…`);
    try {
      const type = detectType(file);
      const dup = items.find(m => m.fileName === file.name && m.size === file.size);
      if (dup) { errors.push(`${file.name} is already here`); if (native) native('dropImport', { token: file.token, done: true }); continue; }
      if (added >= room) { over.push(file); continue; }
      const meta = { id: uid(), type, fileName: file.name, size: file.size, added: Date.now(), opened: 0, progress: 0, title: baseName(file.name), author: '' };
      if (type === 'pdf') {
        try {
          const t = await pdfThumbnail(file);
          meta.cover = t.cover; meta.pages = t.pages;
          if (t.title && t.title.length > 2 && !/^untitled|^microsoft word/i.test(t.title)) meta.title = t.title;
        } catch (err) { throw new Error(`${file.name}: not a readable PDF`); }
      } else {
        Object.assign(meta, await readMeta(file, type, file.name));
      }
      if (!meta.cover) delete meta.cover;
      // Store a plain Blob copy (File objects from some pickers can't be re-read later)
      if (native) await db.add(meta, file.token);
      else await db.add(meta, new Blob([await file.arrayBuffer()], { type: file.type || '' }));
      const was = await adopt(meta); // known from before, or from another phone
      if (was) { nudge(); again = was; }
      added++; lastType = type;
      track('Book.added', { kind: type, books: group(items.filter(m => m.type !== 'draft').length + added) });
    } catch (err) {
      console.error(err);
      if (native) native('dropImport', { token: file.token, done: false });
      errors.push(err.message || String(err));
      track('Book.addFailed', { kind: /\.(epub|docx|txt|md|pdf|doc|mobi|azw3)$/i.exec(file.name)?.[1].toLowerCase() || 'other' });
    }
  }
  busy(false);
  if (added) {
    navigator.storage?.persist?.(); // ask the browser not to evict the library
    if (lastType) {
      showTab(lastType === 'pdf' ? 'pdf' : 'books');
    }
    await refreshLibrary();
  }
  if (errors.length) toast(errors.join('\n'), 5000);
  if (over.length) {
    // files left in the Baomark folder come back at every start: explain once, then only remind
    const names = over.map(f => f.name).sort().join('\n'), again = localStorage.getItem('over') === names;
    localStorage.setItem('over', names);
    if (again) toast(`${over.length === 1 ? 'One book is' : `${over.length} books are`} waiting. Unlock unlimited books to add ${over.length === 1 ? 'it' : 'them'}.`, 4000);
    else showUpgrade({ from: 'import', waiting: over.length, then: () => addFiles(over) });
  } else if (errors.length) { /* said above */ } else if (added) { toast(added > 1 ? `Added ${added} books` : again?.read.progress && !again.read.finished ? `Welcome back! You were at ${Math.round(again.read.progress * 100)}%.` : 'Added'); haptic('success'); }
}

/* ================= open / close ================= */
let readingSince = 0, openingId = null;
let current = null; // { meta, kind: 'text'|'pdf', ... }

async function openItem(id, read = false) {
  openingId = id; // nothing from the account may slip in between reading the record and showing the book
  try { await openNow(id, read); } finally { openingId = null; }
}
async function openNow(id, read) {
  const meta = await db.getMeta(id);
  if (!meta) return;
  if (meta.type === 'draft' && !read) { try { await openWriting(id); } catch (err) { toast(`Couldn't open: ${err.message || err}`, 5000); } return; }
  busy(true);
  $('#toast').hidden = true;
  try {
    const blob = await db.getFile(id);
    if (!blob) throw new Error('The file is missing. Delete this book and add it again.');
    meta.opened = Date.now();
    if (!meta.started || (!meta.progress && !meta.done?.length)) meta.started = Date.now();
    db.putMeta(meta);
    if (meta.type === 'pdf' && meta.mode === 'text') await openPdfText(meta, blob);
    else if (meta.type === 'pdf') await openPdf(meta, blob);
    else await openText(meta, blob);
    if (current) { readingSince = Date.now(); track('Book.opened', { kind: meta.type, language: current.lang || 'unknown', chapters: group(current.toc?.length || 0) }); }
    if (!native) history.pushState({ reading: id }, '');
  } catch (err) {
    console.error(err);
    toast(`Couldn't open: ${err.message || err}`, 5000);
    showView('library');
  } finally {
    busy(false);
  }
}

function showView(name) {
  for (const v of ['library', 'reader', 'pdfview', 'write', 'shelf']) $('#' + v).hidden = v !== name;
}

async function closeItem(fromPop = false) {
  if (!current) return;
  const c = current;
  track('Book.closed', { kind: c.meta.type, minutes: Math.round((Date.now() - (readingSince || Date.now())) / 60000) });
  if (c.kind === 'text') { ['#sel-bar', '#anno-pop', '#anno-edit'].forEach(s => { $(s).hidden = true; }); ttsStop(); $('#jump-back').hidden = true; $('#note-pop').hidden = true; backAnchor = null; savePosition(true); c.book.dispose(); $('#r-content').textContent = ''; closePanels(); }
  if (c.kind === 'pdf') { clearTimeout(c.endTimer); $('#p-toc').hidden = true; $$('.scrim').forEach(s => s.remove()); savePdf(true); c.viewer.close(); }
  current = null;
  showView('library');
  if (!fromPop && history.state?.reading) history.back();
  refreshLibrary();
  nudge(300);
}

window.addEventListener('popstate', () => {
  if (!$('#toc-panel').hidden || !$('#settings-panel').hidden) { closePanels(); history.pushState({ reading: current?.meta.id }, ''); return; }
  if (current) closeItem(true);
});

/* ================= text reader ================= */
const scroller = $('#r-scroll');
const content = $('#r-content');
const BLOCK_SEL = 'p,h1,h2,h3,h4,h5,h6,li,pre,blockquote,img,svg,tr,dt,dd,figcaption,hr';

function applyReaderSettings() {
  content.style.setProperty('--fs', settings.size + 'px');
  content.style.setProperty('--lh', settings.line);
  content.style.setProperty('--mx', settings.margin + 'vw');
  content.dataset.font = settings.font;
  content.dataset.align = settings.align;
  content.dataset.indent = settings.indent;
  $('#dim').style.opacity = settings.dim;
  applyTheme();
  // reflect in controls
  $('#s-size').value = settings.size; $('#s-size-val').textContent = settings.size;
  $('#s-line').value = settings.line; $('#s-line-val').textContent = Number(settings.line).toFixed(1);
  $('#s-margin').value = settings.margin; $('#s-margin-val').textContent = settings.margin;
  $('#s-dim').value = settings.dim;
  for (const [grp, key] of [['#s-font', 'font'], ['#s-theme', 'theme'], ['#s-align', 'align'], ['#s-indent', 'indent'], ['#s-tap', 'tap']]) {
    $(grp).querySelectorAll('.chip').forEach(c => c.classList.toggle('active', c.dataset.v === settings[key]));
  }
}

async function openText(meta, blob, book) {
  book = book || await loadBook(blob, meta.type);
  content.textContent = '';
  content.appendChild(book.root);
  const end = document.createElement('p');
  end.className = 'end-mark'; end.textContent = 'The end';
  content.appendChild(end);

  // blocks = ordered list of leaf-ish block elements, used to remember position independent of font size
  const blocks = [...content.querySelectorAll(BLOCK_SEL)].filter(el => !el.parentElement.closest('svg,li,blockquote,pre,tr'));
  if (!blocks.length) blocks.push(content);
  const tocTargets = book.toc.map(t => ({ ...t, el: document.getElementById(t.id) })).filter(t => t.el);
  for (const t of tocTargets) {
    if (t.el.matches('p, div, span') && !t.el.matches('section') && t.el.textContent.trim().length <= 100 && !t.el.querySelector('p, div')) t.el.setAttribute('data-head', '');
    else if (t.el.matches('section.chap')) {
      // TOC points at the whole chapter: its first short line that matches the TOC label is the title
      const norm = x => x.replace(/[\s“”"'‘’「」【】\[\]()（）~\-–—:：.]+/g, '').toLowerCase();
      const first = [...t.el.querySelectorAll('p, div')].find(el => !el.querySelector('p, div') && el.textContent.trim());
      const a = first && norm(first.textContent), b = norm(t.label);
      if (a && a.length <= 100 && b && (a === b || a.includes(b) || b.includes(a))) first.setAttribute('data-head', '');
    }
  }

  splitChapters(tocTargets);
  const lang = detectLang(content.textContent.slice(0, 60000), book.lang);
  content.lang = lang; content.dir = isRTL(lang) ? 'rtl' : 'ltr';

  current = { kind: 'text', meta, lang, book, blocks, toc: tocTargets, pairs: null, blob, openedAt: Date.now() };
  setupChapters();
  renderNotes();
  updateNoteCount();
  $('#r-title').textContent = meta.title;
  $('#r-pages').hidden = meta.type !== 'pdf';
  buildToc();
  applyReaderSettings();
  showView('reader');
  $('#reader').classList.add('immersive');

  // wait for images so offsets are final, then jump to last position
  const imgs = [...content.querySelectorAll('img')];
  await Promise.race([Promise.all(imgs.map(i => i.decode ? i.decode().catch(() => {}) : null)), new Promise(r => setTimeout(r, 2500))]);
  if (meta.pos) restoreAnchor(meta.pos); else { if (paged()) showPage(0); scroller.scrollTop = 0; }
  updateProgressUI();
  scroller.focus({ preventScroll: true });
}

// Word / txt books arrive as one long section. Cut it at every top-level chapter title so each chapter
// is its own section with a page break before it (like MEB). Element order is unchanged, so saved
// positions, footnotes and TOC links still work.
function splitChapters(toc) {
  const starts = new Set(toc.filter(t => t.level === 0).map(t => t.el));
  let n = 0;
  for (const sec of [...content.querySelectorAll('section.chap')]) {
    const cuts = [...sec.children].filter((el, i) => i > 0 && starts.has(el) &&
      [...sec.children].slice(0, i).some(prev => prev.textContent.trim() || prev.querySelector('img, svg')));
    let cur = sec;
    for (const el of cuts) {
      const next = document.createElement('section');
      next.className = sec.className;
      next.id = `${sec.id}-s${++n}`;
      cur.after(next);
      while (el.nextSibling) next.appendChild(el.nextSibling); // everything after the title…
      next.prepend(el);                                         // …plus the title itself
      cur = next;
    }
  }
}

function blockTop(el) {
  return el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
}

function getAnchor() {
  const { blocks } = current;
  const y = scroller.scrollTop + 4;
  const lo = blockAtY(y);
  const el = blocks[lo];
  const h = el.getBoundingClientRect().height || 1;
  return { b: lo, f: Math.min(4, Math.max(-4, (y - blockTop(el)) / h)) }; // >1 = gap below the block, <0 = above the first block
}

function restoreAnchor(a) {
  const el = current.blocks[Math.min(a.b, current.blocks.length - 1)];
  if (!el) return;
  if (paged()) showPage(current.blockPage[Math.min(a.b, current.blocks.length - 1)]);
  scroller.scrollTop = blockTop(el) + (a.f || 0) * el.getBoundingClientRect().height - 4;
}

function progress() {
  if (paged() && current.page >= 0) {
    const pg = current.pages[current.page];
    const max = scroller.scrollHeight - scroller.clientHeight;
    const f = max > 0 ? Math.min(1, Math.max(0, scroller.scrollTop / max)) : 1;
    return Math.min(1, (pg.charsBefore + f * pg.chars) / current.totalChars);
  }
  const max = scroller.scrollHeight - scroller.clientHeight - window.innerHeight * 0.45 + 40;
  return max > 0 ? Math.min(1, Math.max(0, scroller.scrollTop / max)) : 1;
}

let saveTimer;
/* ---- chapters = contents entries (leaf level) ---- */
// With 2+ chapters the book is read one chapter at a time, like MEB / Fictionlog: the chapter ends on an
// end screen ("Next chapter" or pull up), and the next one opens fresh at the top. Only the current
// chapter is laid out, so the slider, scroll and % inside a chapter are about that chapter.
// a "unit" is the smallest top-level piece that holds no other chapter's start; wrappers holding several
// chapter starts (one <div> around a whole EPUB file, say) are split into their children
let unitSet = new Set();
const unitOf = el => { let u = el; while (u && !unitSet.has(u)) u = u.parentElement; return u; };
function setupChapters() {
  const t = current.toc;
  const leaves = t.filter((e, i) => !(t[i + 1] && t[i + 1].level > e.level));
  const m = current.meta, blocks = current.blocks;
  current.chs = leaves;
  current.chapIn = { k: -1, since: 0 };
  current.pages = null; current.page = -1;
  if (m.doneV !== 2) { m.done = []; if (m.type !== 'pdf') m.finished = false; m.doneV = 2; }
  m.chapters = leaves.length;
  m.done = (m.done || []).filter(i => i < leaves.length);
  // first block of each chapter (chapter of any block = last chapter starting at or before it)
  const firstBlockOf = el => { const i = blocks.findIndex(b => b === el || el.contains(b) || (el.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)); return i < 0 ? blocks.length - 1 : i; };
  current.tocBlock = t.map(e => firstBlockOf(e.el));
  current.chsBlock = leaves.map(c => {
    const i = blocks.findIndex(b => b === c.el || c.el.contains(b) || (c.el.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING));
    return i < 0 ? blocks.length - 1 : i;
  });
  if (leaves.length < 2) return;

  // pages = runs of top-level pieces (children of each section) from one chapter start to the next
  const secs = [...content.querySelectorAll('section.chap')];
  const starts = t.map(e => { let x = e.el; while (x.matches('section.chap') && x.firstElementChild) x = x.firstElementChild; return x; });
  const units = [];
  const split = node => { for (const ch of node.children) { if (starts.some(st => st !== ch && ch.contains(st))) split(ch); else units.push(ch); } };
  secs.forEach(split);
  unitSet = new Set(units);
  const uIndex = new Map(units.map((u, i) => [u, i]));
  current.unitSec = units.map(u => u.closest('section.chap'));
  // every contents entry starts a page (a chapter with sub-parts starts at its own title, not at its
  // first sub-part); entries that start in the same place share a page
  const pages = [];
  // In an EPUB, a sub-part inside the same file as its chapter (บทที่ 3 › ส่วนที่สอง) stays on the chapter's page.
  const epub = /epub/i.test(m.type || '');
  const entryPage = t.map((e, j) => {
    const parent = e.level > 0 ? t.slice(0, j).reverse().find(x => x.level < e.level) : null;
    if (epub && parent && parent.el.closest('section.chap') === e.el.closest('section.chap') && pages.length) return pages.length - 1;
    const u = uIndex.get(unitOf(starts[j])) ?? 0;
    if (pages.length && u <= pages[pages.length - 1].u0) return pages.length - 1;
    pages.push({ u0: pages.length ? u : 0, chs: [], label: e.label });
    return pages.length - 1;
  });
  current.entryPage = entryPage;
  current.chPage = leaves.map((c, i) => { const k = entryPage[t.indexOf(c)]; pages[k].chs.push(i); return k; });
  if (pages.length < 2) return;
  const unitPage = new Int32Array(units.length);
  pages.forEach((pg, k) => { const end = pages[k + 1]?.u0 ?? units.length; for (let u = pg.u0; u < end; u++) unitPage[u] = k; });
  current.units = units; current.unitPage = unitPage; current.secs = secs;
  current.blockPage = blocks.map(b => { const u = unitOf(b); const i = u ? uIndex.get(u) : undefined; return i === undefined ? pages.length - 1 : unitPage[i]; });
  pages.forEach((pg, k) => {
    pg.b0 = current.blockPage.indexOf(k);
    pg.b1 = current.blockPage.lastIndexOf(k) + 1;
    pg.chars = 0;
    const end = pages[k + 1]?.u0 ?? units.length;
    for (let u = pg.u0; u < end; u++) pg.chars += units[u].textContent.length;
    // the chapter's title opens the page, centred like a book's chapter opener
    const t0 = t[entryPage.indexOf(k)].el;
    const title = t0.matches('h1,h2,h3,[data-head]') ? t0 : t0.querySelector('h1,h2,h3,[data-head]');
    if (title && title.textContent.trim().length <= 120) title.classList.add('pg-title');
  });
  let acc = 0; for (const pg of pages) { pg.charsBefore = acc; acc += pg.chars; }
  current.totalChars = Math.max(1, acc);
  current.pages = pages;
  content.classList.add('paged');
  // chapter opener and end screen (not part of the text, so not in blocks)
  const head = document.createElement('div'); head.id = 'pg-head'; head.className = 'pg-head';
  const tail = document.createElement('div'); tail.id = 'pg-end'; tail.className = 'pg-end';
  content.prepend(head);
  content.querySelector(':scope > .end-mark').before(tail);
}
const paged = () => !!current?.pages;
function pageOfEl(el) {
  if (!paged()) return -1;
  const bi = current.blocks.indexOf(el);
  if (bi >= 0) return current.blockPage[bi];
  while (el.matches('section.chap') && el.firstElementChild) el = el.firstElementChild;
  const u = unitOf(el); const i = u ? current.units.indexOf(u) : -1;
  return i >= 0 ? current.unitPage[i] : current.pages.length - 1;
}
function showPage(k) {
  if (!paged() || current.page === k) return;
  current.page = k;
  current.units.forEach((u, i) => u.classList.toggle('pg-off', current.unitPage[i] !== k));
  const on = new Set(current.units.filter((u, i) => current.unitPage[i] === k).map((u, i) => current.unitSec[current.units.indexOf(u)]));
  current.secs.forEach(sec => sec.classList.toggle('pg-off', !on.has(sec)));
  content.querySelector(':scope > .end-mark').classList.toggle('pg-off', k !== current.pages.length - 1);
  drawPageChrome();
}
function drawPageChrome() {
  const k = current.page, pages = current.pages, pg = pages[k];
  const done = pg.chs.every(i => current.meta.done.includes(i));
  const head = $('#pg-head');
  head.innerHTML = '';
  if (k > 0) {
    const b = document.createElement('button'); b.className = 'pg-prev'; b.dataset.pg = 'prev';
    b.textContent = '‹ ' + pages[k - 1].label; head.appendChild(b);
  }
  const n = document.createElement('div'); n.className = 'pg-num'; n.textContent = `${k + 1} / ${pages.length}`; head.appendChild(n);
  const end = $('#pg-end');
  end.innerHTML = '';
  const mk = (tag, cls, txt) => { const e = document.createElement(tag); e.className = cls; if (txt) e.textContent = txt; end.appendChild(e); return e; };
  const face = mk('button', 'pg-bao'); face.innerHTML = bao(done ? 'party' : 'read'); face.setAttribute('aria-label', 'Bao'); face.onclick = ev => { ev.stopPropagation(); hop(face); haptic('light'); };
  mk('div', 'pg-done' + (done ? ' yes' : ''), done ? `You finished ${pg.label}` : `End of ${pg.label}`);
  if (k < pages.length - 1) {
    const b = mk('button', 'pg-next'); b.dataset.pg = 'next';
    const s1 = document.createElement('small'); s1.textContent = 'Next chapter';
    const s2 = document.createElement('span'); s2.textContent = pages[k + 1].label;
    b.append(s1, s2);
    mk('div', 'pg-pull', 'or keep pulling up');
  } else {
    mk('div', 'pg-last', 'End of the book');
  }
}
let pageLock = 0;
function goPage(k, where = 'top', animate = true) {
  if (!paged() || k < 0 || k >= current.pages.length) return;
  if (animate && Date.now() - pageLock < 600) return; // one chapter per gesture (iOS can deliver a tap + a pull)
  pageLock = Date.now();
  const dir = k > current.page ? 1 : -1;
  showPage(k);
  // 'end' = the chapter's last lines on screen, with the end-of-chapter rule just below them
  const target = () => where === 'end' ? Math.max(0, Math.min(scroller.scrollHeight - scroller.clientHeight, $('#pg-end').offsetTop - scroller.clientHeight + 140)) : 0;
  // iOS keeps the old chapter's momentum / end bounce going and would carry the new chapter to its end:
  // stop scrolling briefly and hold the position until the bounce is over
  scroller.scrollTop = target();
  if (animate) {
  // (no overflow:hidden here: on iOS that resets the scroll position to the top)
  const t0 = performance.now();
  const hold = () => {
    if (Math.abs(scroller.scrollTop - target()) > 2) scroller.scrollTop = target();
    if (performance.now() - t0 < 450) requestAnimationFrame(hold);
    else scroller.scrollTop = target();
  };
  requestAnimationFrame(hold);
  }
  if (animate) content.animate([{ opacity: 0, transform: `translateY(${dir * 46}px)` }, { opacity: 1, transform: 'none' }], { duration: 280, easing: 'cubic-bezier(.2,.7,.3,1)' });
  current.chapIn = { k, since: Date.now() };
  updateProgressUI();
  savePosition();
}
// make the chapter holding el visible (for jumps: contents, footnotes, notes, read-aloud)
function revealEl(el) { const k = pageOfEl(el); if (k >= 0) showPage(k); }

content.addEventListener('click', e => {
  const b = e.target.closest('[data-pg]');
  if (!b || !paged()) return;
  e.stopPropagation();
  goPage(current.page + (b.dataset.pg === 'next' ? 1 : -1), b.dataset.pg === 'next' ? 'top' : 'end');
});
// pull up past the end → next chapter; pull down past the top → previous chapter
{
  let y0 = 0, atEnd = false, atTop = false, pull = 0;
  scroller.addEventListener('touchstart', e => {
    if (!paged() || e.touches.length !== 1) return;
    y0 = e.touches[0].clientY; pull = 0;
    // a pull only counts once the end screen has been reached and the page has settled
    atEnd = Date.now() - pageLock > 900 && scroller.scrollTop >= scroller.scrollHeight - scroller.clientHeight - 4;
    atTop = Date.now() - pageLock > 900 && scroller.scrollTop <= 2;
  }, { passive: true });
  scroller.addEventListener('touchmove', e => {
    if (!paged() || e.touches.length !== 1) return;
    pull = y0 - e.touches[0].clientY;
    const hint = $('#pg-end .pg-pull');
    if (atEnd && hint) { if (pull > 110 && !hint.classList.contains('ready')) haptic('light'); hint.classList.toggle('ready', pull > 110); hint.textContent = pull > 110 ? 'Let go for the next chapter' : 'or keep pulling up'; }
  }, { passive: true });
  scroller.addEventListener('touchend', () => {
    if (!paged()) return;
    if (atEnd && pull > 110 && current.page < current.pages.length - 1) goPage(current.page + 1, 'top');
    else if (atTop && pull < -110 && current.page > 0) goPage(current.page - 1, 'end');
    const hint = $('#pg-end .pg-pull'); if (hint) { hint.classList.remove('ready'); hint.textContent = 'or keep pulling up'; }
    atEnd = atTop = false; pull = 0;
  }, { passive: true });
}

// block at screen position y (within the shown chapter)
function blockAtY(y) {
  const { blocks } = current;
  const pg = paged() ? current.pages[current.page] : null; // page is -1 until the first showPage
  let lo = pg ? pg.b0 : 0, hi = pg ? pg.b1 - 1 : blocks.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (blockTop(blocks[mid]) <= y) lo = mid; else hi = mid - 1;
  }
  return lo;
}
function chapterOfBlock(bi) {
  const cb = current.chsBlock || [];
  let idx = -1;
  for (let i = 0; i < cb.length; i++) { if (cb[i] <= bi) idx = i; else break; }
  return idx;
}
function tocOfBlock(bi) {
  const tb = current.tocBlock || [];
  let idx = -1;
  for (let i = 0; i < tb.length; i++) { if (tb[i] <= bi) idx = i; else break; }
  return idx;
}
function chAt(y) { return current.chs?.length ? chapterOfBlock(blockAtY(y)) : -1; }
function chStart(i) { return paged() ? 0 : blockTop(current.chs[i].el) - 8; }
function chEnd(i) {
  if (paged()) return $('#pg-end').offsetTop;
  const n = current.chs[i + 1];
  if (n) return blockTop(n.el) - 8;
  const last = current.blocks[current.blocks.length - 1];
  return last ? blockTop(last) + last.offsetHeight : scroller.scrollHeight;
}
function markDone(list) {
  const m = current.meta, n = current.chs.length;
  const fresh = list.filter(i => !m.done.includes(i));
  if (!fresh.length) return;
  m.done.push(...fresh); m.readAt = Date.now(); nudge(8000);
  const label = current.chs[fresh[fresh.length - 1]].label;
  if (m.done.length >= n && !m.finished) {
    markFinished(m);
    setTimeout(() => { if (current?.meta === m) celebrate(m); }, 700);
  } else {
    toast(`${label} done, ${m.done.length} of ${n}`, 2800, 'win'); haptic('success');
  }
  if (paged()) drawPageChrome();
  buildToc();
  savePosition(true);
}
function checkChapterDone() {
  if (!current || current.kind !== 'text' || !$('#busy').hidden || !$('#library').hidden) return;
  const now = Date.now();
  if (!current.chs?.length) { // no chapters: done when the last line has been on screen
    const m = current.meta, end = content.querySelector(':scope > .end-mark');
    if (m.finished || !end || end.getBoundingClientRect().top > scroller.clientHeight - 30 || now - current.openedAt < 8000) return;
    markFinished(m); savePosition(true); celebrate(m);
    return;
  }
  if (paged()) {
    const k = current.page, pg = current.pages[k];
    if (!pg) return;
    if (current.chapIn.k !== k) current.chapIn = { k, since: now };
    if (pg.chs.every(i => current.meta.done.includes(i))) return;
    const end = $('#pg-end').offsetTop;
    const endVisible = end <= scroller.scrollTop + scroller.clientHeight - 40;
    const short = end < scroller.clientHeight * 2;
    if (endVisible && (short || now - current.chapIn.since > 8000 || tts.on)) markDone(pg.chs);
    return;
  }
  const i = chAt(scroller.scrollTop + scroller.clientHeight * 0.5);
  if (i < 0) return;
  if (current.chapIn.k !== i) current.chapIn = { k: i, since: now };
  if (current.meta.done.includes(i)) return;
  const end = chEnd(i);
  const endVisible = end <= scroller.scrollTop + scroller.clientHeight - 40;
  const short = end - chStart(i) < scroller.clientHeight * 2;
  if (endVisible && (short || now - current.chapIn.since > 8000 || tts.on)) markDone([i]);
}
scroller.addEventListener('scroll', () => { clearTimeout(checkChapterDone.t); checkChapterDone.t = setTimeout(checkChapterDone, 250); }, { passive: true });
setInterval(checkChapterDone, 3000); // catches a reader who stops right at the chapter end

function savePosition(now = false) {
  if (!current || current.kind !== 'text') return;
  clearTimeout(saveTimer);
  const doSave = () => {
    if (!current || current.kind !== 'text') return;
    const was = current.meta.pos, pos = current.meta.pos = getAnchor();
    if (!was || was.b !== pos.b || Math.abs(was.f - pos.f) > .5) current.meta.readAt = Date.now(); // just opening a book isn't reading
    current.meta.progress = progress();
    const ci = currentChapter(); current.meta.chLabel = ci >= 0 ? current.toc[ci].label : '';
    db.putMeta(current.meta); nudge(120000);
  };
  if (now) doSave(); else saveTimer = setTimeout(doSave, 500);
}

function currentChapter() {
  const t = current.toc;
  if (!t.length) return -1;
  if (paged() && current.page >= 0) return tocOfBlock(blockAtY(scroller.scrollTop + scroller.clientHeight * 0.5));
  const y = scroller.scrollTop + scroller.clientHeight * 0.5; // chapter of the line in the middle of the screen
  let idx = -1;
  for (let i = 0; i < t.length; i++) { if (blockTop(t[i].el) <= y) idx = i; else break; }
  return idx;
}

let uiRaf = 0;
let liveAnchor = null; // where the reader is right now (updated every scroll frame)
function updateProgressUI() {
  if (!current || current.kind !== 'text') return;
  if (window.innerWidth === lastWidth) liveAnchor = getAnchor();
  const p = progress();
  const pct = (p * 100).toFixed(p > 0 && p < 0.1 ? 1 : 0) + '%';
  $('#r-percent').textContent = pct;
  $('#r-mini').textContent = pct;
  if (!sliding) $('#r-progress').value = Math.round(sliderFrac() * 1000);
  const ci = currentChapter();
  $('#r-chapter').textContent = ci >= 0 ? current.toc[ci].label : '';
}

let lastScrollTop = 0;
scroller.addEventListener('scroll', () => {
  if (!current) return;
  if (!uiRaf) uiRaf = requestAnimationFrame(() => { uiRaf = 0; updateProgressUI(); });
  if (Math.abs(scroller.scrollTop - lastScrollTop) > 30 && !sliding) {
    if (!$('#reader').classList.contains('immersive') && $('#settings-panel').hidden && $('#toc-panel').hidden) $('#reader').classList.add('immersive');
    lastScrollTop = scroller.scrollTop;
  }
  savePosition();
}, { passive: true });

let sliding = false;
// The bottom slider covers the current chapter only (whole book if there is no contents list).
function sliderRange() {
  if (sliding && sliderRange.locked) return sliderRange.locked;
  const i = current.chs?.length ? chAt(scroller.scrollTop + scroller.clientHeight * 0.5) : -1;
  if (paged()) return { top: 0, len: Math.max(1, $('#pg-end').offsetTop - scroller.clientHeight * 0.4) };
  if (i < 0) return { top: 0, len: Math.max(1, scroller.scrollHeight - scroller.clientHeight - window.innerHeight * 0.45 + 40) };
  const top = chStart(i);
  return { top, len: Math.max(1, chEnd(i) - top - scroller.clientHeight * 0.6) };
}
function sliderFrac() { const r = sliderRange(); return Math.min(1, Math.max(0, (scroller.scrollTop - r.top) / r.len)); }
$('#r-progress').addEventListener('input', e => {
  if (!sliding) { sliderRange.locked = null; sliderRange.locked = sliderRange(); sliding = true; }
  const r = sliderRange.locked;
  scroller.scrollTop = r.top + (e.target.value / 1000) * r.len;
});
$('#r-progress').addEventListener('change', () => { sliding = false; sliderRange.locked = null; lastScrollTop = scroller.scrollTop; savePosition(); });

function pageScroll(dir) {
  const lh = settings.size * settings.line;
  scroller.scrollBy({ top: dir * (scroller.clientHeight - lh * 2), behavior: 'smooth' });
}

// tap zones: left / right edge = scroll a screen, middle = show/hide controls
scroller.addEventListener('click', e => {
  if (!current) return;
  const link = e.target.closest('a');
  if (link) {
    if (link.dataset.goto) {
      e.preventDefault();
      const el = document.getElementById(link.dataset.goto);
      if (!el) return;
      const note = noteContent(link, el);
      if (note) showNote(note, el);
      else jumpTo(el);
    }
    return; // external links behave normally (open new tab)
  }
  if (noteTap(e)) return;
  if (!window.getSelection().isCollapsed) return;
  const x = e.clientX / window.innerWidth;
  const r = $('#reader');
  if (settings.tap === 'on' && r.classList.contains('immersive') && (x < 0.25 || x > 0.75)) {
    pageScroll(x < 0.25 ? -1 : 1);
    return;
  }
  r.classList.toggle('immersive');
  lastScrollTop = scroller.scrollTop;
});

/* ---------- footnotes + jump back ---------- */
let backAnchor = null;
function jumpTo(el) {
  backAnchor = getAnchor();
  revealEl(el);
  scroller.scrollTop = blockTop(el) - 8;
  $('#jump-back').hidden = false;
  savePosition();
}
$('#jump-back').addEventListener('click', e => {
  e.stopPropagation();
  if (backAnchor) restoreAnchor(backAnchor);
  backAnchor = null;
  $('#jump-back').hidden = true;
  savePosition();
});

// A link is a footnote if the book says so (epub:type="noteref") or it looks like one: [2], 3, *, ¹ — often in <sup>.
function noteContent(link, target) {
  const type = link.getAttribute('epub:type') || link.getAttributeNS('http://www.idpf.org/2007/ops', 'type') || '';
  const label = link.textContent.trim();
  const looksLikeRef = /^[\[(]?(\d{1,4}|[*†‡]+|[¹²³⁴⁵⁶⁷⁸⁹⁰]+|[a-z])[\])]?$/i.test(label) || !!link.closest('sup');
  if (!type.includes('noteref') && !looksLikeRef) return null;
  if (target.matches('section.chap')) return null;
  const block = target.closest('aside, li, dd, p, div') || target;
  if (block.matches('section.chap') || block.textContent.length > 2000) return null;
  const clone = block.cloneNode(true);
  clone.querySelectorAll('[id]').forEach(n => n.removeAttribute('id'));
  clone.removeAttribute('id');
  // drop the back-link like "[2]" at the start of the note
  clone.querySelectorAll('a[data-goto]').forEach(a => { if (/^([\[(]?\w{1,4}[\])]?|[↑↩⤴^]+)$/.test(a.textContent.trim())) a.remove(); });
  return clone;
}
function showNote(clone, target) {
  const body = $('#note-body');
  body.textContent = '';
  body.appendChild(clone.matches('li, dd') ? wrapChildren(clone) : clone); // a bare <li> would render with a bullet
  body.dataset.font = settings.font;
  body.style.setProperty('--fs', settings.size + 'px');
  noteShownAt = scroller.scrollTop;
  $('#note-pop').hidden = false;
  $('#note-pop').onclick = e => {
    const a = e.target.dataset.note;
    if (!a) return;
    $('#note-pop').hidden = true;
    if (a === 'goto') jumpTo(target);
  };
}
function wrapChildren(el) {
  const d = document.createElement('div');
  while (el.firstChild) d.appendChild(el.firstChild);
  return d;
}
// Close the note only on a real scroll: iOS nudges the page a few px when a link is tapped.
let noteShownAt = 0;
scroller.addEventListener('scroll', () => {
  if (!$('#note-pop').hidden && Math.abs(scroller.scrollTop - noteShownAt) > 80) $('#note-pop').hidden = true;
}, { passive: true });

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (!$('#anno-edit').hidden) { $('#anno-edit').hidden = true; return; }
    if (!$('#toc-panel').hidden || !$('#settings-panel').hidden || !$('#notes-panel').hidden) closePanels();
    else if (current) closeItem();
    return;
  }
  if (!current || current.kind !== 'text' || e.target.matches('input, select, textarea')) return;
  if (e.key === 'ArrowRight' || e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey)) { e.preventDefault(); pageScroll(1); }
  if (e.key === 'ArrowLeft' || e.key === 'PageUp' || (e.key === ' ' && e.shiftKey)) { e.preventDefault(); pageScroll(-1); }
  if ((e.key === '+' || e.key === '=') && !e.ctrlKey) changeSetting('size', settings.size + 1);
  if (e.key === '-' && !e.ctrlKey) changeSetting('size', settings.size - 1);
});

/* ---------- panels ---------- */
function closePanels() {
  $('#toc-panel').hidden = true;
  $('#settings-panel').hidden = true;
  $('#notes-panel').hidden = true;
  $$('.scrim').forEach(s => s.remove());
}
function openPanel(sel) {
  const wasOpen = !$(sel).hidden;
  closePanels();
  if (wasOpen) return;
  const scrim = document.createElement('div');
  scrim.className = 'scrim';
  scrim.addEventListener('click', closePanels);
  $('#reader').appendChild(scrim);
  $(sel).hidden = false;
}

function buildToc() {
  const ol = $('#toc-list');
  ol.textContent = '';
  if (!current.toc.length) {
    ol.innerHTML = '<li><button disabled>No table of contents</button></li>';
    return;
  }
  current.toc.forEach((t, i) => {
    const li = document.createElement('li');
    li.className = 'l' + Math.min(2, t.level);
    const b = document.createElement('button');
    b.textContent = t.label; b.dataset.i = i;
    const li2 = current.chs.indexOf(t);
    if (li2 >= 0 && current.meta.done.includes(li2)) b.classList.add('done');
    li.appendChild(b); ol.appendChild(li);
  });
}
$('#toc-list').addEventListener('click', e => {
  const b = e.target.closest('button[data-i]');
  if (!b) return;
  const t = current.toc[+b.dataset.i];
  if (paged()) { const k = current.entryPage[+b.dataset.i]; goPage(k, 'top', false); if (current.entryPage.indexOf(k) !== +b.dataset.i) scroller.scrollTop = blockTop(t.el) - 8; }
  else scroller.scrollTop = blockTop(t.el) - 8;
  closePanels();
  $('#reader').classList.add('immersive');
  savePosition();
});

$('#reader').addEventListener('click', e => {
  const a = e.target.closest('[data-action]');
  if (!a) return;
  const act = a.dataset.action;
  if (act === 'close') closeItem();
  if (act === 'toc') {
    openPanel('#toc-panel');
    const ci = currentChapter();
    $$('#toc-list button').forEach((b, i) => b.classList.toggle('current', i === ci));
    $('#toc-list button.current')?.scrollIntoView({ block: 'center' });
  }
  if (act === 'pages') showPdfPages();
  if (act === 'settings') { fillVoicePicker(); openPanel('#settings-panel'); }
  if (act === 'listen') { closePanels(); if (tts.on) ttsStop(); else ttsStart(); }
  if (act === 'notes') { if (!$('#notes-panel').hidden) closePanels(); else openNotesPanel(); }
});

/* ---------- display settings ---------- */
function changeSetting(key, value) {
  const layoutChanging = ['size', 'line', 'margin', 'font', 'indent'].includes(key);
  const anchor = current?.kind === 'text' && layoutChanging ? getAnchor() : null;
  if (key === 'size') value = Math.min(40, Math.max(12, value));
  settings[key] = value;
  saveSettings();
  applyReaderSettings();
  if (!layoutChanging || key === 'font') haptic('select');
  if (anchor) { restoreAnchor(anchor); updateProgressUI(); }
}
$('#s-size').addEventListener('input', e => changeSetting('size', +e.target.value));
$('#s-line').addEventListener('input', e => changeSetting('line', +e.target.value));
$('#s-margin').addEventListener('input', e => changeSetting('margin', +e.target.value));
$('#s-dim').addEventListener('input', e => changeSetting('dim', +e.target.value));
$$('[data-set=size]').forEach(b => b.addEventListener('click', () => changeSetting('size', settings.size + +b.dataset.step)));
for (const [grp, key] of [['#s-font', 'font'], ['#s-theme', 'theme'], ['#s-align', 'align'], ['#s-indent', 'indent'], ['#s-tap', 'tap']]) {
  $(grp).addEventListener('click', e => { const c = e.target.closest('.chip'); if (c) changeSetting(key, c.dataset.v); });
}

// Pinch does nothing on the text: no font resizing (it threw readers far from their place) and no Safari page zoom.
// Text size is changed in Aa only.
for (const ev of ['gesturestart', 'gesturechange']) document.addEventListener(ev, e => { if (current) e.preventDefault(); }, { passive: false });

/* ================= read aloud ================= */
// Uses the phone's own voices (iOS ships a Thai voice), so it works offline. Reads block by block,
// highlights the paragraph, scrolls along, keeps the screen awake (iOS stops web speech when it locks).
const tts = { on: false, playing: false, idx: 0, chunks: [], ci: 0, gen: 0, rate: Number(settings.ttsRate) || 1, followPausedUntil: 0, lock: null };
const TTS_RATES = [0.8, 1, 1.2, 1.5, 1.8];
const THAI = /[฀-๿]/;

let nativeVoices = [];
const voiceList = () => (native ? nativeVoices : 'speechSynthesis' in window ? speechSynthesis.getVoices() : []);
const canSpeak = () => !!native || 'speechSynthesis' in window;
const loadVoices = async () => { if (native) { nativeVoices = await native('voices'); fillVoicePicker(); } };

const bookLang = () => current?.lang || 'th';
const home = (navigator.language || '').toLowerCase();
const voiceRank = (v, lang) => {
  const tag = v.lang.replace('_', '-').toLowerCase(), id = (v.name + ' ' + v.voiceURI).toLowerCase();
  return (/premium/.test(id) ? 0 : /enhanced|natural|neural/.test(id) ? 1 : 3) + (/eloquence/.test(id) ? 3 : 0) + (v.localService ? 0 : 6)
    + (tag === lang.toLowerCase() ? 0 : tag === home ? 0.2 : /^(en-us|es-es|pt-br|fr-fr|zh-cn)$/.test(tag) ? 0.4 : 0.6);
};
const voicesFor = lang => voiceList().filter(v => sameLang(v.lang, lang)).sort((a, b) => voiceRank(a, lang) - voiceRank(b, lang));
const chosenVoice = lang => (settings.voices || {})[lang.split('-')[0]] || '';
// the reader's choice for this language, or the best voice on the phone
function voiceFor(lang) {
  const all = voicesFor(lang);
  return all.find(v => v.voiceURI === chosenVoice(lang)) || all[0] || null;
}
// Voice picker in Look: every installed voice for the open book's language, best first.
function fillVoicePicker() {
  const sel = $('#s-voice'), lang = bookLang(), name = langName(lang);
  $('#s-voice-label').textContent = `${name} voice`; $('#s-voice-lang').textContent = name;
  if (!canSpeak()) { sel.innerHTML = '<option>Not supported</option>'; sel.disabled = true; return; }
  const all = voicesFor(lang);
  sel.textContent = ''; sel.disabled = !all.length;
  if (!all.length) { sel.add(new Option(`No ${name} voice on this phone yet`, '')); return; }
  sel.add(new Option('Automatic (best installed)', ''));
  for (const v of all) {
    const q = /premium/i.test(v.name + v.voiceURI) ? ' (Premium)' : /enhanced/i.test(v.name + v.voiceURI) ? ' (Enhanced)' : '';
    const label = /premium|enhanced/i.test(v.name) ? v.name : v.name + q;
    const twin = all.some(x => x !== v && x.name === v.name && x.lang !== v.lang);
    sel.add(new Option(twin ? `${label}, ${v.lang}` : label, v.voiceURI));
  }
  sel.value = all.some(v => v.voiceURI === chosenVoice(lang)) ? chosenVoice(lang) : '';
}
if ('speechSynthesis' in window) speechSynthesis.addEventListener?.('voiceschanged', fillVoicePicker);
$('#s-voice').addEventListener('change', e => {
  settings.voices = { ...settings.voices, [bookLang().split('-')[0]]: e.target.value }; saveSettings();
  if (tts.playing) ttsPlay(false);
});
$('#voice-test').addEventListener('click', () => { // a line from this very book
  if (!canSpeak()) return;
  const lang = bookLang(), v = voiceFor(lang);
  const line = (current?.blocks || []).map(ttsText).find(t => t.length > 25 && pieceLang(t, lang) === lang) || current?.meta.title || '';
  const text = ttsChunks(line).reduce((a, c) => (a.length < 60 ? `${a} ${c.text}` : a), '').slice(0, 160);
  if (native) { native('voiceTest', { voice: v?.voiceURI || '', lang: v?.lang || lang, rate: tts.rate, text }); return; }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = v?.lang || lang; if (v) u.voice = v; u.rate = tts.rate;
  speechSynthesis.speak(u);
});

// Spoken text of a block: skip footnote markers ([2], superscripts) and leftover link arrows.
function ttsText(el) {
  if (!el || el.matches('img, svg, hr') || el.closest('.end-mark')) return '';
  const clone = el.cloneNode(true);
  clone.querySelectorAll('sup, a[data-goto]').forEach(n => { if (n.textContent.trim().length <= 6) n.remove(); });
  return clone.textContent.replace(/\[\d{1,4}\]|[↑↩]/g, '').replace(/\s+/g, ' ').trim();
}

// Long paragraphs are split at spaces / punctuation (Thai puts spaces between phrases) into ~220-char chunks.
// Split a paragraph into spoken phrases. Thai marks phrase breaks with spaces, so each space between
// Thai words is a pause — except before ๆ, and around numbers / short English bits ("บทที่ 6",
// "ใช้ iPhone ทุกวัน") which stay inside the phrase. Runs of 3+ English words become their own phrase
// (read with the English voice) and only break at punctuation.
// Returns [{ text, pause }] where pause is 'phrase' | 'sentence'.
// Names in translated novels often contain a space ("ฉี่เหยียน เก๋อเกิน") that looks like a phrase break.
// Learn them from the book: count every space by the letters on each side; a pair that recurs
// (same name, again and again) is kept together. Ordinary phrase breaks almost never repeat exactly.
const PAIR_K = 5;      // letters looked at on each side of the space
const PAIR_MIN = 3;    // occurrences in the book to count as a name / fixed phrase
const pairKey = (a, b) => a.slice(-PAIR_K) + ' ' + b.slice(0, PAIR_K);
function bookPairs() {
  if (current.pairs) return current.pairs;
  const text = content.textContent;
  const counts = new Map();
  const re = /\s+/g;
  let m;
  while ((m = re.exec(text))) {
    const left = text.slice(Math.max(0, m.index - PAIR_K), m.index).split(/\s/).pop();
    const right = text.slice(re.lastIndex, re.lastIndex + PAIR_K).split(/\s/)[0];
    if (!left || !right || !THAI.test(left) || !THAI.test(right)) continue;
    const k = left + ' ' + right;
    counts.set(k, (counts.get(k) || 0) + 1);
  }
  current.pairs = counts;
  return counts;
}
const ttsTogether = (a, b) => (bookPairs().get(pairKey(a, b)) || 0) >= PAIR_MIN;

function ttsChunks(text, together = () => false) {
  // Chinese and Japanese have no spaces: pause after their own full stops
  const tokens = text.replace(/([。！？；][」』”’）]*)/g, '$1 ').split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];
  // group consecutive non-Thai tokens into runs; short runs (< 3 words) are "inline" and glue to neighbours
  const kind = tokens.map(t => (THAI.test(t) ? 'th' : 'lat'));
  const inline = new Array(tokens.length).fill(false);
  for (let i = 0; i < tokens.length;) {
    if (kind[i] === 'th') { i++; continue; }
    let j = i;
    while (j < tokens.length && kind[j] === 'lat') j++;
    const words = tokens.slice(i, j).filter(t => /\p{L}{2,}/u.test(t)).length;
    if (words < 3) for (let k = i; k < j; k++) inline[k] = true;
    i = j;
  }
  const ENDS = /[.!?…。！？؟।]["”’)」』）]*$|["”’」』]$/;
  const out = [];
  let cur = tokens[0];
  for (let i = 1; i < tokens.length; i++) {
    const a = tokens[i - 1], b = tokens[i];
    let brk;
    if (/^ๆ/.test(b)) brk = false;                                   // "เล็ก ๆ"
    else if (inline[i] || inline[i - 1]) brk = ENDS.test(a);          // numbers / short English inside Thai
    else if (kind[i - 1] === 'lat' && kind[i] === 'lat') brk = /[,;:.!?…。！？；،؛؟।]["”’)」』）]*$/.test(a); // English: punctuation only
    else brk = !together(a, b);                                       // Thai phrase boundary, unless a name
    if (brk) { out.push(cur); cur = b; } else cur += ' ' + b;
  }
  out.push(cur);
  // hard-split anything very long (no spaces) so the voice engine doesn't choke
  const res = [];
  for (const t of out) {
    let rest = t;
    while (rest.length > 250) { // cut at a comma or a space if there is one
      const cut = Math.max(rest.slice(0, 250).search(/[，、,;][^，、,;]*$/), rest.lastIndexOf(' ', 249)), n = cut > 80 ? cut + 1 : 250;
      res.push({ text: rest.slice(0, n), pause: 'phrase' }); rest = rest.slice(n);
    }
    if (rest.trim()) res.push({ text: rest, pause: ENDS.test(t) ? 'sentence' : 'phrase' });
  }
  return res;
}

async function ttsKeepAwake(on) {
  try {
    if (on && 'wakeLock' in navigator && !tts.lock) {
      tts.lock = await navigator.wakeLock.request('screen');
      tts.lock.addEventListener('release', () => { tts.lock = null; });
    } else if (!on && tts.lock) { await tts.lock.release(); tts.lock = null; }
  } catch { /* not supported or refused: reading still works while the screen is on */ }
}

function ttsStart() {
  track('Read.listen', { kind: current.meta.type, language: current.lang || 'unknown' });
  if (!current || current.kind !== 'text') return;
  if (!canSpeak()) { toast('Read aloud is not available here'); return; }
  if (voiceList().length && !voiceFor(bookLang())) toast(`No ${langName(bookLang())} voice found. Add one in iPhone Settings, Accessibility, Read & Speak, Voices`, 6000);
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* older iOS */ }
  // start at the first paragraph visible below the top bar
  const barH = $('#reader').classList.contains('immersive') ? 0 : $('#r-top').offsetHeight;
  const y = scroller.scrollTop + barH;
  const b0 = paged() && current.page >= 0 ? current.pages[current.page].b0 : 0;
  const i = scroller.scrollTop < 10 ? b0 : current.blocks.findIndex((b, j) => j >= b0 && blockTop(b) + b.getBoundingClientRect().height / 2 > y);
  tts.idx = Math.max(0, i);
  tts.on = true;
  document.body.classList.add('tts-on');
  $('#tts-bar').hidden = false;
  $('#tts-rate').textContent = tts.rate + '×';
  ttsKeepAwake(true);
  ttsPlay(true);
}

function ttsStop() {
  if (!tts.on) return;
  tts.on = false; tts.playing = false; tts.gen++;
  if (native) native('ttsStop');
  try { speechSynthesis.cancel(); } catch { /* ignore */ }
  $$('.speaking').forEach(el => el.classList.remove('speaking'));
  $('#tts-bar').hidden = true;
  document.body.classList.remove('tts-on');
  ttsKeepAwake(false);
}

function ttsSetPlaying(on) {
  tts.playing = on;
  $('#tts-play').innerHTML = icon(on ? 'pause' : 'play');
  $('#tts-play').setAttribute('aria-label', on ? 'Pause' : 'Play');
}

// (Re)start reading the current block from its first chunk (fresh=true) or the current chunk.
function ttsPlay(fresh) {
  const gen = ++tts.gen;
  if (native) { ttsNative(fresh, gen); return; }
  try { speechSynthesis.cancel(); } catch { /* ignore */ }
  ttsSetPlaying(true);
  if (fresh) ttsLoadBlock();
  if (!tts.on) return;
  setTimeout(() => ttsSpeak(gen), 60); // iOS drops a speak() issued in the same tick as cancel()
}

function ttsLoadBlock() {
  const blocks = current.blocks;
  while (tts.idx < blocks.length && !ttsText(blocks[tts.idx])) tts.idx++;
  $$('.speaking').forEach(el => el.classList.remove('speaking'));
  if (tts.idx >= blocks.length) { ttsStop(); toast('End of book'); return; }
  const el = blocks[tts.idx];
  if (paged() && current.blockPage[tts.idx] !== current.page) goPage(current.blockPage[tts.idx], 'top');
  el.classList.add('speaking');
  tts.chunks = ttsChunks(ttsText(el), ttsTogether);
  tts.ci = 0;
  if (Date.now() > tts.followPausedUntil) {
    scroller.scrollTo({ top: blockTop(el) - scroller.clientHeight * 0.28, behavior: 'smooth' });
  }
}

// gap after a phrase / sentence / paragraph, in ms at 1× (shorter when reading faster)
const TTS_PAUSE = { phrase: 180, sentence: 420, paragraph: 650 };
function ttsSpeak(gen) {
  if (gen !== tts.gen || !tts.on || !tts.playing) return;
  if (tts.ci >= tts.chunks.length) { tts.idx++; ttsLoadBlock(); if (tts.on) ttsSpeak(gen); return; }
  const chunk = tts.chunks[tts.ci];
  const u = new SpeechSynthesisUtterance(chunk.text);
  const lang = pieceLang(chunk.text, bookLang()), v = voiceFor(lang);
  u.lang = v?.lang || lang;
  if (v) u.voice = v;
  u.rate = tts.rate;
  const next = () => {
    if (gen !== tts.gen) return;
    const last = tts.ci === tts.chunks.length - 1;
    const ms = TTS_PAUSE[last ? 'paragraph' : chunk.pause] / tts.rate;
    tts.ci++;
    setTimeout(() => ttsSpeak(gen), ms);
  };
  u.onend = next;
  u.onerror = e => { if (e.error === 'interrupted' || e.error === 'canceled') return; next(); };
  speechSynthesis.speak(u);
}

// In the app the phone's own speech engine reads from a queue it holds itself, so it carries on with the
// screen locked. This page only fills the queue and follows along.
function ttsNative(fresh, gen) {
  ttsSetPlaying(true);
  if (fresh) ttsLoadBlock();
  if (!tts.on) return;
  const blocks = current.blocks, book = current, from = tts.idx, skip = tts.ci;
  const voices = {}; // language → voice, for every language that turns up in the book
  const langOf = text => { const l = pieceLang(text, bookLang()); if (!(l in voices)) voices[l] = voiceFor(l)?.voiceURI || ''; return l; };
  const queue = (a, b) => {
    const out = [];
    for (let i = a; i < b; i++) {
      const cs = ttsChunks(ttsText(blocks[i]), ttsTogether);
      cs.forEach((c, k) => { if (i > from || k >= skip) out.push({ b: i, c: k, t: c.text, l: langOf(c.text), p: TTS_PAUSE[k === cs.length - 1 ? 'paragraph' : c.pause] }); });
    }
    return out;
  };
  let at = Math.min(blocks.length, from + 30);
  native('ttsStart', { gen, items: queue(from, at), more: at < blocks.length, rate: tts.rate, voices, title: current.meta.title, author: current.meta.author || '' });
  const fill = () => {
    if (gen !== tts.gen || current !== book || at >= blocks.length) return;
    const to = Math.min(blocks.length, at + 60);
    native('ttsMore', { gen, items: queue(at, to), voices, more: to < blocks.length });
    at = to; setTimeout(fill, 0);
  };
  setTimeout(fill, 0);
}
onNative('tts', e => {
  if (!tts.on || e.gen !== tts.gen || !current) return;
  if (e.playing !== tts.playing) ttsSetPlaying(e.playing);
  if (e.b !== tts.idx) {
    // chapters that went by while the phone was locked count as read
    if (paged()) for (let k = current.blockPage[tts.idx]; k < current.blockPage[e.b]; k++) markDone(current.pages[k].chs);
    tts.idx = e.b; ttsLoadBlock();
  }
  tts.ci = e.c;
});
onNative('ttsEnd', e => { if (tts.on && e.gen === tts.gen) { ttsStop(); toast('End of book'); } });

function ttsMove(dir) {
  const blocks = current.blocks;
  let i = tts.idx + dir;
  while (i >= 0 && i < blocks.length && !ttsText(blocks[i])) i += dir;
  tts.idx = Math.max(0, Math.min(blocks.length - 1, i));
  tts.followPausedUntil = 0;
  ttsPlay(true);
}

$('#tts-bar').addEventListener('click', e => {
  e.stopPropagation();
  const a = e.target.closest('[data-tts]')?.dataset.tts;
  if (!a) return;
  if (a === 'stop') ttsStop();
  if (a === 'prev') ttsMove(-1);
  if (a === 'next') ttsMove(1);
  if (a === 'play') {
    if (native && tts.playing) { ttsSetPlaying(false); native('ttsPause'); }
    else if (tts.playing) { tts.gen++; ttsSetPlaying(false); try { speechSynthesis.cancel(); } catch { /* ignore */ } }
    else { tts.followPausedUntil = 0; ttsPlay(false); }
  }
  if (a === 'rate') {
    tts.rate = TTS_RATES[(TTS_RATES.indexOf(tts.rate) + 1) % TTS_RATES.length];
    settings.ttsRate = tts.rate; saveSettings();
    $('#tts-rate').textContent = tts.rate + '×';
    if (tts.playing) ttsPlay(false);
  }
});

// If you scroll by hand while it reads, stop following for a few seconds so it doesn't yank the page.
for (const ev of ['touchstart', 'wheel']) scroller.addEventListener(ev, () => { if (tts.on) tts.followPausedUntil = Date.now() + 8000; }, { passive: true });

// iOS kills speech when the app is hidden; pick up again from the same paragraph when it comes back.
document.addEventListener('visibilitychange', () => {
  if (native) { if (document.visibilityState === 'visible' && tts.on) native('ttsSync'); return; }
  if (document.visibilityState === 'visible' && tts.on) {
    if (tts.playing) ttsPlay(false);
    ttsKeepAwake(true);
  }
});

/* ================= pdf ================= */
const pdfViewer = new PdfViewer({
  scroller: $('#p-scroll'),
  container: $('#p-pages'),
  onPage: (n, total) => {
    $('#p-pageno').textContent = `${n} / ${total}`;
    if (current?.kind === 'pdf') { if (current.meta.page && current.meta.page !== n) { current.meta.readAt = Date.now(); nudge(120000); } current.meta.page = n; current.meta.progress = total > 1 ? (n - 1) / (total - 1) : 1; savePdf();
      const book = current, m = current.meta;
      if (n < total) { book.turned = true; clearTimeout(book.endTimer); } else if (book.turned && !m.finished && total > 1) { // stayed on the last page
        clearTimeout(book.endTimer);
        book.endTimer = setTimeout(() => { if (current === book && m.page === total) { markFinished(m); savePdf(true); celebrate(m); } }, 2500);
      }
    }
  },
});
pdfViewer.onZoom = z => { $('#p-zoom').textContent = Math.round(z * 100) + '%'; if (current) { current.meta.zoom = z; savePdf(); } };

async function openPdf(meta, blob) {
  showView('pdfview');
  $('#p-title').textContent = meta.title;
  const me = current = { kind: 'pdf', meta, viewer: pdfViewer, blob, text: null };
  $('#p-toc').hidden = true;
  const pages = await pdfViewer.open(blob, { page: meta.page || 1, zoom: meta.zoom || 1 });
  $('#p-zoom').textContent = Math.round(pdfViewer.zoom * 100) + '%';
  if (meta.pages !== pages) { meta.pages = pages; db.putMeta(meta); }
  $('#p-scroll').focus({ preventScroll: true });
  me.reading = pdfText(meta, blob).then(t => { me.text = t; if (!$('#p-toc').hidden) fillPdfToc(); return t; }); // find the chapters while the pages are being looked at
  me.reading.catch(err => console.warn('PDF text', err));
}

/* ---- a PDF as flowing text ---- */
async function pdfText(meta, blob, onProgress) {
  try { const kept = JSON.parse(await db.getText(meta.id) || 'null'); if (kept?.v === PDF_TEXT_V) return kept; } catch { /* work it out again */ }
  const t = await readPdf(blob, onProgress);
  db.putText(meta.id, JSON.stringify(t));
  return t;
}
async function openPdfText(meta, blob) {
  let t = await pdfText(meta, blob, (i, n) => { if (i % 8 === 0) $('#busy-text').textContent = `Reading page ${i} of ${n}…`; });
  let why = t.poor === 'scan' ? 'This PDF is made of pictures, with no text inside.' : t.poor ? 'The letters inside this PDF are scrambled.' : '';
  if (why && native && confirm(`${why} Your phone can read the words from the pages instead. It has ${meta.pages || 'many'} pages, so this can take a while. Start?`)) {
    const thai = ['th-TH', 'en-US'], tries = t.thai ? [thai] : [[...new Set([...navigator.languages, 'en-US'])], thai, []];
    let stop = false; const b = $('#busy-stop'); b.hidden = false; b.onclick = () => { stop = true; b.hidden = true; };
    try {
      const r = await scanPdf(blob, (page, languages) => native('scanPage', { id: meta.id, page, languages }), tries, (i, n) => { $('#busy-text').textContent = i ? `Reading page ${i} of ${n}…` : 'Finding the language…'; return !stop; });
      if (r?.paras.length) { t = r; db.putText(meta.id, JSON.stringify(t)); }
      why = r ? 'No words were found in this PDF.' : 'Stopped.';
    } finally { b.hidden = true; }
  } else if (why && !native) why += ' It can only be shown as pages.'; else if (why) why = '';
  if (!t.paras.length) { meta.mode = 'pages'; await openPdf(meta, blob); if (why) toast(why, 5000); return false; }
  await openText(meta, blob, pdfBook(t));
  track('Read.pdfAsText', { language: current.lang || 'unknown', chapters: group(t.toc.length) });
  return true;
}
// Both views keep the same place: every paragraph knows its page.
async function showPdfText(listen) {
  const { meta, blob } = current, page = meta.page || 1, at = meta.textPage === page ? meta.pos : null;
  savePdf(true); $('#p-toc').hidden = true; $$('.scrim').forEach(s => s.remove());
  busy(true, 'Reading the pages…');
  try {
    if (current.reading) { $('#busy-text').textContent = 'Reading the pages…'; await current.reading.catch(() => {}); }
    if (current?.meta !== meta) return;
    pdfViewer.close(); clearTimeout(current.endTimer);
    meta.mode = 'text'; meta.pos = null;
    if (!await openPdfText(meta, blob)) return;
    if (at) restoreAnchor(at); else if (page > 1) { const b = current.blocks.findIndex(e => +e.dataset.page >= page); if (b > 0) restoreAnchor({ b, f: 0 }); }
    updateProgressUI(); savePosition(true);
    if (listen) ttsStart();
  } catch (err) { console.error(err); toast(`Couldn't read this PDF as text: ${err.message || err}`, 5000); closeItem(); } finally { busy(false); }
}
async function showPdfPages() {
  const { meta, blob } = current, b = current.blocks[getAnchor().b];
  ttsStop(); savePosition(true); closePanels(); $('#sel-bar').hidden = true; $('#anno-pop').hidden = true; $('#jump-back').hidden = true;
  meta.page = meta.textPage = +b?.dataset.page || meta.page || 1; meta.mode = 'pages';
  content.textContent = '';
  busy(true);
  try { await openPdf(meta, blob); savePdf(true); } finally { busy(false); }
}
function fillPdfToc() {
  const ol = $('#p-toc-list'), t = current.text; ol.textContent = '';
  if (!t || !t.toc.length) { const li = document.createElement('li'); li.className = 'empty'; li.textContent = t?.poor ? 'Tap “Read as text” first, then the chapters show up here' : t ? 'No chapters found in this PDF' : 'Finding the chapters…'; ol.append(li); return; }
  const now = t.toc.reduce((k, e, i) => (e.page <= (current.meta.page || 1) ? i : k), -1);
  t.toc.forEach((e, i) => {
    const li = document.createElement('li'); li.className = 'l' + Math.min(2, e.level);
    const b = document.createElement('button'); b.type = 'button'; b.dataset.page = e.page; b.classList.toggle('current', i === now);
    const s = document.createElement('span'); s.textContent = e.label; const n = document.createElement('small'); n.textContent = e.page;
    b.append(s, n); li.append(b); ol.append(li);
  });
  ol.querySelector('.current')?.scrollIntoView({ block: 'center' });
}
function togglePdfToc() {
  const open = $('#p-toc').hidden; $$('.scrim').forEach(s => s.remove()); $('#p-toc').hidden = !open;
  if (!open) return;
  const scrim = document.createElement('div'); scrim.className = 'scrim'; scrim.addEventListener('click', togglePdfToc); $('#pdfview').append(scrim);
  fillPdfToc();
}
$('#p-toc-list').addEventListener('click', e => { const b = e.target.closest('[data-page]'); if (b) { togglePdfToc(); pdfViewer.goTo(+b.dataset.page); } });

let pdfSaveTimer;
function savePdf(now = false) {
  clearTimeout(pdfSaveTimer);
  const go = () => { if (current?.kind === 'pdf') db.putMeta(current.meta); };
  if (now) go(); else pdfSaveTimer = setTimeout(go, 600);
}

$('#pdfview').addEventListener('click', e => {
  const a = e.target.closest('[data-action]');
  if (!a || !current) return;
  const act = a.dataset.action;
  if (act === 'close') closeItem();
  if (act === 'zoom-in') pdfViewer.onZoom(pdfViewer.setZoom(pdfViewer.zoom * 1.2));
  if (act === 'zoom-out') pdfViewer.onZoom(pdfViewer.setZoom(pdfViewer.zoom / 1.2));
  if (act === 'zoom-fit') pdfViewer.onZoom(pdfViewer.setZoom(1));
  if (act === 'toc') togglePdfToc();
  if (act === 'text') showPdfText();
  if (act === 'listen') showPdfText(true);
});
document.addEventListener('keydown', e => {
  if (current?.kind !== 'pdf' || e.target.matches('input')) return;
  const s = $('#p-scroll');
  if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); pdfViewer.goTo(pdfViewer.current() + 1); }
  if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); pdfViewer.goTo(pdfViewer.current() - 1); }
  if (e.key === ' ') { e.preventDefault(); s.scrollBy({ top: (e.shiftKey ? -1 : 1) * s.clientHeight * 0.9, behavior: 'smooth' }); }
});

/* ================= lifecycle ================= */
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { savePosition(true); if (current?.kind === 'pdf') savePdf(true); }
});
window.addEventListener('pagehide', () => { savePosition(true); if (current?.kind === 'pdf') savePdf(true); });
// Re-anchor only when the WIDTH changes (rotation, split view): that's what reflows text.
// Height changes (browser toolbar showing/hiding on tap) must not move the page.
let lastWidth = window.innerWidth;
window.addEventListener('resize', () => {
  if (window.innerWidth === lastWidth) return;
  lastWidth = window.innerWidth;
  if (current?.kind !== 'text' || !liveAnchor) return;
  const a = liveAnchor;
  requestAnimationFrame(() => restoreAnchor(a));
});


// Files opened via "Open with…" on installed PWA (desktop Chrome/Edge)
if ('launchQueue' in window) {
  window.launchQueue.setConsumer(async params => {
    if (!params.files?.length) return;
    const files = await Promise.all(params.files.map(h => h.getFile()));
    await addFiles(files);
  });
}

$('.busy-bao').innerHTML = bao('read');
applyReaderSettings();

/* ================= the iPhone app ================= */
// Files arrive from the picker, "Open in Baomark" in other apps, or the Baomark folder in Files.
onNative('import', async e => {
  if (current) await closeItem();
  while (isWriting()) await backWriting();
  const files = [];
  for (const f of e.files) {
    const blob = await (await fetch(`_inbox/${f.token}`)).blob();
    const file = new File([blob], f.name); file.token = f.token;
    files.push(file);
  }
  await addFiles(files);
});
onNative('back', () => { // swipe from the left edge
  if (closeQuote() || closeUpgrade() || closeAccount() || closeFinish()) return;
  if ($('.menu')) closeMenu(); else if (!$('#add-more').hidden) addMenu(false);
  else if ($$('.panel').some(p => !p.hidden)) closePanels();
  else if (!$('#anno-edit').hidden) $('#anno-edit').hidden = true;
  else if (!$('#p-toc').hidden) togglePdfToc();
  else if (!$('#shelf').hidden) showView('library');
  else if (isWriting()) backWriting();
  else if (current) closeItem();
});
$('#btn-unlock').addEventListener('click', () => showUpgrade({ from: 'shelf' }));
$('#btn-stats').addEventListener('click', () => sheet('Help improve Baomark', [
  [statsOn() ? 'Turn it off' : 'Turn it on', () => { setStats(!statsOn()); refreshLibrary(); toast(statsOn() ? 'Thank you! Only anonymous counts are shared.' : 'Turned off. Nothing is shared.', 3500); }, '', 'Shares anonymous counts, like which buttons get used. Never your books, notes or name.'],
]));
initShop({ toast, changed: refreshLibrary });
$('#btn-account').addEventListener('click', showAccount);
const account = {
  toast, refresh: () => refreshLibrary(), cur: () => current, opening: () => openingId,
  notesChanged() { if (current?.kind !== 'text') return; $$('#r-content mark[data-id]').forEach(m => { const p = m.parentNode; while (m.firstChild) p.insertBefore(m.firstChild, m); m.remove(); p.normalize(); }); renderNotes(); updateNoteCount(); },
  ask(read, done) { // you read on somewhere else, and this phone has the same book open
    let said = false; const answer = yes => { if (!said) { said = true; done(yes); } };
    const where = read.mode !== 'text' && read.page && !read.pos ? `page ${read.page}` : `${read.chLabel ? `${read.chLabel}, ` : ''}${Math.round((read.progress || 0) * 100)}%`;
    sheet('You read on somewhere else', [[`Go to ${where}`, () => answer(true)], ['Stay here', () => answer(false)]]);
    const menu = $('.menu'), gone = new MutationObserver(() => { if (!menu.isConnected) { gone.disconnect(); setTimeout(() => answer(false), 50); } }); gone.observe(document.body, { childList: true });
  },
  async show(m) { if (current?.meta.id !== m.id) return; const { id } = m; const was = { ...m }; await closeItem(); await db.putMeta(was); openItem(id); },
};
refreshLibrary().then(() => { initAccount(account); if (native) { loadVoices(); native('ready'); } });
document.addEventListener('visibilitychange', () => { // put away: save now. back again: see what other phones did
  if (document.visibilityState === 'hidden') { if (current?.kind === 'text') savePosition(true); else if (current) savePdf(true); }
  sync();
});
if (native) document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') loadVoices(); });
initWriting({ saved: ms => nudge(ms), settings, saveSettings, toast, busy, sheet, showView, changeCover, finishWriting, share: (blob, name) => shareBlob(blob, name), refresh: () => { showTab('write'); return refreshLibrary(); }, read: id => openItem(id, true) });
globalThis.__baoCurrent = () => current; // for automated tests

initNotes({
  BLOCK_SEL, scroller, content, settings, saveSettings, toast, busy, openPanel, closePanels,
  cur: () => current,
  save: () => { if (current) db.putMeta(current.meta); nudge(); },
  share: (blob, name) => shareBlob(blob, name),
  copy: text => (native ? native('copy', { text }) : navigator.clipboard.writeText(text)),
  quote: q => showQuote(q, { share: (blob, name) => shareBlob(blob, name), toast }),
  chapterOf: el => { const i = tocOfBlock(current.blocks.indexOf(el)); return i >= 0 ? current.toc[i].label : ''; },
  jumpToEl: el => { backAnchor = getAnchor(); revealEl(el); scroller.scrollTop = blockTop(el) - scroller.clientHeight * 0.3; $('#jump-back').hidden = false; savePosition(); },
});
