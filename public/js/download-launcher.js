/* XcreenFlix — abre o 1DM direto. Se não estiver instalado, mostra o diálogo "app necessário" (igual ao do VLC). */
(function () {
  'use strict';
  var APP = {
    id: 'idm.internet.download.manager',
    name: '1DM',
    store: 'https://play.google.com/store/apps/details?id=idm.internet.download.manager',
    param: 'xfapp',
    value: '1dm'
  };
  var CSS = `@keyframes xfwFade{from{opacity:0}}@keyframes xfwUp{from{transform:translateY(40px);opacity:0}}
.xfa{--xc:#1f1f24;--xr:#2c2c32;--xl:#3b3b42;--xt:#f5f5f7;--xm:#a3a3ab;--xg:var(--gold,#f4b43e);--xs-row:0 1px 2px rgba(0,0,0,.55),0 6px 14px -4px rgba(0,0,0,.65),inset 0 1px 0 rgba(255,255,255,.07);position:fixed;inset:0;z-index:320;display:flex;padding:18px;overflow:auto;color:var(--xt);font-family:var(--fb,system-ui,sans-serif);background:radial-gradient(70% 45% at 50% 0,rgba(244,180,62,.14),transparent 70%),rgba(8,8,10,.94);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);animation:xfwFade .25s ease-out}
:root[data-theme=light] .xfa{--xc:#ffffff;--xr:#f3f3f6;--xl:#dcdce2;--xt:#14161c;--xm:#5c6373;--xs-row:0 1px 2px rgba(0,0,0,.14),0 6px 14px -4px rgba(0,0,0,.2);background:radial-gradient(70% 45% at 50% 0,rgba(244,180,62,.24),transparent 70%),rgba(244,244,247,.95)}
.xfa[hidden]{display:none}.xfa *{box-sizing:border-box}
.xfa-card{position:relative;width:min(440px,100%);margin:auto;padding:26px 20px 20px;border-radius:28px;text-align:center;background:linear-gradient(180deg,rgba(255,255,255,.05),transparent 42%),var(--xc);border:1px solid var(--xl);box-shadow:inset 0 1px 0 rgba(255,255,255,.07),0 28px 64px -14px rgba(0,0,0,.8);animation:xfwUp .38s cubic-bezier(.2,.8,.2,1)}
:root[data-theme=light] .xfa-card{box-shadow:0 28px 64px -18px rgba(0,0,0,.32)}
.xfa-x{position:absolute;top:12px;right:12px;width:36px;height:36px;border:0;border-radius:50%;background:var(--xr);color:var(--xt);font-size:15px;line-height:1;cursor:pointer;box-shadow:var(--xs-row);transition:transform .15s}.xfa-x:active{transform:scale(.9)}
.xfa-orb{position:relative;width:116px;height:116px;margin:4px auto 16px;display:grid;place-items:center}
.xfa-orb:before{content:"";position:absolute;inset:-20px;border-radius:50%;background:radial-gradient(circle,rgba(244,180,62,.3),transparent 66%);animation:xfaGlow 3.2s ease-in-out infinite}
.xfa-ring{position:absolute;border-radius:50%;border:1px solid rgba(244,180,62,.38);animation:xfaPulse 3.2s ease-in-out infinite}
.xfa-ring.r1{inset:0}.xfa-ring.r2{inset:15px;border-color:rgba(244,180,62,.55);animation-delay:.5s}
.xfa-ico{position:relative;width:66px;height:66px;filter:drop-shadow(0 12px 18px rgba(0,0,0,.55));animation:xfaFloat 4s ease-in-out infinite}.xfa-ico svg{display:block;width:100%;height:100%}
.xfa-pill{display:inline-flex;align-items:center;gap:9px;padding:8px 16px;border-radius:999px;border:1px solid rgba(244,180,62,.45);background:rgba(244,180,62,.1);color:var(--xg);font:600 12px/1 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;letter-spacing:.16em;text-transform:uppercase}
.xfa-pill i{width:9px;height:9px;border-radius:50%;background:var(--xg);box-shadow:0 0 10px var(--xg);animation:xfaBlink 1.6s ease-in-out infinite}
.xfa h2{margin:14px 0 8px;font-size:30px;font-weight:800;line-height:1.1;letter-spacing:-.02em}
.xfa h2 em{font-style:normal;background:linear-gradient(90deg,#f4b43e,#ff8a3d 55%,#ff5a5f);-webkit-background-clip:text;background-clip:text;color:transparent}
.xfa p{max-width:340px;margin:0 auto;color:var(--xm);font-size:14.5px;line-height:1.55}.xfa p b{color:var(--xt)}
.xfa-chip{display:inline-flex;align-items:center;gap:8px;margin:14px 0 16px;padding:9px 16px;border-radius:12px;border:1px solid var(--xl);background:var(--xr);color:var(--xm);font-size:14px;box-shadow:var(--xs-row)}.xfa-chip b{color:#ff8a8f}
.xfa-btn{position:relative;overflow:hidden;display:flex;align-items:center;justify-content:center;gap:10px;width:100%;height:52px;border:0;border-radius:16px;font:700 16px var(--fb,system-ui,sans-serif);text-decoration:none;cursor:pointer;transition:transform .15s,box-shadow .2s}
.xfa-btn.main{background:linear-gradient(135deg,#f8c660,#f4b43e 55%,#e8962a);color:#16120a;box-shadow:0 12px 30px -8px rgba(244,180,62,.7),inset 0 1px 0 rgba(255,255,255,.4)}
.xfa-btn.main:after{content:"";position:absolute;top:0;bottom:0;left:-90px;width:64px;background:linear-gradient(100deg,transparent,rgba(255,255,255,.55),transparent);transform:skewX(-20deg);animation:xfaShine 3.4s ease-in-out infinite}
.xfa-btn.ghost{margin-top:10px;border:1px solid var(--xl);background:var(--xr);color:var(--xt);box-shadow:var(--xs-row)}
.xfa-btn:hover{transform:translateY(-1px)}.xfa-btn:active{transform:scale(.98)}
.xfa-steps{margin:16px 0 0;padding:0;list-style:none;text-align:left;overflow:hidden;border:1px solid var(--xl);border-radius:16px;background:var(--xr)}
.xfa-steps li{display:flex;align-items:center;gap:12px;padding:11px 14px;font-size:14px;opacity:0;animation:xfaIn .45s ease-out forwards}
.xfa-steps li+li{border-top:1px solid var(--xl)}.xfa-steps li:nth-child(1){animation-delay:.15s}.xfa-steps li:nth-child(2){animation-delay:.3s}.xfa-steps li:nth-child(3){animation-delay:.45s}
.xfa-steps i{flex:none;display:grid;place-items:center;width:28px;height:28px;border-radius:50%;border:1px solid rgba(244,180,62,.38);background:rgba(244,180,62,.14);color:var(--xg);font:700 14px/1 var(--fb,system-ui,sans-serif);font-style:normal}
.xfa small{display:block;margin-top:12px;color:var(--xm);font-size:12.5px}
.xfw-toast{z-index:330}
.xfa-btn.main{height:58px;font-size:17px;letter-spacing:.01em;box-shadow:inset 0 1px 0 rgba(255,255,255,.6),inset 0 -3px 0 rgba(140,80,0,.3),0 2px 4px rgba(0,0,0,.5),0 10px 18px -6px rgba(0,0,0,.6),0 20px 38px -8px rgba(244,180,62,.55),0 38px 64px -20px rgba(244,180,62,.4);transition:transform .18s cubic-bezier(.2,.8,.2,1),box-shadow .2s}
.xfa-btn.main:hover{transform:translateY(-3px);box-shadow:inset 0 1px 0 rgba(255,255,255,.65),inset 0 -3px 0 rgba(140,80,0,.3),0 4px 8px rgba(0,0,0,.5),0 16px 26px -6px rgba(0,0,0,.65),0 28px 48px -8px rgba(244,180,62,.65),0 46px 76px -20px rgba(244,180,62,.45)}
.xfa-btn.main:active{transform:translateY(1px) scale(.985);box-shadow:inset 0 1px 0 rgba(255,255,255,.4),inset 0 -1px 0 rgba(140,80,0,.3),0 1px 2px rgba(0,0,0,.5),0 4px 10px -4px rgba(244,180,62,.5)}
.xfa-btn.ghost{box-shadow:inset 0 1px 0 rgba(255,255,255,.1),0 2px 4px rgba(0,0,0,.6),0 10px 20px -8px rgba(0,0,0,.8)}
.xfa-btn.ghost:hover{transform:translateY(-2px);box-shadow:inset 0 1px 0 rgba(255,255,255,.14),0 4px 8px rgba(0,0,0,.6),0 16px 28px -8px rgba(0,0,0,.85)}
.xfa-btn.ghost:active{transform:translateY(1px) scale(.985);box-shadow:0 1px 2px rgba(0,0,0,.5)}
:root[data-theme=light] .xfa-btn.main{box-shadow:inset 0 1px 0 rgba(255,255,255,.7),inset 0 -3px 0 rgba(140,80,0,.28),0 2px 4px rgba(0,0,0,.25),0 10px 18px -6px rgba(0,0,0,.3),0 20px 38px -8px rgba(232,150,42,.6),0 38px 64px -20px rgba(232,150,42,.4)}
:root[data-theme=light] .xfa-btn.ghost{box-shadow:0 1px 2px rgba(0,0,0,.16),0 8px 18px -8px rgba(0,0,0,.3)}
@keyframes xfaIn{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
@keyframes xfaPulse{0%,100%{transform:scale(1);opacity:.95}50%{transform:scale(1.07);opacity:.45}}
@keyframes xfaGlow{0%,100%{opacity:.7}50%{opacity:1}}
@keyframes xfaFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-5px)}}
@keyframes xfaBlink{50%{opacity:.35}}
@keyframes xfaShine{0%,55%{left:-90px}100%{left:130%}}
@media(max-height:780px){.xfa-orb{width:92px;height:92px;margin-bottom:12px}.xfa-ico{width:54px;height:54px}.xfa-ring.r2{inset:12px}.xfa small{display:none}}
@media(prefers-reduced-motion:reduce){.xfa,.xfa *{animation:none!important}.xfa-steps li{opacity:1}}`;
  var ICON =
    '<svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="14" fill="#0e0e10"/>' +
    '<circle cx="32" cy="32" r="21" fill="#f4b43e"/><path d="M32 17v19m0 0-8-8m8 8 8-8M21 44h22" fill="none" stroke="#16120a" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var ICON_STORE =
    '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M5 3.4v17.2c0 .5.55.8.97.55l14.4-8.6a.64.64 0 0 0 0-1.1L5.97 2.85A.64.64 0 0 0 5 3.4z"/></svg>';
  var app, styled, pending = null, pendingTitle = '', toastTimer = null;

  function css() {
    if (styled) return;
    var st = document.createElement('style');
    st.textContent = CSS;
    document.head.appendChild(st);
    styled = true;
  }
  function closeApp() {
    if (app) app.hidden = true;
    document.body.style.overflow = '';
  }
  function toast(text) {
    var t = document.createElement('div');
    t.className = 'xfw-toast';
    t.style.cssText = 'position:fixed;left:50%;bottom:26px;transform:translateX(-50%);z-index:330;max-width:86vw;padding:12px 18px;border-radius:14px;background:#26262c;color:#f5f5f7;font:600 13.5px system-ui,sans-serif;text-align:center;box-shadow:0 12px 30px -8px rgba(0,0,0,.8)';
    t.textContent = text;
    document.body.appendChild(t);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 2800);
  }
  function copyPending() {
    var p = pending || '';
    if (!p) return;
    var ok = function () { toast('Link copiado. Abra o 1DM e cole o link.'); };
    var fallback = function () {
      try {
        var ta = document.createElement('textarea');
        ta.value = p;
        ta.style.cssText = 'position:fixed;left:-9999px;top:0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
        ok();
      } catch (e) { toast('Não foi possível copiar o link.'); }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(p).then(ok, fallback);
    else fallback();
  }
  function showMissing() {
    css();
    if (!app) {
      app = document.createElement('div');
      app.className = 'xfa';
      app.hidden = true;
      document.body.appendChild(app);
      app.addEventListener('click', function (e) {
        if (e.target.closest('[data-xfa="close"]')) return closeApp();
        if (e.target.closest('[data-xfa="copy"]')) return copyPending();
        if (e.target.closest('[data-xfa="retry"]')) {
          var p = pending, t = pendingTitle;
          closeApp();
          if (p) window.open1DM(p, t);
        }
      });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && !app.hidden) closeApp();
      });
    }
    app.innerHTML =
      '<div class="xfa-card" role="dialog" aria-modal="true" aria-label="Abrir no 1DM">' +
        '<button type="button" class="xfa-x" data-xfa="close" aria-label="Fechar">✕</button>' +
        '<div class="xfa-orb"><span class="xfa-ring r1"></span><span class="xfa-ring r2"></span><span class="xfa-ico">' + ICON + '</span></div>' +
        '<span class="xfa-pill"><i></i>Abrir no ' + APP.name + '</span>' +
        '<h2>Tentar no <em>' + APP.name + '</em></h2>' +
        '<p>Não foi possível abrir o <b>' + APP.name + '</b> automaticamente. Se ele está instalado, toque em <b>Tentar de novo</b>. Se não abrir, copie o link e cole no ' + APP.name + '.</p>' +
        '<div class="xfa-chip">Estado: <b>não abriu automaticamente</b></div>' +
        '<button type="button" class="xfa-btn main" data-xfa="retry">Tentar abrir o ' + APP.name + '</button>' +
        '<button type="button" class="xfa-btn ghost" data-xfa="copy">Copiar link</button>' +
        '<ol class="xfa-steps">' +
          '<li><i>1</i>Confirme que o ' + APP.name + ' está instalado</li>' +
          '<li><i>2</i>Toque em <b>Tentar abrir o ' + APP.name + '</b></li>' +
          '<li><i>3</i>O download começa no ' + APP.name + '</li>' +
        '</ol>' +
        '<a class="xfa-btn ghost" href="' + APP.store + '" target="_blank" rel="noopener" style="margin-top:10px;text-decoration:none">Instalar o ' + APP.name + ' (Play Store)</a>' +
        '<small>XcreenFlix · Downloads pelo ' + APP.name + '</small>' +
      '</div>';
    app.hidden = false;
    app.scrollTop = 0;
    document.body.style.overflow = 'hidden';
  }
  function backUrl() {
    var f = new URL(location.href);
    f.hash = '';
    f.searchParams.set(APP.param, APP.value);
    return f.toString();
  }
  function isWebView() {
    try {
      if (window.Capacitor) return true;
      if (window.androidBridge) return true;
      return /;\s*wv\)/i.test(navigator.userAgent || '');
    } catch (e) { return false; }
  }
  function launchSequence(hrefs, onFail, useBlur) {
    var i = 0, done = false, timer = null, cleanup = null;
    function finish(ok) {
      if (done) return;
      done = true;
      if (timer) { clearTimeout(timer); timer = null; }
      if (cleanup) { cleanup(); cleanup = null; }
      if (ok) { try { localStorage.setItem('xf:1dm:ok', '1'); } catch (e) {} }
      else if (typeof onFail === 'function') onFail();
    }
    function step() {
      if (done) return;
      if (i >= hrefs.length) return finish(false);
      var href = hrefs[i++];
      var onVis = function () { if (document.hidden) finish(true); };
      var onHide = function () { finish(true); };
      var onBlur = function () { finish(true); };
      document.addEventListener('visibilitychange', onVis);
      window.addEventListener('pagehide', onHide);
      if (useBlur) window.addEventListener('blur', onBlur);
      cleanup = function () {
        document.removeEventListener('visibilitychange', onVis);
        window.removeEventListener('pagehide', onHide);
        if (useBlur) window.removeEventListener('blur', onBlur);
      };
      var a = document.createElement('a');
      a.href = href;
      a.style.display = 'none';
      a.rel = 'noopener';
      document.body.appendChild(a);
      try { a.click(); } catch (e) {}
      setTimeout(function () { try { if (a.parentNode) a.parentNode.removeChild(a); } catch (e) {} }, 900);
      timer = setTimeout(function () {
        timer = null;
        if (cleanup) { cleanup(); cleanup = null; }
        step();
      }, 1200);
    }
    step();
  }
  window.open1DM = function (url, title) {
    var target = url || location.href;
    var u;
    try { u = new URL(target, location.origin); } catch (e) { return showMissing(); }
    if (!/^https?:$/.test(u.protocol)) { showMissing(); return; }
    var clean = u.href.split('#')[0];
    pending = clean;
    pendingTitle = title || '';
    if (!/Android/i.test(navigator.userAgent || '')) { showMissing(); return; }
    var t = title ? encodeURIComponent(title) : '';
    var fb = encodeURIComponent(backUrl());
    function intentFor(pkg, withFallback) {
      return 'intent:' + clean + '#Intent;scheme=idmdownload;action=android.intent.action.VIEW;package=' + pkg + ';' +
        (t ? 'S.title=' + t + ';S.extra_filename=' + t + ';' : '') +
        (withFallback ? 'S.browser_fallback_url=' + fb + ';' : '') +
        'end';
    }
    /* O 1DM tem três pacotes: base, Plus e Lite. Tentar só o base fazia o
       browser_fallback_url abrir o "instalar" mesmo com o 1DM+ já instalado.
       Só o último intent leva fallback, para falhas dos anteriores não
       navegarem de volta. */
    var attempts = [
      intentFor('idm.internet.download.manager.plus', false),
      intentFor('idm.internet.download.manager', false),
      intentFor('idm.internet.download.manager.adm.lite', true)
    ];
    if (isWebView()) {
      /* Alguns WebViews só entendem intent://, outros também o esquema
         "idmdownload:". O esquema válido vai por último. */
      attempts.push('idmdownload:' + clean);
      launchSequence(attempts, showMissing, true);
    } else {
      launchSequence(attempts, showMissing, false);
    }
  };
  /* Voltou do navegador porque o app não abriu: mostra o diálogo na hora. */
  function check() {
    var q = new URLSearchParams(location.search);
    if (q.get(APP.param) !== APP.value) return;
    q.delete(APP.param);
    var qs = q.toString();
    try { history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash); } catch (e) {}
    showMissing();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', check);
  else check();
})();
