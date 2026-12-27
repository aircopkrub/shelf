// Turns EPUB / DOCX / TXT into one continuous, sanitised HTML document for the reader.
// Output of loadBook(): { root: HTMLElement, toc: [{label, id, level}], dispose() }

import { findHeadings, isHeading } from './chapters.js';
import { decodeText } from './lang.js';
/* global JSZip, mammoth */

const XHTML_NS = 'http://www.w3.org/1999/xhtml';
const OPS_NS = 'http://www.idpf.org/2007/ops';
const XLINK_NS = 'http://www.w3.org/1999/xlink';

export function detectType(file) {
  const name = (file.name || '').toLowerCase();
  const ext = name.includes('.') ? name.split('.').pop() : '';
  if (ext === 'epub' || file.type === 'application/epub+zip') return 'epub';
  if (ext === 'pdf' || file.type === 'application/pdf') return 'pdf';
  if (ext === 'docx' || file.type.includes('wordprocessingml')) return 'docx';
  if (['txt', 'text', 'md'].includes(ext) || file.type.startsWith('text/')) return 'txt';
  if (ext === 'doc') throw new Error('Old .doc format is not supported — open it in Word and "Save As" .docx.');
  throw new Error(`Unsupported file: ${file.name}`);
}

export function baseName(name) {
  return (name || 'Untitled').replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim() || 'Untitled';
}

/* ---------------- helpers ---------------- */

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src; s.onload = resolve; s.onerror = () => reject(new Error(`Could not load ${src}`));
    document.head.appendChild(s);
  });
}

function resolvePath(base, href) {
  // base: path of the file containing the reference, e.g. "OEBPS/text/ch1.xhtml"
  const u = new URL(href, 'https://x/' + base);
  return { path: decodeURIComponent(u.pathname.slice(1)), frag: decodeURIComponent(u.hash.slice(1)) };
}

function zipFile(zip, path) {
  let f = zip.file(path);
  if (f) return f;
  const lower = path.toLowerCase();
  const hit = Object.keys(zip.files).find(k => k.toLowerCase() === lower);
  return hit ? zip.file(hit) : null;
}

async function zipText(zip, path) {
  const f = zipFile(zip, path);
  if (!f) throw new Error(`Missing ${path} in file`);
  return f.async('string');
}

function parseXML(text, type = 'application/xml') {
  const doc = new DOMParser().parseFromString(text, type);
  if (doc.getElementsByTagName('parsererror').length) return null;
  return doc;
}

function parseMarkup(text) {
  // Most EPUB chapters are XHTML; broken ones parse fine as HTML.
  const cleaned = text.replace(/^﻿/, '');
  return parseXML(cleaned, 'application/xhtml+xml') || new DOMParser().parseFromString(cleaned, 'text/html');
}

function byLocal(root, name) {
  // getElementsByTagName that ignores namespace prefixes (dc:title, opf:item …)
  const out = [];
  const all = root.getElementsByTagName('*');
  const want = name.toLowerCase();
  for (const el of all) if ((el.localName || el.nodeName).toLowerCase() === want) out.push(el);
  return out;
}

/* ---------------- sanitiser ---------------- */

const DROP = new Set(['script', 'style', 'link', 'meta', 'title', 'head', 'iframe', 'object', 'embed', 'form',
  'input', 'button', 'select', 'textarea', 'base', 'frame', 'frameset', 'applet', 'noscript', 'template', 'canvas']);
const TITLE_CLASS = /(^|[\s_-])(title|chapter|chap|heading|head|h[1-4]|ch\d*|toc)([\s_-]|\d|$)/i;
const STRIP_ATTR = new Set(['srcset', 'class', 'bgcolor', 'color', 'face', 'size', 'background']);

