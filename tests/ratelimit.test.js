const assert = require('assert');
const crypto = require('crypto');
process.env.FIREBASE_DB_URL = 'https://rate.test';
let tokenCalls = 0;
const adminAuthPath = require.resolve('../api/_firebase-admin-auth');
require.cache[adminAuthPath] = {
  id: adminAuthPath, filename: adminAuthPath, loaded: true,
  exports: { getFirebaseAdminAccessToken: async () => { tokenCalls += 1; return 'test-oauth-access-token'; } }
};
const state = new Map();
const originalFetch = global.fetch;
global.fetch = async (url, options = {}) => {
  const key = String(url).split('?')[0];
  const row = state.get(key) || { value: 0, version: 0 };
  if (!options.method) {
    await new Promise(resolve => setImmediate(resolve));
    return { ok: true, status: 200, headers: new Map([['etag', `"v${row.version}"`]]), json: async () => row.value };
  }
  if (options.method === 'DELETE') return { ok: true, status: 200, headers: new Map(), json: async () => null };
  const match = String(options.headers['If-Match'] || '');
  if (match !== `"v${row.version}"` && !(match === 'null_etag' && row.version === 0)) {
    return { ok: false, status: 412, headers: new Map(), json: async () => ({}) };
  }
  row.value = JSON.parse(options.body);
  row.version += 1;
  state.set(key, row);
  return { ok: true, status: 200, headers: new Map(), json: async () => row.value };
};
const { rateLimit, rateLimitResult } = require('../api/_ratelimit');
(async () => {
  const results = await Promise.all(Array.from({ length: 10 }, () => rateLimit('src', 'concurrent-session', 10, 600)));
  assert(results.every(Boolean), 'os pedidos concorrentes dentro do limite passam');
  const extra = await rateLimit('src', 'concurrent-session', 10, 600);
  assert.strictEqual(extra, false, 'o pedido acima do limite é rejeitado');
  const stored = [...state.values()][0];
  assert.strictEqual(stored.value, 10, 'o contador persistente não perde incrementos');
  assert(tokenCalls >= 1, 'o rate limiter utiliza o provedor central de autenticação Firebase');
  const urls = [];
  global.fetch = async (url, options = {}) => { urls.push(String(url)); return { ok: false, status: 500, headers: new Map(), json: async () => ({}) }; };
  const degraded = await rateLimit('play', 'fallback-session', 100, 600);
  assert.strictEqual(degraded, false, 'falha do Firebase bloqueia em vez de criar quota local por instância');
  const unavailable = await rateLimitResult('play', 'fallback-session', 100, 600);
  assert.strictEqual(unavailable.status, 'unavailable', 'falha distribuída é distinguida de limite excedido');
  assert(urls.every(url => !url.includes('auth=') && !url.includes('access_token=')), 'credenciais não aparecem nas URLs');
  let permissionCalls = 0;
  global.fetch = async () => { permissionCalls += 1; return { ok: false, status: 403, headers: new Map(), json: async () => ({}) }; };
  const denied = await rateLimitResult('play', 'permission-denied', 100, 600);
  assert.strictEqual(denied.status, 'unavailable', 'permissão negada falha fechada');
  assert.strictEqual(permissionCalls, 1, 'erro 403 não é repetido inutilmente');
  global.fetch = originalFetch;
  console.log('distributed rate-limit + fail-closed + centralized-auth tests: PASS');
})().catch(error => { global.fetch = originalFetch; console.error(error); process.exitCode = 1; });
