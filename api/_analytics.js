'use strict';

const crypto = require('crypto');
const { getFirebaseAdminAccessToken } = require('./_firebase-admin-auth');

const DATABASE_URL = String(process.env.FIREBASE_DB_URL || 'https://com-projeto-dos-adm-default-rtdb.firebaseio.com').replace(/\/+$/, '');
const PATH = String(process.env.XF_ANALYTICS_PATH || 'analytics').replace(/^\/+|\/+$/g, '');
const TIMEOUT_MS = Number(process.env.FIREBASE_TIMEOUT_MS) || 8000;
const MAX_DAYS = 30;
const MAX_PER_DAY = 20000;
const RETENTION_DAYS = 120;

const TYPES = new Set(['content', 'search', 'play', 'episode', 'series']);

function clean(value, max) {
  return String(value == null ? '' : value)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .trim()
    .slice(0, max);
}

function hash(value) {
  return crypto.createHash('sha256').update(String(value || '')).digest('hex').slice(0, 16);
}

/* Chave do dia no fuso de Angola (UTC+1), estável mesmo que o servidor esteja em UTC. */
const STATS_TZ = 'Africa/Luanda'; /* fuso dos dias e do apagamento diário (mude aqui para outro fuso) */
const PURGE_BEFORE_MIDNIGHT_MIN = 5; /* 5 min antes da meia-noite = 23:55 */

function dayKey(ts = Date.now()) {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: STATS_TZ,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toISOString().slice(0, 10);
  }
}

async function accessToken() {
  let token = null;
  try { token = await getFirebaseAdminAccessToken(); } catch (error) { throw error; }
  if (!token) throw new Error('analytics_storage_unavailable');
  return token;
}

async function dbFetch(path, options = {}, query = '') {
  const token = await accessToken();
  const suffix = query ? `&${query}` : '';
  const url = `${DATABASE_URL}/${PATH}${path}.json?access_token=${encodeURIComponent(token)}${suffix}`;
  return fetch(url, {
    ...options,
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { Accept: 'application/json', ...(options.headers || {}) }
  });
}

/* IP do visitante (só aparece no painel do administrador). 'unknown' ou valor estranho não é gravado. */
function ipOf(value) {
  const ip = clean(value, 64);
  return /^[0-9a-f:.]+$/i.test(ip) && ip !== 'unknown' ? ip : '';
}

function eventFrom(input, meta = {}) {
  const body = input && typeof input === 'object' ? input : {};
  const rawType = String(body.type || '').toLowerCase();
  const ts = Date.now();
  const uid = clean(body.uid, 80);
  const visitor = clean(body.visitor, 80) ||
    (uid ? 'u:' + uid : 'v:' + hash(`${meta.ip || ''}|${meta.ua || ''}`));
  return {
    t: ts,
    day: dayKey(ts),
    type: TYPES.has(rawType) ? rawType : 'content',
    kind: clean(body.kind, 24).toLowerCase(),
    title: clean(body.title, 160),
    id: clean(body.id, 80),
    q: clean(body.q, 120),
    path: clean(body.path, 200),
    visitor,
    uid,
    ip: ipOf(meta.ip)
  };
}


/* ---------- ciclo (7/14/30 dias) e totais semanais permanentes ----------
   /cycle  -> { days, start }   período escolhido e dia em que o ciclo começou
   /weekly -> { "YYYY-MM-DD" (segunda-feira): total de cliques da semana }
   Ao chegar o dia (start + days) os eventos antigos são apagados e o ciclo recomeça.
   Os totais semanais NÃO são apagados: alimentam o gráfico de crescimento. */
const CYCLE_DAYS = 7;
const CYCLE_OPTIONS = [CYCLE_DAYS]; /* ciclo fixo de 7 dias */
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const WEEKS_SHOWN = 12;

function dayMs(day) { return Date.parse(day + 'T00:00:00Z'); }
function shiftDay(day, n) { return new Date(dayMs(day) + n * 86400000).toISOString().slice(0, 10); }
function dayDiff(a, b) { return Math.round((dayMs(b) - dayMs(a)) / 86400000); }
function weekStart(day) {
  const wd = (new Date(dayMs(day)).getUTCDay() + 6) % 7; /* segunda = 0 */
  return shiftDay(day, -wd);
}

