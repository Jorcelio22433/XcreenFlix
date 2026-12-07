const crypto = require('crypto');

function secret() {
  const value = String(process.env.XF_EMBED_SECRET || '');
  return value.length >= 32 ? Buffer.from(value, 'utf8') : null;
}
const DEFAULT_TTL_MS = 60 * 60 * 1000;
const SERVER_TOKEN_TTL_MS = 5 * 60 * 1000;
const EMBED_VERSION = 2;
const SITE_EPOCH = Date.UTC(2025, 0, 1);
const SITE_VERSION = 1;
const SITE_VERSION_TMDB = 2;
const SITE_VERSION_NAME = 3;
const SITE_VERSION_TMDB_NAME = 4;
const SITE_NAME_MAX = 30;
const SITE_DOMAIN_BYTES = 8;
const SITE_EXPIRY_BYTES = 3;
const SITE_SIG_BYTES = 9;
const SITE_BODY_BYTES = 1 + SITE_EXPIRY_BYTES + SITE_DOMAIN_BYTES;

function signEmbed(payload, ttlMs = DEFAULT_TTL_MS) {
  if (!secret()) throw new Error('XF_EMBED_SECRET is missing or weak');
  const body = { ...payload, v: EMBED_VERSION, e: Date.now() + ttlMs };
  const data = Buffer.from(JSON.stringify(body));
  const signature = crypto.createHmac('sha256', secret() || Buffer.alloc(0)).update(data).digest('base64url');
  return data.toString('base64url') + '.' + signature;
}

function verifyEmbed(token) {
  if (!secret() || !token || typeof token !== 'string') return null;
  const index = token.indexOf('.');
  if (index <= 0 || index === token.length - 1) return null;
  const encoded = token.slice(0, index);
  const signature = token.slice(index + 1);
  let data;
  try {
    data = Buffer.from(encoded, 'base64url');
  } catch {
    return null;
  }
  const expected = crypto.createHmac('sha256', secret() || Buffer.alloc(0)).update(data).digest('base64url');
  const received = Buffer.from(signature, 'utf8');
  const wanted = Buffer.from(expected, 'utf8');
  if (received.length !== wanted.length || !crypto.timingSafeEqual(received, wanted)) return null;
  let payload;
  try {
    payload = JSON.parse(data.toString('utf8'));
  } catch {
    return null;
  }
  if (!payload || payload.v !== EMBED_VERSION || !payload.e || Date.now() > Number(payload.e)) return null;
  return payload;
}

