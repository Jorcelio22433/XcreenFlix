/* preferência: animações desligadas */
try{if(JSON.parse(localStorage.getItem('xf:prefs')||'{}').anim===false)document.documentElement.classList.add('no-anim')}catch(e){}

/* fallback de pôsteres: tenta de novo uma vez e depois mostra um marcador em vez de deixar o card vazio */
(function () {
  if (window.__xfImgFallback) return;
  window.__xfImgFallback = true;
  var FB = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 240"><rect width="160" height="240" fill="#1d1d21"/><g fill="none" stroke="#f4b43e" stroke-width="5" opacity=".55"><rect x="43" y="88" width="74" height="64" rx="8"/><path d="M43 108h74M43 132h74M63 88v20M97 88v20M63 132v20M97 132v20"/></g></svg>');
  window.xfImgFallback = function (img) {
    if (!img || img.tagName !== 'IMG' || img.dataset.xfFb) return;
    var src = img.getAttribute('src') || '';
    if (!img.dataset.xfRetry && /^(?:\/img\/tmdb\/|https?:\/\/image\.tmdb\.org\/)/.test(src)) {
      img.dataset.xfRetry = '1';
      img.removeAttribute('srcset');
      img.setAttribute('src', src + (src.indexOf('?') < 0 ? '?' : '&') + 'xf_retry=' + Date.now());
      return;
    }
    img.dataset.xfFb = '1';
    img.removeAttribute('srcset');
    img.removeAttribute('sizes');
    img.setAttribute('src', FB);
    img.classList.add('xf-img-fb');
  };
  document.addEventListener('error', function (e) {
    var img = e.target;
    if (img && img.tagName === 'IMG') {
      window.xfImgFallback(img);
      e.stopPropagation();
    }
  }, true);
})();
/* XcreenFlix — aparência escolhida em Ajustes › Experiência (qualidade da imagem, zoom, fonte, fundo) */
window.XFLook = (function () {
  var R = document.documentElement;
  var FONTS = {
    padrao:   { n: 'Padrão',   fd: null, fb: null },
    suave:    { n: 'Suave',    fd: "'Nunito',system-ui,sans-serif", fb: "'Nunito',system-ui,sans-serif", g: 'family=Nunito:wght@400;600;700;800' },
    elegante: { n: 'Elegante', fd: "'Playfair Display',Georgia,serif", fb: null, g: 'family=Playfair+Display:wght@600;700;800' },
    tecnica:  { n: 'Técnica',  fd: "'Space Grotesk',system-ui,sans-serif", fb: "'DM Sans',system-ui,sans-serif", g: 'family=Space+Grotesk:wght@500;700&family=DM+Sans:wght@400;500;700' },
    cinema:   { n: 'Cinema',   fd: "'Bebas Neue','Impact',sans-serif", fb: null, g: 'family=Bebas+Neue' },
    sistema:  { n: 'Sistema',  fd: "system-ui,-apple-system,'Segoe UI',Roboto,sans-serif", fb: "system-ui,-apple-system,'Segoe UI',Roboto,sans-serif" }
  };
  var BGS = {
    padrao:   { n: 'Grafite',    bg: '#141417', s1: '#1d1d21', s2: '#26262b', line: '#34343a', glow: null },
    preto:    { n: 'Preto puro', bg: '#000000', s1: '#121214', s2: '#1c1c20', line: '#2e2e34', glow: '#f4b43e10', rim: '#ffffff26' },
    noite:    { n: 'Azul noite', bg: '#0a101c', s1: '#121c31', s2: '#1b2947', line: '#2b3b5e', glow: '#3b82f62a', rim: '#ffffff1a', a: '#5b9bff', a2: '#a9cbff', ad: '#2d5db3', rgb: '91 155 255' },
    vinho:    { n: 'Vinho',      bg: '#150b10', s1: '#241319', s2: '#322029', line: '#48293a', glow: '#e11d482a', rim: '#ffffff1a', a: '#ff6b81', a2: '#ffa8b4', ad: '#b02f45', rgb: '255 107 129' },
    floresta: { n: 'Floresta',   bg: '#0a130f', s1: '#12211a', s2: '#1b3125', line: '#294231', glow: '#22c55e26', rim: '#ffffff1a', a: '#3ddc97', a2: '#9af0c8', ad: '#1f9a69', rgb: '61 220 151' },
    violeta:  { n: 'Violeta',    bg: '#120d1c', s1: '#1d1632', s2: '#2b2146', line: '#3f3162', glow: '#8b5cf62a', rim: '#ffffff1a', a: '#a98bff', a2: '#cdbcff', ad: '#6b4ed1', rgb: '169 139 255' },
    branco:   { n: 'Branco',     bg: '#ffffff', s1: '#f3f3f5', s2: '#e6e6ea', line: '#d6d6dc', glow: null, light: true }
  };
  var ZOOMS = [50, 75, 100, 125, 150, 200];
  var QMAP = {
    economica: { w500: 'w342', w780: 'w500', w1280: 'w780' },
    alta:      { w342: 'w780', w500: 'w780', w780: 'w1280' },
    maxima:    { w342: 'original', w500: 'original', w780: 'original', w1280: 'original' }
  };

  function read() { try { var o = JSON.parse(localStorage.getItem('xf:prefs') || '{}') || {}; if (o.zv !== 2) { o.zv = 2; if (!o.zoom || o.zoom === 75) o.zoom = 100; try { localStorage.setItem('xf:prefs', JSON.stringify(o)); } catch (e) {} } return o; } catch (e) { return {}; } }
  function css(id, txt) {
    var s = document.getElementById(id);
    if (!txt) { if (s) s.remove(); return; }
    if (!s) { s = document.createElement('style'); s.id = id; (document.head || R).appendChild(s); }
    s.textContent = txt;
  }
  function fontHref(key) { var F = FONTS[key]; return F && F.g ? 'https://fonts.googleapis.com/css2?' + F.g + '&display=swap' : ''; }
  function loadFont(key) {
    var h = fontHref(key); if (!h) return;
    var id = 'xf-gf-' + key;
    if (document.getElementById(id)) return;
    var l = document.createElement('link'); l.id = id; l.rel = 'stylesheet'; l.href = h;
    (document.head || R).appendChild(l);
  }
  function setVar(k, v) { if (v) R.style.setProperty(k, v); else R.style.removeProperty(k); }

  function apply(P) {
    P = P || read();
    // zoom da interface (manual) x ajuste automático do fit.js
    var z = 100; /* zoom manual removido dos Ajustes: só o ajuste automático (fit.js) vale */
    var auto = 1;
    try { auto = Number(getComputedStyle(R).getPropertyValue('--xf-auto-zoom')) || 1; } catch (e) {}
    var total = (z / 100) * auto;
    R.style.zoom = Math.abs(total - 1) > 0.001 ? String(total) : '';
    // fonte
    var F = FONTS[P.font];
    if (F && F.fd) { loadFont(P.font); setVar('--fd', F.fd); setVar('--fb', F.fb); } else { setVar('--fd'); setVar('--fb'); }
    // fundo (cada cor ajusta barra do topo, barra de baixo, brilho de carregamento e elevação)
    var stored = ''; try { stored = localStorage.getItem('xf-theme') || ''; } catch (e) {}
    if (P.bg === 'branco') R.setAttribute('data-theme', 'light');
    else if (stored === 'light' || stored === 'dark') R.setAttribute('data-theme', stored);
    else R.removeAttribute('data-theme');
    var B = BGS[P.bg];
    var VARS = ['--bg', '--s1', '--s2', '--line', '--nav', '--dock', '--sh', '--e1', '--e2', '--e3', '--gold', '--gold2', '--gold-d', '--gold-rgb', '--c-yr'];
    if (!B || P.bg === 'padrao' || B.light || R.getAttribute('data-theme') === 'light') {
      VARS.forEach(function (k) { setVar(k); }); css('xf-look-bg', '');
      B = null;
    } else {
      var sh = '#000000b8', rim = B.rim || '#ffffff14';
      setVar('--bg', B.bg); setVar('--s1', B.s1); setVar('--s2', B.s2); setVar('--line', B.line);
      setVar('--nav', B.bg + 'eb'); setVar('--dock', B.s2 + 'f2');
      // cor dos botões e destaques acompanha o fundo
      setVar('--gold', B.a); setVar('--gold2', B.a2); setVar('--gold-d', B.ad); setVar('--gold-rgb', B.rgb); setVar('--c-yr', B.a);
      setVar('--sh', 'linear-gradient(100deg,' + B.s1 + ' 30%,' + B.s2 + ' 50%,' + B.s1 + ' 70%)');
      setVar('--e1', '0 1px 2px ' + sh + ',0 3px 8px -2px ' + sh + ',inset 0 1px 0 ' + rim);
      setVar('--e2', '0 2px 4px ' + sh + ',0 12px 24px -8px ' + sh + ',inset 0 1px 0 ' + rim);
      setVar('--e3', '0 4px 8px ' + sh + ',0 24px 44px -12px ' + sh + ',inset 0 1px 0 ' + rim);
      css('xf-look-bg', 'body:before{display:none}' + (B.glow ? 'body{background-image:radial-gradient(900px 520px at 88% -8%,' + B.glow + ',transparent 62%),radial-gradient(760px 520px at -10% 104%,' + B.glow + ',transparent 62%);background-attachment:fixed}' : ''));
    }
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute('content', P.bg === 'branco' ? '#ffffff' : B ? B.bg : '#000000');
  }

  // qualidade da imagem: troca o tamanho das imagens do TMDB nas respostas da API, antes de desenhar a tela
  if (!window.__xfQual && window.fetch) {
    window.__xfQual = true;
    var of = window.fetch;
    window.fetch = function (i) {
      var p = of.apply(this, arguments);
      var q = read().quality, m = QMAP[q];
      if (!m) return p;
      var u = typeof i === 'string' ? i : (i && i.url) || '';
      if (u.indexOf('/api/') < 0) return p;
      return p.then(function (r) {
        var ct = r.headers.get('content-type') || '';
        if (!r.ok || ct.indexOf('json') < 0) return r;
        return r.clone().text().then(function (t) {
          var n = t.replace(/(image\.tmdb\.org\/t\/p|\/img\/tmdb)\/(w342|w500|w780|w1280)\//g, function (a, pre, s) { return pre + '/' + (m[s] || s) + '/'; });
          n = n.replace(/https?:\/\/image\.tmdb\.org\/t\/p\/(w\d+|h\d+|original)\//g, '/img/tmdb/$1/');
          if (window.xfQualUp) n = window.xfQualUp(n);
          if (n === t) return r;
          var h = new Headers(r.headers); h.delete('content-length'); h.delete('content-encoding');
          return new Response(n, { status: r.status, statusText: r.statusText, headers: h });
        }).catch(function () { return r; });
      });
    };
  }

  // qualidade em QUALQUER imagem do TMDB, em qualquer tela (favoritos, continuar assistindo, cache, HTML montado no JS...).
  // Só sobe o tamanho (Alta: mínimo w780; Máxima: original), então rodar duas vezes não muda nada.
  (function () {
    if (window.__xfQualDom) return;
    window.__xfQualDom = true;
    var RE = /((?:image\.tmdb\.org\/t\/p|\/img\/tmdb)\/)([A-Za-z0-9_]+)(\/)/g;
    function floor() { try { var q = read().quality; return q === 'maxima' ? 'original' : q === 'alta' ? 'w780' : ''; } catch (e) { return ''; } }
    // largura do tamanho do TMDB: "w500" -> 500, "w1920_and_h800_multi_faces" -> 1920; 0 = não mexer (original, h632, w185 etc.)
    function widthOf(tok) { var m = /^w(\d+)(?:_and_h\d+[a-z_]*)?$/.exec(tok); return m ? +m[1] : 0; }
    function up(str) {
      var f = floor();
      if (!f || typeof str !== 'string' || str.indexOf('tmdb') < 0) return str;
      return str.replace(RE, function (a, pre, tok, end) {
        var w = widthOf(tok);
        if (w < 342) return a;
        if (f === 'original') return pre + 'original' + end;
        return w < 780 ? pre + 'w780' + end : a;
      });
    }
    window.xfQualUp = up;
    try {
      var d = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
      if (d && d.set) Object.defineProperty(Element.prototype, 'innerHTML', { get: d.get, set: function (v) { d.set.call(this, up(v)); }, configurable: true, enumerable: d.enumerable });
    } catch (e) {}
    try {
      var ia = Element.prototype.insertAdjacentHTML;
      Element.prototype.insertAdjacentHTML = function (pos, html) { return ia.call(this, pos, up(html)); };
    } catch (e) {}
    try {
      var ds = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
      if (ds && ds.set) Object.defineProperty(HTMLImageElement.prototype, 'src', { get: ds.get, set: function (v) { ds.set.call(this, up(String(v))); }, configurable: true, enumerable: ds.enumerable });
    } catch (e) {}
    try {
      var sa = Element.prototype.setAttribute;
      Element.prototype.setAttribute = function (n, v) {
        if ((n === 'src' || n === 'srcset' || n === 'style') && typeof v === 'string') v = up(v);
        return sa.call(this, n, v);
      };
    } catch (e) {}
    // rede de segurança: HTML que já nasceu pronto na página
    function fixEl(el) {
      if (!el || el.nodeType !== 1) return;
      var list = el.matches && el.matches('img,[style*="tmdb"]') ? [el] : [];
      if (el.querySelectorAll) list = list.concat([].slice.call(el.querySelectorAll('img,[style*="tmdb"]')));
      list.forEach(function (n) {
        ['src', 'srcset', 'style'].forEach(function (a) {
          var v = n.getAttribute(a);
          if (v && v.indexOf('tmdb') > -1) { var u = up(v); if (u !== v) sa_(n, a, u); }
        });
      });
    }
    function sa_(n, a, v) { Element.prototype.setAttribute.call(n, a, v); }
    try {
      new MutationObserver(function (rs) {
        if (!floor()) return;
        rs.forEach(function (r) {
          if (r.type === 'attributes') fixEl(r.target);
          else r.addedNodes && [].forEach.call(r.addedNodes, fixEl);
        });
      }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'srcset', 'style'] });
    } catch (e) {}
  })();

  // tamanho final da imagem conforme a qualidade escolhida (usado pelas telas que montam a URL da imagem sozinhas)
  window.xfQualSize = function (size) {
    try { var m = QMAP[read().quality]; return (m && m[size]) || size; } catch (e) { return size; }
  };

  try { apply(); } catch (e) {}
  // aplica de novo na hora: ao voltar para a página (cache do navegador), ao reabrir a aba e quando outra aba muda os ajustes
  function again() { try { apply(); } catch (e) {} }
  window.addEventListener('pageshow', again);
  window.addEventListener('focus', again);
  window.addEventListener('xf-auto-zoom', again);
  window.addEventListener('storage', function (e) { if (!e.key || e.key === 'xf:prefs' || e.key === 'xf-theme') again(); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) again(); });
  return { FONTS: FONTS, BGS: BGS, ZOOMS: ZOOMS, apply: apply, loadFont: loadFont, fontHref: fontHref };
})();
/* XcreenFlix — linha de info dos cards: TIPO | DUB/LEG/DUAL ........ ANO */
window.xfMeta = function (x) {
  var K = { movie: 'FILME', series: 'SÉRIE', anime: 'ANIME', dorama: 'DORAMA', novela: 'NOVELA' };
  var P = { filmes: 'movie', series: 'series', animes: 'anime', doramas: 'dorama', novelas: 'novela' };
  x = Object.assign({}, x, { kind: K[x.kind] ? x.kind : (P[x.kind] || x.kind) });
  var a = Array.isArray(x.audios) ? x.audios : [];
  var d = a.indexOf('dub') > -1, s = a.indexOf('sub') > -1;
  var au = d && s ? ['DUAL', 'dual'] : d ? ['DUB', 'dub'] : s ? ['LEG', 'sub'] : null;
  return '<div class="card-meta xf-meta"><span class="xf-k xf-k-' + (x.kind || '') + '">' + (K[x.kind] || '') + '</span>' +
    (au ? '<i class="xf-sep"></i><span class="xf-a xf-a-' + au[1] + '">' + au[0] + '</span>' : '') +
    '<span class="xf-yr">' + (x.year || '') + '</span></div>';
};
/* XcreenFlix — ícones animados da barra de baixo.
   - injeta o CSS dos ícones e das animações
   - anima o ícone ao tocar e quando ele fica ativo
   - nas páginas que mudam de tela, espera a animação tocar antes de navegar */
