'use strict';

const crypto = require('crypto');
const { getFirebaseAdminAccessToken } = require('./_firebase-admin-auth');

const DATABASE_URL = String(process.env.FIREBASE_DB_URL || 'https://com-projeto-dos-adm-default-rtdb.firebaseio.com').replace(/\/+$/, '');
const PATH = 'fcm_devices';
const TIMEOUT_MS = 8000;

const clean = (value, max) => String(value == null ? '' : value)
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
  .trim()
  .slice(0, max);

async function save(token, meta = {}) {
  const value = clean(token, 4096);
  const key = crypto.createHash('sha256').update(value || 'no-token').digest('hex').slice(0, 40);
  const record = {
    token: value,
    app: clean(meta.app, 40),
    stage: clean(meta.stage, 30),
    topicOk: meta.topicOk === true,
    notifications: meta.notifications === true,
    channel: clean(meta.channel, 20),
    error: clean(meta.error, 300),
    updatedAt: Date.now()
  };
  const access = await getFirebaseAdminAccessToken();
  if (!access) return false;
  let response;
  try {
    response = await fetch(`${DATABASE_URL}/${PATH}/${key}.json?access_token=${encodeURIComponent(access)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(record),
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
  } catch {
    return false;
  }
  return response.ok;
}

module.exports = { save };
