/* XcreenFlix — notificações push no navegador (Web Push / VAPID). */
(function () {
  'use strict';

  var API = '/api/sources?action=';
  var section = document.getElementById('ntPush');
  var button = document.getElementById('ntPushBtn');
  var title = document.getElementById('ntPushTitle');
  var text = document.getElementById('ntPushText');
  var keyPromise = null;
  var busy = false;

  function supported() {
    return !!(section && button && 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window);
  }

  function set(state, headline, message, action) {
    if (!section) return;
    section.hidden = false;
    section.dataset.state = state;
    if (title) title.textContent = headline;
    if (text) text.textContent = message;
    if (!button) return;
    button.hidden = !action;
    button.textContent = action || 'Ativar';
    button.disabled = busy;
    button.classList.toggle('off', state === 'subscribed');
  }

  function setBusy(value) {
    busy = value;
    if (button) button.disabled = value;
  }

  function bytes(value) {
    var raw = String(value || '').replace(/-/g, '+').replace(/_/g, '/');
    var pad = '='.repeat((4 - raw.length % 4) % 4);
    var decoded = atob(raw + pad);
    var out = new Uint8Array(decoded.length);
    for (var i = 0; i < decoded.length; i++) out[i] = decoded.charCodeAt(i);
    return out;
  }

  function getKey() {
    if (!keyPromise) {
      keyPromise = fetch(API + 'web-push-key', { cache: 'no-store', credentials: 'same-origin' })
        .then(function (response) {
          if (!response.ok) throw new Error('web_push_unavailable');
          return response.json();
        })
        .then(function (data) {
          if (!data || !data.publicKey) throw new Error('web_push_unavailable');
          return data.publicKey;
        })
        .catch(function (error) {
          keyPromise = null;
          throw error;
        });
    }
    return keyPromise;
  }

  function registration() {
    return navigator.serviceWorker.getRegistration('/').then(function (existing) {
      return existing || navigator.serviceWorker.register('/sw.js', { scope: '/' });
    }).then(function (reg) {
      return navigator.serviceWorker.ready.then(function () { return reg; });
    });
  }

  function sync(subscription) {
    return fetch(API + 'web-push-subscribe', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subscription: subscription.toJSON() })
    }).then(function (response) {
      if (!response.ok) {
        return subscription.unsubscribe().catch(function () {}).then(function () {
          throw new Error('web_push_sync_failed');
        });
      }
      return subscription;
    });
  }

  function subscribe() {
    return registration()
      .then(function (reg) {
        return reg.pushManager.getSubscription().then(function (existing) {
          if (existing) return sync(existing);
          return getKey().then(function (publicKey) {
            return reg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: bytes(publicKey)
            });
          }).then(sync);
        });
      });
  }

  function unsubscribe() {
    return registration()
      .then(function (reg) { return reg.pushManager.getSubscription(); })
      .then(function (subscription) {
        if (!subscription) return;
        return fetch(API + 'web-push-unsubscribe', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint: subscription.endpoint })
        }).then(function () {
          return subscription.unsubscribe();
        });
      });
  }

  function refresh() {
    if (!supported()) {
      if (section) section.hidden = true;
      return;
    }
    if (Notification.permission === 'denied') {
      set('denied', 'Notificações bloqueadas', 'Permite as notificações nas definições do navegador para este site.', '');
      return;
    }
    registration().then(function (reg) {
      return reg.pushManager.getSubscription();
    }).then(function (subscription) {
      if (subscription && Notification.permission === 'granted') {
        set('subscribed', 'Notificações ativadas', 'Vais receber novidades mesmo com o site fechado.', 'Desativar');
      } else {
        set('default', 'Ativar notificações?', 'Recebe avisos de novos conteúdos mesmo com o site fechado.', 'Ativar');
      }
    }).catch(function () {
      set('default', 'Ativar notificações?', 'Recebe avisos de novos conteúdos mesmo com o site fechado.', 'Ativar');
    });
  }

  function enable() {
    if (busy) return;
    setBusy(true);
    Notification.requestPermission().then(function (permission) {
      if (permission !== 'granted') {
        refresh();
        return;
      }
      return subscribe().then(function () {
        setBusy(false);
        refresh();
      });
    }).catch(function () {
      setBusy(false);
      set('error', 'Não foi possível ativar', 'Tenta novamente dentro de instantes.', 'Tentar');
    });
  }

  function disable() {
    if (busy) return;
    setBusy(true);
    unsubscribe().then(function () {
      setBusy(false);
      refresh();
    }).catch(function () {
      setBusy(false);
      set('error', 'Não foi possível desativar', 'Tenta novamente dentro de instantes.', 'Tentar');
    });
  }

  if (!supported()) {
    if (section) section.hidden = true;
    return;
  }

  button.addEventListener('click', function () {
    if (button.classList.contains('off')) disable();
    else enable();
  });

  refresh();
})();
