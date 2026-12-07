const ORIGINS = String(
  process.env.XF_PLAYER_ORIGINS ||
    "https://www.fctv33go.mom,https://jack09eo.mpaver6fuiwild.my,https://nadia81bc.mp77g69ainei3gx2voxygen.ru"
)
  .split(",")
  .map((value) => value.trim().replace(/\/+$/, ""))
  .filter(Boolean);

function first(value) {
  return Array.isArray(value) ? value[0] : value;
}

function queryValue(req, name) {
  const direct = first(req.query && req.query[name]);
  if (direct) return String(direct);
  try {
    return new URL(String(req.url || ""), "https://xcreenflix.local").searchParams.get(name) || "";
  } catch (error) {
    return "";
  }
}

async function fetchPlayer(origin, mdata, req) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(
      `${origin}/r-player-page.html?mdata=${encodeURIComponent(mdata)}`,
      {
        signal: controller.signal,
        redirect: "follow",
        headers: {
          "user-agent": String(req.headers["user-agent"] || "Mozilla/5.0"),
          accept: "text/html,application/xhtml+xml",
          "accept-language": String(req.headers["accept-language"] || "pt-PT,pt;q=0.9,en;q=0.8"),
          referer: `${origin}/`,
          origin,
        },
      }
    );
    if (!response.ok) return null;
    if (!String(response.url || "").includes("/r-player-page.html")) return null;
    const type = String(response.headers.get("content-type") || "");
    if (!type.includes("text/html")) return null;
    let html = await response.text();
    if (!/<base\s/i.test(html)) {
      html = html.replace(/<head([^>]*)>/i, `<head$1><base href="${origin}/">`);
    }
    if (!/id="xf-back"/.test(html)) {
      const proto = String(first(req.headers["x-forwarded-proto"]) || "https").split(",")[0].trim() || "https";
      const rawHost = String(first(req.headers["x-forwarded-host"]) || first(req.headers.host) || "").split(",")[0].trim();
      const host = /^[A-Za-z0-9.:-]+$/.test(rawHost) ? rawHost : "xcreenflix.vercel.app";
      const back =
        '<style>#xf-back{position:fixed;top:calc(env(safe-area-inset-top,0px) + 10px);left:10px;z-index:2147483647;display:inline-flex;align-items:center;gap:6px;padding:9px 14px;border-radius:999px;background:rgba(8,12,17,.88);color:#fff;font:700 13px/1 system-ui,-apple-system,sans-serif;text-decoration:none;border:1px solid rgba(255,255,255,.22);box-shadow:0 8px 24px rgba(0,0,0,.45);backdrop-filter:blur(10px)}#xf-back:hover{background:rgba(20,28,38,.95)}</style>' +
        `<a id="xf-back" href="${proto}://${host}/jogos/">← Voltar aos jogos</a>`;
      html = /<body([^>]*)>/i.test(html)
        ? html.replace(/<body([^>]*)>/i, `<body$1>${back}`)
        : html + back;
    }
    return html;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = async function handler(req, res) {
  const method = String(req.method || "GET").toUpperCase();
  res.setHeader("Access-Control-Allow-Origin", "*");
  if (method !== "GET" && method !== "HEAD") {
    res.statusCode = 405;
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ error: "method_not_allowed" }));
    return;
  }
  const mdata = queryValue(req, "mdata");
  if (!mdata || !/^[A-Za-z0-9+/=_-]+$/.test(mdata)) {
    res.statusCode = 400;
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ error: "invalid_mdata" }));
    return;
  }
  for (const origin of ORIGINS) {
    try {
      const html = await fetchPlayer(origin, mdata, req);
      if (!html) continue;
      res.statusCode = 200;
      res.setHeader("Cache-Control", "public, max-age=30, s-maxage=30");
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("X-Player-Origin", origin);
      if (method === "HEAD") {
        res.end();
      } else {
        res.end(html);
      }
      return;
    } catch (error) {
      // try the next official player domain
    }
  }
  res.statusCode = 502;
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify({ error: "player_unavailable" }));
};
