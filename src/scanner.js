import { scoreOffers, byValue } from './score.js';
import { keepFailed } from './deals.js';
import { addToHistory, loadHistory, saveHistory, readJson, writeJson } from './history.js';

/**
 * sources: [{ name, run(search, { onProgress }) → { offers, errors } }]
 */
export function createScanner({ dataDir, sources, now = () => new Date() }) {
  let running = false;
  let progress = 0;
  let lastResult = null;
  let autoOn = false;
  let nextRunAt = null;
  let timer = null;
  let current = null;
  let seen = new Set();

  const ready = (async () => {
    lastResult = await readJson(dataDir, 'last.json', null);
    seen = new Set(await readJson(dataDir, 'seen.json', []));
  })();

  async function doScan(search) {
    await ready;
    const errors = [];
    const offers = [];
    const failed = [];
    const parts = sources.map(() => 0);
    try {
      await Promise.all(sources.map(async (src, i) => {
        try {
          const r = await src.run(search, { onProgress: p => { parts[i] = p; progress = parts.reduce((a, b) => a + b, 0) / parts.length; } });
          offers.push(...r.offers);
          errors.push(...r.errors);
          failed.push(...(r.failed ?? []));
        } catch (e) {
          errors.push(`${src.name}: ${e.message}`);
        }
        parts[i] = 1;
      }));
      const t = now();
      // všetko zlyhalo → nechaj posledné dobré výsledky (s ich pôvodným časom), len pridaj chyby
      if (offers.length === 0 && errors.length > 0 && lastResult?.offers?.length && lastResult.searchKey === searchKey(search)) {
        lastResult = { ...lastResult, newSuper: [], errors, kept: true, failedAt: t.toISOString() };
        await writeJson(dataDir, 'last.json', lastResult);
        return lastResult;
      }
      const history = await loadHistory(dataDir);
      const scored = scoreOffers(offers, history, t);
      await saveHistory(dataDir, addToHistory(history, offers, t));

      const firstEver = seen.size === 0;
      const supers = scored.filter(o => o.tier === 'super' && !seen.has(o.id)).map(o => o.id);
      const newSuper = firstEver ? [] : supers; // pri prvom hľadaní je nové všetko – nehlásiť
      for (const id of supers) seen.add(id);
      await writeJson(dataDir, 'seen.json', [...seen].slice(-5000));

      // zlyhala len časť hľadania → z nej ostanú minulé ponuky s pôvodným časom overenia
      const ids = new Set(offers.map(o => o.id));
      const kept = lastResult?.searchKey === searchKey(search)
        ? keepFailed({ prevOffers: lastResult.offers, prevTime: lastResult.finishedAt, failed, now: t }).filter(o => !ids.has(o.id))
        : [];

      lastResult = {
        offers: [...scored, ...kept].sort(byValue), newSuper, errors, finishedAt: t.toISOString(),
        searchKey: searchKey(search),
      };
      await writeJson(dataDir, 'last.json', lastResult);
      return lastResult;
    } finally {
      running = false;
      progress = 1;
    }
  }

  let runningKey = null;
  let pending = null;
  function scan(search) {
    if (current) {
      // iné hľadanie počas behu → spusti ho hneď po aktuálnom (posledné vyhráva)
      if (searchKey(search) !== runningKey) pending = search;
      return current;
    }
    running = true; // hneď, aby stav nehlásil starý výsledok
    progress = 0;
    runningKey = searchKey(search);
    current = doScan(search).finally(() => {
      current = null;
      if (pending) { const p = pending; pending = null; scan(p).catch(() => {}); }
    });
    return current;
  }

  function schedule(getSearch, minutes) {
    clearTimeout(timer);
    if (!autoOn) { nextRunAt = null; return; }
    const ms = minutes * 60e3;
    nextRunAt = new Date(Date.now() + ms).toISOString();
    timer = setTimeout(async () => {
      const s = await getSearch();
      try { await scan(s); } catch { /* chyba je v lastResult.errors */ }
      schedule(getSearch, s.autoMinutes);
    }, ms);
    timer.unref?.();
  }

  return {
    ready,
    get current() { return current; },
    scan,
    state: () => ({ running, progress: Math.round(progress * 100) / 100, lastResult, autoOn, nextRunAt }),
    startAuto(getSearch, minutes) { autoOn = true; schedule(getSearch, minutes); },
    stopAuto() { autoOn = false; clearTimeout(timer); nextRunAt = null; },
  };
}

/** Časť hľadania, ktorá mení to, čo sa sťahuje (ostatné sa filtruje až pri zobrazení). */
export const searchKey = s => JSON.stringify([s.origins, s.dateFrom, s.dateTo, s.minNights, s.maxNights]);
