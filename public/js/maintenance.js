(function () {
  'use strict';
  var qs = new URLSearchParams(location.search);
  var EMBED = qs.get('embed') === '1';
  var $ = function (id) { return document.getElementById(id); };
  var body = document.body;
  var gotPreview = false, state = null, skew = 0, prevActive = null, timer = null, tick = null, checking = false, dlActive = false;
  var POLL_MS = 15000;
  var CACHE = 'xf-maint-status';
  var LABEL = { maintenance: 'Manutenção', update: 'Atualização', online: 'Online' };
  var ICON = { eta: '⏱', version: '🔖', type: '🛠' };
  if (EMBED) body.classList.add('embed');

  function fmtDate(ms) {
    try { return new Date(ms).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); }
    catch (e) { return ''; }
  }
  function pad(n) { return String(Math.max(0, n)).padStart(2, '0'); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function chip(icon, text) { return '<span class="chip"><span aria-hidden="true">' + icon + '</span>' + esc(text) + '</span>'; }
  function nowMs() { return Date.now() + skew; }
  function stateOf(j) {
    if (!j || typeof j !== 'object') return null;
    if (j.status && typeof j.status === 'object') return j.status;
    return ('mode' in j || 'active' in j) ? j : null;
  }
  function readSeed() {
    try {
      var c = JSON.parse(localStorage.getItem(CACHE) || 'null');
      return (c && c.active === true && c.status && typeof c.status === 'object' && Date.now() - Number(c.ts || 0) < 30000) ? c.status : null;
    } catch (e) { return null; }
  }
  function saveCache(s) {
    if (EMBED || gotPreview || !s) return;
    try {
      var active = !(s.active === false || s.mode === 'off');
      localStorage.setItem(CACHE, JSON.stringify({ active: active, mode: s.mode || '', ts: Date.now(), status: s }));
    } catch (e) {}
  }

  function isApkLink(url) {
    try { return /\.apk$/i.test(new URL(url, location.href).pathname); }
    catch (e) { return /\.apk(?:[?#]|$)/i.test(String(url || '')); }
  }

  function setState(name, emergency) {
    var changed = body.getAttribute('data-state') !== name;
    body.setAttribute('data-state', name);
    body.classList.toggle('emergency', !!emergency);
    $('card').setAttribute('aria-busy', name === 'loading' ? 'true' : 'false');
    return changed;
  }
  function replay() {
    var b = $('body');
    b.classList.remove('enter');
    void b.offsetWidth;
    b.classList.add('enter');
  }

  /* manutenção desativada: vai direto para o site, sem mostrar "Tudo certo" nem esperar */
  var leaving = false;
  function isApp() {
    try { if (window.XFNative) return true; } catch (e) {}
    try { if (/(?:^|;\s*)xf_app=/.test(document.cookie)) return true; } catch (e) {}
    return /;\s*wv\b/i.test(navigator.userAgent || '');
  }
  function addParam(n, key, value) {
    if (new RegExp('[?&]' + key + '=').test(n)) return n;
    return n + (n.indexOf('?') > -1 ? '&' : '?') + key + '=' + value;
  }
  function safeNext() {
    var n = qs.get('next') || '';
    if (!(n.charAt(0) === '/' && n.charAt(1) !== '/' && n.charAt(1) !== '\\')) n = '';
    if (n && /^\/(manutencao|maintenance)(\.html)?(?:[?#/]|$)/i.test(n)) n = '';
    if (!n) n = isApp() ? '/index.html' : '/';
    if (isApp()) {
      n = addParam(n, 'nosplash', '1');
      n = addParam(n, 'app', '1');
    }
    return n;
  }
  function leaveToSite() {
    if (leaving) return;
    leaving = true;
    var target = safeNext();
    try { location.replace(target); } catch (e) {}
    setTimeout(function () {
      if (/^\/(manutencao|maintenance)(\.html)?(?:[?#/]|$)/i.test(location.pathname)) {
        try { location.href = target; } catch (e) {}
      }
    }, 600);
  }

  function apply(s, opts) {
    opts = opts || {};
    if (!s) return;
    if (typeof s.serverNow === 'number') skew = s.serverNow - Date.now();
    var mode = s.active === false || s.mode === 'off' ? 'online' : s.mode;
    var prev = state ? (state.active === false || state.mode === 'off' ? 'online' : state.mode) : null;
    state = s;
    var isOnline = mode === 'online';
    if (isOnline && !EMBED) { leaveToSite(); return; }
    var changed = setState(mode, mode === 'maintenance' && s.emergency);

    $('tagTx').textContent = isOnline ? LABEL.online : (mode === 'maintenance' && s.emergency ? 'Emergência' : LABEL[mode]);
    $('title').textContent = isOnline ? 'Tudo certo!' : (s.title || '');
    $('msg').textContent = isOnline ? 'O XcreenFlix está online e funcionando normalmente.' : (s.message || '');
    document.title = (isOnline ? 'Online' : (mode === 'update' ? 'Atualizando' : 'Manutenção')) + ' · XcreenFlix';

    var chips = '';
    if (!isOnline) {
      if (s.type && !(mode === 'maintenance' && s.emergency)) chips += chip(ICON.type, s.type);
      if (s.version) chips += chip(ICON.version, /^v/i.test(s.version) ? s.version : 'Versão ' + s.version);
    } else if (s.version) {
      chips += chip(ICON.version, /^v/i.test(s.version) ? s.version : 'Versão ' + s.version);
    }
    $('chips').innerHTML = chips;

    var home = $('toHome');
    home.hidden = !isOnline || EMBED;
    var rt = $('retry'); if (rt) rt.hidden = isOnline;

    var apk = $('apk'), apkAlt = $('apkAlt');
    var isUpdate = !isOnline && mode === 'update';
    var apkExternal = isUpdate && s.apkUrl ? s.apkUrl : '';
    var apkLocal = isUpdate && s.apkFallback ? s.apkFallback : '';
    var externalIsApk = apkExternal && isApkLink(apkExternal);
    var apkPrimary = externalIsApk ? apkExternal : (apkLocal || apkExternal);
    var apkBackup = externalIsApk ? apkLocal : (apkExternal && apkLocal ? apkExternal : '');
    if (apkPrimary) {
      apk.href = apkPrimary;
      apk.hidden = false;
      apk.textContent = apkBackup ? 'Baixar atualização' : 'Baixar APK';
    } else {
      apk.hidden = true;
      apk.removeAttribute('href');
    }
    if (apkBackup) {
      apkAlt.href = apkBackup;
      apkAlt.hidden = false;
      apkAlt.textContent = isApkLink(apkBackup) ? 'Baixar do servidor' : 'Ver página de atualização';
    } else {
      apkAlt.hidden = true;
      apkAlt.removeAttribute('href');
    }
    if (!isUpdate && !dlActive) {
      var dlBox = $('apkDl'), doneBox = $('apkDone');
      if (dlBox) dlBox.hidden = true;
      if (doneBox) doneBox.hidden = true;
    }
    $('foot').hidden = false;
    $('footTx').textContent = isOnline ? 'Sem manutenção em curso.' : 'Esta página atualiza sozinha quando voltarmos.';
    $('foot').classList.remove('err');
    updateCountdown();
    if (changed || opts.replay !== false) replay();

  }

  function updateCountdown() {
    var cd = $('cd'), txt = $('cdTxt');
    var active = state && state.active !== false && state.mode !== 'off';
    if (!active || !state.eta) { cd.hidden = true; txt.hidden = true; return; }
    var left = Math.floor((state.eta - nowMs()) / 1000);
    if (left > 0) {
      cd.hidden = false; txt.hidden = false;
      $('cdH').textContent = pad(Math.floor(left / 3600));
      $('cdM').textContent = pad(Math.floor(left % 3600 / 60));
      $('cdS').textContent = pad(left % 60);
      txt.textContent = 'Previsão de conclusão: ' + fmtDate(state.eta);
    } else {
      cd.hidden = true;
      txt.hidden = false;
      txt.textContent = 'Concluindo os últimos passos… já falta pouco.';
    }
  }

  function fetchStatus(manual) {
    if (checking) return Promise.resolve();
    checking = true;
    var btn = $('retry');
    if (manual && btn) { btn.classList.add('busy'); btn.disabled = true; }
    var ctl = window.AbortController ? new AbortController() : null;
    var abortT = ctl ? setTimeout(function () { ctl.abort(); }, 6000) : null;
    return fetch('/api/sources?action=maintenance-status', { cache: 'no-store', headers: { Accept: 'application/json' }, signal: ctl ? ctl.signal : undefined })
      .then(function (r) { return r.json(); })
      .then(function (j) { var s = stateOf(j); if (s && !(EMBED && gotPreview)) { saveCache(s); apply(s, { replay: false }); } })
      .catch(function () {
        $('foot').classList.add('err');
        $('footTx').textContent = 'Sem conexão ao servidor. Tentando de novo…';
        if (body.getAttribute('data-state') === 'loading' && !state) {
          apply({ mode: 'maintenance', active: true, title: 'Voltamos já', message: 'Estamos com dificuldades em contactar o servidor. A tentar de novo automaticamente.' });
        }
      })
      .then(function () {
        if (abortT) clearTimeout(abortT);
        checking = false;
        if (btn) { btn.classList.remove('busy'); btn.disabled = false; }
      });
  }


  function fmtBytes(n) {
    if (!n) return '';
    if (n >= 1048576) return (n / 1048576).toFixed(n >= 10485760 ? 0 : 1) + ' MB';
    return Math.max(1, Math.round(n / 1024)) + ' KB';
  }

  var dlLast = 0, dlTimer = null, dlPend = null;
  function dlDraw(loaded, total) {
    var pct = total ? Math.min(100, Math.round(loaded / total * 100)) : 0;
    var bar = $('apkDlBar'), fill = bar && bar.firstElementChild;
    var pctEl = $('apkDlPct'), sub = $('apkDlSub');
    if (fill) fill.style.width = pct + '%';
    if (bar) bar.setAttribute('aria-valuenow', String(pct));
    if (pctEl) pctEl.textContent = total ? pct + '%' : '';
    if (sub) sub.textContent = total ? fmtBytes(loaded) + ' de ' + fmtBytes(total) : fmtBytes(loaded) + ' transferidos';
  }
  /* no máximo ~5 atualizações por segundo: pintar a cada pedaço recebido travava o celular */
  function dlPaint(loaded, total, now) {
    dlPend = [loaded, total];
    if (now) { clearTimeout(dlTimer); dlTimer = null; dlLast = Date.now(); dlDraw(loaded, total); return; }
    var wait = 200 - (Date.now() - dlLast);
    if (wait <= 0) { dlLast = Date.now(); dlDraw(loaded, total); return; }
    if (!dlTimer) dlTimer = setTimeout(function () { dlTimer = null; dlLast = Date.now(); if (dlPend) dlDraw(dlPend[0], dlPend[1]); }, wait);
  }

  function saveApk(blob) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'XcreenFlix.apk';
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }

  function dlFinish(blob, total) {
    var box = $('apkDl'), tx = $('apkDlTx'), sub = $('apkDlSub');
    dlPaint(total || blob.size, total || blob.size, true);
    if (box) box.classList.add('done');
    if (tx) tx.textContent = 'Download concluído';
    if (sub) sub.textContent = fmtBytes(blob.size) + ' · Ficheiro guardado nas Transferências.';
    var done = $('apkDone');
    if (done) {
      done.hidden = false;
      try { done.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e) {}
    }
    saveApk(blob);
  }

  function downloadApk(url) {
    if (dlActive) return;
    var box = $('apkDl'), tx = $('apkDlTx'), pctEl = $('apkDlPct'), bar = $('apkDlBar'), sub = $('apkDlSub'), fill = bar && bar.firstElementChild;

    if (!EMBED && window.XFNative && typeof window.XFNative.installApk === 'function') {
      var nativeStarted = false;
      try { nativeStarted = window.XFNative.installApk(url); } catch (err) {}
      if (nativeStarted) {
        dlActive = true;
        if (box) { box.hidden = false; box.classList.remove('done', 'err'); }
        var nativeDone = $('apkDone');
        if (nativeDone) nativeDone.hidden = true;
        $('apk').setAttribute('aria-busy', 'true');
        $('apkAlt').setAttribute('aria-busy', 'true');
        if (tx) tx.textContent = 'A transferir atualização…';
        if (pctEl) pctEl.textContent = '0%';
        if (fill) fill.style.width = '0%';
        if (bar) bar.setAttribute('aria-valuenow', '0');
        if (sub) sub.textContent = 'O progresso aparece aqui e na notificação do Android.';
        return;
      }
    }

    if (!box || !window.fetch || !window.Blob) { location.href = url; return; }
    dlActive = true;
    box.hidden = false;
    try { box.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e) {}
    box.classList.remove('done', 'err');
    var doneBox = $('apkDone');
    if (doneBox) doneBox.hidden = true;
    $('apk').setAttribute('aria-busy', 'true');
    $('apkAlt').setAttribute('aria-busy', 'true');
    if (tx) tx.textContent = 'A transferir APK…';
    if (pctEl) pctEl.textContent = '0%';
    if (fill) fill.style.width = '0%';
    if (bar) bar.setAttribute('aria-valuenow', '0');
    if (sub) sub.textContent = 'A ligar ao servidor…';

    var same = false;
    try { same = new URL(url, location.href).origin === location.origin; } catch (e) {}

    fetch(url, { credentials: same ? 'same-origin' : 'omit' })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        var total = Number(r.headers.get('content-length')) || 0;
        if (!r.body || !r.body.getReader) {
          return r.blob().then(function (b) { dlFinish(b, total || b.size); });
        }
        var reader = r.body.getReader(), chunks = [], loaded = 0;
        function pump() {
          return reader.read().then(function (res) {
            if (res.done) { dlFinish(new Blob(chunks, { type: 'application/vnd.android.package-archive' }), total || loaded); return; }
            if (res.value) { chunks.push(res.value); loaded += res.value.length; dlPaint(loaded, total); }
            return pump();
          });
        }
        return pump();
      })
      .catch(function () {
        box.classList.add('err');
        if (tx) tx.textContent = 'Não foi possível transferir';
        if (pctEl) pctEl.textContent = '';
        if (sub) sub.textContent = same ? 'Verifica a ligação e tenta novamente.' : 'A abrir o link direto…';
        if (!same) setTimeout(function () { location.href = url; }, 350);
      })
      .then(function () {
        dlActive = false;
        $('apk').removeAttribute('aria-busy');
        $('apkAlt').removeAttribute('aria-busy');
      });
  }

  window.XFUpdateProgress = function (pct, done, total) {
    var box = $('apkDl'), tx = $('apkDlTx'), doneBox = $('apkDone');
    if (!box) return;
    dlActive = true;
    box.hidden = false;
    box.classList.remove('done', 'err');
    if (doneBox) doneBox.hidden = true;
    $('apk').setAttribute('aria-busy', 'true');
    $('apkAlt').setAttribute('aria-busy', 'true');
    dlPaint(done, total);
    if (tx) tx.textContent = 'A transferir atualização…';
  };

  window.XFUpdateDone = function () {
    var box = $('apkDl'), tx = $('apkDlTx'), pctEl = $('apkDlPct'), bar = $('apkDlBar'), sub = $('apkDlSub'), fill = bar && bar.firstElementChild;
    dlActive = false;
    $('apk').removeAttribute('aria-busy');
    $('apkAlt').removeAttribute('aria-busy');
    if (box) { box.hidden = false; box.classList.remove('err'); box.classList.add('done'); }
    if (fill) fill.style.width = '100%';
    if (bar) bar.setAttribute('aria-valuenow', '100');
    if (pctEl) pctEl.textContent = '100%';
    if (tx) tx.textContent = 'Download concluído';
    if (sub) sub.textContent = 'A abrir o instalador do Android…';
    var done = $('apkDone');
    if (done) {
      done.hidden = false;
      try { done.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e) {}
    }
  };

  window.XFUpdateError = function () {
    var box = $('apkDl'), tx = $('apkDlTx'), pctEl = $('apkDlPct'), sub = $('apkDlSub');
    dlActive = false;
    $('apk').removeAttribute('aria-busy');
    $('apkAlt').removeAttribute('aria-busy');
    if (box) { box.hidden = false; box.classList.add('err'); box.classList.remove('done'); }
    if (tx) tx.textContent = 'Não foi possível transferir';
    if (pctEl) pctEl.textContent = '';
    if (sub) sub.textContent = 'Verifica a ligação e tenta novamente.';
  };

  function wireApk(id) {
    var el = $(id);
    if (!el) return;
    el.addEventListener('click', function (e) {
      if (dlActive) { e.preventDefault(); return; }
      var href = el.getAttribute('href');
      if (!href) return;
      var u;
      try { u = new URL(href, location.href); } catch (err) { return; }
      if (!isApkLink(u.href)) return;
      e.preventDefault();
      downloadApk(u.href);
    });
  }

  var retryBtn = $('retry'); if (retryBtn) retryBtn.addEventListener('click', function () { fetchStatus(true); });
  wireApk('apk');
  wireApk('apkAlt');

  if (EMBED) {
    window.addEventListener('message', function (e) {
      if (e.origin !== location.origin) return;
      var d = e.data;
      if (d && d.type === 'xf-maint-preview' && d.state) {
        gotPreview = true;
        apply(d.state);
      }
    });
    try { parent.postMessage({ type: 'xf-maint-ready' }, location.origin); } catch (e) {}
    fetchStatus(false);
  } else {
    var seed = readSeed();
    if (seed) apply(seed, { replay: true });
    fetchStatus(false);
    timer = setInterval(function () { if (document.visibilityState === 'visible') fetchStatus(false); }, POLL_MS);
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') fetchStatus(false); });
  }
  tick = setInterval(updateCountdown, 1000);
})();
