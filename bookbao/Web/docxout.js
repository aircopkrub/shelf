// Word output for review notes.
//  reviewedDocx(): the original .docx (or a new one built from the book's text) with
//    comments → real Word comments, highlights → Word highlight, suggested edits → Track Changes.
//  highlightsDocx(): a simple Word file listing highlighted passages (marketing material).
// Thai rules (Lily House): U+200B between Thai words, th-TH language tags, TH SarabunPSK 16 pt,
// thaiDistribute for new paragraphs, Word compatibilityMode 15.
import { isRTL } from './lang.js';
/* global JSZip */

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const XMLNS = 'http://www.w3.org/2000/xmlns/';
const XML = 'http://www.w3.org/XML/1998/namespace';
const REL_COMMENTS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments';
const CT_COMMENTS = 'application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml';
const HL = { yellow: 'yellow', green: 'green', pink: 'magenta', blue: 'cyan' };
const THAI_CH = /[\u0E00-\u0E7F]/;
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/* ---------- text normalisation shared by Bookbao and Word ---------- */
// Normalised text + map back to raw positions. Drops zero-width chars and footnote markers like [12],
// collapses whitespace, treats sara am written as ํ+า the same as ำ.
export function normMap(raw) {
  const skip = new Uint8Array(raw.length);
  for (const m of raw.matchAll(/\[\d{1,4}\]/g)) skip.fill(1, m.index, m.index + m[0].length);
  let t = '', idx = [], space = false;
  for (let i = 0; i < raw.length; i++) {
    let c = raw[i];
    if (skip[i] || /[\u200B-\u200D\uFEFF\u00AD]/.test(c)) continue;
    if (c === '\u0E4D' && raw[i + 1] === '\u0E32') { c = '\u0E33'; t += c; idx.push(i); i++; space = false; continue; }
    if (/\s/.test(c)) { if (!space && t.length) { t += ' '; idx.push(i); } space = true; continue; }
    space = false; t += c; idx.push(i);
  }
  if (t.endsWith(' ')) { t = t.slice(0, -1); idx.pop(); }
  return { t, idx };
}
const norm = s => normMap(s).t;

/* ---------- Thai zero-width spaces ---------- */
let seg;
export function zwsp(s) {
  if (!THAI_CH.test(s) || typeof Intl === 'undefined' || !Intl.Segmenter) return s;
  seg = seg || new Intl.Segmenter('th', { granularity: 'word' });
  let out = '', prev = '';
  for (const { segment } of seg.segment(s)) {
    if (out && THAI_CH.test(prev) && THAI_CH.test(segment[0]) && !out.endsWith('\u200B')) out += '\u200B';
    out += segment; prev = segment[segment.length - 1];
  }
  return out;
}
function zwspAll(doc) {
  for (const tag of ['t', 'delText']) for (const el of doc.getElementsByTagNameNS(W, tag)) {
    const v = el.textContent, z = zwsp(v);
    if (z !== v) el.textContent = z;
  }
}

/* ---------- small XML helpers ---------- */
const el = (doc, name, attrs = {}) => {
  const e = doc.createElementNS(W, 'w:' + name);
  for (const [k, v] of Object.entries(attrs)) e.setAttributeNS(W, 'w:' + k, String(v));
  return e;
};
const kid = (node, name) => [...node.childNodes].find(n => n.namespaceURI === W && n.localName === name);
// put a run-property child where the schema wants it (Word rejects out-of-order rPr)
const AFTER_HL = ['u', 'effect', 'bdr', 'shd', 'fitText', 'vertAlign', 'rtl', 'cs', 'em', 'lang', 'eastAsianLayout', 'specVanish', 'oMath'];
const AFTER_LANG = ['eastAsianLayout', 'specVanish', 'oMath'];
function putInOrder(rPr, child, after) {
  const ref = [...rPr.childNodes].find(n => n.nodeType === 1 && after.includes(n.localName));
  rPr.insertBefore(child, ref || null);
}
function thaiLang(doc) { return el(doc, 'lang', { val: 'th-TH', eastAsia: 'th-TH', bidi: 'th-TH' }); }
function textRun(doc, text, rPrFrom) {
  const r = el(doc, 'r');
  const rPr = rPrFrom ? rPrFrom.cloneNode(true) : el(doc, 'rPr');
  if (!kid(rPr, 'lang')) putInOrder(rPr, thaiLang(doc), AFTER_LANG);
  r.appendChild(rPr);
  const t = el(doc, 't'); t.setAttributeNS(XML, 'xml:space', 'preserve'); t.textContent = text;
  r.appendChild(t);
  return r;
}

