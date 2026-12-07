const lib = require('./_orblue_lib');

const ENABLED = String(process.env.XF_ORBLUE || '1') !== '0';
const CACHE_TTL = 10 * 60 * 1000;
const SESSION_TTL = 5 * 60 * 1000;
const TOKEN_TTL = 6 * 60 * 60 * 1000;
const RESOLVE_CACHE = new Map();
let session = null;
let sessionExp = 0;
let sessionPromise = null;

function val(query, key) {
  const v = query && query[key];
  return Array.isArray(v) ? v[0] : v;
}

async function getSession(force) {
  const now = Date.now();
  if (!force && session && sessionExp > now + 30000) return session;
  if (force) {
    session = null;
    sessionExp = 0;
    sessionPromise = null;
  }
  if (!sessionPromise) {
    sessionPromise = lib.handshake()
      .then(s => {
        session = s;
        sessionExp = Date.now() + SESSION_TTL;
        return s;
      })
      .finally(() => { sessionPromise = null; });
  }
  return sessionPromise;
}

async function api(path) {
  let r = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const sess = attempt === 0 ? await getSession() : await getSession(true);
    r = await lib.apiCall(sess, 'GET', path);
    if (r.status !== 401 && r.status !== 403) return r;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  return r;
}

function isSeries(kind, type, season, episode) {
  return Number(season) > 0 && Number(episode) > 0;
}

function normAudio(value) {
  const a = String(value || '').toLowerCase();
  if (a === 'leg' || a === 'sub' || a === 'legendado' || a === 'subtitled') return 'sub';
  return 'dub';
}

function makeSource(configUrl, audio) {
  const wanted = audio === 'sub' ? 'und' : 'por';
  const token = lib.signToken({ u: configUrl, a: wanted, exp: Date.now() + TOKEN_TTL });
  return {
    id: 'orblue-' + audio,
    server: 'Orblue',
    quality: '',
    audio,
    audio_label: audio === 'sub' ? 'Legendado' : 'Dublado',
    language: audio === 'sub' ? 'LEG' : 'DUB',
    format: 'HLS',
    type: 'HLS',
    browser_playable: true,
    size_bytes: 0,
    url: '/api/play?ob=master&t=' + encodeURIComponent(token),
    expires_at: ''
  };
}

function pickEpisode(seasons, season, episode) {
  for (const sn of Array.isArray(seasons) ? seasons : []) {
    const snum = sn.season_number !== undefined ? sn.season_number : sn.number;
    if (Number(snum) !== Number(season)) continue;
    for (const ep of sn.episodes || []) {
      if (Number(ep.episode_number) === Number(episode)) return ep;
    }
  }
  return null;
}

async function addMovieLinks(tmdb, sources, suffix, trace) {
  const r = await api('playback/movies/' + tmdb + (suffix || ''));
  if (trace) trace.push({ suffix: suffix || '', status: r && r.status, body: String(typeof (r && r.body) === 'string' ? r.body : JSON.stringify((r && r.body) || '')).slice(0, 220) });
  const links = (r && r.body && r.body.data && r.body.data.links) || [];
  for (const link of links) {
    const url = String(link && link.url || '');
    if (!url || !lib.validConfigUrl(url)) continue;
    const audio = normAudio(link.audio);
    if (!sources.has(audio)) sources.set(audio, makeSource(url, audio));
  }
}

const SEARCH_CACHE = new Map();

