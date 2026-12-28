// Two phones, one account, on Firebase's test servers. Needs Playwright, the page at localhost:8123 and
// `firebase emulators:start --project demo-baomark --only auth,firestore` in the firebase folder.
//   node tools/test_two_phones.cjs <folder from samples.py> [folder for pictures]
const { chromium, devices } = require('playwright'), assert = require('node:assert/strict'), path = require('path');
(async () => {
  const { phone } = await import('./cloud.mjs'); const [books, pics] = process.argv.slice(2), email = `reader${Date.now()}@example.com`;
  const browser = await chromium.launch(), errors = []; let steps = 0; const ok = (v, what) => { assert.ok(v, what); console.log('ok', what); steps++; };
  const start = async () => {
    const c = await browser.newContext({ ...devices['iPhone 14 Pro'] }), cloud = phone(email), p = await c.newPage(); p.setDefaultTimeout(5000);
    p.on('pageerror', e => errors.push(e.message)); const said = []; p.on('dialog', d => { said.push(d.message()); d.accept(d.defaultValue()); });
    await p.exposeFunction('__cloud', (n, a) => cloud.call(n, a)); await p.goto('http://localhost:8123/index.html'); await p.waitForTimeout(500);
    const x = { p, said, net: cloud.net, w: ms => p.waitForTimeout(ms), shot: async n => pics && p.screenshot({ path: `${pics}/acc-${n}.png` }) };
    x.add = async f => { await p.setInputFiles('#file-input', [path.join(books, f)]); await x.w(1200); return p.textContent('#toast'); };
    x.meta = t => p.evaluate(async t => (await (await import('./db.js')).db.allMeta()).find(m => m.title.includes(t)), t);
    x.set = (t, o) => p.evaluate(async ([t, o]) => { const { db } = await import('./db.js'); const m = (await db.allMeta()).find(m => m.title.includes(t)); await db.putMeta({ ...m, ...o }); }, [t, o]);
    x.all = () => p.evaluate(async () => (await (await import('./db.js')).db.allMeta()).length);
    x.sync = async () => { await p.evaluate(async () => { const a = await import('./account.js'); await a.sync(); }); await x.w(200); };
    x.open = async t => { await p.evaluate(t => [...document.querySelectorAll('.card')].find(c => c.textContent.includes(t)).querySelector('.open').click(), t); await x.w(1200); };
    x.close = async () => { await p.evaluate(() => document.querySelector('#r-top [data-action=close]').click()); await x.w(900); await x.sync(); };
    x.menu = async (t, a) => { await p.evaluate(t => [...document.querySelectorAll('.card')].find(c => c.textContent.includes(t)).querySelector('.more').click(), t); await x.w(150); await p.click(`[data-a=${a}]`); await x.w(700); };
    x.signIn = async () => { await p.click('#btn-account'); await x.w(200); await p.click('[data-u=apple]'); await x.w(2000); };
    x.done = async () => { await p.evaluate(() => document.querySelector('#account [data-u=close]')?.click()); await x.w(150); };
    x.mark = async (n, color = 'yellow') => { await p.evaluate(n => { const t = [...document.querySelectorAll('#r-content p')].filter(e => e.offsetParent && e.textContent.length > 25)[n].firstChild, r = document.createRange(); r.setStart(t, 0); r.setEnd(t, 20); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }, n); await x.w(300); await p.evaluate(c => document.querySelector(`#sel-bar [data-color=${c}]`).click(), color); await x.w(300); };
    return x;
  };
  const a = await start(), T = 'Lighthouse', file = 'light.epub', other = 'sample.pdf';
  await a.add(file); await a.add(other); await a.w(300); await a.p.evaluate(() => document.querySelector('.tab[data-tab=books]').click());
  ok(a.net.log.join() === 'account', 'nothing is sent before signing in');
  await a.open(T); await a.mark(0); await a.p.evaluate(() => { const s = document.querySelector('#r-scroll'); s.scrollTop = s.scrollHeight; }); await a.w(1800);
  await a.p.evaluate(() => document.querySelector('.pg-next').click()); await a.w(900); await a.close(); // chapter 1 read
  const before = await a.meta(T); ok(before.done.length === 1 && before.progress > 0, `phone A is at ${Math.round(before.progress * 100)}% with 1 chapter done`);
  await a.p.click('#btn-account'); await a.w(400); await a.shot('1-signin'); await a.done(); await a.signIn(); await a.shot('2-signed-in'); await a.done();
  ok((await a.p.getAttribute('#btn-account', 'class')).includes('on'), 'phone A signed in');

  const b = await start(); await b.signIn(); await b.shot('3-waiting');
  ok((await b.p.textContent('.a-wait')).includes(T), 'phone B sees the book waiting for its file'); await b.done();
  ok(await b.p.evaluate(() => document.querySelectorAll('.card').length) === 0, 'waiting books are not on the shelf');
  const hi = await b.add(file); ok(/Welcome back! You were at/.test(hi), hi); await b.shot('4-welcome');
  let m = await b.meta(T); ok(m.done.length === 1 && m.notes.length === 1 && m.pos.b === before.pos.b, 'place, chapter and note came along'); ok(!m.away && await b.all() === 2, 'no leftovers');
  await b.open(T); ok(await b.p.evaluate(() => { const c = __baoCurrent(); return c.page; }) === 1, 'phone B opens on the second chapter');

  await b.mark(1, 'blue').catch(() => b.mark(1)); await b.close();
  await a.sync(); m = await a.meta(T); ok(m.notes.length === 2, 'a note from B appears on A');
  await a.open(T); await b.open(T); // the same book open on both, a note on each
  await a.mark(2); await b.mark(3); await a.sync(); await b.sync(); await a.sync();
  ok(await a.p.evaluate(() => new Set([...document.querySelectorAll('#r-content mark')].map(m => m.dataset.id)).size) >= 3, 'notes made at the same time on both phones both show, with the book open');
  ok((await a.meta(T)).notes.length === 4 && (await b.meta(T)).notes.length === 4, 'four notes on both');
  await a.p.evaluate(async () => { const m = __baoCurrent().meta; const id = m.notes[0].id; const el = document.querySelector(`mark[data-id="${m.notes.at(-1).id}"]`); el.scrollIntoView({ block: 'center' }); el.click(); }); await a.w(600);
  await a.p.evaluate(() => [...document.querySelectorAll('#anno-pop button')].find(b => /del/i.test(b.dataset.act || '') || /Delete|Remove/.test(b.textContent)).click()); await a.w(300); await a.sync(); await b.sync(); await a.sync();
  ok((await a.meta(T)).notes.length === 3 && (await b.meta(T)).notes.length === 3, 'a deleted note goes away on both and stays away');

  if (await b.p.$('.menu')) { await b.p.click('.menu button:nth-of-type(2)'); await b.w(1500); ok(!await b.p.$('.menu') && await b.p.evaluate(() => __baoCurrent().page) === 1, 'Stay here keeps B where it is'); }
  await b.p.evaluate(() => { document.querySelector('.pg-next').click(); }); await b.w(700); await b.p.evaluate(() => { const s = document.querySelector('#r-scroll'); s.scrollTop = 200; }); await b.w(900); await b.sync(); // B reads on, A has the book open
  await a.sync(); await a.w(300); await a.shot('5-go-there'); const ask = await a.p.textContent('.menu'); ok(/You read on somewhere else/.test(ask), ask.slice(0, 80));
  await a.p.click('.menu button'); await a.w(1800); ok(await a.p.evaluate(() => __baoCurrent().page) === await b.p.evaluate(() => __baoCurrent().page), 'A goes to where B is');
  await a.close(); await b.close();

  a.net.off = true; await a.open(T); await a.mark(0); await a.close(); await a.p.click('#btn-account'); await a.w(300); ok(/No internet/.test(await a.p.textContent('.a-state')), 'no internet: says so, note kept'); await a.done();
  await b.open(T); await b.mark(1); await b.close(); a.net.off = false; await a.sync(); await b.sync();
  ok((await a.meta(T)).notes.length === 5 && (await b.meta(T)).notes.length === 5, 'back online: nothing lost');

  await a.menu(T, 'finish'); await a.p.evaluate(() => [...document.querySelectorAll('#finish button')].at(-1).click()); await a.w(400); await a.sync(); await b.sync();
  ok(await b.p.textContent('#btn-done') === "1 finished", 'finished on A, counted on B');
  await b.menu(T, 'delete'); ok(/stay in your account/.test(b.said.at(-1)), b.said.at(-1)); await b.sync(); await a.sync();
  ok((await a.meta(T)).notes.length === 5 && await a.p.evaluate(t => [...document.querySelectorAll('.card')].some(c => c.textContent.includes(t)), T), 'deleting on B leaves A alone');
  const c = await start(); await c.signIn(); await c.done(); ok(await c.p.textContent('#btn-done') === "1 finished", 'a third phone has the finished shelf without any file');
  await b.add(file); m = await b.meta(T); ok(m.notes.length === 5 && m.finishes.length === 1, 'added again on B: notes back, still finished once');
  await b.menu(T, 'reset'); await b.sync(); await a.sync(); m = await a.meta(T); ok(!m.done.length && !m.progress && !m.finished && m.finishes.length === 1, 'start over reaches A, and the finished count stays');
  await a.p.click('#btn-done'); await a.w(400); await a.p.click('#s-list .open'); await a.w(200); await a.p.evaluate(() => [...document.querySelectorAll('.menu button')].find(b => /Take it off/.test(b.textContent)).click()); await a.w(500); await a.sync(); await b.sync();
  ok(await b.p.evaluate(() => document.querySelector('#btn-done').hidden), 'taken off the finished shelf on both');

  await a.sync(); await b.sync(); const calls = a.net.log.length; await a.sync(); await a.sync(); ok(a.net.log.slice(calls).every(x => x === 'cloudChanges'), 'nothing changed, so nothing is written');
  const n = await c.all(); await c.p.click('#btn-account'); await c.w(300); await c.p.click('[data-u=out]'); await c.w(1200); ok(n > 0 && await c.all() === 0, 'signing out leaves nothing of the account on a phone without the files');
  await a.p.click('#btn-account'); await a.w(300); await a.p.click('[data-u=delete]'); await a.w(2500); ok(await a.p.evaluate(() => document.querySelectorAll('.card').length) === 1 && (await a.meta(T)).notes.length === 5, 'account deleted, the books and notes on this phone stay');
  const d = await start(); await d.signIn(); ok(await d.all() === 0, 'and the account is really empty');
  ok(!errors.length, `no errors on the page ${errors.join(' | ')}`); console.log(`${steps} steps passed`); await browser.close();
})().catch(e => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1); });
