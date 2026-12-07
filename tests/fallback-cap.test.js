const assert = require('assert');
process.env.FIREBASE_DB_URL = '';
const { rateLimit, rateLimitResult } = require('../api/_ratelimit');

(async () => {
  assert.strictEqual(await rateLimit('captest', 'identity-0', 20, 600), false,
    'sem Firebase não existe fallback local permissivo');
  const noDb = await rateLimitResult('captest', 'identity-0', 20, 600);
  assert.strictEqual(noDb.status, 'unavailable', 'o estado de indisponibilidade é explícito');
  assert.match(String(noDb.error && noDb.error.message), /firebase_db_url_not_configured/);
  console.log('fail-closed distributed-only rate-limit tests: PASS');
})().catch(error => { console.error(error); process.exitCode = 1; });
