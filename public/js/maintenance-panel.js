const TEXT = {
  maintenance: {
    title: 'Voltamos já',
    message: 'Estamos fazendo melhorias na plataforma. Voltamos em breve, obrigado pela paciência.'
  },
  update: {
    title: 'Atualizando o XcreenFlix',
    message: 'Estamos instalando uma nova versão com melhorias e correções. Não demora muito.'
  }
};

const EMERGENCY = {
  title: 'Voltamos já',
  message: 'Detectamos um problema e estamos a corrigi-lo com urgência.'
};

const MODE_NAME = { off: 'Online', maintenance: 'Em manutenção', update: 'Em atualização' };
const EVENT_NAME = { off: 'Voltou ao ar', maintenance: 'Manutenção ativada', update: 'Atualização iniciada' };
const DEFAULT_TYPES = ['Manutenção programada', 'Manutenção de emergência', 'Atualização do sistema', 'Atualização de segurança'];

const ICON = {
  live: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v18M3 12h18"/></svg>',
  wrench: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.7 6.3a5 5 0 0 0-6.9 6.9L3 18l3 3 4.8-4.8a5 5 0 0 0 6.9-6.9l-3 3-3-3 3-3z"/></svg>',
  clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="2" width="10" height="20" rx="2.5"/><path d="M11 18h2"/></svg>',
  rocket: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 15c-1 1-1.5 3-1.5 4.5C5 19.5 7 19 8 18"/><path d="M9 15l-3-3c2.5-5 6-8 12-8 0 6-3 9.5-8 12l-1-1z"/><circle cx="15" cy="8" r="1.5"/></svg>',
  reset: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3v6h6"/><path d="M3.5 9A9 9 0 1 1 3 14"/></svg>',
  shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6l8-3z"/><path d="M9 12l2 2 4-4"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5h.1a1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  update: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14.9-3M4 4v4h4M4 13a8 8 0 0 0 14.9 3M20 20v-4h-4"/></svg>'
};

const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));

const pad = value => String(value).padStart(2, '0');