async function readJson(path, query = '') {
  const response = await dbFetch(path, { method: 'GET' }, query);
  if (!response.ok) return null;
  return response.json().catch(() => null);
}

async function writeJson(path, data, method = 'PUT') {
  const response = await dbFetch(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  });
  if (!response.ok) throw new Error('analytics_write_failed');
}

async function incrementWeekly(day) {
  const key = weekStart(day);
  await writeJson('/weekly', { [key]: { '.sv': { increment: 1 } } }, 'PATCH');
}

/* Total de cliques de CADA DIA, guardado para sempre em /daily/{YYYY-MM-DD}.
   Não é apagado quando o ciclo reinicia: o gráfico "Cliques por dia" e a soma da semana usam isto. */
async function incrementDaily(day) {
  await writeJson('/daily', { [day]: { '.sv': { increment: 1 } } }, 'PATCH');
}

let dailyReady = false;

/* Uma única vez: conta os eventos que já existem e guarda o total de cada dia. */
async function ensureDaily() {
  if (dailyReady) return;
  if ((await readJson('/dailyReady')) === true) { dailyReady = true; return; }
  const shallow = await readJson('/events', 'shallow=true');
  const days = shallow && typeof shallow === 'object' ? Object.keys(shallow).filter(d => DAY_RE.test(d)) : [];
  const totals = {};
  for (let i = 0; i < days.length; i += 5) {
    const parts = await Promise.all(days.slice(i, i + 5).map(async day => {
      const data = await readJson(`/events/${day}`);
      return { day, n: data && typeof data === 'object' ? Object.keys(data).length : 0 };
    }));
    parts.forEach(({ day, n }) => { if (n) totals[day] = n; });
  }
  if (Object.keys(totals).length) await writeJson('/daily', totals, 'PATCH');
  await writeJson('/dailyReady', true);
  dailyReady = true;
}

async function readDaily() {
  const raw = await readJson('/daily');
  const map = {};
  if (raw && typeof raw === 'object') {
    Object.keys(raw).forEach(k => { if (DAY_RE.test(k)) map[k] = Math.max(0, Number(raw[k]) || 0); });
  }
  return map;
}

/* ---------- Usuários mais ativos: NÃO é apagado às 23:55 ----------
   /active/{visitante} = { visitor, uid, count, last } — soma de cliques de cada visitante, para sempre.
   Tudo o mais do histórico (cartões, listas, atividade recente) é apagado todo dia. */
const ACTIVE_LIST_MAX = 1000;