/* ---------- paragraph text, mirroring what the reader (mammoth) shows ---------- */
function segments(p) {
  const segs = []; let pos = 0;
  const walk = node => {
    for (const n of node.childNodes) {
      if (n.nodeType !== 1 || n.namespaceURI !== W) { if (n.nodeType === 1) walk(n); continue; }
      const ln = n.localName;
      if (ln === 'p' || ln === 'txbxContent' || ln === 'del' || ln === 'delText' || ln === 'instrText' || ln === 'rPr' || ln === 'pPr') continue;
      if (ln === 't') { const L = n.textContent.length; segs.push({ el: n, start: pos, end: pos + L }); pos += L; continue; }
      if (ln === 'tab') { segs.push({ el: n, start: pos, end: pos + 1 }); pos += 1; continue; }
      if (ln === 'noBreakHyphen') { segs.push({ el: n, start: pos, end: pos + 1 }); pos += 1; continue; }
      walk(n);
    }
  };
  walk(p);
  return { segs, len: pos, text: segs.map(s => s.el.localName === 't' ? s.el.textContent : s.el.localName === 'tab' ? '\t' : '-').join('') };
}
const runOf = n => (n.parentNode && n.parentNode.localName === 'r') ? n.parentNode : null;

function splitRun(t, local) {
  const r = t.parentNode;
  const r2 = r.cloneNode(false);
  const rPr = kid(r, 'rPr'); if (rPr) r2.appendChild(rPr.cloneNode(true));
  const t2 = t.cloneNode(false);
  t2.textContent = t.textContent.slice(local); t2.setAttributeNS(XML, 'xml:space', 'preserve');
  t.textContent = t.textContent.slice(0, local); t.setAttributeNS(XML, 'xml:space', 'preserve');
  r2.appendChild(t2);
  let n = t.nextSibling;
  while (n) { const nx = n.nextSibling; r2.appendChild(n); n = nx; }
  r.parentNode.insertBefore(r2, r.nextSibling);
}
function splitAt(p, k) {
  const { segs } = segments(p);
  const s = segs.find(s => s.el.localName === 't' && s.start < k && k < s.end);
  if (s && runOf(s.el)) splitRun(s.el, k - s.start);
}
// runs fully inside [a, b) of paragraph p (after splitting at a and b)
function runsIn(p, a, b) {
  splitAt(p, a); splitAt(p, b);
  const { segs } = segments(p);
  const runs = [];
  for (const s of segs) if (s.start >= a && s.end <= b && s.end > s.start) { const r = runOf(s.el); if (r && !runs.includes(r)) runs.push(r); }
  return runs;
}

/* ---------- locating a Bookbao note inside the Word paragraphs ---------- */
function makeLocator(paras, blockTexts) {
  const pText = paras.map(p => segments(p).text);
  const pNorm = pText.map(norm);
  const byText = new Map();
  pNorm.forEach((t, i) => { if (!t) return; if (!byText.has(t)) byText.set(t, []); byText.get(t).push(i); });
  const bNorm = blockTexts.map(norm);
  const nearest = (cands, i) => {
    const want = i / Math.max(1, blockTexts.length) * paras.length;
    return cands.reduce((a, b) => Math.abs(b - want) < Math.abs(a - want) ? b : a);
  };
  // paragraph index for rendered block i; snippet helps when texts differ
  function para(i, snippet) {
    const key = bNorm[i];
    const cands = key && byText.get(key);
    if (cands) {
      let k = 0; for (let j = 0; j < i; j++) if (bNorm[j] === key) k++;
      return cands[k] !== undefined ? cands[k] : nearest(cands, i);
    }
    const sn = norm(snippet || '');
    if (!sn) return -1;
    const hits = pNorm.map((t, j) => t.includes(sn) ? j : -1).filter(j => j >= 0);
    return hits.length ? nearest(hits, i) : -1;
  }
  // raw offset in paragraph pi for a snippet that should start (or end) near ratio r of the paragraph
  function offset(pi, snippet, r, atEnd) {
    const raw = segments(paras[pi]).text;
    const nm = normMap(raw);
    const sn = norm(snippet);
    if (!sn) return atEnd ? raw.length : 0;
    let best = -1, at = nm.t.indexOf(sn);
    const want = r * nm.t.length;
    while (at >= 0) { if (best < 0 || Math.abs(at - want) < Math.abs(best - want)) best = at; at = nm.t.indexOf(sn, at + 1); }
    if (best < 0) return null;
    return atEnd ? nm.idx[best + sn.length - 1] + 1 : nm.idx[best];
  }
  return { para, offset };
}

