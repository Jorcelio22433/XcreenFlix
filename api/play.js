const { verifyTokenAsync, verifySession } = require('./_security');

const { rateLimitResult, rateKey } = require('./_ratelimit');

function cookieValue(req, name) {
  const raw = String(req.headers.cookie || '');
  for (const part of raw.split(';')) {
    const index = part.indexOf('=');
    if (index >= 0 && part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return '';
}

module.exports = async function handler(req, res) {
  const rawOb = req.query && req.query.ob;
  const ob = String(Array.isArray(rawOb) ? rawOb[0] : rawOb || '');
  if (ob === 'master') return require('./_orblue_master')(req, res);
  if (ob === 'm3u8') return require('./_orblue_m3u8')(req, res);
  if (ob === 'seg') return require('./_orblue_seg')(req, res);
  const method = String(req.method || 'GET').toUpperCase();
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (method !== 'GET' && method !== 'HEAD') {
    res.statusCode = 405;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: 'method_not_allowed' }));
    return;
  }
  const session = verifySession(cookieValue(req, 'xf_sess'), req.headers['user-agent']);
  const raw = req.query && req.query.token;
  const token = Array.isArray(raw) ? raw[0] : raw;
  const rate = await rateLimitResult('play', rateKey(req, session ? session.sid : token), 600, 600);
  if (rate.status !== 'allowed') {
    const unavailable = rate.status === 'unavailable';
    res.statusCode = unavailable ? 503 : 429;
    res.setHeader('Retry-After', unavailable ? '30' : '600');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: unavailable ? 'rate_limit_service_unavailable' : 'rate_limited' }));
    return;
  }
  const payload = await verifyTokenAsync(token, session ? session.sid : '', true);
  if (!payload) {
    res.statusCode = session ? 403 : 401;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: session ? 'invalid_token' : 'missing_session' }));
    return;
  }
  const rawJson = req.query && req.query.json;
  const wantJson = String(Array.isArray(rawJson) ? rawJson[0] : rawJson || '') === '1';
  if (wantJson) {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ url: payload.u }));
    return;
  }
  res.statusCode = 302;
  res.setHeader('Location', payload.u);
  res.end();
};