// Clean a subtree in place. ctx: { chapter, path, pathToChapter: Map, imageUrl: path => url|undefined }
function sanitize(root, ctx) {
  const els = [root, ...root.querySelectorAll('*')];
  for (const el of els) {
    if (el !== root && !root.contains(el)) continue; // inside something already removed
    const tag = (el.localName || '').toLowerCase();
    if (el !== root && DROP.has(tag)) { el.remove(); continue; }

    for (const attr of [...el.attributes]) {
      const n = attr.name.toLowerCase();
      const sizeAttr = (n === 'width' || n === 'height') && tag !== 'svg' && tag !== 'image';
      if (n === 'class' && TITLE_CLASS.test(attr.value) && /^(p|div|span|h\d|header)$/.test(tag) && el.textContent.trim().length <= 120) el.setAttribute('data-head', '');
      if (n.startsWith('on') || STRIP_ATTR.has(n) || sizeAttr) {
        el.removeAttribute(attr.name);
      }
    }

    // inline style: keep only what affects meaning, drop sizing/colour/fonts so user settings win
    if (el.hasAttribute('style')) {
      const s = el.style;
      const keep = { textAlign: s.textAlign, fontWeight: s.fontWeight, fontStyle: s.fontStyle, textDecoration: s.textDecorationLine || s.textDecoration };
      el.removeAttribute('style');
      for (const [k, v] of Object.entries(keep)) if (v) el.style[k] = v;
    }

    if (el.id) el.id = `c${ctx.chapter}-${el.id}`;
    if (tag === 'a' && el.hasAttribute('name') && !el.id) el.id = `c${ctx.chapter}-${el.getAttribute('name')}`;

    if (tag === 'a' && el.hasAttribute('href')) {
      const href = el.getAttribute('href').trim();
      if (/^(javascript|vbscript|data):/i.test(href)) { el.removeAttribute('href'); }
      else if (/^[a-z][a-z0-9+.-]*:/i.test(href)) { el.target = '_blank'; el.rel = 'noopener noreferrer'; }
      else {
        const { path, frag } = href.startsWith('#') ? { path: ctx.path, frag: decodeURIComponent(href.slice(1)) } : resolvePath(ctx.path, href);
        const ch = ctx.pathToChapter.get(path);
        el.removeAttribute('href');
        el.setAttribute('href', '#');
        if (ch !== undefined) el.dataset.goto = frag ? `c${ch}-${frag}` : `c${ch}`;
      }
    }

    if (tag === 'img') {
      const src = el.getAttribute('src') || '';
      if (!src.startsWith('data:')) {
        const url = ctx.imageUrl(resolvePath(ctx.path, src).path);
        if (url) el.setAttribute('src', url); else el.remove();
      }
      el.setAttribute('decoding', 'async');
      el.removeAttribute('loading');
    }
    if (tag === 'image') { // SVG <image> (common for cover pages)
      const href = el.getAttributeNS(XLINK_NS, 'href') || el.getAttribute('href') || '';
      if (href && !href.startsWith('data:')) {
        const url = ctx.imageUrl(resolvePath(ctx.path, href).path);
        if (url) { el.setAttributeNS(XLINK_NS, 'href', url); el.setAttribute('href', url); }
      }
    }
    if (tag === 'video' || tag === 'audio' || tag === 'source') el.remove();
  }
  return root;
}

/* ---------------- chapter titles ---------------- */

// Many Thai EPUBs set chapter titles as a styled <p>/<div> (class="chapter-title"), not <h1>.
// Their CSS is dropped, so mark the title so the reader can style it as a heading.
export function markChapterTitle(sec) {
  const blocks = [...sec.querySelectorAll('p, div, h1, h2, h3, h4, h5, h6, header')]
    .filter(el => !el.querySelector('p, div, h1, h2, h3, h4, h5, h6') && (el.textContent.trim() || el.querySelector('img, svg')));
  for (const el of blocks.slice(0, 3)) {
    if (/^H\d$/.test(el.tagName)) return;            // real heading already
    const text = el.textContent.replace(/\s+/g, ' ').trim();
    if (!text) continue;                               // e.g. a picture before the title
    if (text.length > 80) return;
    const styled = el.style.textAlign === 'center' || el.getAttribute('align') === 'center' ||
      /bold|[6-9]00/.test(el.style.fontWeight) || [...el.childNodes].every(n => n.nodeType !== 1 && !n.textContent.trim() || /^(b|strong)$/i.test(n.nodeName));
    if (el.hasAttribute('data-head') || isHeading(text) || styled) { el.setAttribute('data-head', ''); return; }
    return;                                            // first text is ordinary prose
  }
}

