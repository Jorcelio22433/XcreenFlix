'use strict';

const crypto = require('crypto');
const { getFirebaseAdminAccessToken } = require('./_firebase-admin-auth');
const { sendNotification } = require('./_fcm');
const webPush = require('./_web-push');

const DATABASE_URL = String(process.env.FIREBASE_DB_URL || 'https://com-projeto-dos-adm-default-rtdb.firebaseio.com').replace(/\/+$/, '');
const PATH = String(process.env.XF_NOTIFICATIONS_PATH || 'notifications').replace(/^\/+|\/+$/g, '');
const TIMEOUT_MS = Number(process.env.FIREBASE_TIMEOUT_MS) || 8000;
const MAX_ITEMS = 200;

const TYPES = ['announcement', 'update', 'content', 'security', 'promo'];
const PRIORITIES = ['normal', 'important', 'urgent'];

class NotificationsError extends Error {
  constructor(message, status = 400, code = 'notifications_invalid') {
    super(message);
    this.name = 'NotificationsError';
    this.status = status;
    this.code = code;
  }
}

const str = (value, max) => String(value == null ? '' : value)
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
  .trim()
  .slice(0, max);

function cleanLink(value) {
  const raw = str(value, 500);
  if (!raw) return '';
  if (raw.startsWith('/') && !raw.startsWith('//')) return raw;
  let parsed;
  try { parsed = new URL(raw); } catch { throw new NotificationsError('Link inválido.'); }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new NotificationsError('O link deve começar por /, http:// ou https://.');
  }
  return parsed.toString();
}

function cleanImage(value) {
  const raw = str(value, 800);
  if (!raw) return '';
  if (raw.startsWith('/') && !raw.startsWith('//')) return raw;
  let parsed;
  try { parsed = new URL(raw); } catch { throw new NotificationsError('Imagem inválida.'); }
  if (parsed.protocol !== 'https:') {
    throw new NotificationsError('A imagem deve usar https://.');
  }
  return parsed.toString();
}

function timestamp(value, field, fallback = null) {
  if (value === null || value === '' || value === undefined) return fallback;
  const ms = typeof value === 'number' ? value : Date.parse(String(value));
  if (!Number.isFinite(ms)) throw new NotificationsError(`${field} inválido.`);
  if (ms < 0) throw new NotificationsError(`${field} inválido.`);
  return Math.round(ms);
}

function cleanStored(row) {
  const data = row && typeof row === 'object' ? row : {};
  return {
    id: /^[A-Za-z0-9_-]{1,80}$/.test(String(data.id || '')) ? String(data.id) : '',
    title: str(data.title, 100),
    message: str(data.message, 600),
    type: TYPES.includes(data.type) ? data.type : 'announcement',
    priority: PRIORITIES.includes(data.priority) ? data.priority : 'normal',
    link: /^(?:\/[^/]|https?:\/\/)/i.test(String(data.link || '')) ? str(data.link, 500) : '',
    imageUrl: /^(?:\/[^/]|https:\/\/)/i.test(String(data.imageUrl || '')) ? str(data.imageUrl, 800) : '',
    active: data.active !== false,
    publishedAt: Number(data.publishedAt) || 0,
    expiresAt: Number(data.expiresAt) || null,
    createdAt: Number(data.createdAt) || 0,
    updatedAt: Number(data.updatedAt) || 0,
    by: str(data.by, 120)
  };
}

function sanitize(input, previous = null, actor = null) {
  const body = input && typeof input === 'object' ? input : {};
  const now = Date.now();
  const next = previous
    ? { ...cleanStored(previous) }
    : {
        id: '',
        title: '',
        message: '',
        type: 'announcement',
        priority: 'normal',
        link: '',
        imageUrl: '',
        active: true,
        publishedAt: now,
        expiresAt: null,
        createdAt: now,
        updatedAt: now,
        by: ''
      };

  if ('title' in body) next.title = str(body.title, 100);
  if ('message' in body) next.message = str(body.message, 600);
  if ('type' in body) {
    const type = str(body.type, 30);
    if (!TYPES.includes(type)) throw new NotificationsError('Tipo de notificação inválido.');
    next.type = type;
  }
  if ('priority' in body) {
    const priority = str(body.priority, 20);
    if (!PRIORITIES.includes(priority)) throw new NotificationsError('Prioridade inválida.');
    next.priority = priority;
  }
  if ('link' in body) next.link = cleanLink(body.link);
  if ('imageUrl' in body) next.imageUrl = cleanImage(body.imageUrl);
  if ('active' in body) next.active = body.active === true || body.active === 'true';
  if ('publishedAt' in body) next.publishedAt = timestamp(body.publishedAt, 'Data de publicação', now);
  if ('expiresAt' in body) next.expiresAt = timestamp(body.expiresAt, 'Data de expiração', null);

  if (next.title.length < 2) throw new NotificationsError('Escreve um título com pelo menos 2 caracteres.');
  if (next.message.length < 3) throw new NotificationsError('Escreve uma mensagem com pelo menos 3 caracteres.');
  if (next.expiresAt && next.expiresAt <= next.publishedAt) {
    throw new NotificationsError('A expiração deve ser posterior à publicação.');
  }

  next.updatedAt = now;
  next.by = str(actor && actor.email, 120);
  if (!next.id) next.id = crypto.randomBytes(10).toString('hex');
  return next;
}

