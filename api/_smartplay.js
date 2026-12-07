const { resolveTmdbContent } = require('./_tmdb');

const BASE = 'https://smartplayliteapk.net';
const APP_HEADER = 'com.visionvibes2v2.trailer';
const BROWSER_UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 7; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/124.0 Mobile Safari/537.36';
const CACHE_TTL = 10 * 60 * 1000;
const SEARCH_TTL = 30 * 60 * 1000;
const SOURCES_CACHE = new Map();
const SEARCH_CACHE = new Map();
const KIND_CACHE = new Map();

function first(value) {
  return Array.isArray(value) ? value[0] : value;
}

const NAMED_ENTITIES = {
  atilde: 'ã', otilde: 'õ', ccedil: 'ç', aacute: 'á', eacute: 'é', iacute: 'í',
  oacute: 'ó', uacute: 'ú', acirc: 'â', ecirc: 'ê', ocirc: 'ô', agrave: 'à',
  egrave: 'è', igrave: 'ì', ograve: 'ò', ugrave: 'ù', auml: 'ä', euml: 'ë',
  iuml: 'ï', ouml: 'ö', uuml: 'ü', ntilde: 'ñ', szlig: 'ß', aelig: 'æ',
  oslash: 'ø', aring: 'å', quot: '"', apos: "'", amp: '&', lt: '<', gt: '>',
  nbsp: ' ', hellip: '…', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘',
  ldquo: '“', rdquo: '”', middot: '·', bull: '•', deg: '°', plusmn: '±',
  times: '×', divide: '÷', euro: '€', pound: '£', yen: '¥', cent: '¢',
  sect: '§', para: '¶', laquo: '«', raquo: '»', iexcl: '¡', iquest: '¿'
};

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
  if (key === 'filmes' || key === 'filme' || key === 'movie' || key === 'movies') return 'filmes';
  if (key === 'series' || key === 'serie') return 'series';
  if (key === 'animes' || key === 'anime') return 'animes';
  return key;
}

function normalizeSlug(value) {
  const slug = String(first(value) || '').trim().toLowerCase();
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ? slug : '';
}

function normalizeTmdb(value) {
  const id = String(first(value) || '').trim();
  return /^\d+$/.test(id) ? id : '';
}

function normalizeSeason(value) {
  const n = parseInt(first(value) || '', 10);
  return Number.isFinite(n) && n > 0 && n < 1000 ? n : 0;
}

function normalizeEpisode(value) {
  const n = parseInt(first(value) || '', 10);
  return Number.isFinite(n) && n > 0 && n < 10000 ? n : 0;
}

function cleanPoster(value) {
  const poster = String(first(value) || '').trim();
  if (!poster || poster.length > 1000) return '';
  return /^(https:\/\/|\/img\/)/.test(poster) ? poster : '';
}

function parseSetCookies(headers) {
  const values = typeof headers.getSetCookie === 'function'
    ? headers.getSetCookie()
    : [headers.get('set-cookie')].filter(Boolean);
  const cookies = {};
  for (const header of values) {
    const pair = String(header || '').split(';')[0];
    const index = pair.indexOf('=');
    if (index <= 0) continue;
    cookies[pair.slice(0, index).trim()] = pair.slice(index + 1).trim();
  }
  return cookies;
}

function cookieHeader(cookies) {
  return Object.keys(cookies || {}).map(key => `${key}=${cookies[key]}`).join('; ');
}

async function request(path, options = {}) {
  const method = options.method || 'GET';
  const headers = {
    Accept: options.accept || 'text/html,application/xhtml+xml',
    'User-Agent': BROWSER_UA,
    'X-Requested-With': APP_HEADER,
    Referer: options.referer || `${BASE}/`
  };
  if (options.body) headers['Content-Type'] = 'application/json';
  const cookie = cookieHeader(options.cookies);
  if (cookie) headers.Cookie = cookie;
  const response = await fetch(path.startsWith('http') ? path : BASE + path, {
    method,
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
    redirect: 'manual',
    signal: AbortSignal.timeout(options.timeout || 20000)
  });
  const text = await response.text();
  const cookies = { ...(options.cookies || {}), ...parseSetCookies(response.headers) };
  return {
    ok: response.status >= 200 && response.status < 300,
    status: response.status,
    text,
    cookies,
    url: response.url
  };
}

