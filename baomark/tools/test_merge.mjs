// node tools/test_merge.mjs : two phones, one account
import assert from 'node:assert/strict';
import { merge, mergeInfo, stable, toRecord, toMeta, hash } from '../Web/merge.js';
const book = (o = {}) => toRecord({ id: 'x', type: 'epub', title: 'T', added: 100, opened: 200, readAt: 200, progress: .2, pos: { b: 5, f: 0 }, done: [0], doneV: 2, chapters: 5, ...o });
const note = (id, at, o = {}) => ({ id, at: new Date(at).toISOString(), text: id, color: 'yellow', ...o });
let n = 0;
const both = (a, b, check, first) => { const x = merge(a, b, first), y = merge(b, a, first); assert.equal(stable(x), stable(y), 'same on both phones'); assert.equal(stable(merge(x, b)), stable(x), 'saving twice changes nothing'); check(x); n++; };

both(book({ readAt: 300, progress: .5, done: [0, 1] }), book({ readAt: 400, progress: .4, done: [0, 2] }), r => { assert.equal(r.read.progress, .4); assert.deepEqual(r.read.done, [0, 1, 2]); });
both(book({ readAt: 999, progress: .001, done: [] }), book({ readAt: 300, progress: .6 }), r => assert.equal(r.read.progress, .6), true); // a new phone, book opened before signing in
both(book({ readAt: 500, resetAt: 500, progress: 0, done: [], pos: null }), book({ readAt: 400, progress: .9, done: [0, 1, 2], finished: true, finishedAt: 390, finishes: [390] }), r => { assert.equal(r.read.progress, 0); assert.deepEqual(r.read.done, []); assert.ok(!r.read.finished); assert.deepEqual(r.finishes, [390]); });
both(book({ finished: true, finishedAt: 300, finishes: [300] }), book({ readAt: 500, finished: true, finishedAt: 450, finishes: [450] }), r => { assert.deepEqual(r.finishes, [300, 450]); assert.equal(r.read.finishedAt, 450); });
both(book({ unfin: 400, finished: false, finishes: [] }), book({ finished: true, finishedAt: 300, finishes: [300] }), r => { assert.deepEqual(r.finishes, []); assert.ok(!r.read.finished); });
both(book({ unfin: 400 }), book({ finished: true, finishedAt: 600, finishes: [600] }), r => { assert.deepEqual(r.finishes, [600]); assert.ok(r.read.finished); });
both(book({ notes: [note('a', 1000), note('b', 1000)] }), book({ notes: [note('c', 1000), note('b', 1000, { comment: 'hi', edited: 2000 })] }), r => { assert.deepEqual(r.notes.map(x => x.id), ['a', 'b', 'c']); assert.equal(r.notes[1].comment, 'hi'); });
both(book({ notes: [], cut: { a: 3000 } }), book({ notes: [note('a', 1000)] }), r => assert.equal(r.notes.length, 0));
both(book({ notes: [], cut: { a: 3000 } }), book({ notes: [note('a', 1000, { edited: 4000 })] }), r => assert.equal(r.notes.length, 1)); // changed after it was deleted elsewhere: keep it
both(book({ title: 'New', titleAt: 50 }), book({ title: 'T', readAt: 900 }), r => assert.equal(r.title, 'New'));
both(book({ title: 'Word file', added: 50 }), book({ title: 'T' }), r => assert.equal(r.added, 50));

// back and forth through a phone's own record changes nothing, and nothing private sneaks in
const m = { id: 'x', sum: 's', cover: 'PIC', ownCover: 'PIC', hasCover: true, zoom: 2, type: 'pdf', title: 'T', added: 1, page: 7, mode: 'text', notes: [note('a', 1, { lost: true })], finished: true, finishedAt: 5 };
const r = toRecord(m); assert.ok(!stable(r).includes('PIC')); assert.equal(stable(toRecord(toMeta(m, r))), stable(r)); n++;
assert.equal(toMeta(m, r).cover, 'PIC');
assert.notEqual(hash('ab'), hash('ba'));

