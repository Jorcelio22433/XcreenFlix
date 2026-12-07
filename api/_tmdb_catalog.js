const { TMDB, get, strip, decodeEntities, typeForKind, parseTmdbPage } = require('./_tmdb');
const { request, stripTags, parseSearch } = require('./_smartplay');

const DETAIL_TTL = 6 * 60 * 60 * 1000;
const MAP_TTL = 24 * 60 * 60 * 1000;
const MAX = 300;
const DETAIL_CACHE = new Map();
const SEASON_CACHE = new Map();
const MAP_CACHE = new Map();
const SEARCH_CACHE = new Map();
const FRONT = { filmes: 'movie', series: 'series', animes: 'anime', doramas: 'dorama', novelas: 'novela' };

function first(value) {
  return Array.isArray(value) ? value[0] : value;
}

function normalizeSeason(value) {
  const n = parseInt(first(value) || '', 10);
  return Number.isFinite(n) && n > 0 && n < 1000 ? n : 0;
}

function slugify(value) {
  return strip(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function imageUrl(value, size) {
  return String(value || '').replace(
    /^https?:\/\/(?:media\.themoviedb\.org|image\.tmdb\.org)\/t\/p\/[^/]+/i,
    `https://image.tmdb.org/t/p/${size}`
  );
}

function metaContent(html, name) {
  const re = new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]*content=["']([^"']*)["']`, 'i');
  return decodeEntities((re.exec(html) || [])[1] || '');
}

function metaImages(html) {
  const values = [];
  const re = /<meta[^>]+(?:property|name)=["']og:image["'][^>]*content=["']([^"']+)["']/gi;
  let match;
  while ((match = re.exec(html))) values.push(decodeEntities(match[1]));
  return values;
}

function jsonLd(html) {
  const re = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = re.exec(html))) {
    try {
      const raw = match[1]
        .replace(/^\s*\/\*\s*<!\[CDATA\[\s*\*\//i, '')
        .replace(/\/\*\s*\]\]>\s*\*\/\s*$/i, '')
        .trim();
      const data = JSON.parse(raw);
      const items = Array.isArray(data) ? data : [data];
      for (const item of items) {
        if (!item || typeof item !== 'object') continue;
        if (['Movie', 'TVSeries', 'TVEpisode'].includes(item['@type'])) return item;
      }
    } catch {}
  }
  return null;
}

function runtimeMinutes(value) {
  const text = String(value || '');
  const iso = /^PT(?:(\d+)H)?(?:(\d+)M)?/i.exec(text);
  if (iso) return (Number(iso[1]) || 0) * 60 + (Number(iso[2]) || 0);
  const hm = /(?:(\d+)\s*h)?\s*(?:(\d+)\s*m)?/i.exec(text);
  if (hm && (hm[1] || hm[2])) return (Number(hm[1]) || 0) * 60 + (Number(hm[2]) || 0);
  const min = parseInt(text, 10);
  return Number.isFinite(min) ? min : 0;
}

function parseSeasonCards(html, id) {
  const items = [];
  const seen = new Set();
  const re = /<div class="season card"[\s\S]*?<a[^>]+href="\/tv\/\d+[^"]*\/season\/(\d+)"[\s\S]*?<h2><a[^>]*>([\s\S]*?)<\/a><\/h2>[\s\S]*?<h4[^>]*>([\s\S]*?)<\/h4>/gi;
  let match;
  while ((match = re.exec(html))) {
    const number = Number(match[1]);
    if (!number || seen.has(number)) continue;
    seen.add(number);
    const name = stripTags(match[2]) || `Temporada ${number}`;
    const count = /(\d+)\s+epis/i.exec(stripTags(match[3]));
    items.push({ number, name, episode_count: count ? Number(count[1]) : 0, id: '', tmdb: id });
  }
  if (items.length) return items.sort((a, b) => a.number - b.number);
  const fallback = /href="\/tv\/\d+[^"]*\/season\/(\d+)"/gi;
  while ((match = fallback.exec(html))) {
    const number = Number(match[1]);
    if (!number || seen.has(number)) continue;
    seen.add(number);
    items.push({ number, name: `Temporada ${number}`, episode_count: 0, id: '', tmdb: id });
  }
  return items.sort((a, b) => a.number - b.number);
}

function parseSeasonsPage(html, id) {
  const items = [];
  const seen = new Set();
  const re = /<div class="season_wrapper">[\s\S]*?<a href="\/tv\/\d+[^"]*\/season\/(\d+)">[\s\S]*?<h2><a[^>]*>([\s\S]*?)<\/a><\/h2>[\s\S]*?<h4[^>]*>([\s\S]*?)<\/h4>/gi;
  let match;
  while ((match = re.exec(html))) {
    const number = Number(match[1]);
    if (!number || seen.has(number)) continue;
    seen.add(number);
    const count = /(\d+)\s+epis/i.exec(stripTags(match[3]));
    items.push({
      number,
      name: stripTags(match[2]) || `Temporada ${number}`,
      episode_count: count ? Number(count[1]) : 0,
      id: '',
      tmdb: id
    });
  }
  return items.sort((a, b) => a.number - b.number);
}

function parseDetails(html, type, id, provider) {
  const base = parseTmdbPage(html, type, id) || {};
  const ld = jsonLd(html) || {};
  const images = metaImages(html);
  const title = strip(ld.name || base.title || metaContent(html, 'og:title') || '');
  const overview = strip(ld.description || metaContent(html, 'og:description') || '');
  const genres = (Array.isArray(ld.genre) ? ld.genre : [ld.genre])
    .filter(Boolean)
    .map(name => ({ slug: slugify(name), name: strip(name) }))
    .filter(item => item.name);
  const rating = Number(ld.aggregateRating && ld.aggregateRating.ratingValue) || 0;
  const date = String(ld.datePublished || ld.startDate || '');
  const year = base.year || Number(date.slice(0, 4)) || 0;
  const poster = imageUrl(images[0] || ld.image, 'w500');
  const backdrop = imageUrl(images[1] || images[0] || ld.image, 'w780');
  const certification = strip((/<span class="certification">([\s\S]*?)<\/span>/i.exec(html) || [])[1] || '');
  const tagline = strip((/<p class="tagline">([\s\S]*?)<\/p>/i.exec(html) || [])[1] || '');
  const directors = (Array.isArray(ld.director) ? ld.director : [ld.director])
    .filter(Boolean)
    .map(person => strip(person.name || ''))
    .filter(Boolean);
  const seasons = type === 'tv' ? parseSeasonCards(html, id) : [];
  const total = Number(ld.numberOfEpisodes) || 0;
  if (type === 'tv' && !seasons.length) {
    seasons.push({ number: 1, name: 'Temporada 1', episode_count: total, id: '', tmdb: id });
  }
  return {
    kind: type === 'movie' ? 'movie' : (FRONT[provider && provider.kind] || 'series'),
    slug: provider && provider.slug ? String(provider.slug) : '',
    title,
    original_title: base.original_title || '',
    year,
    rating,
    poster,
    backdrop,
    certification,
    overview,
    tagline,
    genres,
    seasons,
    tmdb: String(id),
    seasons_count: seasons.length,
    number_of_episodes: total,
    runtime: type === 'movie' ? runtimeMinutes(ld.duration) : 0,
    audios: provider && Array.isArray(provider.audios) ? provider.audios.slice() : [],
    castMembers: [],
    directors,
    badges: []
  };
}

function parseEpisodes(html, seasonNumber) {
  const items = [];
  const parts = String(html || '').split('<div class="card"').slice(1);
  for (const block of parts) {
    const numberMatch = /data-episode-number="(\d+)"/i.exec(block);
    if (!numberMatch) continue;
    const number = Number(numberMatch[1]);
    if (!number) continue;
    const name = strip(
      (/<div class="episode_title">[\s\S]*?<h3><a[^>]*>([\s\S]*?)<\/a>/i.exec(block) || [])[1] || ''
    );
    const overview = strip(
      (/<div class="overview">[\s\S]*?<p>([\s\S]*?)<\/p>/i.exec(block) || [])[1] || ''
    );
    const still = imageUrl((/<img[^>]*class="backdrop w-full"[^>]*src="([^"]+)"/i.exec(block) || [])[1] || '', 'w300');
    const runtime = runtimeMinutes(strip((/<span class="runtime">([\s\S]*?)<\/span>/i.exec(block) || [])[1] || ''));
    const ratingRaw = Number((/(\d+)<span class="percent">/.exec(block) || [])[1] || 0);
    const airDate = strip((/<span class="date">([\s\S]*?)<\/span>/i.exec(block) || [])[1] || '');
    items.push({
      id: '',
      season_number: seasonNumber,
      episode_number: number,
      name: name || `Episódio ${number}`,
      overview,
      still,
      runtime,
      rating: ratingRaw ? ratingRaw / 10 : 0,
      air_date: airDate,
      code: `S${String(seasonNumber).padStart(2, '0')}E${String(number).padStart(2, '0')}`,
      audios: [],
      audios_checked: false
    });
  }
  return items.sort((a, b) => a.episode_number - b.episode_number);
}

async function searchTmdb(title, type, year) {
  const name = String(title || '').trim();
  if (!name) return '';
  const key = `${type}:${name}:${year || ''}`;
  const cached = SEARCH_CACHE.get(key);
  if (cached && cached.expires > Date.now()) return cloneDetails(cached.value);
  try {
    const page = await get(`${TMDB}/search/${type}?query=${encodeURIComponent(name)}`);
    if (page.status < 200 || page.status >= 300) return '';
    const re = new RegExp(`href="/${type}/(\\d+)`, 'i');
    const match = re.exec(page.body);
    const value = match ? match[1] : '';
    if (SEARCH_CACHE.size >= MAX) SEARCH_CACHE.clear();
    SEARCH_CACHE.set(key, { value, expires: Date.now() + MAP_TTL });
    return value;
  } catch {
    return '';
  }
}

