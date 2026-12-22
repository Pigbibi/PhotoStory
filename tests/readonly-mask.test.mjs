import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.mjs';
import {BROKER_KEYS, brokerSession, maskReadonly, maskText} from '../worker/readonly.mjs';

const ORIGIN = 'https://app.example', SECRET = 'synthetic-readonly-verify-secret-32b';
const b64 = (bytes) => Buffer.from(bytes).toString('base64url');
const now = () => Math.floor(Date.now() / 1000);

async function hmacCookie() {
  const body = b64(JSON.stringify({iss: 'cloud-deploy-kit', role: 'readonly_verify', aud: ORIGIN, iat: now() - 5, exp: now() + 300}));
  const key = await crypto.subtle.importKey('raw', Buffer.from(SECRET), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign']);
  return `__readonly_verify=${body}.${b64(await crypto.subtle.sign('HMAC', key, Buffer.from(body)))}`;
}

const draft = {
  id: 'PRIVATE-kyoto', version: 3, status: 'draft', aspect: '4:5', title: 'PRIVATE title', caption: 'PRIVATE caption\n2024',
  hashtags: '#PRIVATE', reason: 'PRIVATE', translations: {en: {title: 'PRIVATE'}}, travel: {area: 'PRIVATE', lat: 35.01},
  photos: [{id: 'PRIVATE-photo', alt: 'PRIVATE alt', frame: {mode: 'crop', x: 20, y: 80}, takenAt: 'PRIVATE'}],
  strictReviewEvidence: {screens: [{id: 'PRIVATE-photo', flags: ['PRIVATE flag'], place: 'PRIVATE'}]},
  crossReview: {status: 'checked', captionGrounded: false, duplicateIds: ['PRIVATE-kyoto']},
  ownerFeedback: {category: 'other', note: 'PRIVATE note'},
};
function database() {
  const job = {folder: 'PRIVATE/folder', locationHint: 'PRIVATE', selection: {range: '1m', start: 'PRIVATE'}, progress: {phase: 'scanning', total: 4}};
  const published = {username: 'PRIVATE', mediaId: 'PRIVATE', photos: [{id: 'PRIVATE-photo'}], children: [], touched: 5};
  const settings = {folder: 'PRIVATE/folder', reviewMode: 'manual', publishMode: 'manual', start: 'PRIVATE', autoPublishUserId: 'PRIVATE'};
  const reads = [];
  const answer = (sql, args) => ({
    first: async () => {
      reads.push(sql);
      if (/FROM state/.test(sql)) return args[0] === 'automation' ? {value: JSON.stringify(settings), expires: null} : null;
      if (/count/.test(sql)) return {n: 1, posts: 1, photos: 1};
      return null;
    },
    all: async () => {
      if (/FROM drafts/.test(sql)) return {results: [{body: JSON.stringify(draft)}]};
      if (/FROM jobs/.test(sql)) return {results: [{id: 'PRIVATE-job', status: 'running', created: 5, body: JSON.stringify(job)}]};
      if (/FROM publications/.test(sql)) return {results: [{draft_id: 'PRIVATE-kyoto', body: JSON.stringify(published), created: 5}]};
      return {results: []};
    },
    run: async () => { throw new Error('a read-only request wrote to the database'); },
  });
  return {reads, prepare: (sql) => ({...answer(sql, []), bind: (...args) => answer(sql, args)})};
}
const get = async (path, cookie, DB = database()) => worker.fetch(new Request(ORIGIN + path, {headers: {Cookie: cookie}}), {DB, VERIFY_SESSION_SECRET: SECRET});

test('a read-only session never receives private content', async () => {
  const cookie = await hmacCookie();
  for (const path of ['/api/session', '/api/drafts', '/api/history', '/api/jobs', '/api/settings']) {
    const res = await get(path, cookie), text = await res.text();
    assert.equal(res.status, 200, path);
    assert.ok(!text.includes('PRIVATE') && !text.includes('kyoto') && !text.includes('35.01'), path + ': ' + text);
    assert.equal(res.headers.get('Cache-Control'), 'no-store', path);
  }
});

test('masked drafts keep the shape the review desk needs', async () => {
  const [d] = await (await get('/api/drafts', await hmacCookie())).json();
  assert.deepEqual([d.version, d.status, d.aspect, d.title, d.caption], [3, 'draft', '4:5', 'xxxxxxx xxxxx', 'xxxxxxx xxxxxxx\n0000']);
  assert.deepEqual(d.photos[0].frame, {mode: 'crop', x: 20, y: 80});
  assert.equal(d.strictReviewEvidence.screens[0].id, d.photos[0].id, 'ids still match each other');
  assert.deepEqual(d.crossReview.duplicateIds, [d.id]);
  assert.ok(!('translations' in d) && !('travel' in d));
});

test('photos are placeholders and are never looked up', async () => {
  const cookie = await hmacCookie(), DB = database();
  for (const path of ['/api/photos/PRIVATE-photo', '/api/publish/a/b/images/c']) {
    const res = await get(path, cookie, DB);
    assert.equal(res.headers.get('Content-Type'), 'image/svg+xml');
    assert.ok(!(await res.text()).includes('PRIVATE'));
  }
  assert.deepEqual(DB.reads, []);
});

test('routes outside the list are refused', async () => {
  const cookie = await hmacCookie();
  for (const path of ['/api/publish/PRIVATE-kyoto', '/api/export/x', '/api/new-feature', '/api/photos/a/b'])
    assert.equal((await get(path, cookie)).status, 403, path);
});

test('unknown fields and unexpected values are dropped', async () => {
  assert.deepEqual(await maskReadonly({later: 'x', count: 7, nested: {id: 'a'}, status: 'a private sentence', version: 2, ok: true}), {version: 2, ok: true});
  assert.equal(maskText('Kyoto 京都 2024!'), 'xxxxx 字字 0000!');
});

test('deployed broker keys are importable Ed25519 keys', async () => {
  for (const key of Object.values(BROKER_KEYS))
    assert.equal((await crypto.subtle.importKey('raw', Buffer.from(key, 'base64url'), 'Ed25519', false, ['verify'])).type, 'public');
});

test('broker sessions need a listed key, this origin and a short lifetime', async () => {
  const pair = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
  const keys = {k1: b64(await crypto.subtle.exportKey('raw', pair.publicKey))};
  const sign = async (claims = {}, signer = pair.privateKey) => {
    const body = b64(JSON.stringify({iss: 'agentops-broker', role: 'readonly_verify', kid: 'k1', aud: ORIGIN, iat: now(), exp: now() + 300, ...claims}));
    return `ed1.${body}.${b64(await crypto.subtle.sign('Ed25519', signer, Buffer.from(`ed1.${body}`)))}`;
  };
  assert.equal((await brokerSession(await sign(), ORIGIN, keys)).kid, 'k1');
  assert.equal(await brokerSession(await sign(), ORIGIN), null, 'the deployed key did not sign this');
  for (const claims of [{aud: 'https://other.example'}, {kid: 'k2'}, {kid: 'toString'}, {iss: 'cloud-deploy-kit'}, {role: 'owner'}, {exp: now() - 1}, {exp: now() + 400}, {iat: now() + 120}, {iat: '1'}])
    assert.equal(await brokerSession(await sign(claims), ORIGIN, keys), null, JSON.stringify(claims));
  const other = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
  assert.equal(await brokerSession(await sign({}, other.privateKey), ORIGIN, keys), null);
  const token = await sign();
  for (const bad of [token.slice(4), token + '.x', token.replace('ed1.', 'ed2.'), 'ed1..', token.slice(0, -4) + 'AAAA'])
    assert.equal(await brokerSession(bad, ORIGIN, keys), null);
});
