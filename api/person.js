const http2 = require('http2');
const { requireAppToken } = require('./_app-token');
const zlib = require('zlib');
const { request, parseSearch, upgradeImage, stripTags, scoreCandidate } = require('./_smartplay');
const { enforcePublicRateLimit } = require('./_public-rate-limit');

const TMDB = 'https://www.themoviedb.org';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const CACHE = new Map();
const TTL = 60 * 60 * 1000;
const FRONT = { filmes: 'movie', series: 'series', animes: 'anime', doramas: 'dorama', novelas: 'novela' };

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

function nameFromSlug(value) {
  return String(value || '')
    .replace(/-/g, ' ')
    .replace(/\b\w/g, letter => letter.toUpperCase())
    .trim();
}

function slugify(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function upgradePhoto(url) {
  const match = /\/t\/p\/[^/]+(\/.+)$/.exec(String(url || ''));
  return match ? `https://image.tmdb.org/t/p/w300_and_h450_face${match[1]}` : '';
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

async function resolvePersonId(name, tmdb) {
  if (/^\d+$/.test(String(tmdb || ''))) return String(tmdb);
  if (!name) return '';
  const key = `person:${name}`;
  const cached = CACHE.get(key);
  if (cached && cached.expires > Date.now()) return cached.value;
  const response = await get(`${TMDB}/search/person?query=${encodeURIComponent(name)}`);
  const match = /href="\/person\/(\d+)/i.exec(response.body);
  const value = match ? match[1] : '';
  CACHE.set(key, { value, expires: Date.now() + TTL });
  return value;
}

function parsePerson(html) {
  const name = stripTags((/<h2 class="title"><a[^>]*>([\s\S]*?)<\/a><\/h2>/i.exec(html) || [])[1] || '');
  const photo = upgradePhoto((/<img[^>]*class="profile w-full"[^>]*src="([^"]+)"/i.exec(html) || [])[1] || '');
  const items = [];
  const seen = new Set();
  const re = /<tr>([\s\S]*?)<\/tr>/gi;
  let match;
  while ((match = re.exec(html))) {
    const block = match[1];
    const credit = /<span data-url="\/(movie|tv)\/(\d+)-[^"]*"[^>]*data-type="(movie|tv)"/i.exec(block);
    if (!credit) continue;
    const titleMatch = /<a class="tooltip"[^>]*>([\s\S]*?)<\/a>/i.exec(block);
    const title = stripTags(titleMatch ? titleMatch[1] : '');
    if (!title) continue;
    const type = credit[1];
    const id = credit[2];
    const key = `${type}:${id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const year = stripTags((/<td class="year">([\s\S]*?)<\/td>/i.exec(block) || [])[1] || '');
    const character = stripTags((/<span class="character">([\s\S]*?)<\/span>/i.exec(block) || [])[1] || '');
    items.push({
      id: `tmdb-${type}-${id}`,
      kind: type === 'movie' ? 'movie' : 'series',
      slug: slugify(title),
      title,
      poster: '',
      year: /^\d{4}$/.test(year) ? year : '',
      rating: 0,
      character,
      tmdb_id: id,
      media_type: type
    });
  }
  return { name, photo, items };
}

async function mapCredits(items) {
  const targets = items.slice(0, 18);
  let index = 0;
  const worker = async () => {
    while (index < targets.length) {
      const credit = targets[index++];
      try {
        const response = await request(`/search/1?search=${encodeURIComponent(credit.title)}`, {
          accept: 'text/html',
          timeout: 12000
        });
        if (!response.ok) continue;
        const kind = credit.kind === 'movie' ? 'filmes' : 'series';
        const year = parseInt(credit.year, 10) || 0;
        let best = null;
        let bestScore = -1;
        for (const card of parseSearch(response.text)) {
          const score = scoreCandidate(card, credit.title, kind, year);
          if (score > bestScore) {
            best = card;
            bestScore = score;
          }
        }
        if (best && bestScore >= 250) {
          credit.catalog_id = best.id;
          credit.slug = String(best.id);
          credit.kind = FRONT[best.kind] || credit.kind;
          credit.poster = upgradeImage(best.poster, 'w500');
          credit.title = best.title || credit.title;
          credit.year = best.year || credit.year;
          credit.audios = Array.isArray(best.audios) ? best.audios : [];
        }
      } catch {}
    }
  };
  await Promise.all(Array.from({ length: Math.min(9, targets.length) }, worker));
  return items;
}

async function smartplayFallback(name, slug) {
  const response = await request(`/search/1?search=${encodeURIComponent(name)}`, {
    accept: 'text/html',
    timeout: 18000
  });
  if (!response.ok) return [];
  const seen = new Set();
  return parseSearch(response.text).map(item => {
    const kind = FRONT[item.kind] || 'movie';
    return {
      id: item.id,
      kind,
      slug: String(item.id),
      title: item.title,
      poster: upgradeImage(item.poster, 'w500'),
      year: item.year || '',
      rating: 0,
      audios: Array.isArray(item.audios) ? item.audios : []
    };
  }).filter(item => {
    if (!item.slug) return false;
    const key = `${item.kind}:${item.slug}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

module.exports = async function person(req, res) {
  if (!requireAppToken(req, res)) return;
  res.setHeader('Cache-Control', 'private, no-store');
  const method = String(req.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') return send(res, 405, { error: 'method_not_allowed' });
  if (!(await enforcePublicRateLimit(req, res, 'pubperson', 90))) return;

  const slug = String(first(req.query.slug) || '').trim().toLowerCase();
  const tmdb = String(first(req.query.tmdb) || '').trim();
  if (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    return send(res, 400, { error: 'invalid_person' });
  }

  const fallbackName = nameFromSlug(slug);
  try {
    const id = await resolvePersonId(fallbackName, tmdb);
    if (id) {
      const key = `person:${id}`;
      const cached = CACHE.get(key);
      let parsed;
      if (cached && cached.expires > Date.now()) {
        parsed = cached.value;
      } else {
        const response = await get(`${TMDB}/person/${id}`);
        parsed = parsePerson(response.body);
        CACHE.set(key, { value: parsed, expires: Date.now() + TTL });
      }
      if (parsed.items.length) {
        await mapCredits(parsed.items);
        parsed.items.sort((a, b) => (b.poster ? 1 : 0) - (a.poster ? 1 : 0) || (Number(b.year) || 0) - (Number(a.year) || 0));
        return send(res, 200, {
          person: {
            name: parsed.name || fallbackName,
            slug,
            photo: parsed.photo,
            meta: `${parsed.items.length} título(s) na carreira`,
            titles: parsed.items.length
          },
          page: 1,
          total_pages: 1,
          total: parsed.items.length,
          items: parsed.items
        });
      }
    }
  } catch {}

  try {
    const items = await smartplayFallback(fallbackName, slug);
    return send(res, 200, {
      person: {
        name: fallbackName,
        slug,
        photo: '',
        meta: `${items.length} título(s) no catálogo`,
        titles: items.length
      },
      page: 1,
      total_pages: 1,
      total: items.length,
      items
    });
  } catch (error) {
    return send(res, 502, {
      error: 'person_failed',
      message: String(error && error.message ? error.message : error)
    });
  }
};
