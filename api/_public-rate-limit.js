const { rateLimitResult, clientIp } = require('./_ratelimit');

async function enforcePublicRateLimit(req, res, bucket, limit = 180) {
  const ip = clientIp(req);
  if (!ip || ip === 'unknown') {
    res.setHeader('Retry-After', '30');
    res.statusCode = 503;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: 'client_identity_unavailable' }));
    return false;
  }
  const result = await rateLimitResult(bucket, ip, limit, 600);
  if (result.status !== 'allowed') {
    const unavailable = result.status === 'unavailable';
    if (unavailable) {
      const error = result.error || {};
      console.error('[rate-limit]', JSON.stringify({
        bucket,
        code: String(error.message || 'rate_limit_unavailable'),
        cause: String(error.cause && error.cause.message || ''),
        status: Number(error.status || error.cause && error.cause.status || 0),
        rtdb: Boolean(process.env.FIREBASE_DB_URL),
        serviceAccount: Boolean(process.env.FIREBASE_SERVICE_ACCOUNT_JSON)
      }));
    }
    res.setHeader('Retry-After', unavailable ? '30' : '600');
    res.statusCode = unavailable ? 503 : 429;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: unavailable ? 'rate_limit_service_unavailable' : 'rate_limited', retry_after: unavailable ? 30 : 600 }));
    return false;
  }
  return true;
}

module.exports = { enforcePublicRateLimit };
