const crypto = require('crypto');
const { resolveTmdbContent } = require('./_tmdb');

const DEFAULT_BASE = 'https://hyper.hyperapps.site';
const BASE = String(process.env.XF_HYPER_BASE || DEFAULT_BASE).trim().replace(/\/+$/, '') || DEFAULT_BASE;
const APP_REQUIRED_TTL = 10 * 60 * 1000;
const UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36';
const HYPER_UA = String(process.env.XF_HYPER_UA || '').trim();
const HYPER_TOKEN = String(process.env.XF_HYPER_TOKEN || '').trim();
// A app oficial define o cookie "hyper_app=<JWT>" (SharedPreferences "hyper_pass" -> value).
const HYPER_COOKIE = String(process.env.XF_HYPER_COOKIE || '').trim();
// A app oficial (com.myhyperz.app v4.1) pede a sessão em POST /api/app-session
// assinando "ts|nonce" com HMAC-SHA256. Sem isso a Hyper responde
// 403 {"error":"app_required"} e o servidor 3 desaparece.
const HYPER_APP_SECRET = String(process.env.XF_HYPER_APP_SECRET || '917hfRJCw-3JIvWRn_mzaevX8Wimvy66DNlgqyGe2-0ikTCw8Vtoodktm7I1adOQ').trim();
const HYPER_APP_SESSION = String(process.env.XF_HYPER_APP_SESSION || '1') !== '0';
const SESSION_MARGIN_MS = 10 * 60 * 1000;
let appSession = null;
let appSessionPromise = null;
let hyperBlockedUntil = 0;

function hyperBlocked() {
  if (HYPER_APP_SESSION && !HYPER_COOKIE) return false;
  return hyperBlockedUntil > Date.now();
}

function sessionValid(session) {
  return !!(session && session.cookie && session.expires > Date.now() + SESSION_MARGIN_MS);
}

async function mintAppSession() {
  if (!HYPER_APP_SECRET) {
    const error = new Error('hyper_app_required');
    error.code = 'hyper_app_required';
    throw error;
  }
  const ts = Math.floor(Date.now() / 1000);
  const nonce = crypto.randomBytes(18).toString('base64url');
  const signature = crypto.createHmac('sha256', HYPER_APP_SECRET)
    .update(ts + '|' + nonce)
    .digest('base64url');
  const response = await fetch(BASE + '/api/app-session', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      Accept: 'application/json',
      'User-Agent': HYPER_UA || UA,
      ...(HYPER_TOKEN ? { Authorization: 'Bearer ' + HYPER_TOKEN } : {})
    },
    body: JSON.stringify({ ts, n: nonce, sig: signature, v: 11 }),
    signal: AbortSignal.timeout(15000)
  });
  const data = await response.json().catch(() => null);
  const pass = String(data && data.pass || '').trim();
  if (!response.ok || !pass) {
    const error = new Error('hyper_app_required');
    error.code = 'hyper_app_required';
    throw error;
  }
  const expires = Number(data && data.exp || 0) * 1000 || (Date.now() + 2 * 86400000);
  const name = String(data && data.cookie || 'hyper_app').trim() || 'hyper_app';
  return { cookie: name + '=' + pass, expires };
}

async function getAppSession(force) {
  if (!HYPER_APP_SESSION) return null;
  if (force) {
    appSession = null;
    appSessionPromise = null;
  }
  if (sessionValid(appSession)) return appSession;
  if (!appSessionPromise) {
    appSessionPromise = mintAppSession()
      .then(session => { appSession = session; return session; })
      .finally(() => { appSessionPromise = null; });
  }
  return appSessionPromise;
}

async function requestCookie() {
  if (HYPER_COOKIE) return HYPER_COOKIE;
  if (!HYPER_APP_SESSION) return '';
  try {
    const session = await getAppSession(false);
    return session ? session.cookie : '';
  } catch {
    return '';
  }
}
const SEARCH_TTL = 30 * 60 * 1000;
const SEARCH_MISS_TTL = 5 * 60 * 1000;
const SEARCH_CACHE = new Map();
const ITEMS_CACHE = new Map();
const OVERVIEW_CACHE = new Map();
const KINDS = new Set(['filmes', 'series', 'animes', 'doramas', 'novelas']);
const NAMED_ENTITIES = {
  atilde: 'ã', otilde: 'õ', ccedil: 'ç', aacute: 'á', eacute: 'é', iacute: 'í',
  oacute: 'ó', uacute: 'ú', acirc: 'â', ecirc: 'ê', ocirc: 'ô', agrave: 'à',
  egrave: 'è', igrave: 'ì', ograve: 'ò', ugrave: 'ù', auml: 'ä', euml: 'ë',
  iuml: 'ï', ouml: 'ö', uuml: 'ü', ntilde: 'ñ', szlig: 'ß', aelig: 'æ',
  oslash: 'ø', aring: 'å', quot: '"', apos: "'", amp: '&', lt: '<', gt: '>',
  nbsp: ' ', hellip: '…', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘',
  ldquo: '“', rdquo: '”', middot: '·', bull: '•', deg: '°', plusmn: '±'
};

