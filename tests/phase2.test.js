const assert = require('assert');
const fs = require('fs');
const crypto = require('crypto');
const dns = require('dns').promises;
process.env.XF_PLAY_SECRET = 'p'.repeat(64);
process.env.XF_SESSION_SECRET = 's'.repeat(64);
const security = require('../api/_security');

(async () => {
for (const ip of ['127.0.0.1', '10.0.0.1', '192.168.1.1', '169.254.1.1', '224.0.0.1', '::1', 'fc00::1', 'fe80::1', '::ffff:127.0.0.1', '2001:db8::1', '2001:0000::1', '2002:0a00:0001::1', '192.0.2.1', '198.51.100.1', '203.0.113.1', '0.1.2.3', '192.88.99.1', '198.18.0.1', '240.0.0.1']) {
  assert.strictEqual(security.ipBlocked(ip), true, `IP reservado bloqueado: ${ip}`);
}
for (const ip of ['8.8.8.8', '1.1.1.1', '2001:4860:4860::8888', '2002:0808:0808::1']) {
  assert.strictEqual(security.ipBlocked(ip), false, `IP público permitido: ${ip}`);
}
for (const url of ['https://8.8.8.8/video.mp4', 'https://[2001:4860:4860::8888]/video.mp4']) {
  assert.strictEqual(security.validPublicHttpsUrl(url), true, `URL HTTPS legítima: ${url}`);
}
for (const url of ['http://8.8.8.8/video.mp4', 'https://127.0.0.1/video.mp4', 'https://[::ffff:127.0.0.1]/video.mp4', 'https://user:pass@example.com/video.mp4', 'https://example.com:8443/video.mp4']) {
  assert.strictEqual(security.validPublicHttpsUrl(url), false, `URL insegura rejeitada: ${url}`);
}
const rules = JSON.parse(fs.readFileSync('database.rules.json', 'utf8')).rules;
assert.strictEqual(rules.xf_rate['.read'], false);
assert.strictEqual(rules.xf_rate['.write'], false);
assert.strictEqual(rules.users['$uid']['.read'], 'auth != null && auth.uid === $uid');
const originalLookup = dns.lookup;
dns.lookup = async () => [{ address: '127.0.0.1', family: 4 }];
assert.strictEqual(await security.resolvedPublicHttpsUrl('https://dns-private.example/video.mp4'), false, 'DNS privado rejeitado');
dns.lookup = async () => [{ address: '8.8.8.8', family: 4 }];
assert.strictEqual(await security.resolvedPublicHttpsUrl('https://dns-public.example/video.mp4'), true, 'DNS público permitido');
dns.lookup = originalLookup;
console.log('phase2 static security tests: PASS');
})().catch(error => { console.error(error); process.exitCode = 1; });
