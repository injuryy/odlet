import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readJson } from '../src/history.js';

test('strict: chýbajúci súbor je v poriadku, poškodený je chyba', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'odlet-'));
  assert.deepEqual(await readJson(dir, 'history.json', {}, { strict: true }), {});
  await writeFile(join(dir, 'history.json'), '{"BTS-CIA":[');
  await assert.rejects(readJson(dir, 'history.json', {}, { strict: true }), /history\.json/);
  assert.deepEqual(await readJson(dir, 'history.json', {}), {});
});
