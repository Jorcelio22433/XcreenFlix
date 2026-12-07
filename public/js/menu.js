/* XcreenFlix — menu da home (botão ☰)
   Abre um painel animado com as redes sociais e, no fundo, pôsteres de filmes em movimento.

   >>> PARA ALTERAR OS LINKS: edite a lista SOCIALS aqui embaixo.
       Só aparecem as redes que tiverem "url" preenchida. <<<                               */
(function () {
  'use strict';

  var SOCIALS = [
    { id: 'whatsapp',  label: 'WhatsApp',  sub: 'Fale com a gente e receba novidades', url: 'https://wa.me/' },
    { id: 'telegram',  label: 'Telegram',  sub: 'Canal com os avisos',                 url: '' },
    { id: 'instagram', label: 'Instagram', sub: 'Siga o nosso perfil',                 url: '' }
  ];

  var ICONS = {
    whatsapp:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>' +
      '<g transform="translate(7.4 7.1) scale(.4)"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" stroke-width="3.2"/></g></svg>',
    telegram:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z"/></svg>',
    instagram:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="2.5" width="19" height="19" rx="5"/><path d="M16 11.4A4 4 0 1 1 12.6 8 4 4 0 0 1 16 11.4z"/><path d="M17.5 6.5h.01"/></svg>'
  };
  var COLORS = {
    whatsapp: '#25d366',
    telegram: '#229ed9',
    instagram: 'linear-gradient(45deg,#f9a03c,#e1306c 55%,#833ab4)'
  };
  var DL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 11l5 5 5-5M5 20h14"/></svg>';
  var SHARE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V3M7.5 7.5 12 3l4.5 4.5M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg>';
  var CHEV = '<svg class="xfm-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
  var CLOSE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';

  var CSS = '' +
    /* botão ☰ do cabeçalho (só na home) */
    '.nav .burger{position:relative;flex:none;display:grid;place-items:center;width:42px;height:42px;padding:0;border-radius:50%;border:1px solid var(--line);background:var(--s1);color:var(--text);font-size:0;cursor:pointer;box-shadow:var(--e1,0 1px 2px rgba(0,0,0,.4));transition:transform .25s cubic-bezier(.3,1.6,.5,1), border-color .2s}' +
    '.nav .burger:hover{border-color:var(--gold);box-shadow:var(--e2,0 6px 14px rgba(0,0,0,.4))}.nav .burger:active{transform:scale(.86)}' +
    '.burger svg{width:20px;height:20px;overflow:visible;stroke:currentColor;stroke-width:2.4;stroke-linecap:round}.burger line{transition:transform .3s cubic-bezier(.3,1.6,.5,1)}' +
    '.burger.go line:nth-child(1){animation:xfmL1 .5s ease}.burger.go line:nth-child(2){animation:xfmL2 .5s ease .05s}.burger.go line:nth-child(3){animation:xfmL3 .5s ease .1s}' +
    '@keyframes xfmL1{40%{transform:translateX(4px)}}@keyframes xfmL2{40%{transform:translateX(-4px)}}@keyframes xfmL3{40%{transform:translateX(4px)}}' +
    '@media(max-width:760px){.nav .burger{width:38px;height:38px}.nav .theme-btn{width:38px;height:38px}}' +
    '@media(max-width:480px){.nav .nav-inner{gap:8px;padding:0 12px}.nav .brand{font-size:17px}.nav .brand .dot{margin-right:5px}.nav .search input{min-width:0}}' +
    /* painel: cartão pequeno ao lado do botão */
    '.xfm{position:fixed;inset:0;z-index:200;font-family:var(--fb,system-ui,sans-serif);color:#f5f5f7}' +
    '.xfm[hidden]{display:none}' +
    '.xfm-scrim{position:absolute;inset:0;background:rgba(4,4,6,.55);-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px);opacity:0;transition:opacity .3s ease}.xfm.open .xfm-scrim{opacity:1}' +
    '.xfm-card{position:absolute;top:70px;right:12px;width:min(330px,calc(100vw - 24px));overflow:hidden;border-radius:24px;background:#101013;border:1px solid rgba(255,255,255,.16);box-shadow:0 34px 70px -12px rgba(0,0,0,.85),0 10px 24px rgba(0,0,0,.5),inset 0 1px 0 rgba(255,255,255,.12);transform-origin:calc(100% - 26px) 0;transform:translateY(-8px) scale(.45);opacity:0;transition:transform .3s cubic-bezier(.2,1.25,.3,1), opacity .22s ease}' +
    '.xfm.open .xfm-card{transform:none;opacity:1}' +
    '.xfm-bg{position:absolute;inset:-25% -18%;display:flex;justify-content:center;gap:9px;transform:rotate(-9deg);opacity:.85;pointer-events:none}' +
    '.xfm-col{flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:9px;animation:none;will-change:transform}' +
    '.xfm-col:nth-child(even){animation-direction:reverse;animation-duration:50s}' +
    '@keyframes xfmUp{to{transform:translateY(-50%)}}' +
    '.xfm-col img{display:block;width:100%;aspect-ratio:2/3;object-fit:cover;border-radius:9px;background:#1c1c20;box-shadow:0 6px 14px rgba(0,0,0,.5)}' +
    '.xfm-shade{position:absolute;inset:0;pointer-events:none;background:linear-gradient(180deg,rgba(10,10,13,.78),rgba(10,10,13,.5) 45%,rgba(10,10,13,.82))}' +
    '.xfm-x{position:absolute;z-index:3;top:12px;right:12px;display:grid;place-items:center;width:34px;height:34px;padding:0;border-radius:50%;border:1px solid rgba(255,255,255,.2);background:rgba(30,30,36,.7);color:#fff;cursor:pointer;-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);box-shadow:0 1px 2px rgba(0,0,0,.5),0 6px 14px -4px rgba(0,0,0,.7),inset 0 1px 0 rgba(255,255,255,.14);transform:rotate(-90deg) scale(.5);opacity:0;transition:transform .3s cubic-bezier(.3,1.6,.5,1) 0s, opacity .3s 0s}' +
    '.xfm.open .xfm-x{transform:none;opacity:1}.xfm-x:active{transform:scale(.88)}.xfm-x svg{width:16px;height:16px}' +
    '.xfm-body{position:relative;z-index:2;padding:20px 16px 16px}' +
    '.xfm-body>*{opacity:0;transform:translateY(14px);transition:opacity .3s ease, transform .3s cubic-bezier(.2,.9,.3,1.2)}' +
    '.xfm.open .xfm-body>*{opacity:1;transform:none;transition-delay:calc(.18s + var(--i,0)*.07s)}' +
    '.xfm-kicker{margin:0 46px 4px 2px;font:800 11px var(--fd,system-ui,sans-serif);letter-spacing:.18em;color:var(--gold,#f4b43e)}' +
    '.xfm-title{margin:0 46px 4px 2px;font:800 21px/1.15 var(--fd,system-ui,sans-serif);text-shadow:0 3px 16px rgba(0,0,0,.7)}' +
    '.xfm-sub{margin:0 0 14px 2px;color:rgba(245,245,247,.78);font-size:13px;line-height:1.4}' +
    '.xfm-list{display:grid;gap:9px}.xfm-list>*{opacity:0;transform:translateY(14px) scale(.97);transition:opacity .3s ease, transform .3s cubic-bezier(.2,.9,.3,1.2), background .2s}' +
    '.xfm.open .xfm-list>*{opacity:1;transform:none;transition-delay:calc(.3s + var(--i,0)*.08s),calc(.3s + var(--i,0)*.08s),0s,0s}' +
    '.xfm-soc{display:flex;align-items:center;gap:12px;padding:10px 12px 10px 10px;border-radius:16px;color:#fff;text-decoration:none;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.16);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);box-shadow:0 1px 2px rgba(0,0,0,.5),0 10px 20px -8px rgba(0,0,0,.75),inset 0 1px 0 rgba(255,255,255,.14)}' +
    '.xfm-soc:hover{background:rgba(255,255,255,.16)}.xfm-soc:active{transform:scale(.97)!important;transition-delay:0s!important}' +
    '.xfm-soc i{flex:none;display:grid;place-items:center;width:42px;height:42px;border-radius:13px;color:#fff;box-shadow:0 5px 12px -4px rgba(0,0,0,.6),inset 0 1px 0 rgba(255,255,255,.3)}.xfm-soc i svg{width:23px;height:23px}' +
    '.xfm-soc span{flex:1;min-width:0}.xfm-soc b{display:block;font-size:15.5px;font-weight:700}.xfm-soc small{display:block;margin-top:1px;color:rgba(245,245,247,.72);font-size:12px;line-height:1.3}' +
    '.xfm-chev{flex:none;width:18px;height:18px;opacity:.8}' +
    '.xfm-inst[hidden]{display:none}button.xfm-soc{width:100%;margin:0;font:inherit;text-align:left;cursor:pointer;-webkit-appearance:none;appearance:none}.xfm-hint{cursor:default}' +
    '.xfm-soc.gold{background:linear-gradient(135deg,rgba(244,180,62,.28),rgba(244,180,62,.12));border-color:rgba(244,180,62,.5)}' +
    '@media(prefers-reduced-motion:reduce){.xfm-card,.xfm-scrim{transition-duration:.01s}.xfm-col{animation:none}.xfm-body>*,.xfm-list>*{transition-duration:.01s;transition-delay:0s!important}}';

  var st = document.createElement('style');
  st.textContent = CSS;
  (document.head || document.documentElement).appendChild(st);

  var panel, btn, lastFocus;

  /* pôsteres de filmes que a home já carregou */
  function collect() {
    var urls = [], seen = {};
    function add(u) { if (u && typeof u === 'string' && !seen[u]) { seen[u] = 1; urls.push(u); } }
    function eat(list) {
      if (!Array.isArray(list)) return;
      list.forEach(function (x) {
        if (!x) return;
        add(x.poster || x.poster_path);
        if (Array.isArray(x.items)) eat(x.items);
      });
    }
    var g = [];
    try { g.push(typeof launches !== 'undefined' ? launches : null); } catch (e) {}
    try { g.push(typeof top10 !== 'undefined' ? top10 : null); } catch (e) {}
    try { g.push(typeof homeSections !== 'undefined' ? homeSections : null); } catch (e) {}
    g.forEach(eat);
    if (urls.length < 8) {
      try { if (typeof heroes !== 'undefined') heroes.forEach(function (h) { add(h.mobile || h.bg); }); } catch (e) {}
    }
    for (var i = urls.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = urls[i]; urls[i] = urls[j]; urls[j] = t; }
    return urls.slice(0, 30);
  }

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  function build() {
    var urls = collect();
    var cols = 3;
    var colsHtml = '';
    for (var c = 0; c < cols; c++) {
      var mine = urls.filter(function (_, i) { return i % cols === c; });
      while (mine.length && mine.length < 5) mine = mine.concat(mine);
      var imgs = mine.concat(mine).map(function (u) { return '<img src="' + esc(u) + '" alt="" decoding="async">'; }).join('');
      colsHtml += '<div class="xfm-col">' + imgs + '</div>';
    }
    var socials = SOCIALS.filter(function (s) { return s.url; }).map(function (s, i) {
      return '<a class="xfm-soc" style="--i:' + (i + 1) + '" href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' +
        '<i style="background:' + COLORS[s.id] + '">' + ICONS[s.id] + '</i><span><b>' + esc(s.label) + '</b><small>' + esc(s.sub) + '</small></span>' + CHEV + '</a>';
    }).join('');
    panel = document.createElement('div');
    panel.className = 'xfm';
    panel.hidden = true;
    panel.innerHTML =
      '<div class="xfm-scrim"></div>' +
      '<div class="xfm-card" role="dialog" aria-modal="true" aria-label="Redes sociais">' +
        '<div class="xfm-bg" aria-hidden="true">' + colsHtml + '</div><div class="xfm-shade"></div>' +
        '<button type="button" class="xfm-x" aria-label="Fechar">' + CLOSE + '</button>' +
        '<div class="xfm-body">' +
          '<p class="xfm-kicker" style="--i:0">XCREENFLIX</p>' +
          '<h2 class="xfm-title" style="--i:1">Nossas redes sociais</h2>' +
          '<p class="xfm-sub" style="--i:2">Entre na comunidade e fique por dentro.</p>' +
          '<div class="xfm-list" style="--i:3"><div class="xfm-inst" style="--i:0" hidden></div>' + socials + '</div>' +
        '</div>' +
      '</div>';
    document.body.appendChild(panel);
    panel.querySelector('.xfm-x').addEventListener('click', close);
    panel.querySelector('.xfm-scrim').addEventListener('click', close);
  }

  function refreshInstall() {
    var slot = panel && panel.querySelector('.xfm-inst');
    if (!slot) return;
    var X = window.XFInstall;
    if (X && X.available()) {
      slot.hidden = false;
      slot.innerHTML = '<button type="button" class="xfm-soc gold"><i style="background:linear-gradient(135deg,#ffd670,#e09216);color:#16120a">' + DL + '</i>' +
        '<span><b>Instalar aplicativo</b><small>Abre como app, sem barra do navegador</small></span>' + CHEV + '</button>';
      slot.firstChild.addEventListener('click', function () {
        X.prompt().then(function (ok) { if (ok) close(); refreshInstall(); });
      });
    } else if (X && X.ios()) {
      slot.hidden = false;
      slot.innerHTML = '<div class="xfm-soc xfm-hint gold"><i style="background:linear-gradient(135deg,#ffd670,#e09216);color:#16120a">' + SHARE + '</i>' +
        '<span><b>Instalar no iPhone</b><small>Toque em Compartilhar e depois em “Adicionar à Tela de Início”</small></span></div>';
    } else {
      slot.hidden = true;
      slot.innerHTML = '';
    }
  }

  function place() {
    var card = panel.querySelector('.xfm-card');
    var r = btn.getBoundingClientRect();
    var right = Math.max(8, Math.round(window.innerWidth - r.right));
    card.style.top = Math.round(r.bottom + 10) + 'px';
    card.style.right = right + 'px';
    card.style.transformOrigin = 'calc(100% - ' + Math.round(r.width / 2) + 'px) 0';
  }

  function open() {
    if (!panel) build();
    lastFocus = document.activeElement;
    place();
    refreshInstall();
    panel.hidden = false;
    void panel.offsetWidth;
    panel.classList.add('open');
    btn.setAttribute('aria-expanded', 'true');
    setTimeout(function () { var x = panel.querySelector('.xfm-x'); if (x) x.focus({ preventScroll: true }); }, 300);
  }

  function close() {
    if (!panel || !panel.classList.contains('open')) return;
    panel.classList.remove('open');
    btn.setAttribute('aria-expanded', 'false');
    setTimeout(function () { if (!panel.classList.contains('open')) panel.hidden = true; }, 520);
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  }

  document.addEventListener('DOMContentLoaded', function () {
    btn = document.querySelector('#menuBtn');
    if (!btn) return;
    btn.addEventListener('click', function () {
      btn.classList.remove('go'); void btn.offsetWidth; btn.classList.add('go');
      setTimeout(function () { btn.classList.remove('go'); }, 650);
      open();
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
    window.addEventListener('xf-installable', function () { refreshInstall(); });
    window.addEventListener('xf-installed', function () { refreshInstall(); });
    window.addEventListener('resize', function () { if (panel && panel.classList.contains('open')) place(); });
  });
})();
