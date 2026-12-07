'use strict';

const { getFirebaseAdminAccessToken } = require('./_firebase-admin-auth');
const notifications = require('./_notifications');

const DATABASE_URL = String(process.env.FIREBASE_DB_URL || 'https://com-projeto-dos-adm-default-rtdb.firebaseio.com').replace(/\/+$/, '');
const PATH = String(process.env.XF_MAINTENANCE_PATH || 'maintenance').replace(/^\/+|\/+$/g, '');
const TIMEOUT_MS = Number(process.env.FIREBASE_TIMEOUT_MS) || 8000;
const TTL_MS = 10000;
const MAX_ETA_MS = 30 * 24 * 3600 * 1000;
const MAX_LOG = 25;

const MODES = ['off', 'maintenance', 'update'];
const TYPES = ['Manutenção programada', 'Manutenção de emergência', 'Atualização do sistema', 'Atualização de segurança'];
const TEXT = {
  maintenance: { title: 'Voltamos já', message: 'Estamos fazendo melhorias na plataforma. Voltamos em breve, obrigado pela paciência.' },
  update: { title: 'Atualizando o XcreenFlix', message: 'Estamos instalando uma nova versão com melhorias e correções. Não demora muito.' }
};

function transitionNotification(previous, next) {
  const before = previous && MODES.includes(previous.mode) ? previous.mode : 'off';
  const after = next && MODES.includes(next.mode) ? next.mode : 'off';
  const versionChanged = after === 'update' && str(previous && previous.version, 30) !== str(next && next.version, 30);
  if (before === after && !versionChanged) return null;
  const now = Date.now();
  if (after === 'off') {
    return {
      title: 'Voltamos ao ar',
      message: 'O XcreenFlix já está disponível novamente. Bom regresso!',
      type: 'announcement',
      priority: 'normal',
      link: '/',
      imageUrl: '',
      active: true,
      publishedAt: now
    };
  }
  if (after === 'update') {
    const version = str(next.version, 30);
    const message = str(next.message, 500) || TEXT.update.message;
    return {
      title: 'Nova atualização disponível',
      message: version ? `${message} Versão ${version}.` : message,
      type: 'update',
      priority: 'important',
      link: next.apkUrl || '/manutencao.html',
      imageUrl: '',
      active: true,
      publishedAt: now
    };
  }
  const emergency = next.emergency === true;
  const estimate = str(next.estimate, 100);
  const message = str(next.message, 500) || TEXT.maintenance.message;
  return {
    title: emergency ? 'Manutenção de emergência' : 'Manutenção ativada',
    message: estimate ? `${message} Previsão: ${estimate}.` : message,
    type: emergency ? 'security' : 'announcement',
    priority: emergency ? 'urgent' : 'important',
    link: '/manutencao.html',
    imageUrl: '',
    active: true,
    publishedAt: now
  };
}

async function publishTransition(previous, next, actor) {
  const item = transitionNotification(previous, next);
  if (!item) return null;
  try {
    const saved = await notifications.save(item, actor);
    return { id: saved.item.id, fcm: saved.fcm };
  } catch (error) {
    console.error('Maintenance notification failed', error && error.message ? error.message : error);
    return { ok: false, error: 'notification_failed' };
  }
}

const DEFAULTS = Object.freeze({
  mode: 'off',
  title: '',
  message: '',
  estimate: '',
  eta: null,
  version: '',
  type: TYPES[0],
  emergency: false,
  showEstimated: true,
  showVersion: true,
  updatedAt: 0,
  startedAt: 0,
  by: '',
  apkUrl: '',
  apkLocal: true
});

class MaintenanceError extends Error {
  constructor(message, status = 400, code = 'maintenance_invalid') {
    super(message);
    this.name = 'MaintenanceError';
    this.status = status;
    this.code = code;
  }
}

let memory = { ...DEFAULTS };
let memoryLog = [];
let cache = { state: { ...DEFAULTS }, log: [], at: 0, inFlight: null };

const str = (value, max) => String(value == null ? '' : value)
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
  .trim()
  .slice(0, max);

