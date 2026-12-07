const TYPES = [
  ['announcement', 'Aviso'],
  ['update', 'Atualização'],
  ['content', 'Conteúdo'],
  ['security', 'Segurança'],
  ['promo', 'Destaque']
];

const PRIORITIES = [
  ['normal', 'Normal'],
  ['important', 'Importante'],
  ['urgent', 'Urgente']
];

const ICONS = {
  announcement: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10v4a2 2 0 0 0 2 2h2l5 4V4L8 8H6a2 2 0 0 0-2 2z"/><path d="M16 8a5 5 0 0 1 0 8M19 5a9 9 0 0 1 0 14"/></svg>',
  update: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 15c-1 1-1.5 3-1.5 4.5C5 19.5 7 19 8 18"/><path d="M9 15l-3-3c2.5-5 6-8 12-8 0 6-3 9.5-8 12l-1-1z"/><circle cx="15" cy="8" r="1.5"/></svg>',
  content: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="4"/><path d="M10 9l5 3-5 3V9z"/></svg>',
  security: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6l8-3z"/><path d="M9 12l2 2 4-4"/></svg>',
  promo: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.2 5.3L20 10l-4.4 3.7L17 19.5 12 16.4 7 19.5l1.4-5.8L4 10l5.8-1.7L12 3z"/></svg>'
};

const LABELS = Object.fromEntries(TYPES);

const ICON = {
  send: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z"/></svg>',
  external: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/></svg>',
  refresh: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg>',
  eye: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.5"/></svg>',
  trash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>'
};

function pad(value) {
  return String(value).padStart(2, '0');
}

function localNow() {
  const date = new Date();
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) + 'T' + pad(date.getHours()) + ':' + pad(date.getMinutes());
}

