import { db } from './db.js';
import { detectType, baseName, readMeta, loadBook } from './formats.js';
import { PdfViewer, pdfThumbnail } from './pdfview.js';
import { initNotes, renderAll as renderNotes, handleTap as noteTap, openNotesPanel, updateCount as updateNoteCount } from './notes.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

/* ================= settings ================= */
const APP_VERSION = 'v20';
const DEFAULTS = { size: 19, line: 1.7, margin: 6, font: 'sans', theme: 'light', align: 'start', dim: 0, tap: 'off', indent: 'small' };
const settings = { ...DEFAULTS, ...JSON.parse(localStorage.getItem('reader-settings') || '{}') };
// one-time: side-tap scrolling used to default to on; it caused accidental jumps while reading
if (!settings.m1) { settings.tap = 'off'; settings.m1 = 1; localStorage.setItem('reader-settings', JSON.stringify(settings)); }
const saveSettings = () => localStorage.setItem('reader-settings', JSON.stringify(settings));

const THEME_COLORS = { light: '#ffffff', sepia: '#f4ecd8', green: '#dfeedd', dark: '#22252a', black: '#000000' };
function applyTheme() {
  document.body.dataset.theme = settings.theme;
  document.querySelector('meta[name=theme-color]').content = THEME_COLORS[settings.theme];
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
const IS_STANDALONE = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const hue = s => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

/* ================= library ================= */
let tab = 'books';
let items = [];
const coverUrls = new Map();

async function refreshLibrary() {
  items = await db.allMeta();
  renderGrid();
  if (navigator.storage?.estimate) {
    const { usage, quota } = await navigator.storage.estimate();
    $('#storage-info').textContent = `${items.length} file${items.length === 1 ? '' : 's'} · ${fmtSize(usage || 0)} used of ${fmtSize(quota || 0)} available on this device · nothing leaves your device · Shelf ${APP_VERSION}`;
  }
}

function renderGrid() {
  const q = $('#search').value.trim().toLowerCase();
  const sort = $('#sort').value;
  let list = items.filter(m => (tab === 'pdf') === (m.type === 'pdf'));
  if (q) list = list.filter(m => (m.title + ' ' + (m.author || '')).toLowerCase().includes(q));
  list.sort((a, b) => sort === 'title' ? a.title.localeCompare(b.title, 'th')
    : sort === 'added' ? b.added - a.added
    : (b.opened || b.added) - (a.opened || a.added));

  const grid = $('#grid');
  grid.textContent = '';
  $('#empty').hidden = list.length > 0 || !!q;
  for (const m of list) {
    const card = document.createElement('div');
    card.className = 'card';
    card.dataset.id = m.id;
    const cover = document.createElement('div');
    cover.className = 'cover';
    if (m.cover) {
      if (!coverUrls.has(m.id)) coverUrls.set(m.id, URL.createObjectURL(m.cover));
      const img = new Image();
      img.src = coverUrls.get(m.id); img.alt = '';
      cover.appendChild(img);
    } else {
      const g = document.createElement('div');
      g.className = 'gen';
      const h = hue(m.title);
      g.style.background = `linear-gradient(160deg, hsl(${h} 45% 42%), hsl(${(h + 40) % 360} 50% 28%))`;
      g.innerHTML = '<span></span><small></small>';
      g.firstChild.textContent = m.title;
      g.lastChild.textContent = m.author || '';
      cover.appendChild(g);
    }
    const badge = document.createElement('span');
    badge.className = 'badge'; badge.textContent = m.type;
    cover.appendChild(badge);
    const more = document.createElement('button');
    more.className = 'more'; more.type = 'button'; more.textContent = '⋯'; more.setAttribute('aria-label', 'More');
    cover.appendChild(more);
    card.appendChild(cover);
    const prog = document.createElement('div');
    prog.className = 'bar-prog';
    prog.innerHTML = `<i style="width:${m.finished ? 100 : Math.round((m.progress || 0) * 100)}%"></i>`;
    card.appendChild(prog);
    if (m.finished) {
      card.classList.add('finished');
      const fb = document.createElement('span'); fb.className = 'done-badge'; fb.textContent = '✓ Finished';
      cover.appendChild(fb);
    }
    const t = document.createElement('div'); t.className = 't'; t.textContent = m.title; card.appendChild(t);
    const a = document.createElement('div'); a.className = 'a';
    a.textContent = m.type === 'pdf' && m.pages ? `${m.pages} pages · ${fmtSize(m.size)}` : (m.author || fmtSize(m.size));
    card.appendChild(a);
    if (m.chapters && m.done?.length && !m.finished) {
      const c = document.createElement('div'); c.className = 'chap-count';
      c.textContent = `✓ ${m.done.length} / ${m.chapters} chapters`;
      card.appendChild(c);
    }
    grid.appendChild(card);
  }
}

$('#grid').addEventListener('click', e => {
  const card = e.target.closest('.card');
  if (!card) return;
  if (e.target.closest('.more')) { showMenu(card.dataset.id, e.target.closest('.more')); return; }
  openItem(card.dataset.id);
});
$('#grid').addEventListener('contextmenu', e => {
  const card = e.target.closest('.card');
  if (card) { e.preventDefault(); showMenu(card.dataset.id, card); }
});

function closeMenu() { $$('.menu').forEach(m => m.remove()); }
function showMenu(id, anchor) {
  closeMenu();
  const m = items.find(x => x.id === id);
  const menu = document.createElement('div');
  menu.className = 'menu';
  menu.innerHTML = `<button data-a="open">Open</button><button data-a="rename">Rename</button>
    <button data-a="reset">Mark as unread</button><button data-a="save">Save a copy to device</button>
    <button data-a="delete" class="danger">Delete</button>`;
  document.body.appendChild(menu);
  const r = anchor.getBoundingClientRect();
  const left = Math.min(r.left, innerWidth - menu.offsetWidth - 8);
  const top = r.bottom + menu.offsetHeight + 8 > innerHeight ? r.top - menu.offsetHeight - 4 : r.bottom + 4;
  menu.style.left = Math.max(8, left) + 'px';
  menu.style.top = Math.max(8, top) + 'px';
  menu.addEventListener('click', async e => {
    const a = e.target.dataset.a;
    if (!a) return;
    closeMenu();
    if (a === 'open') openItem(id);
    if (a === 'rename') {
      const t = prompt('Title', m.title);
      if (t && t.trim()) { m.title = t.trim(); await db.putMeta(m); renderGrid(); }
    }
    if (a === 'reset') { m.progress = 0; m.pos = null; m.page = 1; m.done = []; m.finished = false; await db.putMeta(m); renderGrid(); }
    if (a === 'save') saveCopy(m);
    if (a === 'delete' && confirm(`Delete "${m.title}" from this device?`)) {
      await db.remove(id);
      URL.revokeObjectURL(coverUrls.get(id)); coverUrls.delete(id);
      refreshLibrary();
    }
  });
  setTimeout(() => document.addEventListener('click', closeMenu, { once: true }), 0);
}

async function saveCopy(m) {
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
  tab = b.dataset.tab;
  $$('.tab').forEach(x => x.classList.toggle('active', x === b));
  renderGrid();
}));
$('#search').addEventListener('input', renderGrid);
$('#sort').addEventListener('change', () => { localStorage.setItem('reader-sort', $('#sort').value); renderGrid(); });
$('#sort').value = localStorage.getItem('reader-sort') || 'recent';