function first(value) {
  return Array.isArray(value) ? value[0] : value;
}

function decodeEntities(value) {
  return String(value || '')
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(parseInt(n, 10)))
    .replace(/&([a-z][a-z0-9]+);/gi, (match, name) => {
      const key = name.toLowerCase();
      if (!Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, key)) return match;
      const decoded = NAMED_ENTITIES[key];
      return name[0] === name[0].toUpperCase() ? decoded.toUpperCase() : decoded;
    });
}

function stripTags(value) {
  return decodeEntities(String(value || '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function normalize(value) {
  return stripTags(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function normalizeKind(value) {
  const key = String(first(value) || '').toLowerCase();
  if (key === 'filme' || key === 'movie' || key === 'movies') return 'filmes';
  if (key === 'serie' || key === 'tv') return 'series';
  if (key === 'anime') return 'animes';
  if (key === 'dorama') return 'doramas';
  if (key === 'novela') return 'novelas';
  return KINDS.has(key) ? key : '';
}

function normalizeSlug(value) {
  const slug = String(first(value) || '').trim().toLowerCase();
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ? slug : '';
}

function normalizeYear(value) {
  const year = parseInt(first(value) || '', 10);
  return Number.isFinite(year) && year >= 1900 && year <= 2100 ? year : 0;
}

function normalizeSeason(value) {
  const season = parseInt(first(value) || '', 10);
  return Number.isFinite(season) && season > 0 && season < 1000 ? season : 0;
}

function normalizeEpisode(value) {
  const episode = parseInt(first(value) || '', 10);
  return Number.isFinite(episode) && episode > 0 && episode < 10000 ? episode : 0;
}

function kindFromTmdb(type) {
  return String(type || '').toLowerCase() === 'movie' ? 'filmes' : 'series';
}

function kindRank(kind, candidateKind) {
  if (!kind) return 0;
  if (kind === candidateKind) return 30;
  if (kind !== 'filmes' && candidateKind !== 'filmes') return 15;
  return -100;
}

function parseSearch(html) {
  const items = [];
  const card = /<a\b[^>]*href="\/(filmes|series|animes|doramas|novelas)\/([^"\/]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let match;
  while ((match = card.exec(String(html || '')))) {
    const kind = match[1];
    const slug = normalizeSlug(match[2]);
    if (!slug) continue;
    const body = match[3];
    const titleMatch = /<span class="title">([\s\S]*?)<span class="year">(\d{4})<\/span>/i.exec(body);
    const altMatch = /<img\b[^>]*alt="Pôster de ([^"]+)"/i.exec(body);
    const yearMatch = /<span class="year">(\d{4})<\/span>/i.exec(body);
    const title = stripTags(titleMatch ? titleMatch[1] : (altMatch ? altMatch[1] : ''));
    const year = normalizeYear(titleMatch ? titleMatch[2] : (yearMatch ? yearMatch[1] : ''));
    if (!title) continue;
    items.push({ kind, slug, title, year });
  }
  return items;
}

function pickCandidate(items, title, year, kind) {
  const target = normalize(title);
  if (!target) return null;
  let best = null;
  let bestScore = -Infinity;
  for (const item of items) {
    const candidate = normalize(item.title);
    let score = kindRank(kind, item.kind);
    if (candidate === target) score += 100;
    else if (candidate.startsWith(target) || target.startsWith(candidate)) score += 60;
    else if (candidate.includes(target) || target.includes(candidate)) score += 30;
    else continue;
    if (year && item.year) score += item.year === year ? 25 : -Math.min(20, Math.abs(item.year - year));
    if (score > bestScore) {
      best = item;
      bestScore = score;
    }
  }
  return bestScore >= 30 ? best : null;
}

async function request(url, options = {}) {
  if (hyperBlocked()) {
    const error = new Error('hyper_app_required');
    error.code = 'hyper_app_required';
    throw error;
  }
  const cookie = options.cookie || await requestCookie();
  const response = await fetch(url, {
    method: options.method || 'GET',
    headers: {
      Accept: options.accept || 'text/html,application/xhtml+xml',
      'User-Agent': HYPER_UA || UA,
      ...(HYPER_TOKEN ? { Authorization: 'Bearer ' + HYPER_TOKEN } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
      ...(options.headers || {})
    },
    redirect: 'follow',
    signal: AbortSignal.timeout(options.timeout || 15000)
  });
  const text = await response.text();
  if (response.status === 403 && /app_required|aplicativo/i.test(text)) {
    if (!HYPER_COOKIE && HYPER_APP_SESSION && options.retrySession !== false) {
      try {
        await getAppSession(true);
        return request(url, { ...options, retrySession: false });
      } catch {}
    } else if (!(HYPER_APP_SESSION && !HYPER_COOKIE)) {
      hyperBlockedUntil = Date.now() + APP_REQUIRED_TTL;
    }
    const error = new Error('hyper_app_required');
    error.code = 'hyper_app_required';
    throw error;
  }
  return { ok: response.status >= 200 && response.status < 300, status: response.status, text, url: response.url };
}

async function resolveMeta(tmdb, kind, type) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const meta = await resolveTmdbContent(tmdb, { kind, type });
      if (meta) return meta;
    } catch {}
  }
  return null;
}