function cleanLog(value) {
  const rows = Array.isArray(value) ? value : [];
  return rows.map(row => {
    const item = row && typeof row === 'object' ? row : {};
    return {
      ts: Number(item.ts) || 0,
      mode: MODES.includes(item.mode) ? item.mode : 'off',
      by: str(item.by, 120),
      details: item.details && typeof item.details === 'object' ? {
        title: str(item.details.title, 100),
        type: str(item.details.type, 60),
        version: str(item.details.version, 30),
        emergency: item.details.emergency === true,
        eta: Number.isFinite(Number(item.details.eta)) ? Math.round(Number(item.details.eta)) : null
      } : {}
    };
  }).filter(item => item.ts > 0).slice(0, MAX_LOG);
}

function sanitizeStored(row) {
  const data = row && typeof row === 'object' ? row : {};
  const mode = MODES.includes(data.mode) ? data.mode : 'off';
  return {
    ...DEFAULTS,
    mode,
    title: str(data.title, 100),
    message: str(data.message, 500),
    estimate: str(data.estimate, 100),
    version: str(data.version, 30),
    type: TYPES.includes(data.type) ? data.type : TYPES[0],
    emergency: data.emergency === true,
    showEstimated: data.showEstimated !== false,
    showVersion: data.showVersion !== false,
    eta: Number.isFinite(Number(data.eta)) && Number(data.eta) > 0 ? Math.round(Number(data.eta)) : null,
    updatedAt: Number(data.updatedAt) || 0,
    startedAt: Number(data.startedAt) || 0,
    by: str(data.by, 120),
    apkUrl: str(data.apkUrl, 500),
    apkLocal: data.apkLocal !== false
  };
}

function sanitize(input, previous = DEFAULTS) {
  const body = input && typeof input === 'object' ? input : {};
  const next = { ...DEFAULTS, ...sanitizeStored(previous) };

  if ('mode' in body) {
    const mode = String(body.mode || '').toLowerCase();
    if (!MODES.includes(mode)) throw new MaintenanceError('Modo inválido. Usa off, maintenance ou update.');
    next.mode = mode;
  }
  if ('title' in body) next.title = str(body.title, 100);
  if ('message' in body) next.message = str(body.message, 500);
  if ('estimate' in body) next.estimate = str(body.estimate, 100);
  if ('version' in body) next.version = str(body.version, 30);
  if ('apkUrl' in body) {
    const raw = str(body.apkUrl, 500);
    if (raw) {
      let parsed;
      try { parsed = new URL(raw); } catch { throw new MaintenanceError('Link do APK inválido.'); }
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new MaintenanceError('O link do APK tem de começar por http:// ou https://.');
      next.apkUrl = parsed.toString();
    } else next.apkUrl = '';
  }
  if ('apkLocal' in body) next.apkLocal = body.apkLocal === true || body.apkLocal === 'true';
  if ('type' in body) {
    const type = str(body.type, 60);
    if (type && !TYPES.includes(type)) throw new MaintenanceError('Tipo de manutenção inválido.');
    next.type = type || TYPES[0];
  }
  for (const key of ['emergency', 'showEstimated', 'showVersion']) {
    if (key in body) next[key] = body[key] === true || body[key] === 'true';
  }
  if ('eta' in body) {
    if (body.eta === null || body.eta === '' || body.eta === 0) next.eta = null;
    else {
      const eta = Number(body.eta);
      if (!Number.isFinite(eta)) throw new MaintenanceError('Data de previsão inválida.');
      if (eta < Date.now() - 60000) throw new MaintenanceError('A previsão de conclusão deve estar no futuro.');
      if (eta > Date.now() + MAX_ETA_MS) throw new MaintenanceError('A previsão não pode passar de 30 dias.');
      next.eta = Math.round(eta);
    }
  }

  if (next.mode === 'off') {
    next.eta = null;
    next.emergency = false;
  } else {
    const fallback = TEXT[next.mode] || TEXT.maintenance;
    if (!next.title) next.title = fallback.title;
    if (!next.message) next.message = fallback.message;
    if (next.mode === 'update') next.emergency = false;
    if (next.mode === 'maintenance' && next.emergency) next.type = TYPES[1];
  }

  return next;
}

