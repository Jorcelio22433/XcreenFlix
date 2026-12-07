const assert = require('assert');
const { resolveHyperSources } = require('../api/_hyper');

const overview = 'Após a filha de Wang Wei ser sequestrada por uma rede criminosa e ele não receber ajuda da polícia corrupta, Wei decide encontrá-la por conta própria. Seu único aliado é Navin, um jornalista implacável cuja esposa desapareceu misteriosamente.';
const token = Buffer.from('1795631724|c:movie:furia-incansavel-teste').toString('base64url') + '.assinatura';
const searchHtml = '<a class="card" href="/filmes/furia-incansavel-teste"><div class="poster"><img alt="Pôster de Fúria Incansável"><span class="tag">Filme</span></div><span class="title">Fúria Incansável<span class="year">2026</span></span></a>';
const detailHtml = `<div class="dt-overview"><p>${overview}</p></div>`;
const playHtml = `<script>self.__next_f.push([1,"{\\"token\\":\\"${token}\\"}"])</script>`;

function response(status, text) {
  return { status, ok: status >= 200 && status < 300, text: async () => text, url: '' };
}

(async () => {
  const originalFetch = global.fetch;
  global.fetch = async url => {
    const target = String(url);
    if (target.includes('/busca?q=')) return response(200, searchHtml);
    if (target.endsWith('/filmes/furia-incansavel-teste')) return response(200, detailHtml);
    if (target.includes('/filmes/furia-incansavel-teste/assistir')) return response(200, playHtml);
    if (target.includes('/api/play?t=')) {
      return response(200, JSON.stringify({ sources: [{ id: 9, kind: 'file', audio: 'dub', audio_label: 'Dublado', quality: '1080p', format: 'mp4', url: 'https://s3.us-east-2.wasabisys.com/dublado.mp4' }] }));
    }
    return response(404, '');
  };

  const data = await resolveHyperSources({ kind: 'filmes', slug: '20901', title: 'The Furious Test', overview });
  assert(data, 'encontra pelo texto da sinopse quando o título é traduzido');
  assert.strictEqual(data.slug, 'furia-incansavel-teste');
  assert.strictEqual(data.sources[0].audio, 'dub');
  assert.strictEqual(data.sources[0].server, 'Hyper');

  global.fetch = originalFetch;
  console.log('hyper overview tests: PASS');
})().catch(error => { console.error(error); process.exitCode = 1; });
