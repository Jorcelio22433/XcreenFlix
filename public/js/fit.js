/* XcreenFlix — ajuste automático ao tamanho do celular (medir → aplicar → conferir → corrigir).
   - NÃO mexe mais na meta viewport (era isso que cortava a lateral direita).
   - Um único mecanismo: zoom CSS (--xf-auto-zoom), combinado com o zoom manual pelo XFLook.
   - Depois de aplicar, mede se algo passou da borda da tela e reduz o zoom até caber.
   - Se não conseguir caber, volta para 1 (nunca deixa cortado).
   - ?fit=debug mostra as medidas; ?fit=off desliga; ?fit=on liga de novo. */
(function () {
  'use strict';
  var d = document.documentElement, KEY = 'xf-fit-off';
  /* Escala = o MAIOR zoom em que tudo ainda cabe (sem cortar texto, campo de busca, botões ou menus).
     Celular pequeno: diminui até caber. Celular grande: aumenta o máximo possível, até MAX.
     O ponto de partida é deviceShort / REF_W; depois o fitSearch() mede a tela de verdade. */
  var REF_W = 400, MIN = 0.5, MAX = 1.6, CACHE = 'xf-fit-scale';
  var q = location.search, debug = /[?&]fit=debug\b/.test(q);
  var info = {}, tries = 0;

  function store(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }
  function read(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }

  /* devolve a meta viewport ao normal caso uma versão antiga do fit.js tenha alterado */
  function cleanMeta() {
    var m = document.querySelector('meta[name="viewport"]');
    if (m) m.setAttribute('content', 'width=device-width,initial-scale=1,viewport-fit=cover');
  }

  function setAuto(s) {
    s = Number(s) || 1;
    d.removeAttribute('data-compact');
    d.style.setProperty('--xf-auto-zoom', String(s));
    if (window.XFLook && typeof window.XFLook.apply === 'function') {
      try { window.XFLook.apply(); } catch (e) {}
    } else {
      d.style.zoom = s !== 1 ? String(s) : '';
    }
    try { window.dispatchEvent(new Event('xf-auto-zoom')); } catch (e) {}
  }

  function measure() {
    var iw = window.innerWidth || d.clientWidth || 0;
    var ih = window.innerHeight || d.clientHeight || 0;
    var sw = (window.screen && screen.width) || iw;
    var sh = (window.screen && screen.height) || ih;
    var dpr = window.devicePixelRatio || 1;
    var portrait = window.matchMedia ? matchMedia('(orientation: portrait)').matches : (sh >= sw);
    var deviceShort = Math.min(sw, sh);
    var phone = deviceShort > 0 && deviceShort <= 600 &&
      (window.matchMedia ? (matchMedia('(pointer:coarse)').matches || deviceShort <= 480) : true);
    var scale = 1;
    if (phone && portrait) {
      /* considera largura E altura da tela: o menor fator vence, assim nada fica grande demais nem cortado */
      var deviceLong = Math.max(sw, sh);
      scale = deviceShort / REF_W;
      var c = null; try { c = JSON.parse(read(CACHE) || 'null'); } catch (e) {}
      if (c && c.w === deviceShort && c.p === location.pathname && c.s >= MIN && c.s <= MAX) scale = c.s; /* já medido neste aparelho: sem piscar */
      scale = Math.max(MIN, Math.min(MAX, scale));
      scale = Math.round(scale * 100) / 100;
    }
    info.iw = iw; info.ih = ih; info.sw = sw; info.sh = sh; info.dpr = dpr;
    info.deviceShort = deviceShort; info.portrait = portrait; info.phone = phone;
    info.base = scale;
    return info;
  }

  /* maior borda direita entre as peças fixas/principais da tela */
  function rightEdge() {
    var sel = '.top,.nav,.nav-inner,.bottom,.bottom-nav,.hero,.hero-in,.hero-cta,.search,main,#app,.page';
    var max = 0, list = document.querySelectorAll(sel);
    for (var i = 0; i < list.length; i++) {
      var r = list[i].getBoundingClientRect();
      if (r.width > 0 && r.right > max) max = r.right;
    }
    var se = document.scrollingElement || d;
    if (se && se.scrollWidth > max) max = Math.max(max, se.scrollWidth);
    return max;
  }

  function applyFit() {
    var m = measure();
    var saved = read(KEY);
    var off = saved === 'manual' || saved === 'off' || read('xf-fit') === 'off';
    var s = m.base;
    if (off) { s = 1; info.state = 'desligado'; }
    else if (!m.phone) info.state = 'não é celular';
    else if (!m.portrait) info.state = 'horizontal';
    else if (s === 1) info.state = 'base';
    else info.state = 'aplicado';
    info.scale = s;
    info.off = off;
    tries = 0;
    d.style.setProperty('--xf-scale', String(s));
    d.setAttribute('data-fit', s === 1 ? 'base' : (s > 1 ? 'up' : 'down'));
    setAuto(s);
    badge();
    setTimeout(check, 150);
  }

  /* ---- medir tudo: devolve true se, no zoom atual, nada está cortado nem passou da borda ---- */
  var CHROME_SEL = '.nav *,.sharebar *,.bottom *,.bottom-nav *,.hero-cta *,.hc-cta *,button,.chip,.pill';
  function no(m) { info.why = m; return false; }
  function fitsNow() {
    var iw = window.innerWidth || d.clientWidth;
    info.right = Math.round(rightEdge());
    if (info.right > iw + 2) return no('borda direita ' + info.right);
    var list = document.querySelectorAll(CHROME_SEL), i, el, r, cs;
    for (i = 0; i < list.length; i++) {
      el = list[i]; r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      if (el.tagName === 'INPUT' && el.placeholder) {
        if (cs.opacity === '0') continue; /* modo compacto: a busca é só o ícone */
        try {
          var cx = (fitsNow.cv || (fitsNow.cv = document.createElement('canvas'))).getContext('2d');
          cx.font = cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
          var inner = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
          if (cx.measureText(el.placeholder).width > inner + 1) return no('placeholder');
        } catch (e) {}
        continue;
      }
      if (!el.children.length && (el.textContent || '').trim() && el.clientWidth > 0 &&
          (cs.textOverflow === 'ellipsis' || cs.overflowX === 'hidden') && el.scrollWidth > el.clientWidth + 1) return no('texto cortado ' + (el.className || el.tagName));
    }
    return true;
  }

  function put(s) {
    info.scale = s;
    d.style.setProperty('--xf-scale', String(s));
    d.setAttribute('data-fit', s === 1 ? 'base' : (s > 1 ? 'up' : 'down'));
    setAuto(s);
  }

  /* busca o maior zoom (entre MIN e MAX) em que tudo cabe: o zoom cresce enquanto couber e diminui até caber */
  function check() {
    if (info.off || !info.phone || !info.portrait) return badge();
    var lo = MIN, hi = MAX, best;
    put(hi);
    if (fitsNow()) best = hi;
    else {
      put(lo);
      if (!fitsNow()) best = lo;                 /* nem no mínimo coube: fica no mínimo, nunca maior */
      else {
        while (hi - lo > 0.02) {
          var mid = Math.round(((lo + hi) / 2) * 100) / 100;
          put(mid);
          if (fitsNow()) lo = mid; else hi = mid;
        }
        best = lo;
      }
    }
    put(best);
    info.right = Math.round(rightEdge());
    info.state = best === MIN ? 'no mínimo' : (best === MAX ? 'no máximo' : 'medido: cabe tudo');
    store(CACHE, JSON.stringify({ w: info.deviceShort, p: location.pathname, s: best }));
    badge();
  }

  function badge() {
    if (!debug || !document.body) return;
    var b = document.getElementById('xf-fit-badge');
    if (!b) {
      b = document.createElement('div'); b.id = 'xf-fit-badge';
      b.style.cssText = 'position:fixed;left:8px;top:calc(8px + env(safe-area-inset-top,0px));z-index:2147483647;max-width:92vw;padding:8px 10px;border-radius:10px;background:#000c;color:#fff;font:600 11px/1.45 monospace;white-space:pre-wrap;pointer-events:none';
      document.body.appendChild(b);
    }
    b.textContent = 'tela ' + info.sw + '×' + info.sh + ' · dpr ' + info.dpr + '\njanela ' + info.iw + '×' + info.ih +
      '\nbase ' + info.deviceShort + ' · escala ' + info.scale + ' → ' + info.state +
      (info.right ? '\nborda direita ' + info.right + ' / ' + info.iw : '');
  }

  try {
    if (/[?&]fit=on\b/.test(q)) { store(KEY, null); store('xf-fit', null); }
    if (/[?&]fit=off\b/.test(q)) store(KEY, 'manual');
    cleanMeta();
    applyFit();
    document.addEventListener('DOMContentLoaded', function () { setTimeout(check, 30); });
    window.addEventListener('load', function () { setTimeout(check, 300); });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { setTimeout(check, 50); });
    window.addEventListener('resize', function () { clearTimeout(window.__xfFitT); window.__xfFitT = setTimeout(applyFit, 300); });
    window.addEventListener('orientationchange', function () { setTimeout(applyFit, 500); });
    if (debug) window.addEventListener('DOMContentLoaded', badge);
    window.xfFit = info;
  } catch (e) { /* sem ajuste: a página funciona normalmente */ }
})();