/* ---------------- EPUB ---------------- */

async function openEpubZip(blob) {
  const zip = await JSZip.loadAsync(blob);
  const container = parseXML(await zipText(zip, 'META-INF/container.xml'));
  const rootfile = container && byLocal(container, 'rootfile')[0];
  if (!rootfile) throw new Error('Not a valid EPUB (no rootfile)');
  const opfPath = decodeURIComponent(rootfile.getAttribute('full-path'));
  const opf = parseXML(await zipText(zip, opfPath));
  if (!opf) throw new Error('Not a valid EPUB (bad package file)');

  const manifest = new Map();
  for (const it of byLocal(opf, 'item')) {
    manifest.set(it.getAttribute('id'), {
      id: it.getAttribute('id'),
      path: resolvePath(opfPath, it.getAttribute('href')).path,
      type: it.getAttribute('media-type') || '',
      props: (it.getAttribute('properties') || '').split(/\s+/),
    });
  }
  const spineEl = byLocal(opf, 'spine')[0];
  const spine = byLocal(opf, 'itemref').map(r => manifest.get(r.getAttribute('idref'))).filter(Boolean)
    .filter(m => /html|xml/.test(m.type) || /\.x?html?$/i.test(m.path));

  const text = n => (byLocal(opf, n)[0]?.textContent || '').trim();
  const meta = { title: text('title'), author: text('creator'), lang: text('language') };

  // cover
  let coverItem = [...manifest.values()].find(m => m.props.includes('cover-image'));
  if (!coverItem) {
    const cm = byLocal(opf, 'meta').find(m => m.getAttribute('name') === 'cover');
    if (cm) coverItem = manifest.get(cm.getAttribute('content'));
  }
  if (!coverItem) coverItem = [...manifest.values()].find(m => m.type.startsWith('image/') && /cover/i.test(m.id + m.path));

  const navItem = [...manifest.values()].find(m => m.props.includes('nav'));
  const ncxItem = manifest.get(spineEl?.getAttribute('toc')) || [...manifest.values()].find(m => m.type === 'application/x-dtbncx+xml');

  return { zip, opfPath, manifest, spine, meta, coverItem, navItem, ncxItem };
}

export async function readMeta(blob, type, fileName) {
  const fallback = { title: baseName(fileName), author: '' };
  try {
    if (type === 'epub') {
      const e = await openEpubZip(blob);
      let cover = null;
      if (e.coverItem) {
        const f = zipFile(e.zip, e.coverItem.path);
        if (f) cover = new Blob([await f.async('uint8array')], { type: e.coverItem.type || 'image/jpeg' });
      }
      return { title: e.meta.title || fallback.title, author: e.meta.author, cover: cover && await shrinkImage(cover) };
    }
    if (type === 'docx') {
      const zip = await JSZip.loadAsync(blob);
      const core = zipFile(zip, 'docProps/core.xml');
      if (core) {
        const x = parseXML(await core.async('string'));
        const t = x && byLocal(x, 'title')[0]?.textContent.trim();
        const a = x && byLocal(x, 'creator')[0]?.textContent.trim();
        return { title: t || fallback.title, author: a || '' };
      }
    }
  } catch (err) {
    if (type === 'epub') throw err; // a broken epub should not be shelved
    console.warn(err);
  }
  return fallback;
}

