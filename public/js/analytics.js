/* XcreenFlix — registo leve de cliques para o painel de estatísticas.
   Não bloqueia a navegação: usa sendBeacon e ignora qualquer falha. */
(function () {
  'use strict';
  if (window.__xfAnalytics) return;
  window.__xfAnalytics = true;
  if (/(^|\/)admin(\.html)?$/i.test(location.pathname || '')) return;

  var ENDPOINT = '/api/sources?action=track';
  var ANON_KEY = 'xf-anon-id';
  var UID_KEY = 'xf-uid';
  var last = Object.create(null);

  function anonId() {
    try {
      var value = localStorage.getItem(ANON_KEY);
      if (!value) {
        value = 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
        localStorage.setItem(ANON_KEY, value);
      }
      return value;
    } catch (e) { return ''; }
  }

  function uid() {
    try { return localStorage.getItem(UID_KEY) || ''; } catch (e) { return ''; }
  }

  function clean(value, max) {
    return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, max);
  }

  function labelOf(anchor) {
    var node = anchor.querySelector('.hc-title,.card-title,.ep-title,.title,strong,b');
    return clean(anchor.getAttribute('aria-label') || (node && node.textContent) || anchor.textContent, 160);
  }

  function send(type, data) {
    try {
      data = data || {};
      var key = type + '|' + (data.id || data.q || data.title || '');
      var now = Date.now();
      if (last[key] && now - last[key] < 2500) return;
      last[key] = now;

      var payload = JSON.stringify({
        type: type,
        kind: clean(data.kind, 20).toLowerCase(),
        title: clean(data.title, 160),
        id: clean(data.id, 80),
        q: clean(data.q, 120),
        path: clean(location.pathname + location.search, 200),
        visitor: anonId(),
        uid: uid()
      });

      if (navigator.sendBeacon) {
        try {
          var blob = new Blob([payload], { type: 'application/json' });
          if (navigator.sendBeacon(ENDPOINT, blob)) return;
        } catch (e) {}
      }
      fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true,
        credentials: 'same-origin',
        cache: 'no-store'
      }).catch(function () {});
    } catch (e) {}
  }
  window.xfTrack = send;

  function classify(anchor) {
    var href = anchor.getAttribute('href') || '';
    if (!href || href.charAt(0) === '#') return null;
    var url;
    try { url = new URL(href, location.href); } catch (e) { return null; }
    if (url.origin !== location.origin) return null;
    var path = url.pathname;
    var match;
    if ((match = /^\/detalhes(?:\.html)?$/i.exec(path))) {
      return {
        type: 'content',
        kind: clean(url.searchParams.get('kind'), 20).toLowerCase(),
        title: labelOf(anchor),
        id: clean(url.searchParams.get('slug') || url.searchParams.get('id'), 80)
      };
    }
    if ((match = /^\/(movie|tv)\/(\d+)/i.exec(path))) {
      var isTv = /^tv$/i.test(match[1]);
      return {
        type: 'content',
        kind: isTv ? 'series' : 'filmes',
        title: labelOf(anchor),
        id: match[2]
      };
    }
    if (/^\/(player|embed)(\/|\.html)?/i.test(path) || anchor.hasAttribute('data-play')) {
      return { type: 'play', title: labelOf(anchor) };
    }
    return null;
  }

  document.addEventListener('click', function (event) {
    var anchor = event.target && event.target.closest ? event.target.closest('a[href]') : null;
    if (!anchor) return;
    var hit = classify(anchor);
    if (!hit) return;
    var box = anchor.closest('.xfs');
    if (box) {
      var input = box.querySelector('input[type="search"]');
      if (input) send('search', { q: input.value });
    }
    send(hit.type, hit);
  }, true);

  function isSearchField(el) {
    if (!el || !el.matches) return false;
    try {
      return el.matches('input[type="search"],#search,[role="searchbox"]') ||
        !!(el.closest && el.closest('.search,.xfs-field,form[role="search"],.srch,.ex-search'));
    } catch (e) { return false; }
  }

  document.addEventListener('keydown', function (event) {
    if (event.key !== 'Enter' && event.keyCode !== 13) return;
    if (!isSearchField(event.target)) return;
    var q = clean(event.target.value, 120);
    if (q.length >= 2) send('search', { q: q });
  }, true);

  document.addEventListener('submit', function (event) {
    var form = event.target;
    if (!form || !form.querySelector) return;
    var field = form.querySelector('input[type="search"],#search,[role="searchbox"]');
    if (!field) return;
    var q = clean(field.value, 120);
    if (q.length >= 2) send('search', { q: q });
  }, true);
})();
