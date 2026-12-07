const crypto = require('crypto');
const net = require('net');
const dns = require('dns').promises;
const SOURCE_HOSTS = String(process.env.XF_ALLOWED_SOURCE_HOSTS || '').split(',').map(v => v.trim().toLowerCase()).filter(Boolean);

/* URLs internas que o próprio site assina e serve (ex.: proxy Orblue). */
function internalSourceUrl(value) {
  const s = String(value || '');
  return (s.startsWith('/api/orblue_') || s.startsWith('/api/play?ob=')) && !s.startsWith('//') && !/[\r\n]/.test(s);
}

const TOKEN_VERSION = 3;
const PLAY_TTL_MS = 5 * 60 * 1000;
const MAX_TOKEN_LENGTH = 4096;

function secret(name) {
  const value = String(process.env[name] || '');
  return value.length >= 32 ? Buffer.from(value, 'utf8') : null;
}

function encode(value) {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
}

function decode(value) {
  if (typeof value !== 'string' || value.length > MAX_TOKEN_LENGTH) return null;
  try {
    const raw = Buffer.from(value, 'base64url');
    if (!raw.length || raw.length > 3072) return null;
    return JSON.parse(raw.toString('utf8'));
  } catch {
    return null;
  }
}

function sign(payload, key) {
  return crypto.createHmac('sha256', key).update(payload).digest('base64url');
}

function signSession(payload, ttlMs) {
  const key = secret('XF_SESSION_SECRET');
  if (!key) throw new Error('XF_SESSION_SECRET is missing or weak');
  const body = encode({ ...payload, v: TOKEN_VERSION, ty: 'session', e: Date.now() + ttlMs });
  return body + '.' + sign(body, key);
}

function verifySession(token, userAgent) {
  const key = secret('XF_SESSION_SECRET');
  if (!key || typeof token !== 'string' || token.length > MAX_TOKEN_LENGTH) return null;
  const index = token.indexOf('.');
  if (index <= 0 || index === token.length - 1) return null;
  const body = token.slice(0, index);
  const received = Buffer.from(token.slice(index + 1), 'utf8');
  const expected = Buffer.from(sign(body, key), 'utf8');
  if (received.length !== expected.length || !crypto.timingSafeEqual(received, expected)) return null;
  const payload = decode(body);
  if (!payload || payload.v !== TOKEN_VERSION || payload.ty !== 'session' ||
      typeof payload.sid !== 'string' || !/^[a-f0-9]{32,64}$/.test(payload.sid) ||
      !Number.isFinite(Number(payload.e)) || Date.now() > Number(payload.e)) return null;
  if (userAgent !== undefined) {
    const uaHash = crypto.createHash('sha256').update(String(userAgent || '')).digest('hex').slice(0, 24);
    if (payload.ua !== uaHash) return null;
  }
  return payload;
}

function ipv4Number(parts) {
  return parts.reduce((value, part) => (value * 256) + Number(part), 0);
}

function ipv6Number(host) {
  const clean = host.toLowerCase().replace(/^\[|\]$/g, '');
  const pieces = clean.split('::');
  if (pieces.length > 2) return null;
  const left = pieces[0] ? pieces[0].split(':') : [];
  const right = pieces.length === 2 && pieces[1] ? pieces[1].split(':') : [];
  const expand = value => {
    if (value.includes('.')) {
      const octets = value.split('.');
      if (octets.length !== 4 || octets.some(v => !/^\d+$/.test(v) || Number(v) > 255)) return [];
      const n = ipv4Number(octets);
      return [(n >>> 16).toString(16), (n & 0xffff).toString(16)];
    }
    return [value];
  };
  const all = [...left.flatMap(expand), ...right.flatMap(expand)];
  if (all.some(v => !/^[0-9a-f]{1,4}$/i.test(v))) return null;
  const missing = 8 - all.length;
  if ((pieces.length === 1 && missing !== 0) || (pieces.length === 2 && missing < 1)) return null;
  const words = [...left.flatMap(expand), ...(pieces.length === 2 ? Array(missing).fill('0') : []), ...right.flatMap(expand)];
  if (words.length !== 8) return null;
  return words.reduce((value, word) => (value << 16n) + BigInt(parseInt(word, 16)), 0n);
}

function ipv4Blocked(parts) {
  const [a, b, c] = parts;
  // IANA special-purpose, private, loopback, link-local, shared, documentation,
  // benchmarking, multicast and reserved ranges. Block the whole special range
  // rather than trying to maintain exceptions that are not needed by source URLs.
  return a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0 && c === 0) ||
    (a === 192 && b === 0 && c === 2) ||
    (a === 192 && b === 88 && c === 99) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113) ||
    (a === 255 && b === 255 && c === 255);
}