async function shrinkImage(blob, maxW = 800) {
  try {
    const bmp = await createImageBitmap(blob);
    if (bmp.width <= maxW) { bmp.close?.(); return blob; }
    const c = document.createElement('canvas');
    c.width = maxW; c.height = Math.round(bmp.height * maxW / bmp.width);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close?.();
    return await new Promise(r => c.toBlob(b => r(b || blob), 'image/jpeg', 0.85));
  } catch { return blob; }
}

async function loadEpub(blob) {
  const e = await openEpubZip(blob);
  const urls = [];
  const imageCache = new Map();
  const pathToChapter = new Map(e.spine.map((m, i) => [m.path, i]));

  // Pre-read all images referenced by the book so layout is stable before we restore position.
  const imageItems = [...e.manifest.values()].filter(m => m.type.startsWith('image/'));
  await Promise.all(imageItems.map(async m => {
    const f = zipFile(e.zip, m.path);
    if (!f) return;
    const url = URL.createObjectURL(new Blob([await f.async('uint8array')], { type: m.type }));
    urls.push(url);
    imageCache.set(m.path, url);
  }));
  const imageUrl = p => imageCache.get(p) || imageCache.get([...imageCache.keys()].find(k => k.toLowerCase() === p.toLowerCase()));

  const root = document.createElement('div');
  const texts = await Promise.all(e.spine.map(m => zipFile(e.zip, m.path)?.async('string') ?? ''));
  texts.forEach((txt, i) => {
    const sec = document.createElement('section');
    sec.className = 'chap';
    sec.id = `c${i}`;
    if (txt) {
      const doc = parseMarkup(txt);
      const body = doc.body || doc.getElementsByTagNameNS(XHTML_NS, 'body')[0] || doc.documentElement;
      sanitize(body, { chapter: i, path: e.spine[i].path, pathToChapter, imageUrl }); // clean while still inert
      const imported = document.importNode(body, true);
      while (imported.firstChild) sec.appendChild(imported.firstChild);
      markChapterTitle(sec);
    }
    root.appendChild(sec);
  });

  let toc = [];
  try {
    if (e.navItem) toc = await epubNavToc(e, pathToChapter);
    if (!toc.length && e.ncxItem) toc = await epubNcxToc(e, pathToChapter);
  } catch (err) { console.warn('TOC parse failed', err); }
  if (toc.length < 2) { const own = headingToc(root); if (own.length > toc.length) toc = own; } // no contents list, or a useless one

  return { root, toc, lang: e.meta.lang, dispose: () => urls.forEach(u => URL.revokeObjectURL(u)) };
}

function tocTarget(base, href, pathToChapter) {
  if (!href) return null;
  const { path, frag } = resolvePath(base, href);
  const ch = pathToChapter.get(path);
  if (ch === undefined) return null;
  return frag ? `c${ch}-${frag}` : `c${ch}`;
}

async function epubNavToc(e, pathToChapter) {
  const doc = parseMarkup(await zipText(e.zip, e.navItem.path));
  const navs = [...doc.getElementsByTagName('nav')];
  const nav = navs.find(n => (n.getAttributeNS(OPS_NS, 'type') || n.getAttribute('epub:type') || '').includes('toc')) || navs[0];
  if (!nav) return [];
  const out = [];
  const walk = (ol, level) => {
    for (const li of ol.children) {
      if (li.localName !== 'li') continue;
      const a = [...li.children].find(c => c.localName === 'a' || c.localName === 'span');
      const label = (a?.textContent || '').replace(/\s+/g, ' ').trim();
      const id = a?.localName === 'a' ? tocTarget(e.navItem.path, a.getAttribute('href'), pathToChapter) : null;
      if (label && id) out.push({ label, id, level });
      const sub = [...li.children].find(c => c.localName === 'ol' || c.localName === 'ul');
      if (sub) walk(sub, level + 1);
    }
  };
  const top = [...nav.children].find(c => c.localName === 'ol' || c.localName === 'ul');
  if (top) walk(top, 0);
  return out;
}