async function firebaseFetch(path, options = {}) {
  let token;
  try {
    token = await getFirebaseAdminAccessToken();
  } catch (error) {
    const wrapped = new MaintenanceError('Armazenamento de manutenção indisponível.', 503, 'maintenance_storage_unavailable');
    wrapped.cause = error;
    throw wrapped;
  }
  if (!token) {
    throw new MaintenanceError('Armazenamento de manutenção indisponível.', 503, 'maintenance_storage_unavailable');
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
  try {
    const response = await firebaseFetch('');
    if (response.status === 404) return { state: { ...DEFAULTS }, log: [] };
    if (!response.ok) throw new Error(`Firebase HTTP ${response.status}`);
    const data = await response.json().catch(() => ({}));
    return {
      state: sanitizeStored(data && data.state),
      log: cleanLog(data && data.log)
    };
  } catch (error) {
    if (error && error.code === 'maintenance_storage_unavailable') throw error;
    console.error('[MAINTENANCE] estado indisponível', { code: error && error.code || 'internal' });
    return { state: { ...DEFAULTS }, log: [] };
  }
}

async function current(force = false) {
  if (!force && Date.now() - cache.at < TTL_MS) return cache.state;
  if (cache.inFlight) return cache.inFlight;
  cache.inFlight = (async () => {
    try {
      const result = await readAll();
      cache = { state: result.state, log: result.log, at: Date.now(), inFlight: null };
    } catch (error) {
      cache = { state: cache.state, log: cache.log, at: Date.now() - TTL_MS + 3000, inFlight: null };
      throw error;
    }
    return cache.state;
  })();
  return cache.inFlight;
}

async function adminState(force = false) {
  if (force || Date.now() - cache.at >= TTL_MS) {
    try {
      const result = await readAll();
      cache = { state: result.state, log: result.log, at: Date.now(), inFlight: null };
    } catch (error) {
      if (error && error.code === 'maintenance_storage_unavailable') {
        return { state: { ...memory }, log: memoryLog.slice(0, MAX_LOG), types: TYPES, persistent: false };
      }
      throw error;
    }
  }
  return { state: cache.state, log: cache.log, types: TYPES, persistent: true };
}

async function update(input, actor) {
  const result = await adminState(true);
  const previous = result.state;
  const next = sanitize(input, previous);
  const now = Date.now();
  next.updatedAt = now;
  next.by = str(actor && actor.email, 120);
  if (next.mode !== 'off' && (previous.mode === 'off' || previous.mode !== next.mode)) next.startedAt = now;
  if (next.mode === 'off') next.startedAt = 0;

  if (!result.persistent) {
    memory = next;
    memoryLog = [{
      ts: now,
      mode: next.mode,
      by: next.by,
      details: { title: next.title, type: next.type, version: next.version, emergency: next.emergency, eta: next.eta }
    }, ...memoryLog].slice(0, MAX_LOG);
    const notification = await publishTransition(previous, next, actor);
    return { state: next, log: memoryLog.slice(0, MAX_LOG), types: TYPES, persistent: false, notification };
  }

  const log = [{
    ts: now,
    mode: next.mode,
    by: next.by,
    details: { title: next.title, type: next.type, version: next.version, emergency: next.emergency, eta: next.eta }
  }, ...(result.log || [])].slice(0, MAX_LOG);

  const saved = await firebaseFetch('state', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(next)
  });
  if (!saved.ok) throw new MaintenanceError('Não foi possível guardar a manutenção.', 502, 'maintenance_save_failed');

  const savedLog = await firebaseFetch('log', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(log)
  });
  if (!savedLog.ok) throw new MaintenanceError('Não foi possível guardar o histórico.', 502, 'maintenance_log_failed');

  cache = { state: next, log, at: Date.now(), inFlight: null };
  const notification = await publishTransition(previous, next, actor);
  return { state: next, log, types: TYPES, persistent: true, notification };
}

function publicState(state, now = Date.now()) {
  const data = state || DEFAULTS;
  const active = data.mode !== 'off';
  return {
    mode: data.mode,
    active,
    title: active ? data.title : '',
    message: active ? data.message : '',
    estimate: active && data.showEstimated ? data.estimate : '',
    eta: active && data.showEstimated ? data.eta : null,
    version: data.showVersion ? data.version : '',
    type: active ? data.type : '',
    apkUrl: active && data.mode === 'update' ? data.apkUrl : '',
    apkFallback: active && data.mode === 'update' && data.apkLocal ? '/downloads/XcreenFlix.apk' : '',
    emergency: active && data.emergency,
    startedAt: active ? data.startedAt : 0,
    updatedAt: data.updatedAt,
    serverNow: now
  };
}

module.exports = {
  MODES,
  TYPES,
  TEXT,
  MaintenanceError,
  sanitize,
  sanitizeStored,
  current,
  adminState,
  update,
  publicState,
  transitionNotification
};