/* ---------- adding files ---------- */
// iOS Files greys out .epub/.docx for some type filters, so let every file be picked there and validate after.
if (IS_IOS) $('#file-input').removeAttribute('accept');
const pick = () => $('#file-input').click();
$('#btn-add').addEventListener('click', pick);
document.querySelector('[data-action=add]').addEventListener('click', pick);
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
  let added = 0, lastType = null;
  const errors = [];
  for (const file of files) {
    busy(true, `Adding ${file.name}…`);
    try {
      const type = detectType(file);
      const dup = items.find(m => m.fileName === file.name && m.size === file.size);
      if (dup) { errors.push(`${file.name}: already on shelf`); continue; }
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
      await db.add(meta, new Blob([await file.arrayBuffer()], { type: file.type || '' }));
      added++; lastType = type;
    } catch (err) {
      console.error(err);
      errors.push(err.message || String(err));
    }
  }
  busy(false);
  if (added) {
    navigator.storage?.persist?.(); // ask the browser not to evict the library
    if (lastType) {
      tab = lastType === 'pdf' ? 'pdf' : 'books';
      $$('.tab').forEach(x => x.classList.toggle('active', x.dataset.tab === tab));
    }
    await refreshLibrary();
  }
  if (errors.length) toast(errors.join('\n'), 5000);
  else if (added) toast(`Added ${added} file${added > 1 ? 's' : ''}`);
}