async function searchItems(title, slug) {
  const cacheKey = [normalize(title), normalizeSlug(slug)].join('|');
  const cached = ITEMS_CACHE.get(cacheKey);
  if (cached && cached.expires > Date.now()) return cached.items;

  let items = [];
  try {
    const search = await request(`${BASE}/busca?q=${encodeURIComponent(title)}`, {
      accept: 'text/html,application/xhtml+xml',
      timeout: 15000
    });
    if (search.ok) items = parseSearch(search.text);
  } catch {}

  ITEMS_CACHE.set(cacheKey, {
    items,
    expires: Date.now() + (items.length ? SEARCH_TTL : SEARCH_MISS_TTL)
  });
  return items;
}

async function findCandidate(title, year, kind, slug) {
  const cacheKey = [normalize(title), year, kind, slug].join('|');
  const cached = SEARCH_CACHE.get(cacheKey);
  if (cached && cached.expires > Date.now()) return cached.data;

  const candidate = pickCandidate(await searchItems(title, slug), title, year, kind);
  SEARCH_CACHE.set(cacheKey, {
    data: candidate,
    expires: Date.now() + (candidate ? SEARCH_TTL : SEARCH_MISS_TTL)
  });
  return candidate;
}

function overviewScore(left, right) {
  const a = new Set(normalize(left).split(' ').filter(Boolean));
  const b = new Set(normalize(right).split(' ').filter(Boolean));
  if (!a.size || !b.size) return 0;
  if (a.size === b.size && [...a].every(word => b.has(word))) return 1;
  let shared = 0;
  for (const word of a) if (b.has(word)) shared += 1;
  return (2 * shared) / (a.size + b.size);
}

function pageOverview(html) {
  const match = /<div class="dt-overview">[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>/i.exec(String(html || ''));
  return stripTags(match ? match[1] : '');
}

async function matchByOverview(title, kind, year, overview, slug) {
  const wanted = String(overview || '').trim();
  if (wanted.length < 40) return null;
  const cacheKey = [normalize(title), kind, year, normalize(wanted).slice(0, 240)].join('|');
  const cached = OVERVIEW_CACHE.get(cacheKey);
  if (cached && cached.expires > Date.now()) return cached.data;

  const items = (await searchItems(title, slug))
    .filter(item => !kind || item.kind === kind)
    .slice(0, 16);
  let best = null;
  let bestScore = 0;
  let next = 0;

  async function worker() {
    while (next < items.length) {
      const item = items[next++];
      try {
        const page = await request(`${BASE}/${item.kind}/${item.slug}`, {
          accept: 'text/html,application/xhtml+xml',
          timeout: 10000
        });
        if (!page.ok) continue;
        const score = overviewScore(wanted, pageOverview(page.text));
        if (score > bestScore) {
          best = item;
          bestScore = score;
        }
      } catch {}
    }
  }

  await Promise.all(Array.from({ length: Math.min(6, items.length) }, worker));
  const match = best && bestScore >= 0.82 ? best : null;
  OVERVIEW_CACHE.set(cacheKey, {
    data: match,
    expires: Date.now() + (match ? SEARCH_TTL : SEARCH_MISS_TTL)
  });
  return match;
}

function playerToken(html) {
  const pattern = /\\?"token\\?":\\?"([^"\\]+)\\?"/g;
  let fallback = '';
  let match;
  while ((match = pattern.exec(String(html || '')))) {
    const token = match[1];
    try {
      const payload = Buffer.from(token.split('.')[0], 'base64url').toString('utf8');
      if (/^\d+\|(?:c|e):/.test(payload)) return token;
    } catch {}
    if (!fallback) fallback = token;
  }
  return fallback;
}

