// Talks to Firebase's test servers the way App/Account.swift talks to the real ones. Only for tests.
const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1', PROJECT = 'demo-baomark', DOCS = `projects/${PROJECT}/databases/(default)/documents`, STORE = 'http://127.0.0.1:8080/v1';
const post = async (url, body, token) => { const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => null) }; };
export async function person(email, by = 'google') {
  const { body } = await post(`${AUTH}/accounts:signInWithIdp?key=x`, { postBody: `id_token=${encodeURIComponent(JSON.stringify({ sub: email, email, email_verified: true }))}&providerId=${by}.com`, requestUri: 'http://localhost', returnSecureToken: true });
  return { email: body.email, uid: body.localId, token: body.idToken };
}
const read = d => ({ key: d.name.split('/').pop(), data: d.fields.data.stringValue, at: d.fields.at.timestampValue, rev: d.updateTime });
export const put = (me, uid, key, data, rev, extra = {}) => post(`${STORE}/${DOCS}:commit`, { writes: [{ update: { name: `${DOCS}/readers/${uid}/books/${key}`, fields: { data: { stringValue: data }, ...extra } }, updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }], currentDocument: rev ? { updateTime: rev } : { exists: false } }] }, me?.token);
export const get = (me, uid, key) => fetch(`${STORE}/${DOCS}/readers/${uid}/books/${key}`, { headers: me ? { Authorization: `Bearer ${me.token}` } : {} });
export const changes = (me, uid, since) => post(`${STORE}/${DOCS}/readers/${uid}:runQuery`, { structuredQuery: { from: [{ collectionId: 'books' }], ...(since && { where: { fieldFilter: { field: { fieldPath: 'at' }, op: 'GREATER_THAN', value: { timestampValue: since } } } }), orderBy: [{ field: { fieldPath: 'at' } }], limit: 300 } }, me?.token);
export const drop = (me, uid, key) => fetch(`${STORE}/${DOCS}/readers/${uid}/books/${key}`, { method: 'DELETE', headers: me ? { Authorization: `Bearer ${me.token}` } : {} });
// one phone. net.off = no internet; log = what was asked
export function phone(email) {
  let me = null; const net = { off: false, log: [] };
  const call = async (name, a = {}) => {
    net.log.push(name);
    if (name === 'account') return { possible: true, google: true, email: me?.email || '', with: me?.with };
    if (net.off) throw new Error('offline');
    if (name === 'signIn') { me = await person(net.email || email, a.with); me.with = a.with; return { email: me.email, with: a.with }; }
    if (name === 'signOut') { me = null; return {}; }
    if (name === 'cloudChanges') { const r = await changes(me, me.uid, a.since && new Date(Date.parse(a.since) - 120000).toISOString()); if (r.status !== 200) throw new Error(JSON.stringify(r.body)); return { docs: r.body.filter(x => x.document).map(x => read(x.document)) }; }
    if (name === 'cloudGet') { const r = await get(me, me.uid, a.key); return r.status === 404 ? null : read(await r.json()); }
    if (name === 'cloudDrop') { await drop(me, me.uid, a.key); return {}; }
    if (name === 'cloudPut') { const r = await put(me, me.uid, a.key, a.data, a.rev); if (r.status === 200) return { rev: r.body.writeResults[0].updateTime }; if ([400, 404, 409].includes(r.status) && /PRECONDITION|NOT_FOUND|ALREADY|ABORTED/.test(JSON.stringify(r.body))) return { conflict: true }; throw new Error(JSON.stringify(r.body)); }
    if (name === 'deleteAccount') { for (const d of (await changes(me, me.uid)).body.filter(x => x.document)) await drop(me, me.uid, read(d.document).key); await post(`${AUTH}/accounts:delete?key=x`, { idToken: me.token }); me = null; return {}; }
  };
  return { call, net };
}
