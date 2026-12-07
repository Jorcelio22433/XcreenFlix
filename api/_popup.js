'use strict';

/* Tela de aviso (popup com título, descrição e botão "Ver vídeo").
   Mesmo padrão da manutenção: estado no Firebase (só o servidor escreve), cache curto em memória
   e cópia local quando o armazenamento estiver indisponível. */

const { getFirebaseAdminAccessToken } = require('./_firebase-admin-auth');

const DATABASE_URL = String(process.env.FIREBASE_DB_URL || 'https://com-projeto-dos-adm-default-rtdb.firebaseio.com').replace(/\/+$/, '');
const PATH = String(process.env.XF_POPUP_PATH || 'popup').replace(/^\/+|\/+$/g, '');
const TIMEOUT_MS = Number(process.env.FIREBASE_TIMEOUT_MS) || 8000;
const TTL_MS = 10000;

const LIMITS = Object.freeze({ title: 80, message: 400, url: 500, button: 40 });

const FREQUENCIES = Object.freeze(['always', 'session', 'once']);

const DEFAULTS = Object.freeze({
  active: false,
  frequency: 'always',
  title: '',
  message: '',
  videoUrl: '',
  buttonLabel: 'Ver vídeo',
  id: 0,
  updatedAt: 0,
  by: ''
});

class PopupError extends Error {
  constructor(message, status = 400, code = 'popup_invalid') {
    super(message);
    this.name = 'PopupError';
    this.status = status;
    this.code = code;
  }
}

let memory = { ...DEFAULTS };
let cache = { state: { ...DEFAULTS }, at: 0, inFlight: null };

const str = (value, max) => String(value == null ? '' : value)
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
  .replace(/\r\n?/g, '\n')
  .trim()
  .slice(0, max);

/* só aceita http/https; devolve a URL normalizada ou '' */
function cleanUrl(value) {
  const raw = str(value, LIMITS.url);
  if (!raw) return '';
  let parsed;
  try { parsed = new URL(raw); } catch { return null; }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  return parsed.toString();
}

function sanitizeStored(row) {
  const data = row && typeof row === 'object' ? row : {};
  const url = cleanUrl(data.videoUrl);
  return {
    ...DEFAULTS,
    active: data.active === true,
    frequency: FREQUENCIES.includes(data.frequency) ? data.frequency : 'always',
    title: str(data.title, LIMITS.title),
    message: str(data.message, LIMITS.message),
    videoUrl: url || '',
    buttonLabel: str(data.buttonLabel, LIMITS.button) || 'Ver vídeo',
    id: Number(data.id) > 0 ? Math.round(Number(data.id)) : 0,
    updatedAt: Number(data.updatedAt) || 0,
    by: str(data.by, 120)
  };
}

/* body: o que o painel enviou. reshow=true (padrão) gera um novo "id" e o aviso volta a aparecer para quem já o fechou. */
function sanitize(input, previous = DEFAULTS, now = Date.now()) {
  const body = input && typeof input === 'object' ? input : {};
  const base = sanitizeStored(previous);
  const next = { ...base };

  if ('active' in body) next.active = body.active === true || body.active === 'true';
  if ('frequency' in body) {
    if (!FREQUENCIES.includes(body.frequency)) throw new PopupError('Escolhe quando a tela deve aparecer.');
    next.frequency = body.frequency;
  }
  if ('title' in body) next.title = str(body.title, LIMITS.title);
  if ('message' in body) next.message = str(body.message, LIMITS.message);
  if ('videoUrl' in body) {
    const url = cleanUrl(body.videoUrl);
    if (url === null) throw new PopupError('O link do vídeo é inválido. Começa por http:// ou https://.');
    next.videoUrl = url;
  }
  if ('buttonLabel' in body) next.buttonLabel = str(body.buttonLabel, LIMITS.button) || 'Ver vídeo';

  if (next.active) {
    if (!next.title) throw new PopupError('Preenche o título.');
    if (!next.message) throw new PopupError('Preenche a descrição.');
  }

  const reshow = !('reshow' in body) || body.reshow === true || body.reshow === 'true';
  next.id = reshow || !base.id ? Math.round(now) : base.id;
  return next;
}

