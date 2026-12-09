import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseTravelpayouts, fetchTravelpayouts } from '../src/sources/travelpayouts.js';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/tp-prices.json', import.meta.url)));
const cities = new Map([
  ['BUD', { city: 'Budapest', country: 'Hungary' }],
  ['LIS', { city: 'Lisbon', country: 'Portugal' }],
  ['TFS', { city: 'Tenerife', country: 'Spain' }],
]);
const now = new Date('2026-12-09T12:00:00Z');

test('parseTravelpayouts prevedie dáta na ponuky', () => {
  const offers = parseTravelpayouts(fixture, cities, now);
  const o = offers.find(x => x.dest.code === 'LIS');
  assert.equal(o.source, 'travelpayouts');
  assert.equal(o.airline, 'Wizz Air');
  assert.equal(o.origin.city, 'Budapest');
  assert.equal(o.dest.city, 'Lisbon');
  assert.equal(o.pricePerPerson, 112);
  assert.equal(o.nights, 5);
  assert.equal(o.out.flightNo, 'W62365');
  assert.equal(o.bookUrl, 'https://www.aviasales.com/search/BUD0603LIS11031?t=W6');
  assert.equal(o.priceCheckedAt, new Date(now.getTime() - 6 * 3600e3).toISOString());
  assert.equal(o.id, 'travelpayouts:BUD-LIS:2027-03-06:2027-03-11');
});

test('parseTravelpayouts preskočí lety s prestupom a neznáme mestá', () => {
  const codes = parseTravelpayouts(fixture, cities, now).map(o => o.dest.code);
  assert.ok(!codes.includes('XXX'));
});

test('fetchTravelpayouts bez kľúča nič nevolá', async () => {
  let called = false;
  const r = await fetchTravelpayouts({ origins: ['BUD'] }, { fetch: async () => { called = true; }, token: '' });
  assert.deepEqual(r, { offers: [], errors: [] });
  assert.equal(called, false);
});

test('fetchTravelpayouts volá API po mesiacoch a filtruje noci', async () => {
  const urls = [];
  const fetch = async url => { urls.push(new URL(url)); return { ok: true, status: 200, json: async () => fixture }; };
  const search = { origins: ['BUD'], dateFrom: '2027-03-01', dateTo: '2027-03-31', minNights: 2, maxNights: 7, adults: 1, children: 0 };
  const { offers, errors } = await fetchTravelpayouts(search, { fetch, sleep: async () => {}, token: 'abc', cities, now });
  assert.deepEqual(errors, []);
  const q = Object.fromEntries(urls[0].searchParams);
  assert.equal(urls[0].pathname, '/aviasales/v3/prices_for_dates');
  assert.equal(q.origin, 'BUD');
  assert.equal(q.departure_at, '2027-03');
  assert.equal(q.one_way, 'false');
  assert.equal(q.currency, 'eur');
  assert.equal(q.token, 'abc');
  assert.deepEqual(offers.map(o => o.dest.code), ['LIS']); // TFS má 19 nocí
});

test('Travelpayouts: zmenený formát je chyba', () => {
  assert.throws(() => parseTravelpayouts({ foo: 1 }, cities, now), /formát/);
});
