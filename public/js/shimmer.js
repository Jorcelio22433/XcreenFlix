/* XcreenFlix — o shimmer de troca de tela foi removido (nada aparece ao tocar num link).
   Este arquivo só existe para não quebrar páginas/caches antigos: limpa qualquer resto do esqueleto. */
(function () {
  try { sessionStorage.removeItem('xf-shim'); } catch (e) {}
  var clean = function () { var n = document.querySelectorAll('.xs'); for (var i = 0; i < n.length; i++) n[i].remove(); };
  clean(); addEventListener('pageshow', clean);
})();
