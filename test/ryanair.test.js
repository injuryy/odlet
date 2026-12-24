import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseRyanair, fetchRyanair } from '../src/sources/ryanair.js';
import { monthWindows } from '../src/sources/util.js';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/ryanair-roundtrip.json', import.meta.url)));

test('parseRyanair prevedie odpoveď na ponuky', () => {
  const offers = parseRyanair(fixture, 'BTS');
  assert.equal(offers.length, 3);
  const o = offers[0];
  assert.equal(o.source, 'ryanair');
  assert.equal(o.airline, 'Ryanair');
  assert.equal(o.origin.code, 'BTS');
  assert.equal(o.dest.code, 'SUF');
  assert.equal(o.dest.city, 'Lamezia');
  assert.equal(o.dest.country, 'Italy');
  assert.equal(o.pricePerPerson, 29.98);
  assert.equal(o.currency, 'EUR');
  assert.equal(o.nights, 7);
  assert.equal(o.out.flightNo, 'FR5761');
  assert.equal(o.out.dep, '2027-01-10T07:55:00');
  assert.equal(o.back.dep, '2027-01-17T10:15:00');
  assert.equal(o.priceCheckedAt, new Date(1796803410000).toISOString());
  assert.equal(o.id, 'ryanair:BTS-SUF:2027-01-10:2027-01-17');
});

test('parseRyanair zvládne prázdny zoznam', () => {
  assert.deepEqual(parseRyanair({ fares: [] }, 'BTS'), []);
});

test('monthWindows rozdelí obdobie po mesiacoch', () => {
  assert.deepEqual(monthWindows('2026-12-10', '2027-02-15'), [
    { from: '2026-12-10', to: '2026-12-31' },
    { from: '2027-01-01', to: '2027-01-31' },
    { from: '2027-02-01', to: '2027-02-15' },
  ]);
  assert.deepEqual(monthWindows('2027-03-05', '2027-03-06'), [{ from: '2027-03-05', to: '2027-03-06' }]);
});

const search = {
  origins: ['BTS', 'VIE'], dateFrom: '2027-01-10', dateTo: '2027-02-20',
  minNights: 2, maxNights: 7, adults: 1, children: 0, maxPricePerPerson: 60, destQuery: '',
};

test('fetchRyanair volá správne URL, robí pauzy a prežije chybu', async () => {
  const urls = [];
  const sleeps = [];
  const fetch = async url => {
    urls.push(new URL(url));
    if (urls.length === 2) throw new Error('timeout');
    return { ok: true, status: 200, json: async () => fixture };
  };
  const { offers, errors } = await fetchRyanair(search, { fetch, sleep: async ms => sleeps.push(ms) });
  assert.equal(urls.length, 4); // 2 letiská × 2 mesiace
  assert.equal(errors.length, 1);
  assert.match(errors[0], /Ryanair/);
  assert.equal(offers.length, 6); // BTS 3 + VIE 3 (druhý VIE mesiac vráti tie isté = duplikáty)
  assert.ok(sleeps.length >= 3 && sleeps.every(ms => ms >= 1500));

  const u = urls[0];
  assert.equal(u.origin + u.pathname, 'https://services-api.ryanair.com/farfnd/v4/roundTripFares');
  const q = Object.fromEntries(u.searchParams);
  assert.equal(q.departureAirportIataCode, 'BTS');
  assert.equal(q.outboundDepartureDateFrom, '2027-01-10');
  assert.equal(q.outboundDepartureDateTo, '2027-01-31');
  assert.equal(q.inboundDepartureDateFrom, '2027-01-12');
  assert.equal(q.inboundDepartureDateTo, '2027-02-07');
  assert.equal(q.durationFrom, '2');
  assert.equal(q.durationTo, '7');
  assert.equal(q.currency, 'EUR');
  assert.equal(q.market, 'sk-sk');
  assert.equal(q.priceValueTo, undefined); // rozpočet filtruje server, význam parametra pri spiatočných nie je istý
});

test('fetchRyanair zahodí ponuky mimo zadaných nocí a duplikáty', async () => {
  const fetch = async () => ({ ok: true, status: 200, json: async () => fixture });
  const { offers } = await fetchRyanair({ ...search, origins: ['BTS'], dateTo: '2027-01-31', maxNights: 5 }, { fetch, sleep: async () => {} });
  assert.deepEqual(offers.map(o => o.dest.code).sort(), ['MXP', 'PMO']);
});

test('zmenený formát odpovede je chyba, nie ticho', async () => {
  assert.throws(() => parseRyanair({ something: [] }, 'BTS'), /formát/);
  assert.throws(() => parseRyanair({ fares: [{ x: 1 }, { y: 2 }] }, 'BTS'), /formát/);
  const fetch = async () => ({ ok: true, status: 200, json: async () => ({ nove: true }) });
  const { offers, errors } = await fetchRyanair({ ...search, origins: ['BTS'], dateTo: '2027-01-31' }, { fetch, sleep: async () => {} });
  assert.equal(offers.length, 0);
  assert.match(errors[0], /formát/);
});

test('po odmietnutí (429/403) sa už ďalšie požiadavky neposielajú', async () => {
  for (const status of [429, 403]) {
    let calls = 0;
    const fetch = async () => { calls++; return { ok: false, status, json: async () => ({}) }; };
    const { errors, failed } = await fetchRyanair(search, { fetch, sleep: async () => {} });
    assert.equal(calls, 1);
    assert.match(errors[0], new RegExp(status));
    assert.equal(failed.length, 4); // celé hľadanie je označené ako neprečítané
  }
});

test('fetchRyanair povie, ktoré letisko a mesiac zlyhali', async () => {
  let n = 0;
  const fetch = async () => { if (++n === 2) throw new Error('timeout'); return { ok: true, status: 200, json: async () => fixture }; };
  const { failed } = await fetchRyanair(search, { fetch, sleep: async () => {} });
  assert.deepEqual(failed, [{ source: 'ryanair', origin: 'BTS', from: '2027-02-01', to: '2027-02-20' }]);
});

test('cena v inej mene sa nevydáva za eurá', () => {
  const json = structuredClone(fixture);
  json.fares[0].summary.price.currencyCode = 'PLN';
  assert.equal(parseRyanair(json, 'BTS').length, fixture.fares.length - 1);
});