/* XcreenFlix — token por lista do app. O servidor assina o token; o site anexa às APIs. */
(function () {
  'use strict';
  if (window.__xfAppTokenGuard) return;
  window.__xfAppTokenGuard = true;
  var originalFetch = window.fetch;
  if (typeof originalFetch !== 'function') return;
  var nativeFetch = originalFetch.bind(window);
  var tokenCache = {};
  var pendingTokens = {};

  function scopeFor(url) {
    var path = url.pathname.replace(/\/+$/, '') || '/';
    var q = url.searchParams;
    if (path === '/api/home') return 'home';
    if (path === '/api/details') return 'details';
    if (path === '/api/episodes') return 'episodes';
    if (path === '/api/search') return 'search';
    if (path === '/api/genres') return 'genres';
    if (path === '/api/person') return 'person';
    if (path === '/api/map') return 'map';
    if (path === '/api/cast') return 'cast';
    if (path === '/api/sources') {
      var action = String(q.get('action') || '');
      if (action === 'stream-sign') return 'stream';
      if (action) return '';
      if (q.has('embed') || q.has('embed_token') || q.has('site') || q.has('site_key') ||
          q.has('server_token') || q.has('server')) return '';
      return 'sources';
    }
    if (path !== '/api/list') return '';
    var kind = String(q.get('kind') || '').toLowerCase();
    if (kind === 'search' || q.has('q')) return 'search';
    if (kind === 'episodes') return 'episodes';
    var type = String(q.get('type') || '').toLowerCase();
    if (type) return 'list-' + type.replace(/[^a-z0-9_-]/g, '').slice(0, 40);
    var kinds = String(q.get('kinds') || '').toLowerCase();
    if (kinds && kinds.indexOf(',') < 0) return 'list-' + kinds.replace(/[^a-z0-9_-]/g, '').slice(0, 40);
    return 'list-all';
  }

  function cacheKey(scope) {
    return 'xf-app-token:' + scope;
  }

  function readCached(scope) {
    var hit = tokenCache[scope];
    if (hit && hit.exp > Date.now()) return hit.token;
    try {
      var raw = sessionStorage.getItem(cacheKey(scope));
      if (raw) {
        var data = JSON.parse(raw);
        if (data && data.token && Number(data.exp) > Date.now()) {
          tokenCache[scope] = data;
          return data.token;
        }
      }
    } catch (e) {}
    return '';
  }

  function saveCached(scope, token, ttlSeconds) {
    var ttl = Number(ttlSeconds);
    if (!isFinite(ttl) || ttl < 60) ttl = 840;
    var data = { token: token, exp: Date.now() + Math.min(900, ttl) * 1000 };
    tokenCache[scope] = data;
    try { sessionStorage.setItem(cacheKey(scope), JSON.stringify(data)); } catch (e) {}
    return token;
  }

  function tokenFor(scope) {
    var cached = readCached(scope);
    if (cached) return Promise.resolve(cached);
    if (pendingTokens[scope]) return pendingTokens[scope];
    var endpoint = scope === 'search'
      ? '/api/search?action=app-token&scope=search'
      : '/api/sources?action=app-token&scope=' + encodeURIComponent(scope);
    var request = nativeFetch(endpoint, {
      cache: 'no-store',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' }
    }).then(function (response) {
      if (!response || !response.ok) return '';
      return response.json().then(function (data) {
        if (!data || typeof data.token !== 'string' || !data.token) return '';
        return saveCached(scope, data.token, data.expires_in);
      });
    }).catch(function () {
      return '';
    }).then(function (token) {
      delete pendingTokens[scope];
      return token;
    });
    pendingTokens[scope] = request;
    return request;
  }

  function clearCached(scope) {
    delete tokenCache[scope];
    delete pendingTokens[scope];
    try { sessionStorage.removeItem(cacheKey(scope)); } catch (e) {}
  }

  function withToken(input, init, token) {
    if (!token) return { input: input, init: init };
    var nextInput = input;
    var nextInit = init ? Object.assign({}, init) : {};
    var headers = new Headers(nextInit.headers || (input && input.headers) || undefined);
    headers.set('X-XF-App-Token', token);
    nextInit.headers = headers;
    try {
      var next = new URL(typeof input === 'string' ? input : (input && input.url) || '', location.origin);
      if (!next.searchParams.has('app_token')) next.searchParams.set('app_token', token);
      if (typeof input === 'string') nextInput = next.toString();
      else if (input && input.url) nextInput = new Request(next.toString(), input);
    } catch (e) {}
    return { input: nextInput, init: nextInit };
  }

  function sendWithToken(input, init, token) {
    var request = withToken(input, init, token);
    return nativeFetch(request.input, request.init);
  }

  window.fetch = function (input, init) {
    var url;
    try { url = new URL(typeof input === 'string' ? input : (input && input.url) || '', location.origin); } catch (e) {}
    var scope = url ? scopeFor(url) : '';
    if (!scope) return nativeFetch(input, init);
    return tokenFor(scope).then(function (token) {
      return sendWithToken(input, init, token).then(function (response) {
        if (!response || response.status !== 401) return response;
        clearCached(scope);
        return tokenFor(scope).then(function (fresh) {
          if (!fresh) return response;
          return sendWithToken(input, init, fresh);
        });
      });
    });
  };

  function warmSearchToken() {
    try { tokenFor('search'); } catch (e) {}
  }
  window.xfWarmSearchToken = warmSearchToken;
  try {
    var path = location.pathname.replace(/\/+$/, '') || '/';
    var skip = /^\/(embed|player|admin|manutencao|app-login|open|offline|splash)(\.html)?(\/|$)/.test(path);
    var saveData = navigator.connection && navigator.connection.saveData;
    if (!skip && !saveData) {
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () { setTimeout(warmSearchToken, 300); });
      } else {
        setTimeout(warmSearchToken, 300);
      }
    }
  } catch (e) {}
})();

