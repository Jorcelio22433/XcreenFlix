const assert = require('assert');
const { resolveHyperSources, parseSearch, playerToken } = require('../api/_hyper');

const token = Buffer.from('1795625508|c:movie:teste-dublado').toString('base64url') + '.assinatura';
const searchHtml = '<div class="grid"><a class="card" href="/filmes/teste-dublado"><div class="poster"><img alt="Pôster de Teste Dublado"><span class="tag">Filme</span></div><span class="title">Teste Dublado<span class="year">2026</span></span></a></div>';
const pageHtml = `<script>self.__next_f.push([1,"{\\"token\\":\\"${token}\\"}"])</script>`;

function response(status, text) {
  return { status, ok: status >= 200 && status < 300, text: async () => text, url: '' };
}

(async () => {
  assert.strictEqual(parseSearch(searchHtml)[0].slug, 'teste-dublado');
  assert.strictEqual(playerToken(pageHtml), token);

  const originalFetch = global.fetch;
  global.fetch = async url => {
    if (String(url).includes('/busca?q=')) return response(200, searchHtml);
    if (String(url).includes('/filmes/teste-dublado/assistir')) return response(200, pageHtml);
    if (String(url).includes('/api/play?t=')) {
      return response(200, JSON.stringify({
        sources: [
          { id: 1, kind: 'file', audio: 'sub', audio_label: 'Legendado', quality: '1080p', format: 'mp4', url: 'https://s3.us-east-2.wasabisys.com/legendado.mp4' },
          { id: 2, kind: 'file', audio: 'dub', audio_label: 'Dublado', quality: '1080p', format: 'mp4', url: 'https://s3.us-east-2.wasabisys.com/dublado.mp4' }
        ]
      }));
    }
    return response(404, '');
  };

  const data = await resolveHyperSources({ kind: 'filmes', title: 'Teste Dublado', year: 2026 });
  assert(data && data.sources.length === 1, 'Hyper devolve uma fonte');
  assert.strictEqual(data.sources[0].audio, 'dub', 'só a fonte dublada é usada');
  assert.strictEqual(data.sources[0].server, 'Hyper', 'fonte identificada como Hyper');
  assert.strictEqual(data.sources[0].id, 'hyper-2', 'id da fonte dublada preservado');

  global.fetch = async url => {
    if (String(url).includes('/busca?q=')) return response(200, searchHtml.replace('Teste Dublado', 'Teste Só Legendado'));
    if (String(url).includes('/filmes/teste-dublado/assistir')) return response(200, pageHtml);
    if (String(url).includes('/api/play?t=')) {
      return response(200, JSON.stringify({ sources: [{ id: 1, kind: 'file', audio: 'sub', audio_label: 'Legendado', url: 'https://s3.us-east-2.wasabisys.com/legendado.mp4' }] }));
    }
    return response(404, '');
  };

  const noDub = await resolveHyperSources({ kind: 'filmes', title: 'Teste Só Legendado', year: 2026 });
  assert.strictEqual(noDub, null, 'sem dublado não há fonte Hyper');

  global.fetch = originalFetch;
  console.log('hyper tests: PASS');
})().catch(error => { console.error(error); process.exitCode = 1; });
