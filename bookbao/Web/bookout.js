// Turns a book written in the app into files: Word, EPUB, plain text, and the page that becomes a PDF.
// book: { id, title, author, lang, cover: Blob|null, chapters: [{ title, blocks: [{ hr } | { runs: [{ s, b, i }] }] }] }
/* global JSZip */
import { buildDocx, zipOut, zwsp } from './docxout.js';
import { isRTL } from './lang.js';

const esc = s => String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const plain = b => (b.hr ? '* * *' : b.runs.map(r => r.s).join(''));
const full = b => b.hr || plain(b).trim();
const html = b => (b.hr ? '<p class="break">* * *</p>' : `<p>${b.runs.map(r => { let s = esc(r.s); if (r.i) s = `<em>${s}</em>`; if (r.b) s = `<strong>${s}</strong>`; return s; }).join('')}</p>`);

export async function bookDocx(book) {
  const paras = [
    { text: book.title, bold: true, size: 56, center: true, before: 3600 },
    ...(book.author ? [{ text: book.author, size: 36, center: true }] : []),
  ];
  for (const c of book.chapters) {
    paras.push({ text: c.title, bold: true, size: 40, center: true, keepNext: true, heading: true, pageBreak: true });
    for (const b of c.blocks.filter(full)) paras.push(b.hr ? { text: '* * *', center: true } : { indent: true, runs: b.runs.map(r => ({ text: zwsp(r.s), bold: r.b, italic: r.i })) });
  }
  return zipOut(await buildDocx(paras, { lang: book.lang, title: book.title, author: book.author }));
}

export function bookTxt(book) {
  return new Blob([[book.title, book.author, ...book.chapters.map(c => [`\n\n${c.title}`, ...c.blocks.filter(full).map(plain)].join('\n\n'))].filter(Boolean).join('\n') + '\n'], { type: 'text/plain' });
}

export async function bookEpub(book) {
  const zip = new JSZip(), rtl = isRTL(book.lang), lang = esc(book.lang || 'en');
  const page = (title, body, type = '') => `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${lang}" xml:lang="${lang}"${rtl ? ' dir="rtl"' : ''}><head><title>${esc(title)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head><body${type && ` epub:type="${type}"`}>${body}</body></html>`;
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
  zip.file('META-INF/container.xml', '<?xml version="1.0" encoding="UTF-8"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>');
  zip.file('book/style.css', 'body{line-height:1.6}h1{text-align:center;font-size:1.4em;margin:2em 0 1.6em}p{margin:0 0 .35em;text-indent:1.6em}h1+p,.break+p{text-indent:0}.break{text-align:center;text-indent:0;margin:1.4em 0}.title{text-align:center;margin-top:30%}.title p{text-indent:0}.cover{margin:0;text-align:center}.cover img{max-width:100%;max-height:100%}');
  const items = ['<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>', '<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>', '<item id="css" href="style.css" media-type="text/css"/>', '<item id="title" href="title.xhtml" media-type="application/xhtml+xml"/>'];
  const spine = [];
  if (book.cover) {
    zip.file('book/cover.jpg', await book.cover.arrayBuffer());
    zip.file('book/cover.xhtml', page(book.title, `<div class="cover"><img src="cover.jpg" alt="${esc(book.title)}"/></div>`, 'cover'));
    items.push('<item id="cover-image" href="cover.jpg" media-type="image/jpeg" properties="cover-image"/>', '<item id="cover" href="cover.xhtml" media-type="application/xhtml+xml"/>');
    spine.push('<itemref idref="cover"/>');
  }
  zip.file('book/title.xhtml', page(book.title, `<div class="title"><h1>${esc(book.title)}</h1>${book.author ? `<p>${esc(book.author)}</p>` : ''}</div>`, 'titlepage'));
  spine.push('<itemref idref="title"/>');
  book.chapters.forEach((c, i) => {
    zip.file(`book/c${i + 1}.xhtml`, page(c.title, `<section epub:type="chapter"><h1>${esc(c.title)}</h1>${c.blocks.filter(full).map(html).join('\n')}</section>`));
    items.push(`<item id="c${i + 1}" href="c${i + 1}.xhtml" media-type="application/xhtml+xml"/>`); spine.push(`<itemref idref="c${i + 1}"/>`);
  });
  zip.file('book/nav.xhtml', page(book.title, `<nav epub:type="toc"><ol>${book.chapters.map((c, i) => `<li><a href="c${i + 1}.xhtml">${esc(c.title)}</a></li>`).join('')}</ol></nav>`));
  zip.file('book/toc.ncx', `<?xml version="1.0" encoding="UTF-8"?><ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><head><meta name="dtb:uid" content="urn:uuid:${esc(book.id)}"/></head><docTitle><text>${esc(book.title)}</text></docTitle><navMap>${book.chapters.map((c, i) => `<navPoint id="n${i + 1}" playOrder="${i + 1}"><navLabel><text>${esc(c.title)}</text></navLabel><content src="c${i + 1}.xhtml"/></navPoint>`).join('')}</navMap></ncx>`);
  zip.file('book/content.opf', `<?xml version="1.0" encoding="UTF-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id" xml:lang="${lang}"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">urn:uuid:${esc(book.id)}</dc:identifier><dc:title>${esc(book.title)}</dc:title>${book.author ? `<dc:creator>${esc(book.author)}</dc:creator>` : ''}<dc:language>${lang}</dc:language><meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d+Z/, 'Z')}</meta>${book.cover ? '<meta name="cover" content="cover-image"/>' : ''}</metadata><manifest>${items.join('')}</manifest><spine toc="ncx"${rtl ? ' page-progression-direction="rtl"' : ''}>${spine.join('')}</spine></package>`);
  return zip.generateAsync({ type: 'blob', mimeType: 'application/epub+zip', compression: 'DEFLATE' });
}

// The app prints this page into an A5 PDF (App/PdfMaker.swift) and puts the cover in front.
export function bookPrintHtml(book) {
  const lang = esc(book.lang || 'en');
  return `<!DOCTYPE html><html lang="${lang}"${isRTL(book.lang) ? ' dir="rtl"' : ''}><head><meta charset="utf-8"><style>
body{margin:0;font:11.5pt/1.7 "Thonburi","Georgia",serif;color:#000;hyphens:auto;-webkit-hyphens:auto}:lang(th) body,body:lang(th){font-family:"Thonburi",serif}
.title{text-align:center;padding-top:150pt}.title h1{font-size:24pt;line-height:1.35}.title p{text-indent:0}
h1{text-align:center;font-size:16pt;line-height:1.4;margin:36pt 0 26pt}section{break-before:page;page-break-before:always}
p{margin:0 0 3pt;text-indent:20pt;orphans:2;widows:2}h1+p,.break+p{text-indent:0}.break{text-align:center;text-indent:0;margin:14pt 0}</style></head><body>
<div class="title"><h1>${esc(book.title)}</h1><p>${esc(book.author || '')}</p></div>
${book.chapters.map(c => `<section><h1>${esc(c.title)}</h1>${c.blocks.filter(full).map(html).join('\n')}</section>`).join('\n')}</body></html>`;
}
