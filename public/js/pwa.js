/* XcreenFlix — registro do service worker e botão "Instalar aplicativo" */
(function () {
  'use strict';
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(function () {});
    });
  }

  var deferred = null;
  function standalone() {
    return (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  }
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferred = e;
    window.dispatchEvent(new Event('xf-installable'));
  });
  window.addEventListener('appinstalled', function () {
    deferred = null;
    window.dispatchEvent(new Event('xf-installed'));
  });
  window.XFInstall = {
    available: function () { return !!deferred && !standalone(); },
    standalone: standalone,
    ios: function () { return /iPhone|iPad|iPod/i.test(navigator.userAgent) && !standalone(); },
    prompt: function () {
      if (!deferred) return Promise.resolve(false);
      var d = deferred;
      deferred = null;
      d.prompt();
      return d.userChoice.then(function (c) { return c && c.outcome === 'accepted'; }).catch(function () { return false; });
    }
  };
})();
