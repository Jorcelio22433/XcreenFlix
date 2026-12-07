const crypto = require('node:crypto');

const BASE = 'https://up.edgecore.sbs/';
const PKG = 'com.cineverse.app';
const SECRET = '6656b5ebc5d1326b876a4a66c3985e5cc553ebdc62d3666a';
const CERT = 'D2:96:6C:8B:A9:57:1B:DE:38:52:B6:E9:1D:CA:2F:86:23:65:5D:55:B7:40:B5:58:E4:03:69:C8:1D:A1:46:3E';
const UA = 'okhttp/4.12.0';
const ENC = ['feed', 'shots', 'catalog', 'playback', 'search', 'users'];
const HTML_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const MARKER = '<script type="text/template" id="sr-tpl"';
const MASK = Buffer.from('v3xK_cineverse_oraculo_2026');
const RAW = Buffer.from('yX1knb7GT3ozCIjxVeKxvhfGccvvfStOqoOe1ffExG8=', 'base64');
const OKEY = Buffer.from(RAW.map((b, i) => b ^ MASK[i % MASK.length]));

const CONFIG_HOSTS = ['edgeauth.sbs'];
const CONFIG_TTL = 5 * 60 * 1000;
const CONFIG_CACHE = new Map();
const TOKEN_MAX = 4096;
const RELAY = String(process.env.XF_ORBLUE_RELAY || '').trim().replace(/\/+$/, '');

async function xfetch(url, opts) {
  if (!RELAY || !/^https:\/\/up\.edgecore\.sbs\//i.test(String(url))) return fetch(url, opts);
  const headers = {};
  for (const [key, value] of Object.entries((opts && opts.headers) || {})) {
    if (typeof value === 'string') headers[key] = value;
  }
  const body = opts && opts.body !== undefined && opts.body !== null ? String(opts.body) : '';
  const relayed = await fetch(RELAY, {
    method: 'POST',
    headers: { 'content-type': 'application/json; charset=utf-8', 'x-xf-relay': '1' },
    body: JSON.stringify({
      url: String(url),
      method: String((opts && opts.method) || 'GET').toUpperCase(),
      headers,
      body
    }),
    signal: opts && opts.signal
  });
  const buffer = Buffer.from(await relayed.arrayBuffer());
  return new Response(buffer, {
    status: relayed.status,
    headers: {
      'content-type': relayed.headers.get('content-type') || 'application/json; charset=utf-8',
      'etag': relayed.headers.get('etag') || ''
    }
  });
}

function appToken() {
  const ts = String(Date.now());
  const msg = CERT + ':' + PKG + ':' + ts + ':' + SECRET;
  const h = crypto.createHmac('sha256', SECRET).update(msg).digest('hex');
  return ts + '.' + h;
}

function baseHeaders() {
  return {
    'X-App-Token': appToken(),
    'X-Package-Name': PKG,
    'X-Device-Type': 'android',
    'User-Agent': UA,
    'Accept': 'application/json'
  };
}

async function handshake() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const cpub = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  const h = baseHeaders();
  h['Content-Type'] = 'application/json; charset=utf-8';
  const r = await xfetch(BASE + 'auth/handshake', {
    method: 'POST',
    headers: h,
    body: JSON.stringify({ clientPub: cpub }),
    signal: AbortSignal.timeout(15000)
  });
  const j = await r.json();
  const data = j && j.data;
  if (!data || !data.serverPub || !data.salt || !data.sessionId) throw new Error('handshake invalido');
  const serverPub = crypto.createPublicKey({ key: Buffer.from(data.serverPub, 'base64'), format: 'der', type: 'spki' });
  const shared = crypto.diffieHellman({ privateKey, publicKey: serverPub });
  const key = Buffer.from(crypto.hkdfSync('sha256', shared, Buffer.from(data.salt, 'base64'), Buffer.from('cineverse-enc-v1'), 32));
  return { sid: data.sessionId, key };
}

function decryptApi(sess, text) {
  const blob = Buffer.from(JSON.parse(text).d, 'base64');
  const iv = blob.subarray(1, 13);
  const tag = blob.subarray(13, 29);
  const ct = blob.subarray(29);
  const d = crypto.createDecipheriv('aes-256-gcm', sess.key, iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(ct), d.final()]).toString('utf8');
}

function isEnc(path) {
  const s = String(path || '').replace(/^\//, '');
  return ENC.some(x => s === x || s.startsWith(x + '/') || s.startsWith(x + '?'));
}

async function apiCall(sess, method, path, body) {
  const h = baseHeaders();
  if (sess && isEnc(path)) {
    h['X-CV-Session'] = sess.sid;
    h['X-CV-Enc'] = '1';
  }
  let payload;
  if (body !== undefined) {
    h['Content-Type'] = 'application/json; charset=utf-8';
    payload = JSON.stringify(body);
  }
  const r = await xfetch(BASE + path, { method, headers: h, body: payload, signal: AbortSignal.timeout(20000) });
  const text = await r.text();
  let out = text;
  if (text.trimStart().startsWith('{') && text.includes('"d"') && sess) {
    try { out = decryptApi(sess, text); } catch (e) {}
  }
  let js;
  try { js = JSON.parse(out); } catch (e) { js = out; }
  return { status: r.status, body: js };
}

function validConfigUrl(value) {
  let url;
  try { url = new URL(String(value || '')); } catch { return false; }
  if (url.protocol !== 'https:' || url.username || url.password) return false;
  const host = url.hostname.toLowerCase();
  return CONFIG_HOSTS.some(h => host === h || host.endsWith('.' + h));
}

async function fetchBytes(url, opts = {}) {
  const limit = Number(opts.limit) || 64 * 1024 * 1024;
  const r = await fetch(url, {
    headers: { 'User-Agent': HTML_UA, 'Accept-Encoding': 'identity' },
    signal: AbortSignal.timeout(Number(opts.timeout) || 30000)
  });
  if (!r.ok) throw new Error('fetch ' + r.status);
  if (opts.validateHost && !validConfigUrl(r.url)) throw new Error('redirect invalido');
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > limit) throw new Error('resposta grande');
  return buf;
}

