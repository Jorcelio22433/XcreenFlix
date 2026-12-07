const { request, parseSearch, decodeEntities, stripTags, normalize, scoreCandidate, upgradeImage, audioFromType, BASE } = require('./_smartplay');
const TURKISH_TITLES = require('../data/turkish.json');
const { enforcePublicRateLimit } = require('./_public-rate-limit');
const { requireAppToken } = require('./_app-token');
const { getTmdbDetails } = require('./_tmdb_catalog');
const contentAlerts = require('./_content-alerts');

function keepAlive(task) {
  try {
    var store = globalThis[Symbol.for('@vercel/request-context')];
    var ctx = store && typeof store.get === 'function' ? store.get() : null;
    if (ctx && typeof ctx.waitUntil === 'function') {
      ctx.waitUntil(task);
      return true;
    }
  } catch (e) {}
  return false;
}

const FRONT = { filmes: 'movie', series: 'series', animes: 'anime', doramas: 'dorama', novelas: 'novela' };
const BACK = { movie: 'filmes', movies: 'filmes', filmes: 'filmes', series: 'series', anime: 'animes', animes: 'animes', dorama: 'doramas', doramas: 'doramas', novela: 'novelas', novelas: 'novelas' };
const ALL_KINDS = ['filmes', 'series', 'animes', 'doramas', 'novelas'];
const GENRE_ALIASES = {
  'acao-e-aventura': 'action-adventure',
  'sci-fi-e-fantasia': 'sci-fi-fantasy',
  'infantil': 'kids',
  'reality': 'reality-show',
  'romance-turco': 'romance',
  'guerra-e-politica': 'guerra'
};
const LIST_CACHE = new Map();
const LIST_TTL = 60 * 1000;
const SEARCH_CACHE = new Map();
const SEARCH_INFLIGHT = new Map();
const SEARCH_TTL = 90 * 1000;
const SEARCH_CACHE_MAX = 200;
const DETAIL_BASE_CACHE = new Map();
const DETAIL_EPISODES_CACHE = new Map();
const DETAIL_CACHE_TTL = 10 * 60 * 1000;
const DETAIL_CACHE_MAX = 200;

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

function backKind(value) {
  const key = String(first(value) || '').trim().toLowerCase();
  return BACK[key] || '';
}

function frontKind(value) {
  const key = String(first(value) || '').trim().toLowerCase();
  return FRONT[key] || key;
}

function normalizeSeason(value) {
  const n = parseInt(first(value) || '', 10);
  return Number.isFinite(n) && n > 0 && n < 1000 ? n : 0;
}

function slugify(value) {
  return normalize(value).replace(/ /g, '-');
}

function posterOf(block) {
  const match = /<img[^>]*(?:data-src|src)="([^"]+)"/i.exec(block);
  return match ? decodeEntities(match[1]) : '';
}

function parseSlider(html) {
  const items = [];
  const re = /<article class="item">([\s\S]*?)<\/article>/gi;
  let match;
  while ((match = re.exec(html))) {
    const block = match[1];
    const link = /href="\/posts\/([^/"]+)\/post\/(\d+)"/i.exec(block);
    if (!link) continue;
    const titleMatch = /<h3 class="title">([\s\S]*?)<\/h3>/i.exec(block);
    const altMatch = /alt="([^"]*)"/i.exec(block);
    const yearMatch = /<span>(\d{4})<\/span>/i.exec(block);
    const title = stripTags(titleMatch ? titleMatch[1] : altMatch ? altMatch[1] : '');
    if (!title) continue;
    items.push({
      kind: frontKind(link[1]),
      slug: link[2],
      title,
      year: yearMatch ? Number(yearMatch[1]) : '',
      rating: 0,
      poster: upgradeImage(posterOf(block), 'w500'),
      backdrop: upgradeImage(posterOf(block), 'w1280'),
      certification: ''
    });
  }
  return items;
}

function cardItem(card) {
  return {
    kind: frontKind(card.kind),
    slug: String(card.id),
    title: card.title,
    year: card.year || '',
    rating: 0,
    poster: upgradeImage(card.poster, 'w500'),
    backdrop: upgradeImage(card.poster, 'w780'),
    certification: '',
    audios: Array.isArray(card.audios) ? card.audios : []
  };
}

function parseCards(html) {
  return parseSearch(html).map(cardItem);
}

