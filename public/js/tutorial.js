(function () {
  'use strict';

  if (window.XFTour) return;

  var HOME_KEY = 'xf:tour:v2';
  var MOVIE_KEY = 'xf:tour:details:movie:v1';
  var SERIES_KEY = 'xf:tour:details:series:v1';
  var EXPLORE_KEY = 'xf:tour:explore:v1';
  var HOME_STEPS = [
    { sel: '#setBtn', title: 'Personalize o app', text: 'Toque na engrenagem para mudar tema, fonte, qualidade e notificações.', place: 'below' },
    { sel: '#search', title: 'Encontre seu título', text: 'Pesquise por filmes, séries, animes, doramas e novelas.', place: 'below' },
    { sel: '#ultimos-episodios .neweps-head', title: 'Novos episódios', text: 'Toque em um episódio para abrir e continuar a sua série.', place: 'below', scroll: true },
    { sel: '.bottom-nav', title: 'Tudo em um só lugar', text: 'Use o menu abaixo para Jogos, Gêneros, Favoritos e sua Conta.', place: 'above' }
  ];
  var MOVIE_STEPS = [
    { sels: ['#favBtn', '.dt-fav'], title: 'Salve nos favoritos', text: 'Toque no coração para guardar este filme e encontrar depois.', place: 'below' },
    { sels: ['#shareBtn', '.dt-share'], title: 'Compartilhe', text: 'Envie este filme para quem também vai gostar.', place: 'below' },
    { sel: '#watchBtn', title: 'Assistir agora', text: 'Toque aqui para abrir o player e começar o filme.', place: 'below', scroll: true },
    { sel: '#downloadBtn', title: 'Baixar o filme', text: 'Toque em Baixar para assistir sem internet.', place: 'below', scroll: true },
    { sel: '#castRow', title: 'Elenco', text: 'Veja quem participa do filme e toque em uma pessoa para saber mais.', place: 'below', scroll: true }
  ];
  var SERIES_STEPS = [
    { sels: ['#favBtn', '.dt-fav'], title: 'Salve nos favoritos', text: 'Toque no coração para guardar esta série e encontrar depois.', place: 'below' },
    { sels: ['#shareBtn', '.dt-share'], title: 'Compartilhe', text: 'Envie esta série para quem também vai gostar.', place: 'below' },
    { sel: '#seasonsBtn', title: 'Escolha a temporada', text: 'Toque em Ver temporadas para escolher a temporada.', place: 'below', scroll: true },
    { sel: '#episodesSection .ep-row', title: 'Escolha o episódio', text: 'Toque no episódio para assistir; use os botões para baixar ou ver a sinopse.', place: 'below', scroll: true },
    { sel: '#castRow', title: 'Elenco', text: 'Veja quem participa da série e toque em uma pessoa para saber mais.', place: 'below', scroll: true }
  ];
  var EXPLORE_STEPS = [
    { sel: '.ex-search', title: 'Busque por título', text: 'Toque aqui para procurar filmes, séries, animes e muito mais.', place: 'below' },
    { sel: '#openFilters', title: 'Use os filtros', text: 'Filtre por gênero, ano, áudio e ordem para achar o que quer.', place: 'below' },
    { sel: '#tabs', title: 'Escolha a categoria', text: 'Alterne entre filmes, séries, animes, doramas e novelas.', place: 'below' }
  ];

  var CSS = '' +
    'html.xft-open,html.xft-open body{overflow:hidden}' +
    '.xft{position:fixed;inset:0;z-index:600;font-family:var(--fb,system-ui,sans-serif);color:var(--text,#f5f5f7);--xft-dim:rgba(4,4,6,.78)}' +
    ':root[data-theme=light] .xft{--xft-dim:rgba(15,23,42,.6)}' +
    '.xft[hidden]{display:none}' +
    /* spotlight: anel dourado que pulsa e desliza de um passo para o outro */
    '.xft-hole{position:fixed;pointer-events:none;border-radius:16px;box-shadow:0 0 0 9999px var(--xft-dim),0 0 0 2px var(--gold,#f4b43e),0 0 22px rgb(var(--gold-rgb,244 180 62)/.4);animation:xftRing 2s ease-in-out infinite}' +
    '.xft-hole.mv{transition:left .38s cubic-bezier(.3,.9,.3,1),top .38s cubic-bezier(.3,.9,.3,1),width .38s cubic-bezier(.3,.9,.3,1),height .38s cubic-bezier(.3,.9,.3,1)}' +
    '.xft-arrow{position:fixed;z-index:2;width:0;height:0;pointer-events:none;filter:drop-shadow(0 2px 4px rgba(0,0,0,.6))}' +
    '.xft-arrow.up{border-left:9px solid transparent;border-right:9px solid transparent;border-bottom:12px solid var(--gold,#f4b43e);animation:xftBobUp 1.3s ease-in-out infinite}' +
    '.xft-arrow.down{border-left:9px solid transparent;border-right:9px solid transparent;border-top:12px solid var(--gold,#f4b43e);animation:xftBobDown 1.3s ease-in-out infinite}' +
    /* card */
    '.xft-card{position:fixed;z-index:3;width:min(340px,calc(100vw - 24px));max-height:calc(100vh - 24px);overflow:hidden;padding:16px 16px 14px;border-radius:22px;background:linear-gradient(165deg,rgb(var(--gold-rgb,244 180 62)/.1),transparent 55%),var(--s1,#141417);border:1px solid rgb(var(--gold-rgb,244 180 62)/.34);box-shadow:var(--e3,0 30px 70px -12px rgba(0,0,0,.9)),0 14px 36px -18px rgb(var(--gold-rgb,244 180 62)/.5);outline:none}' +
    '.xft-card:before{content:"";position:absolute;left:0;right:0;top:0;height:3px;background:linear-gradient(90deg,var(--gold-d,#b77b1c),var(--gold,#f4b43e),#ffe2a1);transform-origin:left;transform:scaleX(0)}' +
    '.xft-card.in{animation:xftPop .5s cubic-bezier(.2,1.1,.3,1) both}' +
    '.xft-card.in:before{animation:xftBar .7s .1s cubic-bezier(.2,.8,.2,1) forwards}' +
    '.xft-card.in .xft-top{animation:xftUp .4s .05s both}' +
    '.xft-card.in .xft-title{animation:xftUp .42s .12s both}' +
    '.xft-card.in .xft-text{animation:xftUp .44s .2s both}' +
    '.xft-card.in .xft-acts{animation:xftUp .44s .28s both}' +
    '.xft-top{display:flex;align-items:center;gap:9px;margin-bottom:11px}' +
    '.xft-count{display:grid;place-items:center;flex:none;width:24px;height:24px;border-radius:8px;background:var(--gold,#f4b43e);color:#16120a;font:800 12px var(--fd,system-ui,sans-serif)}' +
    '.xft-kicker{font:800 10.5px var(--fd,system-ui,sans-serif);letter-spacing:.18em;color:var(--gold,#f4b43e)}' +
    ':root[data-theme=light] .xft-kicker{color:#a8690a}' +
    '.xft-x{margin-left:auto;display:grid;place-items:center;width:28px;height:28px;padding:0;border-radius:50%;border:1px solid var(--line,rgba(255,255,255,.14));background:var(--s2,rgba(255,255,255,.05));color:var(--text,#fff);font:400 19px/1 system-ui,sans-serif;cursor:pointer}' +
    '.xft-title{margin:0;font:800 19px/1.2 var(--fd,system-ui,sans-serif);letter-spacing:-.02em;color:var(--text,#fff)}' +
    '.xft-text{margin:6px 0 0;color:var(--mut,rgba(245,245,247,.76));font-size:13px;line-height:1.55}' +
    '.xft-acts{display:flex;align-items:center;gap:6px;margin-top:16px}' +
    '.xft-prog{display:flex;align-items:center;gap:5px;margin-right:auto}' +
    '.xft-prog i{display:block;width:6px;height:6px;border-radius:999px;background:rgb(128 134 150/.38);transition:width .3s,background .3s}' +
    '.xft-prog i.on{width:20px;background:var(--gold,#f4b43e)}' +
    '.xft-prog i.past{background:rgb(var(--gold-rgb,244 180 62)/.55)}' +
    '.xft-skip{border:0;background:none;color:var(--mut,rgba(245,245,247,.68));font:700 12.5px var(--fb,system-ui,sans-serif);padding:8px 10px;cursor:pointer}' +
    '.xft-next{border:0;border-radius:999px;background:var(--gold,#f4b43e);color:#16120a;font:800 12.5px var(--fb,system-ui,sans-serif);padding:10px 16px;cursor:pointer;box-shadow:0 4px 0 var(--gold-d,#b77b1c),0 10px 20px -8px rgb(var(--gold-rgb,244 180 62)/.7)}' +
    '.xft-next:after{content:"\\2192";margin-left:7px;display:inline-block;transition:transform .2s}' +
    '.xft-next.done:after{content:"\\2713"}' +
    '.xft-next:hover:after{transform:translateX(2px)}' +
    '.xft-x:active,.xft-skip:active,.xft-next:active{transform:scale(.96)}' +
    '@keyframes xftPop{0%{opacity:0;transform:translateY(16px) scale(.92)}60%{opacity:1;transform:translateY(-3px) scale(1.012)}100%{opacity:1;transform:none}}' +
    '@keyframes xftUp{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}' +
    '@keyframes xftBar{to{transform:scaleX(1)}}' +
    '@keyframes xftRing{0%,100%{box-shadow:0 0 0 9999px var(--xft-dim),0 0 0 2px var(--gold,#f4b43e),0 0 22px rgb(var(--gold-rgb,244 180 62)/.4)}50%{box-shadow:0 0 0 9999px var(--xft-dim),0 0 0 5px rgb(var(--gold-rgb,244 180 62)/.55),0 0 36px rgb(var(--gold-rgb,244 180 62)/.65)}}' +
    '@keyframes xftBobUp{50%{transform:translateY(-3px)}}' +
    '@keyframes xftBobDown{50%{transform:translateY(3px)}}' +
    '@media(prefers-reduced-motion:reduce){.xft-hole,.xft-arrow,.xft-card.in,.xft-card.in *,.xft-card.in:before{animation:none!important}.xft-card:before{transform:none}.xft-hole.mv{transition:none}}';

  var root, hole, arrow, card, title, text, count, nextBtn, skipBtn, xBtn, prog;
  var needAnim = false;
  var steps = [];
  var idx = 0;
  var open = false;
  var lastFocus = null;
  var hideTimer = null;
  var scrollTimer = null;
  var scrollPending = false;
  var currentKey = HOME_KEY;

  function pageName() {
    var p = location.pathname;
    if (/\/detalhes(?:\.html)?\/?$/.test(p)) return 'details';
    if (/\/explorar(?:\.html)?\/?$/.test(p)) return 'explore';
    if (document.querySelector('#detail') || document.querySelector('.dt-body')) return 'details';
    if (document.querySelector('.ex-w') || document.querySelector('.ex-search')) return 'explore';
    return 'home';
  }

  function isDetails() {
    return pageName() === 'details';
  }

  function isSeries() {
    return !!document.querySelector('#seasonsBtn');
  }

  function pageSteps() {
    var p = pageName();
    if (p === 'details') {
      var list = isSeries() ? SERIES_STEPS : MOVIE_STEPS;
      if (available(list).length) return list;
      if (document.querySelector('.dt-body')) {
        return [{ sel: '.dt-body', title: 'Dica rápida', text: 'Use os botões para favoritar, compartilhar, assistir, baixar e ver o elenco.', place: 'below' }];
      }
      return list;
    }
    if (p === 'explore') return EXPLORE_STEPS;
    return HOME_STEPS;
  }

  function pageKey() {
    var p = pageName();
    if (p === 'details') return isSeries() ? SERIES_KEY : MOVIE_KEY;
    if (p === 'explore') return EXPLORE_KEY;
    return HOME_KEY;
  }

  function visible(el) {
    if (!el) return false;
    var r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    var st = window.getComputedStyle ? getComputedStyle(el) : null;
    return !st || (st.display !== 'none' && st.visibility !== 'hidden');
  }

  function targetFor(s) {
    var list = s.sels || [s.sel];
    for (var i = 0; i < list.length; i++) {
      var el = document.querySelector(list[i]);
      if (visible(el)) return el;
    }
    return null;
  }

  function readyForTour() {
    if (pageName() === 'details') {
      var detail = document.querySelector('#detail');
      if (!detail || detail.hidden || !detail.querySelector('.dt-body')) return false;
    }
    return available(pageSteps()).length > 0;
  }

  function waitForTargets(cb, limit) {
    var tries = 0;
    var max = limit || 150;
    (function tick() {
      if (readyForTour()) {
        cb();
        return;
      }
      if (++tries >= max) return;
      setTimeout(tick, 200);
    })();
  }

  function build() {
    var style = document.createElement('style');
    style.id = 'xft-css';
    style.textContent = CSS;
    (document.head || document.documentElement).appendChild(style);

    root = document.createElement('div');
    root.className = 'xft';
    root.hidden = true;
    root.innerHTML =
      '<div class="xft-hole"></div>' +
      '<div class="xft-arrow"></div>' +
      '<div class="xft-card" role="dialog" aria-modal="true" aria-label="Como usar o app">' +
        '<div class="xft-top"><span class="xft-count"></span><span class="xft-kicker">DICA</span><button type="button" class="xft-x" aria-label="Fechar">×</button></div>' +
        '<h2 class="xft-title"></h2>' +
        '<p class="xft-text"></p>' +
        '<div class="xft-acts"><div class="xft-prog" aria-hidden="true"></div><button type="button" class="xft-skip">Pular</button><button type="button" class="xft-next">Próximo</button></div>' +
      '</div>';
    document.body.appendChild(root);

    hole = root.querySelector('.xft-hole');
    arrow = root.querySelector('.xft-arrow');
    card = root.querySelector('.xft-card');
    title = root.querySelector('.xft-title');
    text = root.querySelector('.xft-text');
    count = root.querySelector('.xft-count');
    nextBtn = root.querySelector('.xft-next');
    skipBtn = root.querySelector('.xft-skip');
    xBtn = root.querySelector('.xft-x');
    prog = root.querySelector('.xft-prog');
    card.style.visibility = 'hidden';

    root.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('.xft-card')) return;
      next();
    });
    nextBtn.addEventListener('click', next);
    skipBtn.addEventListener('click', finish);
    xBtn.addEventListener('click', finish);
  }

  function available(list) {
    return (list || pageSteps()).filter(function (s) {
      return !!targetFor(s);
    });
  }

  function bringIntoView(el, done) {
    var wasLocked = document.documentElement.classList.contains('xft-open');
    if (wasLocked) document.documentElement.classList.remove('xft-open');
    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    try {
      el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
    } catch (err) {
      try { el.scrollIntoView(); } catch (e) {}
    }
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(function () {
      if (wasLocked && open) document.documentElement.classList.add('xft-open');
      done();
    }, reduce ? 40 : 430);
  }

  function show(i) {
    idx = i;
    var s = steps[i];
    var el = targetFor(s);
    if (!el) {
      if (i < steps.length - 1) show(i + 1);
      else finish();
      return;
    }
    title.textContent = s.title;
    text.textContent = s.text;
    count.textContent = String(i + 1);
    count.setAttribute('aria-label', 'Passo ' + (i + 1) + ' de ' + steps.length);
    var last = i === steps.length - 1;
    nextBtn.textContent = last ? 'Entendi' : 'Próximo';
    nextBtn.classList.toggle('done', last);
    prog.innerHTML = '';
    for (var k = 0; k < steps.length; k++) {
      var d = document.createElement('i');
      d.className = k === i ? 'on' : k < i ? 'past' : '';
      prog.appendChild(d);
    }
    needAnim = true;
    scrollPending = false;
    card.style.visibility = 'hidden';
    var r = el.getBoundingClientRect();
    if (s.scroll || r.top < 8 || r.bottom > window.innerHeight - 8) {
      scrollPending = true;
      bringIntoView(el, function () {
        scrollPending = false;
        if (!open || steps[idx] !== s) return;
        place();
      });
    } else {
      requestAnimationFrame(place);
    }
  }

  function clamp(n, min, max) {
    return Math.max(min, Math.min(n, max));
  }

  function place() {
    if (!open || scrollPending) return;
    var s = steps[idx];
    var el = targetFor(s);
    if (!el) return;

    var r = el.getBoundingClientRect();
    var pad = 7;
    var left = Math.max(0, r.left - pad);
    var top = Math.max(0, r.top - pad);
    var right = Math.min(window.innerWidth, r.right + pad);
    var bottom = Math.min(window.innerHeight, r.bottom + pad);
    hole.style.left = Math.round(left) + 'px';
    hole.style.top = Math.round(top) + 'px';
    hole.style.width = Math.max(0, Math.round(right - left)) + 'px';
    hole.style.height = Math.max(0, Math.round(bottom - top)) + 'px';

    var cw = card.offsetWidth || 320;
    var ch = card.offsetHeight || 160;
    var gap = 16;
    var arrowH = 12;
    var below = s.place !== 'above';
    var cardTop = below ? r.bottom + gap + arrowH : r.top - ch - gap - arrowH;

    if (below && cardTop + ch > window.innerHeight - 12) {
      below = false;
      cardTop = r.top - ch - gap - arrowH;
    }
    if (!below && cardTop < 12) {
      below = true;
      cardTop = r.bottom + gap + arrowH;
    }

    cardTop = clamp(cardTop, 12, Math.max(12, window.innerHeight - ch - 12));
    var cardLeft = clamp(r.left + r.width / 2 - cw / 2, 12, Math.max(12, window.innerWidth - cw - 12));
    card.style.left = Math.round(cardLeft) + 'px';
    card.style.top = Math.round(cardTop) + 'px';
    card.style.visibility = 'visible';
    if (needAnim) {
      needAnim = false;
      card.classList.remove('in');
      void card.offsetWidth;
      card.classList.add('in');
    }
    if (!hole.classList.contains('mv')) requestAnimationFrame(function () { hole.classList.add('mv'); });

    var targetX = r.left + r.width / 2;
    var arrowX = clamp(targetX, cardLeft + 18, cardLeft + cw - 18);
    arrow.style.left = Math.round(arrowX - 9) + 'px';
    if (cardTop > r.bottom) {
      arrow.className = 'xft-arrow up';
      arrow.style.top = Math.round(cardTop - arrowH + 1) + 'px';
    } else {
      arrow.className = 'xft-arrow down';
      arrow.style.top = Math.round(cardTop + ch - 1) + 'px';
    }
  }

  function reflow() {
    setTimeout(place, 80);
  }

  function onKey(e) {
    if (!open) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      finish();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      next();
    }
  }

  function start(force) {
    if (open) return;
    if (!root) build();
    currentKey = pageKey();
    steps = available(pageSteps());
    if (!steps.length) return;
    open = true;
    idx = 0;
    scrollPending = false;
    lastFocus = document.activeElement;
    card.style.visibility = 'hidden';
    card.classList.remove('in');
    hole.classList.remove('mv');
    document.documentElement.classList.add('xft-open');
    root.hidden = false;
    void root.offsetWidth;
    root.classList.add('open');
    show(0);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', reflow);
    window.addEventListener('orientationchange', reflow);
    window.addEventListener('scroll', place, true);
    setTimeout(function () { nextBtn.focus({ preventScroll: true }); }, 60);
    if (force) {
      try {
        var u = new URL(location.href);
        if (u.searchParams.has('tour')) {
          u.searchParams.delete('tour');
          history.replaceState(null, '', u.pathname + (u.search ? u.search : '') + u.hash);
        }
      } catch (err) {}
    }
  }

  function close() {
    if (!open) return;
    open = false;
    root.classList.remove('open');
    document.documentElement.classList.remove('xft-open');
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', reflow);
    window.removeEventListener('orientationchange', reflow);
    window.removeEventListener('scroll', place, true);
    scrollPending = false;
    clearTimeout(scrollTimer);
    if (lastFocus && lastFocus.focus) {
      try { lastFocus.focus({ preventScroll: true }); } catch (err) { try { lastFocus.focus(); } catch (e) {} }
    }
    clearTimeout(hideTimer);
    hideTimer = setTimeout(function () {
      if (!open) root.hidden = true;
    }, 180);
  }

  function next() {
    if (!open) return;
    if (idx >= steps.length - 1) finish();
    else show(idx + 1);
  }

  function finish() {
    try { localStorage.setItem(currentKey, '1'); } catch (err) {}
    close();
  }

  function auto() {
    /* a tela de aviso do admin tem prioridade: o tour só começa depois que ela fechar (ou se não houver aviso) */
    if (window.xfPopup && window.xfPopup.busy()) {
      var again = function () { document.removeEventListener('xf-popup-idle', again); setTimeout(auto, 500); };
      document.addEventListener('xf-popup-idle', again);
      return;
    }
    var narrow = window.matchMedia && matchMedia('(max-width:760px)').matches;
    var page = pageName();
    if (!narrow && page === 'home') return;
    if (isDetails() && /[?&]autoplay\b/.test(location.search)) return;
    waitForTargets(function () {
      var seen = false;
      try { seen = !!localStorage.getItem(pageKey()); } catch (err) {}
      if (!seen) start(false);
    });
  }

  function boot() {
    var forced = /[?&]tour=1(?:&|$)/.test(location.search);
    if (forced) waitForTargets(function () { start(true); });
    else setTimeout(auto, 1700);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.XFTour = {
    start: function () { waitForTargets(function () { start(true); }); },
    reset: function () { try { localStorage.removeItem(pageKey()); } catch (err) {} }
  };
})();
