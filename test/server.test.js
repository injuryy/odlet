import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server.js';

// dátumy vždy v budúcnosti – pevný dátum by po odlete zhodil testy, a tým aj nasadzovanie stránky
const inDays = n => new Date(Date.now() + n * 86400e3).toISOString().slice(0, 10);
const [OUT, BACK] = [inDays(30), inDays(34)];

const offer = (dest, price, city = dest, country = 'Italy') => ({
  id: `ryanair:BTS-${dest}:${OUT}:${BACK}`, source: 'ryanair', airline: 'Ryanair',
  origin: { code: 'BTS', city: 'Bratislava', country: 'Slovakia' },
  dest: { code: dest, city, country, countryCode: 'IT' },
  out: { dep: `${OUT}T08:00:00`, arr: null, flightNo: 'FR1' },
  back: { dep: `${BACK}T08:00:00`, arr: null, flightNo: 'FR2' },
  nights: 4, pricePerPerson: price, currency: 'EUR',
  priceCheckedAt: new Date().toISOString(), bookUrl: null,
});

const dataDir = await mkdtemp(join(tmpdir(), 'odlet-'));
const sources = [{ name: 'R', run: async () => ({ offers: [offer('CIA', 25, 'Rome'), offer('MXP', 35, 'Milan'), offer('PMO', 200, 'Palermo')], errors: [] }) }];
const app = await createApp({ dataDir, sources, auto: false });
await new Promise(r => app.server.listen(0, r));
const base = `http://127.0.0.1:${app.server.address().port}`;
after(() => app.close());

const post = (path, body) => fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

test('GET /api/state vráti hľadanie a pole ponúk', async () => {
  const r = await fetch(base + '/api/state');
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.ok(Array.isArray(j.offers));
  assert.equal(j.search.adults, 1);
  assert.equal(typeof j.hasTravelpayouts, 'boolean');
});

test('POST /api/search odmietne 0 dospelých', async () => {
  const s = (await (await fetch(base + '/api/state')).json()).search;
  const r = await post('/api/search', { ...s, adults: 0 });
  assert.equal(r.status, 400);
  assert.ok((await r.json()).errors.adults);
});

test('POST /api/search spustí sken; výsledky majú cenu spolu, odkazy a len výhodné', async () => {
  const s = (await (await fetch(base + '/api/state')).json()).search;
  const r = await post('/api/search', { ...s, adults: 2, children: 1 });
  assert.equal(r.status, 202);
  await app.scanner.current;
  const j = await (await fetch(base + '/api/state')).json();
  assert.equal(j.search.adults, 2);
  const codes = j.offers.map(o => o.dest.code);
  assert.ok(codes.includes('CIA'));
  assert.ok(!codes.includes('PMO')); // bežná cena sa neukazuje
  const o = j.offers.find(x => x.dest.code === 'CIA');
  assert.equal(o.total, 75);
  assert.match(o.flightUrl, /adults=2/);
  assert.match(o.stay.booking, /group_adults=2/);
});

test('filter rozpočtu a cieľa (bez diakritiky)', async () => {
  const s = (await (await fetch(base + '/api/state')).json()).search;
  await post('/api/search', { ...s, maxPricePerPerson: 30 });
  await app.scanner.current;
  let j = await (await fetch(base + '/api/state')).json();
  assert.deepEqual(j.offers.map(o => o.dest.code), ['CIA']);

  await post('/api/search', { ...s, maxPricePerPerson: null, destQuery: 'milán' });
  await app.scanner.current;
  j = await (await fetch(base + '/api/state')).json();
  assert.deepEqual(j.offers.map(o => o.dest.code), ['MXP']);
});

test('POST /api/auto zapne a vypne sledovanie', async () => {
  let j = await (await post('/api/auto', { on: true })).json();
  assert.equal(j.autoOn, true);
  assert.ok(j.nextRunAt);
  j = await (await post('/api/auto', { on: false })).json();
  assert.equal(j.autoOn, false);
});

test('statické súbory a 404', async () => {
  assert.equal((await fetch(base + '/')).status, 200);
  assert.equal((await fetch(base + '/../package.json')).status, 404);
  assert.equal((await fetch(base + '/nic.txt')).status, 404);
});

test('viewOffers prepočíta starú cenu a vyhodí odlety, ktoré už boli', async () => {
  const { viewOffers } = await import('../server.js');
  const now = new Date('2027-01-10T12:00:00');
  const s = (await (await fetch(base + '/api/state')).json()).search;
  const mkv = (id, dep, checked, tier = 'super') => ({ ...offer('CIA', 25, 'Rome'), id, tier, stale: false, discountPct: 60, baseline: 60,
    out: { dep, arr: null, flightNo: 'FR1' }, priceCheckedAt: checked });
  const res = { offers: [
    mkv('a', '2027-01-20T08:00:00', '2027-01-08T12:00:00.000Z'),
    mkv('b', '2027-01-10T06:00:00', '2027-01-10T11:00:00.000Z'),
  ] };
  const v = viewOffers(res, { ...s, destQuery: '', maxPricePerPerson: null, origins: ['BTS'] }, now);
  assert.deepEqual(v.map(o => o.id), ['a']);
  assert.equal(v[0].stale, true);
  assert.equal(v[0].tier, 'good');
});

test('POST z cudzej stránky je odmietnutý, zlá cesta dá 400', async () => {
  const r = await fetch(base + '/api/scan', { method: 'POST', headers: { origin: 'https://zla-stranka.example' }, body: '{}' });
  assert.equal(r.status, 403);
  assert.equal((await fetch(base + '/%E0%A4%A')).status, 400);
});
