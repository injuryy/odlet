import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import { join } from 'node:path';

const MAX_PER_ROUTE = 200;
const MAX_AGE_DAYS = 120;

export const routeKey = o => `${o.origin.code}-${o.dest.code}`;

/** history: { 'BTS-CIA': [{ id, p, t }] } – p = cena za osobu, t = kedy videná */
export function addToHistory(history, offers, now = new Date()) {
  const h = structuredClone(history);
  const today = now.toISOString().slice(0, 10);
  for (const o of offers) {
    const k = routeKey(o);
    const list = (h[k] ??= []);
    if (list.some(e => e.id === o.id && e.t.slice(0, 10) === today)) continue;
    list.push({ id: o.id, p: o.pricePerPerson, t: now.toISOString() });
  }
  const cutoff = now.getTime() - MAX_AGE_DAYS * 86400e3;
  for (const k of Object.keys(h)) {
    h[k] = h[k].filter(e => new Date(e.t).getTime() >= cutoff).slice(-MAX_PER_ROUTE);
    if (!h[k].length) delete h[k];
  }
  return h;
}

/** strict: chýbajúci súbor → fallback, ale poškodený je chyba (aby sa neprepísal prázdnym). */
export async function readJson(dir, name, fallback, { strict = false } = {}) {
  try { return JSON.parse(await readFile(join(dir, name), 'utf8')); }
  catch (e) {
    if (strict && e.code !== 'ENOENT') throw new Error(`${name}: ${e.message}`);
    return fallback;
  }
}

/** Zápis cez dočasný súbor, aby sa pri páde nepoškodil. */
export async function writeJson(dir, name, value) {
  await mkdir(dir, { recursive: true });
  const tmp = join(dir, `${name}.tmp`);
  await writeFile(tmp, JSON.stringify(value));
  await rename(tmp, join(dir, name));
}

export const loadHistory = dir => readJson(dir, 'history.json', {});
export const saveHistory = (dir, h) => writeJson(dir, 'history.json', h);
