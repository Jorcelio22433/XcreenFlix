const { request, parseSearch, upgradeImage, scoreCandidate } = require('./_smartplay');
const { requireAppToken } = require('./_app-token');
const { enforcePublicRateLimit } = require('./_public-rate-limit');
const officialPlayer = require('./_official-player');
const lib = require('./_orblue_lib');

const FRONT = { filmes: 'movie', series: 'series', animes: 'anime', doramas: 'dorama', novelas: 'novela' };
const CACHE = new Map();
const TTL = 60 * 60 * 1000;

function first(value) {
  return Array.isArray(value) ? value[0] : value;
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

const SHOTS_CACHE = new Map();
const SHOTS_TTL = 60 * 1000;
const SHOT_SUB_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const SHOT_CATEGORY = {
  ceo: 'CEO',
  suspense: 'Suspense',
  vinganca: 'Vingança',
  romance: 'Romance',
  comedia: 'Comédia',
  drama: 'Drama',
  acao: 'Ação',
  fantasia: 'Fantasia',
  familia: 'Família',
  misterio: 'Mistério'
};
let shotSession = null;
let shotSessionExp = 0;

function shotCategoryLabel(value) {
  const key = String(value || '').trim().toLowerCase();
  if (!key) return '';
  if (SHOT_CATEGORY[key]) return SHOT_CATEGORY[key];
  return key.charAt(0).toUpperCase() + key.slice(1);
}

function normalizeShot(shot) {
  const s = shot || {};
  const total = Number(s.series_episodes_count || 0) || 0;
  return {
    id: s.id,
    title: s.title || '',
    caption: s.caption || '',
    player_url: s.player_url || '',
    poster_url: s.poster_url || s.series_poster_url || '',
    duration_seconds: Number(s.duration_seconds || 0) || 0,
    audio_type: s.audio_type || '',
    category: s.category || '',
    category_label: shotCategoryLabel(s.category),
    views_count: Number(s.views_count || 0) || 0,
    likes_count: Number(s.likes_count || 0) || 0,
    series_id: s.series_id,
    series_title: s.series_title || s.title || '',
    series_poster_url: s.series_poster_url || s.poster_url || '',
    series_episodes_count: total,
    episode_number: Number(s.episode_number || 0) || 0
  };
}

async function getShotSession() {
  const now = Date.now();
  if (shotSession && shotSessionExp > now + 30000) return shotSession;
  shotSession = await lib.handshake();
  shotSessionExp = now + 5 * 60 * 1000;
  return shotSession;
}

async function shotsFeed(req, res, q) {
  try {
    const limit = Math.min(50, Math.max(1, parseInt(q.get('limit') || '20', 10) || 20));
    const cursor = String(q.get('cursor') || '');
    const cacheKey = limit + '|' + cursor;
    const hit = SHOTS_CACHE.get(cacheKey);
    if (hit && hit.exp > Date.now()) return lib.sendJson(res, hit.value);

    const params = new URLSearchParams({ limit: String(limit) });
    if (cursor) params.set('cursor', cursor);
    const path = 'shots?' + params.toString();
    let r = await lib.apiCall(await getShotSession(), 'GET', path);
    if (r && (r.status === 401 || r.status === 403)) {
      shotSession = null;
      shotSessionExp = 0;
      r = await lib.apiCall(await getShotSession(), 'GET', path);
    }
    if (!r || r.status !== 200) {
      return lib.sendJson(res, { ok: false, error: 'HTTP ' + ((r && r.status) || 0) }, 502);
    }
    const data = (r.body && r.body.data) || {};
    const shots = Array.isArray(data.shots) ? data.shots.map(normalizeShot) : [];
    const value = { ok: true, shots, next_cursor: data.next_cursor || null };
    SHOTS_CACHE.set(cacheKey, { exp: Date.now() + SHOTS_TTL, value });
    if (SHOTS_CACHE.size > 100) SHOTS_CACHE.delete(SHOTS_CACHE.keys().next().value);
    return lib.sendJson(res, value);
  } catch (e) {
    return lib.sendJson(res, { ok: false, error: String(e && e.message || e) }, 500);
  }
}

function shotSubtitleUrl(mp4) {
  return String(mp4 || '').replace(/\.mp4(\?.*)?$/i, '.pt.srt');
}

function allowedShotSub(mp4) {
  try {
    const u = new URL(mp4);
    if (u.protocol !== 'https:') return false;
    if (!/(^|\.)shotstv\.top$/i.test(u.hostname)) return false;
    if (!u.pathname.startsWith('/file/')) return false;
    if (!/\.mp4$/i.test(u.pathname)) return false;
    return true;
  } catch {
    return false;
  }
}

function requestQuery(req) {
  const q = lib.query(req);
  if (req && req.query && typeof req.query === 'object') {
    for (const [key, value] of Object.entries(req.query)) {
      if (q.has(key)) continue;
      for (const item of Array.isArray(value) ? value : [value]) q.append(key, String(item));
    }
  }
  return q;
}

async function shotsSub(res, q) {
  const u = String(q.get('u') || '').trim();
  if (!u || !allowedShotSub(u)) return lib.sendJson(res, { ok: false, error: 'url invalida' }, 400);
  try {
    const r = await fetch(shotSubtitleUrl(u), {
      headers: { 'User-Agent': SHOT_SUB_UA, 'Accept-Encoding': 'identity', Accept: '*/*' },
      signal: AbortSignal.timeout(10000)
    });
    if (!r.ok) {
      return lib.sendJson(res, { ok: false, error: r.status === 404 ? 'sem legenda' : 'HTTP ' + r.status }, r.status === 404 ? 404 : 502);
    }
    const body = Buffer.from(await r.arrayBuffer());
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.end(body);
  } catch (e) {
    if (!res.headersSent) return lib.sendJson(res, { ok: false, error: String(e && e.message || e) }, 502);
    try { res.end(); } catch (_) {}
  }
}

module.exports = async function map(req, res) {
  const q = requestQuery(req);
  const shot = String(q.get('shot') || '');
  if (shot) {
    const method = String(req.method || 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') return send(res, 405, { error: 'method_not_allowed' });
    if (!(await enforcePublicRateLimit(req, res, 'shots', 120))) return;
    if (shot === 'feed') return shotsFeed(req, res, q);
    if (shot === 'sub') return shotsSub(res, q);
    return send(res, 404, { error: 'not_found' });
  }
  if (!requireAppToken(req, res)) return;
  if (req.query && first(req.query.mdata)) return officialPlayer(req, res);
  if (/(?:^|[?&])mdata=/.test(String(req.url || ''))) return officialPlayer(req, res);
  res.setHeader('Cache-Control', 'private, no-store');
  const method = String(req.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') return send(res, 405, { error: 'method_not_allowed' });
  if (!(await enforcePublicRateLimit(req, res, 'pubmap', 90))) return;

  const title = String(first(req.query.title) || '').trim();
  const kind = String(first(req.query.kind) || 'movie').trim();
  const year = parseInt(first(req.query.year) || '', 10) || 0;
  if (!title) return send(res, 400, { error: 'invalid_title' });

  const key = `${kind}:${year}:${title}`;
  const cached = CACHE.get(key);
  if (cached && cached.expires > Date.now()) return send(res, 200, cached.value);

  try {
    const response = await request(`/search/1?search=${encodeURIComponent(title)}`, {
      accept: 'text/html',
      timeout: 12000
    });
    if (!response.ok) return send(res, 502, { error: 'upstream_http_error' });
    const wanted = kind === 'movie' ? 'filmes' : 'series';
    let best = null;
    let bestScore = -1;
    for (const card of parseSearch(response.text)) {
      const score = scoreCandidate(card, title, wanted, year);
      if (score > bestScore) {
        best = card;
        bestScore = score;
      }
    }
    if (!best || bestScore < 250) return send(res, 404, { error: 'not_found' });
    const value = {
      item: {
        id: best.id,
        kind: FRONT[best.kind] || 'movie',
        slug: String(best.id),
        title: best.title,
        poster: upgradeImage(best.poster, 'w500'),
        year: best.year || '',
        audios: Array.isArray(best.audios) ? best.audios : []
      }
    };
    CACHE.set(key, { value, expires: Date.now() + TTL });
    return send(res, 200, value);
  } catch (error) {
    return send(res, 502, {
      error: 'map_failed',
      message: String(error && error.message ? error.message : error)
    });
  }
};
