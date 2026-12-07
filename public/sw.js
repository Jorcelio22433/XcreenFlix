/* XcreenFlix — service worker
   - rede primeiro; se estiver sem internet, usa a cópia guardada (ou a página offline)
   - nunca guarda /api/, vídeos nem pedidos de outros sites                              */
var VERSION = 'xf-v319';
var CACHE = VERSION + '-app';
var PRECACHE = ['/offline.html', '/splash.html', '/index.html', '/explorar.html', '/generos.html', '/favoritos.html', '/downloads.html', '/notificacoes.html', '/conta.html', '/configuracoes.html', '/episodios.html', '/pessoa.html', '/detalhes.html', '/css/styles.css', '/css/cards.css', '/css/motion.css', '/css/xf-meta.css', '/css/shimmer.css', '/css/home-compact.css', '/css/icons-compact.css', '/css/lst.css', '/css/theme.css', '/css/style.css', '/js/nav.js', '/js/tutorial.js', '/js/fit.js', '/js/firebase-config.js', '/js/auth.js', '/js/favorites.js', '/js/perf.js', '/js/analytics.js', '/js/lock.js', '/css/polish.css', '/jogos/jogos.css', '/js/search.js', '/js/menu.js', '/js/watch.js', '/player/index.html', '/player/player.css', '/player/skin.css', '/js/pwa.js', '/js/shimmer.js', '/js/notifications.js', '/js/notifications-bell.js', '/js/web-push.js', '/css/notifications.css', '/manifest.webmanifest',
                '/icons/icon-192.png', '/icons/icon-512.png'];

function maintState(j) {
  if (!j || typeof j !== 'object') return null;
  if (j.status && typeof j.status === 'object') return j.status;
  return ('mode' in j || 'active' in j) ? j : null;
}

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      return Promise.all(PRECACHE.map(function (u) { return c.add(u).catch(function () {}); }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k.indexOf('xf-') === 0 && k !== CACHE; })
        .map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); }).then(function () {
      return fetch('/api/sources?action=maintenance-status', { cache: 'no-store' }).then(function (r) {
        return r.ok ? r.json() : null;
      }).then(function (j) {
        var s = maintState(j);
        if (!s || (s.active !== false && s.mode !== 'off')) return;
        return self.clients.matchAll({ type: 'window' }).then(function (list) {
          list.forEach(function (c) {
            if (c.url.indexOf('embed=1') < 0 && /\/manutencao(?:\.html)?(?:[?#/]|$)/.test(c.url)) {
              c.navigate(new URL('/index.html?nosplash=1&xf_maint_off=1', self.location.origin).href).catch(function () {});
            }
          });
        });
      }).catch(function () {});
    })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  /* módulos do Firebase (gstatic): cache próprio que sobrevive às versões; abre na hora e atualiza em segundo plano */
  if (url.hostname === 'www.gstatic.com' && url.pathname.indexOf('/firebasejs/') === 0) {
    e.respondWith(caches.open('fb-modules-v1').then(function (c) {
      return c.match(req).then(function (hit) {
        var net = fetch(req).then(function (res) {
          if (res && res.ok) c.put(req, res.clone()).catch(function () {});
          return res;
        }).catch(function () { return hit || Response.error(); });
        return hit || net;
      });
    }));
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (url.pathname.indexOf('/api/') === 0) return;
  if (req.headers.has('range')) return;
  if (req.mode === 'navigate' && /\/manutencao(?:\.html)?\/?$/.test(url.pathname) && url.search.indexOf('embed=1') < 0) {
    e.respondWith(fetch('/api/sources?action=maintenance-status', { cache: 'no-store' }).then(function (r) {
      return r.ok ? r.json() : null;
    }).then(function (j) {
      var s = maintState(j);
      if (s && (s.active === false || s.mode === 'off')) {
        var ua = req.headers.get('user-agent') || '';
        var app = /;\s*wv\b/i.test(ua);
        var target = app ? '/index.html?app=1&nosplash=1&xf_maint_off=1' : '/index.html?nosplash=1&xf_maint_off=1';
        return Response.redirect(new URL(target, self.location.origin).href, 302);
      }
      return fetch(req);
    }).catch(function () {
      return fetch(req).catch(function () { return caches.match('/offline.html'); });
    }));
    return;
  }

  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(function (res) {
      if (res && res.ok && res.type === 'basic' && !res.redirected) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy).catch(function () {}); }).catch(function () {});
      }
      return res;
    }).catch(function () {
      return caches.match(req, { ignoreSearch: true }).then(function (hit) {
        return hit || caches.match('/offline.html').then(function (o) { return o || Response.error(); });
      });
    }));
    return;
  }

  e.respondWith(new Promise(function (resolve) {
    var done = false;
    function fallback() {
      /* sem internet: páginas abrem a tela de "sem conexão" (a cópia antiga abriria vazia) */
      if (req.mode === 'navigate') return caches.match('/offline.html').then(function (o) { return o || Response.error(); });
      return caches.match(req).then(function (hit) { return hit || Response.error(); });
    }
    fetch(req).then(function (res) {
      if (res && res.ok && res.type === 'basic') {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); }).catch(function () {});
      }
      if (!done) { done = true; resolve(res); }
    }).catch(function () {
      if (!done) { done = true; fallback().then(resolve); }
    });
    /* rede lenta: mostra a cópia guardada em vez de ficar esperando */
    setTimeout(function () {
      if (done) return;
      caches.match(req).then(function (hit) { if (hit && !done) { done = true; resolve(hit); } });
    }, req.mode === 'navigate' ? 8000 : 3000);
  }));
});


self.addEventListener('push', function (e) {
  var data = {};
  try {
    data = e.data ? e.data.json() : {};
  } catch (err) {
    try { data = { body: e.data ? e.data.text() : '' }; } catch (ignore) {}
  }
  var title = String(data.title || 'XcreenFlix').slice(0, 120);
  var body = String(data.body || 'Tens uma nova notificação.').slice(0, 700);
  var url = String(data.url || '/notificacoes.html');
  var tag = String(data.tag || data.id || 'xcreenflix').slice(0, 80);
  var options = {
    body: body,
    icon: '/icons/icon-192.png',
    badge: '/icons/favicon-48.png',
    data: { url: url },
    tag: tag,
    renotify: true,
    timestamp: Date.now()
  };
  if (/^https:\/\//i.test(String(data.image || ''))) options.image = String(data.image);
  e.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var data = e.notification.data || {};
  var target;
  try { target = new URL(String(data.url || '/notificacoes.html'), self.location.origin); } catch (err) { target = new URL('/notificacoes.html', self.location.origin); }
  if (target.origin !== self.location.origin) {
    e.waitUntil(self.clients.openWindow(target.href).catch(function () {}));
    return;
  }
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) {
      var client = list[i];
      if (client.url.indexOf(self.location.origin) !== 0) continue;
      if ('navigate' in client) client.navigate(target.href).catch(function () {});
      if ('focus' in client) return client.focus();
    }
    return self.clients.openWindow(target.href);
  }).catch(function () {}));
});
