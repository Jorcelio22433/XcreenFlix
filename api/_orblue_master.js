const lib = require('./_orblue_lib');

const ISO = { 0: 'und', 1: 'por', 2: 'eng', 3: 'spa', 4: 'jpn', 5: 'fra', 6: 'deu', 7: 'ita', 8: 'kor', 9: 'rus', 10: 'zho', 11: 'ara' };
const NAMES = { por: 'Português', eng: 'Inglês', spa: 'Espanhol', jpn: 'Japonês', fra: 'Francês', deu: 'Alemão', ita: 'Italiano', kor: 'Coreano', rus: 'Russo', zho: 'Chinês', ara: 'Árabe', und: 'Original' };

function isoOf(f) {
  const tag = Number.isFinite(Number(f && f.tag)) ? Number(f.tag) : 0;
  return ISO[tag] || 'und';
}

function pickDefault(fontes, wanted) {
  if (!wanted) return -1;
  let idx = fontes.findIndex(f => isoOf(f) === wanted);
  if (idx >= 0) return idx;
  if (wanted === 'por') return -1;
  idx = fontes.findIndex(f => isoOf(f) !== 'por');
  return idx;
}

module.exports = async (req, res) => {
  lib.cors(res);
  if (String(req.method || 'GET').toUpperCase() === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }
  try {
    const q = lib.query(req);
    const t = q.get('t');
    const payload = lib.verifyToken(t);
    if (!payload) return lib.sendJson(res, { ok: false, error: 'token invalido' }, 401);

    const { cfg } = await lib.fetchConfig(payload.u);
    const fontes = Array.isArray(cfg.fontes) ? cfg.fontes.filter(f => f && Array.isArray(f.results) && f.results.length) : [];
    const te = encodeURIComponent(t);
    const lines = ['#EXTM3U', '#EXT-X-VERSION:7', '#EXT-X-INDEPENDENT-SEGMENTS'];

    if (fontes.length) {
      const defIdx = pickDefault(fontes, payload.a);
      const anyDef = fontes.some(f => f.def === true);
      fontes.forEach((f, i) => {
        const iso = isoOf(f);
        const name = NAMES[iso] || ('Áudio ' + (i + 1));
        const isDef = defIdx >= 0 ? i === defIdx : (f.def === true || (!anyDef && i === 0));
        lines.push('#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="' + name + '",LANGUAGE="' + iso + '",DEFAULT=' + (isDef ? 'YES' : 'NO') + ',AUTOSELECT=YES,URI="/api/play?ob=m3u8&t=' + te + '&f=' + i + '"');
      });
      lines.push('#EXT-X-STREAM-INF:BANDWIDTH=3000000,CODECS="avc1.64001f",AUDIO="aud"');
      lines.push('/api/play?ob=m3u8&t=' + te);
    } else {
      lines.push('#EXT-X-STREAM-INF:BANDWIDTH=5000000,AVERAGE-BANDWIDTH=4000000,RESOLUTION=1280x720,CODECS="avc1.64001f,mp4a.40.2"');
      lines.push('/api/play?ob=m3u8&t=' + te);
    }

    const body = Buffer.from(lines.join('\n') + '\n');
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
    res.setHeader('Content-Length', body.length);
    res.setHeader('Cache-Control', 'no-store');
    if (String(req.method || 'GET').toUpperCase() === 'HEAD') return res.end();
    res.end(body);
  } catch (e) {
    if (!res.headersSent) lib.sendJson(res, { ok: false, error: String(e.message || e) }, 500);
    else try { res.end(); } catch (_) {}
  }
};
