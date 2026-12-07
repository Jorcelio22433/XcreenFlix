const assert = require('assert');
const dns = require('dns').promises;
const originalLookup = dns.lookup;
// Keep this test deterministic and independent of external DNS/network access.
dns.lookup = async () => [{ address: '93.184.216.34', family: 4 }];
process.env.XF_PLAY_SECRET = 'p'.repeat(64);
process.env.XF_SESSION_SECRET = 's'.repeat(64);
process.env.XF_EMBED_SECRET = 'e'.repeat(64);
process.env.XF_ADMIN_KEY = 'a'.repeat(64);
process.env.XF_ADMIN_EMAIL = 'admin@example.com';
process.env.FIREBASE_WEB_API_KEY = 'test-web-api-key';
process.env.FIREBASE_DB_URL = 'https://security-rate.test';
const adminAuthPath = require.resolve('../api/_firebase-admin-auth');
require.cache[adminAuthPath] = {
  id: adminAuthPath, filename: adminAuthPath, loaded: true,
  exports: { getFirebaseAdminAccessToken: async () => 'security-test-token' }
};
const rateRows = new Map();
const originalFetch = global.fetch;
global.fetch = async (url, options = {}) => {
  if (String(url) === 'https://oauth2.googleapis.com/token') {
  }
  if (String(url).includes('/xf_rate/')) {
    const key = String(url).split('?')[0];
    const row = rateRows.get(key) || { value: 0, version: 0 };
    if (!options.method) return { ok: true, status: 200, headers: new Map([['etag', `\"v${row.version}\"`]]), json: async () => row.value };
    if (options.method === 'DELETE') return { ok: true, status: 200, headers: new Map(), json: async () => null };
    if (options.headers['If-Match'] !== `\"v${row.version}\"`) return { ok: false, status: 412, headers: new Map(), json: async () => ({}) };
    row.value = JSON.parse(options.body); row.version += 1; rateRows.set(key, row);
    return { ok: true, status: 200, headers: new Map(), json: async () => row.value };
  }
  return { ok: false, status: 404, headers: new Map(), json: async () => ({}) };
};
const fakeRateFetch = global.fetch;
const security = require('../api/_security');
const play = require('../api/play');
process.env.XF_ALLOWED_EMBED_DOMAINS = 'example.com';
const embed = require('../api/_embed');
const sources = require('../api/sources');
const { normalizeSlug } = require('../api/_smartplay');

function response() {
  return { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(body) { this.body = body; } };
}
function req(cookie, ua = 'test-browser') {
  return { method: 'GET', headers: { cookie: cookie || '', 'user-agent': ua, 'x-forwarded-for': '203.0.113.10' }, query: {} };
}
function cookie(session) { return `xf_sess=${session}`; }

