import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { join, normalize, extname, dirname, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadSettings, saveSettings, validateSearch, cleanSearch, rollDates, DEFAULT_ORIGINS } from './src/settings.js';
import { STALE_HOURS } from './src/score.js';
import { createScanner, searchKey } from './src/scanner.js';
import { fetchRyanair } from './src/sources/ryanair.js';
import { fetchTravelpayouts } from './src/sources/travelpayouts.js';
import { flightUrl, stayLinks } from './src/links.js';
import { cityInSlovak, countryInSlovak, fold } from './src/names.js';
import { readJson, writeJson } from './src/history.js';

const ROOT = dirname(fileURLToPath(import.meta.url));
const PUBLIC = join(ROOT, 'public');
const PORT = Number(process.env.PORT) || 5173;
const MAX_PER_CITY = 2;
const MAX_OFFERS = 150;
const RESCAN_AFTER_MIN = 15;

function loadEnv() {
  try {
    for (const line of readFileSync(join(ROOT, '.env'), 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
      if (m && !(m[1] in process.env)) process.env[m[1]] = m[2];
    }
  } catch { /* .env je voliteľný */ }
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };

function send(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function readBody(req) {
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > 20_000) throw Object.assign(new Error('too large'), { status: 413 });
    chunks.push(c);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

/** Ponuky na zobrazenie: len výhodné, podľa rozpočtu a cieľa, najviac MAX_PER_CITY na mesto. */
export function viewOffers(result, search, now = new Date()) {
  if (!result) return [];
  const q = fold(search.destQuery);
  const pax = search.adults + search.children;
  const p = n => String(n).padStart(2, '0');
  // časy letov sú miestne časy letiska; porovnaj s miestnym časom (SK/okolie je v rovnakom pásme)
  const nowStr = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}T${p(now.getHours())}:${p(now.getMinutes())}`;
  const perCity = new Map();
  const out = [];
  for (const raw of result.offers) {
    // vek ceny sa počíta pri zobrazení, nie pri skene – stará cena nikdy nie je Super
    const stale = now - new Date(raw.priceCheckedAt) > STALE_HOURS * 3600e3;
    const o = stale && raw.tier === 'super' ? { ...raw, tier: 'good', stale } : { ...raw, stale };
    if (o.tier === 'normal') continue;
    if (o.out.dep.slice(0, 16) <= nowStr) continue;
    if (!search.origins.includes(o.origin.code)) continue;
    if (search.maxPricePerPerson && o.pricePerPerson > search.maxPricePerPerson) continue;
    const citySk = cityInSlovak(o.dest.city);
    const countrySk = countryInSlovak(o.dest.countryCode, o.dest.country);
    if (q && ![o.dest.city, citySk, o.dest.country, countrySk, o.dest.code].some(v => fold(v).includes(q))) continue;
    const n = perCity.get(citySk) ?? 0;
    if (n >= MAX_PER_CITY) continue;
    perCity.set(citySk, n + 1);
    out.push({
      ...o,
      dest: { ...o.dest, citySk, countrySk },
      origin: { ...o.origin, citySk: cityInSlovak(o.origin.city) },
      total: Math.round(o.pricePerPerson * pax * 100) / 100,
      flightUrl: flightUrl(o, search),
      stay: stayLinks(o, search),
    });
    if (out.length >= MAX_OFFERS) break;
  }
  return out;
}

export async function createApp({ dataDir = join(ROOT, 'data'), sources, auto = true } = {}) {
  loadEnv();
  const token = process.env.TRAVELPAYOUTS_TOKEN || '';
  sources ??= [
    { name: 'Ryanair', run: (s, o) => fetchRyanair(s, o) },
    ...(token ? [{ name: 'Travelpayouts', run: s => fetchTravelpayouts(s, { token, dataDir }) }] : []),
  ];
  let search = await loadSettings(dataDir);
  const scanner = createScanner({ dataDir, sources });
  await scanner.ready;
  const getSearch = () => (search = rollDates(search));

  const setAuto = async on => {
    if (on) scanner.startAuto(getSearch, search.autoMinutes); else scanner.stopAuto();
    await writeJson(dataDir, 'auto.json', { on });
  };
  const firstRun = (await readJson(dataDir, 'settings.json', null)) === null;
  if (auto && !firstRun && (await readJson(dataDir, 'auto.json', { on: true })).on) {
    scanner.startAuto(getSearch, search.autoMinutes);
    const last = scanner.state().lastResult;
    const old = !last || Date.now() - new Date(last.finishedAt) > RESCAN_AFTER_MIN * 60e3 || last.searchKey !== searchKey(search);
    if (old) scanner.scan(search).catch(() => {});
  }

  const state = () => {
    getSearch();
    const st = scanner.state();
    const last = st.lastResult;
    return {
      search,
      origins: DEFAULT_ORIGINS,
      hasTravelpayouts: Boolean(token),
      scan: {
        running: st.running, progress: st.progress, autoOn: st.autoOn, nextRunAt: st.nextRunAt,
        finishedAt: last?.finishedAt ?? null, errors: last?.errors ?? [], newSuper: last?.newSuper ?? [],
        matchesSearch: last ? last.searchKey === searchKey(search) : false,
        totalFound: last?.offers.length ?? 0,
        kept: Boolean(last?.kept),
      },
      offers: viewOffers(last, search),
    };
  };

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x');
      // POST len z vlastnej stránky (iná webka nesmie spúšťať hľadania)
      const origin = req.headers.origin;
      if (req.method === 'POST' && origin && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return send(res, 403, { error: 'Zakázané' });
      if (url.pathname === '/api/state' && req.method === 'GET') return send(res, 200, state());
      if (url.pathname === '/api/search' && req.method === 'POST') {
        const s = cleanSearch(await readBody(req));
        const v = validateSearch(s);
        if (!v.ok) return send(res, 400, { errors: v.errors });
        const changed = searchKey(s) !== searchKey(search);
        const minutesChanged = s.autoMinutes !== search.autoMinutes;
        search = s;
        await saveSettings(dataDir, search);
        if (minutesChanged && scanner.state().autoOn) scanner.startAuto(getSearch, search.autoMinutes);
        const last = scanner.state().lastResult;
        if (changed || !last) scanner.scan(search).catch(() => {});
        if (auto && !scanner.state().autoOn && (await readJson(dataDir, 'auto.json', { on: true })).on) scanner.startAuto(getSearch, search.autoMinutes);
        return send(res, 202, state());
      }
      if (url.pathname === '/api/scan' && req.method === 'POST') {
        scanner.scan(search).catch(() => {});
        return send(res, 202, state());
      }
      if (url.pathname === '/api/auto' && req.method === 'POST') {
        const { on } = await readBody(req);
        await setAuto(Boolean(on));
        return send(res, 200, state().scan);
      }
      if (url.pathname.startsWith('/api/')) return send(res, 404, { error: 'Nenájdené' });

      // statické súbory
      const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).replace(/^\/+/, '');
      const file = normalize(join(PUBLIC, rel));
      if (!file.startsWith(PUBLIC + sep)) { res.writeHead(404); return res.end(); }
      const body = await readFile(file).catch(() => null);
      if (!body) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); return res.end('Nenájdené'); }
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
      res.end(body);
    } catch (e) {
      const status = e.status || (e instanceof SyntaxError || e instanceof URIError ? 400 : 500);
      send(res, status, { error: 'Niečo sa pokazilo. Skús znova.' });
    }
  });

  return { server, scanner, close: () => { scanner.stopAuto(); server.close(); } };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const app = await createApp();
  app.server.listen(PORT, '127.0.0.1', () => console.log(`Odlet beží na http://localhost:${PORT}`));
}
