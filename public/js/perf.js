/* XcreenFlix — desempenho. Só mexe na TELA DE INÍCIO; as outras telas ficam com todas as animações.
   - início: tira o blur pesado da rolagem e o brilho infinito dos números do Top 10
   - em todas: imagens decodificam fora da rolagem e o brilho do pôster para quando a imagem carrega
   - ?perf=lite liga o modo sem animações (só se você pedir) · ?perf=auto desliga */
(function () {
  'use strict';
  var d = document.documentElement, KEY = 'xf-perf', q = location.search;
  window.xfPerf = { mode: 'full' };

  function get() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }
  function put(m) { try { localStorage.setItem(KEY, JSON.stringify({ m: m, w: 'manual', t: Date.now() })); } catch (e) {} }
  function clear() { try { localStorage.removeItem(KEY); } catch (e) {} }

  /* versões anteriores ligavam o modo leve sozinho — isso foi removido; limpa o que ficou salvo */
  var saved = get();
  if (saved && saved.w !== 'manual') { clear(); saved = null; }
  var forced = (q.match(/[?&]perf=(lite|full|auto)\b/) || [])[1];
  if (forced === 'auto' || forced === 'full') { clear(); saved = null; }
  else if (forced === 'lite') { put('lite'); saved = get(); }
  if (saved && saved.m === 'lite') { d.classList.add('xf-lite'); window.xfPerf.mode = 'lite'; }

  var home = /^\/(index\.html)?$/.test(location.pathname);
  if (home) d.classList.add('xf-home');

  var CSS = '' +
    /* brilho do pôster: roda só enquanto a imagem não carregou */
    'html img.xf-ld{animation:none!important}' +
    'html .poster.xf-ld,html .ep-still.xf-ld,html .eplist-thumb.xf-ld,html .dt-poster.xf-ld,html .cast-photo.xf-ld,html .top10-item.xf-ld img,html .hero-thumb.xf-ld,html .hero-bg.xf-ld,html .hero-bg-m.xf-ld,html .xp.xf-ld,html .ex-spot .pz.xf-ld{animation:none!important}' +
    /* listas: itens fora da tela pausam as animações (brilhos infinitos) e voltam a rodar quando chegam perto. Classe própria (xf-away): 'xf-off' já esconde seções no styles.css/home-prefs.js */
    '.xf-away,.xf-away *,.xf-away *:before,.xf-away *:after{animation-play-state:paused!important}' +
    '.xf-swiped .rv-in{animation:none!important;opacity:1!important}' +
    /* celular: o blur do fundo repinta a cada rolagem sobre as listas; a barra já é ~85% opaca, então quase não muda o visual */
    '@media (hover:none),(pointer:coarse){html .nav,html .top,html .hero-meta span,html .btn-ghost,html .dt-btn-dark,html .rail-arrow,html .dt-chips .chip{-webkit-backdrop-filter:none!important;backdrop-filter:none!important}}' +
    /* tela de início (celular): sem blur na rolagem, brilho do Top 10 roda uma vez só */
    '@media (hover:none),(pointer:coarse){' +
      'html.xf-home .nav,html.xf-home .top,html.xf-home .hero-meta span,html.xf-home .btn-ghost,html.xf-home .rail-arrow,html.xf-home .cw-x,html.xf-home .dt-chips .chip,html.xf-home #inicio .hero-bg-m:before{-webkit-backdrop-filter:none!important;backdrop-filter:none!important}' +
      'html.xf-home .top10-item.rv-in:nth-child(-n+3) .top10-num{animation:numPop .3s ease-out both!important}' +
      'html.xf-home .top10-num{filter:none!important}' +
      'html.xf-home .rv-in{animation-delay:0ms!important}' +
    '}' +
    /* modo sem animações — só manual */
    'html.xf-lite *,html.xf-lite *:before,html.xf-lite *:after{animation-duration:.001ms!important;animation-delay:0s!important;animation-iteration-count:1!important;transition-duration:.001ms!important;transition-delay:0s!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important}' +
    'html.xf-lite .sk-b{animation-name:sh!important;animation-duration:1.3s!important;animation-iteration-count:infinite!important}' +
    'html.xf-lite .xs .xb{animation-name:xfsh!important;animation-duration:1.3s!important;animation-iteration-count:infinite!important}';
  try {
    var st = document.createElement('style'); st.id = 'xf-perf-css'; st.textContent = CSS;
    (document.head || d).appendChild(st);
  } catch (e) {}

  /* imagens: decodificar fora da rolagem + parar o shimmer quando a imagem carrega */
  var HOLD = '.poster,.ep-still,.eplist-thumb,.dt-poster,.cast-photo,.top10-item,.hero-thumb,.hero-bg,.hero-bg-m,.xp,.ex-spot .pz';
  function stopped(t) {
    t.classList.add('xf-ld');
    var p = t.parentElement;
    if (p && p.closest) { var c = p.closest(HOLD); if (c) c.classList.add('xf-ld'); }
  }
  function ld(e) { var t = e.target; if (t && t.tagName === 'IMG') stopped(t); }
  document.addEventListener('load', ld, true); document.addEventListener('error', ld, true);
  var LIST = '.xc,.fav-card,.card,.catalog-card,.ep-card,.eplist-row,.ep-row,.top10-item,.cast-card,.genre,.mood,.hero-thumb,.sk-card';
  var vio = window.IntersectionObserver ? new IntersectionObserver(function (es) {
    for (var i = 0; i < es.length; i++) es[i].target.classList.toggle('xf-away', !es[i].isIntersecting);
  }, { rootMargin: '300px' }) : null;
  function track(n) {
    if (!vio) return;
    var l = [];
    if (n.matches && n.matches(LIST)) l.push(n);
    if (n.querySelectorAll) l = l.concat([].slice.call(n.querySelectorAll(LIST)));
    for (var i = 0; i < l.length; i++) if (!l[i].__xo) { l[i].__xo = 1; vio.observe(l[i]); }
  }
  function fix(n) {
    if (!n || n.nodeType !== 1) return;
    track(n);
    var l = n.tagName === 'IMG' ? [n] : (n.querySelectorAll ? n.querySelectorAll('img') : []);
    for (var i = 0; i < l.length; i++) {
      if (!l[i].getAttribute('decoding')) l[i].decoding = 'async';
      if (l[i].complete && l[i].naturalWidth) stopped(l[i]);
    }
  }
  /* deslizar uma lista na horizontal: a entrada em cascata (com atraso) só roda na 1ª vez que a lista aparece.
     Quando a pessoa realmente desliza a lista (toque/mouse recente + rolagem de verdade), os cards da lista já ficam
     prontos — sem esperar animação enquanto o dedo se move. Ajustes automáticos de snap no carregamento não contam. */
  var lastInput = 0;
  function touched() { lastInput = Date.now(); }
  ['touchstart', 'pointerdown', 'wheel', 'keydown'].forEach(function (n) { document.addEventListener(n, touched, { capture: true, passive: true }); });
  document.addEventListener('scroll', function (e) {
    var t = e.target;
    if (!t || t.nodeType !== 1 || t.__xs || t.scrollLeft < 8 || Date.now() - lastInput > 4000) return;
    t.__xs = 1; t.classList.add('xf-swiped');
    var l = t.querySelectorAll('.rv:not(.rv-in)');
    for (var i = 0; i < l.length; i++) l[i].classList.add('rv-in');
  }, { capture: true, passive: true });
  var pending = [], scheduled = false;
  function flush() {
    scheduled = false;
    var list = pending; pending = [];
    for (var i = 0; i < list.length; i++) if (list[i].isConnected) fix(list[i]);
  }
  function queue(n) {
    if (!n || n.nodeType !== 1) return;
    pending.push(n);
    if (scheduled) return;
    scheduled = true;
    (window.requestAnimationFrame || function (f) { setTimeout(f, 16); })(flush);
  }
  function watch() {
    if (!window.MutationObserver || !document.body) return;
    fix(document.body);
    new MutationObserver(function (ms) {
      for (var i = 0; i < ms.length; i++) for (var j = 0; j < ms[i].addedNodes.length; j++) queue(ms[i].addedNodes[j]);
    }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.body) watch(); else document.addEventListener('DOMContentLoaded', watch);
})();