(async () => {
  assert.strictEqual(normalizeSlug('sample-title-2'), 'sample-title-2', 'slug válido é normalizado');
  assert.strictEqual(normalizeSlug('../etc/passwd'), '', 'slug com path traversal é rejeitado');
  assert.strictEqual(normalizeSlug('a/b'), '', 'slug com barra é rejeitado');
  assert.strictEqual(normalizeSlug('-inicio'), '', 'slug com hífen inicial é rejeitado');

  const uaHash = require('crypto').createHash('sha256').update('test-browser').digest('hex').slice(0, 24);
  const s1 = security.signSession({ sid: '1'.repeat(64), ua: uaHash }, 1800000);
  const s1Payload = security.verifySession(s1);
  assert(s1Payload && s1Payload.sid === '1'.repeat(64), 'sessão válida');

  const token = security.signToken('https://example.com/video.mp4', s1Payload.sid, 300000);
  assert(security.verifyToken(token, s1Payload.sid), 'token válido na sessão correta');
  assert.strictEqual(security.verifyToken(token, '2'.repeat(64)), null, 'token copiado para outra sessão rejeitado');
  assert.strictEqual(security.verifyToken(token.slice(0, -1) + (token.endsWith('a') ? 'b' : 'a'), s1Payload.sid), null, 'token adulterado rejeitado');
  assert.strictEqual(security.verifyToken(token, null), null, 'token sem sessão rejeitado');
  const oldNow = Date.now;
  Date.now = () => oldNow() + 6 * 60 * 1000;
  assert.strictEqual(security.verifyToken(token, s1Payload.sid), null, 'token expirado rejeitado');
  Date.now = oldNow;
  assert.throws(() => security.signToken('http://insecure.example/video.mp4', s1Payload.sid), /invalid_source_url/);

  const externalToken = security.signToken('https://example.com/video.mp4', s1Payload.sid, 300000, true);
  assert(security.verifyToken(externalToken, '', true), 'token externo válido sem sessão');
  assert.strictEqual(security.verifyToken(externalToken, '', false), null, 'token externo rejeitado sem autorização explícita');

  const externalRes = response();
  const externalReq = req('', 'test-browser');
  externalReq.query.token = externalToken;
  await play(externalReq, externalRes);
  assert.strictEqual(externalRes.statusCode, 302, 'reprodução externa válida redireciona sem cookie');
  assert.strictEqual(externalRes.headers['Location'], 'https://example.com/video.mp4');

  let res = response();
  await play(req('', 'test-browser'), res);
  assert.strictEqual(res.statusCode, 401, 'pedido sem cookie rejeitado');

  res = response();
  const validReq = req(cookie(s1), 'test-browser');
  validReq.query.token = token;
  await play(validReq, res);
  assert.strictEqual(res.statusCode, 302, 'reprodução válida redireciona');
  assert.strictEqual(res.headers['Location'], 'https://example.com/video.mp4');

  res = response();
  const legacyAdminReq = req('', 'test-browser');
  legacyAdminReq.query = { action: 'embed-url', domain: 'example.com', id: 'sample' };
  legacyAdminReq.headers['x-embed-key'] = 'a'.repeat(64);
  await sources(legacyAdminReq, res);
  assert.strictEqual(res.statusCode, 403, 'a chave legada não concede acesso administrativo');

  const oldFetch = global.fetch;
  global.fetch = async (url, options = {}) => String(url).includes('/xf_rate/') ? fakeRateFetch(url, options) : ({ ok: true, json: async () => ({ users: [{ localId: 'admin-uid', email: 'admin@example.com', emailVerified: false }] }) });
  res = response();
  const unverifiedAdminReq = req('', 'test-browser');
  unverifiedAdminReq.query = { action: 'admin-check' };
  unverifiedAdminReq.headers.authorization = 'Bearer test-id-token';
  await sources(unverifiedAdminReq, res);
  assert.strictEqual(res.statusCode, 403, 'email administrativo não verificado é rejeitado');

  global.fetch = async (url, options = {}) => String(url).includes('/xf_rate/') ? fakeRateFetch(url, options) : ({ ok: true, json: async () => ({ users: [{ localId: 'admin-uid', email: 'admin@example.com', emailVerified: true }] }) });
  res = response();
  const verifiedAdminReq = req('', 'test-browser');
  verifiedAdminReq.query = { action: 'admin-check' };
  verifiedAdminReq.headers.authorization = 'Bearer test-id-token';
  await sources(verifiedAdminReq, res);
  assert.strictEqual(res.statusCode, 200, 'admin com email verificado é aceite');

  global.fetch = async (url, options = {}) => String(url).includes('/xf_rate/') ? fakeRateFetch(url, options) : ({ ok: true, json: async () => ({ users: [{ localId: 'disabled-uid', email: 'admin@example.com', emailVerified: true, disabled: true }] }) });
  res = response();
  const disabledAdminReq = req('', 'test-browser');
  disabledAdminReq.query = { action: 'admin-check' };
  disabledAdminReq.headers.authorization = 'Bearer test-id-token';
  await sources(disabledAdminReq, res);
  assert.strictEqual(res.statusCode, 403, 'conta administrativa desativada é rejeitada');
  global.fetch = oldFetch;

  res = response();
  const logoutReq = req('', 'test-browser');
  logoutReq.method = 'POST';
  logoutReq.query = { action: 'logout' };
  await sources(logoutReq, res);
  assert.strictEqual(res.statusCode, 200, 'logout da sessão anónima responde com sucesso');
  assert(/Max-Age=0/.test(res.headers['Set-Cookie'] || ''), 'logout remove o cookie xf_sess');

  res = response();
  const otherUa = req(cookie(s1), 'other-browser');
  otherUa.query.token = token;
  await play(otherUa, res);
  assert.strictEqual(res.statusCode, 401, 'sessão com User-Agent diferente rejeitada');

  const embedToken = embed.signEmbed({ k: 'filmes', s: 'sample', d: 'example.com' }, 300000);
  const originReq = { method: 'GET', headers: { origin: 'https://evil.example', referer: 'https://evil.example/page', 'user-agent': 'test-browser' }, query: { embed: embedToken, ref: 'https://example.com/' }, socket: {} };
  const originRes = response();
  await sources(originReq, originRes);
  assert.strictEqual(originRes.statusCode, 403, 'origem não autorizada não é contornada por ref falsificado');
  dns.lookup = originalLookup;
  global.fetch = originalFetch;
  console.log('security tests: PASS');
})().catch(error => { dns.lookup = originalLookup; console.error(error); process.exitCode = 1; });