async function firebaseFetch(path, options = {}) {
  let token;
  try {
    token = await getFirebaseAdminAccessToken();
  } catch (error) {
    const wrapped = new PopupError('Armazenamento da tela de aviso indisponível.', 503, 'popup_storage_unavailable');
    wrapped.cause = error;
    throw wrapped;
  }
  if (!token) throw new PopupError('Armazenamento da tela de aviso indisponível.', 503, 'popup_storage_unavailable');
  const suffix = path ? `/${path}` : '';
  const url = `${DATABASE_URL}/${PATH}${suffix}.json?access_token=${encodeURIComponent(token)}`;
  return fetch(url, {
    ...options,
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { Accept: 'application/json', ...(options.headers || {}) }
  });
}

async function readState() {
  try {
    const response = await firebaseFetch('state');
    if (response.status === 404) return { ...DEFAULTS };
    if (!response.ok) throw new Error(`Firebase HTTP ${response.status}`);
    return sanitizeStored(await response.json().catch(() => ({})));
  } catch (error) {
    if (error && error.code === 'popup_storage_unavailable') throw error;
    console.error('[POPUP] estado indisponível', { code: error && error.code || 'internal' });
    return { ...DEFAULTS };
  }
}

async function current(force = false) {
  if (!force && Date.now() - cache.at < TTL_MS) return cache.state;
  if (cache.inFlight) return cache.inFlight;
  cache.inFlight = (async () => {
    try {
      cache = { state: await readState(), at: Date.now(), inFlight: null };
    } catch (error) {
      cache = { state: cache.state, at: Date.now() - TTL_MS + 3000, inFlight: null };
      throw error;
    }
    return cache.state;
  })();
  return cache.inFlight;
}

async function adminState(force = false) {
  if (force || Date.now() - cache.at >= TTL_MS) {
    try {
      cache = { state: await readState(), at: Date.now(), inFlight: null };
    } catch (error) {
      if (error && error.code === 'popup_storage_unavailable') return { state: { ...memory }, persistent: false };
      throw error;
    }
  }
  return { state: cache.state, persistent: true };
}

async function update(input, actor) {
  const result = await adminState(true);
  const now = Date.now();
  const next = sanitize(input, result.state, now);
  next.updatedAt = now;
  next.by = str(actor && actor.email, 120);

  if (!result.persistent) {
    memory = next;
    return { state: next, persistent: false };
  }

  const saved = await firebaseFetch('state', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(next)
  });
  if (!saved.ok) throw new PopupError('Não foi possível guardar a tela de aviso.', 502, 'popup_save_failed');
  cache = { state: next, at: Date.now(), inFlight: null };
  return { state: next, persistent: true };
}

/* o que os visitantes recebem: só o necessário, e nada quando está desligada ou incompleta */
function publicState(state, now = Date.now()) {
  const data = state || DEFAULTS;
  const live = data.active === true && !!data.title && !!data.message;
  if (!live) return { active: false, serverNow: now };
  return {
    active: true,
    frequency: FREQUENCIES.includes(data.frequency) ? data.frequency : 'always',
    id: String(data.id || data.updatedAt || 1),
    title: data.title,
    message: data.message,
    videoUrl: data.videoUrl || '',
    buttonLabel: data.buttonLabel || 'Ver vídeo',
    updatedAt: data.updatedAt,
    serverNow: now
  };
}

module.exports = {
  LIMITS,
  FREQUENCIES,
  PopupError,
  sanitize,
  sanitizeStored,
  cleanUrl,
  current,
  adminState,
  update,
  publicState
};