function providerAudios(html) {
  const text = String(html || '');
  if (/\|\s*DUAL\b/i.test(text)) return ['dub', 'sub'];
  const audios = [];
  if (/\|\s*DUB\b/i.test(text)) audios.push('dub');
  if (/\|\s*LEG\b/i.test(text)) audios.push('sub');
  return audios;
}

async function resolveProviderContext(slug, kind, type) {
  const key = `${kind}:${slug}`;
  const cached = MAP_CACHE.get(key);
  if (cached && cached.expires > Date.now()) return cached.data;
  let data = null;
  try {
    const page = await request(`/posts/${kind}/post/${slug}`, { accept: 'text/html', timeout: 12000 });
    if (page.ok) {
      const title = stripTags((/<p class="title">([\s\S]*?)<\/p>/i.exec(page.text) || [])[1] || '');
      const year = Number((/<span class="year">([\s\S]*?)<\/span>/i.exec(page.text) || [])[1] || 0) || 0;
      let audios = [];
      if (title) {
        try {
          const found = await request(`/search/1?search=${encodeURIComponent(title)}`, { accept: 'text/html', timeout: 12000 });
          const card = parseSearch(found.text).find(item => String(item.id) === String(slug));
          if (card && Array.isArray(card.audios)) audios = card.audios.slice();
        } catch {}
      }
      let tmdb = '';
      let seasons = [];
      const raw = page.cookies[`seasons_${slug}`];
      if (raw) {
        try {
          const parsed = JSON.parse(decodeURIComponent(raw));
          seasons = (Array.isArray(parsed) ? parsed : []).map(item => ({
            id: String((item && (item.ID || item.id)) || ''),
            number: Number((item && (item.t || item.number)) || 0),
            tmdb: String((item && item.tmdb) || '')
          })).filter(item => item.id && item.number > 0);
          const found = seasons.find(item => /^\d+$/.test(item.tmdb));
          if (found) tmdb = found.tmdb;
        } catch {}
      }
      if (!tmdb && title) tmdb = await searchTmdb(title, type, year);
      if (title) data = { title, year, audios, tmdb, slug, kind, seasons, cookies: page.cookies };
    }
  } catch {}
  if (MAP_CACHE.size >= MAX) MAP_CACHE.clear();
  MAP_CACHE.set(key, { data, expires: Date.now() + MAP_TTL });
  return data;
}