async function epubNcxToc(e, pathToChapter) {
  const doc = parseXML(await zipText(e.zip, e.ncxItem.path));
  if (!doc) return [];
  const out = [];
  const walk = (parent, level) => {
    for (const np of parent.children) {
      if (np.localName !== 'navPoint') continue;
      const label = (byLocal(np, 'text')[0]?.textContent || '').replace(/\s+/g, ' ').trim();
      const src = [...np.children].find(c => c.localName === 'content')?.getAttribute('src');
      const id = tocTarget(e.ncxItem.path, src, pathToChapter);
      if (label && id) out.push({ label, id, level });
      walk(np, level + 1);
    }
  };
  const navMap = byLocal(doc, 'navMap')[0];
  if (navMap) walk(navMap, 0);
  return out;
}

// TOC from the text itself, for books/documents without one:
// real headings, marked titles, then lines like "บทที่ 1", then short all-bold lines (Word files).
function headingToc(root) {
  const isBold = el => [...el.childNodes].every(n => (n.nodeType === 3 && !n.textContent.trim()) || /^(B|STRONG)$/.test(n.nodeName) || (n.nodeType === 1 && n.textContent.trim() && n.querySelector('b, strong') && n.textContent.trim() === n.querySelector('b, strong').textContent.trim()))
    && !!el.textContent.trim();
  const leafP = [...root.querySelectorAll('p, div')].filter(el => !el.querySelector('p, div, h1, h2, h3, h4, h5, h6'));
  if (root.querySelectorAll('h1, h2, h3, [data-head]').length < 2) { // a lone heading is the book's title, not its chapters
    const short = leafP.filter(el => { const t = el.textContent.trim(); return t && t.length <= 80; });
    const heads = findHeadings(leafP.map(el => el.textContent));
    let hits = leafP.filter((el, i) => heads.has(i));
    if (hits.length < 2) hits = short.filter(el => el.textContent.trim().length <= 60 && isBold(el));
    hits.forEach(el => el.setAttribute('data-head', ''));
    // "บทที่ 1" followed by a bold subtitle line → both are the title
    hits.forEach(el => { const n = el.nextElementSibling; if (n && n.matches('p') && n.textContent.trim().length <= 60 && isBold(n)) n.setAttribute('data-head', ''); });
  }
  const out = [];
  let i = 0;
  for (const h of root.querySelectorAll('h1, h2, h3, [data-head]')) {
    if (h.parentElement.closest('[data-head]')) continue;
    const label = h.textContent.replace(/\s+/g, ' ').trim();
    if (!label) continue;
    const prev = h.previousElementSibling;
    const level = /^H\d$/.test(h.tagName) ? Number(h.tagName[1]) - 1 : 0;
    // merge consecutive title lines into one entry ("บทที่ 1" + "ราตรีแห่งทุ่งหญ้า")
    if (prev && out.length && prev.id === out[out.length - 1].id && (prev.hasAttribute('data-head') || /^H\d$/.test(prev.tagName))) {
      out[out.length - 1].label = (out[out.length - 1].label + ' ' + label).slice(0, 120);
      continue;
    }
    if (!h.id) h.id = `h-${i++}`;
    out.push({ label: label.slice(0, 120), id: h.id, level });
  }
  const min = Math.min(...out.map(t => t.level));
  out.forEach(t => { t.level = Math.min(2, t.level - min); });
  return out;
}

/* ---------------- DOCX ---------------- */

