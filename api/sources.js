const {
  resolveSmartSources,
  resolveTmdbCandidate,
  normalizeKind,
  normalizeSlug,
  normalizeTmdb,
  normalizeSeason,
  normalizeEpisode
} = require('./_smartplay');
const { resolveHyperSources, hyperBlocked } = require('./_hyper');
const { resolveOrblueSources, debugOrblue, debugResolve } = require('./_orblue');
const { playPathAsync, externalPlayPathAsync, signSession, verifySession: verifySignedSession, PLAY_TTL_MS } = require('./_security');
const crypto = require('crypto');
const { rateLimitResult, clientIp, rateKey } = require('./_ratelimit');
const { APP_ID, CERT, TOKEN_TTL_MS, signAppToken, verifyAppToken } = require('./_app-token');
const { getFirebaseAdminAccessToken } = require('./_firebase-admin-auth');
const maintenance = require('./_maintenance');
const analytics = require('./_analytics');
const popup = require('./_popup');
const notifications = require('./_notifications');
const fcmDevices = require('./_fcm-devices');
const webPush = require('./_web-push');
const {
  signEmbed,
  verifyEmbed,
  signSiteKey,
  verifySiteKey,
  cleanSiteName,
  siteKeyAllowsDomain,
  signServerToken,
  verifyServerToken,
  domainHash
} = require('./_embed');

const KINDS = new Set(['filmes', 'series', 'animes', 'doramas', 'novelas']);
const FIREBASE_API_KEY = String(process.env.FIREBASE_WEB_API_KEY || '');
const ADMIN_EMAIL = String(process.env.XF_ADMIN_EMAIL || '').toLowerCase();
const MAIN_DOMAIN = 'xcreenflix.vercel.app';
const MAIN_DOMAIN_HASH = domainHash(MAIN_DOMAIN).toString('hex');
const WILDCARD_DOMAIN_HASH = domainHash('*').toString('hex');
const SERVER_TOKEN_MAX_SECONDS = 300;

function first(value) {
  return Array.isArray(value) ? value[0] : value;
}

async function secureSources(list, sessionId, withExternal = false, stateless = false) {
  const secured = await Promise.all((Array.isArray(list) ? list : []).map(async source => {
    const { url, ...rest } = source || {};
    try {
      const play = stateless
        ? await externalPlayPathAsync(url, sessionId)
        : await playPathAsync(url, sessionId);
      let external = '';
      if (withExternal) {
        try { external = await externalPlayPathAsync(url, sessionId); } catch {}
      }
      return { ...rest, play, ...(external ? { external } : {}) };
    } catch {
      return null;
    }
  }));
  return secured.filter(Boolean);
}

function wantsHyper(query) {
  const value = String(first(query.hyper) || '').toLowerCase();
  return value === '1' || value === 'true' || value === 'hyper';
}

function wantsOrblue(query) {
  const value = String(first(query.orblue) || '').toLowerCase();
  return value === '1' || value === 'true' || value === 'orblue';
}

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise(resolve => { timer = setTimeout(() => resolve(null), ms); });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function resolveCatalogSources(query) {
  let data = null;
  let catalogError = null;
  let hyperUnavailable = false;
  try {
    data = await resolveSmartSources(query);
  } catch (error) {
    catalogError = error;
  }

  if (wantsHyper(query)) {
    if (hyperBlocked()) {
      hyperUnavailable = true;
    } else {
      try {
        const hyper = await resolveHyperSources(query, data);
        if (hyper && Array.isArray(hyper.sources) && hyper.sources.length) {
          data = data && Array.isArray(data.sources) && data.sources.length
            ? { ...data, sources: data.sources.concat(hyper.sources) }
            : hyper;
        }
      } catch (error) {
        if (error && error.code === 'hyper_app_required') hyperUnavailable = true;
      }
      if (hyperBlocked()) hyperUnavailable = true;
    }
  }

  if (wantsHyper(query) || wantsOrblue(query)) {
    const orblueTrace = [];
    try {
      const orblue = await withTimeout(resolveOrblueSources(query, orblueTrace).catch(() => null), 9000);
      if (orblue && Array.isArray(orblue.sources) && orblue.sources.length) {
        data = data && Array.isArray(data.sources) && data.sources.length
          ? { ...data, sources: data.sources.concat(orblue.sources) }
          : orblue;
      } else if (data && first(query.debug)) {
        data = { ...data, orblue_trace: orblueTrace };
      }
    } catch (error) {
      if (data && first(query.debug)) data = { ...data, orblue_trace: orblueTrace };
    }
  }

  const decorate = value => (value && hyperUnavailable ? { ...value, hyper_unavailable: true } : value);

  if (data && Array.isArray(data.sources) && data.sources.length) return decorate(data);
  if (catalogError) throw catalogError;
  return decorate(data);
}

function send(res, status, body) {
  if (typeof res.status === 'function') {
    res.status(status).json(body);
  } else {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(body));
  }
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function normalizeOrigin(value) {
  try {
    const url = new URL(String(value || ''));
    if (url.protocol !== 'https:' || url.username || url.password ||
        url.pathname !== '/' || url.search || url.hash) return '';
    return url.origin;
  } catch {
    return '';
  }
}

function siteOrigin(req) {
  const configured = normalizeOrigin(String(process.env.XF_SITE_URL || '').trim());
  if (configured) return configured;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0].trim().toLowerCase();
  if (!/^[a-z0-9.-]+(?::\d+)?$/.test(host)) return 'https://xcreenflix.vercel.app';
  return normalizeOrigin(`https://${host}`) || 'https://xcreenflix.vercel.app';
}

