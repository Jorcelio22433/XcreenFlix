/* XcreenFlix — painel admin da "Tela de aviso".
   Liga/desliga a tela, define título, descrição e link do vídeo, e mostra a tela real numa pré-visualização.
   Usa window.xfPopup (carregado com data-auto="off" em admin.html) para desenhar a pré-visualização. */

const DEFAULT_LIMITS = { title: 80, message: 400, url: 500, button: 40 };

const ICON = {
  screen: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="14" rx="3"/><path d="M10 9.2v3.6l3.2-1.8z"/><path d="M8 21h8"/></svg>',
  phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="2" width="10" height="20" rx="2.5"/><path d="M11 18h2"/></svg>',
  rocket: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 15c-1 1-1.5 3-1.5 4.5C5 19.5 7 19 8 18"/><path d="M9 15l-3-3c2.5-5 6-8 12-8 0 6-3 9.5-8 12l-1-1z"/><circle cx="15" cy="8" r="1.5"/></svg>',
  reset: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3v6h6"/><path d="M3.5 9A9 9 0 1 1 3 14"/></svg>',
  shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6l8-3z"/><path d="M9 12l2 2 4-4"/></svg>'
};

const FREQ_HINT = {
  always: 'Aparece toda vez que a pessoa abre a página inicial.',
  session: 'Aparece uma vez a cada visita: ao abrir o app de novo, aparece de novo.',
  once: 'Aparece uma única vez para cada pessoa. Só volta a aparecer quando você publicar de novo.'
};

const fromState = state => {
  const s = state || {};
  return {
    active: s.active === true,
    frequency: ['always', 'session', 'once'].includes(s.frequency) ? s.frequency : 'always',
    title: s.title || '',
    message: s.message || '',
    videoUrl: s.videoUrl || '',
    buttonLabel: s.buttonLabel || 'Ver vídeo',
    reshow: true
  };
};