/* ================= open / close ================= */
let current = null; // { meta, kind: 'text'|'pdf', ... }

async function openItem(id) {
  const meta = await db.getMeta(id);
  if (!meta) return;
  busy(true);
  $('#toast').hidden = true;
  try {
    const blob = await db.getFile(id);
    if (!blob) throw new Error('File data missing — delete and re-add it.');
    meta.opened = Date.now();
    db.putMeta(meta);
    if (meta.type === 'pdf') await openPdf(meta, blob);
    else await openText(meta, blob);
    history.pushState({ reading: id }, '');
  } catch (err) {
    console.error(err);
    toast(`Couldn't open: ${err.message || err}`, 5000);
    showView('library');
  } finally {
    busy(false);
  }
}

function showView(name) {
  for (const v of ['library', 'reader', 'pdfview']) $('#' + v).hidden = v !== name;
}

async function closeItem(fromPop = false) {
  if (!current) return;
  const c = current;
  if (c.kind === 'text') { ['#sel-bar', '#anno-pop', '#anno-edit'].forEach(s => { $(s).hidden = true; }); ttsStop(); $('#jump-back').hidden = true; $('#note-pop').hidden = true; backAnchor = null; savePosition(true); c.book.dispose(); $('#r-content').textContent = ''; closePanels(); }
  if (c.kind === 'pdf') { savePdf(true); c.viewer.close(); }
  current = null;
  showView('library');
  if (!fromPop && history.state?.reading) history.back();
  refreshLibrary();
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

async function openText(meta, blob) {
  const book = await loadBook(blob, meta.type);
  content.textContent = '';
  content.appendChild(book.root);
  const end = document.createElement('p');
  end.className = 'end-mark'; end.textContent = '— end —';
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

  current = { kind: 'text', meta, book, blocks, toc: tocTargets, pairs: null, blob };
  setupChapters();
  renderNotes();
  updateNoteCount();
  $('#r-title').textContent = meta.title;
  buildToc();
  applyReaderSettings();
  showView('reader');
  $('#reader').classList.add('immersive');

  // wait for images so offsets are final, then jump to last position
  const imgs = [...content.querySelectorAll('img')];
  await Promise.race([Promise.all(imgs.map(i => i.decode ? i.decode().catch(() => {}) : null)), new Promise(r => setTimeout(r, 2500))]);
  if (meta.pos) restoreAnchor(meta.pos); else scroller.scrollTop = 0;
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
  let lo = 0, hi = blocks.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (blockTop(blocks[mid]) <= y) lo = mid; else hi = mid - 1;
  }
  const el = blocks[lo];
  const h = el.getBoundingClientRect().height || 1;
  return { b: lo, f: Math.min(4, Math.max(-4, (y - blockTop(el)) / h)) }; // >1 = gap below the block, <0 = above the first block
}

function restoreAnchor(a) {
  const el = current.blocks[Math.min(a.b, current.blocks.length - 1)];
  if (!el) return;
  scroller.scrollTop = blockTop(el) + (a.f || 0) * el.getBoundingClientRect().height - 4;
}

function progress() {
  const max = scroller.scrollHeight - scroller.clientHeight - window.innerHeight * 0.45 + 40;
  return max > 0 ? Math.min(1, Math.max(0, scroller.scrollTop / max)) : 1;
}