/* ---------- comments part ---------- */
// some Word files have no relations part at all
const NO_RELS = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>';
async function commentsPart(zip) {
  const path = 'word/comments.xml';
  let xml = await zip.file(path)?.async('string');
  if (!xml) {
    xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:comments xmlns:w="${W}"></w:comments>`;
    const relsPath = 'word/_rels/document.xml.rels';
    let rels = (await zip.file(relsPath)?.async('string')) || NO_RELS;
    if (!rels.includes(REL_COMMENTS)) {
      let n = 1; while (rels.includes(`Id="rId${n}"`)) n++;
      rels = rels.replace('</Relationships>', `<Relationship Id="rId${n}" Type="${REL_COMMENTS}" Target="comments.xml"/></Relationships>`);
      zip.file(relsPath, rels);
    }
    let ct = await zip.file('[Content_Types].xml').async('string');
    if (!ct.includes('/word/comments.xml')) {
      ct = ct.replace('</Types>', `<Override PartName="/word/comments.xml" ContentType="${CT_COMMENTS}"/></Types>`);
      zip.file('[Content_Types].xml', ct);
    }
  }
  return { path, doc: new DOMParser().parseFromString(xml, 'application/xml') };
}

async function ensureCompat(zip) {
  const path = 'word/settings.xml';
  let xml = await zip.file(path)?.async('string');
  if (!xml) {
    // no settings part: add one (keeps Word out of Compatibility Mode)
    xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:settings xmlns:w="${W}"></w:settings>`;
    const relsPath = 'word/_rels/document.xml.rels';
    let rels = (await zip.file(relsPath)?.async('string')) || NO_RELS;
    let n = 1; while (rels.includes(`Id="rId${n}"`)) n++;
    rels = rels.replace('</Relationships>', `<Relationship Id="rId${n}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/></Relationships>`);
    zip.file(relsPath, rels);
    let ct = await zip.file('[Content_Types].xml').async('string');
    ct = ct.replace('</Types>', '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/></Types>');
    zip.file('[Content_Types].xml', ct);
  }
  if (xml.includes('compatibilityMode')) return;
  const setting = '<w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/>';
  if (/<w:compat\s*\/>/.test(xml)) xml = xml.replace(/<w:compat\s*\/>/, `<w:compat>${setting}</w:compat>`);
  else if (xml.includes('<w:compat>')) xml = xml.replace('<w:compat>', '<w:compat>' + setting);
  else xml = xml.replace(/<\/w:settings>\s*$/, `<w:compat>${setting}</w:compat></w:settings>`);
  zip.file(path, xml);
}

/* ---------- building a new .docx from plain paragraphs ---------- */
// paras: [{ text | runs: [{ text, bold, italic }], bold, size (Thai half-points), center, italic, color, heading, pageBreak, indent, before }]
// Thai books follow the Lily House rules. Other languages get Times New Roman, 12 pt, justified.
export async function buildDocx(paras, { lang: L = 'th', title = '', author = '' } = {}) {
  const zip = new JSZip();
  const th = L.startsWith('th'), cjk = /^(zh|ja|ko)/.test(L), rtl = isRTL(L), S = n => (th ? n : Math.round(n * 0.75));
  const tag = L.includes('-') ? L : { th: 'th-TH', en: 'en-US', ja: 'ja-JP', ko: 'ko-KR', zh: 'zh-CN', vi: 'vi-VN' }[L] || L;
  const jc = th ? 'thaiDistribute' : 'both';
  zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/></Types>`);
  zip.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
  zip.file('word/_rels/document.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/></Relationships>`);
  const font = th ? '<w:rFonts w:ascii="TH SarabunPSK" w:hAnsi="TH SarabunPSK" w:eastAsia="TH SarabunPSK" w:cs="TH SarabunPSK"/>' : '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>';
  const lang = th ? '<w:lang w:val="th-TH" w:eastAsia="th-TH" w:bidi="th-TH"/>' : `<w:lang w:val="${cjk ? 'en-US' : tag}"${cjk ? ` w:eastAsia="${tag}"` : ''}${rtl ? ` w:bidi="${tag}"` : ''}/>`;
  zip.file('word/styles.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="${W}"><w:docDefaults><w:rPrDefault><w:rPr>${font}<w:sz w:val="${S(32)}"/><w:szCs w:val="${S(32)}"/>${lang}</w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120"/><w:jc w:val="${jc}"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="480" w:after="360"/><w:outlineLvl w:val="0"/></w:pPr></w:style></w:styles>`);
  zip.file('word/settings.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:settings xmlns:w="${W}"><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`);
  const body = paras.map(p => {
    const rPr = r => { const sz = S(p.size || 32); return `<w:rPr>${font}${r.bold || p.bold ? '<w:b/><w:bCs/>' : ''}${r.italic || p.italic ? '<w:i/><w:iCs/>' : ''}${p.color ? `<w:color w:val="${p.color}"/>` : ''}<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>${rtl ? '<w:rtl/>' : ''}${lang}</w:rPr>`; };
    const pPr = `<w:pPr>${p.heading ? '<w:pStyle w:val="Heading1"/>' : ''}${p.keepNext ? '<w:keepNext/>' : ''}${p.pageBreak ? '<w:pageBreakBefore/>' : ''}${rtl ? '<w:bidi/>' : ''}${p.before ? `<w:spacing w:before="${p.before}"/>` : ''}${p.indent ? '<w:ind w:firstLine="720"/>' : ''}<w:jc w:val="${p.center ? 'center' : jc}"/></w:pPr>`;
    const runs = (p.runs || [{ text: p.text }]).map(r => String(r.text || '').split('\n').map((l, i) => `<w:r>${rPr(r)}${i ? '<w:br/>' : ''}<w:t xml:space="preserve">${esc(l)}</w:t></w:r>`).join('')).join('');
    return `<w:p>${pPr}${runs}</w:p>`;
  }).join('');
  zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="${W}"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`);
  if (title) {
    zip.file('docProps/core.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${esc(title)}</dc:title><dc:creator>${esc(author || '')}</dc:creator></cp:coreProperties>`);
    const fix = async (path, from, to) => zip.file(path, (await zip.file(path).async('string')).replace(from, to));
    await fix('[Content_Types].xml', '</Types>', '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>');
    await fix('_rels/.rels', '</Relationships>', '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>');
  }
  return zip;
}

