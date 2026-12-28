// A book written in the app, on two phones with one account. Same needs as test_two_phones.cjs.
//   node tools/test_writing.cjs [folder for pictures]
const { chromium, devices } = require('playwright'), assert = require('node:assert/strict');
(async () => {
  const { phone } = await import('./cloud.mjs'); const pics = process.argv[2], email = `writer${Date.now()}@example.com`, browser = await chromium.launch(), errors = []; let steps = 0;
  const ok = (v, what) => { assert.ok(v, what); console.log('ok', what); steps++; };
  const start = async () => {
    const c = await browser.newContext({ ...devices['iPhone 14 Pro'] }), cloud = phone(email), p = await c.newPage(); p.setDefaultTimeout(5000);
    p.on('pageerror', e => errors.push(e.message)); const said = []; p.on('dialog', d => { said.push(d.message()); d.accept(d.defaultValue()); });
    await p.exposeFunction('__cloud', (n, a) => cloud.call(n, a)); await p.goto('http://localhost:8123/index.html'); await p.waitForTimeout(500);
    const x = { p, said, net: cloud.net, w: ms => p.waitForTimeout(ms), shot: async n => pics && p.screenshot({ path: `${pics}/wr-${n}.png` }) };
    x.sync = async () => { await p.evaluate(async () => { await (await import('./account.js')).sync(); }); await x.w(150); };
    x.signIn = async () => { await p.click('#btn-account'); await p.click('[data-u=google]'); await x.w(1200); await p.evaluate(() => document.querySelector('#account [data-u=close]').click()); };
    x.books = () => p.evaluate(async () => { const { db } = await import('./db.js'); const out = []; for (const m of await db.allMeta()) if (m.type === 'draft') out.push({ ...m, ownCover: !!m.ownCover, ch: JSON.parse(await (await db.getFile(m.id)).text()).chapters.map(c => `${c.title}:${c.html.replace(/<[^>]+>/g, '')}`) }); return out; });
    x.open = async () => { await p.evaluate(() => { document.querySelector('.tab[data-tab=write]').click(); document.querySelector('.card .open').click(); }); await x.w(400); };
    x.chapter = async (i, add) => { await p.click(`#w-list li:nth-child(${i}) .w-open`); await x.type(add); };
    x.type = async t => { await p.evaluate(t => { const e = document.querySelector('#w-text'); e.focus(); const r = document.createRange(); r.selectNodeContents(e.lastElementChild); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); document.execCommand('insertText', false, t); }, t); await x.w(150); };
    x.back = async () => { await p.evaluate(() => [...document.querySelectorAll('[data-wact=back]')].find(b => b.offsetParent).click()); await x.w(350); };
    x.act = async (i, name) => { await p.click(`#w-list li:nth-child(${i}) .more`); await x.w(100); await p.evaluate(n => [...document.querySelectorAll('.menu button')].find(b => b.textContent.startsWith(n)).click(), name); await x.w(300); };
    return x;
  };
  const a = await start(), b = await start();
  ok(await a.p.evaluate(() => [...document.querySelectorAll('.add-bar button')].filter(e => e.offsetParent).length) === 1, 'one button at the bottom'); await a.shot('1-one-button');
  await a.p.click('#btn-add'); await a.w(300); ok(await a.p.isVisible('#btn-upload') && await a.p.isVisible('#btn-write'), 'it opens into Upload a file and Write a book'); await a.shot('2-two-choices');
  await a.p.mouse.click(200, 120); await a.w(150); ok(!await a.p.isVisible('#btn-write') && await a.p.isVisible('#btn-add'), 'a tap beside it closes it');
  await a.p.click('#btn-add'); const [ch] = await Promise.all([a.p.waitForEvent('filechooser'), a.p.click('#btn-upload')]); ok(ch, 'Upload a file opens the files');
  ok(!await a.p.$('#account'), 'the sign-in page has not shown by itself');
  await a.p.click('#btn-add'); await a.p.click('#btn-write'); await a.w(500); await a.p.fill('#w-title', 'ฝนแรก'); await a.w(100);
  await a.p.click('[data-wact=add]'); await a.w(200); await a.type('หนึ่ง'); await a.p.click('[data-wact=next]'); await a.w(200); await a.type('สอง'); await a.back(); await a.back(); await a.w(900);
  ok(!a.net.log.some(x => x.startsWith('cloud')), 'not signed in: the writing stays on the phone');
  await a.signIn(); await b.signIn(); let m = await b.books();
  ok(m.length === 1 && m[0].title === 'ฝนแรก' && m[0].ch.length === 2 && m[0].ch[1].endsWith('สอง') && m[0].words > 0, `the whole book is on the second phone: ${m[0].ch.join(' / ')}`);
  ok(await b.p.evaluate(() => { document.querySelector('.tab[data-tab=write]').click(); return document.querySelectorAll('.card').length; }) === 1, 'and stands in Mine'); await b.shot('3-second-phone');

  await a.open(); await a.chapter(1, ' เอ'); await a.back(); await b.open(); await b.chapter(2, ' บี'); await b.back(); await a.sync(); await b.sync(); await a.sync();
  m = [(await a.books())[0].ch, (await b.books())[0].ch]; ok(m[0].join() === m[1].join() && m[0][0].endsWith('เอ') && m[0][1].endsWith('บี'), 'different chapters written at the same time: both kept');
  ok((await b.p.textContent('#w-list')).includes('บทที่ 1') && await b.p.isVisible('#w-list'), 'with the list of chapters open on both');
  await a.chapter(1, ' จากเอ'); await b.chapter(1, ' จากบี'); await a.w(900); await b.w(900); await a.sync(); await b.sync();
  ok((await b.p.textContent('#w-text')).includes('จากบี') && !(await b.p.textContent('#w-text')).includes('จากเอ'), 'nothing changes under the hands of someone typing');
  await b.back(); await b.sync(); ok(/changed on two phones/.test(await b.p.textContent('#toast')), await b.p.textContent('#toast')); await a.back(); await a.sync(); await b.sync();
  m = [(await a.books())[0].ch, (await b.books())[0].ch]; ok(m[0].length === 3 && m[0].join() === m[1].join() && m[0].some(t => t.includes('จากเอ')) && m[0].some(t => t.includes('จากบี')), 'the same chapter on both: two versions, nothing lost');
  await a.act(2, 'Delete'); await b.act(3, 'Move up'); await a.w(500); await a.sync(); await b.sync(); await a.sync(); m = [(await a.books())[0].ch, (await b.books())[0].ch]; ok(m[0].length === 2 && m[0].join() === m[1].join(), 'a deleted chapter goes away on both');
  await a.act(2, 'Move up'); await a.w(400); await a.sync(); await b.sync(); m = [(await a.books())[0].ch, (await b.books())[0].ch]; ok(m[0].join() === m[1].join() && m[0].length === 2, 'a new order too');
  await a.p.setInputFiles('#cover-input', []); await a.p.evaluate(async () => { const c = document.createElement('canvas'); c.width = 600; c.height = 800; c.getContext('2d').fillRect(0, 0, 600, 800); const f = new File([await new Promise(r => c.toBlob(r))], 'c.png', { type: 'image/png' }), i = document.querySelector('#cover-input'); i.click = () => {}; document.querySelector('[data-wact=cover]').click(); await new Promise(r => setTimeout(r, 200)); const d = new DataTransfer(); d.items.add(f); i.files = d.files; i.dispatchEvent(new Event('change')); }); await a.w(700); await a.sync(); await b.sync();
  ok((await b.books())[0].ownCover, 'its cover comes along');
  await a.sync(); await b.sync(); const calls = a.net.log.length; await a.sync(); await a.sync(); ok(a.net.log.slice(calls).every(x => x === 'cloudChanges'), 'nothing changed, so nothing is written');
  await a.back(); await b.back(); a.net.off = true; await a.open(); await a.chapter(1, ' ไม่มีเน็ต'); await a.back(); await a.back(); a.net.off = false; await a.sync(); await b.sync(); ok((await b.books())[0].ch[0].includes('ไม่มีเน็ต'), 'written without internet, saved later');
  await a.p.evaluate(() => document.querySelector('.card .more').click()); await a.w(150); await a.p.click('[data-a=delete]'); await a.w(600); ok(/this phone and your account\? Everything written/.test(a.said.at(-1)), a.said.at(-1));
  await a.sync(); await b.sync(); ok(!(await a.books()).length && !(await b.books()).length, 'deleted everywhere');
  const c = await start(); await c.signIn(); ok(!(await c.books()).length, 'and a new phone does not get it');
  await a.p.click('#btn-add'); await a.p.click('#btn-write'); await a.w(400); await a.p.click('[data-wact=add]'); await a.w(200); await a.type('เก็บไว้'); await a.back(); await a.back(); await a.sync(); await b.sync();
  a.net.off = true; await a.p.evaluate(() => document.querySelector('.card .more').click()); await a.w(150); await a.p.click('[data-a=delete]'); await a.w(300); await b.open(); await b.chapter(1, ' เขียนต่อ'); await b.back(); await b.back(); await b.sync(); a.net.off = false; await a.sync(); await b.sync();
  ok((await b.books()).length === 1 && (await a.books())[0]?.ch[0].includes('เขียนต่อ'), 'deleted on one while still being written on the other: it is kept');
  ok(!errors.length, `no errors on the page ${errors.join(' | ')}`); console.log(`${steps} steps passed`); await browser.close();
})().catch(e => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1); });
