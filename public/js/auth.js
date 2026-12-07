/* XcreenFlix — Firebase Authentication + perfil no Realtime Database. */
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence, browserPopupRedirectResolver, GoogleAuthProvider, signInWithPopup, signInWithRedirect, signInWithCredential, getRedirectResult, onAuthStateChanged, signOut }
  from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import { getDatabase, ref, get, set, update, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js';
import { firebaseConfig, googleClientId } from '/js/firebase-config.js';

export const configured = !!(firebaseConfig && firebaseConfig.apiKey && firebaseConfig.databaseURL && !/COLE_AQUI/.test(firebaseConfig.apiKey));
const IS_WEBVIEW = /;\s*wv\)/i.test(navigator.userAgent) || !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
let auth = null, db = null;
if (configured) {
  const app = initializeApp(firebaseConfig);
  /* Sem o resolver de popup no arranque: evita carregar o iframe/gapi do Google em toda abertura de página. */
  auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence] });
  db = getDatabase(app);
  auth.languageCode = 'pt-BR';
}
let readyDone; const ready = new Promise(r => { readyDone = r; });
if (auth) {
  if (typeof auth.authStateReady === 'function') auth.authStateReady().then(readyDone, readyDone);
  else { const off = onAuthStateChanged(auth, () => { off(); readyDone(); }, () => readyDone()); }
} else readyDone();
export function whenReady() { return ready; }
function pick(u) { return { uid: u.uid, name: u.displayName || '', email: u.email || '', photo: u.photoURL || '' }; }

async function saveProfile(user, force) {
  if (!db || !user) return;
  const SYNC = 'xf-psync:' + user.uid;
  if (!force) { try { if (Date.now() - Number(localStorage.getItem(SYNC) || 0) < 6 * 3600 * 1000) return; } catch (e) {} }
  const profileRef = ref(db, 'users/' + user.uid + '/profile');
  const snap = await get(profileRef);
  const data = {
    uid: user.uid,
    name: user.displayName || '',
    email: user.email || '',
    photo: user.photoURL || '',
    lastLoginAt: serverTimestamp()
  };
  if (!snap.exists()) data.createdAt = serverTimestamp();
  await update(profileRef, data);
  try { localStorage.setItem(SYNC, String(Date.now())); } catch (e) {}
}

