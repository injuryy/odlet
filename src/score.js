import { routeKey } from './history.js';

export const SUPER_PCT = 40;
export const SUPER_MAX_EUR = 40;
export const GOOD_PCT = 20;
export const STALE_HOURS = 24;
const MIN_SAMPLES = 3;

export function median(nums) {
  if (!nums.length) return null;
  const s = [...nums].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

const TIER_ORDER = { super: 0, good: 1, normal: 2 };

/** Zoradenie: super, dobré, bežné; v rámci toho väčšia zľava a nižšia cena. */
export const byValue = (a, b) =>
  TIER_ORDER[a.tier] - TIER_ORDER[b.tier] ||
  (b.discountPct ?? -1) - (a.discountPct ?? -1) ||
  a.pricePerPerson - b.pricePerPerson;

/**
 * Ohodnotí ponuky voči bežnej cene. Bežná cena = medián z histórie trasy a cien
 * tej trasy v aktuálnom skene; pri málo dátach medián cien do toho istého cieľa.
 */
export function scoreOffers(offers, history, now = new Date()) {
  const currentIds = new Set(offers.map(o => o.id));
  const byRoute = new Map();
  const byDest = new Map();
  const push = (map, k, p) => { if (!map.has(k)) map.set(k, []); map.get(k).push(p); };

  for (const [key, entries] of Object.entries(history)) {
    const dest = key.split('-')[1];
    for (const e of entries) {
      if (currentIds.has(e.id)) continue; // tá istá ponuka by sa rátala dvakrát
      push(byRoute, key, e.p);
      push(byDest, dest, e.p);
    }
  }
  for (const o of offers) {
    push(byRoute, routeKey(o), o.pricePerPerson);
    push(byDest, o.dest.code, o.pricePerPerson);
  }

  const scored = offers.map(o => {
    let samples = byRoute.get(routeKey(o)) ?? [];
    if (samples.length < MIN_SAMPLES) samples = byDest.get(o.dest.code) ?? [];
    const baseline = samples.length >= MIN_SAMPLES ? median(samples) : null;
    const discountPct = baseline && baseline > o.pricePerPerson
      ? Math.round((1 - o.pricePerPerson / baseline) * 100)
      : baseline ? 0 : null;
    const stale = now - new Date(o.priceCheckedAt) > STALE_HOURS * 3600e3;
    let tier = 'normal';
    const cheap = o.pricePerPerson <= SUPER_MAX_EUR;
    if ((discountPct ?? 0) >= SUPER_PCT || (cheap && (discountPct === null || discountPct >= GOOD_PCT))) tier = 'super';
    else if ((discountPct ?? 0) >= GOOD_PCT) tier = 'good';
    if (stale && tier === 'super') tier = 'good';
    return { ...o, baseline: baseline === null ? null : Math.round(baseline * 100) / 100, discountPct, tier, stale };
  });

  return scored.sort(byValue);
}
