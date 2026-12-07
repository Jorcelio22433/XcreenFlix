const assert = require('assert');
process.env.FIREBASE_DB_URL = 'https://popup.test';
let stored = null;
const adminAuthPath = require.resolve('../api/_firebase-admin-auth');
require.cache[adminAuthPath] = {
  id: adminAuthPath, filename: adminAuthPath, loaded: true,
  exports: { getFirebaseAdminAccessToken: async () => 'test-token' }
};
const originalFetch = global.fetch;
global.fetch = async (url, options = {}) => {
  if (!String(url).includes('popup.test/popup/state.json')) throw new Error('unexpected fetch ' + url);
  if (options.method === 'PUT') { stored = JSON.parse(options.body); return { ok: true, status: 200, json: async () => stored }; }
  if (!stored) return { ok: true, status: 404, json: async () => null };
  return { ok: true, status: 200, json: async () => stored };
};
const popup = require('../api/_popup');

(async () => {
  /* validação */
  assert.throws(() => popup.sanitize({ active: true, title: '', message: 'x' }), /título/i);
  assert.throws(() => popup.sanitize({ active: true, title: 'x', message: '' }), /descrição/i);
  assert.throws(() => popup.sanitize({ videoUrl: 'javascript:alert(1)' }), /inválido/i);
  assert.throws(() => popup.sanitize({ videoUrl: 'data:text/html,hi' }), /inválido/i);
  assert.throws(() => popup.sanitize({ videoUrl: 'ftp://x.com/a' }), /inválido/i);
  assert.throws(() => popup.sanitize({ videoUrl: 'sem protocolo.com' }), /inválido/i);
  assert.strictEqual(popup.sanitize({ active: false }).active, false);   // desligada não exige texto
  assert.strictEqual(popup.sanitize({ videoUrl: '' }).videoUrl, '');      // vídeo é opcional

  /* limites e limpeza */
  const long = popup.sanitize({ active: true, title: 'T'.repeat(300), message: 'M'.repeat(900), videoUrl: 'https://youtu.be/abc' });
  assert.strictEqual(long.title.length, popup.LIMITS.title);
  assert.strictEqual(long.message.length, popup.LIMITS.message);
  assert.strictEqual(long.videoUrl, 'https://youtu.be/abc');
  assert.strictEqual(popup.sanitize({ title: 'a\u0000b\u0007c' }).title, 'abc');
  assert.strictEqual(popup.sanitize({ message: 'linha1\r\nlinha2' }).message, 'linha1\nlinha2');

  /* id: reshow gera novo, reshow=false mantém */
  const prev = { active: true, title: 'a', message: 'b', id: 111 };
  assert.strictEqual(popup.sanitize({ title: 'c', reshow: false }, prev, 999).id, 111);
  assert.strictEqual(popup.sanitize({ title: 'c', reshow: true }, prev, 999).id, 999);
  assert.strictEqual(popup.sanitize({ title: 'c' }, prev, 999).id, 999);
  assert.strictEqual(popup.sanitize({ title: 'c', reshow: false }, { id: 0 }, 999).id, 999);

  /* o que o visitante recebe */
  assert.deepStrictEqual(Object.keys(popup.publicState(null)).sort(), ['active', 'serverNow']);
  assert.strictEqual(popup.publicState({ active: false, title: 'a', message: 'b' }).active, false);
  assert.strictEqual(popup.publicState({ active: true, title: '', message: 'b' }).active, false);
  const pub = popup.publicState({ active: true, title: 'a', message: 'b', videoUrl: 'https://x.com/', id: 5, by: 'admin@x.com', updatedAt: 7 });
  assert.strictEqual(pub.active, true);
  assert.strictEqual(pub.id, '5');
  assert.ok(!('by' in pub), 'não vaza o e-mail do admin');

  /* gravar e ler (Firebase simulado) */
  assert.strictEqual((await popup.adminState(true)).state.active, false);
  const saved = await popup.update({ active: true, title: 'Novidade', message: 'Veja o vídeo', videoUrl: 'https://youtu.be/xyz' }, { email: 'adm@x.com' });
  assert.strictEqual(saved.persistent, true);
  assert.strictEqual(stored.title, 'Novidade');
  assert.strictEqual(stored.by, 'adm@x.com');
  assert.ok(stored.id > 0 && stored.updatedAt > 0);
  const firstId = stored.id;
  assert.strictEqual((await popup.current(true)).title, 'Novidade');

  /* corrigir erro de digitação sem reexibir */
  await popup.update({ title: 'Novidade!', reshow: false }, { email: 'adm@x.com' });
  assert.strictEqual(stored.id, firstId);
  /* desativar */
  await popup.update({ active: false }, { email: 'adm@x.com' });
  assert.strictEqual(popup.publicState(await popup.current(true)).active, false);

  /* frequência */
  assert.strictEqual(popup.sanitize({}).frequency, 'always');
  assert.strictEqual(popup.sanitize({ frequency: 'once' }).frequency, 'once');
  assert.strictEqual(popup.sanitize({ frequency: 'session' }).frequency, 'session');
  assert.throws(() => popup.sanitize({ frequency: 'nunca' }), /quando/i);
  assert.strictEqual(popup.sanitizeStored({ frequency: 'lixo' }).frequency, 'always');
  assert.strictEqual(popup.publicState({ active: true, title: 'a', message: 'b', frequency: 'once', id: 1 }).frequency, 'once');
  assert.strictEqual(popup.publicState({ active: true, title: 'a', message: 'b', id: 1 }).frequency, 'always');

  global.fetch = originalFetch;
  console.log('popup.test.js ok');
})().catch(error => { console.error(error); process.exit(1); });
