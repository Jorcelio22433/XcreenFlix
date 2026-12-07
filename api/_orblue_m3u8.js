const lib = require('./_orblue_lib');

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

    const f = q.get('f');
    const hasF = f !== null && f !== '';
    const { cfg } = await lib.fetchConfig(payload.u);
    let conf = cfg;
    if (hasF) {
      conf = (cfg.fontes || [])[Number(f)];
      if (!conf) return lib.sendJson(res, { ok: false, error: 'fonte invalida' }, 404);
    }
    const segs = conf.results || [];
    if (!segs.length) return lib.sendJson(res, { ok: false, error: 'sem segmentos' }, 404);

    const maxd = Math.max(...segs.map(r => Number(r.score || 0)), Number(conf.perPage) || 6, 6);
    const segExp = Date.now() + 6 * 60 * 60 * 1000;
    const signSeg = href => encodeURIComponent(lib.signToken({ u: String(href), seg: 1, exp: segExp }));
    const lines = [
      '#EXTM3U',
      '#EXT-X-VERSION:7',
      '#EXT-X-TARGETDURATION:' + Math.ceil(maxd),
      '#EXT-X-MEDIA-SEQUENCE:0',
      '#EXT-X-PLAYLIST-TYPE:VOD',
      '#EXT-X-INDEPENDENT-SEGMENTS'
    ];
    if (conf.cursor) lines.push('#EXT-X-MAP:URI="/api/play?ob=seg&s=' + signSeg(conf.cursor) + '"');
    segs.forEach(r => {
      lines.push('#EXTINF:' + Number(r.score || 0).toFixed(6) + ',');
      lines.push('/api/play?ob=seg&s=' + signSeg(r.href));
    });
    lines.push('#EXT-X-ENDLIST');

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