const validUrl = value => {
  const v = String(value || '').trim();
  if (!v) return true;
  try {
    const u = new URL(v);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
};

export function createPopupPanel({ root, request, notify, when }) {
  const S = {
    root: null,
    live: null,
    draft: null,
    limits: { ...DEFAULT_LIMITS },
    tab: 'draft',
    t: 0,
    loading: false
  };

  const $ = selector => S.root && S.root.querySelector(selector);
  const dirty = () => JSON.stringify(S.draft) !== JSON.stringify(fromState(S.live));

  function previewState() {
    const state = S.tab === 'live' ? fromState(S.live) : S.draft;
    return state;
  }

  function syncPreview() {
    const mount = $('#ppMount');
    if (!mount || !window.xfPopup) return;
    const state = previewState();
    /* "Ao vivo" sem nada publicado mostra a tela desativada; "Rascunho" mostra sempre o texto que está a ser escrito */
    window.xfPopup.render(mount, state);
  }

  function syncLive() {
    if (!S.root || !S.live) return;
    const on = S.live.active === true && !!S.live.title && !!S.live.message;
    S.root.setAttribute('data-live', on ? 'on' : 'off');
    const title = $('#ppLiveTitle');
    const sub = $('#ppLiveSub');
    if (title) title.textContent = on ? 'Tela de aviso no ar' : 'Tela de aviso desativada';
    if (sub) {
      const who = S.live.by ? ' · ' + S.live.by : '';
      sub.textContent = on
        ? 'Publicada ' + when(S.live.updatedAt) + who + ' · ' + ({ always: 'aparece toda vez que abrem o início', session: 'aparece uma vez a cada visita', once: 'aparece uma vez para cada pessoa' }[S.live.frequency] || '')
        : (S.live.updatedAt ? 'Última alteração ' + when(S.live.updatedAt) + who : 'Nenhum visitante vê nada por enquanto');
    }
  }

  function syncDirty() {
    if (!S.root || !S.draft) return;
    const isDirty = dirty();
    const badge = $('#ppDirty');
    const reset = $('#ppReset');
    const publish = $('#ppPublish');
    if (badge) badge.hidden = !isDirty;
    if (reset) reset.disabled = !isDirty;
    if (publish) {
      const label = publish.querySelector('span');
      const wasOn = S.live && S.live.active === true;
      if (label) label.textContent = S.draft.active ? (wasOn ? 'Publicar alterações' : 'Publicar aviso') : (wasOn ? 'Desativar tela' : 'Guardar');
      publish.className = 'pp-btn pp-primary';
    }
    const reshowRow = $('#ppReshowRow');
    if (reshowRow) reshowRow.hidden = !S.draft.active || S.draft.frequency === 'always';
  }

  function fillFromDraft() {
    if (!S.root || !S.draft) return;
    const values = { ppTitle: S.draft.title, ppMsg: S.draft.message, ppUrl: S.draft.videoUrl, ppButton: S.draft.buttonLabel };
    Object.entries(values).forEach(([id, value]) => {
      const el = $('#' + id);
      if (el && el !== document.activeElement) el.value = value;
    });
    const active = $('#ppActive');
    const reshow = $('#ppReshow');
    const freq = $('#ppFreq');
    const freqHint = $('#ppFreqHint');
    if (freq) freq.value = S.draft.frequency;
    if (freqHint) freqHint.textContent = FREQ_HINT[S.draft.frequency] || '';
    if (active) active.checked = S.draft.active;
    if (reshow) reshow.checked = S.draft.reshow;
    const tc = $('#ppTitleCount');
    const mc = $('#ppMsgCount');
    const bc = $('#ppButtonCount');
    if (tc) tc.textContent = (S.draft.title || '').length + '/' + S.limits.title;
    if (mc) mc.textContent = (S.draft.message || '').length + '/' + S.limits.message;
    if (bc) bc.textContent = (S.draft.buttonLabel || '').length + '/' + S.limits.button;
    S.root.querySelectorAll('[data-tab]').forEach(button => {
      button.classList.toggle('on', button.getAttribute('data-tab') === S.tab);
    });
    const url = $('#ppUrl');
    const hint = $('#ppUrlHint');
    const ok = validUrl(S.draft.videoUrl);
    if (url) url.setAttribute('aria-invalid', ok ? 'false' : 'true');
    if (hint) {
      hint.classList.toggle('bad', !ok);
      hint.textContent = ok
        ? (S.draft.videoUrl.trim() ? 'O botão principal abre este link.' : 'Opcional. Sem link, o botão principal some e a tela mostra só “Entendi”.')
        : 'Link inválido. Começa por https://';
    }
  }

  function fit() {
    if (!S.root) return;
    const screen = $('.pp-screen');
    const stage = $('#ppStage');
    if (!screen || !stage) return;
    const scale = (screen.clientWidth || 268) / 390;
    stage.style.transform = 'scale(' + scale + ')';
    screen.style.height = Math.round(840 * scale) + 'px';
  }

  function refreshAll() {
    syncLive();
    fillFromDraft();
    syncDirty();
    fit();
    syncPreview();
  }

  async function load(force) {
    if (S.loading) return;
    S.loading = true;
    try {
      const result = await request('popup');
      S.live = result.state || fromState(null);
      if (result.limits) S.limits = { ...DEFAULT_LIMITS, ...result.limits };
      S.t = Date.now();
      if (!S.draft || force || !dirty()) S.draft = fromState(S.live);
      if (S.root) S.root.classList.remove('loading');
      applyLimits();
      refreshAll();
      if (result.persistent === false) notify('Tela de aviso lida localmente: armazenamento indisponível.', true);
    } catch (error) {
      notify(error && error.message ? error.message : 'Não foi possível ler a tela de aviso.', true);
      if (S.root) S.root.classList.remove('loading');
    } finally {
      S.loading = false;
    }
  }

  function applyLimits() {
    const t = $('#ppTitle');
    const m = $('#ppMsg');
    const b = $('#ppButton');
    if (t) t.maxLength = S.limits.title;
    if (m) m.maxLength = S.limits.message;
    if (b) b.maxLength = S.limits.button;
  }

  async function publish() {
    if (!S.draft) return;
    const d = S.draft;
    const payload = {
      active: d.active,
      title: d.title.trim(),
      message: d.message.trim(),
      videoUrl: d.videoUrl.trim(),
      buttonLabel: d.buttonLabel.trim() || 'Ver vídeo',
      frequency: d.frequency,
      reshow: d.reshow
    };
    if (!validUrl(payload.videoUrl)) {
      notify('O link do vídeo é inválido. Começa por https://', true);
      const url = $('#ppUrl');
      if (url) url.focus();
      return;
    }
    if (d.active) {
      if (!payload.title) { notify('Preenche o título.', true); const el = $('#ppTitle'); if (el) el.focus(); return; }
      if (!payload.message) { notify('Preenche a descrição.', true); const el = $('#ppMsg'); if (el) el.focus(); return; }
      const ok = confirm('Publicar a tela de aviso?\n\nAparece para todos os visitantes na próxima vez que abrirem o app' + (d.frequency === 'always' ? ', e continua aparecendo toda vez que abrirem o início.' : (d.reshow ? ', inclusive para quem já a fechou.' : '.')));
      if (!ok) return;
    }
    const button = $('#ppPublish');
    if (button) button.disabled = true;
    try {
      const result = await request('popup', {}, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      S.live = result.state;
      S.draft = fromState(S.live);
      S.tab = 'live';
      if (result.persistent === false) notify('Guardado localmente: armazenamento indisponível.', true);
      else notify(payload.active ? 'Tela de aviso publicada.' : 'Tela de aviso desativada.');
      await load(true);
    } catch (error) {
      notify(error && error.message ? error.message : 'Não foi possível publicar.', true);
    } finally {
      if (button) button.disabled = false;
    }
  }

  function markup() {
    const L = S.limits;
    return '<div class="pp" id="ppRoot" data-live="off">' +
      '<div class="pp-live"><span class="pp-orb" aria-hidden="true"></span><div class="pp-live-tx"><b id="ppLiveTitle">Lendo estado…</b><small id="ppLiveSub">&nbsp;</small></div><span class="pp-dirty" id="ppDirty" hidden>Rascunho não publicado</span></div>' +
      '<div class="pp-grid">' +
        '<div class="pp-col">' +
          '<div class="pp-card">' +
            '<h3>' + ICON.screen + 'Tela de aviso</h3>' +
            '<label class="pp-sw pp-main"><input type="checkbox" id="ppActive"><i></i><span><b>Mostrar a tela aos visitantes</b><small>Desligada, ninguém vê nada. Ligada, aparece quando abrem o início do app.</small></span></label>' +
            '<div id="ppFields">' +
              '<div class="pp-fld"><label class="pp-fl" for="ppTitle">Título <span class="pp-count" id="ppTitleCount">0/' + L.title + '</span></label><input class="pp-in" id="ppTitle" maxlength="' + L.title + '" placeholder="Ex.: Novidade no XcreenFlix" autocomplete="off"></div>' +
              '<div class="pp-fld"><label class="pp-fl" for="ppMsg">Descrição <span class="pp-count" id="ppMsgCount">0/' + L.message + '</span></label><textarea class="pp-in" id="ppMsg" rows="5" maxlength="' + L.message + '" placeholder="Conta o que está a acontecer. Quebras de linha são mantidas."></textarea></div>' +
              '<div class="pp-fld"><label class="pp-fl" for="ppFreq">Quando mostrar</label><select class="pp-in" id="ppFreq"><option value="always">Toda vez que abrir o início</option><option value="session">Uma vez a cada visita</option><option value="once">Uma vez por publicação</option></select><span class="pp-hint" id="ppFreqHint"></span></div>' +
              '<div class="pp-fld"><label class="pp-fl" for="ppUrl">Link do vídeo</label><input class="pp-in" id="ppUrl" type="url" inputmode="url" maxlength="' + L.url + '" placeholder="https://youtube.com/…" autocomplete="off" spellcheck="false"><span class="pp-hint" id="ppUrlHint"></span></div>' +
              '<div class="pp-fld"><label class="pp-fl" for="ppButton">Texto do botão <span class="pp-count" id="ppButtonCount">0/' + L.button + '</span></label><input class="pp-in" id="ppButton" maxlength="' + L.button + '" placeholder="Ver vídeo" autocomplete="off"><span class="pp-hint">Só aparece quando há link de vídeo. Sem link, o botão mostra “Entendi”.</span></div>' +
              '<label class="pp-sw" id="ppReshowRow"><input type="checkbox" id="ppReshow" checked><i></i><span><b>Mostrar de novo para quem já viu</b><small>Ligado: esta publicação conta como novidade e aparece outra vez. Desligue só para corrigir um erro de escrita sem incomodar quem já viu.</small></span></label>' +
            '</div>' +
            '<div class="pp-actions"><button type="button" class="pp-btn pp-primary" id="ppPublish">' + ICON.rocket + '<span>Publicar aviso</span></button><button type="button" class="pp-btn pp-line" id="ppReset">' + ICON.reset + 'Restaurar</button></div>' +
            '<p class="pp-note">' + ICON.shield + '<span>A tela fecha com o botão, com o X ou tocando fora. Em manutenção, os visitantes vão para a tela de manutenção e não veem este aviso.</span></p>' +
          '</div>' +
        '</div>' +
        '<div class="pp-col pp-sticky">' +
          '<div class="pp-card pp-phone-card">' +
            '<h3>' + ICON.phone + 'Pré-visualização no celular</h3>' +
            '<div class="pp-tabs" role="tablist"><button type="button" data-tab="draft" role="tab">Rascunho</button><button type="button" data-tab="live" role="tab">Ao vivo agora</button></div>' +
            '<div class="pp-phone"><span class="pp-notch"></span><div class="pp-screen"><div class="pp-stage" id="ppStage">' +
              '<div class="pp-app" aria-hidden="true"><div class="pp-app-hd"><span>XCREEN<b>FLIX</b></span><i></i></div><div class="pp-app-hero"></div><div class="pp-app-h"></div><div class="pp-app-row"><i></i><i></i><i></i></div><div class="pp-app-nav"></div></div>' +
              '<div id="ppMount" style="position:absolute;inset:0"></div>' +
            '</div></div></div>' +
            '<p class="pp-cap">É a tela real que os visitantes veem. “Rascunho” mostra o que vais publicar; “Ao vivo” mostra o que está no ar agora.</p>' +
          '</div>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function bind() {
    S.root.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button) return;
      if (button.hasAttribute('data-tab')) {
        S.tab = button.getAttribute('data-tab');
        fillFromDraft();
        syncPreview();
      } else if (button.id === 'ppPublish') publish();
      else if (button.id === 'ppReset') {
        S.draft = fromState(S.live);
        S.tab = 'draft';
        refreshAll();
      }
    });
    const map = { ppTitle: 'title', ppMsg: 'message', ppUrl: 'videoUrl', ppButton: 'buttonLabel' };
    S.root.addEventListener('input', event => {
      if (!S.draft) return;
      const id = event.target.id;
      if (map[id]) S.draft[map[id]] = event.target.value;
      else if (id === 'ppActive') S.draft.active = event.target.checked;
      else if (id === 'ppReshow') S.draft.reshow = event.target.checked;
      else if (id === 'ppFreq') S.draft.frequency = event.target.value;
      else return;
      if (S.tab !== 'draft') S.tab = 'draft';
      fillFromDraft();
      syncDirty();
      syncPreview();
    });
    window.addEventListener('resize', fit);
  }

  function build() {
    root.innerHTML = markup();
    S.root = root.querySelector('#ppRoot');
    bind();
    fit();
  }

  function open() {
    if (!S.root) {
      build();
      load(true);
      return;
    }
    if (!S.draft || (Date.now() - S.t > 15000 && !dirty())) load(false);
    else { fit(); syncPreview(); }
  }

  return { open, refresh: () => load(true) };
}