function normalizeDomain(value) {
  const raw = String(value || '').trim().toLowerCase();
  if (!raw || raw === '*') return '*';
  try {
    const url = new URL(raw.includes('://') ? raw : 'https://' + raw);
    return url.hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

const MAIN_HOST = normalizeDomain(MAIN_DOMAIN);
const ALLOWED_EMBED_DOMAINS = String(process.env.XF_ALLOWED_EMBED_DOMAINS || '')
  .split(',')
  .map(normalizeDomain)
  .filter(domain => domain && domain !== '*');

function originHost(value) {
  try {
    const url = new URL(String(value || ''));
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
    return url.hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

function hostMatchesDomain(host, domain) {
  if (!host || !domain || domain === '*') return false;
  return host === domain || host.endsWith('.' + domain);
}

function allowlistAllowsHost(host) {
  if (!host) return false;
  if (!ALLOWED_EMBED_DOMAINS.length) return true;
  return ALLOWED_EMBED_DOMAINS.some(domain => hostMatchesDomain(host, domain));
}

function requestOriginHost(req) {
  const origin = String(req.headers.origin || '').trim();
  if (origin) {
    const host = originHost(origin);
    if (host) return host;
  }
  const referer = String(req.headers.referer || '').trim();
  return originHost(referer);
}

function sourceClientAllowed(req) {
  const host = requestOriginHost(req);
  const fetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  if (fetchSite === 'same-origin' || fetchSite === 'same-site') return true;
  return host === MAIN_HOST;
}

function appTokenFromRequest(req) {
  const query = req.query || {};
  return String(
    first(req.headers && (req.headers['x-xf-app-token'] || req.headers['x-app-token'])) ||
    first(query.app_token) ||
    first(query.token) ||
    ''
  );
}

function requireSourceAccess(req, res) {
  if (!verifyAppToken(appTokenFromRequest(req), 'sources')) {
    res.setHeader('Cache-Control', 'no-store');
    send(res, 401, {
      error: 'app_token_required',
      message: 'Token do app necessário para acessar este conteúdo.',
      scope: 'sources'
    });
    return false;
  }
  if (!sourceClientAllowed(req)) {
    res.setHeader('Cache-Control', 'no-store');
    send(res, 403, {
      error: 'source_access_denied',
      message: 'Esta origem não pode acessar os servidores diretamente.'
    });
    return false;
  }
  return true;
}

function sameOriginEmbedParent(req) {
  if (originHost(req.headers.referer) !== MAIN_HOST) return '';
  return originHost(req.headers['x-xf-embed-origin']);
}

function browserHostAllowed(req, allowsHost) {
  const parent = sameOriginEmbedParent(req);
  if (parent) return allowlistAllowsHost(parent) && allowsHost(parent);
  const host = requestOriginHost(req);
  if (!host || host === MAIN_HOST) return false;
  return allowlistAllowsHost(host) && allowsHost(host);
}

function embedDomainAllowed(domain) {
  return !!domain && domain !== '*' && allowlistAllowsHost(domain);
}

const TMDB_ID_DOMAINS = String(process.env.XF_TMDB_ID_DOMAINS || '')
  .split(',')
  .map(normalizeDomain)
  .filter(Boolean);

function siteUsesTmdbIds(req) {
  const parent = originHost(req.headers['x-xf-embed-origin']);
  if (!parent) return false;
  return TMDB_ID_DOMAINS.some(domain => hostMatchesDomain(parent, domain));
}

const SESSION_COOKIE = 'xf_sess';
const SESSION_TTL_MS = 30 * 60 * 1000;
const RTDB = String(process.env.FIREBASE_DB_URL || 'https://com-projeto-dos-adm-default-rtdb.firebaseio.com').replace(/\/+$/, '');

function hashValue(value) {
  return crypto.createHash('sha256').update(String(value || '')).digest('hex').slice(0, 24);
}


function cookieValue(req, name) {
  const raw = String(req.headers.cookie || '');
  for (const part of raw.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    if (part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return '';
}

function sessionUa(req) {
  return hashValue(String(req.headers['user-agent'] || ''));
}

function verifySession(req) {
  const payload = verifySignedSession(cookieValue(req, SESSION_COOKIE));
  if (!payload || payload.ua !== sessionUa(req)) return null;
  return payload;
}

function setSessionCookie(req, res, token, crossSite = false) {
  const secure = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim() !== 'http';
  const sameSite = crossSite ? 'None' : 'Lax';
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=${sameSite}; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}${secure ? '; Secure' : ''}`);
}

function clearSessionCookie(req, res, crossSite = false) {
  const secure = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim() !== 'http';
  const sameSite = crossSite ? 'None' : 'Lax';
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=${sameSite}; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT${secure ? '; Secure' : ''}`);
}

function newSession(req, res, crossSite = false) {
  const sid = crypto.randomBytes(32).toString('hex');
  const token = signSession({ sid, ua: sessionUa(req) }, SESSION_TTL_MS);
  setSessionCookie(req, res, token, crossSite);
  return { sid, ua: sessionUa(req), e: Date.now() + SESSION_TTL_MS };
}

function ensureSession(req, res, crossSite = false) {
  const current = verifySession(req);
  if (current) return current;
  return newSession(req, res, crossSite);
}


async function enforceDistributedLimits(res, checks, windowSec = 600) {
  const results = await Promise.all(checks.map(([bucket, id, limit]) => rateLimitResult(bucket, id, limit, windowSec)));
  const result = results.find(item => item.status !== 'allowed');
  if (!result) return true;
  const unavailable = result.status === 'unavailable';
  res.setHeader('Retry-After', unavailable ? '30' : String(windowSec));
  send(res, unavailable ? 503 : 429, {
    error: unavailable ? 'rate_limit_service_unavailable' : 'rate_limited',
    message: unavailable ? 'Proteção temporariamente indisponível. Tente novamente.' : 'Muitos pedidos. Tente novamente mais tarde.'
  });
  return false;
}

async function enforceDistributedLimit(res, bucket, id, limit, windowSec = 600) {
  return enforceDistributedLimits(res, [[bucket, id, limit]], windowSec);
}


async function sendSession(req, res) {
  if (!(await enforceDistributedLimit(res, 'sess', hashValue(clientIp(req)), 30))) return;
  const session = ensureSession(req, res, false);
  return send(res, 200, {
    ok: true,
    expires_at: new Date(session.e).toISOString()
  });
}

async function verifyAdmin(req) {
  const header = String(req.headers.authorization || '');
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) return null;
  try {
    const response = await fetch(
      'https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + encodeURIComponent(FIREBASE_API_KEY),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: match[1] }),
        signal: AbortSignal.timeout(8000)
      }
    );
    if (!response.ok) return null;
    const data = await response.json();
    const user = Array.isArray(data.users) ? data.users[0] : null;
    if (!user) return null;
    const email = String(user.email || '').toLowerCase();
    if (email !== ADMIN_EMAIL || user.emailVerified !== true || user.disabled === true || !user.localId) return null;
    return { uid: user.localId, email, token: match[1] };
  } catch {
    return null;
  }
}

async function authorizeGenerator(req, res) {
  const admin = await verifyAdmin(req);
  if (admin) return { admin };
  send(res, 403, { error: 'forbidden', message: 'Autenticação administrativa necessária.' });
  return null;
}

/* O token de login do Firebase (ID token) vai em ?auth=. O cabeçalho "Authorization: Bearer"
   do Realtime Database só aceita token OAuth2 de conta de serviço, e por isso o registro,
   a lista e a remoção eram recusados. */
function rtdbAdminUrl(admin, path) {
  return `${RTDB}${path}?auth=${encodeURIComponent(admin.token)}`;
}

function rtdbAdminHeaders(admin, extra = {}) {
  return { ...extra };
}

async function rtdbFail(label, response) {
  let detail = '';
  try { detail = String(await response.text()).slice(0, 200); } catch {}
  console.error(label, response.status, detail);
}

async function saveAdminEmbed(admin, record) {
  try {
    const response = await fetch(rtdbAdminUrl(admin, `/users/${encodeURIComponent(admin.uid)}/embeds.json`), {
      method: 'POST',
      headers: rtdbAdminHeaders(admin, { 'Content-Type': 'application/json' }),
      body: JSON.stringify(record),
      signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) { await rtdbFail('saveAdminEmbed', response); return null; }
    const data = await response.json().catch(() => ({}));
    return String(data && data.name || '');
  } catch (error) {
    console.error('saveAdminEmbed', error && error.message ? error.message : error);
    return null;
  }
}

async function sendAdminCheck(req, res) {
  if (!(await enforceDistributedLimit(res, 'admincheck', hashValue(clientIp(req)), 60))) return;
  const admin = await verifyAdmin(req);
  if (!admin) return send(res, 403, { error: 'forbidden' });
  return send(res, 200, { admin: true, uid: admin.uid });
}

async function sendAdminEmbeds(req, res) {
  const admin = await verifyAdmin(req);
  if (!admin) return send(res, 403, { error: 'forbidden' });
  if (!(await enforceDistributedLimit(res, 'adminlist', hashValue(admin.uid), 120))) return;
  try {
    const response = await fetch(rtdbAdminUrl(admin, `/users/${encodeURIComponent(admin.uid)}/embeds.json`), {
      signal: AbortSignal.timeout(8000),
      headers: rtdbAdminHeaders(admin)
    });
    if (!response.ok) { await rtdbFail('adminEmbeds', response); return send(res, 502, { error: 'list_failed', message: 'Não foi possível carregar os registros.' }); }
    const data = await response.json().catch(() => ({}));
    const items = Object.entries(data && typeof data === 'object' ? data : {}).map(([key, item]) => {
      const row = item && typeof item === 'object' ? item : {};
      const url = /^https?:\/\//i.test(String(row.url || '')) ? String(row.url) : '';
      return {
        key,
        client: String(row.client || ''),
        domain: String(row.domain || '*'),
        type: String(row.type || ''),
        kind: String(row.kind || ''),
        id: String(row.id || ''),
        season: Number(row.season || 0),
        episode: Number(row.episode || 0),
        ttl: Number(row.ttl || 0),
        url,
        expires_at: row.expires_at || null,
        createdAt: Number(row.createdAt || 0)
      };
    }).sort((a, b) => b.createdAt - a.createdAt);
    return send(res, 200, { items });
  } catch {
    return send(res, 502, { error: 'list_failed', message: 'Não foi possível carregar os registros.' });
  }
}

/* Lista de usuários (perfis gravados em users/{uid}/profile). Só o admin autenticado acessa.
   Usa a conta de serviço quando configurada; senão tenta com o token do próprio admin. */
async function sendAdminUsers(req, res) {
  const admin = await verifyAdmin(req);
  if (!admin) return send(res, 403, { error: 'forbidden' });
  if (!(await enforceDistributedLimit(res, 'adminusers', hashValue(admin.uid), 60))) return;
  let bearer = '';
  try { bearer = (await getFirebaseAdminAccessToken()) || ''; } catch {}
  const dbUrl = path => bearer
    ? `${RTDB}${path}${path.includes('?') ? '&' : '?'}access_token=${encodeURIComponent(bearer)}`
    : `${RTDB}${path}${path.includes('?') ? '&' : '?'}auth=${encodeURIComponent(admin.token)}`;
  try {
    const shallow = await fetch(dbUrl('/users.json?shallow=true'), { cache: 'no-store', signal: AbortSignal.timeout(10000) });
    if (!shallow.ok) {
      await rtdbFail('adminUsers', shallow);
      return send(res, 502, { error: 'list_failed', message: 'Não foi possível ler os usuários. Verifique FIREBASE_SERVICE_ACCOUNT_JSON ou as regras do banco.' });
    }
    const keys = Object.keys((await shallow.json().catch(() => ({}))) || {}).slice(0, 1000);
    const items = [];
    for (let i = 0; i < keys.length; i += 25) {
      const chunk = keys.slice(i, i + 25);
      const rows = await Promise.all(chunk.map(async uid => {
        try {
          const [r, favRes] = await Promise.all([
            fetch(dbUrl(`/users/${encodeURIComponent(uid)}/profile.json`), { cache: 'no-store', signal: AbortSignal.timeout(8000) }),
            fetch(dbUrl(`/users/${encodeURIComponent(uid)}/favorites.json?shallow=true`), { cache: 'no-store', signal: AbortSignal.timeout(8000) }).catch(() => null)
          ]);
          if (!r.ok) return null;
          let favorites = 0;
          if (favRes && favRes.ok) {
            const favs = await favRes.json().catch(() => null);
            favorites = favs && typeof favs === 'object' ? Object.keys(favs).length : 0;
          }
          const p = await r.json().catch(() => null);
          if (!p || typeof p !== 'object') return null;
          return {
            uid,
            name: String(p.name || '').slice(0, 120),
            email: String(p.email || '').slice(0, 160),
            photo: /^https:\/\//i.test(String(p.photo || '')) ? String(p.photo).slice(0, 400) : '',
            createdAt: Number(p.createdAt) || 0,
            lastLoginAt: Number(p.lastLoginAt) || 0,
            favorites
          };
        } catch { return null; }
      }));
      rows.forEach(row => { if (row) items.push(row); });
    }
    items.sort((a, b) => (b.lastLoginAt || b.createdAt) - (a.lastLoginAt || a.createdAt));
    return send(res, 200, { total: items.length, favoritesTotal: items.reduce((n, u) => n + (u.favorites || 0), 0), items });
  } catch (error) {
    console.error('adminUsers', error && error.message ? error.message : error);
    return send(res, 502, { error: 'list_failed', message: 'Não foi possível carregar os usuários.' });
  }
}

async function deleteAdminEmbed(req, res, query) {
  const admin = await verifyAdmin(req);
  if (!admin) return send(res, 403, { error: 'forbidden' });
  const key = String(first(query.key) || first(query.id) || '');
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(key)) return send(res, 400, { error: 'invalid_key' });
  if (!(await enforceDistributedLimit(res, 'admindel', hashValue(admin.uid), 60))) return;
  try {
    const response = await fetch(rtdbAdminUrl(admin, `/users/${encodeURIComponent(admin.uid)}/embeds/${encodeURIComponent(key)}.json`), {
      method: 'DELETE',
      headers: rtdbAdminHeaders(admin),
      signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) { await rtdbFail('deleteEmbed', response); return send(res, 502, { error: 'delete_failed', message: 'Não foi possível remover o registro.' }); }
    return send(res, 200, { ok: true });
  } catch {
    return send(res, 502, { error: 'delete_failed', message: 'Não foi possível remover o registro.' });
  }
}

/* Estatísticas: registo público de cliques (sem quebrar a página se o armazenamento falhar). */
async function recordAnalytics(req, res) {
  if (!(await enforceDistributedLimit(res, 'track', hashValue(clientIp(req)), 150, 600))) return;
  const body = await readJsonBody(req);
  try {
    await analytics.record(body, { ip: clientIp(req), ua: req.headers['user-agent'] });
    return send(res, 200, { ok: true });
  } catch (error) {
    console.error('analytics', error && error.message ? error.message : error);
    return send(res, 200, { ok: false });
  }
}

async function saveAdminStatsCycle(req, res) {
  const admin = await verifyAdmin(req);
  if (!admin) return send(res, 403, { error: 'forbidden' });
  if (!(await enforceDistributedLimit(res, 'adminstatscycle', hashValue(admin.uid), 30))) return;
  try {
    const body = await readJsonBody(req);
    const cycle = await analytics.setCycleDays(body && body.days);
    return send(res, 200, { ok: true, cycle: analytics.cycleInfo(cycle) });
  } catch (error) {
    console.error('adminStatsCycle', error && error.message ? error.message : error);
    return send(res, error.status || 502, {
      error: error.code || 'stats_cycle_failed',
      message: error.status ? error.message : 'Não foi possível mudar o período.'
    });
  }
}

async function sendAdminStats(req, res, query) {
  const admin = await verifyAdmin(req);
  if (!admin) return send(res, 403, { error: 'forbidden' });
  if (!(await enforceDistributedLimit(res, 'adminstats', hashValue(admin.uid), 120))) return;
  try {
    const data = await analytics.summary();
    return send(res, 200, data);
  } catch (error) {
    console.error('adminStats', error && error.message ? error.message : error);
    return send(res, 502, { error: 'stats_failed', message: 'Não foi possível carregar as estatísticas.' });
  }
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string' && req.body.trim()) {
    try { return JSON.parse(req.body); } catch { return {}; }
  }
  return {};
}

async function sendMaintenanceStatus(req, res) {
  try {
    const state = await maintenance.current();
    return send(res, 200, { status: true, ...maintenance.publicState(state) });
  } catch {
    return send(res, 200, { status: true, ...maintenance.publicState(null) });
  }
}

async function sendMaintenanceAdmin(req, res) {
  const admin = await verifyAdmin(req);
  if (!admin) return send(res, 403, { error: 'forbidden' });
  if (!(await enforceDistributedLimit(res, 'maintread', hashValue(admin.uid), 120))) return;
  try {
    const result = await maintenance.adminState(true);
    return send(res, 200, { status: true, ...result });
  } catch (error) {
    return send(res, error.status || 502, {
      error: error.code || 'maintenance_unavailable',
      message: error.message || 'Não foi possível ler o estado da manutenção.'
    });
  }
}

async function registerFcmDevice(req, res) {
  if (!(await enforceDistributedLimit(res, 'fcmreg', hashValue(clientIp(req)), 30))) return;
  const body = await readJsonBody(req);
  const token = String(body.token == null ? '' : body.token).trim().slice(0, 4096);
  const topicOk = body.topicOk === true;
  const error = String(body.error == null ? '' : body.error).trim().slice(0, 300);
  const app = String(body.app == null ? '' : body.app).trim().slice(0, 40);
  const stage = String(body.stage == null ? '' : body.stage).trim().slice(0, 30);
  const notifications = body.notifications === true;
  const channel = String(body.channel == null ? '' : body.channel).trim().slice(0, 20);
  try {
    const saved = await fcmDevices.save(token, { topicOk, error, app, stage, notifications, channel });
    return send(res, saved ? 200 : 502, { ok: saved });
  } catch {
    return send(res, 502, { ok: false, error: 'fcm_register_failed' });
  }
}

async function saveMaintenance(req, res) {
  const admin = await verifyAdmin(req);
  if (!admin) return send(res, 403, { error: 'forbidden' });
  if (!(await enforceDistributedLimit(res, 'maintwrite', hashValue(admin.uid), 30))) return;
  try {
    const body = await readJsonBody(req);
    const result = await maintenance.update(body, admin);
    return send(res, 200, { status: true, ...result });
  } catch (error) {
    return send(res, error.status || 400, {
      error: error.code || 'maintenance_invalid',
      message: error.message || 'Não foi possível publicar a manutenção.'
    });
  }
}


async function sendPopupStatus(req, res) {
  try {
    const state = await popup.current();
    return send(res, 200, { status: true, ...popup.publicState(state) });
  } catch {
    return send(res, 200, { status: true, ...popup.publicState(null) });
  }
}

async function sendPopupAdmin(req, res) {
  const admin = await verifyAdmin(req);
  if (!admin) return send(res, 403, { error: 'forbidden' });
  if (!(await enforceDistributedLimit(res, 'popupread', hashValue(admin.uid), 120))) return;
  try {
    const result = await popup.adminState(true);
    return send(res, 200, { status: true, limits: popup.LIMITS, ...result });
  } catch (error) {
    return send(res, error.status || 502, {
      error: error.code || 'popup_unavailable',
      message: error.message || 'Não foi possível ler a tela de aviso.'
    });
  }
}

async function savePopup(req, res) {
  const admin = await verifyAdmin(req);
  if (!admin) return send(res, 403, { error: 'forbidden' });
  if (!(await enforceDistributedLimit(res, 'popupwrite', hashValue(admin.uid), 30))) return;
  try {
    const body = await readJsonBody(req);
    const result = await popup.update(body, admin);
    return send(res, 200, { status: true, limits: popup.LIMITS, ...result });
  } catch (error) {
    return send(res, error.status || 400, {
      error: error.code || 'popup_invalid',
      message: error.message || 'Não foi possível publicar a tela de aviso.'
    });
  }
}


async function sendWebPushKey(req, res) {
  if (!(await enforceDistributedLimit(res, 'webpushkey', hashValue(clientIp(req)), 120))) return;
  if (!webPush.configuredReady()) return send(res, 503, { error: 'web_push_unavailable' });
  return send(res, 200, { publicKey: webPush.publicKey() });
}

async function saveWebPushSubscription(req, res) {
  if (!(await enforceDistributedLimit(res, 'webpushsub', hashValue(clientIp(req)), 60))) return;
  const body = await readJsonBody(req);
  try {
    const saved = await webPush.save(body.subscription, {
      userAgent: String(req.headers['user-agent'] || '')
    });
    return send(res, saved ? 200 : 400, saved ? { ok: true } : { error: 'invalid_subscription' });
  } catch {
    return send(res, 502, { error: 'web_push_storage_failed' });
  }
}

async function deleteWebPushSubscription(req, res) {
  if (!(await enforceDistributedLimit(res, 'webpushsub', hashValue(clientIp(req)), 60))) return;
  const body = await readJsonBody(req);
  try {
    await webPush.remove(body.endpoint);
    return send(res, 200, { ok: true });
  } catch {
    return send(res, 502, { error: 'web_push_storage_failed' });
  }
}

async function sendNotifications(req, res) {
  if (!(await enforceDistributedLimit(res, 'notif', hashValue(clientIp(req)), 120))) return;
  try {
    const items = await notifications.listPublic();
    return send(res, 200, { status: true, items, serverNow: Date.now() });
  } catch (error) {
    return send(res, error.status || 502, {
      error: error.code || 'notifications_unavailable',
      message: error.message || 'Não foi possível carregar as notificações.'
    });
  }
}

async function sendAdminNotifications(req, res) {
  const admin = await verifyAdmin(req);
  if (!admin) return send(res, 403, { error: 'forbidden' });
  if (!(await enforceDistributedLimit(res, 'notifread', hashValue(admin.uid), 120))) return;
  try {
    const items = await notifications.listAdmin();
    return send(res, 200, { status: true, items, serverNow: Date.now() });
  } catch (error) {
    return send(res, error.status || 502, {
      error: error.code || 'notifications_unavailable',
      message: error.message || 'Não foi possível carregar as notificações.'
    });
  }
}

async function saveNotification(req, res) {
  const admin = await verifyAdmin(req);
  if (!admin) return send(res, 403, { error: 'forbidden' });
  if (!(await enforceDistributedLimit(res, 'notifwrite', hashValue(admin.uid), 30))) return;
  try {
    const body = await readJsonBody(req);
    const result = await notifications.save(body, admin);
    return send(res, 200, { status: true, ...result });
  } catch (error) {
    return send(res, error.status || 400, {
      error: error.code || 'notifications_invalid',
      message: error.message || 'Não foi possível guardar a notificação.'
    });
  }
}

async function deleteNotification(req, res) {
  const admin = await verifyAdmin(req);
  if (!admin) return send(res, 403, { error: 'forbidden' });
  if (!(await enforceDistributedLimit(res, 'notifwrite', hashValue(admin.uid), 30))) return;
  try {
    const body = await readJsonBody(req);
    const result = await notifications.remove(first(body.id) || first(req.query && req.query.key));
    return send(res, 200, { status: true, ...result });
  } catch (error) {
    return send(res, error.status || 400, {
      error: error.code || 'notifications_invalid',
      message: error.message || 'Não foi possível remover a notificação.'
    });
  }
}

async function resolveTokenContent(query, kind) {
  let slug = normalizeSlug(first(query.id) || first(query.slug));
  if (!/^[a-z0-9-]+$/.test(slug)) slug = '';
  if (slug) return { slug, kind };
  const tmdb = normalizeTmdb(first(query.tmdb) || first(query.tmdb_id));
  if (!tmdb) return { slug: '', kind };
  const hasEpisode = normalizeSeason(first(query.season) || first(query.temporada))
    || normalizeEpisode(first(query.episode) || first(query.episodio));
  const resolved = await resolveTmdbCandidate(tmdb, kind || (hasEpisode ? 'series' : ''), first(query.type));
  return resolved
    ? { slug: normalizeSlug(resolved.id), kind: resolved.kind || kind }
    : { slug: '', kind };
}

async function sendEmbedUrl(req, res, query) {
  const auth = await authorizeGenerator(req, res);
  if (!auth) return;
  if (!(await enforceDistributedLimit(res, 'admingen', hashValue(auth.admin.uid), 120))) return;

  const rawKind = String(first(query.kind) || '').toLowerCase();
  const auto = !rawKind || rawKind === 'auto' || rawKind === 'todos';
  let kind = auto ? '' : normalizeKind(rawKind);
  if (!auto && !KINDS.has(kind)) return send(res, 400, { error: 'invalid_id' });
  let slug = normalizeSlug(first(query.id) || first(query.slug));
  if (!/^[a-z0-9-]+$/.test(slug)) slug = '';
  if (!slug) {
    const resolved = await resolveTokenContent(query, kind);
    slug = resolved.slug;
    kind = resolved.kind || kind;
    if (!slug) {
      return send(res, 404, {
        error: 'not_found',
        message: 'Título não encontrado no catálogo.'
      });
    }
  }
  const season = normalizeSeason(first(query.season) || first(query.temporada));
  const episode = normalizeEpisode(first(query.episode) || first(query.episodio));
  if (!auto && kind !== 'filmes' && (!season || !episode)) {
    return send(res, 400, {
      error: 'invalid_episode',
      message: 'Informe season e episode para séries, animes, doramas e novelas.'
    });
  }

  const domain = normalizeDomain(first(query.domain));
  if (!domain || domain === '*') return send(res, 400, { error: 'invalid_domain', message: 'Informe o domínio do site.' });

  const ttlMinutes = clamp(parseInt(first(query.ttl) || '1440', 10) || 1440, 1, 525600);
  const siteName = cleanSiteName(first(query.client));
  const token = signEmbed({
    k: kind,
    s: slug,
    se: season,
    ep: episode,
    d: domain,
    t: String(first(query.title) || '').trim(),
    n: siteName
  }, ttlMinutes * 60 * 1000);

  const brandQuery = siteName ? '&brand=' + encodeURIComponent(siteName) : '';
  const result = {
    url: `${siteOrigin(req)}/embed.html?token=${encodeURIComponent(token)}${brandQuery}`,
    token,
    expires_at: new Date(Date.now() + ttlMinutes * 60 * 1000).toISOString()
  };
  if (first(query.save) === '1') {
    if (!auth.admin) return send(res, 400, { error: 'admin_required' });
    const saved = await saveAdminEmbed(auth.admin, {
      client: siteName,
      domain,
      kind: kind || 'auto',
      id: slug,
      season,
      episode,
      ttl: ttlMinutes,
      url: result.url,
      expires_at: result.expires_at,
      createdAt: Date.now()
    });
    result.saved = !!saved;
    if (!saved) result.save_error = 'O embed foi gerado, mas não foi possível guardar no registro.';
  }
  return send(res, 200, result);
}

async function sendSiteKey(req, res, query) {
  const auth = await authorizeGenerator(req, res);
  if (!auth) return;
  if (!(await enforceDistributedLimit(res, 'admingen', hashValue(auth.admin.uid), 120))) return;

  const domain = normalizeDomain(first(query.domain));
  if (!domain || domain === '*') return send(res, 400, { error: 'invalid_domain', message: 'Informe o domínio do site.' });
  if (domain === MAIN_DOMAIN) return send(res, 400, { error: 'reserved_domain', message: 'Esse domínio é o principal; usa o domínio do cliente.' });
  const rawSource = String(first(query.source) || first(query.id_type) || first(query.mode) || 'smartplay').toLowerCase();
  if (rawSource !== 'smartplay' && rawSource !== 'tmdb') {
    return send(res, 400, { error: 'invalid_source', message: 'Tipo de ID inválido. Use catálogo ou tmdb.' });
  }
  const ttlMinutes = clamp(parseInt(first(query.ttl) || '525600', 10) || 525600, 1, 525600);
  const siteName = cleanSiteName(first(query.client));
  const token = signSiteKey(domain, ttlMinutes * 60 * 1000, rawSource, siteName);
  const brandQuery = siteName ? '&brand=' + encodeURIComponent(siteName) : '';
  const url = `${siteOrigin(req)}/embed.html?key=${encodeURIComponent(token)}${brandQuery}`;

  const result = {
    key: token,
    url,
    source: rawSource,
    example: `${url}&id=${rawSource === 'tmdb' ? '550' : '15277'}`,
    expires_at: new Date(Date.now() + ttlMinutes * 60 * 1000).toISOString()
  };
  if (first(query.save) === '1') {
    if (!auth.admin) return send(res, 400, { error: 'admin_required' });
    const saved = await saveAdminEmbed(auth.admin, {
      type: 'site',
      source: rawSource,
      client: String(first(query.client) || '').trim(),
      domain,
      ttl: ttlMinutes,
      url,
      expires_at: result.expires_at,
      createdAt: Date.now()
    });
    result.saved = !!saved;
    if (!saved) result.save_error = 'A chave foi gerada, mas não foi possível guardar no registro.';
  }
  return send(res, 200, result);
}

async function sendServerToken(req, res, query) {
  const auth = await authorizeGenerator(req, res);
  if (!auth) return;
  if (!(await enforceDistributedLimit(res, 'admingen', hashValue(auth.admin.uid), 120))) return;

  const domain = normalizeDomain(first(query.domain));
  if (!domain || domain === '*') return send(res, 400, { error: 'invalid_domain', message: 'Informe o domínio da integração.' });

  const rawKind = String(first(query.kind) || '').toLowerCase();
  const auto = !rawKind || rawKind === 'auto' || rawKind === 'todos';
  let kind = auto ? '' : normalizeKind(rawKind);
  if (!auto && !KINDS.has(kind)) return send(res, 400, { error: 'invalid_id' });
  let slug = normalizeSlug(first(query.id) || first(query.slug));
  if (!/^[a-z0-9-]+$/.test(slug)) slug = '';
  if (!slug) {
    const resolved = await resolveTokenContent(query, kind);
    slug = resolved.slug;
    kind = resolved.kind || kind;
    if (!slug) {
      return send(res, 404, {
        error: 'not_found',
        message: 'Título não encontrado no catálogo.'
      });
    }
  }
  const season = normalizeSeason(first(query.season) || first(query.temporada));
  const episode = normalizeEpisode(first(query.episode) || first(query.episodio));
  if (!auto && kind !== 'filmes' && (!season || !episode)) {
    return send(res, 400, {
      error: 'invalid_episode',
      message: 'Informe season e episode para séries, animes, doramas e novelas.'
    });
  }

  const ttlSeconds = clamp(parseInt(first(query.ttl) || String(SERVER_TOKEN_MAX_SECONDS), 10) || SERVER_TOKEN_MAX_SECONDS, 30, SERVER_TOKEN_MAX_SECONDS);
  const token = signServerToken({
    d: domain,
    k: kind || 'auto',
    s: slug,
    se: season,
    ep: episode,
    t: String(first(query.title) || '').trim()
  }, ttlSeconds * 1000);

  return send(res, 200, {
    token,
    domain,
    expires_at: new Date(Date.now() + ttlSeconds * 1000).toISOString()
  });
}

async function sendServerSources(req, res, query) {
  const token = String(first(query.server_token) || first(query.server) || '');
  const payload = verifyServerToken(token);
  if (!payload) {
    return send(res, 403, { error: 'invalid_server_token', message: 'Token server-to-server inválido ou expirado.' });
  }

  const domain = normalizeDomain(payload.d);
  if (!embedDomainAllowed(domain)) {
    return send(res, 403, { error: 'domain_not_allowed', message: 'Domínio da integração não autorizado.' });
  }
  if (!(await enforceDistributedLimits(res, [
    ['srvkey', hashValue(token), 120],
    ['srvip', hashValue(clientIp(req)), 240]
  ]))) return;

  const rawKind = String(payload.k || '').toLowerCase();
  const auto = !rawKind || rawKind === 'auto';
  const kind = auto ? '' : rawKind;
  const slug = String(payload.s || '');
  if ((!auto && !KINDS.has(kind)) || !/^[a-z0-9-]+$/.test(slug)) {
    return send(res, 403, { error: 'invalid_server_token', message: 'Token server-to-server inválido.' });
  }

  let data;
  try {
    data = await resolveSmartSources({
      kind,
      slug,
      season: payload.se,
      episode: payload.ep,
      title: payload.t || ''
    });
  } catch (error) {
    return send(res, 502, {
      error: 'catalog_failed',
      message: String(error && error.message ? error.message : error)
    });
  }

  if (!data || !Array.isArray(data.sources) || !data.sources.length) {
    return send(res, 404, {
      error: 'not_found',
      message: 'Título não encontrado no catálogo.'
    });
  }

  const sources = await secureSources(data.sources, req._xfSession.sid, false, true);

  return send(res, 200, {
    ...data,
    sources,
    server: true,
    expires_at: new Date(Number(payload.e)).toISOString()
  });
}

async function sendEmbedSources(req, res, query) {
  const token = String(first(query.embed) || first(query.embed_token) || '');
  const payload = verifyEmbed(token);
  if (!payload) {
    return send(res, 403, { error: 'invalid_token', message: 'Embed inválido ou expirado.' });
  }
  if (!(await enforceDistributedLimits(res, [
    ['embedkey', hashValue(token), 200],
    ['embedip', hashValue(clientIp(req)), 300]
  ]))) return;

  const rawKind = String(payload.k || '').toLowerCase();
  const auto = !rawKind || rawKind === 'auto';
  const kind = auto ? '' : rawKind;
  const slug = String(payload.s || '');
  if ((!auto && !KINDS.has(kind)) || !/^[a-z0-9-]+$/.test(slug)) {
    return send(res, 403, { error: 'invalid_token', message: 'Embed inválido.' });
  }

  const domain = normalizeDomain(payload.d);
  if (!embedDomainAllowed(domain)) {
    return send(res, 403, {
      error: 'domain_not_allowed',
      message: 'Este embed não tem um domínio autorizado.'
    });
  }
  if (!browserHostAllowed(req, host => hostMatchesDomain(host, domain))) {
    return send(res, 403, {
      error: 'origin_not_allowed',
      message: 'Este embed não está liberado para esta origem.'
    });
  }

  let data;
  try {
    data = await resolveCatalogSources({
      kind,
      slug,
      season: payload.se,
      episode: payload.ep,
      title: payload.t || '',
      hyper: first(query.hyper)
    });
  } catch (error) {
    return send(res, 502, {
      error: 'catalog_failed',
      message: String(error && error.message ? error.message : error)
    });
  }

  if (!data || !Array.isArray(data.sources) || !data.sources.length) {
    return send(res, 404, {
      error: 'not_found',
      message: 'Título não encontrado no catálogo.'
    });
  }

  const sources = await secureSources(data.sources, req._xfSession.sid, false, true);

  if (String(req.method || 'GET').toUpperCase() === 'HEAD') {
    res.statusCode = 200;
    return res.end();
  }

  return send(res, 200, {
    ...data,
    sources,
    embed: true,
    ...(payload.n ? { brand: cleanSiteName(payload.n) } : {}),
    expires_at: new Date(Number(payload.e)).toISOString()
  });
}


async function sendPublicTmdbSources(req, res, query) {
  if (!requireSourceAccess(req, res)) return;
  const tmdb = normalizeTmdb(first(query.tmdb) || first(query.tmdb_id) || first(query.id));
  if (!tmdb) {
    return send(res, 400, { error: 'invalid_id', message: 'Informe um ID TMDB numérico.' });
  }
  if (!(await enforceDistributedLimit(res, 'pubtmdb', hashValue(clientIp(req)), 120))) return;
  const rawKind = String(first(query.kind) || '').toLowerCase();
  const kind = KINDS.has(rawKind) ? rawKind : '';
  const season = normalizeSeason(first(query.season) || first(query.temporada));
  const episode = normalizeEpisode(first(query.episode) || first(query.episodio));

  let data;
  try {
    data = await resolveCatalogSources({
      kind,
      tmdb,
      type: first(query.type),
      season,
      episode,
      title: first(query.title),
      year: first(query.year),
      hyper: first(query.hyper),
      orblue: first(query.orblue),
      debug: first(query.debug),
      fresh: first(query.fresh)
    });
  } catch (error) {
    return send(res, 502, {
      error: 'catalog_failed',
      message: String(error && error.message ? error.message : error)
    });
  }

  if (!data || !Array.isArray(data.sources) || !data.sources.length) {
    return send(res, 404, {
      error: 'not_found',
      message: 'Título não encontrado no catálogo.'
    });
  }

  const sources = await secureSources(data.sources, req._xfSession.sid, false, true);

  if (String(req.method || 'GET').toUpperCase() === 'HEAD') {
    res.statusCode = 200;
    return res.end();
  }

  return send(res, 200, {
    ...data,
    sources,
    public: true
  });
}

async function sendSiteSources(req, res, query) {
  const token = String(first(query.site) || first(query.site_key) || first(query.key) || '');
  const compact = verifySiteKey(token);
  const payload = compact || verifyEmbed(token);
  if (!payload || payload.ty !== 'site') {
    return send(res, 403, { error: 'invalid_site_key', message: 'Chave do site inválida ou expirada.' });
  }
  if (compact && compact.dh === WILDCARD_DOMAIN_HASH) {
    return send(res, 403, { error: 'invalid_site_key', message: 'Esta chave não tem um domínio explícito.' });
  }
  const isMainDomain = compact
    ? compact.dh === MAIN_DOMAIN_HASH
    : String(payload.d || '').toLowerCase().replace(/^www\./, '') === MAIN_DOMAIN;
  if (isMainDomain) {
    return send(res, 403, { error: 'invalid_site_key', message: 'Use a sessão do site principal.' });
  }
  if (!(await enforceDistributedLimits(res, [
    ['sitekey', hashValue(token), 300],
    ['siteip', hashValue(clientIp(req)), 300]
  ]))) return;

  const tokenDomain = compact ? '' : normalizeDomain(payload.d);
  if (!compact && !embedDomainAllowed(tokenDomain)) {
    return send(res, 403, {
      error: 'domain_not_allowed',
      message: 'Esta chave não tem um domínio autorizado.'
    });
  }
  const allowsHost = compact
    ? host => siteKeyAllowsDomain(compact, 'https://' + host + '/')
    : host => hostMatchesDomain(host, tokenDomain);
  if (!browserHostAllowed(req, allowsHost)) {
    return send(res, 403, {
      error: 'origin_not_allowed',
      message: 'Esta chave não está liberada para esta origem.'
    });
  }

  const source = compact && compact.src === 'tmdb' ? 'tmdb' : 'smartplay';
  let slug = source === 'tmdb' ? '' : normalizeSlug(first(query.id) || first(query.slug));
  let tmdb = normalizeTmdb(first(query.tmdb) || first(query.tmdb_id));
  if (!tmdb && !first(query.slug) && siteUsesTmdbIds(req)) {
    const idAsTmdb = normalizeTmdb(first(query.id));
    if (idAsTmdb) {
      tmdb = idAsTmdb;
      slug = '';
    }
  }
  if (!/^[a-z0-9-]+$/.test(slug)) slug = '';
  if (source === 'tmdb' && !tmdb) tmdb = normalizeTmdb(first(query.id));
  if (!slug && !tmdb) return send(res, 400, { error: 'invalid_id' });
  const rawKind = String(first(query.kind) || '').toLowerCase();
  const kind = KINDS.has(rawKind) ? rawKind : '';
  const season = normalizeSeason(first(query.season) || first(query.temporada));
  const episode = normalizeEpisode(first(query.episode) || first(query.episodio));

  let data;
  try {
    data = await resolveCatalogSources({ kind, slug, tmdb, type: first(query.type), season, episode, title: first(query.title), year: first(query.year), hyper: first(query.hyper) });
  } catch (error) {
    return send(res, 502, {
      error: 'catalog_failed',
      message: String(error && error.message ? error.message : error)
    });
  }

  if (!data || !Array.isArray(data.sources) || !data.sources.length) {
    return send(res, 404, {
      error: 'not_found',
      message: 'Título não encontrado no catálogo.'
    });
  }

  const sources = await secureSources(data.sources, req._xfSession.sid, false, true);

  if (String(req.method || 'GET').toUpperCase() === 'HEAD') {
    res.statusCode = 200;
    return res.end();
  }

  return send(res, 200, {
    ...data,
    sources,
    site: true,
    brand: compact && compact.n ? compact.n : '',
    expires_at: new Date(Number(payload.e)).toISOString()
  });
}


const STREAM_KEY = String(process.env.XF_STREAM_KEY || 'a7981cc9eb2f4d19dcfea57b101ecd89');
const STREAM_IV = String(process.env.XF_STREAM_IV || '8017d3a8f1400d2f');

function encodeStreamSession(session) {
  if (STREAM_KEY.length !== 32 || STREAM_IV.length !== 16) return '';
  try {
    const cipher = crypto.createCipheriv(
      'aes-256-ctr',
      Buffer.from(STREAM_KEY, 'utf8'),
      Buffer.from(STREAM_IV, 'utf8')
    );
    const encrypted = Buffer.concat([cipher.update(session, 'utf8'), cipher.final()]);
    return encodeURIComponent(encrypted.toString('base64')) + 'a';
  } catch {
    return '';
  }
}

function signStreamUrl(rawUrl, session) {
  if (!rawUrl || !session) return rawUrl;
  if (rawUrl.includes('/token-')) return rawUrl;
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return rawUrl;
  }
  if (parsed.protocol !== 'https:' || !parsed.host) return rawUrl;
  const encoded = encodeStreamSession(session);
  if (!encoded) return rawUrl;
  parsed.pathname = '/token-' + encoded + '/' + parsed.pathname.replace(/^\/+/, '');
  return parsed.toString();
}

async function sendAppToken(req, res, query) {
  if (!(await enforceDistributedLimit(res, 'apptoken', hashValue(clientIp(req)), 180))) return;
  const packageName = String(first(query.package) || '');
  const cert = String(first(query.cert) || '');
  if (packageName && packageName !== APP_ID) return send(res, 403, { error: 'invalid_package' });
  if (cert && cert !== CERT) return send(res, 403, { error: 'invalid_certificate' });
  const scope = String(first(query.scope) || 'all').toLowerCase();
  if ((scope === 'sources' || scope === 'stream') && !sourceClientAllowed(req)) {
    return send(res, 403, { error: 'source_access_denied', message: 'Origem não autorizada para este token.' });
  }
  try {
    return send(res, 200, {
      token: signAppToken(scope),
      token_type: 'v1',
      expires_in: Math.floor(TOKEN_TTL_MS / 1000)
    });
  } catch {
    return send(res, 503, { error: 'app_token_unavailable' });
  }
}

async function sendStreamSign(req, res) {
  const query = req.query || {};
  const header = String(req.headers['x-xf-app-token'] || req.headers['x-app-token'] || '');
  const token = header || first(query.app_token) || first(query.token);
  if (!verifyAppToken(token, 'stream')) {
    return send(res, 401, { error: 'app_token_required', scope: 'stream' });
  }
  if (!(await enforceDistributedLimit(res, 'streamsign', hashValue(clientIp(req)), 180))) return;
  const body = await readJsonBody(req);
  const url = String(body.url || '');
  const session = String(body.session || '');
  if (!url || url.length > 4096) return send(res, 400, { error: 'invalid_url' });
  if (session.length > 1024) return send(res, 400, { error: 'invalid_session' });
  return send(res, 200, { url: signStreamUrl(url, session) });
}

module.exports = async function handler(req, res) {
  const method = String(req.method || 'GET').toUpperCase();
  const query = req.query || {};
  const action = first(query.action);
  const crossSite = !!(req.headers['x-xf-embed-origin'] || req.headers.origin && originHost(req.headers.origin) !== MAIN_HOST);
  try { req._xfSession = ensureSession(req, res, crossSite); } catch { return send(res, 503, { error: 'session_not_configured' }); }
  res.setHeader('Cache-Control', 'no-store');
  if (method === 'POST') {
    if (action === 'logout') {
      clearSessionCookie(req, res, crossSite);
      return send(res, 200, { ok: true });
    }
    if (action === 'track') return recordAnalytics(req, res);
    if (action === 'delete-embed') return deleteAdminEmbed(req, res, query);
    if (action === 'admin-stats-cycle') return saveAdminStatsCycle(req, res);
    if (action === 'fcm-register') return registerFcmDevice(req, res);
    if (action === 'stream-sign') return sendStreamSign(req, res);
    if (action === 'web-push-subscribe') return saveWebPushSubscription(req, res);
    if (action === 'web-push-unsubscribe') return deleteWebPushSubscription(req, res);
    if (action === 'maintenance') return saveMaintenance(req, res);
    if (action === 'popup') return savePopup(req, res);
    if (action === 'notifications') return saveNotification(req, res);
    if (action === 'delete-notification') return deleteNotification(req, res);
    return send(res, 405, { error: 'method_not_allowed' });
  }
  if (method !== 'GET' && method !== 'HEAD') {
    return send(res, 405, { error: 'method_not_allowed' });
  }
  if (action === 'app-token') return sendAppToken(req, res, query);
  if (action === 'orblue-debug') {
    if (!verifyAppToken(appTokenFromRequest(req), 'sources')) {
      return send(res, 401, { error: 'app_token_required', scope: 'sources' });
    }
    if (!sourceClientAllowed(req)) return send(res, 403, { error: 'source_access_denied' });
    return send(res, 200, await debugOrblue(String(first(query.tmdb) || '872585')));
  }
  if (action === 'orblue-resolve') {
    if (!verifyAppToken(appTokenFromRequest(req), 'sources')) {
      return send(res, 401, { error: 'app_token_required', scope: 'sources' });
    }
    if (!sourceClientAllowed(req)) return send(res, 403, { error: 'source_access_denied' });
    return send(res, 200, await debugResolve(String(first(query.tmdb) || '872585')));
  }
  if (action === 'web-push-key') return sendWebPushKey(req, res);
  if (action === 'maintenance-status') return sendMaintenanceStatus(req, res);
  if (action === 'popup-status') return sendPopupStatus(req, res);
  if (action === 'admin-check') {
    return sendAdminCheck(req, res);
  }
  if (action === 'maintenance') return sendMaintenanceAdmin(req, res);
  if (action === 'popup') return sendPopupAdmin(req, res);
  if (action === 'notifications') return sendNotifications(req, res);
  if (action === 'admin-notifications') return sendAdminNotifications(req, res);
  if (action === 'admin-embeds') {
    return sendAdminEmbeds(req, res);
  }
  if (action === 'admin-users') {
    return sendAdminUsers(req, res);
  }
  if (action === 'admin-stats') {
    return sendAdminStats(req, res, query);
  }
  if (action === 'session') {
    return sendSession(req, res);
  }
  if (action === 'embed-url' || first(query.embed_url) === '1') {
    return sendEmbedUrl(req, res, query);
  }
  if (action === 'site-key') {
    return sendSiteKey(req, res, query);
  }
  if (action === 'server-token') {
    return sendServerToken(req, res, query);
  }
  if (first(query.server_token) || first(query.server)) {
    return sendServerSources(req, res, query);
  }
  if (first(query.site) || first(query.site_key) ||
      (first(query.key) && (first(query.id) || first(query.tmdb) || first(query.tmdb_id)))) {
    return sendSiteSources(req, res, query);
  }
  if (first(query.embed) || first(query.embed_token)) {
    return sendEmbedSources(req, res, query);
  }
  const rawTmdb = first(query.tmdb) || first(query.tmdb_id);
  if (normalizeTmdb(rawTmdb) || (!first(query.slug) && (rawTmdb || first(query.id)))) {
    return sendPublicTmdbSources(req, res, query);
  }

  const session = req._xfSession || verifySession(req);
  if (!session) {
    return send(res, 403, {
      error: 'missing_session',
      message: 'Sessão necessária. Recarregue a página e tente novamente.'
    });
  }
  if (!requireSourceAccess(req, res)) return;
  if (!(await enforceDistributedLimits(res, [
    ['src', rateKey(req, session.sid), 80],
    ['srcip', clientIp(req), 160]
  ]))) return;

  let data;
  try {
    data = await resolveCatalogSources(query);
  } catch (error) {
    return send(res, 502, {
      error: 'catalog_failed',
      message: String(error && error.message ? error.message : error)
    });
  }
  if (!data || !Array.isArray(data.sources) || !data.sources.length) {
    return send(res, 404, {
      error: 'not_found',
      message: 'Título não encontrado no catálogo.'
    });
  }
  const withExternal = String(first(query.ext) || '') === '1';
  const sources = await secureSources(data.sources, req._xfSession.sid, withExternal);
  if (method === 'HEAD') {
    res.statusCode = 200;
    return res.end();
  }
  return send(res, 200, { ...data, sources });
};
