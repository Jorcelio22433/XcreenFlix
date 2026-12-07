/* Favoritos sincronizados por UID no Firebase Realtime Database.
 * Cada item usa uma chave estável (ex.: tmdb_123 ou slug_do_titulo).
 */
import { ref, set, get, remove, onValue, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js';
import { database, currentUser, whenReady } from '/js/auth.js';

function safeKey(value) {
  const key = String(value || '').trim().replace(/[.#$\[\]/]/g, '_');
  if (!key || key.length > 180) throw new Error('Identificador de favorito inválido');
  return key;
}
function userFavoritesRef(uid) { return ref(database(), 'users/' + uid + '/favorites'); }
function requireUser() {
  const user = currentUser();
  if (!user) { const e = new Error('Entre na sua conta para sincronizar favoritos.'); e.code = 'xf/login-required'; throw e; }
  return user;
}
async function readyUser() {
  let user = currentUser();
  if (!user) { await whenReady(); user = currentUser(); }
  if (!user) { const e = new Error('Entre na sua conta para sincronizar favoritos.'); e.code = 'xf/login-required'; throw e; }
  return user;
}
const FAV_CACHE = 'xf-favcache';
function cacheItem(item) {
  const source = item && typeof item === 'object' ? item : {};
  const id = String(source.id || source.slug || '').trim();
  if (!id) return null;
  return {
    id,
    slug: String(source.slug || '').slice(0, 200),
    title: String(source.title || source.name || 'Sem título').slice(0, 250),
    poster: String(source.poster || source.poster_path || source.image || '').slice(0, 1000),
    type: String(source.type || source.media_type || 'movie').slice(0, 30),
    year: Number(source.year || 0) || 0,
    rating: Number(source.rating || source.vote_average || 0) || 0,
    addedAt: Number(source.addedAt) || 0
  };
}
function cacheItems(items) {
  return (Array.isArray(items) ? items : []).map(cacheItem).filter(Boolean);
}
function readFavoritesCache(uid) {
  if (!uid) return [];
  try {
    const saved = JSON.parse(localStorage.getItem(FAV_CACHE) || 'null');
    if (!saved || saved.uid !== uid || !Array.isArray(saved.items)) return [];
    return cacheItems(saved.items);
  } catch (e) { return []; }
}
function writeFavoritesCache(uid, items) {
  if (!uid) return;
  try { localStorage.setItem(FAV_CACHE, JSON.stringify({ uid, items: cacheItems(items) })); } catch (e) {}
}
function patchFavoritesCache(uid, updater) {
  if (!uid) return false;
  try {
    const saved = JSON.parse(localStorage.getItem(FAV_CACHE) || 'null');
    if (!saved || saved.uid !== uid || !Array.isArray(saved.items)) return false;
    writeFavoritesCache(uid, updater(cacheItems(saved.items)));
    return true;
  } catch (e) { return false; }
}
function itemKeys(item) {
  const keys = new Set();
  const add = value => {
    const text = String(value == null ? '' : value).trim();
    if (text) keys.add(text);
  };
  if (item && typeof item === 'object') {
    add(item.id);
    add(item.slug);
    const tmdb = item.tmdb || item.tmdbId || item.tmdb_id;
    if (tmdb) add('tmdb_' + tmdb);
  }
  return keys;
}
export function rememberFavorite(uid, item) {
  const cached = cacheItem(item);
  if (!cached) return false;
  const patched = patchFavoritesCache(uid, items => items.filter(row => String(row.id) !== cached.id).concat(cached));
  if (!patched) writeFavoritesCache(uid, [cached]);
  return true;
}
export function forgetFavorite(uid, itemOrId) {
  const wanted = itemOrId && typeof itemOrId === 'object'
    ? itemKeys(itemOrId)
    : new Set([String(itemOrId == null ? '' : itemOrId).trim()].filter(Boolean));
  if (!wanted.size) return false;
  return patchFavoritesCache(uid, items => items.filter(row => {
    for (const key of itemKeys(row)) {
      if (wanted.has(key)) return false;
    }
    return true;
  }));
}
export async function addFavorite(item) {
  const user = await readyUser();
  if (!item || typeof item !== 'object') throw new Error('Dados do título inválidos');
  const id = safeKey(item.id || item.tmdbId || item.slug);
  const payload = {
    id,
    slug: String(item.slug || '').slice(0, 200),
    title: String(item.title || item.name || 'Sem título').slice(0, 250),
    poster: String(item.poster || item.poster_path || item.image || '').slice(0, 1000),
    type: String(item.type || item.media_type || 'movie').slice(0, 30),
    year: Number(item.year || 0) || 0,
    rating: Number(item.rating || item.vote_average || 0) || 0,
    addedAt: serverTimestamp()
  };
  await set(ref(database(), 'users/' + user.uid + '/favorites/' + id), payload);
  forgetFavorite(user.uid, payload);
  rememberFavorite(user.uid, { ...payload, addedAt: Date.now() });
  return payload;
}
/* Remove por id OU pelo objeto do título: apaga todas as chaves possíveis (id, slug, tmdb_X).
   Apagar um caminho que não existe não faz nada, então é seguro e cobre favoritos salvos com outra chave. */
function candidateKeys(idOrItem) {
  const raw = idOrItem && typeof idOrItem === 'object' ? [...itemKeys(idOrItem)] : [idOrItem];
  const out = [];
  raw.forEach(v => { try { const k = safeKey(v); if (k && !out.includes(k)) out.push(k); } catch (e) {} });
  return out;
}
export async function removeFavorite(idOrItem) {
  const user = await readyUser();
  const keys = candidateKeys(idOrItem);
  if (!keys.length) throw new Error('Identificador de favorito inválido');
  await Promise.all(keys.map(key => remove(ref(database(), 'users/' + user.uid + '/favorites/' + key))));
  forgetFavorite(user.uid, idOrItem);
}
/* Consulta direta ao servidor: usada quando a lista ainda não chegou e é preciso saber se o título já é favorito. */
export async function findRemoteFavorite(item) {
  const user = await readyUser();
  for (const key of candidateKeys(item)) {
    const snap = await get(ref(database(), 'users/' + user.uid + '/favorites/' + key));
    if (snap.exists()) { const v = snap.val() || {}; return { ...v, id: String(v.id || key) }; }
  }
  return null;
}
export function listenFavorites(callback, onError) {
  const user = requireUser();
  const cached = readFavoritesCache(user.uid);
  let settled = false;
  let timer = null;
  function emit(items) {
    settled = true;
    if (timer) { clearTimeout(timer); timer = null; }
    callback(items);
  }
  if (cached.length) emit(cached);
  const stop = onValue(userFavoritesRef(user.uid), snapshot => {
    const value = snapshot.val() || {};
    const items = Object.values(value);
    writeFavoritesCache(user.uid, items);
    emit(items);
  }, error => {
    settled = true;
    if (timer) { clearTimeout(timer); timer = null; }
    if (onError) onError(error);
  });
  if (!cached.length) {
    timer = setTimeout(function () {
      if (!settled && onError) {
        const e = new Error('Os favoritos demoraram a responder.');
        e.code = 'xf/favorites-timeout';
        onError(e);
      }
    }, 10000);
  }
  return function () {
    if (timer) { clearTimeout(timer); timer = null; }
    stop();
  };
}
export function isFavorite(items, id) {
  const key = safeKey(id);
  return (items || []).some(item => String(item.id) === key);
}
export function findFavorite(items, item) {
  const wanted = itemKeys(item);
  if (!wanted.size) return null;
  for (const saved of (Array.isArray(items) ? items : [])) {
    const savedKeys = itemKeys(saved);
    for (const key of savedKeys) {
      if (wanted.has(key)) return saved;
    }
  }
  return null;
}
export function cachedFavorites(uid) { return readFavoritesCache(uid); }