function ipBlocked(host) {
  const clean = String(host || '').replace(/^\[|\]$/g, '').toLowerCase();
  const version = net.isIP(clean);
  if (version === 4) return ipv4Blocked(clean.split('.').map(Number));
  if (version === 6) {
    const n = ipv6Number(clean);
    if (n === null) return true;
    const prefix32 = Number(n >> 96n);
    const prefix16 = Number((n >> 112n) & 0xffffn);
    // IPv4-mapped IPv6: apply the IPv4 policy to the embedded address.
    if ((n >> 32n) === 0xffffn) {
      const v4 = Number(n & 0xffffffffn);
      return ipv4Blocked([v4 >>> 24, (v4 >>> 16) & 255, (v4 >>> 8) & 255, v4 & 255]);
    }
    // Only global-unicast 2000::/3 is accepted for external media sources.
    // This also rejects unspecified, loopback, ULA, link-local, multicast,
    // IPv4 translation and other non-global special-purpose IPv6 space.
    if ((prefix16 & 0xe000) !== 0x2000) return true;
    // Explicitly reject special-purpose ranges within 2000::/3.
    if (prefix32 === 0x20010000) return true; // Teredo
    if (prefix32 === 0x20010db8) return true; // Documentation
    if (prefix16 === 0x2002) { // 6to4: inspect embedded IPv4 address.
      const embedded = Number((n >> 80n) & 0xffffffffn);
      return ipv4Blocked([embedded >>> 24, (embedded >>> 16) & 255, (embedded >>> 8) & 255, embedded & 255]);
    }
    if (prefix32 === 0x20010002) return true; // Benchmarking 2001:2::/48
    if (prefix32 === 0x20010010) return true; // ORCHID 2001:10::/28
    return false;
  }
  return false;
}

function validPublicHttpsUrl(value) {
  if (internalSourceUrl(value)) return true;
  let url;
  try { url = new URL(String(value || '')); } catch { return false; }
  if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) return false;
  const host = url.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal') || ipBlocked(host)) return false;
  if (SOURCE_HOSTS.length && !SOURCE_HOSTS.some(allowed => host === allowed || host.endsWith('.' + allowed))) return false;
  return true;
}

async function resolvedPublicHttpsUrl(value) {
  if (internalSourceUrl(value)) return true;
  if (!validPublicHttpsUrl(value)) return false;
  const url = new URL(String(value));
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (net.isIP(host)) return !ipBlocked(host);
  let records;
  try { records = await dns.lookup(host, { all: true, verbatim: true }); } catch { return false; }
  return records.length > 0 && records.every(record => net.isIP(record.address) && !ipBlocked(record.address));
}

async function signTokenAsync(url, sessionId, ttlMs = PLAY_TTL_MS, external = false) {
  if (!(await resolvedPublicHttpsUrl(url))) throw new Error('invalid_resolved_source_url');
  return signToken(url, sessionId, ttlMs, external);
}

function signToken(url, sessionId, ttlMs = PLAY_TTL_MS, external = false) {
  const key = secret('XF_PLAY_SECRET');
  if (!key) throw new Error('XF_PLAY_SECRET is missing or weak');
  if (!validPublicHttpsUrl(url)) throw new Error('invalid_source_url');
  if (!/^[a-f0-9]{32,64}$/.test(String(sessionId || ''))) throw new Error('invalid_play_session');
  const body = encode({
    v: TOKEN_VERSION,
    ty: 'play',
    u: String(url),
    sid: String(sessionId),
    e: Date.now() + Math.min(PLAY_TTL_MS, Math.max(30 * 1000, Number(ttlMs) || PLAY_TTL_MS)),
    ...(external ? { ext: true } : {})
  });
  return body + '.' + sign(body, key);
}

function verifyToken(token, sessionId, allowExternal = false) {
  const key = secret('XF_PLAY_SECRET');
  if (!key || typeof token !== 'string' || token.length > MAX_TOKEN_LENGTH) return null;
  const index = token.indexOf('.');
  if (index <= 0 || index === token.length - 1) return null;
  const body = token.slice(0, index);
  const received = Buffer.from(token.slice(index + 1), 'utf8');
  const expected = Buffer.from(sign(body, key), 'utf8');
  if (received.length !== expected.length || !crypto.timingSafeEqual(received, expected)) return null;
  const payload = decode(body);
  const external = payload && payload.ext === true;
  const sessionMatches = payload && payload.sid === String(sessionId || '');
  if (!payload || payload.v !== TOKEN_VERSION || payload.ty !== 'play' ||
      !validPublicHttpsUrl(payload.u) || !Number.isFinite(Number(payload.e)) || Date.now() > Number(payload.e) ||
      !/^[a-f0-9]{32,64}$/.test(String(payload.sid || '')) ||
      (!sessionMatches && !(allowExternal && external))) return null;
  return payload;
}

async function verifyTokenAsync(token, sessionId, allowExternal = false) {
  const payload = verifyToken(token, sessionId, allowExternal);
  return payload && await resolvedPublicHttpsUrl(payload.u) ? payload : null;
}

function playPath(url, sessionId) {
  return '/api/play?token=' + encodeURIComponent(signToken(url, sessionId));
}

async function playPathAsync(url, sessionId) {
  return '/api/play?token=' + encodeURIComponent(await signTokenAsync(url, sessionId));
}

async function externalPlayPathAsync(url, sessionId, ttlMs = PLAY_TTL_MS) {
  return '/api/play?token=' + encodeURIComponent(await signTokenAsync(url, sessionId, ttlMs, true));
}

module.exports = { playPath, playPathAsync, externalPlayPathAsync, signToken, signTokenAsync, verifyToken, verifyTokenAsync, signSession, verifySession, resolvedPublicHttpsUrl, validPublicHttpsUrl, ipBlocked, PLAY_TTL_MS, MAX_TOKEN_LENGTH };