function cloneDetails(value) {
  if (!value) return null;
  return {
    ...value,
    genres: Array.isArray(value.genres) ? value.genres.map(item => ({ ...item })) : [],
    seasons: Array.isArray(value.seasons) ? value.seasons.map(item => ({ ...item })) : [],
    audios: Array.isArray(value.audios) ? value.audios.slice() : [],
    directors: Array.isArray(value.directors) ? value.directors.slice() : []
  };
}

function cloneEpisodes(value) {
  return (Array.isArray(value) ? value : []).map(item => ({
    ...item,
    audios: Array.isArray(item.audios) ? item.audios.slice() : []
  }));
}

async function fetchDetailsPage(type, id) {
  const key = `${type}:${id}`;
  const cached = DETAIL_CACHE.get(key);
  if (cached && cached.expires > Date.now()) return cloneDetails(cached.value);
  const page = await get(`${TMDB}/${type}/${id}`);
  if (page.status < 200 || page.status >= 300) return null;
  const value = parseDetails(page.body, type, id, null);
  if (DETAIL_CACHE.size >= MAX) DETAIL_CACHE.clear();
  DETAIL_CACHE.set(key, { value, expires: Date.now() + DETAIL_TTL });
  return value;
}

async function fetchSeasons(type, id) {
  const key = `${type}:${id}:list`;
  const cached = SEASON_CACHE.get(key);
  if (cached && cached.expires > Date.now()) return cloneEpisodes(cached.value);
  const page = await get(`${TMDB}/${type}/${id}/seasons`);
  if (page.status < 200 || page.status >= 300) return [];
  const value = parseSeasonsPage(page.body, id);
  if (SEASON_CACHE.size >= MAX) SEASON_CACHE.clear();
  SEASON_CACHE.set(key, { value, expires: Date.now() + DETAIL_TTL });
  return cloneEpisodes(value);
}

