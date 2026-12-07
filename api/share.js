// Pré-visualização de links (WhatsApp, Telegram, Facebook, Discord...).
// Os robôs de pré-visualização não executam JavaScript, então o vercel.json
// manda só esses robôs para cá. Pessoas comuns continuam recebendo a página normal.
const fs = require('fs');
const path = require('path');
const smartplay = require('./_smartplay_catalog');
const { resolveTmdbCandidate } = require('./_smartplay');
const { enforcePublicRateLimit } = require('./_public-rate-limit');

const SITE = 'XcreenFlix';
const PAGES = {
  index: {
    title: 'XcreenFlix — Filmes, Séries, Animes, Doramas e Novelas',
    desc: 'XcreenFlix: seu catálogo de filmes, séries, animes, doramas e novelas. Dublado e legendado, com temporadas e episódios organizados e tudo em um só lugar.'
  },
  catalogo: {
    title: 'Catálogo — XcreenFlix',
    desc: 'Explore o catálogo completo do XcreenFlix: filmes, séries, animes, doramas e novelas, dublados e legendados, organizados por tipo.'
  },
  generos: {
    title: 'Gêneros — XcreenFlix',
    desc: 'Escolha seu gênero favorito, como ação, comédia, drama ou terror, e descubra filmes, séries, animes, doramas e novelas no XcreenFlix.'
  },
  pesquisa: {
    title: 'Pesquisar — XcreenFlix',
    desc: 'Pesquise por título e encontre rápido filmes, séries, animes, doramas e novelas no XcreenFlix.'
  },
  episodios: {
    title: 'Novos episódios — XcreenFlix',
    desc: 'Acompanhe os episódios mais recentes das suas séries, animes, doramas e novelas no XcreenFlix.'
  },
  detalhes: {
    title: 'Detalhes — XcreenFlix',
    desc: 'Veja sinopse, elenco, temporadas e episódios, dublados ou legendados, no XcreenFlix.'
  },
  conta: {
    title: 'Conta — XcreenFlix',
    desc: 'Entre com sua conta Google para guardar seus favoritos e organizar suas listas no XcreenFlix.'
  },
  player: {
    title: 'Player — XcreenFlix',
    desc: 'Assista a filmes e séries no XcreenFlix.'
  },
  pessoa: {
    title: 'Pessoa — XcreenFlix',
    desc: 'Veja os filmes e as séries com esta pessoa no catálogo do XcreenFlix.'
  }
};

function first(value) {
  return Array.isArray(value) ? value[0] : value;
}

const DETAIL_KIND_MAP = {
  filmes: 'filmes', movies: 'filmes', movie: 'filmes',
  series: 'series', tv: 'series',
  animes: 'animes', anime: 'animes',
  doramas: 'doramas', dorama: 'doramas',
  novelas: 'novelas', novela: 'novelas'
};
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
function normalizeDetailKind(value) {
  return DETAIL_KIND_MAP[String(first(value) || '').toLowerCase()] || '';
}
function normalizeSlug(value) {
  const slug = String(first(value) || '').trim().toLowerCase();
  return slug && SLUG_RE.test(slug) ? slug : '';
}
function normalizeTmdbId(value) {
  const id = String(first(value) || '').trim();
  return /^\d+$/.test(id) ? id : '';
}
function normalizePositive(value) {
  const n = parseInt(first(value) || '', 10);
  return Number.isFinite(n) && n > 0 && n < 100000 ? n : 0;
}

const GENRE_SKIP = new Set(['lancamentos', 'pedidos-atendidos', 'em-alta', 'top-10', 'novidades', 'destaques']);

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function clip(text, max) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return (space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,.;:!?-]+$/, '') + '…';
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

// Endereço do site de quem está pedindo (funciona em qualquer domínio da Vercel).
function originOf(req) {
  const configured = normalizeOrigin(String(process.env.XF_SITE_URL || '').trim());
  if (configured) return configured;
  const headers = req.headers || {};
  const host = String(first(headers['x-forwarded-host']) || headers.host || '')
    .split(',')[0].trim().toLowerCase();
  if (!/^[a-z0-9.-]+(?::\d+)?$/.test(host)) return 'https://xcreenflix.vercel.app';
  return normalizeOrigin(`https://${host}`) || 'https://xcreenflix.vercel.app';
}