function normTitle(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

async function searchOrblue(title, year, series, trace) {
  const wanted = normTitle(title);
  if (!wanted) return null;
  const key = wanted + '|' + String(year || '') + '|' + (series ? '1' : '0');
  const hit = SEARCH_CACHE.get(key);
  if (hit && hit.exp > Date.now()) {
    if (trace) trace.push({ searchCached: true, tmdb: hit.tmdb || null });
    return hit.tmdb;
  }
  let items = [];
  try {
    const r = await api('search?q=' + encodeURIComponent(title));
    items = r && r.body && Array.isArray(r.body.data) ? r.body.data : [];
  } catch {
    SEARCH_CACHE.set(key, { exp: Date.now() + 5 * 60 * 1000, tmdb: null });
    return null;
  }
  let best = null;
  let bestScore = -1;
  for (const item of items) {
    const t = normTitle(item && item.title);
    if (!t) continue;
    let score = 0;
    if (t === wanted) score += 100;
    else if (t.includes(wanted) || wanted.includes(t)) score += 45;
    const y = Number(item && item.year) || 0;
    if (year && y === Number(year)) score += 40;
    const k = String(item && item.kind || '').toLowerCase();
    if (series && /serie|series|anime|dorama|novela/.test(k)) score += 20;
    if (!series && k === 'movie') score += 20;
    if (score > bestScore) { best = item; bestScore = score; }
  }
  const tmdb = String(best && best.tmdb_id || '').trim();
  const found = /^\d{1,9}$/.test(tmdb) ? tmdb : null;
  SEARCH_CACHE.set(key, { exp: Date.now() + (found ? 30 * 60 * 1000 : 5 * 60 * 1000), tmdb: found });
  if (SEARCH_CACHE.size > 300) {
    const first = SEARCH_CACHE.keys().next().value;
    SEARCH_CACHE.delete(first);
  }
  if (trace) trace.push({ search: title, count: items.length, tmdb: found });
  return found;
}

async function collectOrblue(tmdb, series, season, episode, sources, trace) {
  if (series) {
    for (const [suffix, audio] of [['', 'dub'], ['&audio=leg', 'sub']]) {
      if (sources.has(audio)) continue;
      let r;
      try { r = await api('playback/series/' + tmdb + '/seasons?expand=episodes' + suffix); } catch { continue; }
      const ep = pickEpisode(r && r.body && r.body.data, season, episode);
      const url = String(ep && ep.player_url || '');
      if (!url || !lib.validConfigUrl(url)) continue;
      sources.set(audio, makeSource(url, audio));
    }
  } else {
    await addMovieLinks(tmdb, sources, '', trace);
    if (!sources.has('dub')) {
      try { await addMovieLinks(tmdb, sources, '?audio=dub', trace); } catch {}
    }
    if (!sources.has('sub')) {
      try { await addMovieLinks(tmdb, sources, '?audio=leg', trace); } catch {}
    }
  }
}

async function resolveOrblueSources(query, trace) {
  if (!ENABLED) return null;
  let tmdb = String(val(query, 'tmdb') || '').trim();
  const title = String(val(query, 'title') || '').trim();
  const year = String(val(query, 'year') || '').trim();
  const rawSeason = val(query, 'season');
  const rawEpisode = val(query, 'episode');
  const season = rawSeason !== null && rawSeason !== undefined && rawSeason !== '' ? Number(rawSeason) : null;
  const episode = rawEpisode !== null && rawEpisode !== undefined && rawEpisode !== '' ? Number(rawEpisode) : null;
  const series = isSeries(val(query, 'kind'), val(query, 'type'), season, episode);
  if (series && (!Number.isInteger(season) || !Number.isInteger(episode))) return null;

  const hasTmdb = /^\d{1,9}$/.test(tmdb);
  if (!hasTmdb && !title) return null;
  const ident = hasTmdb ? tmdb : 't:' + normTitle(title);
  const key = (series ? 's' : 'm') + ':' + ident + ':' + (series ? season + ':' + episode : '');
  if (String(val(query, 'fresh') || '') === '1') RESOLVE_CACHE.delete(key);
  const hit = RESOLVE_CACHE.get(key);
  if (hit && hit.exp > Date.now()) {
    if (trace) trace.push({ cached: true, key });
    return hit.value;
  }

  const sources = new Map();
  try {
    if (!hasTmdb) {
      tmdb = await searchOrblue(title, year, series, trace);
      if (!tmdb) return null;
    }
    await collectOrblue(tmdb, series, season, episode, sources, trace);
    if (!sources.size && title) {
      const alt = await searchOrblue(title, year, series, trace);
      if (alt && alt !== tmdb) {
        tmdb = alt;
        await collectOrblue(tmdb, series, season, episode, sources, trace);
      }
    }
  } catch (e) {
    return null;
  }

  const list = Array.from(sources.values());
  const value = list.length ? { sources: list, title: '', kind: series ? 'series' : 'filmes' } : null;
  if (value) RESOLVE_CACHE.set(key, { exp: Date.now() + CACHE_TTL, value });
  if (RESOLVE_CACHE.size > 300) {
    const first = RESOLVE_CACHE.keys().next().value;
    RESOLVE_CACHE.delete(first);
  }
  return value;
}

async function debugOrblue(tmdb) {
  const steps = [];
  const t0 = Date.now();
  try {
    const tNo = Date.now();
    const rNo = await lib.apiCall(null, 'GET', 'playback/movies/' + String(tmdb || '872585'));
    steps.push({
      step: 'playback-nosession',
      ms: Date.now() - tNo,
      status: rNo && rNo.status,
      body: String(typeof rNo.body === 'string' ? rNo.body : JSON.stringify(rNo.body || '')).slice(0, 300)
    });
    const sess = await lib.handshake();
    steps.push({ step: 'handshake', ms: Date.now() - t0 });
    const t1 = Date.now();
    const r = await lib.apiCall(sess, 'GET', 'playback/movies/' + String(tmdb || '872585'));
    steps.push({
      step: 'playback',
      ms: Date.now() - t1,
      status: r && r.status,
      body: String(typeof r.body === 'string' ? r.body : JSON.stringify(r.body || '')).slice(0, 300)
    });
    const links = (r && r.body && r.body.data && r.body.data.links) || [];
    const firstLink = links[0] || null;
    let host = '';
    try { host = firstLink && firstLink.url ? new URL(firstLink.url).host : ''; } catch {}
    steps.push({
      step: 'links',
      count: links.length,
      first: firstLink ? { audio: firstLink.audio, server: firstLink.server, quality: firstLink.quality, host } : null
    });
    if (firstLink && lib.validConfigUrl(firstLink.url)) {
      const t2 = Date.now();
      try {
        const got = await lib.fetchConfig(firstLink.url);
        const cfg = got && got.cfg || {};
        steps.push({
          step: 'config',
          ms: Date.now() - t2,
          fontes: Array.isArray(cfg.fontes) ? cfg.fontes.length : 0,
          results: Array.isArray(cfg.results) ? cfg.results.length : 0
        });
      } catch (e) {
        steps.push({ step: 'config', ms: Date.now() - t2, error: String(e && e.message || e) });
      }
    }
    return { ok: true, steps };
  } catch (e) {
    return {
      ok: false,
      steps,
      ms: Date.now() - t0,
      error: String(e && e.message || e),
      cause: String(e && e.cause && e.cause.message || ''),
      stack: String(e && e.stack || '').split('\n').slice(0, 5).join(' | ')
    };
  }
}

async function debugResolve(tmdb) {
  const key = 'm:' + String(tmdb) + ':';
  RESOLVE_CACHE.delete(key);
  const trace = [];
  const t0 = Date.now();
  const value = await resolveOrblueSources({ tmdb: String(tmdb), kind: 'movie' }, trace);
  return { ok: true, ms: Date.now() - t0, count: value ? value.sources.length : 0, trace };
}

module.exports = { resolveOrblueSources, debugOrblue, debugResolve, orblueEnabled: () => ENABLED };