function dedupe(items) {
  const seen = new Set();
  return items.filter(item => {
    const key = `${item.kind}:${item.slug}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function parsePagination(html, fallbackPage) {
  const match = /Página\s+(\d+)\s+de\s+(\d+)/i.exec(html);
  return {
    page: match ? Number(match[1]) : fallbackPage,
    totalPages: match ? Number(match[2]) : 1
  };
}

// Descobre o áudio REAL de cada episódio (DUB/LEG) consultando os players dele.
// Antes todos os episódios herdavam o áudio do título inteiro. Em caso de falha/tempo esgotado
// o episódio fica sem "audios_checked" e a página usa o áudio do título como antes.
async function resolveEpisodeAudios(episodes, seasonId, cookies) {
  if (!Array.isArray(episodes) || !episodes.length) return;
  const list = episodes.slice(0, 60);
  const started = Date.now();
  let next = 0;
  async function worker() {
    while (next < list.length) {
      const ep = list[next++];
      if (Date.now() - started > 12000) return;
      try {
        const r = await request('/player/episode', {
          method: 'POST',
          accept: 'application/json',
          timeout: 5000,
          referer: `${BASE}/season/${seasonId}/episodes`,
          cookies,
          body: { ep_id: ep.id, action_type: 'PLAY' }
        });
        if (!r.ok) continue;
        const data = JSON.parse(r.text);
        const players = Array.isArray(data && data.players) ? data.players : [];
        if (!players.length) continue;
        const found = new Set();
        players.forEach(pl => {
          const lang = String((pl && pl.lang) || '').toUpperCase();
          const file = String((pl && pl.file) || '');
          const pathAudio = /\/dub(?:\/|$)/i.test(file) ? 'dub'
            : /\/leg(?:\/|$)/i.test(file) ? 'sub'
            : /\/dual(?:\/|$)/i.test(file) ? 'dual' : '';
          if (pathAudio === 'dual' || /\bDUAL\b/.test(lang)) { found.add('dub'); found.add('sub'); }
          else if (pathAudio === 'dub' || /\bDUB/.test(lang)) found.add('dub');
          else if (pathAudio === 'sub' || /\bLEG/.test(lang)) found.add('sub');
        });
        ep.audios = ['dub', 'sub'].filter(a => found.has(a));
        ep.audios_checked = true;
      } catch {}
    }
  }
  await Promise.all(Array.from({ length: Math.min(6, list.length) }, worker));
}

function parseEpisodes(html, audios = []) {
  const episodes = [];
  const seen = new Set();
  const re = /loadEpisodePlayers\('(\d+)',\s*'PLAY'\)/gi;
  let match;
  while ((match = re.exec(html))) {
    const id = Number(match[1]);
    if (seen.has(id)) continue;
    seen.add(id);
    const episodeStart = html.lastIndexOf('<div class="episode">', match.index);
    const latestStart = html.lastIndexOf('<article class="item se episodes">', match.index);
    const start = Math.max(episodeStart, latestStart, 0);
    const rest = html.slice(match.index + match[0].length);
    const next = rest.search(/loadEpisodePlayers\('[^']+',\s*'PLAY'\)/i);
    const end = next < 0 ? html.length : match.index + match[0].length + next;
    const block = html.slice(start, end);
    const label = /EP\s+(\d+)x(\d+)/i.exec(block);
    if (!label) continue;
    const season = Number(label[1]);
    const episode = Number(label[2]);
    const link = /href="\/posts\/([^/"]+)\/post\/(\d+)"/i.exec(block);
    const titleMatch = /<h3[^>]*>[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/i.exec(block);
    const title = stripTags(titleMatch ? titleMatch[1] : '');
    const descMatch = /<div class="episode-desc">([\s\S]*?)<\/div>/i.exec(block);
    const dateMatch = /(\d{2})\/(\d{2})\/(\d{4})/.exec(block);
    episodes.push({
      id,
      season_number: season,
      episode_number: episode,
      name: `Episódio ${episode}`,
      code: `S${String(season).padStart(2, '0')}E${String(episode).padStart(2, '0')}`,
      still: upgradeImage(posterOf(block), 'w500'),
      overview: descMatch ? stripTags(descMatch[1]) : '',
      runtime: 0,
      rating: 0,
      audios: Array.isArray(audios) ? audios.slice() : [],
      available_at: dateMatch ? `${dateMatch[3]}-${dateMatch[2]}-${dateMatch[1]}` : '',
      content: {
        kind: frontKind(link ? link[1] : 'series'),
        slug: link ? link[2] : '',
        title: title || 'Série',
        poster: upgradeImage(posterOf(block), 'w500')
      }
    });
  }
  return episodes;
}

function parseSeasons(value) {
  if (!value) return [];
  let raw = String(value);
  try {
    raw = decodeURIComponent(raw);
  } catch {}
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.map((season, index) => ({
    number: Number(season.t) || index + 1,
    name: String(season.nome || `Temporada ${Number(season.t) || index + 1}`),
    episode_count: 0,
    id: season.ID,
    tmdb: season.tmdb
  }));
}

function parseGenres(html) {
  const genres = [];
  const re = /<a href="\/genre\/[^"]+"[^>]*>([\s\S]*?)<\/a>/gi;
  let match;
  while ((match = re.exec(html))) {
    const name = stripTags(match[1]);
    if (!name) continue;
    const slug = slugify(name);
    if (genres.some(item => item.slug === slug)) continue;
    genres.push({ slug, name });
  }
  return genres;
}

const GENRE_CACHE = { data: null, expires: 0 };

async function fetchGenres() {
  if (GENRE_CACHE.data && GENRE_CACHE.expires > Date.now()) return GENRE_CACHE.data;
  const response = await request('/genres', { accept: 'text/html', timeout: 18000 });
  if (!response.ok) return [];
  const items = [];
  const re = /<a href="\/genre\/(\d+)\/1"[\s\S]*?style="background: url\('([^']+)'\)"[\s\S]*?<span>([\s\S]*?)<\/span>/gi;
  let match;
  while ((match = re.exec(response.text))) {
    const name = stripTags(match[3]);
    if (!name) continue;
    items.push({ id: Number(match[1]), name, slug: slugify(name), backdrop: decodeEntities(match[2]) });
  }
  GENRE_CACHE.data = items;
  GENRE_CACHE.expires = Date.now() + 60 * 60 * 1000;
  return items;
}

async function genrePage(genreId, page) {
  const response = await request(`/genre/${genreId}/${page}`, { accept: 'text/html', timeout: 18000 });
  if (!response.ok) throw new Error(`upstream_${response.status}`);
  const items = parseCards(response.text);
  const pagination = parsePagination(response.text, page);
  return { items, page: pagination.page, totalPages: pagination.totalPages };
}

async function listPage(kind, page) {
  const key = `${kind}:${page}`;
  const cached = LIST_CACHE.get(key);
  if (cached && cached.expires > Date.now()) return cached.data;
  const response = await request(`/posts/${kind}/${page}`, { accept: 'text/html', timeout: 18000 });
  if (!response.ok) throw new Error(`upstream_${response.status}`);
  const items = parseCards(response.text);
  const pagination = parsePagination(response.text, page);
  const data = {
    items,
    page: pagination.page,
    totalPages: pagination.totalPages
  };
  LIST_CACHE.set(key, { data, expires: Date.now() + LIST_TTL });
  return data;
}

async function searchPage(term, page) {
  const key = `${term.trim().toLowerCase()}:${page}`;
  const cached = SEARCH_CACHE.get(key);
  if (cached && cached.expires > Date.now()) return cached.data;
  const running = SEARCH_INFLIGHT.get(key);
  if (running) return running;
  const task = (async () => {
    const response = await request(`/search/${page}?search=${encodeURIComponent(term)}`, { accept: 'text/html', timeout: 18000 });
    if ((response.status >= 300 && response.status < 400) || [400, 404, 410, 422].includes(response.status)) return { items: [], page: 1, totalPages: 1 };
    if (!response.ok) throw new Error(`upstream_${response.status}`);
    const items = parseCards(response.text);
    const pagination = parsePagination(response.text, page);
    const data = { items, page: pagination.page, totalPages: pagination.totalPages };
    if (SEARCH_CACHE.size >= SEARCH_CACHE_MAX) {
      const oldest = SEARCH_CACHE.keys().next().value;
      if (oldest !== undefined) SEARCH_CACHE.delete(oldest);
    }
    SEARCH_CACHE.set(key, { data, expires: Date.now() + SEARCH_TTL });
    return data;
  })();
  SEARCH_INFLIGHT.set(key, task);
  try {
    return await task;
  } finally {
    SEARCH_INFLIGHT.delete(key);
  }
}

const EPISODE_OVERVIEW_CACHE = new Map();
const EPISODE_OVERVIEW_TTL = 15 * 60 * 1000;

async function episodeOverviewMap(content, season) {
  const key = `${content.kind}:${content.slug}:${season}`;
  const cached = EPISODE_OVERVIEW_CACHE.get(key);
  if (cached && cached.expires > Date.now()) return cached.data;
  const kind = backKind(content.kind);
  if (!kind || !content.slug) return {};
  const response = await request(`/posts/${kind}/post/${content.slug}`, { accept: 'text/html', timeout: 18000 });
  if (!response.ok) return {};
  const seasons = parseSeasons(response.cookies[`seasons_${content.slug}`]);
  const target = seasons.find(item => item.number === season) || seasons[0];
  if (!target || !target.id) return {};
  const page = await request(`/season/${target.id}/episodes`, {
    accept: 'text/html',
    timeout: 18000,
    cookies: response.cookies
  });
  if (!page.ok) return {};
  const data = {};
  for (const episode of parseEpisodes(page.text)) {
    if (episode.overview) data[episode.episode_number] = episode.overview;
  }
  EPISODE_OVERVIEW_CACHE.set(key, { data, expires: Date.now() + EPISODE_OVERVIEW_TTL });
  return data;
}

async function enrichEpisodeOverviews(items) {
  const groups = new Map();
  for (const item of items) {
    if (item.overview || !item.content || !item.content.slug) continue;
    const key = `${item.content.kind}:${item.content.slug}:${item.season_number}`;
    if (!groups.has(key)) groups.set(key, { content: item.content, season: item.season_number, items: [] });
    groups.get(key).items.push(item);
  }
  await mapLimit([...groups.values()], 8, async group => {
    try {
      const data = await episodeOverviewMap(group.content, group.season);
      for (const item of group.items) item.overview = data[item.episode_number] || '';
    } catch {}
  });
  return items;
}

const EPISODES_PAGE_CACHE = new Map();
const EPISODES_PAGE_TTL = 2 * 60 * 1000;

async function episodesPage(page, light = false) {
  const key = `${page}:${light ? 'light' : 'full'}`;
  const cached = EPISODES_PAGE_CACHE.get(key);
  if (cached && cached.expires > Date.now()) return cached.data;
  const response = await request(`/episodes/${page}`, { accept: 'text/html', timeout: 18000 });
  if (!response.ok) throw new Error(`upstream_${response.status}`);
  const parsed = parseEpisodes(response.text);
  const items = light ? parsed : await enrichEpisodeOverviews(parsed);
  const pagination = parsePagination(response.text, page);
  const data = { items, page: pagination.page, totalPages: pagination.totalPages };
  EPISODES_PAGE_CACHE.set(key, { data, expires: Date.now() + EPISODES_PAGE_TTL });
  return data;
}

const SPECIAL_PAGE_SIZE = 18;
const DUB_CACHE = { data: null, expires: 0 };
const TURK_CACHE = { data: null, expires: 0 };

function isDubbed(item) {
  return Array.isArray(item.audios) && item.audios.includes('dub');
}

async function dubbedAnimePage(page) {
  const now = Date.now();
  if (!DUB_CACHE.data || DUB_CACHE.expires <= now) {
    DUB_CACHE.data = { items: [], keys: new Set(), scanned: 0, totalPages: 1 };
    DUB_CACHE.expires = now + 15 * 60 * 1000;
  }
  const data = DUB_CACHE.data;
  const need = page * SPECIAL_PAGE_SIZE;
  while (data.items.length < need && data.scanned < data.totalPages && data.scanned < 60) {
    const next = data.scanned + 1;
    const result = await listPage('animes', next);
    data.totalPages = Math.max(1, result.totalPages);
    data.scanned = next;
    for (const item of result.items) {
      if (!isDubbed(item)) continue;
      const key = `${item.kind}:${item.slug}`;
      if (data.keys.has(key)) continue;
      data.keys.add(key);
      data.items.push(item);
    }
  }
  const exhausted = data.scanned >= data.totalPages;
  const totalPages = exhausted
    ? Math.max(1, Math.ceil(data.items.length / SPECIAL_PAGE_SIZE))
    : Math.max(page + 1, Math.ceil(data.items.length / SPECIAL_PAGE_SIZE));
  return {
    items: data.items.slice((page - 1) * SPECIAL_PAGE_SIZE, page * SPECIAL_PAGE_SIZE),
    page,
    totalPages,
    total: data.items.length
  };
}

async function mapTurkishTitle(title) {
  try {
    const result = await searchPage(title, 1);
    let best = null;
    let bestScore = 0;
    for (const item of result.items) {
      if (item.kind !== 'series' && item.kind !== 'novela') continue;
      const score = scoreCandidate(item, title, item.kind);
      if (score > bestScore) {
        best = item;
        bestScore = score;
      }
    }
    return bestScore >= 400 ? best : null;
  } catch {
    return null;
  }
}

async function mapLimit(items, limit, mapper) {
  const output = new Array(items.length);
  let index = 0;
  async function worker() {
    while (index < items.length) {
      const current = index++;
      output[current] = await mapper(items[current]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return output;
}

async function turkishRomancePage(page) {
  const now = Date.now();
  if (!TURK_CACHE.data || TURK_CACHE.expires <= now) {
    TURK_CACHE.data = { items: [], keys: new Set(), index: 0, exhausted: false };
    TURK_CACHE.expires = now + 30 * 60 * 1000;
  }
  const data = TURK_CACHE.data;
  const need = page * SPECIAL_PAGE_SIZE;
  while (data.items.length < need && !data.exhausted) {
    const titles = TURKISH_TITLES.slice(data.index, data.index + 20);
    data.index += titles.length;
    if (!titles.length) {
      data.exhausted = true;
      break;
    }
    if (data.index >= TURKISH_TITLES.length) data.exhausted = true;
    const mapped = await mapLimit(titles, 6, mapTurkishTitle);
    for (const item of mapped) {
      if (!item) continue;
      const key = `${item.kind}:${item.slug}`;
      if (data.keys.has(key)) continue;
      data.keys.add(key);
      data.items.push(item);
    }
  }
  const totalPages = data.exhausted
    ? Math.max(1, Math.ceil(data.items.length / SPECIAL_PAGE_SIZE))
    : Math.max(page + 1, Math.ceil(data.items.length / SPECIAL_PAGE_SIZE));
  return {
    items: data.items.slice((page - 1) * SPECIAL_PAGE_SIZE, page * SPECIAL_PAGE_SIZE),
    page,
    totalPages,
    total: data.items.length
  };
}

function payload(page, totalPages, items, totalOverride) {
  const total = Number.isFinite(totalOverride) ? totalOverride : (items.length ? totalPages * items.length : 0);
  return {
    page,
    total,
    total_pages: totalPages,
    has_more: page < totalPages,
    total_items: total,
    items
  };
}

async function proxyHome(req, res) {
  if (!requireAppToken(req, res)) return;
  res.setHeader('Cache-Control', 'private, no-store');
  const method = String(req.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') return send(res, 405, { error: 'method_not_allowed' });
  if (!(await enforcePublicRateLimit(req, res, 'pubhome', 180))) return;
  try {
    const response = await request('/', { accept: 'text/html', timeout: 18000 });
    if (!response.ok) return send(res, 502, { error: 'upstream_http_error', status: response.status });
    const sections = parseHomeSections(response.text);
    const featured = dedupe(parseSlider(response.text));
    const launchSection = sections.find(section => normalize(section.title).includes('lancamento'));
    const todaySection = sections.find(section => normalize(section.title).includes('top 10 de hoje'));
    const launches = launchSection ? launchSection.items : featured;
    const top10 = todaySection ? todaySection.items.slice(0, 10) : dedupe(parseCards(response.text).filter(item => item.year)).slice(0, 10);
    if (!sections.length && !launches.length && !top10.length && !featured.length) return send(res, 502, { error: 'home_parse_failed' });
    send(res, 200, { type: 'home', featured, launches, top10, sections });
    if (launches.length) {
      const task = Promise.race([
        contentAlerts.checkLaunches(launches, {
          resolveDetails: item => getDetails({ kind: item.kind, slug: item.slug, light: 1 })
        }),
        new Promise(resolve => setTimeout(resolve, 20000))
      ]).catch(function (error) {
        console.error('Content alerts failed', error && error.message ? error.message : error);
      });
      if (!keepAlive(task)) await task;
    }
    return;
  } catch (error) {
    return send(res, 502, { error: 'catalog_failed', message: String(error && error.message ? error.message : error) });
  }
}

function sectionHref(title) {
  const key = normalize(title);
  if (key.includes('episodio')) return '/episodios.html';
  if (key.includes('lancamento')) return '/catalogo.html?collection=launches';
  if (key.includes('serie')) return '/catalogo.html?kind=series';
  if (key.includes('anime')) return '/catalogo.html?kind=anime';
  if (key.includes('novela')) return '/catalogo.html?kind=novela';
  if (key.includes('filme')) return '/catalogo.html?kind=movie';
  return '/catalogo.html';
}

function parseHomeSections(html) {
  const sections = [];
  const re = /<header><h2>([\s\S]*?)<\/h2>[\s\S]*?<div id="([^"]+)" class="[^"]*items[^"]*">/gi;
  let match;
  while ((match = re.exec(html))) {
    const title = stripTags(match[1]);
    if (!title) continue;
    const start = match.index + match[0].length;
    const rest = html.slice(start);
    const next = rest.search(/<header><h2>|<div class="module">|<footer/i);
    const end = next < 0 ? html.length : start + next;
    const block = html.slice(start, end);
    let items;
    if (/episódios/i.test(title) || match[2] === 'list_all_episodes') {
      items = dedupe(parseEpisodes(block).map(item => ({
        kind: item.content.kind,
        slug: item.content.slug,
        title: item.content.title,
        year: '',
        rating: 0,
        poster: item.still || item.content.poster || '',
        backdrop: item.still || item.content.poster || '',
        certification: ''
      })).filter(item => item.slug));
    } else {
      items = dedupe(parseCards(block));
    }
    if (items.length) sections.push({ title, href: sectionHref(title), items });
  }
  return sections;
}

function failure(status, code, message) {
  const error = new Error(message || code);
  error.status = status;
  error.code = code;
  return error;
}

async function getProviderDetails(query = {}) {
  const kind = backKind(query.kind);
  const light = first(query.light) === '1' || first(query.light) === true;
  const noAudios = /^(1|true|yes)$/i.test(String(first(query.noaudios) || ''));
  let slug = String(first(query.slug) || '').trim();
  if (!kind || !slug) throw failure(400, 'invalid_details_query');
  if (!slug || slug.length > 12) throw failure(400, 'invalid_details_query');
  if (!/^\d+$/.test(slug)) {
    try {
      const wanted = slug.replace(/-/g, ' ');
      const cards = parseSearch((await request(`/search/1?search=${encodeURIComponent(wanted)}`, { accept: 'text/html', timeout: 18000 })).text);
      let best = null;
      let bestScore = -1;
      for (const card of cards) {
        if (frontKind(card.kind) !== frontKind(kind)) continue;
        const score = scoreCandidate(card, wanted, kind, 0);
        if (score > bestScore) {
          best = card;
          bestScore = score;
        }
      }
      if (best && bestScore >= 250) slug = best.id;
    } catch {}
  }
  if (!/^\d+$/.test(slug)) throw failure(404, 'details_not_found');
  const baseKey = `${kind}:${slug}`;
  let base = DETAIL_BASE_CACHE.get(baseKey);
  if (!base || base.expires <= Date.now()) {
    const response = await request(`/posts/${kind}/post/${slug}`, { accept: 'text/html', timeout: 18000 });
    if (!response.ok) throw failure(502, 'upstream_http_error', `HTTP ${response.status}`);
    const html = response.text;
    const title = stripTags((/<p class="title">([\s\S]*?)<\/p>/i.exec(html) || [])[1] || '');
    if (!title) throw failure(502, 'details_not_found');
    base = {
      title,
      synopsis: stripTags((/<p class="synopsis">([\s\S]*?)<\/p>/i.exec(html) || [])[1] || ''),
      poster: upgradeImage(decodeEntities((/<div class="poster-center">[\s\S]*?<img[^>]*src="([^"]+)"/i.exec(html) || [])[1] || ''), 'w500'),
      backdrop: '',
      genres: parseGenres(html),
      seasons: parseSeasons(response.cookies[`seasons_${slug}`]),
      cookies: response.cookies,
      audios: [],
      expires: Date.now() + DETAIL_CACHE_TTL
    };
    base.backdrop = upgradeImage(decodeEntities((/<div class="backdrop">[\s\S]*?<img[^>]*src="([^"]+)"/i.exec(html) || [])[1] || ''), 'w780') || base.poster;
    if (DETAIL_BASE_CACHE.size >= DETAIL_CACHE_MAX) DETAIL_BASE_CACHE.clear();
    DETAIL_BASE_CACHE.set(baseKey, base);
  }
  const { title, synopsis, poster, genres, seasons } = base;
  const backdrop = base.backdrop || poster;
  const requested = normalizeSeason(first(query.season) || first(query.temporada)) || 1;
  const season = seasons.find(item => item.number === requested) || seasons[0] || null;
  let audios = Array.isArray(base.audios) ? base.audios.slice() : [];
  let episodes = [];
  if (!light) {
    if (!noAudios && !audios.length) {
      try {
        const searchResponse = await request(`/search/1?search=${encodeURIComponent(title)}`, { accept: 'text/html', timeout: 18000 });
        const card = parseSearch(searchResponse.text).find(item => String(item.id) === String(slug));
        if (card) {
          audios = Array.isArray(card.audios) ? card.audios : [];
          base.audios = audios.slice();
        }
      } catch {}
    }
    if (season && season.id) {
      const episodeKey = `${baseKey}:${season.number}:${noAudios ? 'fast' : 'full'}`;
      const cached = DETAIL_EPISODES_CACHE.get(episodeKey);
      if (cached && cached.expires > Date.now()) {
        episodes = cached.episodes.map(item => ({ ...item }));
      } else {
        const page = await request(`/season/${season.id}/episodes`, {
          accept: 'text/html',
          timeout: 18000,
          cookies: base.cookies
        });
        if (page.ok) {
          episodes = parseEpisodes(page.text, audios);
          if (!noAudios) await resolveEpisodeAudios(episodes, season.id, page.cookies);
          if (DETAIL_EPISODES_CACHE.size >= DETAIL_CACHE_MAX) DETAIL_EPISODES_CACHE.clear();
          DETAIL_EPISODES_CACHE.set(episodeKey, { episodes, expires: Date.now() + DETAIL_CACHE_TTL });
        }
      }
    }
  }
  return {
    type: 'details',
    item: {
      kind: frontKind(kind),
      slug,
      title,
      year: '',
      rating: 0,
      poster,
      backdrop,
      certification: '',
      overview: synopsis,
      genres,
      seasons,
      tmdb: season && /^\d+$/.test(String(season.tmdb || '')) ? String(season.tmdb) : '',
      seasons_count: seasons.length,
      number_of_episodes: episodes.length,
      runtime: 0,
      audios,
      castMembers: [],
      directors: [],
      badges: []
    },
    season: season ? season.number : 0,
    episodes
  };
}

async function getDetails(query = {}) {
  const forceProvider = /^(1|true|yes)$/i.test(String(first(query.provider) || ''));
  if (forceProvider) return getProviderDetails(query);
  try {
    const tmdb = await getTmdbDetails(query);
    if (tmdb) {
      const isSeries = String(tmdb.item && tmdb.item.kind || '').toLowerCase() === 'series' ||
        !!(tmdb.item && Array.isArray(tmdb.item.seasons) && tmdb.item.seasons.length);
      const episodes = Array.isArray(tmdb.episodes) ? tmdb.episodes : [];
      if (!isSeries || episodes.length) return tmdb;
      try {
        const provider = await getProviderDetails(query);
        if (provider && Array.isArray(provider.episodes) && provider.episodes.length) {
          const providerSeason = provider.episodes.find(item => item && item.season_number) || {};
          return {
            ...tmdb,
            episodes: provider.episodes,
            season: providerSeason.season_number || provider.season || tmdb.season,
            item: {
              ...tmdb.item,
              seasons: provider.item && Array.isArray(provider.item.seasons) && provider.item.seasons.length ? provider.item.seasons : tmdb.item.seasons,
              number_of_episodes: provider.item && provider.item.number_of_episodes || tmdb.item.number_of_episodes,
              audios: provider.item && Array.isArray(provider.item.audios) && provider.item.audios.length ? provider.item.audios : tmdb.item.audios,
              tmdb: tmdb.item && tmdb.item.tmdb || provider.item && provider.item.tmdb || ''
            }
          };
        }
      } catch {}
      return tmdb;
    }
  } catch (error) {
    console.error('TMDB details failed', error && error.message ? error.message : error);
  }
  return getProviderDetails(query);
}

async function proxyDetails(req, res) {
  if (!requireAppToken(req, res)) return;
  res.setHeader('Cache-Control', 'private, no-store');
  const method = String(req.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') return send(res, 405, { error: 'method_not_allowed' });
  if (!(await enforcePublicRateLimit(req, res, 'pubdetails', 120))) return;
  try {
    return send(res, 200, await getDetails(req.query || {}));
  } catch (error) {
    return send(res, error.status || 502, {
      error: error.code || 'catalog_failed',
      message: String(error && error.message ? error.message : error)
    });
  }
}

async function proxyList(req, res) {
  if (!requireAppToken(req, res)) return;
  res.setHeader('Cache-Control', 'private, no-store');
  const method = String(req.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') return send(res, 405, { error: 'method_not_allowed' });
  const query = req.query || {};
  const isSearch = String(first(query.kind) || '').toLowerCase() === 'search' || query.q !== undefined;
  if (!(await enforcePublicRateLimit(req, res, isSearch ? 'pubsearch' : 'publist', isSearch ? 90 : 180))) return;
  const rawKind = String(first(query.kind) || '').toLowerCase();
  const page = Math.min(100, Math.max(1, parseInt(first(query.page) || '1', 10) || 1));
  try {
    if (rawKind === 'episodes') {
      const light = /^(1|true|yes)$/i.test(String(first(query.light) || ''));
      res.setHeader('Cache-Control', 'private, no-store');
      const data = await episodesPage(page, light);
      return send(res, 200, { type: 'episodes', ...payload(data.page, data.totalPages, data.items) });
    }
    if (rawKind === 'search' || query.q !== undefined) {
      const term = String(first(query.q) || '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
      if (!term) return send(res, 400, { error: 'missing_query' });
      if (term.length > 100) return send(res, 400, { error: 'query_too_long', max_length: 100 });
      const data = await searchPage(term, page);
      return send(res, 200, { query: term, ...payload(data.page, data.totalPages, data.items) });
    }
    const rawKinds = first(query.kinds);
    let kinds;
    if (rawKinds !== undefined && String(rawKinds).trim() !== '') {
      kinds = [...new Set(String(rawKinds).split(',').map(backKind).filter(Boolean))];
    } else {
      const type = backKind(query.type);
      kinds = type ? [type] : ALL_KINDS;
    }
    if (!kinds.length) return send(res, 400, { error: 'invalid_type' });
    const genreSlug = String(first(query.genre) || '').trim();
    if (genreSlug === 'romance-turco') {
      const data = await turkishRomancePage(page);
      return send(res, 200, {
        type: 'all',
        ...payload(data.page, data.totalPages, data.items, data.totalPages * SPECIAL_PAGE_SIZE),
        filters: { genre: genreSlug, year: Number(first(query.year)) || '' }
      });
    }
    if (genreSlug === 'animes-dublado') {
      const data = await dubbedAnimePage(page);
      return send(res, 200, {
        type: 'anime',
        ...payload(data.page, data.totalPages, data.items, data.totalPages * SPECIAL_PAGE_SIZE),
        filters: { genre: genreSlug, year: Number(first(query.year)) || '' }
      });
    }
    let pages;
    if (genreSlug === 'isekai-animes') {
      pages = [await listPage('animes', page)];
    } else if (genreSlug) {
      const resolved = GENRE_ALIASES[genreSlug] || genreSlug;
      const genre = (await fetchGenres()).find(item => item.slug === resolved);
      if (genre) pages = [await genrePage(genre.id, page)];
    }
    if (!pages && genreSlug) {
      return send(res, 200, {
        type: backKind(query.type) ? frontKind(backKind(query.type)) : 'all',
        ...payload(page, 1, []),
        filters: { genre: genreSlug, year: Number(first(query.year)) || '' }
      });
    }
    if (!pages) pages = await Promise.all(kinds.map(kind => listPage(kind, page)));
    const type = backKind(query.type);
    let items = dedupe(pages.flatMap(result => result.items));
    let totalPages = Math.max(...pages.map(result => result.totalPages), 1);
    if (type) {
      items = items.filter(item => backKind(item.kind) === type);
    }
    return send(res, 200, {
      type: type ? frontKind(type) : 'all',
      ...payload(page, totalPages, items),
      filters: { genre: String(first(query.genre) || ''), year: Number(first(query.year)) || '' }
    });
  } catch (error) {
    return send(res, 502, { error: 'catalog_failed', message: String(error && error.message ? error.message : error) });
  }
}

async function proxyGenres(req, res) {
  if (!requireAppToken(req, res)) return;
  res.setHeader('Cache-Control', 'private, no-store');
  const method = String(req.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') return send(res, 405, { error: 'method_not_allowed' });
  if (!(await enforcePublicRateLimit(req, res, 'pubgenres', 180))) return;
  const base = require('../data/genres.json');
  let smart = [];
  try {
    smart = await fetchGenres();
  } catch {}
  const seen = new Set(base.map(item => item.slug));
  const genres = [...base, ...smart.filter(item => !seen.has(item.slug)).map(item => ({ slug: item.slug, name: item.name }))];
  const cards = smart.map(item => ({
    href: `/explorar.html?genre=${encodeURIComponent(item.slug)}`,
    backdrop: upgradeImage(item.backdrop, 'w780')
  }));
  return send(res, 200, { type: 'genres', genres, cards });
}

module.exports = { proxyHome, proxyList, proxyDetails, proxyGenres, getDetails, parseEpisodes, parseSeasons };