// after one phone took over the account's version, it has nothing left to say (or phones would save in turns forever)
for (const mine of [{ added: 500 }, { fileName: 'my copy.epub', author: 'Someone', title: 'Copy' }, { pages: 9, readAt: 900, finished: true, finishedAt: 5 }, { unfin: 900 }, { resetAt: 900 }, { notes: [note('z', 5)] }]) for (const first of [true, false]) {
  const phone = { id: 'y', type: 'epub', title: 'T', added: 100, ...mine }, joined = merge(toRecord(phone), book({ fileName: 'a.epub', author: 'A', finished: true, finishedAt: 300, finishes: [300], notes: [note('a', 1000)] }), first);
  const after = toMeta(phone, joined); assert.equal(stable(toRecord(after)), stable(joined), JSON.stringify(mine)); assert.equal(stable(merge(toRecord(after), joined)), stable(joined));
  assert.equal(after.fileName, mine.fileName || 'a.epub'); assert.equal(after.added, phone.added); n++;
}

// random phones: order of syncing never matters, notes are only lost when somebody deleted them
let seed = 7; const rnd = k => (seed = (seed * 48271) % 2147483647) % k;
for (let i = 0; i < 3000; i++) {
  const make = () => { const ids = 'abcdef'.split('').filter(() => rnd(2)); const cut = {}; for (const c of 'abcdef') if (!ids.includes(c) && !rnd(3)) cut[c] = 1000 + rnd(9); return book({ readAt: rnd(5), resetAt: rnd(6) ? 0 : rnd(3), progress: rnd(10) / 10, done: [0, 1, 2, 3].filter(() => rnd(2)), finished: !rnd(3), finishedAt: rnd(9), finishes: rnd(2) ? [rnd(9)] : [], unfin: rnd(4) ? 0 : rnd(9), title: 'T' + rnd(3), titleAt: rnd(3), notes: ids.map(c => note(c, 1000 + rnd(9), { color: "c" + rnd(3) })), cut }); };
  const a = make(), b = make(), c = make();
  assert.equal(stable(merge(a, b)), stable(merge(b, a)));
  const abc = merge(merge(a, b), c), acb = merge(merge(a, c), b);
  assert.deepEqual(abc.notes, acb.notes); assert.deepEqual(abc.finishes, acb.finishes);
  for (const x of [...a.notes, ...b.notes, ...c.notes]) if (!abc.cut[x.id]) assert.ok(abc.notes.some(y => y.id === x.id));
}
// books written in the app: no chapter disappears unless it was deleted, and both phones end up the same
for (let i = 0; i < 3000; i++) {
  const make = () => { const ids = 'abcdef'.split('').filter(() => rnd(4)).sort(() => rnd(3) - 1), cut = {}; for (const c of 'abcdef') if (!ids.includes(c) && rnd(2)) cut[c] = rnd(9); return { v: 1, title: 'T' + rnd(3), titleAt: rnd(3), author: '', paint: 1, added: 1 + rnd(3), coverAt: rnd(3), orderAt: rnd(4), cut, chapters: ids.map(id => ({ id, at: rnd(9) })) }; };
  const a = make(), b = make(), x = mergeInfo(a, b);
  assert.equal(stable(x), stable(mergeInfo(b, a))); assert.equal(stable(mergeInfo(x, a)), stable(x)); assert.equal(stable(mergeInfo(x, b)), stable(x));
  const ids = x.chapters.map(c => c.id); assert.equal(new Set(ids).size, ids.length);
  for (const c of [...a.chapters, ...b.chapters]) if (!(c.id in a.cut) && !(c.id in b.cut)) assert.ok(ids.includes(c.id));
}
console.log(`${n} situations and 6000 random ones: ok`);
