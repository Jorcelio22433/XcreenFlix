(function () {
  'use strict';
  if (window.__xfNotifBell) return;
  window.__xfNotifBell = true;

  var API = '/api/sources?action=notifications';
  var READ_KEY = 'xf-notif-read-v1';
  var SKIP = /^\/(?:notificacoes(?:\.html)?|admin(?:\.html)?|embed(?:\.html)?|app-login(?:\.html)?|manutencao(?:\.html)?|splash(?:\.html)?|open(?:\.html)?|player(?:\/|$))/;
  var link = null;
  var badge = null;
  var items = [];
  var timer = 0;

  function readSet() {
    try {
      var value = JSON.parse(localStorage.getItem(READ_KEY) || '[]');
      return new Set(Array.isArray(value) ? value.filter(function (id) { return typeof id === 'string'; }).slice(-1200) : []);
    } catch (error) {
      return new Set();
    }
  }

  function unread() {
    var read = readSet();
    return items.filter(function (item) { return item && item.id && !read.has(item.id); }).length;
  }

  function paint() {
    var count = unread();
    if (badge) {
      badge.hidden = count < 1;
      badge.textContent = count > 99 ? '99+' : String(count);
    }
    document.querySelectorAll('[data-xf-notif-count]').forEach(function (el) {
      el.hidden = count < 1;
      el.textContent = count > 99 ? '99+' : String(count);
    });
    if (link) {
      link.setAttribute('aria-label', count ? 'Notificações, ' + count + ' não lidas' : 'Notificações');
      link.title = count ? count + ' notificações não lidas' : 'Notificações';
    }
  }

  function refresh() {
    return fetch(API, { cache: 'no-store', headers: { Accept: 'application/json' } })
      .then(function (response) {
        if (!response.ok) throw new Error('HTTP ' + response.status);
        return response.json();
      })
      .then(function (data) {
        items = Array.isArray(data.items) ? data.items : [];
        paint();
      })
      .catch(function () {});
  }

  function build() {
    if (document.body && document.body.hasAttribute('data-no-bell')) return;
    if (SKIP.test(location.pathname)) return;
    var host = document.querySelector('.nav-inner') || document.querySelector('.top');
    if (!host || host.querySelector('.bell-btn')) return;

    link = document.createElement('a');
    link.className = 'theme-btn bell-btn';
    link.href = '/notificacoes.html';
    link.setAttribute('aria-label', 'Notificações');
    link.title = 'Notificações';
    link.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></svg><span class="bell-badge" hidden>0</span>';

    var anchor = host.querySelector('.theme-btn') || host.querySelector('.xf-sbar') || host.querySelector('.search') || host.querySelector('.burger');
    if (anchor) host.insertBefore(link, anchor);
    else host.appendChild(link);
    badge = link.querySelector('.bell-badge');
    refresh();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build);
  else build();
  window.addEventListener('storage', function (event) {
    if (!event.key || event.key === READ_KEY) paint();
  });
  window.addEventListener('pageshow', function () {
    paint();
    if (link) refresh();
  });
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && link) refresh();
  });
  timer = window.setInterval(function () {
    if (!document.hidden && link) refresh();
  }, 120000);
  window.addEventListener('pagehide', function () { clearInterval(timer); }, { once: true });
})();
