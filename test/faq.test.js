import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SUPER_PCT, SUPER_MAX_EUR, GOOD_PCT, STALE_HOURS } from '../src/score.js';

const html = await readFile(new URL('../web/index.html', import.meta.url), 'utf8');
const shown = [...html.matchAll(/<details><summary>(.*?)<\/summary><p>(.*?)<\/p><\/details>/g)].map(m => [m[1], m[2]]);

test('FAQ pre vyhľadávače má rovnaký text ako stránka', () => {
  const ld = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map(m => JSON.parse(m[1]));
  const faq = ld.find(x => x['@type'] === 'FAQPage');
  assert.ok(shown.length > 0);
  assert.deepEqual(faq.mainEntity.map(q => [q.name, q.acceptedAnswer.text]), shown);
});

test('FAQ uvádza hranice, podľa ktorých sa ponuky naozaj hodnotia', () => {
  const [, text] = shown.find(([q]) => q.includes('Super'));
  assert.ok(text.includes(`Super je aspoň o ${SUPER_PCT} % lacnejšia`));
  assert.ok(text.includes(`do ${SUPER_MAX_EUR} € tam aj späť, ak je aspoň o ${GOOD_PCT} %`));
  assert.ok(text.includes(`Dobrá je lacnejšia aspoň o ${GOOD_PCT} %`));
  assert.ok(text.includes(`viac ako ${STALE_HOURS} hodinami`));
});
