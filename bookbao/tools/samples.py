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