async function fetchSeason(type, id, number) {
  const key = `${type}:${id}:${number}`;
  const cached = SEASON_CACHE.get(key);
  if (cached && cached.expires > Date.now()) return cloneEpisodes(cached.value);
  const page = await get(`${TMDB}/${type}/${id}/season/${number}`);
  if (page.status < 200 || page.status >= 300) return [];
  const value = parseEpisodes(page.body, number);
  if (SEASON_CACHE.size >= MAX) SEASON_CACHE.clear();
  SEASON_CACHE.set(key, { value, expires: Date.now() + DETAIL_TTL });
  return value;
}

const MONTHS = {
  janeiro: 0, fevereiro: 1, marco: 2, 'março': 2, abril: 3, maio: 4, junho: 5,
  julho: 6, agosto: 7, setembro: 8, outubro: 9, novembro: 10, dezembro: 11,
  january: 0, february: 1, march: 2, april: 3, may: 4, june: 5, july: 6,
  august: 7, september: 8, october: 9, november: 10, december: 11
};

function airDateValue(value) {
  const text = strip(value).toLowerCase();
  if (!text) return 0;
  let match = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  if (match) return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  match = /(\d{1,2})\s+de\s+([a-zç]+)\s+de\s+(\d{4})/i.exec(text);
  if (!match) match = /([a-z]+)\s+(\d{1,2}),?\s+(\d{4})/i.exec(text);
  if (!match) return 0;
  const day = /^\d+$/.test(match[1]) ? Number(match[1]) : Number(match[2]);
  const monthName = /^\d+$/.test(match[1]) ? match[2] : match[1];
  const year = Number(match[3]);
  const month = MONTHS[String(monthName).toLowerCase()];
  if (!day || !year || month === undefined) return 0;
  return Date.UTC(year, month, day);
}

function isFutureAirDate(value) {
  const time = airDateValue(value);
  return time > Date.now();
}

const PROVIDER_EPISODES_CACHE = new Map();

function providerEpisodeNumbers(html) {
  const numbers = new Set();
  const re = /EP\s+\d+x(\d+)/gi;
  let match;
  while ((match = re.exec(html))) {
    const number = Number(match[1]);
    if (number) numbers.add(number);
  }
  return numbers;
}

async function providerEpisodeSet(provider, season) {
  const list = Array.isArray(provider && provider.seasons) ? provider.seasons : [];
  const info = list.find(item => Number(item.number) === Number(season));
  if (!info || !info.id) return null;
  const key = `${provider.kind}:${provider.slug}:${season}`;
  const cached = PROVIDER_EPISODES_CACHE.get(key);
  if (cached && cached.expires > Date.now()) return new Set(cached.numbers);
  try {
    const page = await request(`/season/${info.id}/episodes`, {
      accept: 'text/html',
      timeout: 12000,
      cookies: provider.cookies || {}
    });
    if (!page.ok) return null;
    const numbers = [...providerEpisodeNumbers(page.text)];
    if (PROVIDER_EPISODES_CACHE.size >= MAX) PROVIDER_EPISODES_CACHE.clear();
    PROVIDER_EPISODES_CACHE.set(key, { numbers, expires: Date.now() + 30 * 60 * 1000 });
    return new Set(numbers);
  } catch {
    return null;
  }
}