function isDub(source) {
  const audio = String(source && source.audio || '').toLowerCase();
  const label = String(source && (source.audio_label || source.language) || '').toLowerCase();
  return audio === 'dub' || audio === 'dubbed' || label.includes('dubl') || label === 'dub';
}

function normalizeSource(source) {
  const url = String(source && source.url || '');
  if (!/^https:\/\//i.test(url)) return null;
  if (String(source.kind || '').toLowerCase() === 'embed') return null;
  return {
    id: 'hyper-' + String(source.id || '1'),
    server: 'Hyper',
    quality: String(source.quality || ''),
    audio: 'dub',
    audio_label: 'Dublado',
    language: 'DUB',
    format: String(source.format || 'MP4').toUpperCase(),
    browser_playable: true,
    size_bytes: Number(source.size_bytes || 0) || 0,
    url,
    expires_at: ''
  };
}

async function resolveHyperSources(query = {}, hints = null) {
  if (hyperBlocked()) return null;
  const requestedKind = normalizeKind(first(query.kind) || (hints && hints.kind));
  const tmdb = String(first(query.tmdb) || first(query.tmdb_id) || '').trim();
  let title = String(first(query.title) || (hints && hints.title) || '').trim();
  let year = normalizeYear(first(query.year) || (hints && hints.year));
  let kind = requestedKind;
  const overview = String(first(query.overview) || (hints && hints.overview) || '').trim();

  if (tmdb && (!title || !kind)) {
    try {
      const meta = await resolveMeta(tmdb, kind, first(query.type));
      if (meta) {
        title = title || meta.title;
        year = year || normalizeYear(meta.year);
        kind = kind || kindFromTmdb(meta.type);
      }
    } catch {}
  }

  const slug = normalizeSlug(first(query.slug) || (hints && hints.slug));
  if (!title && !slug) return null;
  let candidate = title
    ? await findCandidate(title, year, kind, slug)
    : (slug && kind ? { kind, slug, title: '', year } : null);

  if (!candidate && title && overview) {
    candidate = await matchByOverview(title, kind, year, overview, slug);
  }

  if (!candidate && tmdb) {
    try {
      const meta = await resolveMeta(tmdb, kind, first(query.type));
      for (const alternative of (meta && Array.isArray(meta.titles) ? meta.titles : [])) {
        if (!alternative || normalize(alternative) === normalize(title)) continue;
        candidate = await findCandidate(alternative, year || normalizeYear(meta.year), kind, '');
        if (candidate) break;
      }
    } catch {}
  }

  if (!candidate && slug && kind) candidate = { kind, slug, title, year };
  if (!candidate) return null;

  const season = candidate.kind === 'filmes' ? 0 : (normalizeSeason(first(query.season) || (hints && hints.season)) || 1);
  const episode = candidate.kind === 'filmes' ? 0 : (normalizeEpisode(first(query.episode) || (hints && hints.episode)) || 1);
  const pageUrl = candidate.kind === 'filmes'
    ? `${BASE}/filmes/${candidate.slug}/assistir`
    : `${BASE}/${candidate.kind}/${candidate.slug}/temporada/${season}/episodio/${episode}`;

  for (let attempt = 0; attempt < 2; attempt++) {
    let page;
    try {
      page = await request(pageUrl, { accept: 'text/html,application/xhtml+xml', timeout: 15000 });
    } catch {
      return null;
    }
    if (!page.ok) return null;

    const token = playerToken(page.text);
    if (!token) return null;

    let api;
    try {
      api = await request(`${BASE}/api/play?t=${encodeURIComponent(token)}`, {
        accept: 'application/json',
        headers: {
          Referer: pageUrl,
          Origin: BASE
        },
        timeout: 15000
      });
    } catch {
      return null;
    }
    if (api.status === 403 || api.status === 410) continue;
    if (!api.ok) return null;

    let data;
    try {
      data = JSON.parse(api.text);
    } catch {
      return null;
    }
    const list = Array.isArray(data && data.sources) ? data.sources : [];
    const dub = list.find(isDub);
    const source = normalizeSource(dub);
    if (!source) return null;

    return {
      type: 'sources',
      kind: candidate.kind,
      slug: candidate.slug,
      season,
      episode,
      title: candidate.title || title,
      poster: String(first(query.poster) || (hints && hints.poster) || ''),
      sources: [source]
    };
  }
  return null;
}

module.exports = {
  BASE,
  resolveHyperSources,
  hyperBlocked,
  parseSearch,
  pickCandidate,
  playerToken,
  normalizeSource
};
