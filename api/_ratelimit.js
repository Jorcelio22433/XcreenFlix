const crypto = require('crypto');
const net = require('net');
const { getFirebaseAdminAccessToken } = require('./_firebase-admin-auth');

const RTDB = String(process.env.FIREBASE_DB_URL || '').replace(/\/+$/, '');

function digest(value) {
  return crypto.createHash('sha256').update(String(value || '')).digest('hex').slice(0, 32);
}

async function authHeaders(extra = {}) {
  let token;
  try {
    token = await getFirebaseAdminAccessToken();
  } catch (cause) {
    const error = new Error('firebase_oauth_unavailable');
    error.retryable = false;
    error.cause = cause;
    throw error;
  }
  if (!token) {
    const error = new Error('firebase_service_account_not_configured');
    error.retryable = false;
    throw error;
  }
  return { ...extra, Authorization: `Bearer ${token}` };
}

function sleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }

function retryableError(error) {
  if (error && error.retryable === false) return false;
  const status = Number(error && (error.status || (error.response && error.response.status)));
  if (status) return status === 408 || status === 429 || status >= 500;
  const code = String(error && error.code || '').toUpperCase();
  return !code || ['ECONNRESET', 'ETIMEDOUT', 'EAI_AGAIN', 'ECONNREFUSED', 'UND_ERR_CONNECT_TIMEOUT'].includes(code);
}

function validId(value) {
  return /^[a-f0-9]{1,64}$/.test(String(value || ''));
}

let warnedDegraded = false;

/**
 * Shared, Firebase-backed fixed-window counter.
 * No per-instance memory fallback is allowed: Vercel instances do not share
 * memory, so a local fallback would create independent quotas and weaken limits.
 * When the Firebase admin credentials are absent the service runs in degraded
 * mode (fail-open) so streaming/catalog are not blocked by missing infra.
 */
async function rateLimitResult(bucket, id, limit, windowSec) {
  const hashedId = digest(id);
  if (!RTDB || !String(process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim()) {
    if (!warnedDegraded) {
      warnedDegraded = true;
      console.warn('[rate-limit] degraded mode: Firebase admin credentials not configured');
    }
    return { status: 'allowed', degraded: true };
  }
  if (!validId(hashedId) || !/^[a-z0-9_-]{1,32}$/.test(String(bucket || ''))) {
    return { status: 'unavailable', error: new Error('rate_limit_key_invalid') };
  }
  const safeLimit = Math.max(1, Math.floor(Number(limit) || 1));
  const safeWindow = Math.max(1, Math.floor(Number(windowSec) || 600));
  const now = Math.floor(Date.now() / 1000);
  const window = Math.floor(now / safeWindow);
  const url = `${RTDB}/xf_rate/${bucket}/${hashedId}/${window}.json`;

  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      const read = await fetch(url, {
        headers: await authHeaders({ 'X-Firebase-ETag': 'true' }),
        signal: AbortSignal.timeout(2500)
      });
      if (!read.ok && read.status !== 404) {
        const error = new Error(`rate_read_${read.status}`);
        error.status = read.status;
        throw error;
      }
      const etag = read.headers.get('etag');
      if (!etag) throw new Error('rate_etag_missing');
      const raw = await read.json().catch(() => null);
      const current = Number.isSafeInteger(Number(raw)) && Number(raw) >= 0 ? Number(raw) : 0;
      if (current >= safeLimit) return { status: 'limited' };

      const write = await fetch(url, {
        method: 'PUT',
        headers: await authHeaders({ 'Content-Type': 'application/json', 'If-Match': etag }),
        body: JSON.stringify(current + 1),
        signal: AbortSignal.timeout(2500)
      });
      if (write.status === 412) {
        if (attempt < 4) {
          await sleep(20 * (2 ** attempt) + Math.floor(Math.random() * 20));
          continue;
        }
        return { status: 'unavailable', error: new Error('rate_write_conflict_exhausted') };
      }
      if (!write.ok) {
        const error = new Error(`rate_write_${write.status}`);
        error.status = write.status;
        throw error;
      }

      // Best-effort cleanup of the previous window; never part of authorization.
      if (window > 0) {
        const previousUrl = `${RTDB}/xf_rate/${bucket}/${hashedId}/${window - 1}.json`;
        void authHeaders().then(headers => fetch(previousUrl, {
          method: 'DELETE', headers, signal: AbortSignal.timeout(1200)
        })).catch(() => {});
      }
      return { status: 'allowed' };
    } catch (error) {
      if (!retryableError(error) || attempt === 4) return { status: 'unavailable', error };
      await sleep(40 * (2 ** attempt) + Math.floor(Math.random() * 30));
    }
  }
  return { status: 'unavailable' };
}

async function rateLimit(bucket, id, limit, windowSec) {
  const result = await rateLimitResult(bucket, id, limit, windowSec);
  return result.status === 'allowed';
}

function clientIp(req) {
  const headers = req && req.headers || {};
  const real = String(headers['x-real-ip'] || '').trim();
  if (net.isIP(real)) return real;
  const forwarded = String(headers['x-forwarded-for'] || '').split(',').map(v => v.trim());
  for (let i = forwarded.length - 1; i >= 0; i -= 1) {
    if (net.isIP(forwarded[i])) return forwarded[i];
  }
  const socketIp = String(req && req.socket && req.socket.remoteAddress || '').replace(/^::ffff:/i, '');
  return net.isIP(socketIp) ? socketIp : 'unknown';
}

function rateKey(req, sessionId = '') {
  return `${clientIp(req)}|${String(sessionId || '')}`;
}

module.exports = {
  rateLimit,
  rateLimitResult,
  clientIp,
  rateKey,
  validIp: value => net.isIP(String(value || '')) !== 0
};