export const zipOut = zip => zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });

/* ---------- reviewed document ---------- */
// source: original .docx Blob, or null to build one from blocks.
// blocks: [{ text, head }] in reading order (Bookbao's blocks). notes: Bookbao notes.
// Returns { blob, placed, missed }.
export async function reviewedDocx({ source, blocks, notes, author, lang = 'th' }) {
  let zip;
  if (source) zip = await JSZip.loadAsync(source);
  else zip = await buildDocx(blocks.filter(b => !b.container && b.text.trim()).map(b => b.head ? { text: b.text, bold: true, size: 40, center: true, keepNext: true } : { text: b.text }), { lang });
  const docXml = await zip.file('word/document.xml').async('string');
  const doc = new DOMParser().parseFromString(docXml, 'application/xml');
  const body = doc.getElementsByTagNameNS(W, 'body')[0];
  const inBox = p => { for (let a = p.parentNode; a; a = a.parentNode) if (a.localName === 'txbxContent') return true; return false; };
  const paras = [...body.getElementsByTagNameNS(W, 'p')].filter(p => !inBox(p));
  const loc = makeLocator(paras, blocks.map(b => b.text));
  const cm = notes.some(n => n.comment || n.kind === 'edit') ? await commentsPart(zip) : null;

  // unique ids above everything already in the file
  let nextId = 0;
  for (const d of [doc, cm?.doc]) if (d) for (const e of d.getElementsByTagName('*')) {
    const v = parseInt(e.getAttributeNS(W, 'id'), 10); if (v >= nextId) nextId = v + 1;
  }
  nextId += 100;
  const date = new Date().toISOString().replace(/\.\d+Z$/, 'Z');

  // where each note lands
  const placed = [], missed = [];
  for (const n of notes) {
    const ps = loc.para(n.sb, n.head), pe = n.eb === n.sb ? ps : loc.para(n.eb, n.tail);
    if (ps < 0 || pe < 0 || pe < ps) { missed.push(n); continue; }
    const s = loc.offset(ps, n.head, n.sr, false);
    const e = loc.offset(pe, n.tail, n.er, true);
    if (s === null || e === null || (ps === pe && e <= s)) { missed.push(n); continue; }
    placed.push({ n, ps, pe, s, e });
  }
  // highlights/comments first (they don't change text), then edits from the end backwards
  placed.sort((a, b) => (a.n.kind === 'edit') - (b.n.kind === 'edit') || (a.n.kind === 'edit' ? (b.ps - a.ps || b.s - a.s) : 0));

  const addComment = (n, startP, startRun, endP, endRun) => {
    const id = nextId++;
    const rs = el(doc, 'commentRangeStart', { id }), re = el(doc, 'commentRangeEnd', { id });
    if (startRun) startRun.parentNode.insertBefore(rs, startRun); else startP.appendChild(rs);
    if (endRun) endRun.parentNode.insertBefore(re, endRun.nextSibling); else endP.appendChild(re);
    const ref = el(doc, 'r'); ref.appendChild(el(doc, 'commentReference', { id }));
    re.parentNode.insertBefore(ref, re.nextSibling);
    const c = el(cm.doc, 'comment', { id, author: n.author || author || 'Editor', date: n.at || date, initials: (n.author || author || 'E').slice(0, 2) });
    const text = n.kind === 'edit' && !n.comment ? `${lang.startsWith('th') ? 'แก้เป็น' : 'Change to'}: ${n.repl}` : n.comment;
    for (const line of String(text).split('\n')) {
      const p = el(cm.doc, 'p');
      p.appendChild(textRun(cm.doc, line));
      c.appendChild(p);
    }
    cm.doc.documentElement.appendChild(c);
  };

  for (const { n, ps, pe, s, e } of placed) {
    // collect runs across the paragraphs in range
    const runsByPara = [];
    for (let pi = ps; pi <= pe; pi++) {
      const len = segments(paras[pi]).len;
      const a = pi === ps ? s : 0, b = pi === pe ? e : len;
      runsByPara.push({ p: paras[pi], runs: runsIn(paras[pi], a, b) });
    }
    const all = runsByPara.flatMap(x => x.runs);
    const first = all[0], last = all[all.length - 1];
    if (n.kind === 'edit') {
      for (const r of all) {
        for (const t of [...r.getElementsByTagNameNS(W, 't')]) {
          const d = el(doc, 'delText'); d.setAttributeNS(XML, 'xml:space', 'preserve'); d.textContent = t.textContent;
          t.parentNode.replaceChild(d, t);
        }
        const del = el(doc, 'del', { id: nextId++, author: n.author || author || 'Editor', date: n.at || date });
        r.parentNode.insertBefore(del, r); del.appendChild(r);
      }
      if (n.repl) {
        const ins = el(doc, 'ins', { id: nextId++, author: n.author || author || 'Editor', date: n.at || date });
        ins.appendChild(textRun(doc, n.repl, last ? kid(last, 'rPr') : null));
        const after = last ? last.parentNode : null; // the w:del wrapper
        if (after) after.parentNode.insertBefore(ins, after.nextSibling); else paras[pe].appendChild(ins);
      }
      if (n.comment) addComment(n, paras[ps], first ? first.parentNode : null, paras[pe], last ? last.parentNode : null);
      continue;
    }
    if (n.hl) for (const r of all) {
      let rPr = kid(r, 'rPr');
      if (!rPr) { rPr = el(doc, 'rPr'); r.insertBefore(rPr, r.firstChild); }
      const old = kid(rPr, 'highlight'); if (old) old.remove();
      putInOrder(rPr, el(doc, 'highlight', { val: HL[n.color] || 'yellow' }), AFTER_HL);
    }
    if (n.comment) addComment(n, paras[ps], first, paras[pe], last);
  }

  zwspAll(doc);
  zip.file('word/document.xml', new XMLSerializer().serializeToString(doc));
  if (cm) { zwspAll(cm.doc); zip.file(cm.path, new XMLSerializer().serializeToString(cm.doc)); }
  await ensureCompat(zip);
  return { blob: await zipOut(zip), placed: placed.length, missed };
}

/* ---------- highlights for marketing ---------- */
export async function highlightsDocx({ title, author, items, lang = 'th' }) {
  const th = lang.startsWith('th');
  const paras = [
    { text: title, bold: true, size: 44, center: true },
    { text: [author, `${items.length} highlights`, new Date().toLocaleDateString(th ? 'th-TH' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' })].filter(Boolean).join(' · '), center: true, color: '777777', size: 28 },
    { text: '' },
  ];
  for (const it of items) {
    paras.push({ text: `“${it.text}”` });
    paras.push({ text: `— ${it.ch || ''}`.trim(), italic: true, color: '777777', size: 26 });
    if (it.comment) paras.push({ text: `${th ? 'หมายเหตุ' : 'Note'}: ${it.comment}`, color: '2E7D4F', size: 28 });
    paras.push({ text: '' });
  }
  const zip = await buildDocx(paras, { lang });
  const d = new DOMParser().parseFromString(await zip.file('word/document.xml').async('string'), 'application/xml');
  zwspAll(d);
  zip.file('word/document.xml', new XMLSerializer().serializeToString(d));
  return zipOut(zip);
}