let saveTimer;
/* ---- chapters = contents entries (leaf level), each running to the next entry ---- */
// Used by the bottom slider (moves within the current chapter) and the "chapter done" marks.
function setupChapters() {
  const t = current.toc;
  const leaves = t.filter((e, i) => !(t[i + 1] && t[i + 1].level > e.level));
  const m = current.meta;
  current.chs = leaves;
  current.chapIn = { i: -1, since: 0 };
  if (m.doneV !== 2) { m.done = []; m.finished = false; m.doneV = 2; } // old section-based marks were wrong for Word files
  m.chapters = leaves.length;
  m.done = (m.done || []).filter(i => i < leaves.length);
  m.done.forEach(i => addDoneMark(i));
}
function chStart(i) { return blockTop(current.chs[i].el) - 8; }
function chEnd(i) {
  const n = current.chs[i + 1];
  if (n) return blockTop(n.el) - 8;
  const last = current.blocks[current.blocks.length - 1];
  return last ? blockTop(last) + last.offsetHeight : scroller.scrollHeight;
}
function chAt(y) {
  const c = current.chs;
  if (!c?.length) return -1;
  let idx = -1;
  for (let i = 0; i < c.length; i++) { if (chStart(i) <= y) idx = i; else break; }
  return idx;
}
function addDoneMark(i) {
  const n = current.chs.length;
  const mark = document.createElement('div');
  mark.className = 'chap-mark';
  mark.textContent = `✓ Chapter done · ${i + 1} of ${n}`;
  const next = current.chs[i + 1]?.el;
  if (!next) { content.querySelector('section.chap:last-of-type, :scope > *:last-child')?.append(mark); return; }
  const sec = next.matches('section.chap') ? next : next.parentElement.matches('section.chap') && next === next.parentElement.firstElementChild ? next.parentElement : null;
  if (sec && sec.previousElementSibling) sec.previousElementSibling.append(mark);
  else next.before(mark);
}
function markDone(i) {
  const m = current.meta, n = current.chs.length;
  if (m.done.includes(i)) return;
  m.done.push(i);
  addDoneMark(i);
  if (m.done.length >= n && !m.finished) {
    m.finished = true;
    toast(`🎉 Book finished! All ${n} chapters`, 4000, 'win');
  } else {
    toast(`✓ ${current.chs[i].label} done · ${m.done.length} / ${n}`, 2800, 'win');
  }
  buildToc();
  savePosition(true);
}
function checkChapterDone() {
  if (!current || current.kind !== 'text' || !current.chs?.length) return;
  const i = chAt(scroller.scrollTop + scroller.clientHeight * 0.5);
  if (i < 0) return;
  const now = Date.now();
  if (current.chapIn.i !== i) current.chapIn = { i, since: now };
  if (current.meta.done.includes(i)) return;
  // the end of the chapter is on screen, and the reader actually spent time in it (not a quick fling past)
  const end = chEnd(i);
  const endVisible = end <= scroller.scrollTop + scroller.clientHeight - 40;
  const short = end - chStart(i) < scroller.clientHeight * 2;
  if (endVisible && (short || now - current.chapIn.since > 8000 || tts.on)) markDone(i);
}
scroller.addEventListener('scroll', () => { clearTimeout(checkChapterDone.t); checkChapterDone.t = setTimeout(checkChapterDone, 250); }, { passive: true });
setInterval(checkChapterDone, 3000); // catches a reader who stops right at the chapter end

function savePosition(now = false) {
  if (!current || current.kind !== 'text') return;
  clearTimeout(saveTimer);
  const doSave = () => {
    if (!current || current.kind !== 'text') return;
    current.meta.pos = getAnchor();
    current.meta.progress = progress();
    db.putMeta(current.meta);
  };
  if (now) doSave(); else saveTimer = setTimeout(doSave, 500);
}

