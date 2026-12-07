/* XcreenFlix — preferências do Início (o que aparece na Home). Guardadas só neste aparelho. */
(function () {
  'use strict';
  var KEY = 'xf:prefs', REG = 'xf:sections';
  var DEF = { banner: true, continuar: true, episodios: true, secoes: true, anim: true, autoplay: true, hidden: [], quality: 'padrao', zoom: 100, font: 'padrao', bg: 'padrao' };

  function slug(t) {
    return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }
  function read() {
    var p = {};
    try { p = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) {}
    var o = {};
    for (var k in DEF) o[k] = (k in p) ? p[k] : DEF[k];
    if (!Array.isArray(o.hidden)) o.hidden = [];
    return o;
  }
  function write(p) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) {} }

  window.XFPrefs = { KEY: KEY, REG: REG, DEF: DEF, slug: slug, read: read, write: write };

  var hero = null;
  function put(el, show) { if (el) el.classList.toggle('xf-off', !show); }
  function rows() {
    return Array.prototype.slice.call(document.querySelectorAll('main section.row')).filter(function (s) {
      return s.id !== 'cw' && s.id !== 'ultimos-episodios';
    });
  }

  var lastReg = '';
  function apply() {
    var p = read();
    put(document.querySelector('#inicio.hero'), p.banner !== false);
    document.body.classList.toggle('xf-nohero', p.banner === false);
    put(document.getElementById('cw'), p.continuar !== false);
    put(document.getElementById('ultimos-episodios'), p.episodios !== false);
    var reg = [];
    rows().forEach(function (s) {
      var h = s.querySelector('h2');
      if (!h) return;
      var k = slug(h.textContent);
      if (!k) return;
      reg.push({ key: k, title: h.textContent.trim() });
      put(s, p.secoes !== false && p.hidden.indexOf(k) < 0);
    });
    var js = JSON.stringify(reg);
    if (reg.length && js !== lastReg) { lastReg = js; try { localStorage.setItem(REG, js); } catch (e) {} }
  }

  function start() {
    var main = document.querySelector('main');
    if (!main) return;
    apply();
    var timer = 0;
    new MutationObserver(function () {
      if (timer) return;
      timer = setTimeout(function () { timer = 0; apply(); }, 120);
    }).observe(main, { childList: true, subtree: true });
    window.addEventListener('pageshow', apply);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