function oracleDecrypt(buf) {
  const m = buf.indexOf(MARKER);
  if (m < 0) throw new Error('sr-tpl ausente');
  const gt = buf.indexOf(0x3e, m);
  const hdr = buf.subarray(m, gt).toString('latin1');
  const di = /data-i="([^"]+)"/.exec(hdr);
  if (!di) throw new Error('data-i ausente');
  const body = buf.subarray(gt + 1);
  let ct;
  if (hdr.includes('data-e="b64"')) {
    const end = body.indexOf(0x3c);
    ct = Buffer.from(body.subarray(0, end < 0 ? body.length : end).toString('latin1'), 'base64');
  } else {
    const dl = /data-l="(\d+)"/.exec(hdr);
    if (!dl) throw new Error('data-l ausente');
    ct = body.subarray(0, Number(dl[1]));
  }
  const iv = Buffer.from(di[1], 'base64url');
  const data = ct.subarray(0, ct.length - 16);
  const tag = ct.subarray(ct.length - 16);
  const d = crypto.createDecipheriv('aes-256-gcm', OKEY, iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(data), d.final()]);
}

async function fetchConfig(url) {
  if (!validConfigUrl(url)) throw new Error('config invalida');
  const now = Date.now();
  const hit = CONFIG_CACHE.get(url);
  if (hit && hit.exp > now) return hit.value;
  const txt = (await fetchBytes(url, { limit: 16 * 1024 * 1024, validateHost: true })).toString('utf8').trim();
  const cfg = JSON.parse(txt);
  const value = { cfg, res: cfg.results || [] };
  CONFIG_CACHE.set(url, { exp: now + CONFIG_TTL, value });
  if (CONFIG_CACHE.size > 200) {
    const first = CONFIG_CACHE.keys().next().value;
    CONFIG_CACHE.delete(first);
  }
  return value;
}

function tokenKey() {
  const raw = String(process.env.XF_PLAY_SECRET || process.env.XF_APP_TOKEN_SECRET || '');
  if (raw.length < 32) throw new Error('orblue_secret_missing');
  return Buffer.from(raw, 'utf8');
}

function tokenEncode(payload) {
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

function signToken(payload) {
  const body = tokenEncode(payload);
  const sig = crypto.createHmac('sha256', tokenKey()).update(body).digest('base64url');
  return body + '.' + sig;
}

function verifyToken(token) {
  if (typeof token !== 'string' || !token || token.length > TOKEN_MAX) return null;
  const dot = token.indexOf('.');
  if (dot <= 0 || dot === token.length - 1) return null;
  let key;
  try { key = tokenKey(); } catch { return null; }
  const body = token.slice(0, dot);
  const received = Buffer.from(token.slice(dot + 1), 'utf8');
  const expected = Buffer.from(crypto.createHmac('sha256', key).update(body).digest('base64url'), 'utf8');
  if (received.length !== expected.length || !crypto.timingSafeEqual(received, expected)) return null;
  let payload;
  try { payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')); } catch { return null; }
  if (!payload) return null;
  if (payload.seg === 1) {
    let segUrl;
    try { segUrl = new URL(String(payload.u || '')); } catch { return null; }
    if (segUrl.protocol !== 'https:') return null;
  } else if (!validConfigUrl(payload.u)) {
    return null;
  }
  if (!Number.isFinite(Number(payload.exp)) || Date.now() > Number(payload.exp)) return null;
  return payload;
}

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,HEAD,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Range,Content-Type,Accept');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Length,Content-Range,Accept-Ranges');
}

function query(req) {
  return new URL(req.url || '/', 'http://local').searchParams;
}

function sendJson(res, obj, status) {
  const b = Buffer.from(JSON.stringify(obj));
  cors(res);
  res.statusCode = status || 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Length', b.length);
  res.setHeader('Cache-Control', 'no-store');
  res.end(b);
}

async function write(res, buf) {
  if (res.destroyed) throw new Error('cliente saiu');
  if (!res.write(buf)) await new Promise(r => res.once('drain', r));
}

module.exports = {
  appToken,
  baseHeaders,
  handshake,
  apiCall,
  fetchBytes,
  oracleDecrypt,
  fetchConfig,
  validConfigUrl,
  signToken,
  verifyToken,
  cors,
  query,
  sendJson,
  write
};
