const http2 = require('http2');
const zlib = require('zlib');

const TMDB = 'https://www.themoviedb.org';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const CACHE = new Map();
const TTL = 24 * 60 * 60 * 1000;
const NULL_TTL = 10 * 60 * 1000;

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

function strip(value) {
  return decodeEntities(String(value || '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function decompress(buffer, encoding) {
  try {
    if (encoding === 'br') return zlib.brotliDecompressSync(buffer);
    if (encoding === 'gzip') return zlib.gunzipSync(buffer);
    if (encoding === 'deflate') return zlib.inflateSync(buffer);
  } catch {}
  return buffer;
}

function get(url, redirects = 0) {
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    const client = http2.connect(target.origin);
    let settled = false;
    const done = (error, value) => {
      if (settled) return;
      settled = true;
      client.close();
      if (error) reject(error);
      else resolve(value);
    };
    client.on('error', error => done(error));
    const req = client.request({
      ':path': target.pathname + target.search,
      ':method': 'GET',
      'user-agent': UA,
      accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'accept-language': 'pt-BR,pt;q=0.9,en;q=0.8',
      'accept-encoding': 'gzip, deflate, br',
      'sec-fetch-dest': 'document',
      'sec-fetch-mode': 'navigate',
      'sec-fetch-site': 'none',
      'sec-fetch-user': '?1',
      'upgrade-insecure-requests': '1'
    });
    req.setTimeout(18000, () => {
      req.close();
      done(new Error('tmdb_timeout'));
    });
    let status = 0;
    let headers = {};
    const chunks = [];
    req.on('response', value => {
      status = value[':status'];
      headers = value;
    });
    req.on('data', chunk => chunks.push(chunk));
    req.on('error', error => done(error));
    req.on('end', () => {
      if (status >= 300 && status < 400 && headers.location && redirects < 4) {
        const next = new URL(headers.location, url).href;
        return get(next, redirects + 1).then(value => done(null, value), done);
      }
      const body = decompress(Buffer.concat(chunks), headers['content-encoding']).toString('utf8');
      done(null, { status, body });
    });
    req.end();
  });
}

function metaContent(html, property) {
  const escaped = property.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const direct = new RegExp(`<meta[^>]+(?:property|name)=["']${escaped}["'][^>]*content=(["'])([\\s\\S]*?)\\1[^>]*>`, 'i');
  const reverse = new RegExp(`<meta[^>]+content=(["'])([\\s\\S]*?)\\1[^>]*(?:property|name)=["']${escaped}["'][^>]*>`, 'i');
  const match = direct.exec(html) || reverse.exec(html);
  return match ? decodeEntities(match[2]) : '';
}

function yearFrom(value) {
  const match = /\([^)]*?((?:19|20)\d{2})[^)]*\)/.exec(String(value || ''));
  return match ? Number(match[1]) : 0;
}

function jsonLdTitles(html) {
  const titles = [];
  const re = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = re.exec(html))) {
    try {
      const raw = match[1]
        .replace(/^\s*\/\*\s*<!\[CDATA\[\s*\*\//i, '')
        .replace(/\/\*\s*\]\]>\s*\*\/\s*$/i, '')
        .trim();
      const parsed = JSON.parse(raw);
      const items = Array.isArray(parsed) ? parsed : [parsed];
      for (const item of items) {
        if (!item || typeof item !== 'object') continue;
        if (!['Movie', 'TVSeries', 'TVEpisode'].includes(item['@type'])) continue;
        if (item.name) titles.push(strip(item.name));
        if (Array.isArray(item.alternateName)) titles.push(...item.alternateName.map(strip));
        else if (item.alternateName) titles.push(strip(item.alternateName));
      }
    } catch {}
  }
  return titles.filter(Boolean);
}

function parseTmdbPage(html, type, id) {
  const source = String(html || '');
  if (!source || /Just a moment|Checking your browser|cf-challenge|challenge-platform/i.test(source)) return null;

  const titleTag = strip((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(source) || [])[1] || '');
  const ogTitle = metaContent(source, 'og:title');
  const heading = strip((/<h2[^>]*>([\s\S]*?)<\/h2>/i.exec(source) || [])[1] || '');
  const original = strip(
    (/<strong[^>]*>\s*(?:Original Name|Original Title|Nome Original|Título Original|Titulo Original|Titre Original|Titolo Originale|Nombre Original)\s*<\/strong>\s*([\s\S]*?)<\/p>/i.exec(source) || [])[1] || ''
  );

  let raw = ogTitle || heading || titleTag;
  raw = raw.replace(/\s*[—|]\s*The Movie Database.*$/i, '').trim();

  const dateMatch = /"datePublished"\s*:\s*"((?:19|20)\d{2})/i.exec(source)
    || /"startDate"\s*:\s*"((?:19|20)\d{2})/i.exec(source)
    || /"first_air_date"\s*:\s*"((?:19|20)\d{2})/i.exec(source)
    || /<span[^>]+class=["'][^"']*release[^"']*["'][^>]*>[\s\S]*?\(?((?:19|20)\d{2})\)?/i.exec(source);
  const year = yearFrom(raw) || yearFrom(titleTag) || (dateMatch ? Number(dateMatch[1]) : 0);
  let title = raw.replace(/\s*\([^)]*?(?:19|20)\d{2}[^)]*\)\s*$/, '').trim();
  if (!title) title = original;

  if (!title) return null;
  const titles = [...new Set([title, original, ...jsonLdTitles(source)].filter(Boolean))];
  return {
    tmdb_id: String(id),
    type,
    title,
    original_title: original && original !== title ? original : '',
    titles,
    year
  };
}

function typeForKind(kind) {
  const key = String(first(kind) || '').toLowerCase();
  if (['movie', 'filmes', 'filme', 'movies'].includes(key)) return 'movie';
  if (['series', 'serie', 'animes', 'anime', 'doramas', 'dorama', 'novelas', 'novela'].includes(key)) return 'tv';
  return '';
}

function typeOrder(kind, type) {
  const explicit = String(first(type) || '').toLowerCase();
  if (explicit === 'movie' || explicit === 'tv') return [explicit];
  const inferred = typeForKind(kind);
  return inferred ? [inferred] : ['movie', 'tv'];
}

async function resolveTmdbContent(tmdb, options = {}) {
  const id = String(first(tmdb) || '').trim();
  if (!/^\d+$/.test(id)) return null;

  for (const type of typeOrder(options.kind, options.type)) {
    const key = `${type}:${id}`;
    const cached = CACHE.get(key);
    if (cached && cached.expires > Date.now()) {
      if (cached.data) return cached.data;
      continue;
    }
    if (cached) CACHE.delete(key);

    let page;
    try {
      page = await get(`${TMDB}/${type}/${id}`);
    } catch {
      continue;
    }
    if (page.status === 404) {
      CACHE.set(key, { data: null, expires: Date.now() + NULL_TTL });
      continue;
    }
    if (page.status < 200 || page.status >= 300) continue;

    const data = parseTmdbPage(page.body, type, id);
    CACHE.set(key, { data, expires: Date.now() + (data ? TTL : NULL_TTL) });
    if (data) return data;
  }
  return null;
}

module.exports = {
  TMDB,
  get,
  strip,
  decodeEntities,
  typeForKind,
  resolveTmdbContent,
  parseTmdbPage
};
