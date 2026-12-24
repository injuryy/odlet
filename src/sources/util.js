export const PAUSE_MS = 1500;
export const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

export const sleep = ms => new Promise(r => setTimeout(r, ms));

const toUTC = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
const fmt = t => new Date(t).toISOString().slice(0, 10);

/** 'YYYY-MM-DD' + n dní. */
export const plusDays = (s, n) => fmt(toUTC(s) + n * 86400000);

/** Počet nocí medzi dvoma dátumami/časmi (podľa kalendárnych dní). */
export const nightsBetween = (a, b) => Math.round((toUTC(b) - toUTC(a)) / 86400000);

/** Rozdelí obdobie na kalendárne mesiace. */
export function monthWindows(from, to) {
  const out = [];
  let cur = from;
  while (cur <= to) {
    const y = +cur.slice(0, 4), m = +cur.slice(5, 7);
    const last = fmt(Date.UTC(y, m, 0));
    const end = last < to ? last : to;
    out.push({ from: cur, to: end });
    cur = plusDays(end, 1);
  }
  return out;
}

export async function politeFetchJson(url, { fetch = globalThis.fetch, timeoutMs = 15000, headers = {} } = {}) {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: 'application/json', ...headers },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
  return res.json();
}

export function dedupe(offers) {
  const m = new Map();
  for (const o of offers) {
    const prev = m.get(o.id);
    if (!prev || o.pricePerPerson < prev.pricePerPerson) m.set(o.id, o);
  }
  return [...m.values()];
}

export const round2 = n => Math.round(n * 100) / 100;
