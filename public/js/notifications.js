const API = '/api/sources?action=notifications';
const READ_KEY = 'xf-notif-read-v1';

const TYPES = {
  announcement: { label: 'Aviso', icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10v4a2 2 0 0 0 2 2h2l5 4V4L8 8H6a2 2 0 0 0-2 2z"/><path d="M16 8a5 5 0 0 1 0 8M19 5a9 9 0 0 1 0 14"/></svg>' },
  update: { label: 'Atualização', icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 15c-1 1-1.5 3-1.5 4.5C5 19.5 7 19 8 18"/><path d="M9 15l-3-3c2.5-5 6-8 12-8 0 6-3 9.5-8 12l-1-1z"/><circle cx="15" cy="8" r="1.5"/></svg>' },
  content: { label: 'Conteúdo', icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="4"/><path d="M10 9l5 3-5 3V9z"/></svg>' },
  security: { label: 'Segurança', icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6l8-3z"/><path d="M9 12l2 2 4-4"/></svg>' },
  promo: { label: 'Destaque', icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.2 5.3L20 10l-4.4 3.7L17 19.5 12 16.4 7 19.5l1.4-5.8L4 10l5.8-1.7L12 3z"/></svg>' }
};

const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const DOT = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.2" fill="currentColor" stroke="none"/></svg>';
const ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17L17 7M8 7h9v9"/></svg>';
const BELL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></svg>';

const state = {
  items: [],
  filter: 'all',
  read: loadRead(),
  loading: true,
  error: ''
};

const hero = document.getElementById('ntHero');
const heroDot = document.getElementById('ntHeroDot');
const headline = document.getElementById('ntHeadline');
const sub = document.getElementById('ntSub');
const unreadEl = document.getElementById('ntUnread');
const listEl = document.getElementById('ntList');
const filtersEl = document.getElementById('ntFilters');
const readAllBtn = document.getElementById('ntReadAll');

function loadRead() {
  try {
    const value = JSON.parse(localStorage.getItem(READ_KEY) || '[]');
    return new Set(Array.isArray(value) ? value.filter(id => typeof id === 'string').slice(-1200) : []);
  } catch {
    return new Set();
  }
}

function saveRead() {
  try {
    localStorage.setItem(READ_KEY, JSON.stringify(Array.from(state.read).slice(-1200)));
  } catch {}
}

function isUnread(item) {
  return !state.read.has(item.id);
}

function unreadCount() {
  return state.items.filter(isUnread).length;
}

function safeLink(value) {
  const link = String(value || '');
  if (link.startsWith('/') && !link.startsWith('//')) return link;
  if (/^https?:\/\//i.test(link)) return link;
  return '';
}

function safeImage(value) {
  const image = String(value || '');
  if (image.startsWith('/') && !image.startsWith('//')) return image;
  if (/^https:\/\//i.test(image)) return image;
  return '';
}

function timeText(ms) {
  if (!ms) return '';
  const date = new Date(Number(ms));
  if (Number.isNaN(date.getTime())) return '';
  const diff = Date.now() - date.getTime();
  if (diff < 45000) return 'Agora';
  if (diff < 3600000) return `há ${Math.max(1, Math.floor(diff / 60000))} min`;
  if (diff < 86400000) return `há ${Math.floor(diff / 3600000)} h`;
  if (diff < 7 * 86400000) return `há ${Math.floor(diff / 86400000)} d`;
  return date.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
}

function typeMeta(type) {
  return TYPES[type] || TYPES.announcement;
}

function countFor(filter) {
  if (filter === 'all') return state.items.length;
  if (filter === 'unread') return unreadCount();
  return state.items.filter(item => item.type === filter).length;
}

function updateSummary() {
  const unread = unreadCount();
  const total = state.items.length;
  unreadEl.textContent = String(unread);
  hero.dataset.state = state.loading ? 'loading' : state.error ? 'error' : unread ? 'unread' : total ? 'clear' : 'empty';
  heroDot.hidden = !unread;
  readAllBtn.hidden = !unread;
  if (state.loading) {
    headline.textContent = 'Carregando…';
    sub.textContent = 'Buscando as novidades do XcreenFlix';
  } else if (state.error) {
    headline.textContent = 'Não foi possível carregar';
    sub.textContent = state.error;
  } else if (!total) {
    headline.textContent = 'Tudo em dia';
    sub.textContent = 'Novidades e avisos aparecem aqui';
  } else if (unread) {
    headline.textContent = unread === 1 ? '1 novidade' : `${unread} novidades`;
    sub.textContent = 'Toque em “Marcar todas” para limpar';
  } else {
    headline.textContent = 'Você está em dia';
    sub.textContent = `${total} ${total === 1 ? 'notificação lida' : 'notificações lidas'} no histórico`;
  }
  document.title = unread ? `(${unread}) Notificações — XcreenFlix` : 'Notificações — XcreenFlix';
  filtersEl.querySelectorAll('[data-filter]').forEach(btn => {
    const key = btn.dataset.filter;
    const n = countFor(key);
    const counter = btn.querySelector('[data-count]');
    if (counter) counter.textContent = String(n);
    // filtros sem conteúdo ficam escondidos (exceto Todas, Não lidas e o filtro ativo)
    btn.hidden = !(key === 'all' || key === 'unread' || n > 0 || state.filter === key);
  });
}

function filtered() {
  if (state.filter === 'unread') return state.items.filter(isUnread);
  if (state.filter === 'all') return state.items;
  return state.items.filter(item => item.type === state.filter);
}

function emptyState() {
  const wrap = document.createElement('div');
  wrap.className = 'nt-empty';
  const icon = document.createElement('span');
  icon.className = 'nt-empty-ico';
  icon.innerHTML = state.filter === 'unread' ? CHECK : BELL;
  const title = document.createElement('strong');
  const text = document.createElement('p');
  if (state.error) {
    title.textContent = 'Falha ao carregar';
    text.textContent = state.error;
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'nt-retry';
    retry.textContent = 'Tentar novamente';
    retry.addEventListener('click', load);
    wrap.append(icon, title, text, retry);
    return wrap;
  }
  if (state.filter === 'unread') {
    title.textContent = 'Nenhuma notificação não lida';
    text.textContent = 'Você já viu tudo. As notificações continuam disponíveis em “Todas”.';
  } else if (state.filter !== 'all') {
    title.textContent = 'Nada nesta categoria';
    text.textContent = 'Quando chegar uma novidade deste tipo, ela aparece aqui.';
  } else {
    title.textContent = 'Nenhuma notificação ainda';
    text.textContent = 'Assim que o XcreenFlix publicar um aviso, ele aparece nesta tela.';
  }
  wrap.append(icon, title, text);
  return wrap;
}

function markRead(item, value) {
  if (!item) return;
  if (value) state.read.add(item.id);
  else state.read.delete(item.id);
  saveRead();
  render();
}

function cleanTitle(title) {
  const t = String(title || '').replace(/^\s*acabou de chegar:\s*/i, '').trim();
  return t || String(title || '');
}

function dayGroup(ms) {
  const date = new Date(Number(ms));
  if (!ms || Number.isNaN(date.getTime())) return 'Anteriores';
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const diff = Math.floor((start.getTime() - new Date(date).setHours(0, 0, 0, 0)) / 86400000);
  if (diff <= 0) return 'Hoje';
  if (diff === 1) return 'Ontem';
  if (diff < 7) return 'Esta semana';
  return 'Anteriores';
}

function card(item) {
  const meta = typeMeta(item.type);
  const unread = isUnread(item);
  const link = safeLink(item.link);
  const image = safeImage(item.imageUrl);
  const external = /^https?:\/\//i.test(link);
  const el = document.createElement('article');
  el.className = 'nt-item' + (unread ? ' unread' : '') + (image ? ' has-thumb' : '');
  el.dataset.type = item.type || 'announcement';
  el.dataset.priority = item.priority || 'normal';

  // Lado esquerdo: pôster (se houver) ou ícone do tipo
  const lead = document.createElement('span');
  lead.className = 'nt-ico';
  lead.innerHTML = meta.icon;
  if (image) {
    const thumb = document.createElement('img');
    thumb.className = 'nt-thumb';
    thumb.src = image;
    thumb.alt = '';
    thumb.loading = 'lazy';
    thumb.decoding = 'async';
    thumb.addEventListener('error', () => {
      thumb.replaceWith(lead);
      el.classList.remove('has-thumb');
    });
    el.append(thumb);
  } else {
    el.append(lead);
  }

  const body = document.createElement('div');
  body.className = 'nt-body';

  const metaRow = document.createElement('div');
  metaRow.className = 'nt-meta';
  const type = document.createElement('span');
  type.className = 'nt-type';
  type.textContent = meta.label;
  const time = document.createElement('span');
  time.className = 'nt-time';
  time.textContent = timeText(item.publishedAt);
  metaRow.append(type, time);
  if (unread) {
    const dot = document.createElement('i');
    dot.className = 'nt-dot';
    dot.setAttribute('aria-label', 'Não lida');
    metaRow.append(dot);
  }

  const title = document.createElement('h3');
  title.className = 'nt-title';
  title.textContent = cleanTitle(item.title);

  const message = document.createElement('p');
  message.className = 'nt-msg';
  message.textContent = item.message;

  const actions = document.createElement('div');
  actions.className = 'nt-actions';
  if (link) {
    const open = document.createElement('a');
    open.className = 'nt-open';
    open.href = link;
    open.textContent = 'Abrir';
    open.innerHTML += ARROW;
    if (external) {
      open.target = '_blank';
      open.rel = 'noopener noreferrer';
    }
    open.addEventListener('click', () => {
      if (isUnread(item)) markRead(item, true);
    });
    actions.append(open);
  }
  const mark = document.createElement('button');
  mark.type = 'button';
  mark.className = 'nt-mark';
  mark.textContent = unread ? 'Marcar como lida' : 'Marcar como não lida';
  mark.addEventListener('click', event => {
    event.stopPropagation();
    markRead(item, unread);
  });
  actions.append(mark);

  el.addEventListener('click', event => {
    if (event.target.closest('a,button')) return;
    markRead(item, true);
  });

  body.append(metaRow, title, message, actions);
  el.append(body);
  return el;
}

function render() {
  updateSummary();
  listEl.setAttribute('aria-busy', state.loading ? 'true' : 'false');
  if (state.loading) {
    listEl.innerHTML = '<div class="nt-skel"><i></i><span><b></b><s></s><em></em></span></div><div class="nt-skel"><i></i><span><b></b><s></s><em></em></span></div><div class="nt-skel"><i></i><span><b></b><s></s><em></em></span></div>';
    return;
  }
  const rows = filtered();
  listEl.textContent = '';
  if (!rows.length) {
    listEl.append(emptyState());
    return;
  }
  const frag = document.createDocumentFragment();
  let group = '';
  let group_el = null;
  let n = 0;
  rows.forEach(item => {
    const g = dayGroup(item.publishedAt);
    if (g !== group) {
      group = g;
      const head = document.createElement('h2');
      head.className = 'nt-group';
      head.textContent = g;
      group_el = document.createElement('div');
      group_el.className = 'nt-group-list';
      frag.append(head, group_el);
    }
    const node = card(item);
    node.style.animationDelay = Math.min(n++, 8) * 28 + 'ms';
    group_el.append(node);
  });
  listEl.append(frag);
}

let refreshing = false;
async function load(quiet) {
  if (refreshing) return;
  refreshing = true;
  if (!quiet) {
    state.loading = true;
    state.error = '';
    render();
  }
  try {
    const response = await fetch(API, { cache: 'no-store', headers: { Accept: 'application/json' } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || data.error || 'Não foi possível carregar as notificações.');
    state.items = Array.isArray(data.items) ? data.items : [];
    state.loading = false;
    state.error = '';
    render();
  } catch (error) {
    state.loading = false;
    if (!quiet) state.error = error && error.message ? error.message : 'Verifique a ligação e tente novamente.';
    render();
  } finally {
    refreshing = false;
  }
}

filtersEl.addEventListener('click', event => {
  const button = event.target.closest('[data-filter]');
  if (!button) return;
  state.filter = button.dataset.filter;
  filtersEl.querySelectorAll('[data-filter]').forEach(item => {
    const on = item === button;
    item.classList.toggle('on', on);
    item.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  render();
});

readAllBtn.addEventListener('click', () => {
  state.items.forEach(item => state.read.add(item.id));
  saveRead();
  render();
});

window.addEventListener('storage', event => {
  if (event.key !== READ_KEY) return;
  state.read = loadRead();
  render();
});

window.addEventListener('pageshow', event => {
  state.read = loadRead();
  render();
  if (event.persisted) load(true);
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  state.read = loadRead();
  load(true);
});

setInterval(() => {
  if (document.visibilityState !== 'visible') return;
  load(true);
}, 60000);

load();
