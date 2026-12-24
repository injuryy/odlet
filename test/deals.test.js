import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDeals } from '../src/deals.js';

const now = new Date('2026-12-20T12:00:00Z');
const hoursAgo = h => new Date(now - h * 3600e3).toISOString();
const offer = (origin, dest, day, price, extra = {}) => ({
  id: `ryanair:${origin}-${dest}:${day}:x`, source: 'ryanair', airline: 'Ryanair',
  origin: { code: origin, city: origin }, dest: { code: dest, city: dest },
  out: { dep: `${day}T08:00:00` }, back: { dep: `${day}T20:00:00` }, nights: 3,
  pricePerPerson: price, priceCheckedAt: hoursAgo(1), ...extra,
});
const old = (...a) => ({ baseline: 100, discountPct: 70, tier: 'super', ...offer(...a) });
const prevAt = (h, offers) => ({ generatedAt: hoursAgo(h), nextUpdateAt: hoursAgo(h - 4), totalFound: 9, errors: [], offers });
const build = (prev, scan, history = {}) => buildDeals({ prev, scan, history, now, updateHours: 4, toPublic: o => o });
const failBTS = { source: 'ryanair', origin: 'BTS', from: '2027-01-01', to: '2027-01-31' };
const ids = d => d.offers.map(o => o.id.split(':')[1]);

test('výpadok jedného letiska nezmaže jeho minulé ponuky a nechá im pôvodný čas', () => {
  const prev = prevAt(5, [old('BTS', 'CIA', '2027-01-10', 25, { priceCheckedAt: hoursAgo(7) }), old('BTS', 'MXP', '2027-02-10', 25), old('VIE', 'PMO', '2027-01-10', 25)]);
  const { deals } = build(prev, { offers: [offer('VIE', 'AGP', '2027-01-12', 30)], errors: ['x'], failed: [failBTS] });
  // BTS január zlyhal → ostáva; BTS február a VIE sa prečítali → staré ponuky už neplatia
  assert.deepEqual(ids(deals).sort(), ['BTS-CIA', 'VIE-AGP']);
  const kept = deals.offers.find(o => o.origin.code === 'BTS');
  assert.equal(kept.priceCheckedAt, hoursAgo(7));
  assert.equal(kept.keptFrom, hoursAgo(5));
});

test('ponechaná ponuka vyprší po 24 hodinách, aj keď sa medzitým ponechala viackrát', () => {
  const scan = { offers: [offer('VIE', 'AGP', '2027-01-12', 30)], errors: ['x'], failed: [failBTS] };
  assert.deepEqual(ids(build(prevAt(25, [old('BTS', 'CIA', '2027-01-10', 25)]), scan).deals), ['VIE-AGP']);
  const twice = old('BTS', 'CIA', '2027-01-10', 25, { keptFrom: hoursAgo(26) });
  assert.deepEqual(ids(build(prevAt(4, [twice]), scan).deals), ['VIE-AGP']);
});

test('ponechaná ponuka s cenou staršou ako 24 h nie je super', () => {
  const o = old('BTS', 'CIA', '2027-01-10', 25, { priceCheckedAt: hoursAgo(30) });
  const { deals } = build(prevAt(20, [o]), { offers: [offer('VIE', 'AGP', '2027-01-12', 30)], errors: ['x'], failed: [failBTS] });
  assert.equal(deals.offers.find(x => x.id === o.id).tier, 'good');
});

test('keď zlyhá všetko, ostanú minulé ponuky a čas, ale nie lety, ktoré už odleteli', () => {
  const prev = prevAt(5, [old('BTS', 'CIA', '2026-12-20', 25), old('BTS', 'MXP', '2027-01-10', 25)]);
  const { deals, history } = build(prev, { offers: [], errors: ['Ryanair: HTTP 500'], failed: [failBTS] });
  assert.equal(history, null);
  assert.equal(deals.generatedAt, prev.generatedAt);
  assert.deepEqual(ids(deals), ['BTS-MXP']);
  assert.deepEqual(deals.errors, ['Ryanair: HTTP 500']);
});

test('prázdna odpoveď bez chyby sa neschová', () => {
  const { deals } = build(prevAt(5, [old('BTS', 'MXP', '2027-01-10', 25)]), { offers: [], errors: [] });
  assert.equal(deals.offers.length, 1);
  assert.equal(deals.errors.length, 1);
});