function paramsOf(req) {
  const out = {};
  const query = req.query || {};
  for (const key of Object.keys(query)) out[key] = String(first(query[key]) || '');
  try {
    new URL(req.url || '', 'https://x').searchParams.forEach((value, key) => {
      if (!(key in out)) out[key] = value;
    });
  } catch {}
  return out;
}

function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))
  ]);
}

async function loadItem(kind, slug) {
  const data = await withTimeout(smartplay.getDetails({ kind, slug, light: '1' }), 9000).catch(() => null);
  return (data && data.item) || null;
}

async function loadTmdbItem(tmdb, kind) {
  const card = await withTimeout(resolveTmdbCandidate(tmdb, kind), 8000).catch(() => null);
  if (!card) return null;
  const data = await withTimeout(smartplay.getDetails({ kind: card.kind, slug: card.id, light: '1' }), 6000).catch(() => null);
  if (!data || !data.item) return null;
  return { ...data.item, kind: card.kind, tmdb };
}

function tmdbImageProxy(origin, value) {
  const match = /^https?:\/\/image\.tmdb\.org\/t\/p\/(.+)$/i.exec(String(value || ''));
  return match ? `${origin}/api/share?img=${encodeURIComponent(match[1])}` : '';
}

function yearOf(item) {
  const year = String(item.year || '').match(/\d{4}/);
  if (year) return year[0];
  const date = String(item.release_date || '').match(/^\d{4}/);
  return date ? date[0] : '';
}

function itemMeta(item) {
  const name = String(item.title || item.original_title || '').trim();
  if (!name) return null;
  const year = yearOf(item);
  const bits = [];
  const rating = Number(item.rating);
  if (rating > 0) bits.push(`★ ${rating.toFixed(1)}`);
  if (year) bits.push(year);
  const genres = Array.isArray(item.genres)
    ? item.genres.map(g => {
        if (typeof g === 'string') return g;
        const slug = String(g && g.slug || '').toLowerCase();
        return g && !GENRE_SKIP.has(slug) ? g.name : '';
      }).filter(Boolean).slice(0, 3).join(', ')
    : '';
  if (genres) bits.push(genres);
  const overview = clip(item.overview, 200);
  const desc = [bits.join(' · '), overview].filter(Boolean).join(' — ') || PAGES.detalhes.desc;
  const raw = String(item.poster || item.backdrop || '');
  // Mantém no tamanho w780 (leve o bastante para o WhatsApp mostrar).
  const image = /^https?:\/\//i.test(raw)
    ? raw.replace(/(image\.tmdb\.org\/t\/p\/)(?:w\d+|h\d+|original)(\/)/, '$1w780$2')
    : '';
  return { title: `${name}${year ? ` (${year})` : ''} — ${SITE}`, desc, image };
}