export function onUser(cb) {
  if (!auth) { cb(null); return function () {}; }
  return onAuthStateChanged(auth, function (u) {
    // Guarda o uid localmente para o registo de estatísticas (sem carregar o Firebase noutras páginas).
    try {
      if (u) localStorage.setItem('xf-uid', u.uid);
      else localStorage.removeItem('xf-uid');
    } catch (e) {}
    // Atualiza a interface imediatamente; a gravação do perfil ocorre em segundo plano.
    cb(u ? pick(u) : null);
    if (u) saveProfile(u).catch(e => console.warn('Não foi possível sincronizar perfil:', e));
  });
}
/* Seletor de contas do Google direto (Google Identity Services): não passa pela página firebaseapp.com. */
let gisP = null;
function loadGis() {
  if (gisP) return gisP;
  gisP = new Promise(function (res, rej) {
    if (window.google && window.google.accounts && window.google.accounts.oauth2) return res();
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
    s.onload = function () { res(); };
    s.onerror = function () { gisP = null; rej(new Error('gis')); };
    document.head.appendChild(s);
  });
  return gisP;
}
export function prepareLogin() {}
function gisToken() {
  return new Promise(function (resolve, reject) {
    const c = window.google.accounts.oauth2.initTokenClient({
      client_id: googleClientId,
      scope: 'openid email profile',
      prompt: 'select_account',
      callback: function (r) {
        if (r && r.access_token) resolve(r.access_token);
        else reject(Object.assign(new Error((r && r.error) || 'gis'), { code: 'auth/popup-closed-by-user' }));
      },
      error_callback: function (e) {
        reject(Object.assign(new Error((e && e.type) || 'gis'), { code: e && e.type === 'popup_closed' ? 'auth/popup-closed-by-user' : 'xf/gis-failed' }));
      }
    });
    c.requestAccessToken();
  });
}
let nativeInitP = null;
function nativeSocial() {
  return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.SocialLogin) || null;
}
function initNativeSocial(S) {
  if (!nativeInitP) nativeInitP = S.initialize({ google: { webClientId: googleClientId, skipAuthOnlyAuthorizationAfterSignIn: true } });
  return nativeInitP;
}
async function nativeGoogleLogin() {
  const S = nativeSocial();
  if (!S) { const e = new Error('Atualiza o APK para ativar o login Google.'); e.code = 'xf/native-unavailable'; throw e; }
  await initNativeSocial(S);
  const res = await S.login({ provider: 'google', options: {} });
  const idToken = res && res.result && res.result.idToken;
  if (!idToken) { const e = new Error('O Google não devolveu o token de login.'); e.code = 'xf/no-id-token'; throw e; }
  return loginWithIdToken(idToken);
}
export async function loginGoogle() {
  if (!auth) { const e = new Error('Firebase não configurado'); e.code = 'xf/not-configured'; throw e; }
  if (IS_WEBVIEW) return nativeGoogleLogin();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const mobile = /Android|iPhone|iPad|iPod|Mobi/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/i.test(navigator.userAgent));
  if (mobile) {
    try { localStorage.setItem('xf-redir', String(Date.now())); } catch (e) {}
    await signInWithRedirect(auth, provider, browserPopupRedirectResolver);
    return null;
  }
  try {
    const result = await signInWithPopup(auth, provider, browserPopupRedirectResolver);
    await saveProfile(result.user, true);
    return pick(result.user);
  } catch (err) {
    if (err.code === 'auth/popup-blocked' || err.code === 'auth/operation-not-supported-in-this-environment') {
      try { localStorage.setItem('xf-redir', String(Date.now())); } catch (e) {}
      await signInWithRedirect(auth, provider, browserPopupRedirectResolver);
      return null;
    }
    throw err;
  }
}
export async function loginWithIdToken(idToken) {
  if (!auth) { const e = new Error('Firebase não configurado'); e.code = 'xf/not-configured'; throw e; }
  const result = await signInWithCredential(auth, GoogleAuthProvider.credential(idToken));
  await saveProfile(result.user, true);
  return pick(result.user);
}
export async function redirectResult() {
  if (!auth) return null;
  /* Só consulta o retorno do login se um redirecionamento foi iniciado (evita carregar o iframe do Google). */
  let flag = 0; try { flag = Number(localStorage.getItem('xf-redir') || 0); localStorage.removeItem('xf-redir'); } catch (e) {}
  if (!flag || Date.now() - flag > 15 * 60 * 1000) return null;
  const result = await getRedirectResult(auth, browserPopupRedirectResolver);
  if (!result) return null;
  await saveProfile(result.user, true);
  return pick(result.user);
}
function logoutTimeout(promise, ms) {
  return Promise.race([
    Promise.resolve(promise).catch(function () {}),
    new Promise(function (resolve) { setTimeout(resolve, ms); })
  ]);
}
export async function logout() {
  /* sai localmente primeiro: a interface não pode ficar presa no plugin nem na rede */
  if (auth) { try { await logoutTimeout(signOut(auth), 3000); } catch (e) {} }
  try { localStorage.removeItem('xf-auth'); localStorage.removeItem('xf-profile'); localStorage.removeItem('xf-uid'); } catch (e) {}
  var native = null;
  try {
    var S = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.SocialLogin;
    if (S && S.logout) native = S.logout({ provider: 'google', clearCachedUserInfo: true });
  } catch (e) {}
  var server = null;
  try {
    var ctl = ('AbortController' in window) ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { try { ctl.abort(); } catch (e) {} }, 4000) : 0;
    server = fetch('/api/sources?action=logout', { method: 'POST', credentials: 'same-origin', cache: 'no-store', signal: ctl ? ctl.signal : undefined })
      .then(function () { if (timer) clearTimeout(timer); }, function () { if (timer) clearTimeout(timer); });
  } catch (e) {}
  await Promise.all([logoutTimeout(native, 2500), logoutTimeout(server, 4500)]);
  try { localStorage.removeItem('xf-auth'); localStorage.removeItem('xf-profile'); } catch (e) {}
}
export function currentUser() { return auth ? auth.currentUser : null; }
export function database() { if (!db) throw new Error('Firebase Realtime Database não configurado'); return db; }
