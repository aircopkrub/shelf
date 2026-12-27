"""Made-up books for trying the app and taking screenshots: python3 samples.py OUTDIR"""
import sys, zipfile, os, html
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
P = ['เช้าวันนั้นฝนตกเบา ๆ มะลิเปิดหน้าต่างร้านแล้วสูดกลิ่นดินเปียกเข้าเต็มปอด ก่อนจะยกเข่งซาลาเปาใบแรกขึ้นตั้งไฟ',
 '“วันนี้จะมีลูกค้าไหมนะ” เธอพึมพำกับแมวส้มที่นอนขดอยู่ข้างเตา มันกระดิกหูหนึ่งครั้งแทนคำตอบ',
 'ไอน้ำลอยขึ้นช้า ๆ จนกระจกหน้าร้านเป็นฝ้า มีใครบางคนใช้นิ้ววาดรูปหัวใจไว้จากด้านนอก แล้วเดินจากไปโดยไม่ทิ้งชื่อ',
 'มะลิหัวเราะ เธอหยิบสมุดเล่มเก่าออกมาจดวันที่ แล้วเขียนไว้ว่า วันแรกที่ฝนพาใครบางคนมา',
 'บ่ายแก่ ๆ ถนนทั้งสายเงียบลง เหลือเพียงเสียงฝนกับเสียงพลิกหน้ากระดาษจากโต๊ะมุมในสุดของร้าน']
E_ = ['The lighthouse had been dark for eleven years when June climbed the stairs with a lamp under her arm.',
 'Nobody had asked her to. That was rather the point.', 'At the top she set the lamp down, wiped a circle in the dusty glass, and waited for the sea to notice.',
 'Far out, one small boat turned its nose toward the shore.']
def book(name, title, author, chapters, paras, cover=None, n=9):
    with zipfile.ZipFile(f'{out}/{name}.epub', 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('mimetype', 'application/epub+zip', zipfile.ZIP_STORED)
        z.writestr('META-INF/container.xml', '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="c.opf" media-type="application/oebps-package+xml"/></rootfiles></container>')
        man = '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>'; spine = nav = ''
        if cover: man += '<item id="cov" href="cover.png" media-type="image/png" properties="cover-image"/>'; z.write(cover, 'cover.png')
        for i, c in enumerate(chapters):
            man += f'<item id="c{i}" href="c{i}.xhtml" media-type="application/xhtml+xml"/>'; spine += f'<itemref idref="c{i}"/>'
            nav += f'<li><a href="c{i}.xhtml">{html.escape(c)}</a></li>'
            body = ''.join(f'<p>{html.escape(paras[(i + k) % len(paras)])}</p>' for k in range(n))
            z.writestr(f'c{i}.xhtml', f'<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>x</title></head><body><h2>{html.escape(c)}</h2>{body}</body></html>')
        z.writestr('nav.xhtml', f'<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>n</title></head><body><nav epub:type="toc"><ol>{nav}</ol></nav></body></html>')
        z.writestr('c.opf', f'<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="u"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="u">{name}</dc:identifier><dc:title>{html.escape(title)}</dc:title><dc:creator>{html.escape(author)}</dc:creator><dc:language>th</dc:language></metadata><manifest>{man}</manifest><spine>{spine}</spine></package>')
th = lambda ts: [f'บทที่ {i + 1} {t}' for i, t in enumerate(ts)]
book('rain', 'ร้านซาลาเปาวันฝนตก', 'ตัวอย่าง', th(['เข่งแรกของวัน', 'หัวใจบนกระจก', 'สูตรของยาย', 'แมวส้มหายไป', 'จดหมายไม่มีชื่อ', 'ฟ้าหลังฝน']), P)
book('light', 'The Lighthouse Keeper’s Lamp', 'Sample', [f'Chapter {i + 1}' for i in range(12)], E_)
book('moon', 'พระจันทร์ในถ้วยชา', 'ตัวอย่าง', th(['น้ำเดือด', 'ใบชาใบสุดท้าย', 'คืนเดือนเพ็ญ']), P)
book('train', 'Last Train to Nakhon', 'Sample', [f'Chapter {i + 1}' for i in range(8)], E_)
open(f'{out}/บันทึกนักเดินทาง.txt', 'w').write('\n\n'.join(f'บทที่ {i + 1}\n\n' + '\n\n'.join(P) for i in range(4)))
open(f'{out}/La casa azul.txt', 'w').write('\n\n'.join(f'Capítulo {n}\n\n' + '\n\n'.join(['Aquella mañana llovía y ella no quería salir de la casa, pero el hombre que estaba en la puerta no se iba.'] * 4) for n in ('primero', 'segundo')))
open(f'{out}/雨の町.txt', 'w').write('\n\n'.join(f'第{n}章\n\n' + '\n\n'.join(['その朝は小雨が降っていた。彼女は窓を開けて、外に立っている人を見た。'] * 4) for n in '一二三'))

def pdf(path, pages):
    objs = ['<</Type/Catalog/Pages 2 0 R>>', f'<</Type/Pages/Count {pages}/Kids[{" ".join(f"{4 + 2 * i} 0 R" for i in range(pages))}]>>', '<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold>>']
    for i in range(pages):
        c = f'1 .85 .5 rg 0 0 420 595 re f .12 .18 .29 rg BT /F 34 Tf 40 500 Td (Sample PDF) Tj 0 -50 Td (Page {i + 1}) Tj ET'
        objs += [f'<</Type/Page/Parent 2 0 R/MediaBox[0 0 420 595]/Resources<</Font<</F 3 0 R>>>>/Contents {5 + 2 * i} 0 R>>', f'<</Length {len(c)}>>stream\n{c}\nendstream']
    b, off = b'%PDF-1.4\n', []
    for n, o in enumerate(objs): off.append(len(b)); b += f'{n + 1} 0 obj{o}endobj\n'.encode()
    x = len(b); b += f'xref\n0 {len(objs) + 1}\n0000000000 65535 f \n'.encode() + b''.join(f'{o:010} 00000 n \n'.encode() for o in off)
    open(path, 'wb').write(b + f'trailer<</Size {len(objs) + 1}/Root 1 0 R>>\nstartxref\n{x}\n%%EOF'.encode())
pdf(f'{out}/sample.pdf', 5)

W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
with zipfile.ZipFile(f'{out}/ต้นฉบับ.docx', 'w', zipfile.ZIP_DEFLATED) as z:
    z.writestr('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
    z.writestr('_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')
    z.writestr('word/document.xml', f'<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="{W}"><w:body>' + ''.join(f'<w:p><w:r><w:t>{html.escape(t)}</w:t></w:r></w:p>' for i in range(3) for t in [f'บทที่ {i + 1}'] + P) + '</w:body></w:document>')

import os, shutil
for f in os.scandir(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'pdf')):  # real files: text with chapters, a scan, and one saved by an iPhone with scrambled Thai
    shutil.copy(f.path, out)