(function () {
  'use strict';
  if (window.__xfMaintWatch) return;
  window.__xfMaintWatch = true;
  var path = location.pathname.replace(/\/+$/, '') || '/';
  if (/^\/(admin|manutencao|maintenance|app-login|conta|configuracoes|embed|open|offline|splash|api)(\.html)?(\/|$)/.test(path)) return;
  var CACHE = 'xf-maint-status';
  try { if (new URLSearchParams(location.search).get('xf_maint_off') === '1') localStorage.removeItem(CACHE); } catch (e) {}
  var checking = false, redirecting = false;
  function isActive(s) { return !!(s && s.active !== false && s.mode !== 'off'); }
  function stateOf(j) {
    if (!j || typeof j !== 'object') return null;
    if (j.status && typeof j.status === 'object') return j.status;
    return ('mode' in j || 'active' in j) ? j : null;
  }
  function cachedActive() {
    try {
      var c = JSON.parse(localStorage.getItem(CACHE) || 'null');
      return !!(c && c.active === true && c.status && typeof c.status === 'object' && Date.now() - Number(c.ts || 0) < 30000);
    } catch (e) { return false; }
  }
  function saveStatus(s) {
    try { localStorage.setItem(CACHE, JSON.stringify({ active: isActive(s), mode: s.mode || '', ts: Date.now(), status: s })); } catch (e) {}
  }
  function goMaintenance() {
    if (redirecting) return;
    redirecting = true;
    var next = location.pathname + location.search + location.hash;
    location.replace('/manutencao.html?next=' + encodeURIComponent(next));
  }
  /* cache recente: entra direto na tela, sem esperar rede nem carregar o site */
  if (cachedActive()) { goMaintenance(); return; }
  function check() {
    if (checking || document.visibilityState === 'hidden' || !window.fetch) return;
    checking = true;
    window.fetch('/api/sources?action=maintenance-status', {
      cache: 'no-store',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' }
    }).then(function (response) {
      return response && response.ok ? response.json() : null;
    }).then(function (status) {
      checking = false;
      var s = stateOf(status);
      if (!s) return;
      saveStatus(s);
      if (isActive(s)) goMaintenance();
    }).catch(function () { checking = false; });
  }
  check();
  setInterval(check, 15000);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') check();
  });
})();