function currentChapter() {
  const t = current.toc;
  if (!t.length) return -1;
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
  const pct = (p * 100).toFixed(p < 0.1 ? 1 : 0) + '%';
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
  scroller.scrollTop = blockTop(t.el) - 8;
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
  if (act === 'settings') { fillVoicePicker(); openPanel('#settings-panel'); }
  if (act === 'listen') { if (tts.on) ttsStop(); else ttsStart(); }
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
const tts = { on: false, playing: false, idx: 0, chunks: [], ci: 0, gen: 0, rate: Number(settings.ttsRate) || 1, followPausedUntil: 0, voices: null, lock: null };
const TTS_RATES = [0.8, 1, 1.2, 1.5, 1.8];
const THAI = /[฀-๿]/;

const isLang = (v, lang) => v.lang.replace('_', '-').toLowerCase().startsWith(lang);
const voiceRank = v => (/premium|enhanced|natural|neural/i.test(v.name + ' ' + v.voiceURI) ? 0 : 1) + (v.localService ? 0 : 2);
function ttsVoices() {
  const all = speechSynthesis.getVoices();
  if (!all.length) return null;
  const pick = lang => all.filter(v => isLang(v, lang)).sort((a, b) => voiceRank(a) - voiceRank(b))[0] || null;
  const chosen = settings.ttsVoice && all.find(v => v.voiceURI === settings.ttsVoice);
  return { th: chosen || pick('th'), en: pick('en') };
}
// Voice picker in Aa settings: every Thai voice installed on the phone, best first.
function fillVoicePicker() {
  const sel = $('#s-voice');
  if (!('speechSynthesis' in window)) { sel.innerHTML = '<option>Not supported</option>'; sel.disabled = true; return; }
  const th = speechSynthesis.getVoices().filter(v => isLang(v, 'th')).sort((a, b) => voiceRank(a) - voiceRank(b));
  sel.textContent = '';
  if (!th.length) { sel.add(new Option('No Thai voice installed — see below', '')); sel.disabled = true; return; }
  sel.disabled = false;
  sel.add(new Option('Automatic (best installed)', ''));
  for (const v of th) {
    const q = /premium/i.test(v.name + v.voiceURI) ? ' — Premium' : /enhanced/i.test(v.name + v.voiceURI) ? ' — Enhanced' : '';
    sel.add(new Option(/premium|enhanced/i.test(v.name) ? v.name : v.name + q, v.voiceURI));
  }
  sel.value = th.some(v => v.voiceURI === settings.ttsVoice) ? settings.ttsVoice : '';
}
if ('speechSynthesis' in window) speechSynthesis.addEventListener?.('voiceschanged', () => { tts.voices = ttsVoices(); fillVoicePicker(); });
$('#s-voice').addEventListener('change', e => {
  settings.ttsVoice = e.target.value; saveSettings();
  tts.voices = ttsVoices();
  if (tts.playing) ttsPlay(false);
});
$('#voice-test').addEventListener('click', () => {
  if (!('speechSynthesis' in window)) return;
  tts.voices = ttsVoices();
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance('สวัสดีค่ะ นี่คือเสียงอ่านหนังสือ วันรุ่งขึ้นฉี่เหยียน เก๋อเกิน ออกเดินทางแต่เช้า');
  u.lang = 'th-TH';
  if (tts.voices?.th) u.voice = tts.voices.th;
  u.rate = tts.rate;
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
  const tokens = text.split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];
  // group consecutive non-Thai tokens into runs; short runs (< 3 words) are "inline" and glue to neighbours
  const kind = tokens.map(t => (THAI.test(t) ? 'th' : 'lat'));
  const inline = new Array(tokens.length).fill(false);
  for (let i = 0; i < tokens.length;) {
    if (kind[i] === 'th') { i++; continue; }
    let j = i;
    while (j < tokens.length && kind[j] === 'lat') j++;
    const words = tokens.slice(i, j).filter(t => /[A-Za-z]{2,}/.test(t)).length;
    if (words < 3) for (let k = i; k < j; k++) inline[k] = true;
    i = j;
  }
  const ENDS = /[.!?…]["”’)]*$|["”’]$/;
  const out = [];
  let cur = tokens[0];
  for (let i = 1; i < tokens.length; i++) {
    const a = tokens[i - 1], b = tokens[i];
    let brk;
    if (/^ๆ/.test(b)) brk = false;                                   // "เล็ก ๆ"
    else if (inline[i] || inline[i - 1]) brk = ENDS.test(a);          // numbers / short English inside Thai
    else if (kind[i - 1] === 'lat' && kind[i] === 'lat') brk = /[,;:.!?…]["”’)]*$/.test(a); // English: punctuation only
    else brk = !together(a, b);                                       // Thai phrase boundary, unless a name
    if (brk) { out.push(cur); cur = b; } else cur += ' ' + b;
  }
  out.push(cur);
  // hard-split anything very long (no spaces) so the voice engine doesn't choke
  const res = [];
  for (const t of out) {
    for (let k = 0; k < t.length; k += 250) {
      const piece = t.slice(k, k + 250);
      res.push({ text: piece, pause: k + 250 >= t.length && ENDS.test(t) ? 'sentence' : 'phrase' });
    }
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
  if (!current || current.kind !== 'text') return;
  if (!('speechSynthesis' in window)) { toast('Read-aloud is not supported in this browser'); return; }
  tts.voices = tts.voices || ttsVoices();
  if (tts.voices && !tts.voices.th) toast('No Thai voice found. Add one: Settings → Accessibility → Spoken Content → Voices → Thai', 6000);
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* older iOS */ }
  // start at the first paragraph visible below the top bar
  const barH = $('#reader').classList.contains('immersive') ? 0 : $('#r-top').offsetHeight;
  const y = scroller.scrollTop + barH;
  const i = scroller.scrollTop < 10 ? 0 : current.blocks.findIndex(b => blockTop(b) + b.getBoundingClientRect().height / 2 > y);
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
  try { speechSynthesis.cancel(); } catch { /* ignore */ }
  $$('.speaking').forEach(el => el.classList.remove('speaking'));
  $('#tts-bar').hidden = true;
  document.body.classList.remove('tts-on');
  ttsKeepAwake(false);
}

function ttsSetPlaying(on) {
  tts.playing = on;
  $('#tts-play').textContent = on ? '⏸︎' : '▶︎';
  $('#tts-play').setAttribute('aria-label', on ? 'Pause' : 'Play');
}

// (Re)start reading the current block from its first chunk (fresh=true) or the current chunk.
function ttsPlay(fresh) {
  const gen = ++tts.gen;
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
  const thai = THAI.test(chunk.text);
  u.lang = thai ? 'th-TH' : 'en-US';
  const v = tts.voices && (thai ? tts.voices.th : (tts.voices.en || tts.voices.th));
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
    if (tts.playing) { tts.gen++; ttsSetPlaying(false); try { speechSynthesis.cancel(); } catch { /* ignore */ } }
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
    if (current?.kind === 'pdf') { current.meta.page = n; current.meta.progress = total > 1 ? (n - 1) / (total - 1) : 1; savePdf(); }
  },
});
pdfViewer.onZoom = z => { $('#p-zoom').textContent = Math.round(z * 100) + '%'; if (current) { current.meta.zoom = z; savePdf(); } };