function dateText(ms) {
  if (!ms) return '';
  const date = new Date(Number(ms));
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

function statusOf(item) {
  const now = Date.now();
  if (!item.active) return ['Desativada', 'off'];
  if (item.publishedAt > now) return ['Agendada', ''];
  if (item.expiresAt && item.expiresAt <= now) return ['Expirada', 'off'];
  return ['Publicada', 'live'];
}

export function createNotificationsPanel({ root, request, notify }) {
  const state = { items: [], loaded: false, loading: false, error: '' };
  const $ = selector => root.querySelector(selector);

  root.innerHTML = `
    <div class="np">
      <section class="ap-card np-compose">
        <div class="ap-ch">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></svg>
          <h2>Nova notificação</h2><span class="cap">publica no app</span>
        </div>
        <form id="npForm" autocomplete="off">
          <div class="np-fld"><label class="np-lbl" for="npTitle">Título</label><input class="np-in" id="npTitle" name="title" maxlength="100" required placeholder="Ex.: Novos episódios disponíveis"></div>
          <div class="np-fld"><label class="np-lbl" for="npMessage">Mensagem</label><textarea class="np-in" id="npMessage" name="message" maxlength="600" required placeholder="Escreve o aviso que os usuários vão ver no app."></textarea></div>
          <div class="np-two">
            <div class="np-fld"><label class="np-lbl" for="npType">Tipo</label><select class="np-in" id="npType" name="type">${TYPES.map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}</select></div>
            <div class="np-fld"><label class="np-lbl" for="npPriority">Prioridade</label><select class="np-in" id="npPriority" name="priority">${PRIORITIES.map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}</select></div>
          </div>
          <div class="np-fld"><label class="np-lbl" for="npLink">Link opcional</label><input class="np-in" id="npLink" name="link" maxlength="500" inputmode="url" placeholder="/detalhes.html?kind=series&amp;slug=... ou https://"></div>
          <div class="np-fld"><label class="np-lbl" for="npImage">Imagem de capa (opcional)</label><input class="np-in" id="npImage" name="imageUrl" maxlength="800" inputmode="url" placeholder="https://image.tmdb.org/t/p/w780/..."><div class="np-preview" id="npPreview" hidden><img id="npPreviewImg" alt="Pré-visualização da imagem"></div></div>
          <div class="np-two">
            <div class="np-fld"><label class="np-lbl" for="npPublished">Publicar em</label><input class="np-in" id="npPublished" name="publishedAt" type="datetime-local"></div>
            <div class="np-fld"><label class="np-lbl" for="npExpires">Expirar em (opcional)</label><input class="np-in" id="npExpires" name="expiresAt" type="datetime-local"></div>
          </div>
          <label class="np-sw"><input type="checkbox" name="active" checked><i></i><span><b>Notificação ativa</b><small>Aparece para todos os usuários assim que for publicada.</small></span></label>
          <div class="np-actions">
            <button class="a-go" id="npSubmitBtn" type="submit"><span class="np-send">${ICON.send}</span><span id="npSubmit">Publicar notificação</span></button>
            <a class="np-view" href="/notificacoes.html" target="_blank" rel="noopener">${ICON.external}Abrir página</a>
          </div>
        </form>
      </section>
      <section class="ap-card">
        <div class="ap-ch">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h10"/></svg>
          <h2>Publicadas</h2><span class="np-count" id="npCount"></span>
          <button class="a-ibtn" id="npReload" type="button" aria-label="Atualizar" title="Atualizar">${ICON.refresh}</button>
        </div>
        <div class="np-list" id="npList"></div>
      </section>
    </div>`;

  const form = $('#npForm');
  const list = $('#npList');
  const count = $('#npCount');
  const submit = $('#npSubmitBtn');
  const submitLabel = $('#npSubmit');
  const published = $('#npPublished');
  const imageInput = $('#npImage');
  const preview = $('#npPreview');
  const previewImg = $('#npPreviewImg');

  function setPreview(value) {
    const url = String(value || '').trim();
    const valid = /^https:\/\//i.test(url) || (url.startsWith('/') && !url.startsWith('//'));
    preview.hidden = !valid;
    if (valid) previewImg.src = url;
    else previewImg.removeAttribute('src');
  }

  imageInput.addEventListener('input', () => setPreview(imageInput.value));
  previewImg.addEventListener('error', () => { preview.hidden = true; });

  function resetDate() {
    published.value = localNow();
  }

  function render() {
    count.textContent = state.items.length ? String(state.items.length) : '';
    if (state.loading) {
      list.innerHTML = '<div class="np-skel"></div><div class="np-skel"></div><div class="np-skel"></div>';
      return;
    }
    if (!state.items.length) {
      const empty = document.createElement('div');
      empty.className = 'np-empty';
      const emptyTitle = document.createElement('b');
      emptyTitle.textContent = 'Nenhuma notificação publicada';
      empty.append(emptyTitle, document.createTextNode(state.error || 'Use o formulário acima para enviar o primeiro aviso ao app.'));
      list.textContent = '';
      list.append(empty);
      return;
    }
    list.textContent = '';
    state.items.forEach(item => {
      const status = statusOf(item);
      const row = document.createElement('article');
      row.className = 'np-item';
      row.dataset.off = item.active ? 'false' : 'true';
      row.dataset.priority = item.priority || 'normal';

      const icon = document.createElement('span');
      icon.className = 'np-ico';
      icon.innerHTML = ICONS[item.type] || ICONS.announcement;

      const copy = document.createElement('div');
      copy.className = 'np-copy';
      const meta = document.createElement('div');
      meta.className = 'np-meta';
      const type = document.createElement('b');
      type.textContent = LABELS[item.type] || 'Aviso';
      const stateEl = document.createElement('span');
      stateEl.className = 'np-state ' + status[1];
      stateEl.textContent = status[0];
      const time = document.createElement('span');
      time.className = 'np-time';
      time.textContent = item.publishedAt ? dateText(item.publishedAt) : dateText(item.createdAt);
      meta.append(type, stateEl, time);

      const title = document.createElement('h4');
      title.className = 'np-title';
      title.textContent = item.title;

      const msg = document.createElement('p');
      msg.className = 'np-msg';
      msg.textContent = item.message;

      const actions = document.createElement('div');
      actions.className = 'np-row';
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'np-mini';
      toggle.innerHTML = ICON.eye + (item.active ? 'Desativar' : 'Ativar');
      toggle.addEventListener('click', () => toggleItem(item, toggle));
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'np-mini red';
      remove.innerHTML = ICON.trash + 'Remover';
      remove.addEventListener('click', () => removeItem(item, remove));
      actions.append(toggle, remove);

      copy.append(meta, title, msg);
      if (item.imageUrl) {
        const thumb = document.createElement('img');
        thumb.className = 'np-thumb';
        thumb.src = item.imageUrl;
        thumb.alt = '';
        thumb.loading = 'lazy';
        thumb.decoding = 'async';
        thumb.addEventListener('error', () => thumb.remove());
        copy.append(thumb);
      }
      copy.append(actions);
      row.append(icon, copy);
      list.append(row);
    });
  }

  async function load(force = false) {
    if (state.loading) return;
    if (state.loaded && !force) return;
    state.loading = true;
    state.error = '';
    render();
    try {
      const result = await request('admin-notifications');
      state.items = Array.isArray(result.items) ? result.items : [];
      state.loaded = true;
    } catch (error) {
      state.error = error && error.message ? error.message : 'Não foi possível carregar as notificações.';
      notify(state.error, true);
    } finally {
      state.loading = false;
      render();
    }
  }

  async function toggleItem(item, button) {
    button.disabled = true;
    try {
      const result = await request('notifications', {}, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: item.id, active: !item.active })
      });
      const index = state.items.findIndex(row => row.id === item.id);
      if (index > -1 && result.item) state.items[index] = result.item;
      notify(item.active ? 'Notificação desativada.' : 'Notificação ativada.');
      render();
    } catch (error) {
      notify(error && error.message ? error.message : 'Não foi possível alterar a notificação.', true);
      button.disabled = false;
    }
  }

  async function removeItem(item, button) {
    if (!confirm('Remover “' + item.title + '”? Esta ação não pode ser desfeita.')) return;
    button.disabled = true;
    try {
      await request('delete-notification', {}, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: item.id })
      });
      state.items = state.items.filter(row => row.id !== item.id);
      notify('Notificação removida.');
      render();
    } catch (error) {
      notify(error && error.message ? error.message : 'Não foi possível remover a notificação.', true);
      button.disabled = false;
    }
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit.disabled) return;
    const data = new FormData(form);
    const payload = {
      title: String(data.get('title') || '').trim(),
      message: String(data.get('message') || '').trim(),
      type: String(data.get('type') || 'announcement'),
      priority: String(data.get('priority') || 'normal'),
      link: String(data.get('link') || '').trim(),
      imageUrl: String(data.get('imageUrl') || '').trim(),
      active: form.elements.active.checked
    };
    const publishedAt = String(data.get('publishedAt') || '');
    const expiresAt = String(data.get('expiresAt') || '');
    if (publishedAt) payload.publishedAt = new Date(publishedAt).getTime();
    if (expiresAt) payload.expiresAt = new Date(expiresAt).getTime();

    submit.disabled = true;
    submitLabel.textContent = 'Publicando…';
    try {
      const result = await request('notifications', {}, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (result.item) state.items.unshift(result.item);
      state.loaded = true;
      state.error = '';
      form.reset();
      resetDate();
      setPreview('');
      if (result.fcm && result.fcm.ok === false) {
        notify('Notificação publicada, mas o push falhou.', true);
      } else if (result.webpush && result.webpush.ok === false && result.webpush.error !== 'vapid_missing') {
        notify('Notificação publicada, mas o push do site falhou.', true);
      } else {
        notify('Notificação publicada.');
      }
      render();
    } catch (error) {
      notify(error && error.message ? error.message : 'Não foi possível publicar a notificação.', true);
    } finally {
      submit.disabled = false;
      submitLabel.textContent = 'Publicar notificação';
    }
  });

  $('#npReload').addEventListener('click', () => load(true));
  resetDate();
  render();

  return {
    open() {
      if (!state.loaded) load();
    },
    reload() {
      return load(true);
    }
  };
}
