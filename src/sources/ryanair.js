import { monthWindows, plusDays, nightsBetween, politeFetchJson, dedupe, round2, sleep as realSleep, PAUSE_MS } from './util.js';

const API = 'https://services-api.ryanair.com/farfnd/v4/roundTripFares';

const place = a => ({ code: a.iataCode, city: a.city?.name || a.name, country: a.countryName, countryCode: (a.city?.countryCode || '').toUpperCase() || null });

export function parseRyanair(json, origin) {
  if (!Array.isArray(json?.fares)) throw new Error('neočakávaný formát odpovede');
  const out = [];
  for (const f of json.fares) {
    try {
      const ob = f.outbound, ib = f.inbound;
      const price = f.summary?.price?.value ?? (ob.price.value + ib.price.value);
      if (!(price > 0)) continue;
      const checked = Math.min(ob.priceUpdated || Date.now(), ib.priceUpdated || Date.now());
      const dest = place(ob.arrivalAirport);
      out.push({
        id: `ryanair:${origin}-${dest.code}:${ob.departureDate.slice(0, 10)}:${ib.departureDate.slice(0, 10)}`,
        source: 'ryanair',
        airline: 'Ryanair',
        origin: { ...place(ob.departureAirport), code: origin },
        dest,
        out: { dep: ob.departureDate, arr: ob.arrivalDate ?? null, flightNo: ob.flightNumber ?? null },
        back: { dep: ib.departureDate, arr: ib.arrivalDate ?? null, flightNo: ib.flightNumber ?? null },
        nights: nightsBetween(ob.departureDate, ib.departureDate),
        pricePerPerson: round2(price),
        currency: f.summary?.price?.currencyCode || 'EUR',
        priceCheckedAt: new Date(checked).toISOString(),
        bookUrl: null,
      });
    } catch { /* neúplný záznam – preskoč */ }
  }
  if (json.fares.length > 0 && out.length < json.fares.length / 2) throw new Error('neočakávaný formát odpovede');
  return out;
}

export async function fetchRyanair(search, { fetch = globalThis.fetch, sleep = realSleep, onProgress } = {}) {
  const offers = [];
  const errors = [];
  const windows = monthWindows(search.dateFrom, search.dateTo);
  const total = search.origins.length * windows.length;
  let n = 0;
  for (const origin of search.origins) {
    for (const w of windows) {
      if (n > 0) await sleep(PAUSE_MS);
      n++;
      const q = new URLSearchParams({
        departureAirportIataCode: origin,
        outboundDepartureDateFrom: w.from,
        outboundDepartureDateTo: w.to,
        inboundDepartureDateFrom: plusDays(w.from, search.minNights),
        inboundDepartureDateTo: plusDays(w.to, search.maxNights),
        durationFrom: String(search.minNights),
        durationTo: String(search.maxNights),
        currency: 'EUR',
        market: 'sk-sk',
      });
      try {
        const json = await politeFetchJson(`${API}?${q}`, { fetch });
        offers.push(...parseRyanair(json, origin));
      } catch (e) {
        errors.push(`Ryanair (${origin}, ${w.from.slice(0, 7)}): ${e.message}`);
      }
      onProgress?.(n / total);
    }
  }
  const ok = dedupe(offers).filter(o => o.nights >= search.minNights && o.nights <= search.maxNights);
  return { offers: ok, errors };
}