async function loadDocx(blob) {
  if (typeof mammoth === 'undefined') await loadScript('vendor/mammoth.browser.min.js');
  const result = await mammoth.convertToHtml({ arrayBuffer: await blob.arrayBuffer() });
  const doc = new DOMParser().parseFromString(`<body>${result.value}</body>`, 'text/html');
  const sec = document.createElement('section');
  sec.className = 'chap';
  sec.id = 'c0';
  sanitize(doc.body, { chapter: 0, path: 'doc', pathToChapter: new Map([['doc', 0]]), imageUrl: () => undefined });
  const imported = document.importNode(doc.body, true);
  while (imported.firstChild) sec.appendChild(imported.firstChild);
  // Word "Title"/bold-only first line looks like a heading but is <p><strong>; that's fine.
  const root = document.createElement('div');
  root.appendChild(sec);
  return { root, toc: headingToc(root), dispose() {} };
}

/* ---------------- TXT ---------------- */

// CJK, Thai, Lao, Khmer and Burmese lines join without a space
const NO_SPACE = /[\u0E00-\u0EFF\u1000-\u109F\u1780-\u17FF\u3000-\u9FFF\uFF00-\uFFEF]/;
const joinLines = ls => ls.reduce((a, l) => a + (NO_SPACE.test(a[a.length - 1]) && NO_SPACE.test(l[0]) ? '' : ' ') + l);

async function loadTxt(blob) {
  const text = decodeText(await blob.arrayBuffer()).replace(/\r\n?/g, '\n');
  const lines = text.split('\n');
  const nonEmpty = lines.filter(l => l.trim());
  const blankRatio = (lines.length - nonEmpty.length) / Math.max(1, lines.length);
  const avgLen = nonEmpty.reduce((s, l) => s + l.length, 0) / Math.max(1, nonEmpty.length);
  // Hard-wrapped text (e.g. Project Gutenberg): many blank lines and short lines → join lines into paragraphs.
  const hardWrapped = blankRatio > 0.12 && avgLen < 85 && nonEmpty.filter(l => l.length > 60 && l.length < 85).length > nonEmpty.length * 0.4;

  const sec = document.createElement('section');
  sec.className = 'chap txt';
  sec.id = 'c0';
  const toc = [];
  let buf = [];
  const flush = () => {
    if (!buf.length) return;
    const p = document.createElement('p');
    p.textContent = joinLines(buf);
    sec.appendChild(p);
    buf = [];
  };
  const heads = findHeadings(lines);
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (!t) { flush(); continue; }
    if (heads.has(i)) {
      flush();
      const h = document.createElement('h2');
      const label = t.replace(/^#{1,3} /, '');
      h.textContent = label;
      h.id = `t-${toc.length}`;
      toc.push({ label, id: h.id, level: 0 });
      sec.appendChild(h);
      continue;
    }
    if (hardWrapped) buf.push(t);
    else { buf.push(t); flush(); }
  }
  flush();
  const root = document.createElement('div');
  root.appendChild(sec);
  return { root, toc, dispose() {} };
}

// A book written in the app: { v, chapters: [{ title, html }] }
async function loadDraft(blob) {
  const root = document.createElement('div'), toc = [];
  JSON.parse(await blob.text()).chapters.forEach((c, i) => {
    const doc = new DOMParser().parseFromString(`<body>${c.html || ''}</body>`, 'text/html');
    sanitize(doc.body, { chapter: i, path: 'doc', pathToChapter: new Map(), imageUrl: () => undefined });
    const sec = document.createElement('section'); sec.className = 'chap'; sec.id = `c${i}`;
    const h = document.createElement('h2'); h.id = `t-${i}`; h.textContent = c.title; sec.appendChild(h);
    for (const n of [...document.importNode(doc.body, true).childNodes]) if (n.nodeName === 'HR' || n.textContent.trim()) sec.appendChild(n);
    root.appendChild(sec); toc.push({ label: c.title, id: h.id, level: 0 });
  });
  return { root, toc, dispose() {} };
}

export async function loadBook(blob, type) {
  if (type === 'epub') return loadEpub(blob);
  if (type === 'docx') return loadDocx(blob);
  if (type === 'txt') return loadTxt(blob);
  if (type === 'draft') return loadDraft(blob);
  throw new Error(`Can't read ${type} as text`);
}
