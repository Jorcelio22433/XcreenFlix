const crypto = require('crypto');

const APP_ID = 'com.xcreeenflix';
const CERT = 'fbe5b01fb66869fe253a0f8c88576de0dacc19ca23b967bb286826da930c0a79';
const TOKEN_VERSION = 'v1';
const TOKEN_TTL_MS = 15 * 60 * 1000;
const MAX_TOKEN_LENGTH = 512;

function secret() {
  const value = String(process.env.XF_APP_TOKEN_SECRET || '');
  return value.length >= 32 ? Buffer.from(value, 'utf8') : null;
}

function first(value) {
  return Array.isArray(value) ? value[0] : value;
}

function lower(value) {
  return String(value || '').trim().toLowerCase();
}

function cleanScope(value) {
  const scope = lower(value).replace(/[^a-z0-9_-]/g, '').slice(0, 40);
  return scope || 'all';
}

function requestUrl(req) {
  try {
    return new URL(String(req.url || '/'), 'https://xcreenflix.vercel.app');
  } catch {
    return new URL('https://xcreenflix.vercel.app/');
  }
}

function requestScope(req) {
  const url = requestUrl(req);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const query = req.query || {};
  if (path === '/api/home') return 'home';
  if (path === '/api/details') return 'details';
  if (path === '/api/episodes') return 'episodes';
  if (path === '/api/search') return 'search';
  if (path === '/api/genres') return 'genres';
  if (path === '/api/person') return 'person';
  if (path === '/api/map') return 'map';
  if (path === '/api/cast') return 'cast';
  if (path === '/api/sources' && lower(first(query.action) || url.searchParams.get('action')) === 'stream-sign') return 'stream';
  if (path !== '/api/list') return '';

  const kind = lower(first(query.kind) || url.searchParams.get('kind'));
  if (kind === 'search' || query.q !== undefined || url.searchParams.has('q')) return 'search';
  if (kind === 'episodes') return 'episodes';
  const type = lower(first(query.type) || url.searchParams.get('type'));
  if (type) return 'list-' + cleanScope(type);
  const kinds = lower(first(query.kinds) || url.searchParams.get('kinds'));
  if (kinds && !kinds.includes(',')) return 'list-' + cleanScope(kinds);
  return 'list-all';
}

function signature(payload, key) {
  return crypto.createHmac('sha256', key).update(payload).digest('hex');
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left || ''), 'utf8');
  const b = Buffer.from(String(right || ''), 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function signAppToken(scope, ttlMs = TOKEN_TTL_MS) {
  const key = secret();
  if (!key) throw new Error('XF_APP_TOKEN_SECRET is missing or weak');
  const name = cleanScope(scope);
  const expiry = Math.floor((Date.now() + Math.min(TOKEN_TTL_MS, Math.max(30 * 1000, Number(ttlMs) || TOKEN_TTL_MS))) / 1000);
  const payload = `${TOKEN_VERSION}|${expiry}|${name}|${APP_ID}|${CERT}`;
  return payload + '|' + signature(payload, key);
}

function verifyAppToken(token, expectedScope) {
  const key = secret();
  if (!key || typeof token !== 'string' || token.length > MAX_TOKEN_LENGTH) return null;
  const parts = token.split('|');
  if (parts.length !== 6) return null;
  const [version, rawExpiry, scope, appId, cert, received] = parts;
  if (version !== TOKEN_VERSION || appId !== APP_ID || cert !== CERT) return null;
  if (!/^\d{10,13}$/.test(rawExpiry) || !/^[a-z0-9_-]{1,40}$/.test(scope)) return null;
  const expiry = Number(rawExpiry) * 1000;
  const now = Date.now();
  if (!Number.isFinite(expiry) || expiry <= now || expiry - now > TOKEN_TTL_MS + 60 * 1000) return null;
  if (expectedScope && scope !== expectedScope) return null;
  const expected = signature(parts.slice(0, 5).join('|'), key);
  if (!safeEqual(received, expected)) return null;
  return { scope, expiry };
}

function send(res, status, body) {
  if (typeof res.status === 'function') {
    res.status(status).json(body);
  } else {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(body));
  }
}

function requireAppToken(req, res) {
  const scope = requestScope(req);
  if (!scope) return true;
  const query = req.query || {};
  const token = first(req.headers && (req.headers['x-xf-app-token'] || req.headers['x-app-token'])) ||
    first(query.app_token) || first(query.token);
  if (verifyAppToken(token, scope)) return true;
  res.setHeader('Cache-Control', 'no-store');
  send(res, 401, {
    error: 'app_token_required',
    message: 'Token do app necessário para acessar este conteúdo.',
    scope
  });
  return false;
}

module.exports = { APP_ID, CERT, TOKEN_TTL_MS, requestScope, signAppToken, verifyAppToken, requireAppToken };
