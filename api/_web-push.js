'use strict';

const crypto = require('crypto');
const webpush = require('web-push');
const { getFirebaseAdminAccessToken } = require('./_firebase-admin-auth');

const DATABASE_URL = String(process.env.FIREBASE_DB_URL || 'https://com-projeto-dos-adm-default-rtdb.firebaseio.com').replace(/\/+$/, '');
const PATH = 'web_push_subscriptions';
const TIMEOUT_MS = 8000;
const PUBLIC_KEY = String(process.env.VAPID_PUBLIC_KEY || '');
const PRIVATE_KEY = String(process.env.VAPID_PRIVATE_KEY || '');
const SUBJECT = String(process.env.VAPID_SUBJECT || 'https://xcreenflix.vercel.app');

let configured = false;

function ready() {
  if (!PUBLIC_KEY || !PRIVATE_KEY) return false;
  if (!configured) {
    webpush.setVapidDetails(SUBJECT, PUBLIC_KEY, PRIVATE_KEY);
    configured = true;
  }
  return true;
}

function clean(value, max) {
  return String(value == null ? '' : value)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .trim()
    .slice(0, max);
}

function subscription(value) {
  const input = value && typeof value === 'object' ? value : {};
  const endpoint = clean(input.endpoint, 4096);
  const keys = input.keys && typeof input.keys === 'object' ? input.keys : {};
  const p256dh = clean(keys.p256dh, 255);
  const auth = clean(keys.auth, 255);
  if (!/^https:\/\//i.test(endpoint) || !p256dh || !auth) return null;
  return { endpoint, keys: { p256dh, auth } };
}

function keyFor(endpoint) {
  return crypto.createHash('sha256').update(endpoint).digest('hex').slice(0, 40);
}

async function dbFetch(path, options = {}) {
  const token = await getFirebaseAdminAccessToken();
  if (!token) throw new Error('firebase_auth_missing');
  const suffix = path ? `/${path}` : '';
  return fetch(`${DATABASE_URL}/${PATH}${suffix}.json?access_token=${encodeURIComponent(token)}`, {
    ...options,
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { Accept: 'application/json', ...(options.headers || {}) }
  });
}

async function save(value, meta = {}) {
  const sub = subscription(value);
  if (!sub) return false;
  const record = {
    subscription: sub,
    userAgent: clean(meta.userAgent, 300),
    updatedAt: Date.now()
  };
  const response = await dbFetch(encodeURIComponent(keyFor(sub.endpoint)), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(record)
  });
  return response.ok;
}

async function remove(endpoint) {
  const value = clean(endpoint, 4096);
  if (!/^https:\/\//i.test(value)) return false;
  const response = await dbFetch(encodeURIComponent(keyFor(value)), { method: 'DELETE' });
  return response.ok;
}

async function list() {
  const response = await dbFetch('');
  if (response.status === 404) return [];
  if (!response.ok) throw new Error('web_push_read_failed');
  const data = await response.json().catch(() => ({}));
  return Object.values(data && typeof data === 'object' ? data : {})
    .map(row => row && row.subscription)
    .map(subscription)
    .filter(Boolean);
}

function payload(item) {
  const link = clean(item.link, 500) || '/notificacoes.html';
  return JSON.stringify({
    id: clean(item.id, 80),
    title: clean(item.title, 100) || 'XcreenFlix',
    body: clean(item.message, 600) || 'Nova notificação',
    image: /^https:\/\//i.test(String(item.imageUrl || '')) ? clean(item.imageUrl, 800) : '',
    url: link,
    tag: clean(item.id, 80) || 'xcreenflix'
  });
}

async function sendNotification(item) {
  if (!ready()) return { ok: false, error: 'vapid_missing' };
  let subscriptions;
  try {
    subscriptions = await list();
  } catch {
    return { ok: false, error: 'web_push_read_failed' };
  }
  if (!subscriptions.length) return { ok: true, sent: 0, failed: 0 };

  const body = payload(item);
  let sent = 0;
  let failed = 0;
  await Promise.all(subscriptions.map(async sub => {
    try {
      await webpush.sendNotification(sub, body, { TTL: 3600, urgency: 'high' });
      sent++;
    } catch (error) {
      failed++;
      const status = Number(error && error.statusCode || 0);
      if (status === 404 || status === 410) {
        try { await remove(sub.endpoint); } catch {}
      }
    }
  }));
  return { ok: true, sent, failed };
}

function publicKey() {
  return PUBLIC_KEY;
}

function configuredReady() {
  return ready();
}

module.exports = { publicKey, configuredReady, save, remove, sendNotification };
