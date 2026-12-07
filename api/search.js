const { proxyList } = require('./_smartplay_catalog');
const { signAppToken, TOKEN_TTL_MS } = require('./_app-token');

const HITS = new Map();
const WINDOW_MS = 60 * 1000;
const LIMIT = 120;

function first(value) {
  return Array.isArray(value) ? value[0] : value;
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

function clientIp(req) {
  const forwarded = String((req.headers && req.headers['x-forwarded-for']) || '').split(',')[0].trim();
  return forwarded || String((req.socket && req.socket.remoteAddress) || '');
}

function allowed(req) {
  const ip = clientIp(req) || 'unknown';
  const now = Date.now();
  const hit = HITS.get(ip);
  if (!hit || hit.reset <= now) {
    if (HITS.size >= 5000) HITS.clear();
    HITS.set(ip, { count: 1, reset: now + WINDOW_MS });
    return true;
  }
  hit.count += 1;
  return hit.count <= LIMIT;
}

function sendToken(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const scope = String(first((req.query || {}).scope) || 'search').trim().toLowerCase();
  if (scope !== 'search') return send(res, 403, { error: 'invalid_scope' });
  if (!allowed(req)) {
    res.setHeader('Retry-After', '60');
    return send(res, 429, { error: 'rate_limited' });
  }
  try {
    return send(res, 200, {
      token: signAppToken('search'),
      token_type: 'v1',
      expires_in: Math.floor(TOKEN_TTL_MS / 1000)
    });
  } catch {
    return send(res, 503, { error: 'app_token_unavailable' });
  }
}

module.exports = function handler(req, res) {
  if (String(first((req.query || {}).action) || '') === 'app-token') return sendToken(req, res);
  req.query = Object.assign({}, req.query || {}, { kind: 'search' });
  return proxyList(req, res);
};
