/* XcreenFlix — folha "Assistir"
   Uso: XFWatch.open({kind, slug, season, episode, title, poster})
   1) mostra "Carregando servidores…"  2) busca em /api/sources
   3) mostra título (+ EP 1x6) com Player Interno e VLC               */
(function () {
  'use strict';

  var CSS = '' +
    '.xfw{--xc:#1f1f24;--xr:#2c2c32;--xl:#3b3b42;--xt:#f5f5f7;--xm:#a3a3ab;--xs-card:0 -10px 36px rgba(0,0,0,.55),0 -1px 0 rgba(255,255,255,.07);--xs-row:0 1px 2px rgba(0,0,0,.55),0 6px 14px -4px rgba(0,0,0,.65),inset 0 1px 0 rgba(255,255,255,.07);--xs-row-h:0 2px 4px rgba(0,0,0,.6),0 12px 22px -6px rgba(0,0,0,.7),inset 0 1px 0 rgba(255,255,255,.09)}' +
    ':root[data-theme=light] .xfw{--xc:#ffffff;--xr:#f3f3f6;--xl:#dcdce2;--xt:#14161c;--xm:#5c6373;--xs-card:0 -10px 36px rgba(0,0,0,.22),0 -1px 0 rgba(0,0,0,.05);--xs-row:0 1px 2px rgba(0,0,0,.14),0 6px 14px -4px rgba(0,0,0,.2);--xs-row-h:0 2px 4px rgba(0,0,0,.16),0 12px 22px -6px rgba(0,0,0,.28)}' +
    '.xfw{position:fixed;inset:0;z-index:300;display:flex;align-items:flex-end;justify-content:center;background:rgba(0,0,0,.55);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);animation:xfwFade .2s ease-out}' +
    '.xfw[hidden]{display:none}' +
    '@keyframes xfwFade{from{opacity:0}}@keyframes xfwUp{from{transform:translateY(40px);opacity:0}}@keyframes xfwSpin{to{transform:rotate(360deg)}}' +
    '.xfw-card{width:min(440px,100%);max-height:88vh;overflow:auto;padding:0 0 calc(14px + env(safe-area-inset-bottom,0px));border-radius:20px 20px 0 0;background:var(--xc);color:var(--xt);box-shadow:var(--xs-card);animation:xfwUp .25s ease-out;font-family:var(--fb,system-ui,sans-serif)}' +
    '@media(min-width:761px){.xfw{align-items:center}.xfw-card{border-radius:20px;padding-bottom:14px}}' +
    '.xfw-head{padding:16px 16px 12px;text-align:center;border-bottom:1px solid var(--xl)}' +
    '.xfw-head{position:relative}.xfw-head.has-back{padding-left:52px;padding-right:52px}' +
    '.xfw-back{position:absolute;left:8px;top:50%;transform:translateY(-50%);width:38px;height:38px;border:0;border-radius:50%;background:transparent;color:var(--xt);display:grid;place-items:center;cursor:pointer;transition:background .2s,transform .15s}' +
    '.xfw-back:hover,.xfw-back:focus-visible{background:var(--xr)}.xfw-back:active{transform:translateY(-50%) scale(.9)}.xfw-back svg{width:22px;height:22px}' +
    '.xfw-head h3{margin:0;font:600 17px/1.25 var(--fb,system-ui,sans-serif)}' +
    '.xfw-head p{margin:4px 0 0;color:var(--xm);font-size:13.5px}' +
    '.xfw-list{display:grid;gap:9px;padding:14px 14px 2px}' +
    '.xfw-opt{display:flex;align-items:center;gap:12px;width:100%;padding:8px 12px 8px 8px;border:0;border-radius:12px;background:var(--xr);color:inherit;font:inherit;text-align:left;cursor:pointer;transition:transform .15s,box-shadow .2s;box-shadow:var(--xs-row)}' +
    '.xfw-opt:hover,.xfw-opt:focus-visible{box-shadow:var(--xs-row-h),0 0 0 1px var(--gold,#f4b43e)}.xfw-opt:active{transform:scale(.98)}' +
    '.xfw-ico{flex:0 0 auto;width:40px;height:40px;display:grid;place-items:center;filter:drop-shadow(0 2px 3px rgba(0,0,0,.35))}.xfw-ico svg{width:100%;height:100%;display:block}' +
    '.xfw-opt b{flex:1;min-width:0;font-weight:500;font-size:15.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '.xfw-chev{flex:0 0 auto;width:18px;height:18px;opacity:.85}' +
    '.xfw-opt.srv{padding:13px 12px 13px 18px}.xfw-opt.srv b{font-size:15.5px}' +
    '.xfw-tag{flex:0 0 auto;padding:5px 8px;border-radius:6px;font:700 12px/1 var(--fb,system-ui,sans-serif);letter-spacing:.02em;color:#fff;box-shadow:0 1px 2px rgba(0,0,0,.4)}.xfw-tag.dub{background:#5a9e0d}.xfw-tag.sub{background:#2f7fe0}.xfw-tag.out{background:#6b6b75}' +
    '.xfw-note{margin:12px 20px 4px;text-align:center;color:var(--xm);font-size:12.5px;line-height:1.45}' +
    '.xfw-state{display:flex;flex-direction:column;align-items:center;gap:12px;padding:34px 24px 30px;text-align:center;color:var(--xm);font-size:14px;line-height:1.5}' +
    '.xfw-state p{margin:0}.xfw-spin{width:32px;height:32px;border-radius:50%;border:3px solid rgba(128,128,128,.28);border-top-color:var(--gold,#f4b43e);animation:xfwSpin .8s linear infinite}' +
    '.xfw-btns{display:flex;gap:10px;flex-wrap:wrap;justify-content:center}' +
    '.xfw-btn{display:inline-flex;align-items:center;justify-content:center;padding:10px 16px;border:0;border-radius:10px;background:var(--gold,#f4b43e);color:#16120a;font:700 13.5px var(--fb,system-ui,sans-serif);cursor:pointer;box-shadow:var(--xs-row)}' +
    '.xfw-btn.ghost{background:var(--xr);color:var(--xt)}' +
    '.xfw-toast{position:fixed;z-index:310;left:50%;bottom:calc(28px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);max-width:90vw;padding:12px 18px;border-radius:12px;background:#111;color:#fff;font:600 14px/1.4 system-ui,sans-serif;text-align:center;box-shadow:0 10px 30px rgba(0,0,0,.5)}';

  var ICON_INTERNAL =
    '<svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="14" fill="#0e0e10"/>' +
    '<circle cx="32" cy="32" r="19" fill="#f4b43e"/><path d="M27 23.5v17l14-8.5z" fill="#16120a"/></svg>';
  var ICON_VLC =
    '<svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="10" fill="#fff"/>' +
    '<path d="M32 9l13 33H19z" fill="#f78f1e"/><path d="M27.5 20.5h9l2.2 6.5H25.3z" fill="#fff"/>' +
    '<path d="M22.5 35h19l1.6 4.5H20.9z" fill="#fff"/><path d="M13 46c0-2 2-3.5 4.5-3.5h29c2.5 0 4.5 1.5 4.5 3.5l-3 7.5H16z" fill="#f78f1e"/></svg>';
  var CHEV =
    '<svg class="xfw-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';

  var ICON_STORE =
    '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M5 3.4v17.2c0 .5.55.8.97.55l14.4-8.6a.64.64 0 0 0 0-1.1L5.97 2.85A.64.64 0 0 0 5 3.4z"/></svg>';
  var ICON_REFRESH =
    '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg>';
  var APP_VLC = {
    id: 'org.videolan.vlc',
    name: 'VLC',
    store: 'https://play.google.com/store/apps/details?id=org.videolan.vlc',
    param: 'xfapp',
    value: 'vlc'
  };
  var ICON_1DM =
    '<svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="14" fill="#0e0e10"/>' +
    '<circle cx="32" cy="32" r="21" fill="#f4b43e"/><path d="M32 17v19m0 0-8-8m8 8 8-8M21 44h22" fill="none" stroke="#16120a" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var APP_1DM = {
    id: 'idm.internet.download.manager',
    name: '1DM',
    store: 'https://play.google.com/store/apps/details?id=idm.internet.download.manager',
    param: 'xfapp',
    value: '1dm',
    icon: ICON_1DM,
    what: 'um gestor de downloads gratuito para Android, rápido e com retoma',
    verb: 'faz os downloads',
    retry: 'baixar de novo',
    start: 'O download começa no 1DM',
    view: true,
    extra: function (title) { return ';B.secure_uri=true;S.extra_filename=' + encodeURIComponent(title); }
  };
  var ICON_ADM =
    '<svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="14" fill="#1a73e8"/>' +
    '<path d="M32 13v24m0 0-10-10m10 10 10-10M18 47h28" fill="none" stroke="#fff" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var APP_ADM = {
    id: 'com.dv.adm',
    name: 'ADM',
    store: 'https://play.google.com/store/apps/details?id=com.dv.adm',
    param: 'xfapp',
    value: 'adm',
    icon: ICON_ADM,
    what: 'um gestor de downloads gratuito para Android, com várias ligações em paralelo e retoma',
    verb: 'faz os downloads',
    retry: 'baixar de novo',
    start: 'O download começa no ADM',
    view: true,
    extra: function (title) { return ';B.secure_uri=true;S.com.android.extra.filename=' + encodeURIComponent(title); }
  };
  APP_VLC.icon = ICON_VLC;
  APP_VLC.what = 'um player gratuito para Android, com melhor suporte de áudio e formatos';
  APP_VLC.verb = 'abre o vídeo';
  APP_VLC.retry = 'assiste de novo';
  APP_VLC.start = 'O vídeo começa a tocar';
  APP_VLC.view = true;
  var CSS_APP = `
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
.xfa h2 em{font-style:normal;background:linear-gradient(90deg,var(--gold,#f4b43e),#ff8a3d 55%,#ff5a5f);-webkit-background-clip:text;background-clip:text;color:transparent}
.xfa p{max-width:340px;margin:0 auto;color:var(--xm);font-size:14.5px;line-height:1.55}.xfa p b{color:var(--xt)}
.xfa-chip{display:inline-flex;align-items:center;gap:8px;margin:14px 0 16px;padding:9px 16px;border-radius:12px;border:1px solid var(--xl);background:var(--xr);color:var(--xm);font-size:14px;box-shadow:var(--xs-row)}.xfa-chip b{color:#ff8a8f}
.xfa-btn{position:relative;overflow:hidden;display:flex;align-items:center;justify-content:center;gap:10px;width:100%;height:52px;border:0;border-radius:16px;font:700 16px var(--fb,system-ui,sans-serif);text-decoration:none;cursor:pointer;transition:transform .15s,box-shadow .2s}
.xfa-btn.main{background:linear-gradient(135deg,#f8c660,var(--gold,#f4b43e) 55%,#e8962a);color:#16120a;box-shadow:0 12px 30px -8px rgba(244,180,62,.7),inset 0 1px 0 rgba(255,255,255,.4)}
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
@media(prefers-reduced-motion:reduce){.xfa,.xfa *{animation:none!important}.xfa-steps li{opacity:1}}
`;

  var sheet, card, token = 0, current = null, items = [], sessionReady = false, sessionPromise = null;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function ensure() {
    if (sheet) return sheet;
    var st = document.createElement('style');
    st.textContent = CSS + CSS_APP;
    document.head.appendChild(st);
    sheet = document.createElement('div');
    sheet.className = 'xfw';
    sheet.hidden = true;
    sheet.innerHTML = '<div class="xfw-card" role="dialog" aria-modal="true" aria-label="Assistir"></div>';
    card = sheet.firstChild;
    document.body.appendChild(sheet);
    sheet.addEventListener('click', function (e) {
      if (e.target === sheet) return close();
      var a = e.target.closest('[data-xfw]');
      if (!a) return;
      var act = a.getAttribute('data-xfw');
      if (act === 'retry') return open(current, mode, true);
      if (act === 'back') return options(current);
      if (act === 'close') return close();
      if (act === 'internal' || act === 'vlc' || act === '1dm' || act === 'adm') return showServers(act);
      if (act === 'server') return playServer(Number(a.getAttribute('data-i')));
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !sheet.hidden) close();
    });
    return sheet;
  }

  function close() {
    token++;
    if (sheet) sheet.hidden = true;
    document.body.style.overflow = '';
  }

  /* ---------- escolha do link ---------- */
  function audioKey(s) {
    var a = String(s.audio || s.audio_label || '').toLowerCase();
    if (['dub', 'dublado', 'dubbed'].indexOf(a) >= 0) return 'dub';
    if (['sub', 'leg', 'legendado', 'subtitled'].indexOf(a) >= 0) return 'sub';
    return 'out';
  }
  function score(s, forInternal) {
    var rank = { dub: 0, sub: 1, out: 2 }[audioKey(s)];
    var m = /(\d{3,4})p/i.exec(s.quality || '');
    var playable = s.browser_playable !== false;
    return (forInternal && playable ? 1e7 : 0) + (2 - rank) * 1e5 + (m ? Number(m[1]) : 0);
  }

  /* ---------- telas da folha ---------- */
  function loading() {
    card.innerHTML = '<div class="xfw-state"><span class="xfw-spin"></span><p>Carregando servidores…</p></div>';
  }
  function failed(msg) {
    card.innerHTML = '<div class="xfw-state"><p>' + esc(msg || 'Não foi possível encontrar o vídeo.') + '</p>' +
      '<div class="xfw-btns"><button type="button" class="xfw-btn" data-xfw="retry">Tentar de novo</button>' +
      '<button type="button" class="xfw-btn ghost" data-xfw="close">Fechar</button></div></div>';
  }
  function options(meta) {
    var ep = meta.season && meta.episode ? 'EP ' + meta.season + 'x' + meta.episode : '';
    if (mode === 'download') {
      card.innerHTML =
        '<div class="xfw-head"><h3>' + esc(meta.title || 'XcreenFlix') + '</h3>' + (ep ? '<p>' + ep + '</p>' : '') + '</div>' +
        '<div class="xfw-list">' +
          '<button type="button" class="xfw-opt" data-xfw="1dm"><span class="xfw-ico">' + ICON_1DM + '</span><b>1DM</b>' + CHEV + '</button>' +
          '<button type="button" class="xfw-opt" data-xfw="adm"><span class="xfw-ico">' + ICON_ADM + '</span><b>ADM</b>' + CHEV + '</button>' +
        '</div>' +
        '<p class="xfw-note">Escolhe o app de downloads. Se ele não estiver instalado, mostramos como instalar.</p>';
      return;
    }
    card.innerHTML =
      '<div class="xfw-head"><h3>' + esc(meta.title || 'XcreenFlix') + '</h3>' + (ep ? '<p>' + ep + '</p>' : '') + '</div>' +
      '<div class="xfw-list">' +
        '<button type="button" class="xfw-opt" data-xfw="internal"><span class="xfw-ico">' + ICON_INTERNAL + '</span><b>Player Interno 1</b>' + CHEV + '</button>' +
        '<button type="button" class="xfw-opt" data-xfw="vlc"><span class="xfw-ico">' + ICON_VLC + '</span><b>VLC</b>' + CHEV + '</button>' +
      '</div>' +
      '<p class="xfw-note">Se tiver algum problema com o áudio, como falta de áudio, áudio dessincronizado ou algo semelhante, tente usar um dos players externos.</p>';
  }

  async function ensureSession(force) {
    if (sessionReady && !force) return;
    if (sessionPromise && !force) return sessionPromise;
    sessionPromise = (async function () {
      try {
        await fetch('/api/sources?action=session', { credentials: 'same-origin', cache: 'no-store' });
        sessionReady = true;
      } catch (e) {}
      sessionPromise = null;
    })();
    return sessionPromise;
  }

  /* ---------- abrir: procura o link e mostra as opções ---------- */
  var mode = 'watch';
  async function open(meta, how, force) {
    if (!meta || !meta.kind || (!meta.slug && !meta.tmdb)) return;
    mode = how === 'download' ? 'download' : how === 'resume' ? 'resume' : 'watch';
    current = meta;
    items = [];
    ensure();
    var my = ++token;
    sheet.hidden = false;
    document.body.style.overflow = 'hidden';
    loading();
    var q = new URLSearchParams({ kind: meta.kind, ext: '1', hyper: '1' });
    var tmdbId = meta.tmdb && /^\d+$/.test(String(meta.tmdb)) ? String(meta.tmdb) : '';
    if (meta.slug) q.set('slug', String(meta.slug));
    if (tmdbId) q.set('tmdb', tmdbId);
    if (meta.season && meta.episode) {
      q.set('season', String(meta.season));
      q.set('episode', String(meta.episode));
    }
    if (meta.title) q.set('title', String(meta.title));
    if (meta.year) q.set('year', String(meta.year));
    if (meta.poster) q.set('poster', String(meta.poster));
    if (meta.overview) q.set('overview', String(meta.overview).slice(0, 1200));
    var cacheKey = 'xf:src:' + [meta.kind, tmdbId || meta.slug, meta.season || 0, meta.episode || 0, 'hyper3'].join(':');
    if (!force) {
      try {
        var hit = JSON.parse(sessionStorage.getItem(cacheKey) || 'null');
        if (hit && hit.exp > Date.now() && Array.isArray(hit.sources) && hit.sources.length) {
          items = hit.sources;
          if (!meta.title && hit.title) meta.title = hit.title;
          if (!meta.poster && hit.poster) meta.poster = hit.poster;
          if (mode === 'resume') showServers('internal'); else options(meta);
          return;
        }
      } catch (e) {}
    }
    await ensureSession();
    try {
      var json = null, lastError = null;
      for (var attempt = 0; attempt < 3; attempt++) {
        try {
          var res = await fetch('/api/sources?' + q.toString(), { credentials: 'same-origin', headers: { Accept: 'application/json' } });
          json = await res.json().catch(function () { return {}; });
          if (my !== token) return;
          if (res.status === 403 && (json.error === 'missing_session' || json.error === 'invalid_session') && attempt === 0) {
            await ensureSession(true);
            continue;
          }
          if (res.ok && Array.isArray(json.sources) && json.sources.length) break;
          lastError = new Error(json.message || json.error || 'Nenhum vídeo disponível para este título.');
        } catch (err) {
          lastError = err;
        }
        if (attempt < 2) await new Promise(function (r) { setTimeout(r, 500 * (attempt + 1)); });
      }
      if (my !== token) return;
      if (!json || !Array.isArray(json.sources) || !json.sources.length) {
        throw lastError || new Error('Nenhum vídeo disponível para este título.');
      }
      items = json.sources;
      if (!meta.title && json.title) meta.title = json.title;
      if (!meta.poster && json.poster) meta.poster = json.poster;
      try { sessionStorage.setItem(cacheKey, JSON.stringify({ exp: Date.now() + 3 * 60 * 1000, sources: items, title: json.title || '', poster: json.poster || '' })); } catch (e) {}
      if (mode === 'resume') showServers('internal'); else options(meta);
    } catch (e) {
      if (my !== token) return;
      failed(e && e.message);
    }
  }

  /* ---------- servidores (um por tipo de áudio) ---------- */
  var chosen = '', servers = [];
  function buildServers(forInternal) {
    var groups = {};
    items.forEach(function (s) {
      var k = audioKey(s);
      var pv = String(s.server || '').toLowerCase();
      var provider = pv === 'hyper' ? 'hyper' : pv === 'orblue' ? 'orblue' : 'main';
      var group = k + ':' + provider;
      if (!groups[group] || score(s, forInternal) > score(groups[group], forInternal)) groups[group] = s;
    });
    return ['dub:main', 'sub:main', 'dub:hyper', 'dub:orblue', 'sub:orblue', 'out:main', 'sub:hyper', 'out:hyper', 'out:orblue'].filter(function (k) { return groups[k]; }).map(function (k) {
      return { key: audioKey(groups[k]), src: groups[k] };
    });
  }
  function tagText(k) { return k === 'dub' ? 'DUB' : k === 'sub' ? 'LEG' : 'ÁUDIO'; }
  function showServers(player) {
    chosen = player;
    servers = buildServers(player === 'internal');
    var meta = current || {};
    var ep = meta.season && meta.episode ? 'EP ' + meta.season + 'x' + meta.episode : '';
    card.innerHTML =
      '<div class="xfw-head has-back">' + '<button type="button" class="xfw-back" data-xfw="back" aria-label="Voltar"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>' + '<h3>' + esc(meta.title || 'XcreenFlix') + '</h3>' + (ep ? '<p>' + ep + '</p>' : '') + '</div>' +
      '<div class="xfw-list">' + servers.map(function (v, i) {
        return '<button type="button" class="xfw-opt srv" data-xfw="server" data-i="' + i + '"><b>Servidor ' + (i + 1) + '</b>' +
          '<span class="xfw-tag ' + v.key + '">' + tagText(v.key) + '</span></button>';
      }).join('') + '</div>' +
      ((player === '1dm' || player === 'adm') ? '<p class="xfw-note">Escolhe o servidor e o download abre no ' + (player === 'adm' ? 'ADM' : '1DM') + '.</p>' : '<p class="xfw-note">Se tiver algum problema com o áudio, como falta de áudio, áudio dessincronizado ou algo semelhante, tente usar um dos players externos.</p>');
  }
  function playServer(i) {
    var v = servers[i];
    if (!v) return;
    if (chosen === 'vlc') playApp(v.src, APP_VLC); else if (chosen === '1dm') playApp(v.src, APP_1DM); else if (chosen === 'adm') playApp(v.src, APP_ADM); else playInternal(v.src, i + 1, v.key);
  }

  /* ---------- Player Interno ---------- */
  function playInternal(s, srv, audio) {
    if (!s) return;
    var m = current || {};
    var src = s.play || s.url;
    if (!src) return;
    var key = [m.kind || '', m.tmdb || m.slug || '', m.season || 0, m.episode || 0].join(':');
    var saved = { src: src, title: m.title || 'XcreenFlix', key: key, srv: srv || 0, audio: audio || '', server: s.server || '', sourceId: s.id || '', year: m.year || '' };
    if (m.season && m.episode) saved.ep = 'EP ' + m.season + 'x' + m.episode;
    if (m.poster) saved.poster = m.poster;
    saved.kind = m.kind || ''; saved.slug = m.slug || ''; saved.tmdb = m.tmdb || ''; saved.season = m.season || 0; saved.episode = m.episode || 0; saved.return = location.href;
    try { localStorage.setItem('xf:play:return', JSON.stringify({ url: saved.return, t: Date.now() })); } catch (e) {}
    saved.thumb = m.thumb || m.poster || '';
    if (s.format) saved.fmt = s.format;
    var stored = false;
    try { sessionStorage.setItem('xf:play:current', JSON.stringify(saved)); stored = true; } catch (e) {}
    if (stored) { location.href = '/player/index.html'; return; }
    toast('Não foi possível abrir o player. Ative o armazenamento do navegador.');
  }

  /* ---------- VLC (app externo) ---------- */
  function toast(msg) {
    var t = document.createElement('div');
    t.className = 'xfw-toast';
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 3800);
  }
  function playApp(s, A) {
    if (!s) return;
    var m = current || {};
    var raw = s.external || s.play || s.url;
    if (!raw) return;
    var src = new URL(raw, location.origin).href;
    var title = (m.title || 'XcreenFlix') + (m.season && m.episode ? ' EP ' + m.season + 'x' + m.episode : '');
    var ua = navigator.userAgent || '';
    if (/Android/i.test(ua)) {
      savePending(src, title, A);
      launchApp(src, title, A);
    } else if (A === APP_VLC && /iPhone|iPad|iPod/i.test(ua)) {
      location.href = 'vlc-x-callback://x-callback-url/stream?url=' + encodeURIComponent(src);
    } else if (A === APP_VLC) {
      var done = function () { toast('Link copiado. No VLC: Média › Abrir fluxo de rede › colar.'); };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(src).then(done, function () { location.href = 'vlc://' + src; });
      } else {
        location.href = 'vlc://' + src;
      }
    } else {
      showMissing(A);
    }
  }

  /* ---------- tela "app necessário" (VLC não instalado) ---------- */
  var PEND = 'xfw:pending-vlc', app, appData = null;
  function savePending(src, title, A) {
    appData = { src: src, title: title, app: A.value };
    try { sessionStorage.setItem(PEND, JSON.stringify(appData)); } catch (e) {}
  }
  function readPending() {
    if (appData) return appData;
    try { return JSON.parse(sessionStorage.getItem(PEND) || 'null'); } catch (e) { return null; }
  }
  function appBy(v) { return v === APP_1DM.value ? APP_1DM : v === APP_ADM.value ? APP_ADM : APP_VLC; }
  function launchApp(src, title, A) {
    var u = new URL(src);
    var f = new URL(location.href);
    f.hash = '';
    f.searchParams.set(A.param, A.value);
    var back = f.toString();
    location.href = 'intent://' + u.host + u.pathname + u.search +
      '#Intent;scheme=' + u.protocol.replace(':', '') +
      ';action=android.intent.action.VIEW;' + (A === APP_VLC ? 'type=video/*;' : '') + 'package=' + A.id +
      (typeof A.extra === 'function' ? A.extra(title) : (A.extra || '')) + ';S.title=' + encodeURIComponent(title) +
      ';S.browser_fallback_url=' + encodeURIComponent(back) + ';end';
  }
  function ensureApp() {
    if (app) return app;
    ensure();
    app = document.createElement('div');
    app.className = 'xfa';
    app.hidden = true;
    document.body.appendChild(app);
    app.addEventListener('click', function (e) {
      var a = e.target.closest('[data-xfa]');
      if (!a) return;
      var act = a.getAttribute('data-xfa');
      if (act === 'close') return closeApp();
      if (act === 'retry') {
        var p = readPending();
        if (!p || !p.src) { closeApp(); toast('Escolhe o episódio e toca em assistir outra vez.'); return; }
        launchApp(p.src, p.title || 'XcreenFlix', appBy(p.app));
      }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !app.hidden) closeApp();
    });
    return app;
  }
  function showMissing(A) {
    A = A || APP_VLC;
    ensureApp();
    if (sheet) sheet.hidden = true;
    app.innerHTML =
      '<div class="xfa-card" role="dialog" aria-modal="true" aria-label="App necessário">' +
        '<button type="button" class="xfa-x" data-xfa="close" aria-label="Fechar">✕</button>' +
        '<div class="xfa-orb"><span class="xfa-ring r1"></span><span class="xfa-ring r2"></span><span class="xfa-ico">' + A.icon + '</span></div>' +
        '<span class="xfa-pill"><i></i>App necessário</span>' +
        '<h2>Usa o <em>' + A.name + '</em></h2>' +
        '<p>O XcreenFlix ' + A.verb + ' no <b>' + A.name + '</b>, ' + A.what + '.</p>' +
        '<div class="xfa-chip">Estado: <b>' + A.name + ' não encontrado</b></div>' +
        '<a class="xfa-btn main" href="' + A.store + '" target="_blank" rel="noopener">' + ICON_STORE + 'Instalar o ' + A.name + '</a>' +
        '<ol class="xfa-steps">' +
          '<li><i>1</i>Instala o ' + A.name + ' pela Play Store</li>' +
          '<li><i>2</i>Volta aqui e ' + A.retry + '</li>' +
          '<li><i>3</i>' + A.start + '</li>' +
        '</ol>' +
        '<small>XcreenFlix · ' + (A.view ? 'Player externo ' : 'Downloads pelo ') + A.name + '</small>' +
      '</div>';
    app.hidden = false;
    app.scrollTop = 0;
    document.body.style.overflow = 'hidden';
  }
  function closeApp() {
    if (app) app.hidden = true;
    document.body.style.overflow = '';
  }
  /* Voltou do navegador porque o app não abriu: mostra a tela de instalação na hora. */
  function checkApp() {
    var q = new URLSearchParams(location.search);
    var val = q.get('xfapp') || '';
    var h = location.hash.indexOf('#xf-app-') === 0 ? location.hash.slice(8) : '';
    var A = [APP_1DM, APP_ADM, APP_VLC].filter(function (x) { return x.value === val || x.value === h; })[0];
    if (!A) return;
    q.delete(A.param);
    var qs = q.toString();
    try { history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '')); } catch (e) {}
    showMissing(A);
  }
  window.addEventListener('hashchange', checkApp);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', checkApp);
  else checkApp();

  try { ensureSession(); } catch (e) {}
  window.XFWatch = { open: open, download: function (m) { return open(m, 'download'); }, resume: function (m) { return open(m, 'resume'); }, close: close };
})();