(function () {
  'use strict';

  var CSS = '' +
    '.bottom .ico,.bottom-nav .nav-icon{display:grid;place-items:center;width:auto;height:24px;font-size:0;line-height:0}' +
    '.ni{display:block;width:22px;height:22px;overflow:visible;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}' +
    '.ni rect,.ni path,.ni circle{transform-box:fill-box;transform-origin:center}' +
    '.bottom a.active .ni,.bottom-nav a.active .ni{stroke-width:2.4}' +
    '.bottom a.active .ni-heart,.bottom-nav a.active .ni-heart{fill:currentColor}' +
    '.bottom a.active .ni-home path:last-child,.bottom-nav a.active .ni-home path:last-child{fill:currentColor;fill-opacity:.18}' +
    '.ni-go .ni-home{animation:niHome .6s cubic-bezier(.3,1.5,.5,1)}' +
    '.ni-go .ni-grid rect{animation:niPop .55s cubic-bezier(.3,1.6,.5,1) both}' +
    '.ni-go .ni-grid rect:nth-child(2){animation-delay:.07s}.ni-go .ni-grid rect:nth-child(3){animation-delay:.14s}.ni-go .ni-grid rect:nth-child(4){animation-delay:.21s}' +
    '.ni-go .ni-tag{transform-origin:18% 18%;animation:niSwing .75s ease-in-out}' +
    '.ni-go .ni-heart{animation:niBeat .7s ease-in-out}' +
    '.ni-go .ni-search{animation:niSearch .65s ease-in-out}' +
    '.ni-go .ni-user{animation:niBeat .7s ease-in-out}' +
    '.ni-go .ni-compass{animation:niCompass .8s cubic-bezier(.3,1.4,.5,1)}' +
    '@keyframes niCompass{0%{transform:rotate(-70deg)}55%{transform:rotate(28deg)}80%{transform:rotate(-10deg)}100%{transform:none}}' +
    '@keyframes niHome{35%{transform:translateY(-5px) scale(1.08)}65%{transform:translateY(1px) scale(1.08,.92)}}' +
    '@keyframes niPop{35%{transform:scale(.45)}70%{transform:scale(1.18)}}' +
    '@keyframes niSwing{25%{transform:rotate(-26deg)}55%{transform:rotate(16deg)}80%{transform:rotate(-7deg)}}' +
    '@keyframes niBeat{20%{transform:scale(1.35)}40%{transform:scale(.92)}60%{transform:scale(1.22)}}' +
    '@keyframes niSearch{30%{transform:rotate(-24deg) scale(1.15)}65%{transform:rotate(14deg) scale(1.08)}}' +
    '@media(prefers-reduced-motion:reduce){.ni-go .ni,.ni-go .ni rect{animation:none!important}}';

  var st = document.createElement('style');
  st.textContent = CSS;
  (document.head || document.documentElement).appendChild(st);

  var SEL = '.bottom a,.bottom-nav a';
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  function play(a) {
    if (a._niAt && Date.now() - a._niAt < 300) return;
    a._niAt = Date.now();
    a.classList.remove('ni-go');
    void a.offsetWidth;
    a.classList.add('ni-go');
    clearTimeout(a._niT);
    a._niT = setTimeout(function () { a.classList.remove('ni-go'); }, 900);
  }

  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest(SEL);
    if (!a) return;
    play(a);
    if (reduce || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (a.target || a.hasAttribute('data-view') || a.classList.contains('active')) return;
    var href = a.getAttribute('href') || '';
    if (!href || href.charAt(0) === '#') return;
    var u;
    try { u = new URL(a.href, location.href); } catch (err) { return; }
    if (u.origin !== location.origin || (u.pathname === location.pathname && u.search === location.search)) return;
    e.preventDefault();
    location.href = u.href;
  });

  document.addEventListener('DOMContentLoaded', function () {
    var act = document.querySelector('.bottom a.active,.bottom-nav a.active');
    if (act) setTimeout(function () { play(act); }, 160);
    var nav = document.querySelector('.bottom,.bottom-nav');
    if (nav && window.MutationObserver) {
      new MutationObserver(function (list) {
        list.forEach(function (m) {
          var t = m.target;
          if (t.matches && t.matches(SEL) && t.classList.contains('active') && !/\bactive\b/.test(m.oldValue || '')) play(t);
        });
      }).observe(nav, { attributes: true, attributeFilter: ['class'], subtree: true, attributeOldValue: true });
    }
  });
})();

;(function(){if(window.__xfSearchLoad)return;window.__xfSearchLoad=1;var s=document.createElement('script');s.src='/js/search.js';s.async=true;(document.head||document.documentElement).appendChild(s)})();

/* shimmer de troca de tela removido */