async function firebaseFetch(path, options = {}) {
  let token;
  try {
    token = await getFirebaseAdminAccessToken();
  } catch (error) {
    const wrapped = new NotificationsError('Armazenamento de notificações indisponível.', 503, 'notifications_storage_unavailable');
    wrapped.cause = error;
    throw wrapped;
  }
  if (!token) {
    throw new NotificationsError('Armazenamento de notificações indisponível.', 503, 'notifications_storage_unavailable');
  }
  const suffix = path ? `/${path}` : '';
  const url = `${DATABASE_URL}/${PATH}${suffix}.json?access_token=${encodeURIComponent(token)}`;
  return fetch(url, {
    ...options,
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { Accept: 'application/json', ...(options.headers || {}) }
  });
}

async function readAll() {
  const response = await firebaseFetch('');
  if (response.status === 404) return {};
  if (!response.ok) throw new NotificationsError('Não foi possível ler as notificações.', 502, 'notifications_read_failed');
  const data = await response.json().catch(() => ({}));
  return data && typeof data === 'object' ? data : {};
}

function publicItem(item) {
  const row = cleanStored(item);
  return {
    id: row.id,
    title: row.title,
    message: row.message,
    type: row.type,
    priority: row.priority,
    link: row.link,
    imageUrl: row.imageUrl,
    publishedAt: row.publishedAt,
    expiresAt: row.expiresAt
  };
}

function sorted(items) {
  return items
    .filter(item => item.id && item.title && item.message)
    .sort((a, b) => (b.publishedAt || b.createdAt) - (a.publishedAt || a.createdAt))
    .slice(0, MAX_ITEMS);
}

async function listPublic(now = Date.now()) {
  const raw = await readAll();
  const items = Object.values(raw).map(cleanStored).filter(item =>
    item.id && item.active && item.publishedAt > 0 && item.publishedAt <= now &&
    (!item.expiresAt || item.expiresAt > now)
  );
  return sorted(items).map(publicItem);
}

async function listAdmin() {
  const raw = await readAll();
  return sorted(Object.values(raw).map(cleanStored)).map(item => ({
    ...publicItem(item),
    active: item.active,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    by: item.by
  }));
}

function shouldPush(previous, item, now = Date.now()) {
  if (!item.active) return false;
  if (!item.publishedAt || item.publishedAt > now + 5000) return false;
  if (item.expiresAt && item.expiresAt <= now) return false;
  if (!previous) return true;
  return !cleanStored(previous).active;
}

async function save(input, actor) {
  const body = input && typeof input === 'object' ? input : {};
  const rawId = str(body.id, 80);
  let previous = null;
  if (rawId) {
    if (!/^[A-Za-z0-9_-]+$/.test(rawId)) throw new NotificationsError('Identificador inválido.');
    const raw = await readAll();
    if (!raw[rawId]) throw new NotificationsError('Notificação não encontrada.', 404, 'notifications_not_found');
    previous = raw[rawId];
  }
  const item = sanitize(body, previous, actor);
  const response = await firebaseFetch(encodeURIComponent(item.id), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(item)
  });
  if (!response.ok) throw new NotificationsError('Não foi possível guardar a notificação.', 502, 'notifications_save_failed');

  let fcm = null;
  let webpush = null;
  if (shouldPush(previous, item)) {
    const results = await Promise.allSettled([
      sendNotification(item),
      webPush.sendNotification(item)
    ]);
    fcm = results[0].status === 'fulfilled'
      ? results[0].value
      : { ok: false, error: 'fcm_failed' };
    webpush = results[1].status === 'fulfilled'
      ? results[1].value
      : { ok: false, error: 'web_push_failed' };
    if (fcm && !fcm.ok) {
      console.error('FCM notification failed', { code: fcm.error, status: fcm.status });
    }
    if (webpush && !webpush.ok && !['vapid_missing', 'web_push_read_failed'].includes(webpush.error)) {
      console.error('Web push notification failed', { code: webpush.error });
    }
  }

  return {
    item: { ...publicItem(item), active: item.active, createdAt: item.createdAt, updatedAt: item.updatedAt, by: item.by },
    fcm,
    webpush
  };
}

async function remove(id) {
  const key = str(id, 80);
  if (!key || !/^[A-Za-z0-9_-]+$/.test(key)) throw new NotificationsError('Identificador inválido.');
  const response = await firebaseFetch(encodeURIComponent(key), { method: 'DELETE' });
  if (!response.ok) throw new NotificationsError('Não foi possível remover a notificação.', 502, 'notifications_delete_failed');
  return { id: key };
}

module.exports = {
  TYPES,
  PRIORITIES,
  NotificationsError,
  listPublic,
  listAdmin,
  save,
  remove
};