function render(meta, realUrl, image, size) {
  const sizeTags = size
    ? `\n<meta property="og:image:width" content="${size[0]}">\n<meta property="og:image:height" content="${size[1]}">`
    : '';
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<title>${esc(meta.title)}</title>
<meta name="description" content="${esc(meta.desc)}">
<link rel="canonical" href="${esc(realUrl)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${SITE}">
<meta property="og:locale" content="pt_BR">
<meta property="og:url" content="${esc(realUrl)}">
<meta property="og:title" content="${esc(meta.title)}">
<meta property="og:description" content="${esc(meta.desc)}">
<meta property="og:image" content="${esc(image)}">${sizeTags}
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(meta.title)}">
<meta name="twitter:description" content="${esc(meta.desc)}">
<meta name="twitter:image" content="${esc(image)}">
<script>location.replace(${JSON.stringify(realUrl)})</script>
</head>
<body><p><a href="${esc(realUrl)}">Abrir no ${SITE}</a></p></body>
</html>`;
}

async function serveImage(req, res, raw) {
  const method = String(req.method || 'GET').toUpperCase();
  const safe = /^[A-Za-z0-9_./-]+$/.test(raw) && !raw.includes('..') ? raw : '';
  if (safe) {
    try {
      const upstream = await fetch('https://image.tmdb.org/t/p/' + safe, {
        headers: {
          'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36',
          accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
          referer: 'https://www.themoviedb.org/'
        },
        signal: AbortSignal.timeout(8000)
      });
      if (upstream.ok) {
        const body = Buffer.from(await upstream.arrayBuffer());
        res.statusCode = 200;
        res.setHeader('Content-Type', upstream.headers.get('content-type') || 'image/jpeg');
        res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800');
        if (method === 'HEAD') return res.end();
        return res.end(body);
      }
    } catch {}
  }
  try {
    const body = fs.readFileSync(path.join(process.cwd(), 'public', 'assets', 'og-image.jpg'));
    res.statusCode = 200;
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'public, s-maxage=300');
    if (method === 'HEAD') return res.end();
    return res.end(body);
  } catch {
    res.statusCode = 404;
    res.end();
  }
}

module.exports = async function share(req, res) {
  const method = String(req.method || 'GET').toUpperCase();
  const imagePath = String((req.query && req.query.img) || '');
  if (imagePath) return serveImage(req, res, imagePath.replace(/^\/+/, ''));
  if (method !== 'GET' && method !== 'HEAD') {
    res.statusCode = 405;
    res.setHeader('Allow', 'GET, HEAD');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: 'method_not_allowed' }));
    return;
  }
  // Preview routes can trigger upstream catalog/TMDB lookups; protect them too.
  if (!(await enforcePublicRateLimit(req, res, 'pubshare', 60))) return;

  const origin = originOf(req);
  const params = paramsOf(req);
  const page = String(params.page || 'index').replace(/\.html$/i, '').toLowerCase();
  const base = PAGES[page] || PAGES.index;
  const pageName = PAGES[page] ? page : 'index';
  const fallbackImage = `${origin}/assets/og-image.jpg`;

  let meta = base;
  let image = fallbackImage;
  let size = [1200, 630];
  let complete = true;
  let realUrl = pageName === 'index' ? `${origin}/` : `${origin}/${pageName}.html`;

  if (pageName === 'player') {
    const kind = normalizeDetailKind(params.kind);
    const tmdb = normalizeTmdbId(params.tmdb || params.id);
    const season = normalizePositive(params.season || params.temporada);
    const episode = normalizePositive(params.episode || params.episodio);
    const suffix = season ? `/${season}${episode ? `/${episode}` : ''}` : '';
    let isTv = kind && kind !== 'filmes';
    realUrl = `${origin}/${isTv ? 'tv' : 'movie'}/${tmdb}${isTv ? suffix : ''}`;
    if (tmdb) {
      try {
        const item = await loadTmdbItem(tmdb, kind);
        if (item) {
          const found = itemMeta(item);
          if (found) {
            meta = found;
            if (found.image) {
              image = tmdbImageProxy(origin, found.image) || image;
              size = null;
            }
          } else {
            complete = false;
          }
          isTv = item.kind !== 'filmes';
          realUrl = `${origin}/${isTv ? 'tv' : 'movie'}/${tmdb}${isTv ? suffix : ''}`;
        } else {
          complete = false;
        }
      } catch {
        complete = false;
      }
    } else {
      complete = false;
    }
  }

  if (pageName === 'detalhes') {
    const kind = normalizeDetailKind(params.kind);
    const slug = normalizeSlug(params.slug);
    if (kind && slug) {
      realUrl = `${origin}/detalhes.html?kind=${encodeURIComponent(params.kind)}&slug=${encodeURIComponent(params.slug)}`;
      try {
        const found = itemMeta(await loadItem(kind, slug) || {});
        if (found) {
          meta = found;
          if (found.image) {
            image = tmdbImageProxy(origin, found.image) || image;
            size = null;
          }
        } else {
          complete = false;
        }
      } catch {
        complete = false;
      }
    }
  }

  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader(
    'Cache-Control',
    complete ? 'public, s-maxage=3600, stale-while-revalidate=86400' : 'public, s-maxage=60'
  );
  res.end(render(meta, realUrl, image, size));
};
