'use strict';

const { getFirebaseAdminAccessToken } = require('./_firebase-admin-auth');
const notifications = require('./_notifications');

const DATABASE_URL = String(process.env.FIREBASE_DB_URL || 'https://com-projeto-dos-adm-default-rtdb.firebaseio.com').replace(/\/+$/, '');
const PATH = String(process.env.XF_CONTENT_ALERTS_PATH || 'content_alerts').replace(/^\/+|\/+$/g, '');
const TIMEOUT_MS = Number(process.env.FIREBASE_TIMEOUT_MS) || 8000;
const COOLDOWN_MS = 60000;
const MAX_NEW = 3;
const STATE_VERSION = 2;
const MAX_SEEN = 2000;
const KIND_PATH = { movie: 'filmes', series: 'series', anime: 'animes', dorama: 'doramas', novela: 'novelas' };

let lastCheck = 0;
let inFlight = null;

const text = (value, max) => String(value == null ? '' : value)
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
  .replace(/\s+/g, ' ')
  .trim()
  .slice(0, max);

function keyOf(item) {
  const kind = text(item && item.kind, 20).toLowerCase();
  const slug = text(item && item.slug, 40);
  return kind && slug ? `${kind}:${slug}` : '';
}

function detailsLink(item) {
  const kind = KIND_PATH[item.kind] || 'filmes';
  return `/detalhes.html?kind=${encodeURIComponent(kind)}&slug=${encodeURIComponent(item.slug)}`;
}

function cleanImage(value) {
  let raw = String(value == null ? '' : value).trim();
  if (/^http:\/\//i.test(raw)) raw = `https://${raw.slice(7)}`;
  if (raw.startsWith('/') && !raw.startsWith('//')) return raw.slice(0, 800);
  if (/^https:\/\//i.test(raw)) return raw.slice(0, 800);
  return '';
}

function timeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise(resolve => setTimeout(() => resolve(null), ms))
  ]);
}

async function firebaseFetch(path, options = {}) {
  const token = await getFirebaseAdminAccessToken();
  if (!token) return null;
  const suffix = path ? `/${path}` : '';
  const url = `${DATABASE_URL}/${PATH}${suffix}.json?access_token=${encodeURIComponent(token)}`;
  return fetch(url, {
    ...options,
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { Accept: 'application/json', ...(options.headers || {}) }
  });
}

async function readState() {
  const response = await firebaseFetch('');
  if (!response) return null;
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`content_alerts_read_${response.status}`);
  const data = await response.json().catch(() => null);
  return data && typeof data === 'object' ? data : null;
}

async function writeState(state) {
  const response = await firebaseFetch('', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(state)
  });
  if (!response || !response.ok) throw new Error('content_alerts_write_failed');
}

function trimSeen(seen) {
  const rows = Object.entries(seen).sort((a, b) => Number(b[1]) - Number(a[1]));
  return Object.fromEntries(rows.slice(0, MAX_SEEN));
}

function saveBaseline(items) {
  const now = Date.now();
  const seen = {};
  for (const item of items) {
    const key = keyOf(item);
    if (key) seen[key] = now;
  }
  return { initialized: true, version: STATE_VERSION, seen, updatedAt: now };
}

async function publish(item, resolveDetails) {
  let detail = null;
  try {
    if (typeof resolveDetails === 'function') {
      detail = await timeout(Promise.resolve().then(() => resolveDetails(item)), 9000);
    }
  } catch {}
  const info = detail && detail.item ? detail.item : detail || {};
  const title = text(info.title || item.title, 100) || 'Novo conteúdo';
  const synopsis = text(info.overview || info.synopsis || '', 600);
  const imageUrl = cleanImage(info.backdrop || info.poster || item.backdrop || item.poster);
  const saved = await notifications.save({
    title: `Acabou de chegar: ${title}`.slice(0, 100),
    message: synopsis || `Novo conteúdo disponível no XcreenFlix: ${title}.`,
    type: 'content',
    priority: 'normal',
    link: detailsLink(item),
    imageUrl,
    active: true,
    publishedAt: Date.now()
  }, { email: 'XcreenFlix' });
  return saved;
}

async function run(items, options) {
  const valid = (Array.isArray(items) ? items : []).filter(item => keyOf(item) && text(item.title, 100));
  if (!valid.length) return { skipped: 'empty' };

  let state;
  try {
    state = await readState();
  } catch (error) {
    console.error('Content alerts state unavailable', error && error.message ? error.message : error);
    return { skipped: 'storage' };
  }

  const now = Date.now();
  const isFirstRun = !state || state.initialized !== true || Number(state.version || 0) < STATE_VERSION;
  const seen = state && state.seen && typeof state.seen === 'object' ? { ...state.seen } : {};

  if (isFirstRun) {
    const seed = valid.slice(0, MAX_NEW);
    const results = await Promise.allSettled(seed.map(async item => {
      const saved = await publish(item, options && options.resolveDetails);
      seen[keyOf(item)] = now;
      return saved && saved.item ? saved.item.id : '';
    }));
    for (const item of valid) {
      const key = keyOf(item);
      if (key && !seed.includes(item)) seen[key] = now;
    }
    try {
      await writeState({ initialized: true, version: STATE_VERSION, seen: trimSeen(seen), updatedAt: now });
    } catch (error) {
      console.error('Content alerts baseline failed', error && error.message ? error.message : error);
    }
    const result = {
      seeded: true,
      checked: valid.length,
      notified: results.filter(result => result.status === 'fulfilled' && result.value).length,
      failed: results.filter(result => result.status === 'rejected').length
    };
    if (result.notified || result.failed) console.log('Content alerts seed', result);
    return result;
  }

  const fresh = [];
  for (const item of valid) {
    const key = keyOf(item);
    if (!key || seen[key]) continue;
    fresh.push(item);
    if (fresh.length >= MAX_NEW) break;
  }
  if (!fresh.length) return { checked: valid.length, notified: 0 };

  const results = await Promise.allSettled(fresh.map(async item => {
    const saved = await publish(item, options && options.resolveDetails);
    seen[keyOf(item)] = now;
    return saved && saved.item ? saved.item.id : '';
  }));

  try {
    await writeState({ ...state, initialized: true, version: STATE_VERSION, seen: trimSeen(seen), updatedAt: now });
  } catch (error) {
    console.error('Content alerts save failed', error && error.message ? error.message : error);
  }

  const result = {
    checked: valid.length,
    notified: results.filter(result => result.status === 'fulfilled' && result.value).length,
    failed: results.filter(result => result.status === 'rejected').length
  };
  if (result.notified || result.failed) console.log('Content alerts', result);
  return result;
}

async function checkLaunches(items, options = {}) {
  if (inFlight) return inFlight;
  if (Date.now() - lastCheck < COOLDOWN_MS) return { skipped: 'cooldown' };
  lastCheck = Date.now();
  inFlight = run(items, options).finally(() => { inFlight = null; });
  return inFlight;
}

module.exports = { checkLaunches, keyOf };
