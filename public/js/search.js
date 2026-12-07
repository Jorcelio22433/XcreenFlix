/* XcreenFlix — pesquisa global (substitui a tela "Pesquisar").
   Abre por cima de qualquer página ao tocar em "Buscar título…", com animações suaves,
   esqueleto de carregamento, resultados com entrada em cascata e pôsteres no mesmo tamanho da lista. */
(function () {
  'use strict';
  if (window.__xfSearch) return;
  window.__xfSearch = true;

  var PATHS = { movie: 'filmes', series: 'series', anime: 'animes', dorama: 'doramas', novela: 'novelas' };
  var TYPE_KIND = { movie: 'movie', movies: 'movie', series: 'series', anime: 'anime', animes: 'anime', dorama: 'dorama', doramas: 'dorama', novela: 'novela', novelas: 'novela', tv: 'series' };
  var KINDS = [['all', 'Tudo'], ['movie', 'Filmes'], ['series', 'Séries'], ['anime', 'Animes'], ['dorama', 'Doramas'], ['novela', 'Novelas']];
  var KLBL = { all: 'Todos os tipos', movie: 'Filmes', series: 'Séries', anime: 'Animes', dorama: 'Doramas', novela: 'Novelas' };
  var KCOL = { movie: '#8fd16a', series: '#6db6e6', anime: '#e6c200', dorama: '#ff8fb1', novela: '#c79bff' };
  /* a grade mostra pôsteres de ~120px: nunca precisa de w780/original (o nav.js sobe imagens em Qualidade Alta/Máxima, mas deixa h632 em paz) */
  var TMDB_RE = /((?:https?:\/\/image\.tmdb\.org\/t\/p|\/img\/tmdb))\/(?:w\d+|h\d+|original)\//i;
  function thumb(u) { return String(u || '').replace(TMDB_RE, '$1/h632/'); }

  var st = { q: '', kind: 'all', page: 0, pages: 1, total: 0, items: [], loading: false, error: false, run: 0, ctl: null, open: false, drawn: 0, pg: 1, drawnPg: 0, chain: 0, per: 0, pending: '', sheet: false, cv: 0 };
  var PS = 18;
  var root, input, clearBtn, rbarEl, kindLbl, fbEl, fbDot, sheetEl, bodyEl, gridEl, statusEl, moreEl, idleEl, emptyEl, pgEl, obs;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function norm(x) {
    var kind = TYPE_KIND[x.kind] || TYPE_KIND[x.type] || 'movie';
    return Object.assign({}, x, {
      kind: kind, title: x.title || x.name || x.slug, poster: thumb(x.poster || x.poster_path || ''), year: x.year || '',
      url: '/detalhes.html?kind=' + (PATHS[kind] || 'filmes') + '&slug=' + encodeURIComponent(x.slug)
    });
  }
  function meta(x) { return typeof window.xfMeta === 'function' ? window.xfMeta(x) : '<div class="xf-meta"><span>' + esc(x.year) + '</span></div>'; }

  /* ---------- CSS ---------- */
  var CSS = [
    '.xfs{--xa:#1b1b20;--xb:#2b2b31;position:fixed;inset:0;z-index:9000;display:flex;flex-direction:column;visibility:hidden;pointer-events:none;transition:visibility 0s linear 0s}',
    ':root[data-theme=light] .xfs{--xa:#e6e8ec;--xb:#f6f7f9}',
    '.xfs.on{visibility:visible;pointer-events:auto;transition-delay:0s}',
    '.xfs-bg{position:absolute;inset:0;background:var(--bg,#0b0b0c);opacity:0;transition:opacity .3s}',
    '.xfs.on .xfs-bg{opacity:1}',
    '.xfs-sheet{position:relative;flex:1;display:flex;flex-direction:column;min-height:0;opacity:0;transform:translateY(-16px) scale(.985);transition:transform .3s cubic-bezier(.2,.9,.25,1), opacity .28s}',
    '.xfs.on .xfs-sheet{opacity:1;transform:none}',
    '.xfs-top{display:flex;align-items:center;gap:10px;padding:calc(12px + env(safe-area-inset-top,0px)) 12px 6px}',
    '.xfs-field{flex:1;min-width:0;display:flex;align-items:center;gap:10px;height:52px;padding:0 6px 0 16px;border-radius:999px;background:var(--s1,#141417);border:1px solid var(--gold,#f4b43e);color:var(--mut,#9a9aa2);box-shadow:0 1px 0 #ffffff1c inset,0 6px 16px -6px #000c,0 0 0 3px rgb(var(--gold-rgb,244 180 62)/0.15);transform:scaleX(.9);transform-origin:right center;transition:transform .3s cubic-bezier(.2,.9,.25,1)}',
    ':root[data-theme=light] .xfs-field{box-shadow:0 1px 0 #fff inset,0 6px 16px -6px #0004,0 0 0 3px rgb(var(--gold-rgb,244 180 62)/0.2)}',
    '.xfs.on .xfs-field{transform:none}',
    '.xfs-field svg{flex:none}',
    '.xfs-field input{flex:1;min-width:0;height:100%;border:0;outline:0;background:none;color:var(--text,#fff);font:600 16px var(--fb,system-ui,sans-serif)}',
    '.xfs-field input::placeholder{color:var(--mut,#9a9aa2);font-weight:500}',
    '.xfs-field input::-webkit-search-cancel-button{display:none}',
    '.xfs-x{flex:none;width:38px;height:38px;border:0;border-radius:50%;background:var(--s2,#1d1d21);color:var(--text,#fff);display:grid;place-items:center;cursor:pointer;animation:xfsPop 0.18s ease-out both}',
    '.xfs-x[hidden]{display:none}',
    '.xfs-cancel{flex:none;border:0;background:none;color:var(--gold,#f4b43e);font:800 14px var(--fb,system-ui,sans-serif);padding:10px 4px;cursor:pointer}',
    '.xfs-bar{height:3px;margin:6px 18px 0;border-radius:3px;overflow:hidden;opacity:0;transition:opacity .2s}',
    '.xfs.busy .xfs-bar{opacity:1}',
    '.xfs-bar:after{content:"";display:block;width:38%;height:100%;border-radius:3px;background:linear-gradient(90deg,transparent,var(--gold,#f4b43e),transparent);animation:xfsBar 1s ease-in-out infinite}',
    '.xfs-rbar{display:flex;align-items:center;gap:10px;padding:calc(10px + env(safe-area-inset-top,0px)) 14px 6px 10px}',
    '.xfs-bk{flex:none;display:grid;place-items:center;width:44px;height:44px;padding:0;border:0;border-radius:50%;background:none;color:var(--text,#fff);cursor:pointer;-webkit-tap-highlight-color:transparent;transition:background .2s,transform .15s}',
    '.xfs-bk:active{transform:scale(.92);background:var(--s2,#1d1d21)}',
    '.xfs.res .xfs-top{display:none}',
    '.xfs-rbar[hidden]{display:none}',
    '.xfs-rt{min-width:0;flex:1;animation:xfsFade .22s ease-out both}',
    '.xfs-rt b{display:block;font:800 23px/1.12 var(--fd,var(--fb,system-ui,sans-serif));letter-spacing:-.025em;color:var(--text,#fff)}',
    '.xfs-rt small{display:block;margin-top:4px;font:600 13px/1.2 var(--fb,system-ui,sans-serif);color:var(--mut,#9a9aa2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.xfs-fb{position:relative;flex:none;display:grid;place-items:center;width:48px;height:48px;padding:0;border-radius:16px;border:1px solid var(--line,#2a2a2f);background:var(--s1,#141417);color:var(--gold,#f4b43e);cursor:pointer;box-shadow:0 1px 0 #ffffff14 inset,0 6px 14px -8px #000c;transition:transform .15s,border-color .2s;-webkit-tap-highlight-color:transparent}',
    '.xfs-fb:active{transform:scale(.93)}',
    '.xfs-fb.has{border-color:var(--gold,#f4b43e)}',
    '.xfs-fb i{position:absolute;top:9px;right:9px;width:9px;height:9px;border-radius:50%;background:var(--gold,#f4b43e);box-shadow:0 0 0 2px var(--s1,#141417)}',
    '.xfs-fb i[hidden]{display:none}',
    ':root[data-theme=light] .xfs-fb{box-shadow:0 1px 0 #fff inset,0 4px 10px -6px #0004}',
    '.xfs-sh{position:absolute;inset:0;z-index:5;display:flex;align-items:flex-end;justify-content:center;visibility:hidden;pointer-events:none;transition:visibility 0s linear .28s}',
    '.xfs-sh.on{visibility:visible;pointer-events:auto;transition-delay:0s}',
    '.xfs-shbg{position:absolute;inset:0;background:rgba(4,4,6,.62);opacity:0;transition:opacity .26s}',
    ':root[data-theme=light] .xfs-shbg{background:rgba(20,22,28,.38)}',
    '.xfs-sh.on .xfs-shbg{opacity:1}',
    '.xfs-shc{position:relative;width:100%;max-width:520px;padding:10px 16px calc(18px + env(safe-area-inset-bottom,0px));border-radius:26px 26px 0 0;background:linear-gradient(180deg,var(--s1,#141417),var(--bg,#0b0b0c));border:1px solid var(--line,#2a2a2f);border-bottom:0;box-shadow:0 -18px 40px -16px #000c;transform:translateY(100%);transition:transform .3s cubic-bezier(.2,.9,.25,1)}',
    ':root[data-theme=light] .xfs-shc{background:var(--s1,#fff);box-shadow:0 -14px 34px -14px #0f172a52}',
    '.xfs-sh.on .xfs-shc{transform:none}',
    '.xfs-grab{display:block;width:40px;height:4px;margin:0 auto 12px;border-radius:4px;background:var(--line,#2a2a2f)}',
    '.xfs-sht{display:flex;align-items:center;justify-content:space-between;margin:0 4px 12px}',
    '.xfs-sht b{font:800 18px var(--fd,var(--fb,system-ui,sans-serif));letter-spacing:-.02em;color:var(--text,#fff)}',
    '.xfs-sht button{display:grid;place-items:center;width:34px;height:34px;padding:0;border-radius:50%;border:1px solid var(--line,#2a2a2f);background:var(--s2,#1d1d21);color:var(--mut,#9a9aa2);cursor:pointer}',
    '.xfs-opts{display:grid;gap:8px}',
    '.xfs-opt{display:flex;align-items:center;gap:12px;width:100%;height:54px;padding:0 16px;border-radius:16px;border:1px solid var(--line,#2a2a2f);background:var(--s2,#1d1d21);color:var(--text,#fff);font:700 15px var(--fb,system-ui,sans-serif);text-align:left;cursor:pointer;transition:transform .12s,border-color .2s,background .2s;-webkit-tap-highlight-color:transparent}',
    '.xfs-opt:active{transform:scale(.98)}',
    '.xfs-opt u{flex:none;width:10px;height:10px;border-radius:50%;background:var(--kc,var(--gold,#f4b43e));text-decoration:none}',
    '.xfs-opt span{flex:1}',
    '.xfs-opt svg{flex:none;width:19px;height:19px;opacity:0;fill:none;stroke:currentColor;stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round}',
    '.xfs-opt.active{border-color:var(--gold,#f4b43e);background:linear-gradient(100deg,rgb(var(--gold-rgb,244 180 62)/0.16),var(--s2,#1d1d21) 75%)}',
    '.xfs-opt.active svg{opacity:1;color:var(--gold,#f4b43e)}',
    'html.xfs-cover body>*:not(.xfs){visibility:hidden!important}',
    '.xfs-body{flex:1;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;padding:4px 8px calc(28px + env(safe-area-inset-bottom,0px))}',
    '.xfs-status{margin:8px 8px 14px;font:600 13px/1.3 var(--fb,system-ui,sans-serif);color:var(--mut,#9a9aa2);animation:xfsFade 0.18s ease-out both}',
    '.xfs-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px 9px}',
    '.xfs-card{display:block;min-width:0;color:inherit;text-decoration:none;animation:xfsIn 0.22s ease-out both;animation-delay:calc(var(--i,0)*28ms);-webkit-tap-highlight-color:transparent}',
    '.xfs-card:active .xfs-poster{transform:scale(.96)}',
    '.xfs-poster{display:block;width:100%;aspect-ratio:63/100;object-fit:cover;border-radius:12px;border:1px solid #ffffff14;background:var(--xa);box-shadow:0 6px 12px -8px #000c;transition:transform .2s}',
    ':root[data-theme=light] .xfs-poster{border-color:#0000000f;box-shadow:0 8px 18px -8px #0005}',
    '.xfs-info{padding:9px 2px 0}',
    '.xfs-title{font:700 13px/1.3 var(--fb,system-ui,sans-serif);color:var(--text,#fff);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.xfs .xf-meta{display:flex;align-items:center;flex-wrap:wrap;gap:1px 5px;margin-top:2px;font:600 11px/1.2 var(--fb,system-ui,sans-serif);color:var(--mut,#9a9aa2)}',
    '.xfs .xf-k-movie{color:#8fd16a}.xfs .xf-k-series{color:#6db6e6}.xfs .xf-k-anime{color:#e6c200}.xfs .xf-k-dorama{color:#ff8fb1}.xfs .xf-k-novela{color:#c79bff}',
    '.xfs .xf-sep{width:1px;height:10px;background:#8886;flex:none}',
    '.xfs .xf-a-dub{color:#8aa63a}.xfs .xf-a-dual{color:#f08a24}.xfs .xf-a-sub{color:#3fb0b0}.xfs .xf-yr{margin-left:auto;color:#d9a92f}',
    '.xfs-sk{pointer-events:none}',
    '.xfs-sk .xfs-poster,.xfs-sk i{position:relative;overflow:hidden;background:var(--xa);box-shadow:none}',
    '.xfs-sk .xfs-poster:after,.xfs-sk i:after{content:"";position:absolute;inset:0;background:linear-gradient(100deg,transparent 30%,var(--xb) 50%,transparent 70%);transform:translate3d(-100%,0,0);animation:xfsSw 1.2s linear infinite}',
    '.xfs-sk i{display:block;height:11px;border-radius:6px;margin-top:9px;width:86%}.xfs-sk i+i{width:58%;height:9px;margin-top:7px}',
    '.xfs-empty{display:flex;flex-direction:column;align-items:center;text-align:center;padding:56px 28px;color:var(--mut,#9a9aa2);animation:xfsFade 0.18s ease-out both}',
    '.xfs-empty svg{animation:none;color:var(--gold,#f4b43e);margin-bottom:14px}',
    '.xfs-empty b{display:block;margin-bottom:6px;font:800 17px var(--fd,var(--fb,system-ui,sans-serif));color:var(--text,#fff)}',
    '.xfs-more{display:block;width:calc(100% - 16px);height:48px;margin:20px 8px 0;border:1px solid var(--line,#2a2a2f);border-radius:999px;background:var(--s1,#141417);color:var(--text,#fff);font:800 13px var(--fb,system-ui,sans-serif);cursor:pointer}',
    '.xfs-more[hidden]{display:none}',
    '.xfs-pg{margin:22px 8px 0;padding:14px 14px 12px;border-radius:22px;border:1px solid var(--line,#2a2a2f);background:var(--s1,#141417);box-shadow:0 1px 0 #ffffff12 inset,0 10px 24px -14px #000c;animation:xfsIn 0.3s ease-out both}',
    '.xfs-pg[hidden]{display:none}',
    '.xfs-pt{display:flex;align-items:baseline;gap:10px}',
    '.xfs-pl{color:var(--mut,#9a9aa2);font:800 10.5px var(--fb,system-ui,sans-serif);letter-spacing:.1em;text-transform:uppercase}',
    '.xfs-pn{font:800 22px/1 var(--fd,var(--fb,system-ui,sans-serif));letter-spacing:-.02em;color:var(--text,#fff)}',
    '.xfs-pn i{margin-left:6px;font:700 13px var(--fb,system-ui,sans-serif);font-style:normal;letter-spacing:0;color:var(--mut,#9a9aa2)}',
    '.xfs-pr{margin-left:auto;color:var(--mut,#9a9aa2);font:700 11.5px var(--fb,system-ui,sans-serif)}',
    '.xfs-pk{height:4px;margin:12px 0 14px;border-radius:4px;background:var(--s2,#1d1d21);overflow:hidden}',
    '.xfs-pk i{display:block;height:100%;border-radius:4px;background:linear-gradient(90deg,var(--gold2,#ffd27a),var(--gold,#f4b43e));transition:width .4s cubic-bezier(.2,.9,.25,1)}',
    '.xfs-pb{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}',
    '.xfs-b{display:flex;align-items:center;justify-content:center;gap:8px;height:50px;padding:0;border-radius:16px;border:1px solid var(--line,#2a2a2f);background:var(--s2,#1d1d21);color:var(--text,#fff);font:800 14px var(--fb,system-ui,sans-serif);cursor:pointer;transition:transform .15s,border-color .2s,opacity .2s}',
    '.xfs-b svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}',
    '.xfs-b:not(:disabled):active{transform:scale(.96)}',
    '.xfs-b:disabled{opacity:.38;cursor:default}',
    '.xfs-b.nx{border-color:var(--gold2,#ffd27a);background:linear-gradient(180deg,var(--gold2,#ffd27a),var(--gold,#f4b43e) 58%,var(--gold-d,var(--gold,#f4b43e)));color:#1a1206;box-shadow:0 1px 0 #fff6 inset,0 8px 18px -8px rgb(var(--gold-rgb,244 180 62)/.55)}',
    '.xfs-b.nx:disabled{box-shadow:none}',
    '.xfs-sp{width:16px;height:16px;border-radius:50%;border:2.4px solid #1a120655;border-top-color:#1a1206;animation:xfsSpin .7s linear infinite}',
    'html.xfs-lock,html.xfs-lock body{overflow:hidden!important}',
    '@media(min-width:761px){.xfs-grid{grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:28px 18px}.xfs-top,.xfs-rbar,.xfs-body{max-width:1100px;width:100%;margin-left:auto;margin-right:auto}.xfs-body{padding-left:20px;padding-right:20px}}',
    '@media(max-width:340px){.xfs-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}',
    '@keyframes xfsIn{from{opacity:0;transform:translateY(8px)}}',
    '@keyframes xfsFade{from{opacity:0}}@keyframes xfsPop{from{opacity:0;transform:scale(.94)}}',
    '@keyframes xfsBar{0%{transform:translateX(-120%)}100%{transform:translateX(360%)}}',
    '@keyframes xfsSh{to{background-position:-200% 0}}',
    '@keyframes xfsSw{to{transform:translate3d(100%,0,0)}}',
    '@keyframes xfsSpin{to{transform:rotate(360deg)}}',
    '@keyframes xfsFloat{50%{transform:translateY(-8px) rotate(-6deg)}}',
    '.xfs-nf svg{overflow:visible}',
    '.xfs-nfl{transform-box:fill-box;transform-origin:50% 50%;animation:xfsNfSwing 3s ease-in-out infinite}',
    '.xfs-nfq{opacity:0;transform-box:fill-box;transform-origin:50% 100%;animation:xfsNfQ 3s ease-in-out infinite}',
    '.xfs-nfq.q2{animation-delay:1.2s}',
    '.xfs-nfd{animation:xfsNfP 2.4s ease-in-out infinite}.xfs-nfd.d2{animation-delay:.6s}.xfs-nfd.d3{animation-delay:1.2s}',
    '@keyframes xfsNfSwing{0%,100%{transform:translate(0,0) rotate(0)}25%{transform:translate(-9px,-4px) rotate(-8deg)}50%{transform:translate(8px,-7px) rotate(6deg)}75%{transform:translate(-4px,3px) rotate(-4deg)}}',
    '@keyframes xfsNfQ{0%{opacity:0;transform:translateY(8px) scale(.6)}30%,70%{opacity:1}100%{opacity:0;transform:translateY(-14px) scale(1)}}',
    '@keyframes xfsNfP{50%{opacity:.25}}',
    '.xfs-tips{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin-top:16px}.xfs-tips span{padding:7px 12px;border-radius:999px;border:1px solid var(--line,#2a2a2f);background:var(--s1,#141417);color:var(--mut,#9a9aa2);font:600 12.5px var(--fb,system-ui,sans-serif)}',
    '.xfs-nfb{margin-top:20px;padding:13px 24px;border-radius:999px;border:1px solid var(--line,#2a2a2f);background:var(--s1,#141417);color:var(--text,#fff);font:700 14px var(--fb,system-ui,sans-serif);cursor:pointer;transition:transform .15s}',
    '.xfs-nfb:active{transform:scale(.96)}',
    '@media(prefers-reduced-motion:reduce){.xfs *,.xfs{animation-duration:.01ms!important;transition-duration:.01ms!important}}',
    '@media(prefers-reduced-motion:reduce){.xfs .xfs-nfq{animation:none!important;opacity:.9}.xfs .xfs-nfl,.xfs .xfs-nfd{animation:none!important}}'
  ].join('\n');

  /* ---------- construção ---------- */
  function build() {
    if (root) return;
    var st0 = document.createElement('style'); st0.id = 'xfs-css'; st0.textContent = CSS; document.head.appendChild(st0);
    root = document.createElement('div'); root.className = 'xfs'; root.id = 'xfs'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'Pesquisar');
    root.innerHTML =
      '<div class="xfs-bg"></div><div class="xfs-sheet">' +
      '<div class="xfs-top"><label class="xfs-field"><svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4-4"/></svg>' +
      '<input id="xfsq" type="search" inputmode="search" placeholder="Buscar título…" aria-label="Buscar título" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search">' +
      '<button type="button" class="xfs-x" aria-label="Limpar" hidden><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></label>' +
      '<button type="button" class="xfs-cancel">Cancelar</button></div>' +
      '<div class="xfs-rbar" id="xfsRbar" hidden><button type="button" class="xfs-bk" aria-label="Voltar"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6"/></svg></button><div class="xfs-rt"><b>Resultados</b><small id="xfsKind">Todos os tipos</small></div>' +
      '<button type="button" class="xfs-fb" id="xfsFb" aria-haspopup="dialog" aria-label="Filtrar por tipo"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/></svg><i hidden></i></button></div>' +
      '<div class="xfs-bar" aria-hidden="true"></div>' +
      '<div class="xfs-body"><div id="xfsIdle"></div><div class="xfs-status" id="xfsStatus" hidden></div><div class="xfs-grid" id="xfsGrid"></div><div id="xfsEmpty"></div><button type="button" class="xfs-more" id="xfsMore" hidden>Carregar mais</button><nav class="xfs-pg" id="xfsPg" aria-label="Paginação" hidden></nav></div></div>' +
      '<div class="xfs-sh" id="xfsSh"><div class="xfs-shbg" data-close-sheet></div><div class="xfs-shc" role="dialog" aria-modal="true" aria-label="Filtrar por tipo"><span class="xfs-grab" aria-hidden="true"></span>' +
      '<div class="xfs-sht"><b>Filtrar por tipo</b><button type="button" data-close-sheet aria-label="Fechar"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>' +
      '<div class="xfs-opts">' + KINDS.map(function (k) { return '<button type="button" class="xfs-opt' + (k[0] === 'all' ? ' active' : '') + '" data-kind="' + k[0] + '" style="--kc:' + (KCOL[k[0]] || 'var(--gold,#f4b43e)') + '"><u></u><span>' + KLBL[k[0]] + '</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg></button>'; }).join('') + '</div></div></div>';
    document.body.appendChild(root);
    input = root.querySelector('#xfsq'); clearBtn = root.querySelector('.xfs-x'); rbarEl = root.querySelector('#xfsRbar'); kindLbl = root.querySelector('#xfsKind'); fbEl = root.querySelector('#xfsFb'); fbDot = fbEl.querySelector('i'); sheetEl = root.querySelector('#xfsSh'); bodyEl = root.querySelector('.xfs-body');
    gridEl = root.querySelector('#xfsGrid'); statusEl = root.querySelector('#xfsStatus'); moreEl = root.querySelector('#xfsMore'); idleEl = root.querySelector('#xfsIdle'); emptyEl = root.querySelector('#xfsEmpty'); pgEl = root.querySelector('#xfsPg');

    var timer = null;
    input.addEventListener('input', function () {
      clearBtn.hidden = !input.value; clearTimeout(timer); timer = setTimeout(startSearch, 320);
    });
    input.addEventListener('search', function () { if (input.value.trim()) { clearTimeout(timer); startSearch(); input.blur(); } });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); clearTimeout(timer); startSearch(); input.blur(); }
      else if (e.key === 'Escape') close();
    });
    clearBtn.addEventListener('click', function () { input.value = ''; clearBtn.hidden = true; clearTimeout(timer); input.focus(); startSearch(); });
    root.querySelector('.xfs-cancel').addEventListener('click', function () { close(); });
    root.addEventListener('keydown', function (e) { if (e.key !== 'Escape') return; if (st.sheet) { e.preventDefault(); e.stopPropagation(); closeSheet(); } else if (root.classList.contains('res')) { e.preventDefault(); e.stopPropagation(); close(); } }, true);
    moreEl.addEventListener('click', function () { st.chain = 0; loadMore(); });
    root.addEventListener('click', function (e) {
      if (e.target.closest('.xfs-bk')) { close(); return; }
      if (e.target.closest('#xfsFb')) { openSheet(); return; }
      if (e.target.closest('[data-close-sheet]')) { closeSheet(); return; }
      var op = e.target.closest('.xfs-opt');
      if (op) { applyKind(op.dataset.kind); closeSheet(); return; }
      if (e.target.closest('[data-retry]')) { emptyEl.innerHTML = ''; startSearch(); return; }
      if (e.target.closest('[data-clear]')) { st.run++; if (st.ctl) { try { st.ctl.abort(); } catch (x) {} } input.value = ''; clearBtn.hidden = true; renderIdle(); input.focus(); return; }
      var pb = e.target.closest('[data-pg]');
      if (pb) { if (!pb.disabled) goPage(st.pg + (pb.dataset.pg === 'next' ? 1 : -1)); return; }
      var a = e.target.closest('a.xfs-card');
      if (a) leave(a.href, e);
    });
  }

  /* ---------- filtro por tipo (folha inferior) ---------- */
  function setKindUI() {
    [].forEach.call(sheetEl.querySelectorAll('.xfs-opt'), function (o) { var on = o.dataset.kind === st.kind; o.classList.toggle('active', on); o.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    kindLbl.textContent = KLBL[st.kind] || KLBL.all;
    fbEl.classList.toggle('has', st.kind !== 'all'); fbDot.hidden = st.kind === 'all';
  }
  function applyKind(k) {
    if (!KLBL[k] || k === st.kind) return;
    st.kind = k; st.drawn = 0; st.pg = 1; st.drawnPg = 0; st.chain = 0; setKindUI(); redraw();
  }
  function openSheet() {
    if (st.sheet) return;
    st.sheet = true; history.pushState({ xfs: 1, sheet: 1 }, '');
    sheetEl.classList.add('on');
    setTimeout(function () { var a = sheetEl.querySelector('.xfs-opt.active'); if (st.sheet && a) { try { a.focus({ preventScroll: true }); } catch (e) {} } }, 300);
  }
  function closeSheetUI() {
    if (!st.sheet) return;
    st.sheet = false; sheetEl.classList.remove('on');
    try { fbEl.focus({ preventScroll: true }); } catch (e) {}
  }
  function closeSheet() { if (!st.sheet) return; if (history.state && history.state.sheet) history.back(); else closeSheetUI(); }

  window.addEventListener('error', function (e) {
    var img = e.target;
    if (!img || img.tagName !== 'IMG' || !root || !root.contains(img)) return;
    var src = img.getAttribute('src') || '';
    if (src.indexOf('/h632/') < 0 || img.dataset.xfH) return;
    img.dataset.xfH = '1'; e.stopPropagation(); img.src = src.replace('/h632/', '/w185/');
  }, true);

  /* ao abrir um título a pesquisa NÃO é fechada: guarda busca, filtro, página e rolagem para voltar exatamente aqui */
  var SKEY = 'xf-search-state';
  function saveState() {
    try { sessionStorage.setItem(SKEY, JSON.stringify({ q: st.q, kind: st.kind, pg: st.pg, sc: bodyEl ? bodyEl.scrollTop : 0, p: location.pathname + location.search, t: Date.now() })); } catch (e) {}
  }
  function leave(href, e) {
    if (!(history.state && history.state.xfs)) return;
    saveState(); /* a navegação segue normal: o histórico fica [página, pesquisa, título] e "voltar" cai na pesquisa */
  }
  /* voltou do título (página recarregada): reabre a pesquisa com os mesmos resultados */
  function restore() {
    var s = null; try { s = JSON.parse(sessionStorage.getItem(SKEY) || 'null'); } catch (e) {}
    if (!s || !s.q || !(history.state && history.state.xfs) || s.p !== location.pathname + location.search || Date.now() - s.t > 6 * 3600 * 1000) return false;
    if (history.state.sheet) { try { history.replaceState({ xfs: 1 }, ''); } catch (e) {} }
    build();
    st.open = true; root.classList.add('on'); document.documentElement.classList.add('xfs-lock'); cover();
    st.kind = KLBL[s.kind] ? s.kind : 'all';
    input.value = s.q; clearBtn.hidden = false;
    startSearch(s);
    return true;
  }
  function fill(rs, id, n) {
    if (visible().length >= rs.pg * PS || !hasMore() || n > 14) {
      setBusy(false); st.pg = Math.max(1, rs.pg); redraw();
      var go = function () { if (bodyEl) bodyEl.scrollTop = rs.sc || 0; };
      requestAnimationFrame(function () { go(); requestAnimationFrame(go); }); setTimeout(go, 250);
      return;
    }
    fetchPage(st.page + 1, id).then(function (ok) { if (ok === false) return; fill(rs, id, n + 1); })
      .catch(function () { if (id !== st.run) return; setBusy(false); redraw(true); });
  }

  /* ---------- esconder a página de trás enquanto pesquisa ----------
     visibility:hidden não mexe no layout (a rolagem da home continua igual ao fechar) e faz o navegador parar de pintar/animar a home
     por baixo da pesquisa, que era o que deixava a tela lenta. */
  function cover() { document.documentElement.classList.add('xfs-cover'); }
  function uncover() { clearTimeout(st.cv); document.documentElement.classList.remove('xfs-cover'); }

  /* ---------- abrir / fechar ---------- */
  function open(q) {
    build();
    if (window.xfWarmSearchToken) { try { window.xfWarmSearchToken(); } catch (e) {} }
    if (!st.open) {
      st.open = true; history.pushState({ xfs: 1 }, '');
      root.classList.add('on'); document.documentElement.classList.add('xfs-lock');
      clearTimeout(st.cv); st.cv = setTimeout(function () { if (st.open) cover(); }, 150);
    }
    if (typeof q === 'string') input.value = q;
    clearBtn.hidden = !input.value;
    if (input.value.trim()) startSearch(); else renderIdle();
    if (!input.value.trim()) { input.focus(); setTimeout(function () { if (st.open) input.focus(); }, 80); }
  }
  function hide() { try { sessionStorage.removeItem(SKEY); } catch (e) {} st.open = false; st.closing = false; clearTimeout(st.cv); st.sheet = false; if (sheetEl) sheetEl.classList.remove('on'); if (root) { root.classList.remove('on'); root.classList.remove('busy'); input.blur(); } document.documentElement.classList.remove('xfs-lock'); uncover(); if (st.ctl) { try { st.ctl.abort(); } catch (e) {} } }
  function close() { if (!st.open || st.closing) return; st.closing = true; if (history.state && history.state.xfs) history.back(); else hide(); }
  /* ESC com o foco fora da pesquisa (no modo resultados não há campo para receber a tecla) */
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape' || !st.open || !root || root.contains(e.target)) return;
    if (st.sheet) closeSheet(); else if (root.classList.contains('res')) close();
  });
  window.addEventListener('popstate', function () {
    if (st.sheet) { closeSheetUI(); return; }
    if (st.pending) { var h = st.pending; st.pending = ''; location.href = h; return; }
    if (st.open) hide();
  });
  window.addEventListener('pageshow', function (e) { if (e.persisted && st.open && !(history.state && history.state.xfs)) hide(); });

  /* ---------- dados ---------- */
  function setBusy(b) { st.loading = b; if (root) root.classList.toggle('busy', b); if (pgEl && !pgEl.hidden) paintPg(visible()); }
  function visible() { return st.items.filter(function (x) { return st.kind === 'all' || x.kind === st.kind; }); }
  function hasMore() { return st.page < st.pages; }

  function skeleton(n) { var o = ''; for (var i = 0; i < n; i++) o += '<div class="xfs-card xfs-sk" style="--i:' + (i % 9) + '"><div class="xfs-poster"></div><div class="xfs-info"><i></i><i></i></div></div>'; return o; }
  function card(x, i, eager) {
    return '<a class="xfs-card" style="--i:' + i + '" href="' + esc(x.url) + '">' +
      (x.poster ? '<img class="xfs-poster" loading="' + (eager === true ? 'eager' : 'lazy') + '" decoding="async" src="' + esc(x.poster) + '" alt="' + esc(x.title) + '" onerror="this.style.visibility=\'hidden\'">' : '<div class="xfs-poster"></div>') +
      '<div class="xfs-info"><div class="xfs-title">' + esc(x.title) + '</div>' + meta(x) + '</div></a>';
  }

  /* animação + textos: usado em "Nenhum resultado" e no erro de pesquisa */
  function nfHtml(kind, title, text, btn, attr, tips) {
    var mark = kind === 'err' ? '<path d="M52 38v16M52 63v.5" stroke-width="5"/>' : '<path d="M43 43l18 18M61 43L43 61" stroke-width="4"/>';
    return '<div class="xfs-empty xfs-nf" role="status">' +
      '<svg viewBox="0 0 120 120" width="112" height="112" fill="none" stroke="currentColor" stroke-linecap="round" aria-hidden="true">' +
      '<circle class="xfs-nfd d1" cx="20" cy="30" r="3" fill="currentColor" stroke="none"/><circle class="xfs-nfd d2" cx="102" cy="22" r="2.4" fill="currentColor" stroke="none"/><circle class="xfs-nfd d3" cx="106" cy="86" r="3" fill="currentColor" stroke="none"/>' +
      '<g class="xfs-nfl"><circle cx="52" cy="52" r="26" stroke-width="5"/><path d="M71 71l26 26" stroke-width="8"/>' + mark + '</g>' +
      '<text class="xfs-nfq q1" x="88" y="44" font-size="22" font-weight="800" fill="currentColor" stroke="none">?</text><text class="xfs-nfq q2" x="18" y="98" font-size="17" font-weight="800" fill="currentColor" stroke="none">?</text></svg>' +
      '<b>' + title + '</b>' + text +
      (tips ? '<div class="xfs-tips"><span>Use menos palavras</span><span>Tente o título original</span><span>Confira a ortografia</span></div>' : '') +
      '<button type="button" class="xfs-nfb" ' + attr + '>' + btn + '</button></div>';
  }
  function showFail() {
    gridEl.innerHTML = ''; statusEl.hidden = true; moreEl.hidden = true; pgEl.hidden = true;
    emptyEl.innerHTML = nfHtml('err', 'Não foi possível pesquisar', 'Verifique a conexão e tente de novo em instantes.', 'Tentar de novo', 'data-retry', false);
  }

  /* sem pesquisa a tela fica limpa: só aparecem resultados encontrados (nada de recentes nem "em alta") */
  function renderIdle() {
    st.q = ''; rbarEl.hidden = true; root.classList.remove('res'); st.items = []; st.drawn = 0; setBusy(false);
    gridEl.innerHTML = ''; idleEl.innerHTML = ''; statusEl.hidden = true; emptyEl.innerHTML = ''; moreEl.hidden = true; pgEl.hidden = true;
  }

  /* cache de páginas no aparelho (5 min): repetir a busca, voltar ou trocar o filtro não vai ao servidor de novo */
  var CACHE = {}, CKEYS = [], CTTL = 5 * 60 * 1000;
  function cget(k) { var e = CACHE[k]; return e && e.t > Date.now() ? e.d : null; }
  function cset(k, d) { if (!CACHE[k]) { CKEYS.push(k); if (CKEYS.length > 60) delete CACHE[CKEYS.shift()]; } CACHE[k] = { d: d, t: Date.now() + CTTL }; }
  function getData(page) {
    var key = st.q.toLowerCase() + '|' + page, hit = cget(key);
    if (hit) return Promise.resolve(hit);
    var ctl = ('AbortController' in window) ? new AbortController() : null; st.ctl = ctl;
    var timer = ctl ? setTimeout(function () { try { ctl.abort(); } catch (e) {} }, 20000) : 0;
    return fetch('/api/search?' + new URLSearchParams({ q: st.q, page: String(page) }), { headers: { Accept: 'application/json' }, signal: ctl ? ctl.signal : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) {
        if (r.status === 404 || /upstream_(?:3\d\d|400|404|410|422)\b|not_found/i.test(String(d.message || d.error || ''))) return { items: [], page: 1, total_pages: 1, total: 0 };
        if (!r.ok || !Array.isArray(d.items)) throw Error(d.message || d.error || 'HTTP ' + r.status); return d; }); })
      .then(function (d) { clearTimeout(timer); cset(key, d); return d; }, function (err) { clearTimeout(timer); throw err; });
  }
  function fetchPage(page, id) {
    return getData(page).then(function (d) {
      if (id !== st.run) return false;
      var got = Number(d.page || page);
      st.pages = Math.min(100, Math.max(1, Number(d.total_pages || 1))); st.total = Number(d.total || 0);
      st.per = Math.max(st.per, d.items.length);
      var seen = {}, added = 0; st.items.forEach(function (x) { seen[x.id != null ? x.id : x.kind + ':' + x.slug] = 1; });
      d.items.map(norm).forEach(function (x) { var k = x.id != null ? x.id : x.kind + ':' + x.slug; if (!seen[k]) { seen[k] = 1; st.items.push(x); added++; } });
      st.page = got;
      if (page > 1 && (!added || got < page)) st.pages = st.page; /* nada novo: acabaram os resultados */
      return true;
    });
  }

  function startSearch(rs) {
    if (rs && typeof rs !== 'object') rs = null;
    var term = input.value.trim();
    if (term && term === st.q && !st.error && (st.items.length || st.loading)) return; /* mesma busca: não repete */
    var id = ++st.run;
    if (st.ctl) { try { st.ctl.abort(); } catch (e) {} }
    if (!term) { renderIdle(); return; }
    st.q = term; rbarEl.hidden = false; root.classList.add('res'); setKindUI(); st.items = []; st.page = 0; st.pages = 1; st.total = 0; st.error = false; st.drawn = 0; st.pg = 1; st.drawnPg = 0; st.chain = 0; st.per = 0;
    idleEl.innerHTML = ''; emptyEl.innerHTML = ''; moreEl.hidden = true; pgEl.hidden = true;
    statusEl.hidden = false; statusEl.textContent = 'A pesquisar “' + term + '”…';
    gridEl.innerHTML = skeleton(9); setBusy(true);
    fetchPage(1, id).then(function (ok) { if (ok === false) return; if (rs && rs.pg > 1) { fill(rs, id, 0); return; } setBusy(false); redraw(true); if (rs) { var go = function () { bodyEl.scrollTop = rs.sc || 0; }; requestAnimationFrame(function () { go(); requestAnimationFrame(go); }); setTimeout(go, 250); } })
      .catch(function (e) { if (id !== st.run) return; setBusy(false); st.error = true; showFail(); });
  }

  function redraw(first) {
    var list = visible(), term = st.q;
    if (first) { st.pg = 1; st.drawnPg = 0; }
    emptyEl.innerHTML = '';
    if (!list.length) {
      if (hasMore() && st.items.length && st.chain < 8) { statusEl.hidden = false; statusEl.textContent = 'A procurar mais resultados…'; st.chain++; loadMore(); return; }
      gridEl.innerHTML = ''; st.drawn = 0; statusEl.hidden = true; moreEl.hidden = true; pgEl.hidden = true;
      emptyEl.innerHTML = nfHtml('nf', 'Nenhum resultado', 'Não encontramos “' + esc(term) + '”' + (st.kind !== 'all' ? ' nesta categoria' : '') + '.<br>Que tal tentar de outro jeito?', 'Buscar outro título', 'data-clear', true);
      return;
    }
    var maxPg = Math.max(1, Math.ceil(list.length / PS));
    if (!hasMore() && st.pg > maxPg) st.pg = maxPg;
    var start = (st.pg - 1) * PS, slice = list.slice(start, start + PS);
    if (st.drawnPg !== st.pg || first || st.drawn > slice.length) { gridEl.innerHTML = ''; st.drawn = 0; st.drawnPg = st.pg; bodyEl.scrollTop = 0; }
    if (!slice.length) {
      gridEl.innerHTML = skeleton(9); st.drawn = 0; statusEl.hidden = false; statusEl.textContent = 'Carregando mais resultados…'; moreEl.hidden = true; paintPg(list);
      autoMore();
      return;
    }
    if (st.drawn === 0) gridEl.innerHTML = '';
    var html = '';
    for (var i = st.drawn; i < slice.length; i++) html += card(slice[i], Math.min(i - st.drawn, 8), i < 9);
    gridEl.insertAdjacentHTML('beforeend', html); st.drawn = slice.length;
    var n = totalEst(list), plus = st.kind !== 'all' && hasMore();
    statusEl.hidden = false; statusEl.textContent = n.toLocaleString('pt-BR') + (n === 1 ? ' resultado' : ' resultados') + (plus ? '+' : '') + ' para “' + term + '”';
    moreEl.hidden = true;
    paintPg(list);
    if (slice.length < PS) autoMore();
  }
  function autoMore() {
    if (!hasMore()) return;
    if (st.chain < 8) { st.chain++; loadMore(); return; }
    if (!gridEl.querySelector('a.xfs-card')) gridEl.innerHTML = '';
    moreEl.hidden = false; moreEl.textContent = 'Carregar mais';
  }

  /* ---------- paginação (Voltar / Avançar) ---------- */
  var PG_PREV = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 6-6 6 6 6"/></svg>';
  var PG_NEXT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9.5 6 6 6-6 6"/></svg>';
  function paintPg(list) {
    if (!pgEl) return;
    var n = totalEst(list), plus = st.kind !== 'all' && hasMore();
    var pages = Math.max(1, Math.ceil(n / PS));
    if (!list.length || (pages < 2 && !plus)) { pgEl.hidden = true; return; }
    var busy = st.loading, canNext = st.pg * PS < list.length || hasMore();
    var from = (st.pg - 1) * PS + 1, to = Math.min(st.pg * PS, n);
    var pct = Math.max(3, Math.min(100, Math.round(st.pg / pages * 100)));
    pgEl.hidden = false;
    pgEl.innerHTML =
      '<div class="xfs-pt"><span class="xfs-pl">Página</span><b class="xfs-pn">' + st.pg + '<i>de ' + pages.toLocaleString('pt-BR') + (plus ? '+' : '') + '</i></b>' +
      (from <= to ? '<span class="xfs-pr">' + from + '–' + to + ' de ' + n.toLocaleString('pt-BR') + (plus ? '+' : '') + '</span>' : '') + '</div>' +
      '<div class="xfs-pk" aria-hidden="true"><i style="width:' + pct + '%"></i></div>' +
      '<div class="xfs-pb">' +
      '<button type="button" class="xfs-b pv" data-pg="prev"' + ((st.pg < 2 || busy) ? ' disabled' : '') + '>' + PG_PREV + 'Voltar</button>' +
      '<button type="button" class="xfs-b nx" data-pg="next"' + ((!canNext || busy) ? ' disabled' : '') + '>Avançar' + (busy && canNext ? '<span class="xfs-sp"></span>' : PG_NEXT) + '</button>' +
      '</div>';
  }
  function totalEst(list) {
    if (st.kind !== 'all' || !hasMore()) return list.length;
    var t = st.total || 0;
    if (st.per && hasMore()) t = Math.min(t, st.pages * st.per);
    return Math.max(t, list.length);
  }
  function goPage(n) {
    if (n < 1 || st.loading || !st.q) return;
    st.pg = n; st.chain = 0; redraw();
  }

  function loadMore() {
    if (!st.q || st.loading || !st.open) return;
    if (!hasMore() && !st.error) return;
    var id = st.run, next = st.error ? Math.max(1, st.page) : st.page + 1; st.error = false;
    setBusy(true); moreEl.textContent = 'Carregando…';
    fetchPage(next, id).then(function (ok) { if (ok === false) return; setBusy(false); redraw(); })
      .catch(function (e) { if (id !== st.run) return; setBusy(false); st.error = true; if (!gridEl.querySelector('a.xfs-card')) gridEl.innerHTML = ''; moreEl.hidden = false; moreEl.textContent = 'Não deu para carregar — tentar de novo'; });
  }

  /* ---------- gatilhos globais ---------- */
  var TRIG = 'form.search input, .top .search input, #search, [data-open-search] input';
  /* barras "Buscar título…": tocar só deixa digitar; a tela de pesquisa abre quando enviar (Enter / botão buscar) já com os resultados */
  function prepFields() {
    document.querySelectorAll('[data-open-search] input, .xf-sbar input, form.search input').forEach(function (i) {
      if (root && root.contains(i)) return;
      if (i.readOnly) i.readOnly = false;
      if (i.getAttribute('inputmode') === 'none') i.removeAttribute('inputmode');
      i.setAttribute('enterkeyhint', 'search');
      if (i.getAttribute('type') === 'search' && !i.hasAttribute('inputmode')) i.setAttribute('inputmode', 'search');
      i.setAttribute('autocomplete', 'off');
    });
  }
  function submitField(field) {
    var v = field.value || '';
    field.value = '';
    field.blur();
    open(v);
  }
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' || e.isComposing) return;
    var t = e.target;
    if (!t || t.tagName !== 'INPUT' || (root && root.contains(t))) return;
    if (!(t.matches && t.matches(TRIG)) || t.closest('form.search')) return;
    e.preventDefault(); e.stopImmediatePropagation();
    submitField(t);
  }, true);
  document.addEventListener('click', function (e) {
    if (root && root.contains(e.target)) return;
    var a = e.target.closest && e.target.closest('a[href*="pesquisa.html"], [data-open-search]');
    if (!a) return;
    var field = a.querySelector && a.querySelector('input');
    if (field && a.matches('[data-open-search]')) {
      /* barra com campo de texto: tocar só foca; tocar na lupa com texto digitado abre a pesquisa */
      if (e.target.closest('svg') && field.value.trim()) { e.preventDefault(); e.stopImmediatePropagation(); submitField(field); }
      return;
    }
    e.preventDefault(); e.stopImmediatePropagation();
    var q = ''; try { q = new URL(a.getAttribute('href') || '', location.href).searchParams.get('q') || ''; } catch (x) {}
    open(q);
  }, true);
  document.addEventListener('search', function (e) {
    var t = e.target;
    if (!t || t.tagName !== 'INPUT' || (root && root.contains(t))) return;
    if (!(t.matches && t.matches(TRIG)) || t.closest('form.search')) return;
    if (!(t.value || '').trim()) return;
    e.stopImmediatePropagation(); submitField(t);
  }, true);
  document.addEventListener('submit', function (e) {
    var f = e.target; if (!f || !f.matches || !f.matches('form.search')) return;
    e.preventDefault(); e.stopImmediatePropagation();
    var i = f.querySelector('input');
    if (i) submitField(i); else open('');
  }, true);

  function boot() {
    try { localStorage.removeItem('xf-recent-search'); } catch (e) {}
    if (restore()) return;
    var p = new URLSearchParams(location.search);
    if (p.has('buscar')) {
      var q = p.get('buscar') || ''; p.delete('buscar');
      var u = location.pathname + (p.toString() ? '?' + p.toString() : '') + location.hash;
      try { history.replaceState(null, '', u); } catch (e) {}
      open(q);
    }
  }
  window.xfOpenSearch = open;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { prepFields(); boot(); }); else { prepFields(); boot(); }
  window.addEventListener('load', prepFields);
})();
