import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defaultSearch, validateSearch, loadSettings, saveSettings, DEFAULT_ORIGINS } from '../src/settings.js';

const today = new Date('2026-12-09T10:00:00Z');

test('defaultSearch má predvolené hodnoty zo špecifikácie', () => {
  const s = defaultSearch(today);
  assert.deepEqual(s.origins, ['BTS', 'KSC', 'TAT', 'VIE', 'BUD', 'KRK', 'KTW']);
  assert.deepEqual(DEFAULT_ORIGINS.map(o => o.code), s.origins);
  assert.equal(s.dateFrom, '2026-12-10');
  assert.equal(s.dateTo, '2027-06-09');
  assert.equal(s.minNights, 2);
  assert.equal(s.maxNights, 7);
  assert.equal(s.adults, 1);
  assert.equal(s.children, 0);
  assert.equal(s.autoMinutes, 30);
  assert.equal(s.maxPricePerPerson, null);
  assert.equal(s.destQuery, '');
});

test('validateSearch prijme predvolené hľadanie', () => {
  assert.equal(validateSearch(defaultSearch(today), today).ok, true);
});

test('validateSearch odmietne zlé vstupy', () => {
  const base = defaultSearch(today);
  const cases = [
    [{ adults: 0 }, 'adults'],
    [{ minNights: 5, maxNights: 3 }, 'minNights'],
    [{ dateFrom: '2026-12-01' }, 'dateFrom'],
    [{ dateTo: '2026-12-05', dateFrom: '2026-12-10' }, 'dateTo'],
    [{ origins: [] }, 'origins'],
    [{ origins: ['XXX'] }, 'origins'],
    [{ children: -1 }, 'children'],
    [{ maxPricePerPerson: -5 }, 'maxPricePerPerson'],
    [{ adults: 'dva' }, 'adults'],
  ];
  for (const [patch, field] of cases) {
    const r = validateSearch({ ...base, ...patch }, today);
    assert.equal(r.ok, false, JSON.stringify(patch));
    assert.ok(r.errors[field], `chýba chyba pre ${field} pri ${JSON.stringify(patch)}`);
  }
});

test('saveSettings + loadSettings uložia a načítajú hľadanie', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'odlet-'));
  const s = { ...defaultSearch(today), adults: 2 };
  await saveSettings(dir, s);
  assert.deepEqual(await loadSettings(dir, today), s);
});

test('loadSettings bez súboru vráti predvolené', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'odlet-'));
  assert.deepEqual(await loadSettings(dir, today), defaultSearch(today));
});

test('loadSettings posunie dátumy z minulosti', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'odlet-'));
  await saveSettings(dir, { ...defaultSearch(new Date('2026-01-01')), adults: 3 });
  const s = await loadSettings(dir, today);
  assert.equal(s.adults, 3);
  assert.equal(validateSearch(s, today).ok, true);
});

test('rollDates posunie dátum z minulosti na zajtra', async () => {
  const { rollDates } = await import('../src/settings.js');
  const s = { ...defaultSearch(new Date('2026-12-01T10:00:00Z')) };
  const r = rollDates(s, today);
  assert.equal(r.dateFrom, '2026-12-10');
  assert.equal(r.dateTo, s.dateTo);
  assert.equal(rollDates(r, today), r); // nič sa nemení → ten istý objekt
});

test('šesť mesiacov od konca mesiaca nepretečie do ďalšieho', () => {
  assert.equal(defaultSearch(new Date('2027-08-31T10:00:00')).dateTo, '2028-02-29');
  assert.equal(defaultSearch(new Date('2026-12-31T10:00:00')).dateTo, '2027-06-30');
});