async function getTmdbDetails(query = {}) {
  const kind = String(first(query.kind) || '').toLowerCase();
  const slug = String(first(query.slug) || '').trim();
  const requestedType = String(first(query.type) || '').toLowerCase();
  let type = typeForKind(kind) || (requestedType === 'movie' || requestedType === 'tv' ? requestedType : '');
  let id = String(first(query.tmdb) || first(query.tmdb_id) || '').trim();
  let provider = null;
  if (!/^\d+$/.test(id)) id = '';
  if (!id && typeForKind(kind) === 'movie') return null;

  if (!id && /^\d+$/.test(slug)) {
    const providerKind = kind || 'filmes';
    type = type || (providerKind === 'filmes' ? 'movie' : 'tv');
    provider = await resolveProviderContext(slug, providerKind, type);
    if (!provider || !provider.tmdb) return null;
    id = String(provider.tmdb);
  }
  if (!id) {
    const title = String(first(query.title) || '').trim();
    const year = Number(first(query.year)) || 0;
    if (!title) return null;
    type = type || 'movie';
    id = await searchTmdb(title, type, year);
    if (!id) return null;
  }
  if (!type) type = requestedType === 'movie' ? 'movie' : 'tv';

  const requestedSeason = normalizeSeason(first(query.season) || first(query.temporada)) || 1;
  const detailTask = fetchDetailsPage(type, id);
  const seasonTask = type === 'tv' ? fetchSeason(type, id, requestedSeason) : Promise.resolve([]);
  const seasonsTask = type === 'tv' ? fetchSeasons(type, id) : Promise.resolve([]);
  const providerSeasonTask = provider && type === 'tv' ? providerEpisodeSet(provider, requestedSeason) : Promise.resolve(null);
  const [rawDetail, rawEpisodes, rawSeasons, requestedProviderEpisodes] = await Promise.all([detailTask, seasonTask, seasonsTask, providerSeasonTask]);
  if (!rawDetail || !rawDetail.title) return null;
  const detail = cloneDetails(rawDetail);
  let episodes = cloneEpisodes(rawEpisodes);
  const seasonList = cloneEpisodes(rawSeasons);
  if (type === 'tv' && seasonList.length) detail.seasons = seasonList;
  if (provider && type === 'tv' && Array.isArray(provider.seasons) && provider.seasons.length) {
    const available = new Set(provider.seasons.map(item => Number(item.number)));
    const kept = (detail.seasons || []).filter(item => available.has(Number(item.number)));
    if (kept.length) detail.seasons = kept;
  }

  let season = requestedSeason;
  if (type === 'tv') {
    const available = Array.isArray(detail.seasons) ? detail.seasons : [];
    if (available.length && !available.some(item => Number(item.number) === Number(requestedSeason))) {
      season = Number(available[0].number) || requestedSeason;
    }
    if (Number(season) !== Number(requestedSeason)) {
      const fallback = await fetchSeason(type, id, season);
      if (fallback.length) episodes.splice(0, episodes.length, ...fallback);
    }
  } else {
    season = 0;
  }

  let providerAvailable = null;
  if (provider && type === 'tv') {
    providerAvailable = requestedProviderEpisodes;
    if (Number(season) !== Number(requestedSeason)) providerAvailable = await providerEpisodeSet(provider, season);
    if (providerAvailable) episodes = episodes.filter(item => providerAvailable.has(Number(item.episode_number)));
  }
  if (type === 'tv' && !providerAvailable) {
    episodes = episodes.filter(item => !isFutureAirDate(item.air_date));
  }
  if (type === 'tv') {
    const currentSeason = (detail.seasons || []).find(item => Number(item.number) === Number(season));
    if (currentSeason) currentSeason.episode_count = episodes.length;
  }

  if (provider) {
    detail.slug = String(provider.slug || '');
    detail.kind = FRONT[provider.kind] || detail.kind;
    detail.audios = Array.isArray(provider.audios) ? provider.audios : [];
    if (!detail.title && provider.title) detail.title = provider.title;
  }
  if (type === 'tv' && !detail.number_of_episodes) detail.number_of_episodes = episodes.length;
  if (Array.isArray(detail.audios) && detail.audios.length) {
    episodes.forEach(item => { item.audios = detail.audios.slice(); });
  }

  return {
    type: 'details',
    source: 'tmdb',
    item: detail,
    season,
    episodes
  };
}

module.exports = { getTmdbDetails };