function upgradeImage(url, size = 'w500') {
  return String(url || '').replace(
    /(image\.tmdb\.org\/t\/p\/)(?:w\d+|h\d+|original)(\/)/i,
    `$1${size}$2`
  );
}

function audioFromType(value) {
  const text = String(value || '').toUpperCase();
  const audios = [];
  if (/\bDUAL/.test(text)) return ['dub', 'sub'];
  if (/\bDUB/.test(text)) audios.push('dub');
  if (/\bLEG/.test(text)) audios.push('sub');
  return audios;
}

function parseSearch(html) {
  const cards = [];
  const blockRe = /<article\b[^>]*class="[^"]*item[^"]*"[^>]*>([\s\S]*?)<\/article>/gi;
  let match;
  while ((match = blockRe.exec(html))) {
    const block = match[1];
    const link = /href="\/posts\/([^/"]+)\/post\/(\d+)"/i.exec(block);
    if (!link) continue;
    const titleMatch = /<h3[^>]*>\s*<a[^>]*>([\s\S]*?)<\/a>\s*<\/h3>/i.exec(block);
    const title = stripTags(titleMatch ? titleMatch[1] : '');
    if (!title) continue;
    const yearMatch = /<span class="year">\s*(\d{4})\s*<\/span>/i.exec(block);
    const typeMatch = /<span class="type"[^>]*>([\s\S]*?)<\/span>/i.exec(block);
    const typeText = typeMatch ? stripTags(typeMatch[1]).replace(/\s+/g, ' ').trim().toUpperCase() : '';
    const posterMatch = /<img[^>]*(?:data-src|src)="([^"]+)"/i.exec(block);
    cards.push({
      id: link[2],
      kind: normalizeKind(link[1]),
      title,
      year: yearMatch ? Number(yearMatch[1]) : 0,
      type: typeText,
      audios: audioFromType(typeText),
      poster: posterMatch ? upgradeImage(decodeEntities(posterMatch[1]), 'w500') : ''
    });
  }
  return cards;
}

function titleVariants(title, slug) {
  const values = [];
  const add = value => {
    const text = String(value || '').trim();
    if (text && !values.includes(text)) values.push(text);
  };
  add(title);
  add(String(title || '').split(/\s+[-–—:|]\s+/)[0]);
  add(String(slug || '').replace(/-/g, ' '));
  return values.filter(value => normalize(value).length >= 2);
}

async function search(title, slug) {
  const variants = titleVariants(title, slug);
  const seen = new Set();
  const cards = [];
  const batches = await Promise.all(variants.map(async query => {
    const key = normalize(query);
    const cached = SEARCH_CACHE.get(key);
    let found = cached && cached.expires > Date.now() ? cached.cards : null;
    if (!found) {
      if (cached) SEARCH_CACHE.delete(key);
      let response;
      try {
        response = await request('/search/1?search=' + encodeURIComponent(query), { accept: 'text/html', timeout: 8000 });
      } catch {
        return [];
      }
      if (!response.ok) return [];
      found = parseSearch(response.text);
      SEARCH_CACHE.set(key, { cards: found, expires: Date.now() + SEARCH_TTL });
    }
    return found;
  }));
  for (const found of batches) {
    for (const card of found) {
      const id = `${card.kind}:${card.id}`;
      if (seen.has(id)) continue;
      seen.add(id);
      cards.push(card);
    }
  }
  return cards;
}
function wordsMatch(a, b) {
  if (a === b) return true;
  return a.length >= 5 && b.length >= 5 && (a.startsWith(b) || b.startsWith(a));
}

function titleMatchScore(title, cardTitle) {
  const wanted = normalize(title);
  const found = normalize(cardTitle);
  const wantedCompact = wanted.replace(/ /g, '');
  const foundCompact = found.replace(/ /g, '');
  if (wanted && (found === wanted || (wantedCompact && foundCompact === wantedCompact))) return 1000;
  if (wanted && (found.includes(wanted) || wanted.includes(found))) return 450;
  const wantedWords = new Set(wanted.split(' ').filter(Boolean));
  const foundWords = new Set(found.split(' ').filter(Boolean));
  let overlap = 0;
  for (const word of wantedWords) {
    if (Array.from(foundWords).some(candidate => wordsMatch(word, candidate))) overlap += 1;
  }
  const ratio = wantedWords.size ? overlap / Math.max(wantedWords.size, foundWords.size) : 0;
  if (ratio >= 0.75) return 300;
  if (ratio >= 0.5) return 100;
  return 0;
}