function activeKey(visitor) {
  return String(visitor || 'anon').replace(/[.$#\[\]\/\s]/g, '_').slice(0, 90) || 'anon';
}

async function saveActive(event) {
  const fields = { visitor: event.visitor, last: event.t, count: { '.sv': { increment: 1 } } };
  if (event.uid) fields.uid = event.uid;
  await writeJson(`/active/${activeKey(event.visitor)}`, fields, 'PATCH');
}

let activeReady = false;

/* Uma única vez: soma os cliques que já existem por visitante, antes de o primeiro apagamento levá-los. */
async function ensureActive() {
  if (activeReady) return;
  if ((await readJson('/activeReady')) === true) { activeReady = true; return; }
  const shallow = await readJson('/events', 'shallow=true');
  const days = shallow && typeof shallow === 'object' ? Object.keys(shallow).filter(d => DAY_RE.test(d)) : [];
  const acc = {};
  for (let i = 0; i < days.length; i += 5) {
    const parts = await Promise.all(days.slice(i, i + 5).map(day => readJson(`/events/${day}`)));
    parts.forEach(data => {
      if (!data || typeof data !== 'object') return;
      Object.values(data).forEach(e => {
        if (!e || !e.visitor) return;
        const key = activeKey(e.visitor);
        const a = acc[key] || (acc[key] = { visitor: clean(e.visitor, 80), count: 0, last: 0 });
        a.count += 1;
        a.last = Math.max(a.last, Number(e.t) || 0);
        if (e.uid) a.uid = clean(e.uid, 80);
      });
    });
  }
  if (Object.keys(acc).length) await writeJson('/active', acc, 'PATCH');
  await writeJson('/activeReady', true);
  activeReady = true;
}

async function readActive() {
  const raw = await readJson('/active');
  const list = [];
  if (raw && typeof raw === 'object') {
    Object.values(raw).forEach(a => {
      if (!a || !a.visitor) return;
      list.push({ visitor: clean(a.visitor, 80), uid: clean(a.uid, 80), count: Math.max(0, Number(a.count) || 0), last: Number(a.last) || 0 });
    });
  }
  list.sort((a, b) => b.count - a.count || b.last - a.last);
  return { list: list.slice(0, ACTIVE_LIST_MAX), total: list.length };
}

/* versão anterior guardava a atividade recente à parte: apaga o que sobrou (uma vez por processo) */
let oldRecentCleared = false;
async function clearOldRecent() {
  if (oldRecentCleared) return;
  oldRecentCleared = true;
  await Promise.all(['/recent', '/recentReady'].map(p => dbFetch(p, { method: 'DELETE' }).catch(() => {})));
}

let weeklyReady = false;

/* Uma única vez: conta os eventos que já existem e guarda por semana,
   para que o histórico atual não se perca no primeiro reinício. */
async function ensureWeekly() {
  if (weeklyReady) return;
  if ((await readJson('/weeklyReady')) === true) { weeklyReady = true; return; }
  const shallow = await readJson('/events', 'shallow=true');
  const days = shallow && typeof shallow === 'object' ? Object.keys(shallow).filter(d => DAY_RE.test(d)) : [];
  const totals = {};
  for (let i = 0; i < days.length; i += 5) {
    const chunk = days.slice(i, i + 5);
    const parts = await Promise.all(chunk.map(async day => {
      const data = await readJson(`/events/${day}`);
      return { day, n: data && typeof data === 'object' ? Object.keys(data).length : 0 };
    }));
    parts.forEach(({ day, n }) => { if (n) totals[weekStart(day)] = (totals[weekStart(day)] || 0) + n; });
  }
  if (Object.keys(totals).length) await writeJson('/weekly', totals, 'PATCH');
  await writeJson('/weeklyReady', true);
  weeklyReady = true;
}

/* Todo dia às 23:55 o HISTÓRICO detalhado (cliques, pesquisas, visitantes, atividade) é apagado.
   Ficam guardados para sempre: o total de cada dia (/daily) e o total de cada semana (/weekly).
   Sem cron: roda sozinho em qualquer visita/abertura do painel. A partir das 23:55 o "limite" já é o dia
   seguinte, então tudo que é de hoje ou anterior é apagado; o que sobrar sai na próxima chamada. */
function purgeBoundary() {
  return dayKey(Date.now() + PURGE_BEFORE_MIDNIGHT_MIN * 60 * 1000);
}

async function purgeHistory() {
  await ensureWeekly();
  await ensureDaily(); /* antes do primeiro apagamento, guarda os totais do que já existe */
  await ensureActive(); /* e os usuários mais ativos, que não são apagados */
  await clearOldRecent();
  const boundary = purgeBoundary();
  const shallow = await readJson('/events', 'shallow=true');
  const stale = shallow && typeof shallow === 'object'
    ? Object.keys(shallow).filter(day => DAY_RE.test(day) && day < boundary) : [];
  await Promise.all(stale.map(day => dbFetch(`/events/${day}`, { method: 'DELETE' }).catch(() => {})));
  return stale.length;
}

async function ensureCycle() {
  await purgeHistory();
  return { days: CYCLE_DAYS, start: dayKey() };
}

function cycleInfo() {
  return { days: CYCLE_DAYS, mode: 'daily', purgeAt: '23:55', tz: STATS_TZ };
}

async function setCycleDays() {
  const error = new Error('O período é fixo: o histórico é apagado todo dia às 23:55.');
  error.status = 400; error.code = 'invalid_days';
  throw error;
}

const WD = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

/* Semanas (segunda a domingo). O total da semana é a soma dos dias guardados; o contador semanal antigo
   continua valendo para semanas que não têm os dias guardados (usa o maior dos dois). */
async function weeklySeries(daily, todayCounts) {
  const raw = await readJson('/weekly');
  const map = raw && typeof raw === 'object' ? raw : {};
  const today = dayKey();
  const thisWeek = weekStart(today);
  const counts = Object.assign({}, daily);
  Object.keys(todayCounts || {}).forEach(d => { counts[d] = Math.max(counts[d] || 0, todayCounts[d] || 0); });

  const sums = {};
  Object.keys(counts).forEach(d => { const w = weekStart(d); sums[w] = (sums[w] || 0) + counts[d]; });
  const total = w => Math.max(Math.max(0, Number(map[w]) || 0), sums[w] || 0);

  /* semana atual: soma acumulada de segunda até hoje */
  let running = 0;
  const days = WD.map((label, i) => {
    const day = shiftDay(thisWeek, i);
    const future = day > today;
    const count = future ? 0 : (counts[day] || 0);
    running += count;
    return { day, label, count, cumulative: running, future };
  });
  const current = { start: thisWeek, end: shiftDay(thisWeek, 6), days, total: Math.max(running, total(thisWeek)), closed: today > shiftDay(thisWeek, 6) };

  /* semanas anteriores: resultado final de cada uma */
  const keys = Array.from(new Set(Object.keys(map).concat(Object.keys(sums)))).filter(k => DAY_RE.test(k) && k < thisWeek).sort();
  const previous = keys.slice(-WEEKS_SHOWN).map(w => ({ week: w, total: total(w) })).filter(x => x.total > 0);
  const allTime = keys.reduce((a, w) => a + total(w), 0) + current.total;
  return { current, previous, total: allTime };
}

let lastCycleCheck = 0;

let lastCleanup = 0;

async function cleanup() {
  const response = await dbFetch('/events', { method: 'GET' }, 'shallow=true');
  if (!response.ok) return;
  const data = await response.json().catch(() => null);
  if (!data || typeof data !== 'object') return;
  const cutoff = dayKey(Date.now() - RETENTION_DAYS * 86400000);
  const stale = Object.keys(data).filter(day => /^\d{4}-\d{2}-\d{2}$/.test(day) && day < cutoff);
  await Promise.all(stale.map(day => dbFetch(`/events/${day}`, { method: 'DELETE' }).catch(() => {})));
}

async function record(input, meta = {}) {
  const event = eventFrom(input, meta);
  const response = await dbFetch(`/events/${event.day}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(event)
  });
  if (!response.ok) {
    let detail = '';
    try { detail = String(await response.text()).slice(0, 160); } catch {}
    console.error('analytics.record', response.status, detail);
    throw new Error('analytics_write_failed');
  }
  void saveActive(event).catch(error => console.error('analytics.active', error && error.message ? error.message : error));
  void incrementDaily(event.day).catch(error => console.error('analytics.daily', error && error.message ? error.message : error));
  void incrementWeekly(event.day).catch(error => console.error('analytics.weekly', error && error.message ? error.message : error));
  if (Date.now() - lastCycleCheck > 2 * 60 * 1000) {
    lastCycleCheck = Date.now();
    void ensureCycle().catch(error => console.error('analytics.cycle', error && error.message ? error.message : error));
  }
  if (Date.now() - lastCleanup > 6 * 3600 * 1000) {
    lastCleanup = Date.now();
    void cleanup().catch(() => {});
  }
  return { ok: true };
}

function bump(map, key, inc = 1) {
  map.set(key, (map.get(key) || 0) + inc);
}

async function summary() {
  const cycle = await ensureCycle();
  await ensureDaily();
  const dailyMap = await readDaily();
  const days = Math.max(1, Math.min(MAX_DAYS, cycle.days));
  const today = dayKey();
  const dayKeys = [];
  for (let i = days - 1; i >= 0; i -= 1) dayKeys.push(dayKey(Date.now() - i * 86400000));

  const query = new URLSearchParams({ orderBy: '"t"', limitToLast: String(MAX_PER_DAY) }).toString();
  const results = await Promise.all(dayKeys.map(async day => {
    try {
      let response = await dbFetch(`/events/${day}`, { method: 'GET' }, query);
      if (!response.ok) response = await dbFetch(`/events/${day}`, { method: 'GET' });
      if (!response.ok) return { day, rows: [] };
      const data = await response.json().catch(() => null);
      let rows = data && typeof data === 'object' ? Object.values(data) : [];
      if (rows.length > MAX_PER_DAY) {
        rows = rows.sort((a, b) => (Number(b && b.t) || 0) - (Number(a && a.t) || 0)).slice(0, MAX_PER_DAY);
      }
      return { day, rows };
    } catch (error) {
      console.error('analytics.summary.day', day, error && error.message ? error.message : error);
      return { day, rows: [] };
    }
  }));

  const totals = { clicks: 0, today: 0, visitors: 0, content: 0, series: 0, searches: 0, plays: 0 };
  const byType = new Map();
  const byKind = new Map();
  const perDay = [];
  const visitors = new Set();
  const contents = new Map();
  const searches = new Map();
  const recent = [];

  results.forEach(({ day, rows }) => {
    let count = 0;
    rows.forEach(raw => {
      const e = raw && typeof raw === 'object' ? raw : null;
      if (!e) return;
      const t = Number(e.t) || 0;
      if (!t) return;

      const type = TYPES.has(e.type) ? e.type : 'content';
      const kind = clean(e.kind, 24).toLowerCase();
      const uid = clean(e.uid, 80);
      const visitor = clean(e.visitor, 80) || (uid ? 'u:' + uid : 'anon');
      const title = clean(e.title, 160);
      const id = clean(e.id, 80);
      const q = clean(e.q, 120);

      count += 1;
      totals.clicks += 1;
      if (day === today) totals.today += 1;
      bump(byType, type);
      if (kind) bump(byKind, kind);
      visitors.add(visitor);

      if (type === 'search') {
        totals.searches += 1;
        const key = q.toLowerCase();
        if (key) {
          const current = searches.get(key) || { q, count: 0 };
          current.count += 1;
          searches.set(key, current);
        }
      } else {
        if (type === 'play') totals.plays += 1;
        if (type === 'content' || type === 'series' || type === 'episode') totals.content += 1;
        if (kind === 'series') totals.series += 1;
        if (title) {
          const key = `${kind}|${id || title.toLowerCase()}`;
          const current = contents.get(key) || { title, kind, id, count: 0 };
          current.count += 1;
          contents.set(key, current);
        }
      }

      recent.push({ t, day, type, kind, title, id, q, path: clean(e.path, 200), visitor, uid, ip: ipOf(e.ip) });

    });
    perDay.push({ day, count: Math.max(count, dailyMap[day] || 0) });
  });

  totals.visitors = visitors.size;
  recent.sort((a, b) => b.t - a.t);
  const activeStore = await readActive();

  const todayCounts = {};
  perDay.forEach(d => { todayCounts[d.day] = d.count; });
  const weekly = await weeklySeries(dailyMap, todayCounts).catch(() => ({ current: null, previous: [], total: 0 }));

  return {
    days,
    cycle: cycleInfo(),
    weekly,
    generatedAt: Date.now(),
    totals,
    perDay,
    byType: Array.from(byType, ([type, count]) => ({ type, count })).sort((a, b) => b.count - a.count),
    byKind: Array.from(byKind, ([kind, count]) => ({ kind, count })).sort((a, b) => b.count - a.count),
    topContent: Array.from(contents.values()).sort((a, b) => b.count - a.count || a.title.localeCompare(b.title)).slice(0, 10),
    topSearches: Array.from(searches.values()).sort((a, b) => b.count - a.count || a.q.localeCompare(b.q)).slice(0, 10),
    activeVisitors: activeStore.list,
    activeVisitorsTotal: activeStore.total,
    recent: recent.slice(0, 200)
  };
}

module.exports = { record, summary, dayKey, setCycleDays, ensureCycle, cycleInfo };