function normalizeDomain(value) {
  const raw = String(value || '').trim().toLowerCase();
  if (!raw || raw === '*') return '*';
  try {
    const url = new URL(raw.includes('://') ? raw : 'https://' + raw);
    return url.hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function domainHash(domain) {
  return crypto.createHash('sha256').update(normalizeDomain(domain)).digest().subarray(0, SITE_DOMAIN_BYTES);
}

function cleanSiteName(value) {
  return Array.from(String(value || '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim()).slice(0, SITE_NAME_MAX).join('');
}

function signSiteKey(domain, ttlMs = 365 * 24 * 60 * 60 * 1000, source = 'smartplay', name = '') {
  if (!secret()) throw new Error('XF_EMBED_SECRET is missing or weak');
  const normalized = normalizeDomain(domain);
  if (!normalized) throw new Error('invalid_domain');
  const expiresAt = Date.now() + Math.max(60 * 1000, Number(ttlMs) || 0);
  const minutes = Math.ceil((expiresAt - SITE_EPOCH) / 60000);
  if (minutes < 0 || minutes > 0xffffff) throw new Error('invalid_ttl');
  const label = cleanSiteName(name);
  const nameBuf = Buffer.from(label, 'utf8');
  const tmdb = source === 'tmdb';
  const head = Buffer.alloc(SITE_BODY_BYTES);
  head[0] = nameBuf.length ? (tmdb ? SITE_VERSION_TMDB_NAME : SITE_VERSION_NAME) : (tmdb ? SITE_VERSION_TMDB : SITE_VERSION);
  head.writeUIntBE(minutes, 1, SITE_EXPIRY_BYTES);
  domainHash(normalized).copy(head, 1 + SITE_EXPIRY_BYTES);
  const body = nameBuf.length ? Buffer.concat([head, Buffer.from([nameBuf.length]), nameBuf]) : head;
  const signature = crypto.createHmac('sha256', secret() || Buffer.alloc(0)).update(body).digest().subarray(0, SITE_SIG_BYTES);
  return Buffer.concat([body, signature]).toString('base64url');
}

function verifySiteKey(key) {
  if (!secret() || !key || typeof key !== 'string' || key.includes('.')) return null;
  let raw;
  try {
    raw = Buffer.from(key, 'base64url');
  } catch {
    return null;
  }
  if (raw.length < SITE_BODY_BYTES + SITE_SIG_BYTES) return null;
  const ver = raw[0];
  const named = ver === SITE_VERSION_NAME || ver === SITE_VERSION_TMDB_NAME;
  if (ver !== SITE_VERSION && ver !== SITE_VERSION_TMDB && !named) return null;
  let bodyLen = SITE_BODY_BYTES;
  let name = '';
  if (named) {
    const n = raw[SITE_BODY_BYTES];
    if (!n || n > SITE_NAME_MAX * 4) return null;
    bodyLen = SITE_BODY_BYTES + 1 + n;
    if (raw.length !== bodyLen + SITE_SIG_BYTES) return null;
    name = raw.subarray(SITE_BODY_BYTES + 1, bodyLen).toString('utf8');
  } else if (raw.length !== SITE_BODY_BYTES + SITE_SIG_BYTES) {
    return null;
  }
  const body = raw.subarray(0, bodyLen);
  const signature = raw.subarray(bodyLen);
  const expected = crypto.createHmac('sha256', secret() || Buffer.alloc(0)).update(body).digest().subarray(0, SITE_SIG_BYTES);
  if (signature.length !== expected.length || !crypto.timingSafeEqual(signature, expected)) return null;
  const minutes = body.readUIntBE(1, SITE_EXPIRY_BYTES);
  const expiresAt = SITE_EPOCH + minutes * 60000;
  if (Date.now() > expiresAt) return null;
  return {
    ty: 'site',
    src: (ver === SITE_VERSION_TMDB || ver === SITE_VERSION_TMDB_NAME) ? 'tmdb' : 'smartplay',
    dh: body.subarray(1 + SITE_EXPIRY_BYTES, 1 + SITE_EXPIRY_BYTES + SITE_DOMAIN_BYTES).toString('hex'),
    e: expiresAt,
    n: cleanSiteName(name)
  };
}

function siteKeyAllowsDomain(payload, referer) {
  if (!payload || payload.ty !== 'site') return false;
  if (payload.dh === domainHash('*').toString('hex')) return true;
  let host;
  try {
    host = new URL(String(referer || '')).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return false;
  }
  if (!host) return false;
  const parts = host.split('.');
  for (let i = 0; i < parts.length - 1; i++) {
    if (domainHash(parts.slice(i).join('.')).toString('hex') === payload.dh) return true;
  }
  return false;
}

function signServerToken(payload, ttlMs = SERVER_TOKEN_TTL_MS) {
  const ttl = Math.min(Math.max(Number(ttlMs) || SERVER_TOKEN_TTL_MS, 30 * 1000), SERVER_TOKEN_TTL_MS);
  return signEmbed({ ...payload, ty: 's2s' }, ttl);
}

function verifyServerToken(token) {
  const payload = verifyEmbed(token);
  if (!payload || payload.ty !== 's2s' || !payload.d) return null;
  return payload;
}

module.exports = {
  signEmbed,
  verifyEmbed,
  signSiteKey,
  verifySiteKey,
  cleanSiteName,
  siteKeyAllowsDomain,
  signServerToken,
  verifyServerToken,
  normalizeDomain,
  domainHash
};
