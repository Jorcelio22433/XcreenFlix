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
    const sTok = q.get('s');
    let target;
    if (sTok) {
      const sp = lib.verifyToken(sTok);
      if (!sp || !sp.u) return lib.sendJson(res, { ok: false, error: 'token invalido' }, 401);
      target = sp.u;
    } else {
      const t = q.get('t');
      const i = q.get('i');
      const f = q.get('f');
      const hasF = f !== null && f !== '';
      const payload = lib.verifyToken(t);
      if (!payload) return lib.sendJson(res, { ok: false, error: 'token invalido' }, 401);
      if (i === null) return lib.sendJson(res, { ok: false, error: 'parametros' }, 400);

      const { cfg } = await lib.fetchConfig(payload.u);
      let conf = cfg;
      if (hasF) {
        conf = (cfg.fontes || [])[Number(f)];
        if (!conf) return lib.sendJson(res, { ok: false, error: 'fonte invalida' }, 404);
      }

      if (i === 'init') {
        target = conf.cursor;
        if (!target) return lib.sendJson(res, { ok: false, error: 'sem init' }, 404);
      } else {
        const segs = conf.results || [];
        const n = Number(i);
        if (!Number.isInteger(n) || n < 0 || n >= segs.length) return lib.sendJson(res, { ok: false, error: 'segmento invalido' }, 404);
        target = segs[n].href;
      }
    }

    const data = lib.oracleDecrypt(await lib.fetchBytes(target, { limit: 64 * 1024 * 1024 }));

    let start = 0;
    let end = data.length - 1;
    let status = 200;
    const range = String(req.headers.range || '');
    if (/^bytes=/.test(range)) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (m) {
        if (m[1]) start = Number(m[1]);
        if (m[2]) end = Number(m[2]);
        if (!m[1] && m[2]) {
          start = Math.max(0, data.length - Number(m[2]));
          end = data.length - 1;
        }
        if (start < 0 || start >= data.length || end < start) {
          res.statusCode = 416;
          res.setHeader('Content-Range', 'bytes */' + data.length);
          return res.end();
        }
        if (end > data.length - 1) end = data.length - 1;
        status = 206;
      }
    }

    const chunk = data.subarray(start, end + 1);
    res.statusCode = status;
    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Length', chunk.length);
    if (status === 206) res.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + data.length);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    if (String(req.method || 'GET').toUpperCase() === 'HEAD') return res.end();
    res.end(chunk);
  } catch (e) {
    if (!res.headersSent) lib.sendJson(res, { ok: false, error: String(e.message || e) }, 500);
    else try { res.end(); } catch (_) {}
  }
};