async function openPdf(meta, blob) {
  showView('pdfview');
  $('#p-title').textContent = meta.title;
  current = { kind: 'pdf', meta, viewer: pdfViewer };
  const pages = await pdfViewer.open(blob, { page: meta.page || 1, zoom: meta.zoom || 1 });
  $('#p-zoom').textContent = Math.round(pdfViewer.zoom * 100) + '%';
  if (meta.pages !== pages) { meta.pages = pages; db.putMeta(meta); }
  $('#p-scroll').focus({ preventScroll: true });
}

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
  if (act === 'download') saveCopy(current.meta);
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

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(err => console.warn('SW', err));
}

// Files opened via "Open with…" on installed PWA (desktop Chrome/Edge)
if ('launchQueue' in window) {
  window.launchQueue.setConsumer(async params => {
    if (!params.files?.length) return;
    const files = await Promise.all(params.files.map(h => h.getFile()));
    await addFiles(files);
  });
}

if (IS_IOS && !IS_STANDALONE && !localStorage.getItem('reader-install-dismissed')) $('#ios-install').hidden = false;
$('[data-action=dismiss-install]').addEventListener('click', () => {
  $('#ios-install').hidden = true;
  localStorage.setItem('reader-install-dismissed', '1');
});

applyReaderSettings();
refreshLibrary();
globalThis.__shelfCurrent = () => current; // for automated tests

initNotes({
  BLOCK_SEL, scroller, content, settings, saveSettings, toast, busy, openPanel, closePanels,
  cur: () => current,
  save: () => { if (current) db.putMeta(current.meta); },
  share: (blob, name) => shareBlob(blob, name),
  chapterOf: el => { const i = chAt(blockTop(el) + 1); return i >= 0 ? current.chs[i].label : ''; },
  jumpToEl: el => { backAnchor = getAnchor(); scroller.scrollTop = blockTop(el) - scroller.clientHeight * 0.3; $('#jump-back').hidden = false; savePosition(); },
});
