/* XcreenFlix — tela de aviso (título, descrição e botão "Ver vídeo").
   - No site: busca o estado em /api/sources?action=popup-status e mostra uma vez por publicação.
   - No painel admin: <script data-auto="off"> + window.xfPopup.render(contêiner, estado) para a pré-visualização.
   Todo texto entra por textContent (nunca innerHTML). */
(function () {
  'use strict';
  if (window.xfPopup) return;

  var SEEN_KEY = 'xf-popup-seen';
  var API = '/api/sources?action=popup-status';
  var LOGO = '/icons/icon-192.png';
  var NS = 'http://www.w3.org/2000/svg';
  var html = document.documentElement;
  var me = document.currentScript;
  var AUTO = !(me && me.getAttribute('data-auto') === 'off');

  var pending = AUTO;       // ainda a consultar o servidor
  var live = null;          // { el, lastFocus, id }
  var seq = 0;

  /* ---------- pequenos utilitários ---------- */
  function h(tag, cls, text) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  }
  function svg(paths, extra) {
    var s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('fill', 'none');
    s.setAttribute('stroke', 'currentColor');
    s.setAttribute('stroke-width', '2.2');
    s.setAttribute('stroke-linecap', 'round');
    s.setAttribute('stroke-linejoin', 'round');
    s.setAttribute('aria-hidden', 'true');
    if (extra) s.setAttribute('fill', extra);
    paths.forEach(function (d) {
      var p = document.createElementNS(NS, 'path');
      p.setAttribute('d', d);
      s.appendChild(p);
    });
    return s;
  }
  function safeUrl(v) {
    v = String(v == null ? '' : v).trim();
    return /^https?:\/\//i.test(v) ? v : '';
  }
  function seen(id) { try { return localStorage.getItem(SEEN_KEY) === String(id); } catch (e) { return false; } }
  function remember(id) { try { localStorage.setItem(SEEN_KEY, String(id)); } catch (e) {} }
  /* uma vez por visita: dura enquanto o app/aba estiver aberto */
  function seenSession(id) { try { return sessionStorage.getItem(SEEN_KEY) === String(id); } catch (e) { return false; } }
  function rememberSession(id) { try { sessionStorage.setItem(SEEN_KEY, String(id)); } catch (e) {} }
  function freqOf(state) { return state && (state.frequency === 'once' || state.frequency === 'session') ? state.frequency : 'always'; }
  function idle() { pending = false; try { document.dispatchEvent(new CustomEvent('xf-popup-idle')); } catch (e) {} }

  /* ---------- estrutura ---------- */
  function build(preview) {
    var uid = 'xfp' + (++seq);
    var root = h('div', 'xfp' + (preview ? ' xfp-inline' : ''));
    var card = h('div', 'xfp-card');
    card.setAttribute('role', preview ? 'group' : 'dialog');
    if (!preview) card.setAttribute('aria-modal', 'true');
    if (!preview) card.tabIndex = -1;
    card.setAttribute('aria-labelledby', uid + 't');
    card.setAttribute('aria-describedby', uid + 'd');

    var beam = h('span', 'xfp-beam');
    beam.setAttribute('aria-hidden', 'true');

    var x = h('button', 'xfp-x');
    x.type = 'button';
    x.setAttribute('aria-label', 'Fechar');
    x.appendChild(svg(['M6 6l12 12M18 6L6 18']));

    var logo = h('div', 'xfp-logo');
    var img = new Image();
    img.alt = '';
    img.decoding = 'async';
    img.width = 84; img.height = 84;
    img.onload = function () { logo.classList.add('ld'); };
    img.onerror = function () { logo.classList.add('ld'); };
    img.src = LOGO;
    logo.appendChild(img);
    if (img.complete && img.naturalWidth) logo.classList.add('ld');

    var tag = h('span', 'xfp-tag');
    tag.appendChild(document.createElement('i'));
    tag.appendChild(document.createTextNode('XcreenFlix'));

    var title = h('h2', 'xfp-title');
    title.id = uid + 't';
    var rule = h('span', 'xfp-rule');
    rule.setAttribute('aria-hidden', 'true');
    var text = h('p', 'xfp-text');
    text.id = uid + 'd';

    var actions = h('div', 'xfp-actions');
    var close = h('button', 'xfp-btn xfp-ghost', 'Agora não');
    close.type = 'button';
    var go = h('a', 'xfp-btn xfp-primary');
    go.rel = 'noopener noreferrer';
    go.target = '_blank';
    go.appendChild(svg(['M8 5.5v13l11-6.5z'], 'currentColor'));
    var goLabel = h('span', '', 'Ver vídeo');
    go.appendChild(goLabel);
    actions.appendChild(close);
    actions.appendChild(go);

    [beam, x, logo, tag, title, rule, text, actions].forEach(function (n) { card.appendChild(n); });
    root.appendChild(card);

    return { root: root, card: card, x: x, title: title, text: text, actions: actions, close: close, go: go, goLabel: goLabel };
  }

  function apply(ui, state) {
    ui.title.textContent = state.title || '';
    ui.text.textContent = state.message || '';
    var url = safeUrl(state.videoUrl);
    if (url) {
      var label = String(state.buttonLabel == null ? '' : state.buttonLabel).trim().slice(0, 40) || 'Ver vídeo';
      ui.goLabel.textContent = label;
      ui.go.hidden = false;
      ui.go.href = url;
      ui.close.className = 'xfp-btn xfp-ghost';
      ui.close.textContent = 'Agora não';
      ui.actions.classList.remove('solo');
    } else {
      /* sem vídeo: vira um aviso simples com um único botão */
      ui.go.hidden = true;
      ui.go.removeAttribute('href');
      ui.close.className = 'xfp-btn xfp-primary';
      ui.close.textContent = 'Entendi';
      ui.actions.classList.add('solo');
    }
  }

  /* ---------- site: abrir / fechar ---------- */
  function focusables(card) {
    return Array.prototype.filter.call(card.querySelectorAll('button,a[href]'), function (el) { return !el.hidden && el.offsetParent !== null; });
  }

  function onKey(e) {
    if (!live) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key !== 'Tab') return;
    var f = focusables(live.ui.card);
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === live.ui.card)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  function close() {
    if (!live) return;
    var cur = live;
    live = null;
    if (cur.freq === 'once') remember(cur.id);
    else if (cur.freq === 'session') rememberSession(cur.id);
    document.removeEventListener('keydown', onKey, true);
    var done = function () {
      if (cur.ui.root.parentNode) cur.ui.root.parentNode.removeChild(cur.ui.root);
      html.classList.remove('xfp-open');
      if (cur.lastFocus && cur.lastFocus.focus) { try { cur.lastFocus.focus({ preventScroll: true }); } catch (e) {} }
      idle();
    };
    var calm = window.matchMedia && matchMedia('(prefers-reduced-motion:reduce)').matches;
    if (calm) done();
    else { cur.ui.root.classList.add('out'); setTimeout(done, 230); }
  }

  function show(state) {
    if (live || !state || !state.active || !state.title || !state.message) { if (!live) idle(); return; }
    var id = String(state.id || state.updatedAt || '1');
    var freq = freqOf(state);
    if ((freq === 'once' && seen(id)) || (freq === 'session' && seenSession(id))) { idle(); return; }
    var ui = build(false);
    apply(ui, state);
    live = { ui: ui, id: id, freq: freq, lastFocus: document.activeElement };
    ui.close.addEventListener('click', close);
    ui.x.addEventListener('click', close);
    ui.go.addEventListener('click', function () { setTimeout(close, 0); });  // abre o link e fecha
    ui.root.addEventListener('click', function (e) { if (e.target === ui.root) close(); });
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(ui.root);
    html.classList.add('xfp-open');
    setTimeout(function () { try { ui.card.focus({ preventScroll: true }); } catch (e) {} }, 350);
  }

  /* ---------- pré-visualização (admin): atualiza no lugar, sem repetir a animação de entrada ---------- */
  function render(container, state) {
    if (!container) return;
    var ui = container.__xfp;
    var on = !!(state && state.active);
    if (!ui) {
      ui = build(true);
      ui.root.classList.add('xfp-still');
      ui.go.addEventListener('click', function (e) { e.preventDefault(); });
      ui.close.addEventListener('click', function (e) { e.preventDefault(); });
      ui.x.addEventListener('click', function (e) { e.preventDefault(); });
      ui.off = h('div', 'xfp-off', 'Tela desativada. Nenhum visitante vê este aviso.');
      container.textContent = '';
      container.appendChild(ui.root);
      container.appendChild(ui.off);
      container.__xfp = ui;
    }
    apply(ui, {
      title: (state && state.title) || 'Título do aviso',
      message: (state && state.message) || 'A descrição que escreveres aparece aqui, exatamente como os visitantes vão ver.',
      videoUrl: state && state.videoUrl,
      buttonLabel: state && state.buttonLabel
    });
    ui.root.style.opacity = on ? '' : '.28';
    ui.off.hidden = on;
  }

  /* ---------- site: consulta ao servidor ---------- */
  function load() {
    if (window.top !== window.self) { idle(); return; }
    if (/[?&]nopopup\b/.test(location.search)) { idle(); return; }
    var ctl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 6000);
    fetch(API, { cache: 'no-store', credentials: 'same-origin', headers: { Accept: 'application/json' }, signal: ctl ? ctl.signal : undefined })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { clearTimeout(timer); setTimeout(function () { show(j); }, 450); })
      .catch(function () { clearTimeout(timer); idle(); });
  }

  window.xfPopup = {
    render: render,
    show: show,
    close: close,
    /* true enquanto consulta o servidor ou com o aviso aberto (o tutorial espera) */
    busy: function () { return pending || !!live; }
  };

  if (AUTO) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', load);
    else load();
  }
})();
