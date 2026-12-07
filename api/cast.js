const http2 = require('http2');
const { requireAppToken } = require('./_app-token');
const zlib = require('zlib');
const { stripTags } = require('./_smartplay');
const { enforcePublicRateLimit } = require('./_public-rate-limit');

const TMDB = 'https://www.themoviedb.org';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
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

function typeFor(kind) {
  const key = String(first(kind) || '').toLowerCase();
  return ['movie', 'filmes', 'filme', 'movies'].includes(key) ? 'movie' : 'tv';
}

function slugify(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function clean(value) {
  return stripTags(value)
    .replace(/\(\d+\s+(?:epis[oó]dios?|episodes?)\)/gi, '')
    .replace(/[*_`]/g, '')
    .trim();
}

function upgradePhoto(url) {
  const match = /\/t\/p\/[^/]+(\/.+)$/.exec(String(url || ''));
  return match ? `https://image.tmdb.org/t/p/w185${match[1]}` : '';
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

async function resolveId(type, title, year, tmdb) {
  if (/^\d+$/.test(String(tmdb || ''))) return String(tmdb);
  if (!title) return '';
  const key = `id:${type}:${title}:${year || ''}`;
  const cached = CACHE.get(key);
  if (cached && cached.expires > Date.now()) return cached.value;
  const query = year ? `${title} y:${year}` : title;
  const response = await get(`${TMDB}/search/${type}?query=${encodeURIComponent(query)}`);
  const match = new RegExp(`href="/${type}/(\\d+)`, 'i').exec(response.body);
  const value = match ? match[1] : '';
  CACHE.set(key, { value, expires: Date.now() + TTL });
  return value;
}

function parseCast(html) {
  const items = [];
  const seen = new Set();
  const re = /<li data-order="\d+"[^>]*>([\s\S]*?)<\/li>/gi;
  let match;
  while ((match = re.exec(html))) {
    const block = match[1];
    const person = /href="\/person\/(\d+)(?:-([^"]+))?"/i.exec(block);
    const name = /<p><a href="\/person\/[^"]+">([\s\S]*?)<\/a><\/p>/i.exec(block);
    if (!person || !name || seen.has(person[1])) continue;
    seen.add(person[1]);
    const character = /<p class="character">([\s\S]*?)<\/p>/i.exec(block);
    const image = /<img[^>]*src="([^"]+)"/i.exec(block);
    items.push({
      id: person[1],
      slug: person[2] || slugify(stripTags(name[1])) || person[1],
      name: stripTags(name[1]),
      character: character ? clean(character[1]) : '',
      photo: image ? upgradePhoto(image[1]) : ''
    });
  }
  return items.slice(0, 36);
}

module.exports = async function cast(req, res) {
  if (!requireAppToken(req, res)) return;
  res.setHeader('Cache-Control', 'private, no-store');
  const method = String(req.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') return send(res, 405, { error: 'method_not_allowed' });
  if (!(await enforcePublicRateLimit(req, res, 'pubcast', 90))) return;

  const query = req.query || {};
  const type = typeFor(first(query.kind));
  const title = String(first(query.title) || '').trim();
  const year = String(first(query.year) || '').trim();
  const tmdb = String(first(query.tmdb) || '').trim();

  try {
    const id = await resolveId(type, title, year, tmdb);
    if (!id) return send(res, 404, { error: 'cast_not_found' });
    const key = `cast:${type}:${id}`;
    const cached = CACHE.get(key);
    let items;
    if (cached && cached.expires > Date.now()) {
      items = cached.value;
    } else {
      const response = await get(`${TMDB}/${type}/${id}/cast`);
      items = parseCast(response.body);
      CACHE.set(key, { value: items, expires: Date.now() + TTL });
    }
    return send(res, 200, { type: 'cast', tmdb_id: id, items });
  } catch (error) {
    return send(res, 502, {
      error: 'cast_failed',
      message: String(error && error.message ? error.message : error)
    });
  }
};