function toLocalInput(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

function fromState(state) {
  const s = state || {};
  return {
    mode: s.mode || 'off',
    title: s.title || '',
    message: s.message || '',
    estimate: s.estimate || '',
    eta: toLocalInput(s.eta),
    version: s.version || '',
    type: s.type || DEFAULT_TYPES[0],
    emergency: !!s.emergency,
    showEstimated: s.showEstimated !== false,
    showVersion: s.showVersion !== false,
    apkUrl: s.apkUrl || '',
    apkLocal: s.apkLocal !== false
  };
}

function publicState(draft, now) {
  const active = draft.mode !== 'off';
  const eta = draft.eta ? Date.parse(draft.eta) : null;
  return {
    status: true,
    mode: draft.mode,
    active,
    title: active ? (draft.title || (TEXT[draft.mode] || {}).title || '') : '',
    message: active ? (draft.message || (TEXT[draft.mode] || {}).message || '') : '',
    estimate: active && draft.showEstimated ? draft.estimate : '',
    eta: active && draft.showEstimated && eta && eta > now ? eta : null,
    version: draft.showVersion ? draft.version : '',
    type: active ? draft.type : '',
    apkUrl: active && draft.mode === 'update' ? draft.apkUrl : '',
    apkFallback: active && draft.mode === 'update' && draft.apkLocal ? '/downloads/XcreenFlix.apk' : '',
    emergency: active && draft.mode === 'maintenance' && draft.emergency,
    serverNow: now
  };
}

export function createMaintenancePanel({ root, request, notify, when }) {
  const S = {
    root: null,
    live: null,
    draft: null,
    log: [],
    types: DEFAULT_TYPES.slice(),
    tab: 'draft',
    ready: false,
    t: 0,
    loading: false
  };

  const frame = () => document.getElementById('mtFrame');
  const dirty = () => JSON.stringify(S.draft) !== JSON.stringify(fromState(S.live));

  function syncPreview() {
    const f = frame();
    if (!f || !S.ready || !f.contentWindow || !S.draft) return;
    const state = S.tab === 'live'
      ? publicState(fromState(S.live), Date.now())
      : publicState(S.draft, Date.now());
    if (S.tab === 'live' && S.live && S.live.eta) {
      state.eta = S.live.eta > Date.now() && S.live.showEstimated !== false ? S.live.eta : null;
    }
    f.contentWindow.postMessage({ type: 'xf-maint-preview', state }, location.origin);
  }

  function syncLive() {
    if (!S.root || !S.live) return;
    const mode = S.live.mode || 'off';
    S.root.setAttribute('data-live', mode);
    const title = S.root.querySelector('#mtLiveTitle');
    const sub = S.root.querySelector('#mtLiveSub');
    const pill = S.root.querySelector('#mtPill');
    if (title) title.textContent = mode === 'off' ? 'O site está online' : (mode === 'update' ? 'Atualização em curso' : 'Manutenção ativa');
    if (sub) {
      sub.textContent = mode === 'off'
        ? (S.live.updatedAt ? 'Última alteração ' + when(S.live.updatedAt) + (S.live.by ? ' · ' + S.live.by : '') : 'Funcionamento normal para todos os visitantes')
        : 'Desde ' + when(S.live.startedAt || S.live.updatedAt) + (S.live.by ? ' · ' + S.live.by : '') + ' · visitantes veem a tela de ' + (mode === 'update' ? 'atualização' : 'manutenção');
    }
    if (pill) {
      pill.className = 'mt-pill ' + mode;
      const b = pill.querySelector('b');
      if (b) b.textContent = (MODE_NAME[mode] || MODE_NAME.off).toUpperCase();
    }
  }

  function syncDirty() {
    if (!S.root || !S.draft) return;
    const isDirty = dirty();
    const dirtyBadge = S.root.querySelector('#mtDirty');
    const reset = S.root.querySelector('#mtReset');
    const publish = S.root.querySelector('#mtPublish');
    const mode = S.draft.mode;
    const fields = S.root.querySelector('#mtFields');
    if (dirtyBadge) dirtyBadge.hidden = !isDirty;
    if (reset) reset.disabled = !isDirty;
    if (publish) {
      const label = publish.querySelector('span');
      if (label) label.textContent = mode === 'off' ? 'Voltar ao ar' : (mode === 'update' ? 'Publicar atualização' : 'Publicar manutenção');
      publish.className = 'mt-btn ' + (mode === 'off' ? 'mt-go' : 'mt-primary');
    }
    S.root.querySelectorAll('[data-mode]').forEach(button => {
      button.classList.toggle('on', button.getAttribute('data-mode') === mode);
    });
    if (fields) {
      fields.classList.toggle('off', mode === 'off');
      fields.querySelectorAll('input,textarea,select').forEach(el => { el.disabled = mode === 'off'; });
    }
    const emergencyRow = S.root.querySelector('#mtEmergencyRow');
    if (emergencyRow) emergencyRow.hidden = mode !== 'maintenance';
    const apkRow = S.root.querySelector('#mtApkFields');
    if (apkRow) apkRow.hidden = mode !== 'update';
  }

  function fillFromDraft() {
    if (!S.root || !S.draft) return;
    const values = {
      mtTitle: S.draft.title,
      mtMsg: S.draft.message,
      mtEst: S.draft.estimate,
      mtEta: S.draft.eta,
      mtVer: S.draft.version,
      mtType: S.draft.type,
      mtApkUrl: S.draft.apkUrl
    };
    Object.entries(values).forEach(([id, value]) => {
      const el = S.root.querySelector('#' + id);
      if (el && el !== document.activeElement) el.value = value;
    });
    const emergency = S.root.querySelector('#mtEmergency');
    const showEst = S.root.querySelector('#mtShowEst');
    const showVer = S.root.querySelector('#mtShowVer');
    const apkLocal = S.root.querySelector('#mtApkLocal');
    if (emergency) emergency.checked = S.draft.emergency;
    if (apkLocal) apkLocal.checked = S.draft.apkLocal;
    if (showEst) showEst.checked = S.draft.showEstimated;
    if (showVer) showVer.checked = S.draft.showVersion;
    const count = S.root.querySelector('#mtMsgCount');
    if (count) count.textContent = (S.draft.message || '').length + '/500';
    S.root.querySelectorAll('[data-tab]').forEach(button => {
      button.classList.toggle('on', button.getAttribute('data-tab') === S.tab);
    });
  }

  function renderLog() {
    if (!S.root) return;
    const rows = S.log.map(entry => {
      const details = entry.details || {};
      return '<tr><td>' + esc(when(entry.ts)) + '</td>' +
        '<td><span class="mt-ev ' + esc(entry.mode) + '">' + esc(EVENT_NAME[entry.mode] || entry.mode) + '</span></td>' +
        '<td>' + esc(details.title || '—') + '</td>' +
        '<td>' + esc(details.type || '—') + (details.version ? ' · v' + esc(String(details.version).replace(/^v/i, '')) : '') + '</td>' +
        '<td>' + esc(entry.by || '—') + '</td></tr>';
    }).join('');
    const body = S.root.querySelector('#mtLog');
    if (body) body.innerHTML = rows || '<tr><td colspan="5" class="mt-empty">Ainda não há registos de manutenção.</td></tr>';
  }

  function fit() {
    if (!S.root) return;
    const screen = S.root.querySelector('.mt-screen');
    const f = frame();
    if (!screen || !f) return;
    const scale = (screen.clientWidth || 268) / 390;
    f.style.transform = 'scale(' + scale + ')';
    screen.style.height = Math.round(840 * scale) + 'px';
  }

  function refreshAll() {
    syncLive();
    fillFromDraft();
    syncDirty();
    renderLog();
    fit();
    syncPreview();
  }

  function applyPreset(name) {
    if (!S.draft) return;
    if (name === 'scheduled') {
      Object.assign(S.draft, {
        mode: 'maintenance',
        emergency: false,
        type: 'Manutenção programada',
        title: TEXT.maintenance.title,
        message: TEXT.maintenance.message,
        estimate: 'Cerca de 30 minutos'
      });
    }
    if (name === 'emergency') {
      Object.assign(S.draft, {
        mode: 'maintenance',
        emergency: true,
        type: 'Manutenção de emergência',
        title: EMERGENCY.title,
        message: EMERGENCY.message,
        estimate: ''
      });
    }
    if (name === 'update') {
      Object.assign(S.draft, {
        mode: 'update',
        emergency: false,
        type: 'Atualização do sistema',
        title: TEXT.update.title,
        message: TEXT.update.message
      });
    }
    S.tab = 'draft';
    refreshAll();
  }

  function setMode(mode) {
    if (!S.draft) return;
    const previous = S.draft.mode;
    S.draft.mode = mode;
    if (mode !== 'off') {
      const other = TEXT[previous] || {};
      const mine = TEXT[mode] || {};
      if (!S.draft.title || S.draft.title === other.title || S.draft.title === EMERGENCY.title) S.draft.title = mine.title;
      if (!S.draft.message || S.draft.message === other.message || S.draft.message === EMERGENCY.message) S.draft.message = mine.message;
      if (mode === 'update') {
        S.draft.emergency = false;
        if (/^Manuten/.test(S.draft.type)) S.draft.type = 'Atualização do sistema';
      }
      if (mode === 'maintenance' && /^Atualiza/.test(S.draft.type)) S.draft.type = 'Manutenção programada';
    }
    S.tab = 'draft';
    refreshAll();
  }

  async function load(force) {
    if (S.loading) return;
    S.loading = true;
    try {
      const result = await request('maintenance');
      S.live = result.state || fromState(null);
      S.log = Array.isArray(result.log) ? result.log : [];
      S.types = Array.isArray(result.types) && result.types.length ? result.types : DEFAULT_TYPES.slice();
      S.t = Date.now();
      if (!S.draft || force || !dirty()) S.draft = fromState(S.live);
      const select = S.root && S.root.querySelector('#mtType');
      if (select) {
        select.innerHTML = S.types.map(type => '<option>' + esc(type) + '</option>').join('');
        select.value = S.draft.type;
      }
      if (S.root) S.root.classList.remove('loading');
      refreshAll();
      if (result.persistent === false) notify('Manutenção lida localmente: armazenamento indisponível.', true);
    } catch (error) {
      notify(error && error.message ? error.message : 'Não foi possível ler a manutenção.', true);
      if (S.root) S.root.classList.remove('loading');
    } finally {
      S.loading = false;
    }
  }

  async function publish() {
    if (!S.draft) return;
    const draft = S.draft;
    const payload = {
      mode: draft.mode,
      title: draft.title.trim(),
      message: draft.message.trim(),
      estimate: draft.estimate.trim(),
      version: draft.version.trim(),
      type: draft.type,
      emergency: draft.emergency,
      showEstimated: draft.showEstimated,
      showVersion: draft.showVersion,
      apkUrl: draft.apkUrl.trim(),
      apkLocal: draft.apkLocal
    };
    if (draft.mode !== 'off') {
      if (!payload.title || !payload.message) {
        notify('Preenche o título e a mensagem.', true);
        return;
      }
      if (draft.eta) {
        const eta = Date.parse(draft.eta);
        if (!eta || eta < Date.now()) {
          notify('A previsão de conclusão deve estar no futuro.', true);
          return;
        }
        payload.eta = eta;
      } else {
        payload.eta = null;
      }
      const confirmed = confirm(draft.mode === 'update'
        ? 'Iniciar atualização?\n\nOs visitantes passam a ver a tela de atualização. O painel e o login continuam acessíveis.'
        : 'Ativar manutenção?\n\nOs visitantes passam a ver a tela de manutenção. O painel e o login continuam acessíveis.');
      if (!confirmed) return;
    } else {
      payload.eta = null;
    }

    const button = S.root && S.root.querySelector('#mtPublish');
    if (button) button.disabled = true;
    try {
      const result = await request('maintenance', {}, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      S.live = result.state;
      S.draft = fromState(S.live);
      S.tab = 'live';
      if (result.persistent === false) notify('Guardado localmente: armazenamento indisponível.', true);
      else notify(draft.mode === 'off' ? 'Site de volta ao ar.' : (draft.mode === 'update' ? 'Atualização publicada.' : 'Manutenção ativada.'));
      await load(true);
    } catch (error) {
      notify(error && error.message ? error.message : 'Não foi possível publicar.', true);
    } finally {
      if (button) button.disabled = false;
    }
  }

  function markup() {
    return '<div class="mt" id="mtRoot" data-live="off">' +
      '<div class="mt-live"><span class="mt-orb" aria-hidden="true"></span><div class="mt-live-tx"><b id="mtLiveTitle">Lendo estado…</b><small id="mtLiveSub">&nbsp;</small></div><span class="mt-dirty" id="mtDirty" hidden>Rascunho não publicado</span></div>' +
      '<div class="mt-grid">' +
        '<div class="mt-col">' +
          '<div class="mt-card">' +
            '<h3>' + ICON.wrench + 'Estado do site</h3>' +
            '<div class="mt-seg" role="group" aria-label="Modo">' +
              '<button type="button" data-mode="off">' + ICON.check + 'Online</button>' +
              '<button type="button" data-mode="maintenance">' + ICON.gear + 'Manutenção</button>' +
              '<button type="button" data-mode="update">' + ICON.update + 'Atualização</button>' +
            '</div>' +
            '<div class="mt-presets"><span>Atalhos:</span><button type="button" class="mt-chip" data-preset="scheduled">Manutenção programada</button><button type="button" class="mt-chip" data-preset="emergency">Emergência</button><button type="button" class="mt-chip" data-preset="update">Nova versão</button></div>' +
            '<div id="mtFields">' +
              '<div class="mt-fld"><label class="mt-fl" for="mtTitle">Título</label><input class="mt-in" id="mtTitle" maxlength="100" autocomplete="off"></div>' +
              '<div class="mt-fld"><label class="mt-fl" for="mtMsg">Mensagem para os usuários <span class="mt-count" id="mtMsgCount">0/500</span></label><textarea class="mt-in" id="mtMsg" rows="4" maxlength="500"></textarea></div>' +
              '<div class="mt-two"><div class="mt-fld"><label class="mt-fl" for="mtEst">Previsão (texto)</label><input class="mt-in" id="mtEst" maxlength="100" placeholder="Ex.: Cerca de 30 minutos" autocomplete="off"></div>' +
                '<div class="mt-fld"><label class="mt-fl" for="mtEta">Terminar em (contagem regressiva)</label><input class="mt-in" id="mtEta" type="datetime-local"></div></div>' +
              '<div class="mt-two"><div class="mt-fld"><label class="mt-fl" for="mtVer">Versão</label><input class="mt-in" id="mtVer" maxlength="30" placeholder="Ex.: 2.4.0" autocomplete="off"></div>' +
                '<div class="mt-fld"><label class="mt-fl" for="mtType">Tipo</label><select class="mt-in" id="mtType"></select></div></div>' +
              '<div id="mtApkFields" hidden>' +
                '<div class="mt-fld"><label class="mt-fl" for="mtApkUrl">Link do APK (opcional)</label><input class="mt-in" id="mtApkUrl" type="url" maxlength="500" placeholder="https://…" autocomplete="off"></div>' +
                '<label class="mt-sw"><input type="checkbox" id="mtApkLocal" checked><i></i><span><b>APK alojado no site</b><small>Mostra também o download direto de <code>/downloads/XcreenFlix.apk</code>. Substitui esse ficheiro quando quiseres publicar outra versão.</small></span></label>' +
              '</div>' +
              '<label class="mt-sw" id="mtEmergencyRow" hidden><input type="checkbox" id="mtEmergency"><i></i><span><b>Modo emergência</b><small>Destaque vermelho e tipo “Manutenção de emergência”.</small></span></label>' +
              '<label class="mt-sw"><input type="checkbox" id="mtShowEst" checked><i></i><span><b>Mostrar previsão</b><small>Texto e contagem regressiva na tela.</small></span></label>' +
              '<label class="mt-sw"><input type="checkbox" id="mtShowVer" checked><i></i><span><b>Mostrar versão</b><small>Etiqueta com o número da versão.</small></span></label>' +
            '</div>' +
            '<div class="mt-actions"><button type="button" class="mt-btn mt-primary" id="mtPublish">' + ICON.rocket + '<span>Publicar</span></button><button type="button" class="mt-btn mt-line" id="mtReset">' + ICON.reset + 'Restaurar</button></div>' +
            '<p class="mt-note">' + ICON.shield + '<span>Durante a manutenção os visitantes veem a tela pública. O painel, o login e as contas da equipe continuam acessíveis.</span></p>' +
          '</div>' +
          '<div class="mt-card"><h3>' + ICON.clock + 'Registo de manutenção</h3><div class="mt-tw"><table class="mt-tbl"><thead><tr><th>Quando</th><th>Evento</th><th>Título</th><th>Tipo</th><th>Por</th></tr></thead><tbody id="mtLog"></tbody></table></div></div>' +
        '</div>' +
        '<div class="mt-col mt-sticky">' +
          '<div class="mt-card mt-phone-card">' +
            '<h3>' + ICON.phone + 'Pré-visualização no celular</h3>' +
            '<div class="mt-tabs" role="tablist"><button type="button" data-tab="draft" role="tab">Rascunho</button><button type="button" data-tab="live" role="tab">Ao vivo agora</button></div>' +
            '<div class="mt-pill off" id="mtPill"><i></i><b>ONLINE</b></div>' +
            '<div class="mt-phone"><span class="mt-notch"></span><div class="mt-screen"><iframe id="mtFrame" src="/manutencao.html?embed=1" title="Pré-visualização da tela de manutenção" tabindex="-1"></iframe></div></div>' +
            '<p class="mt-cap">É a tela real que os visitantes veem. “Rascunho” mostra o que vais publicar; “Ao vivo” mostra o que está no ar agora.</p>' +
          '</div>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function bind() {
    if (!S.root) return;
    S.root.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button) return;
      if (button.hasAttribute('data-mode')) setMode(button.getAttribute('data-mode'));
      else if (button.hasAttribute('data-preset')) applyPreset(button.getAttribute('data-preset'));
      else if (button.hasAttribute('data-tab')) {
        S.tab = button.getAttribute('data-tab');
        fillFromDraft();
        syncPreview();
      } else if (button.id === 'mtPublish') publish();
      else if (button.id === 'mtReset') {
        S.draft = fromState(S.live);
        S.tab = 'draft';
        refreshAll();
      }
    });
    const map = { mtTitle: 'title', mtMsg: 'message', mtEst: 'estimate', mtEta: 'eta', mtVer: 'version', mtType: 'type', mtApkUrl: 'apkUrl' };
    S.root.addEventListener('input', event => {
      if (!S.draft) return;
      const id = event.target.id;
      if (map[id]) S.draft[map[id]] = event.target.value;
      else if (id === 'mtEmergency') {
        S.draft.emergency = event.target.checked;
        if (event.target.checked) S.draft.type = 'Manutenção de emergência';
      } else if (id === 'mtShowEst') S.draft.showEstimated = event.target.checked;
      else if (id === 'mtShowVer') S.draft.showVersion = event.target.checked;
      else if (id === 'mtApkLocal') S.draft.apkLocal = event.target.checked;
      else return;
      if (S.tab !== 'draft') S.tab = 'draft';
      const count = S.root.querySelector('#mtMsgCount');
      if (count) count.textContent = (S.draft.message || '').length + '/500';
      S.root.querySelectorAll('[data-tab]').forEach(button => {
        button.classList.toggle('on', button.getAttribute('data-tab') === S.tab);
      });
      if (id === 'mtEmergency') fillFromDraft();
      syncDirty();
      syncPreview();
    });
    window.addEventListener('message', event => {
      if (event.origin !== location.origin || !event.data || event.data.type !== 'xf-maint-ready') return;
      const f = frame();
      if (!f || event.source !== f.contentWindow) return;
      S.ready = true;
      syncPreview();
    });
    window.addEventListener('resize', fit);
  }

  function build() {
    root.innerHTML = markup();
    S.root = root.querySelector('#mtRoot');
    fit();
    const select = S.root.querySelector('#mtType');
    if (select) {
      select.innerHTML = S.types.map(type => '<option>' + esc(type) + '</option>').join('');
    }
    bind();
  }

  function open() {
    if (!S.root) {
      S.ready = false;
      build();
      load(true);
      return;
    }
    if (!S.draft || (Date.now() - S.t > 15000 && !dirty())) load(false);
    else syncPreview();
  }

  return { open, refresh: () => load(true) };
}
