// Nobody can see or change someone else's books. Run with Firebase's test servers:
//   cd firebase && npx firebase-tools emulators:exec --project demo-bookbao "node ../tools/test_rules.mjs"
import assert from 'node:assert/strict';
import { person, put, get, changes, drop } from './cloud.mjs';
const a = await person(`a${Date.now()}@example.com`), b = await person(`b${Date.now()}@example.com`), K = 'a'.repeat(64);
let n = 0; const is = (got, want, what) => { assert.equal(got, want, what); n++; };
is((await put(a, a.uid, K, '{"x":1}')).status, 200, 'save my own');
is((await get(a, a.uid, K)).status, 200, 'read my own');
is((await changes(a, a.uid)).status, 200, 'list my own');
for (const [who, name] of [[b, 'another reader'], [null, 'someone not signed in']]) {
  is((await get(who, a.uid, K)).status, 403, `${name} reads mine`);
  is((await changes(who, a.uid)).status, 403, `${name} lists mine`);
  is((await put(who, a.uid, 'b'.repeat(64), '{}')).status, 403, `${name} adds to mine`);
  is((await put(who, a.uid, K, '{}', (await (await get(a, a.uid, K)).json()).updateTime)).status, 403, `${name} changes mine`);
  is((await drop(who, a.uid, K)).status, 403, `${name} deletes mine`);
}
const W = 'c-0f8fad5b-d9cb-469f-a165-70867728950e_7c9e6679-7425-40de-944b-e07fc1f90ae7';
is((await put(a, a.uid, W, '{}')).status, 200, 'save my own chapter');
is((await get(b, a.uid, W)).status, 403, 'another reader reads my chapter');
is((await put(a, a.uid, 'not-a-fingerprint', '{}')).status, 403, 'odd names');
is((await put(a, a.uid, 'c'.repeat(64), '{}', '', { more: { stringValue: 'x' } })).status, 403, 'extra fields');
is((await put(a, a.uid, 'c'.repeat(64), 'x'.repeat(960000))).status, 403, 'far too big');
is((await put(a, a.uid, K, '{"x":2}')).status !== 200, true, 'saving over something newer');
is((await drop(a, a.uid, K)).status, 200, 'delete my own');
is((await get(a, a.uid, K)).status, 404, 'gone');
console.log(`${n} privacy checks: ok`);
