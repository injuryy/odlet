import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createScanner } from '../src/scanner.js';
import { defaultSearch } from '../src/settings.js';

const now = () => new Date('2026-12-09T12:00:00Z');
const offer = (dest, price) => ({
  id: `ryanair:BTS-${dest}:2027-01-10:2027-01-14`, source: 'ryanair', airline: 'Ryanair',
  origin: { code: 'BTS', city: 'Bratislava', country: 'Slovakia' },
  dest: { code: dest, city: dest, country: 'Italy', countryCode: 'IT' },
  out: { dep: '2027-01-10T08:00:00', arr: null, flightNo: 'FR1' },
  back: { dep: '2027-01-14T08:00:00', arr: null, flightNo: 'FR2' },
  nights: 4, pricePerPerson: price, currency: 'EUR',
  priceCheckedAt: '2026-12-09T11:00:00.000Z', bookUrl: null,
});
const tmp = () => mkdtemp(join(tmpdir(), 'odlet-'));

test('sken spojí zdroje, prežije pád jedného a ohodnotí ponuky', async () => {
  const sources = [
    { name: 'Ryanair', run: async () => ({ offers: [offer('CIA', 25), offer('MXP', 90)], errors: [] }) },
    { name: 'Zlý', run: async () => { throw new Error('boom'); } },
  ];
  const sc = createScanner({ dataDir: await tmp(), sources, now });
  const r = await sc.scan(defaultSearch(now()));
  assert.equal(r.offers.length, 2);
  assert.equal(r.offers[0].dest.code, 'CIA');
  assert.equal(r.offers[0].tier, 'super');
  assert.equal(r.errors.length, 1);
  assert.match(r.errors[0], /Zlý/);
  assert.deepEqual(r.newSuper, []); // prvé hľadanie nehlási nič, nové je všetko
  assert.equal(sc.state().running, false);
  assert.equal(sc.state().lastResult.finishedAt, now().toISOString());
});

test('tá istá super ponuka sa druhýkrát nehlási', async () => {
  const sources = [{ name: 'R', run: async () => ({ offers: [offer('CIA', 25)], errors: [] }) }];
  const dir = await tmp();
  const sc = createScanner({ dataDir: dir, sources, now });
  await sc.scan(defaultSearch(now()));
  const r2 = await sc.scan(defaultSearch(now()));
  assert.deepEqual(r2.newSuper, []);
  // aj po reštarte appky
  const sc2 = createScanner({ dataDir: dir, sources, now });
  const r3 = await sc2.scan(defaultSearch(now()));
  assert.deepEqual(r3.newSuper, []);
});

test('súbežné skeny sa nezdvojia', async () => {
  let calls = 0;
  const sources = [{ name: 'R', run: async () => { calls++; await new Promise(r => setTimeout(r, 30)); return { offers: [], errors: [] }; } }];
  const sc = createScanner({ dataDir: await tmp(), sources, now });
  await Promise.all([sc.scan(defaultSearch(now())), sc.scan(defaultSearch(now()))]);
  assert.equal(calls, 1);
});

test('posledný výsledok prežije reštart', async () => {
  const dir = await tmp();
  const sources = [{ name: 'R', run: async () => ({ offers: [offer('CIA', 25)], errors: [] }) }];
  await createScanner({ dataDir: dir, sources, now }).scan(defaultSearch(now()));
  const sc = createScanner({ dataDir: dir, sources, now });
  await sc.ready;
  assert.equal(sc.state().lastResult.offers.length, 1);
});

test('nová super ponuka v ďalšom skene sa nahlási', async () => {
  let offers = [offer('CIA', 25)];
  const sources = [{ name: 'R', run: async () => ({ offers, errors: [] }) }];
  const sc = createScanner({ dataDir: await tmp(), sources, now });
  await sc.scan(defaultSearch(now()));
  offers = [offer('CIA', 25), offer('BGY', 20)];
  const r = await sc.scan(defaultSearch(now()));
  assert.deepEqual(r.newSuper, [offer('BGY', 20).id]);
});

test('nové hľadanie počas bežiaceho skenu sa nezahodí', async () => {
  const seenKeys = [];
  const sources = [{ name: 'R', run: async s => { seenKeys.push(s.minNights); await new Promise(r => setTimeout(r, 30)); return { offers: [], errors: [] }; } }];
  const sc = createScanner({ dataDir: await tmp(), sources, now });
  const a = defaultSearch(now());
  sc.scan(a);
  assert.equal(sc.state().running, true); // hneď po spustení
  await sc.scan({ ...a, minNights: 3 });
  while (sc.current) await sc.current;
  assert.deepEqual(seenKeys, [2, 3]);
  assert.match(sc.state().lastResult.searchKey, /,3,7\]$/);
});

test('keď zlyhajú všetky zdroje, ostanú posledné dobré výsledky', async () => {
  let fail = false;
  const sources = [{ name: 'Ryanair', run: async () => fail ? { offers: [], errors: ['Ryanair (BTS, 2027-01): HTTP 429'] } : { offers: [offer('CIA', 25)], errors: [] } }];
  const sc = createScanner({ dataDir: await tmp(), sources, now });
  const first = await sc.scan(defaultSearch(now()));
  fail = true;
  const r = await sc.scan(defaultSearch(now()));
  assert.equal(r.offers.length, 1);
  assert.equal(r.kept, true);
  assert.equal(r.finishedAt, first.finishedAt);
  assert.match(r.errors[0], /429/);
});

test('keď zlyhá len časť hľadania, jej minulé ponuky ostanú', async () => {
  let r = { offers: [offer('CIA', 25)], errors: [] };
  const sc = createScanner({ dataDir: await tmp(), sources: [{ name: 'Ryanair', run: async () => r }], now });
  await sc.scan(defaultSearch(now()));
  const vie = { ...offer('MXP', 30), id: 'ryanair:VIE-MXP:2027-01-10:2027-01-14', origin: { code: 'VIE', city: 'Vienna' } };
  r = { offers: [vie], errors: ['x'], failed: [{ source: 'ryanair', origin: 'BTS', from: '2027-01-01', to: '2027-01-31' }] };
  const second = await sc.scan(defaultSearch(now()));
  assert.deepEqual(second.offers.map(o => o.dest.code).sort(), ['CIA', 'MXP']);
});
