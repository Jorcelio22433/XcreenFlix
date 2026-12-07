/* XcreenFlix — segurar o dedo num título/imagem não abre o menu do navegador (link, copiar, baixar imagem) nem seleciona texto.
   Vale no celular/tablet. Campos de texto continuam normais. */
(function () {
  'use strict';
  var touch = window.matchMedia && matchMedia('(pointer:coarse)').matches;
  if (!touch) return;
  var OK = 'input,textarea,select,[contenteditable="true"],[contenteditable=""]';
  function field(t) { return t && t.closest && t.closest(OK); }

  document.documentElement.classList.add('xf-lock');
  document.addEventListener('contextmenu', function (e) { if (!field(e.target)) e.preventDefault(); }, true);
  document.addEventListener('selectstart', function (e) { if (!field(e.target)) e.preventDefault(); }, true);
  document.addEventListener('dragstart', function (e) { if (!field(e.target)) e.preventDefault(); }, true);
})();
