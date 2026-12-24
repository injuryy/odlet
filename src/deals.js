// Skladá verejné dáta stránky: nové ponuky + to, čo sa oplatí ponechať z minula.
import { scoreOffers, byValue, STALE_HOURS } from './score.js';
import { addToHistory } from './history.js';

export const KEEP_HOURS = 24;

const bratislava = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Bratislava', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
});

/** Ponuky, ktoré ešte neodleteli (časy letov sú miestne; všetky odletiská majú rovnaké pásmo ako SK). */
export function upcoming(offers, now) {
  const nowStr = bratislava.format(now).replace(' ', 'T');
  return offers.filter(o => o.out.dep.slice(0, 16) > nowStr);
}

/**
 * Minulé ponuky z tých častí hľadania, ktoré teraz zlyhali ({ source, origin, from, to }).
 * Čas overenia ceny ostáva pôvodný; po KEEP_HOURS od posledného úspešného skenu sa zahodia.
 */
export function keepFailed({ prevOffers, prevTime, failed, now }) {
  const kept = [];
  for (const o of prevOffers) {
    const day = o.out.dep.slice(0, 10);
    if (!failed.some(f => f.source === o.source && f.origin === o.origin.code && day >= f.from && day <= f.to)) continue;
    const keptFrom = o.keptFrom ?? prevTime;
    if (!(now - new Date(keptFrom) <= KEEP_HOURS * 3600e3)) continue;
    const stale = now - new Date(o.priceCheckedAt) > STALE_HOURS * 3600e3;
    kept.push({ ...o, keptFrom, tier: stale && o.tier === 'super' ? 'good' : o.tier });
  }
  return upcoming(kept, now);
}

/** → { deals, history }; history je null, keď sa nemá meniť. */
export function buildDeals({ prev, scan, history, now, updateHours, toPublic }) {
  const { offers, failed = [] } = scan;
  const errors = offers.length || scan.errors.length ? scan.errors : ['Zdroje nevrátili žiadne lety.'];
  if (!offers.length && prev) {
    return { deals: { ...prev, errors, offers: upcoming(prev.offers, now) }, history: null };
  }
  const scored = scoreOffers(offers, history, now);
  const fresh = upcoming(scored.filter(o => o.tier !== 'normal'), now).map(toPublic);
  const ids = new Set(offers.map(o => o.id));
  const kept = prev
    ? keepFailed({ prevOffers: prev.offers, prevTime: prev.generatedAt, failed, now }).filter(o => !ids.has(o.id))
    : [];
  return {
    deals: {
      generatedAt: now.toISOString(),
      nextUpdateAt: new Date(now.getTime() + updateHours * 3600e3).toISOString(),
      totalFound: scored.length + kept.length,
      errors,
      offers: [...fresh, ...kept].sort(byValue),
    },
    history: addToHistory(history, offers, now),
  };
}
