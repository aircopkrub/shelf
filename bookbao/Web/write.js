// Writing a book in the app: a list of chapters, and a page to write each one on.
// The file is JSON: { v: 1, chapters: [{ id, title, html }] }. html holds only <p>, <strong>, <em> and <hr>.
import { track, group } from './stats.js';
import { db } from './db.js';
import { native, haptic, onNative, toBase64 } from './native.js';
import { coverEl, coverJpeg } from './covers.js';
import { detectLang, isRTL } from './lang.js';
import { bookDocx, bookEpub, bookTxt, bookPrintHtml } from './bookout.js';
import { bao } from './bao.js';

const $ = s => document.querySelector(s);
const uid = () => crypto.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2);
const icon = n => `<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const page = $('#w-text');
let C, book = null; // { meta, chapters, i } i = chapter being written, -1 on the list
let timer = 0, dirty = false, saving = Promise.resolve();

export function initWriting(ctx) { C = ctx; }
export const isWriting = () => !!book;
export const wordsIn = html => words(html);
// for keeping books in the account (drafts.js)
export const writer = {
  id: () => book?.meta.id, typing: () => !!book && (book.i >= 0 || dirty || $('#write').contains(document.activeElement) && /INPUT/.test(document.activeElement.tagName)),
  async take(about, chapters) { Object.assign(book.meta, about); book.chapters = chapters; dirty = true; showList(); await flush(); },
  cover(m) { book.meta.coverAt = m.coverAt; if (m.ownCover) book.meta.ownCover = m.ownCover; $('#w-cover').replaceChildren(coverEl(book.meta)); },
  leave: () => { clearTimeout(timer); dirty = false; book = null; C.showView('library'); return C.refresh(); },
};

/* ---------- chapter names ---------- */
const NAMES = { th: 'บทที่ #', zh: '第#章', ja: '第#章', ko: '제#장', es: 'Capítulo #', pt: 'Capítulo #', fr: 'Chapitre #', it: 'Capitolo #', de: 'Kapitel #', nl: 'Hoofdstuk #', vi: 'Chương #', id: 'Bab #', ms: 'Bab #', ru: 'Глава #', uk: 'Розділ #', pl: 'Rozdział #', tr: 'Bölüm #', lo: 'ບົດທີ #', km: 'ជំពូកទី #', my: 'အခန်း #', ar: 'الفصل #', hi: 'अध्याय #' };
const allText = () => book.meta.title + '\n' + book.chapters.map(c => c.title + '\n' + textOf(c.html)).join('\n');
const nextName = () => {
  const n = book.chapters.length + 1, last = book.chapters.at(-1)?.title;
  const as = last && /^(.*?)(\d+)\s*$/.exec(last); // carry on the writer's own way of numbering
  if (as && +as[2] === n - 1) return as[1] + n;
  return (NAMES[detectLang(book.chapters.length ? allText() : book.meta.title).split('-')[0]] || 'Chapter #').replace('#', n);
};

/* ---------- clean text ---------- */
const BLOCK = /^(P|DIV|LI|H[1-6]|BLOCKQUOTE|SECTION|ARTICLE|UL|OL|TABLE|TR|TD|PRE)$/;
export function blocksOf(root) {
  const out = []; let cur = null;
  const open = () => { cur = { runs: [] }; out.push(cur); };
  const walk = (node, b, i) => {
    for (const n of node.childNodes) {
      if (n.nodeType === 3) {
        const s = n.data.replace(/[\n\t\r]+/g, ' ');
        if (!cur) { if (!s.trim()) continue; open(); }
        const last = cur.runs.at(-1);
        if (last && last.b === b && last.i === i) last.s += s; else if (s) cur.runs.push({ s, b, i });
      } else if (n.nodeType === 1) {
        const t = n.tagName;
        if (/^(SCRIPT|STYLE|HEAD|TITLE|META|LINK)$/.test(t)) continue;
        if (t === 'BR') { cur = null; if (n.previousSibling?.nodeName === 'BR') { open(); cur = null; } continue; }
        if (t === 'HR') { out.push({ hr: true }); cur = null; continue; }
        const w = n.style?.fontWeight, st = n.style?.fontStyle;
        const B = w ? /bold|[6-9]00/.test(w) : b || /^(B|STRONG)$/.test(t), I = st ? st === 'italic' : i || /^(I|EM)$/.test(t);
        if (BLOCK.test(t)) { const at = out.length; cur = null; walk(n, B, I); if (out.length === at && /^(P|DIV)$/.test(t)) open(); cur = null; } else walk(n, B, I);
      }
    }
  };
  walk(root, false, false);
  return out;
}
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const toHtml = blocks => blocks.map(b => (b.hr ? '<hr>' : `<p>${b.runs.map(r => { let s = esc(r.s.replace(/\u00A0/g, ' ')); if (r.i) s = `<em>${s}</em>`; if (r.b) s = `<strong>${s}</strong>`; return s; }).join('').trimEnd() || '<br>'}</p>`)).join('');
const parse = html => new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html').body;
const textOf = html => blocksOf(parse(html)).map(b => (b.hr ? '' : b.runs.map(r => r.s).join(''))).join('\n');
const counts = new Map();
function words(html) {
  if (counts.has(html)) return counts.get(html);
  const t = textOf(html); let n = 0;
  if (typeof Intl.Segmenter === 'function') { for (const s of new Intl.Segmenter(undefined, { granularity: 'word' }).segment(t)) if (s.isWordLike) n++; } else n = (t.match(/[\p{L}\p{N}]+/gu) || []).length;
  if (counts.size > 400) counts.clear();
  counts.set(html, n);
  return n;
}
const say = n => `${n.toLocaleString('en')} word${n === 1 ? '' : 's'}`;

/* ---------- open, save, close ---------- */
export async function newBook() {
  const meta = { id: uid(), type: 'draft', title: 'Untitled book', author: C.settings.penName || '', paint: Math.floor(Math.random() * 6), size: 0, added: Date.now(), opened: Date.now(), progress: 0, words: 0, chapters: 0, fileName: '' };
  await db.create(meta, new Blob([JSON.stringify({ v: 1, chapters: [] })]));
  await openWriting(meta.id);
  track('Write.started');
  $('#w-title').focus(); $('#w-title').select();
}
export async function openWriting(id) {
  const meta = await db.getMeta(id), blob = await db.getFile(id);
  if (!blob) throw new Error('The file is missing');
  meta.opened = Date.now();
  book = { meta, chapters: JSON.parse(await blob.text()).chapters, i: -1 };
  db.putMeta(meta);
  C.showView('write');
  showList();
}
export async function closeWriting() {
  await flush();
  book = null;
  C.showView('library');
  await C.refresh();
  C.saved(300);
}
// step back: from a chapter to the list, from the list to the library
export async function backWriting() {
  document.activeElement?.blur();
  if (book.i >= 0) { await flush(); showList(); } else await closeWriting();
}

function touch() { dirty = true; $('#w-state').textContent = 'Saving…'; clearTimeout(timer); timer = setTimeout(flush, 700); }
export function flush() {
  clearTimeout(timer);
  if (!book || !dirty) return saving;
  dirty = false;
  const b = book, m = b.meta;
  if (b.i >= 0) {
    const c = b.chapters[b.i], was = c.title + c.html;
    c.title = $('#w-ch').value.trim() || `Chapter ${b.i + 1}`;
    c.html = toHtml(blocksOf(page));
    if (c.title + c.html !== was) c.at = Date.now();
    $('#w-count').textContent = say(words(c.html));
  }
  const text = JSON.stringify({ v: 1, chapters: b.chapters });
  m.words = b.chapters.reduce((n, c) => n + words(c.html), 0); m.chapters = b.chapters.length;
  m.size = new Blob([text]).size; m.opened = Date.now();
  m.chLabel = b.i >= 0 ? b.chapters[b.i].title : m.chLabel; m.lastCh = b.i >= 0 ? b.i : m.lastCh;
  m.done = []; m.finished = false; m.pos = null; m.progress = 0; // a changed book is read from the start again
  const meta = JSON.parse(JSON.stringify(m)); if (m.ownCover) meta.ownCover = m.ownCover;
  saving = saving.catch(() => {}).then(async () => {
    await db.putFile(m.id, new Blob([text]));
    await db.putMeta(meta);
    if (!dirty) $('#w-state').textContent = 'Saved';
    C.saved(45000);
  }).catch(err => { console.error(err); dirty = true; $('#w-state').textContent = 'Not saved'; C.toast('Could not save. Is the phone full?', 5000); });
  return saving;
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
window.addEventListener('pagehide', () => flush());

/* ---------- the list of chapters ---------- */
function showList() {
  book.i = -1;
  $('#write').className = 'view listing';
  const m = book.meta, empty = !book.chapters.length;
  $('#w-title').value = m.title === 'Untitled book' ? '' : m.title; $('#w-author').value = m.author || '';
  $('#w-cover').replaceChildren(coverEl(m));
  const total = book.chapters.reduce((n, c) => n + words(c.html), 0);
  $('#w-total').textContent = empty ? '' : `${book.chapters.length} chapter${book.chapters.length === 1 ? '' : 's'}, ${say(total)}`;
  $('#w-hint').hidden = !empty; if (empty) $('#w-hint .w-hint-bao').innerHTML = bao('wave');
  $('#w-after').hidden = empty;
  const ol = $('#w-list'); ol.textContent = '';
  book.chapters.forEach((c, i) => {
    const li = document.createElement('li');
    li.innerHTML = `<button class="w-open" type="button"><b></b><small></small></button><button class="more" type="button">${icon('more')}</button>`;
    li.querySelector('b').textContent = c.title; li.querySelector('small').textContent = say(words(c.html));
    li.querySelector('.w-open').onclick = () => openChapter(i);
    li.querySelector('.more').setAttribute('aria-label', `Options for ${c.title}`);
    li.querySelector('.more').onclick = () => C.sheet(c.title, [
      i > 0 && ['Move up', () => move(i, -1)], i < book.chapters.length - 1 && ['Move down', () => move(i, 1)],
      ['Delete chapter', () => { if (confirm(`Delete "${c.title}" and everything written in it?`)) { book.chapters.splice(i, 1); (book.meta.cut ||= {})[c.id] = Date.now(); touch(); flush(); showList(); } }, 'danger'],
    ]);
    ol.append(li);
  });
  $('#w-home').scrollTop = 0;
}
function move(i, d) { const [c] = book.chapters.splice(i, 1); book.chapters.splice(i + d, 0, c); book.meta.orderAt = Date.now(); touch(); flush(); showList(); }
// no waiting in here: the iPhone only opens the keyboard straight from a tap
function addChapter() {
  flush();
  book.chapters.push({ id: uid(), title: nextName(), html: '', at: Date.now() }); book.meta.orderAt = Date.now();
  dirty = true;
  openChapter(book.chapters.length - 1);
  startTyping();
  touch();
}
$('#w-title').addEventListener('input', e => { book.meta.title = e.target.value.trim() || 'Untitled book'; book.meta.titleAt = Date.now(); touch(); });
$('#w-author').addEventListener('input', e => { book.meta.author = C.settings.penName = e.target.value.trim(); book.meta.titleAt = Date.now(); C.saveSettings(); touch(); });
for (const id of ['#w-title', '#w-author']) {
  $(id).addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) e.target.blur(); });
  $(id).addEventListener('blur', () => { if (book) $('#w-cover').replaceChildren(coverEl(book.meta)); });
}

/* ---------- writing a chapter ---------- */
function openChapter(i) {
  book.i = i;
  const c = book.chapters[i];
  $('#write').className = 'view typing';
  $('#w-ch').value = c.title;
  page.innerHTML = c.html || '<p><br></p>';
  const lang = detectLang(allText());
  page.lang = lang.split('-')[0]; page.dir = isRTL(lang) ? 'rtl' : 'ltr';
  page.dataset.font = C.settings.font; page.style.setProperty('--fs', C.settings.size + 'px'); page.style.setProperty('--lh', C.settings.line);
  $('#w-count').textContent = say(words(c.html)); $('#w-state').textContent = '';
  $('#w-next').textContent = i < book.chapters.length - 1 ? `Go on to ${book.chapters[i + 1].title}` : 'Start the next chapter';
  $('#w-page').scrollTop = 0;
  empty();
}
function startTyping() { // cursor inside the first paragraph
  page.focus();
  const r = document.createRange(); r.setStart(page.firstElementChild || page, 0); r.collapse(true);
  const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
}
const empty = () => page.classList.toggle('blank', !page.textContent.trim() && !page.querySelector('hr'));
page.addEventListener('focus', () => { try { document.execCommand('defaultParagraphSeparator', false, 'p'); document.execCommand('styleWithCSS', false, false); } catch { /* older engines */ } });
page.addEventListener('input', () => {
  if (!page.firstElementChild) document.execCommand('formatBlock', false, 'p'); // everything was deleted: stay in a paragraph
  empty(); touch(); keepInView();
});
$('#w-ch').addEventListener('input', touch);
$('#w-ch').addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.isComposing) return;
  e.preventDefault(); startTyping();
});
page.addEventListener('paste', e => {
  e.preventDefault();
  const rich = e.clipboardData.getData('text/html'), text = e.clipboardData.getData('text/plain');
  const blocks = (rich ? blocksOf(parse(rich)) : text.split(/\r?\n/).map(s => ({ runs: [{ s, b: false, i: false }] }))).filter(b => b.hr || b.runs.some(r => r.s.trim()));
  if (!blocks.length) return;
  if (blocks.length === 1 && !blocks[0].hr) document.execCommand('insertHTML', false, toHtml(blocks).slice(3, -4)); else document.execCommand('insertHTML', false, toHtml(blocks));
});
page.addEventListener('drop', e => e.preventDefault());

// keep the line being written above the keyboard
function keepInView() {
  const s = getSelection(); if (!s.rangeCount) return;
  const r = s.getRangeAt(0); let box = r.getClientRects()[0] || (r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement).getBoundingClientRect();
  const vv = window.visualViewport, bottom = (vv ? vv.offsetTop + vv.height : innerHeight) - 48;
  if (box.bottom > bottom) $('#w-page').scrollTop += box.bottom - bottom + 40;
}
window.visualViewport?.addEventListener('resize', () => {
  if (!book) return;
  $('#write').style.setProperty('--keys', Math.max(0, innerHeight - visualViewport.height) + 'px');
  if (document.activeElement === page) keepInView();
});

// a tool must not take the cursor away from the text
$('#w-tools').addEventListener('pointerdown', e => { if (e.target.closest('[data-w]')) e.preventDefault(); });
$('#w-tools').addEventListener('mousedown', e => { if (e.target.closest('[data-w]')) e.preventDefault(); });
$('#w-tools').addEventListener('click', e => {
  const a = e.target.closest('[data-w]')?.dataset.w;
  if (!a) return;
  if (document.activeElement !== page) page.focus();
  if (a === 'break') document.execCommand('insertHTML', false, '<hr><p><br></p>'); else document.execCommand(a);
  haptic('select'); marks(); touch(); keepInView();
});
const marks = () => { for (const k of ['bold', 'italic']) { let on = false; try { on = document.queryCommandState(k); } catch { /* no caret */ } $(`[data-w=${k}]`).classList.toggle('on', on); } };
document.addEventListener('selectionchange', () => { if (book?.i >= 0 && document.activeElement === page) marks(); });

$('#write').addEventListener('click', async e => {
  const a = e.target.closest('[data-wact]')?.dataset.wact;
  if (!a || !book) return;
  if (a === 'back') backWriting();
  if (a === 'add') addChapter();
  if (a === 'next') { flush(); if (book.i < book.chapters.length - 1) openChapter(book.i + 1); else addChapter(); }
  if (a === 'cover') { await flush(); C.changeCover(book.meta, () => showList()); }
  if (a === 'read') { await flush(); const id = book.meta.id; book = null; C.read(id); }
  if (a === 'export') { await flush(); chooseExport(book.meta); }
  if (a === 'finish') { await flush(); C.finishWriting(book.meta); }
});

/* ---------- out of the app ---------- */
export function chooseExport(meta) {
  C.sheet('Export the whole book', [
    ['Word (.docx)', () => exportBook(meta, 'docx'), '', 'To edit, or send to an editor'],
    ['EPUB (.epub)', () => exportBook(meta, 'epub'), '', 'For Apple Books, Kindle and shops'],
    native && ['PDF (.pdf)', () => exportBook(meta, 'pdf'), '', 'A5 pages, ready to print'],
    ['Plain text (.txt)', () => exportBook(meta, 'txt'), '', 'Only the words'],
  ]);
}
export async function loadForExport(meta) {
  const { chapters } = JSON.parse(await (await db.getFile(meta.id)).text());
  const made = chapters.map(c => ({ title: c.title, blocks: blocksOf(parse(c.html)) }));
  const lang = detectLang(meta.title + '\n' + chapters.map(c => textOf(c.html)).join('\n'));
  return { id: meta.id, title: meta.title, author: meta.author, lang, chapters: made };
}
export async function exportBook(meta, kind) {
  C.busy(true, 'Making the file…');
  let waiting = false;
  try {
    const b = await loadForExport(meta), name = `${meta.title.replace(/[\\/:*?"<>|]/g, ' ').trim() || 'Book'}.${kind}`;
    if (!b.chapters.length) throw new Error('write a chapter first');
    track('Write.exported', { kind, chapters: group(b.chapters.length) });
    if (kind === 'epub' || kind === 'pdf') b.cover = await coverJpeg(meta);
    if (kind === 'pdf') { waiting = true; await native('pdf', { file: name, html: bookPrintHtml(b), cover: await toBase64(b.cover) }); return; }
    const blob = kind === 'docx' ? await bookDocx(b) : kind === 'epub' ? await bookEpub(b) : bookTxt(b);
    await C.share(blob, name);
  } catch (err) {
    waiting = false; console.error(err); C.toast(`Could not make the file: ${err.message || err}`, 4500);
  } finally { if (!waiting) C.busy(false); }
}
onNative('pdfDone', e => { C.busy(false); if (!e.pages) C.toast('Could not make the PDF', 4000); });