function scoreCandidate(card, title, kind, year) {
  let score = titleMatchScore(title, card.title);
  if (year && card.year === year) score += 250;
  if (kind === 'filmes' && card.kind === 'filmes') score += 80;
  if (kind !== 'filmes' && card.kind !== 'filmes') score += 80;
  return score;
}

async function resolveCandidate(title, slug, kind, year) {
  const cards = await search(title, slug);
  if (!cards.length) return null;
  let best = null;
  let bestScore = -1;
  for (const card of cards) {
    const score = scoreCandidate(card, title || String(slug || '').replace(/-/g, ' '), kind, year);
    if (score > bestScore) {
      best = card;
      bestScore = score;
    }
  }
  return bestScore >= 250 ? best : null;
}

async function resolveTmdbCandidate(tmdb, kind, type) {
  const meta = await resolveTmdbContent(tmdb, { kind, type });
  if (!meta || !meta.title) return null;
  const titles = [...new Set([meta.title, meta.original_title, ...(meta.titles || [])]
    .map(value => String(value || '').trim())
    .filter(Boolean))];
  if (!titles.length) return null;

  const searchKind = kind || (meta.type === 'movie' ? 'filmes' : 'series');
  const seen = new Set();
  const cards = [];
  for (const title of titles) {
    for (const card of await search(title, '')) {
      const key = `${card.kind}:${card.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      cards.push(card);
    }
  }
  if (!cards.length) return null;

  const compatible = meta.type === 'movie'
    ? cards.filter(card => card.kind === 'filmes')
    : cards.filter(card => card.kind !== 'filmes');
  const pool = compatible.length ? compatible : cards;

  let best = null;
  let bestScore = -1;
  let bestTitleScore = 0;
  for (const card of pool) {
    for (const title of titles) {
      const titleScore = titleMatchScore(title, card.title);
      const score = scoreCandidate(card, title, searchKind, meta.year);
      if (score > bestScore) {
        best = card;
        bestScore = score;
        bestTitleScore = titleScore;
      }
    }
  }
  if (!best || bestTitleScore <= 0) return null;
  return { ...best, tmdb: meta.tmdb_id };
}

function parsePlayers(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return [];
  }
  const players = Array.isArray(data && data.players) ? data.players : [];
  return players.map((player, index) => {
    const url = String(player && player.file || '');
    if (!/^https?:\/\//i.test(url)) return null;
    const lang = String(player.lang || '').toUpperCase();
    const file = String(player.file || '');
    const pathAudio = /\/dub(?:\/|$)/i.test(file) ? 'dub'
      : /\/leg(?:\/|$)/i.test(file) ? 'sub'
      : /\/dual(?:\/|$)/i.test(file) ? 'dual' : '';
    const audio = pathAudio === 'dual' ? 'dual'
      : pathAudio || (/\bDUAL\b/.test(lang) ? 'dual'
      : /\bDUB/.test(lang) ? 'dub'
      : /\bLEG/.test(lang) ? 'sub'
      : (lang ? lang.toLowerCase() : ''));
    return {
      id: index + 1,
      server: String(player.label || 'XcreenFlix'),
      quality: String(player.quality || player.resolution || ''),
      audio,
      audio_label: lang || '',
      language: lang || '',
      format: String(player.type || 'MP4'),
      browser_playable: true,
      size_bytes: Number(player.size || 0) || 0,
      url,
      expires_at: ''
    };
  }).filter(Boolean);
}

async function movieSourcesBySlug(slug) {
  const player = await request('/player/movie', {
    method: 'POST',
    accept: 'application/json',
    referer: `${BASE}/posts/filmes/post/${slug}`,
    timeout: 12000,
    body: { movie_id: slug, action_type: 'PLAY' }
  });
  if (!player.ok) return null;
  const sources = parsePlayers(player.text);
  if (!sources.length) return null;
  let title = '';
  try {
    const data = JSON.parse(player.text);
    if (data.title) title = String(data.title);
  } catch {}
  return { sources, title, postId: slug };
}

async function movieSources(candidate) {
  const page = candidate.page && candidate.page.ok ? candidate.page : await request(`/posts/${candidate.kind}/post/${candidate.id}`, {
    accept: 'text/html',
    referer: `${BASE}/posts/filmes/1`,
    timeout: 12000
  });
  if (!page.ok) return null;
  const idMatch = /loadMoviePlayers\(['"](\d+)['"]/i.exec(page.text)
    || /toggleMovieStatus\(['"](\d+)['"]/i.exec(page.text);
  if (!idMatch) return null;
  const movieId = idMatch[1];
  const player = await request('/player/movie', {
    method: 'POST',
    accept: 'application/json',
    referer: `${BASE}/posts/${candidate.kind}/post/${candidate.id}`,
    cookies: page.cookies,
    body: { movie_id: movieId, action_type: 'PLAY' }
  });
  if (!player.ok) return null;
  const sources = parsePlayers(player.text);
  if (!sources.length) return null;
  let title = candidate.title;
  let poster = candidate.poster;
  try {
    const data = JSON.parse(player.text);
    if (data.title) title = String(data.title);
  } catch {}
  return { sources, title, poster, kind: 'filmes', postId: candidate.id };
}

function parseSeasons(cookieValue, seasonNumber) {
  let seasons;
  try {
    seasons = JSON.parse(decodeURIComponent(cookieValue));
  } catch {
    return null;
  }
  if (!Array.isArray(seasons) || !seasons.length) return null;
  const exact = seasons.find(item => Number(item.t) === seasonNumber);
  if (exact) return exact;
  if (seasonNumber > 0 && seasons[seasonNumber - 1]) return seasons[seasonNumber - 1];
  return seasons[0];
}

function parseEpisodes(html) {
  const episodes = [];
  const blockRe = /<div class="episode">([\s\S]*?)(?=<div class="episode">|<\/div>\s*<\/div>\s*<\/main>|$)/gi;
  let match;
  while ((match = blockRe.exec(html))) {
    const block = match[1];
    const id = /loadEpisodePlayers\(['"](\d+)['"]/i.exec(block);
    if (!id) continue;
    const code = /EP\s*(\d+)x(\d+)/i.exec(block);
    const title = /<div class="episode-title">([\s\S]*?)<\/div>/i.exec(block);
    episodes.push({
      id: id[1],
      season: code ? Number(code[1]) : 0,
      episode: code ? Number(code[2]) : 0,
      label: title ? stripTags(title[1]) : ''
    });
  }
  return episodes;
}

async function episodeSources(candidate, seasonNumber, episodeNumber) {
  const page = candidate.page && candidate.page.ok ? candidate.page : await request(`/posts/${candidate.kind}/post/${candidate.id}`, {
    accept: 'text/html',
    referer: `${BASE}/posts/series/1`,
    timeout: 12000
  });
  if (!page.ok) return null;
  const seasonCookie = page.cookies[`seasons_${candidate.id}`];
  if (!seasonCookie) return null;
  const season = parseSeasons(seasonCookie, seasonNumber);
  if (!season || !season.ID) return null;
  const seasonId = String(season.ID);
  const episodesPage = await request(`/season/${seasonId}/episodes`, {
    accept: 'text/html',
    referer: `${BASE}/posts/${candidate.kind}/post/${candidate.id}`,
    cookies: page.cookies
  });
  if (!episodesPage.ok) return null;
  const episodes = parseEpisodes(episodesPage.text);
  if (!episodes.length) return null;
  let target = episodes.find(item => item.season === seasonNumber && item.episode === episodeNumber);
  if (!target) target = episodes[episodeNumber - 1];
  if (!target) return null;
  const player = await request('/player/episode', {
    method: 'POST',
    accept: 'application/json',
    referer: `${BASE}/season/${seasonId}/episodes`,
    cookies: episodesPage.cookies,
    body: { ep_id: target.id, action_type: 'PLAY' }
  });
  if (!player.ok) return null;
  const sources = parsePlayers(player.text);
  if (!sources.length) return null;
  let title = candidate.title;
  let poster = candidate.poster;
  try {
    const data = JSON.parse(player.text);
    if (data.title) title = String(data.title);
  } catch {}
  return { sources, title, poster, kind: candidate.kind, postId: candidate.id };
}

async function detectKind(slug) {
  const key = normalizeSlug(slug);
  if (!key) return '';
  if (KIND_CACHE.has(key)) return KIND_CACHE.get(key);
  for (const kind of ['filmes', 'series', 'animes', 'doramas', 'novelas']) {
    try {
      const response = await request(`/posts/${kind}/post/${key}`, {
        accept: 'text/html',
        timeout: 10000
      });
      if (response.ok && /<p class="title">/i.test(response.text)) {
        KIND_CACHE.set(key, kind);
        return kind;
      }
    } catch {}
  }
  KIND_CACHE.set(key, '');
  return '';
}

async function candidateFromPost(kind, slug) {
  const response = await request(`/posts/${kind}/post/${slug}`, {
    accept: 'text/html',
    timeout: 12000
  });
  if (!response.ok) return null;
  const title = stripTags((/<p class="title">([\s\S]*?)<\/p>/i.exec(response.text) || [])[1] || '');
  if (!title) return null;
  const poster = upgradeImage(decodeEntities(
    (/<div class="poster-center">[\s\S]*?<img[^>]*src="([^"]+)"/i.exec(response.text) || [])[1] || ''
  ), 'w500');
  return {
    id: String(slug),
    kind,
    title,
    poster,
    year: 0,
    type: '',
    audios: [],
    page: response
  };
}

async function resolveSmartSources(query = {}) {
  let kind = normalizeKind(query.kind);
  let slug = normalizeSlug(first(query.slug) || first(query.id));
  const tmdb = normalizeTmdb(first(query.tmdb) || first(query.tmdb_id));
  const title = String(first(query.title) || '').trim();
  const poster = cleanPoster(first(query.poster));
  let season = normalizeSeason(first(query.season) || first(query.temporada));
  let episode = normalizeEpisode(first(query.episode) || first(query.episodio));
  const year = parseInt(first(query.year) || '', 10) || 0;
  if (!slug && tmdb) {
    const tmdbKind = kind || (season || episode ? 'series' : '');
    const resolved = await resolveTmdbCandidate(tmdb, tmdbKind, first(query.type));
    if (!resolved) return null;
    slug = normalizeSlug(resolved.id);
    kind = resolved.kind || kind;
  }
  if (!slug) return null;
  if (!kind) kind = await detectKind(slug);
  if (!kind) return null;
  if (kind !== 'filmes' && (!season || !episode)) {
    season = season || 1;
    episode = episode || 1;
  }
  const hasEpisode = kind !== 'filmes' && season > 0 && episode > 0;
  const cacheKey = [kind, slug, season, episode].join(':');
  const cached = SOURCES_CACHE.get(cacheKey);
  if (cached && cached.expires > Date.now()) return cached.data;
  if (cached) SOURCES_CACHE.delete(cacheKey);

  if (!hasEpisode && poster && /^\d+$/.test(slug)) {
    const direct = await movieSourcesBySlug(slug);
    if (direct) {
      const directData = {
        type: 'sources',
        kind,
        slug,
        season: 0,
        episode: 0,
        title: direct.title || title,
        poster,
        sources: direct.sources
      };
      SOURCES_CACHE.set(cacheKey, { data: directData, expires: Date.now() + CACHE_TTL });
      return directData;
    }
  }

  let candidate = await candidateFromPost(kind, slug);
  if (!candidate && title) candidate = await resolveCandidate(title, slug, kind, year);
  if (!candidate) return null;
  const result = hasEpisode
    ? await episodeSources(candidate, season, episode)
    : await movieSources(candidate);
  if (!result || !result.sources.length) return null;

  const data = {
    type: 'sources',
    kind,
    slug,
    season: hasEpisode ? season : 0,
    episode: hasEpisode ? episode : 0,
    title: result.title || candidate.title,
    poster: result.poster || candidate.poster || poster,
    sources: result.sources
  };
  SOURCES_CACHE.set(cacheKey, { data, expires: Date.now() + CACHE_TTL });
  return data;
}

module.exports = {
  resolveSmartSources,
  resolveTmdbCandidate,
  BASE,
  request,
  parseSearch,
  decodeEntities,
  stripTags,
  normalize,
  normalizeKind,
  normalizeSlug,
  normalizeTmdb,
  normalizeSeason,
  normalizeEpisode,
  upgradeImage,
  audioFromType,
  parseSetCookies,
  cookieHeader,
  scoreCandidate
};
