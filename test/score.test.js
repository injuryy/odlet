import { test } from 'node:test';
import assert from 'node:assert/strict';
import { median, scoreOffers } from '../src/score.js';
import { addToHistory, routeKey } from '../src/history.js';

const now = new Date('2026-12-09T12:00:00Z');
let seq = 0;
const mk = (origin, dest, price, checkedHoursAgo = 1) => ({
  id: `ryanair:${origin}-${dest}:2027-01-${String(10 + (seq++ % 18)).padStart(2, '0')}:x${seq}`,
  source: 'ryanair', airline: 'Ryanair',
  origin: { code: origin, city: origin, country: '' }, dest: { code: dest, city: dest, country: '' },
  out: { dep: '2027-01-10T08:00:00' }, back: { dep: '2027-01-14T08:00:00' }, nights: 4,
  pricePerPerson: price, currency: 'EUR',
  priceCheckedAt: new Date(now - checkedHoursAgo * 3600e3).toISOString(),
});
const hist = (origin, dest, prices) => ({ [`${origin}-${dest}`]: prices.map((p, i) => ({ id: `h${i}`, p, t: now.toISOString() })) });

test('median', () => {
  assert.equal(median([]), null);
  assert.equal(median([5]), 5);
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([1, 2, 3, 4]), 2.5);
});

test('super podľa zľavy', () => {
  const [o] = scoreOffers([mk('BTS', 'CIA', 30)], hist('BTS', 'CIA', [79, 70, 90, 79]), now);
  assert.equal(o.baseline, 79);
  assert.equal(o.discountPct, 62);
  assert.equal(o.tier, 'super');
  assert.equal(o.stale, false);
});

test('dobrá podľa zľavy', () => {
  const [o] = scoreOffers([mk('VIE', 'LIS', 93)], hist('VIE', 'LIS', [141, 141, 150]), now);
  assert.equal(o.discountPct, 34);
  assert.equal(o.tier, 'good');
});

test('bežná cena je normal', () => {
  const [o] = scoreOffers([mk('VIE', 'LIS', 100)], hist('VIE', 'LIS', [110, 110, 110]), now);
  assert.equal(o.tier, 'normal');
});

test('bez histórie: do 40 € je super, inak bez zľavy normal', () => {
  const [a, b] = scoreOffers([mk('BTS', 'AAA', 38), mk('BTS', 'BBB', 90)], {}, now);
  const byDest = Object.fromEntries([a, b].map(o => [o.dest.code, o]));
  assert.equal(byDest.AAA.tier, 'super');
  assert.equal(byDest.AAA.baseline, null);
  assert.equal(byDest.AAA.discountPct, null);
  assert.equal(byDest.BBB.tier, 'normal');
});

test('aktuálny sken sa ráta do bežnej ceny', () => {
  const offers = [mk('BTS', 'CIA', 30), mk('BTS', 'CIA', 80), mk('BTS', 'CIA', 90)];
  const scored = scoreOffers(offers, {}, now);
  const cheap = scored.find(o => o.pricePerPerson === 30);
  assert.equal(cheap.baseline, 80);
  assert.equal(cheap.tier, 'super');
});

test('pri málo dátach trasy sa použije cieľ zo všetkých letísk', () => {
  const h = { ...hist('VIE', 'CIA', [100, 100]), ...hist('BUD', 'CIA', [100, 100]) };
  const [o] = scoreOffers([mk('BTS', 'CIA', 70)], h, now);
  assert.equal(o.baseline, 100);
  assert.equal(o.discountPct, 30);
  assert.equal(o.tier, 'good');
});

test('stará cena nie je super a je označená', () => {
  const [o] = scoreOffers([mk('BTS', 'CIA', 30, 30)], hist('BTS', 'CIA', [79, 79, 79]), now);
  assert.equal(o.stale, true);
  assert.equal(o.tier, 'good');
});

test('zoradenie: super, potom good, potom normal; v rámci podľa zľavy', () => {
  const h = { ...hist('A', 'X', [100, 100, 100]) };
  const offers = [mk('A', 'X', 95), mk('A', 'X', 75), mk('A', 'X', 50), mk('A', 'X', 30)];
  const tiers = scoreOffers(offers, h, now).map(o => o.pricePerPerson);
  assert.deepEqual(tiers, [30, 50, 75, 95]);
});

test('addToHistory neduplikuje tú istú ponuku v ten istý deň a reže staré', () => {
  const o = mk('BTS', 'CIA', 30);
  let h = addToHistory({}, [o], now);
  h = addToHistory(h, [o], new Date(now.getTime() + 3600e3));
  assert.equal(h[routeKey(o)].length, 1);
  h = addToHistory(h, [o], new Date(now.getTime() + 2 * 86400e3));
  assert.equal(h[routeKey(o)].length, 2);
  h[routeKey(o)][0].t = new Date(now.getTime() - 200 * 86400e3).toISOString();
  h = addToHistory(h, [], now);
  assert.equal(h[routeKey(o)].length, 1);
});

test('addToHistory drží najviac 200 cien na trasu', () => {
  let h = {};
  for (let i = 0; i < 250; i++) h = addToHistory(h, [mk('BTS', 'CIA', 50 + i)], now);
  assert.equal(h['BTS-CIA'].length, 200);
});

test('do 40 € na trase, kde je to bežná cena, sa neukáže', () => {
  const [o] = scoreOffers([mk('BTS', 'CIA', 35)], hist('BTS', 'CIA', [36, 38, 40]), now);
  assert.equal(o.tier, 'normal');
});
