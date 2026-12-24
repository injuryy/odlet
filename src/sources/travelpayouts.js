import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { monthWindows, nightsBetween, politeFetchJson, dedupe, round2, sleep as realSleep, PAUSE_MS } from './util.js';

const API = 'https://api.travelpayouts.com/aviasales/v3/prices_for_dates';
const CITIES = 'https://api.travelpayouts.com/data/en/cities.json';
const AIRLINES = { W6: 'Wizz Air', W4: 'Wizz Air', W9: 'Wizz Air', FR: 'Ryanair', RK: 'Ryanair', U2: 'easyJet', EW: 'Eurowings', LO: 'LOT', OS: 'Austrian', LH: 'Lufthansa', VY: 'Vueling', TK: 'Turkish Airlines', PC: 'Pegasus', XQ: 'SunExpress', QS: 'Smartwings', OK: 'Czech Airlines', A3: 'Aegean', LX: 'Swiss', KL: 'KLM', AF: 'Air France', HV: 'Transavia', TO: 'Transavia', DY: 'Norwegian', BA: 'British Airways', IB: 'Iberia', AZ: 'ITA Airways', JU: 'Air Serbia' };
const regions = new Intl.DisplayNames(['en'], { type: 'region' });

/** Mapa kód mesta/letiska → { city, country } (stiahne sa raz a uloží do data/cities.json). */
export async function loadCities(dataDir, { fetch = globalThis.fetch } = {}) {
  const file = join(dataDir, 'cities.json');
  let list;
  try { list = JSON.parse(await readFile(file, 'utf8')); }
  catch {
    list = await politeFetchJson(CITIES, { fetch, timeoutMs: 30000 });
    await mkdir(dataDir, { recursive: true });
    await writeFile(file, JSON.stringify(list.map(c => ({ code: c.code, name: c.name, country_code: c.country_code }))));
  }
  const m = new Map();
  for (const c of list) {
    let country = c.country_code;
    try { country = regions.of(c.country_code) || country; } catch { /* nechaj kód */ }
    m.set(c.code, { city: c.name, country, countryCode: c.country_code });
  }
  return m;
}

export function parseTravelpayouts(json, cities, now = new Date()) {
  const checked = new Date(now.getTime() - 6 * 3600e3).toISOString();
  if (!Array.isArray(json?.data)) throw new Error('neočakávaný formát odpovede');
  const out = [];
  for (const d of json.data) {
    if (d.transfers > 0 || d.return_transfers > 0) continue; // len priame lety
    const o = cities.get(d.origin), c = cities.get(d.destination);
    if (!o || !c || !(d.price > 0) || !d.departure_at || !d.return_at) continue;
    const originCode = d.origin_airport || d.origin, destCode = d.destination_airport || d.destination;
    const outDay = d.departure_at.slice(0, 10), backDay = d.return_at.slice(0, 10);
    out.push({
      id: `travelpayouts:${originCode}-${destCode}:${outDay}:${backDay}`,
      source: 'travelpayouts',
      airline: AIRLINES[d.airline] || d.airline,
      origin: { code: originCode, ...o },
      dest: { code: destCode, ...c },
      out: { dep: d.departure_at.slice(0, 19), arr: null, flightNo: d.flight_number ? `${d.airline}${d.flight_number}` : null },
      back: { dep: d.return_at.slice(0, 19), arr: null, flightNo: null },
      nights: nightsBetween(outDay, backDay),
      pricePerPerson: round2(d.price),
      currency: 'EUR',
      priceCheckedAt: checked,
      bookUrl: d.link ? `https://www.aviasales.com${d.link}` : null,
    });
  }
  return out;
}

export async function fetchTravelpayouts(search, { fetch = globalThis.fetch, sleep = realSleep, token, cities, dataDir, now = new Date() } = {}) {
  if (!token) return { offers: [], errors: [] };
  const errors = [];
  const offers = [];
  const failed = [];
  const windows = monthWindows(search.dateFrom, search.dateTo);
  try { cities ??= await loadCities(dataDir, { fetch }); }
  catch (e) {
    return {
      offers: [], errors: [`Travelpayouts (zoznam miest): ${e.message}`],
      failed: search.origins.flatMap(origin => windows.map(w => ({ source: 'travelpayouts', origin, ...w }))),
    };
  }
  let n = 0;
  for (const origin of search.origins) {
    for (const w of windows) {
      if (n++ > 0) await sleep(PAUSE_MS);
      const q = new URLSearchParams({
        origin, departure_at: w.from.slice(0, 7), one_way: 'false', direct: 'true',
        currency: 'eur', sorting: 'price', limit: '1000', token,
      });
      try {
        const json = await politeFetchJson(`${API}?${q}`, { fetch });
        offers.push(...parseTravelpayouts(json, cities, now));
      } catch (e) {
        errors.push(`Travelpayouts (${origin}, ${w.from.slice(0, 7)}): ${e.message}`);
        failed.push({ source: 'travelpayouts', origin, ...w });
      }
    }
  }
  const ok = dedupe(offers).filter(o =>
    o.nights >= search.minNights && o.nights <= search.maxNights &&
    o.out.dep.slice(0, 10) >= search.dateFrom && o.out.dep.slice(0, 10) <= search.dateTo);
  return { offers: ok, errors, failed };
}
