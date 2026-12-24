import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

export const DEFAULT_ORIGINS = [
  { code: 'BTS', city: 'Bratislava', country: 'Slovensko' },
  { code: 'KSC', city: 'Košice', country: 'Slovensko' },
  { code: 'TAT', city: 'Poprad', country: 'Slovensko' },
  { code: 'VIE', city: 'Viedeň', country: 'Rakúsko' },
  { code: 'BUD', city: 'Budapešť', country: 'Maďarsko' },
  { code: 'KRK', city: 'Krakov', country: 'Poľsko' },
  { code: 'KTW', city: 'Katovice', country: 'Poľsko' },
];
const KNOWN = new Set(DEFAULT_ORIGINS.map(o => o.code));

/** 'YYYY-MM-DD' v miestnom čase. */
export function ymd(d) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
/** + n mesiacov; keď taký deň v mesiaci nie je (31. 8. + 6), posledný deň mesiaca. */
function addMonths(d, n) {
  const x = new Date(d);
  x.setMonth(x.getMonth() + n);
  if (x.getDate() !== d.getDate()) x.setDate(0);
  return x;
}

export function defaultSearch(today = new Date()) {
  return {
    origins: DEFAULT_ORIGINS.map(o => o.code),
    dateFrom: ymd(addDays(today, 1)),
    dateTo: ymd(addMonths(today, 6)),
    minNights: 2,
    maxNights: 7,
    adults: 1,
    children: 0,
    maxPricePerPerson: null,
    destQuery: '',
    autoMinutes: 30,
  };
}

const isInt = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
const isDate = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v));

export function validateSearch(s, today = new Date()) {
  const e = {};
  if (!s || typeof s !== 'object') return { ok: false, errors: { _: 'Chýba hľadanie.' } };
  if (!Array.isArray(s.origins) || s.origins.length === 0) e.origins = 'Vyber aspoň jedno letisko.';
  else if (s.origins.some(c => !KNOWN.has(c))) e.origins = 'Neznáme letisko.';
  if (!isInt(s.adults, 1, 9)) e.adults = 'Aspoň 1 dospelý (najviac 9).';
  if (!isInt(s.children, 0, 9)) e.children = 'Počet detí 0 až 9.';
  if (!isInt(s.minNights, 1, 30)) e.minNights = 'Noci 1 až 30.';
  if (!isInt(s.maxNights, 1, 30)) e.maxNights = 'Noci 1 až 30.';
  if (!e.minNights && !e.maxNights && s.minNights > s.maxNights) e.minNights = 'Najmenej nocí nemôže byť viac ako najviac.';
  const todayStr = ymd(today);
  if (!isDate(s.dateFrom)) e.dateFrom = 'Zadaj dátum.';
  else if (s.dateFrom < todayStr) e.dateFrom = 'Dátum je v minulosti.';
  if (!isDate(s.dateTo)) e.dateTo = 'Zadaj dátum.';
  else if (isDate(s.dateFrom) && s.dateTo < s.dateFrom) e.dateTo = 'Koniec je pred začiatkom.';
  else if (s.dateTo > ymd(addMonths(today, 12))) e.dateTo = 'Najviac rok dopredu.';
  if (s.maxPricePerPerson !== null && !(typeof s.maxPricePerPerson === 'number' && s.maxPricePerPerson > 0))
    e.maxPricePerPerson = 'Rozpočet musí byť kladné číslo.';
  if (typeof s.destQuery !== 'string') e.destQuery = 'Neplatný cieľ.';
  if (!isInt(s.autoMinutes, 10, 1440)) e.autoMinutes = 'Interval 10 až 1440 minút.';
  return { ok: Object.keys(e).length === 0, errors: e };
}

/** Ponechá len známe polia (a nič navyše z klienta). */
export function cleanSearch(s) {
  const d = defaultSearch();
  const out = {};
  for (const k of Object.keys(d)) out[k] = s?.[k] === undefined ? d[k] : s[k];
  if (typeof out.destQuery === 'string') out.destQuery = out.destQuery.trim().slice(0, 60);
  return out;
}

/** Posunie dátumy z minulosti (appka môže bežať cez polnoc). Bez zmeny vráti ten istý objekt. */
export function rollDates(s, today = new Date()) {
  if (s.dateFrom >= ymd(today)) return s;
  const def = defaultSearch(today);
  const dateTo = s.dateTo < def.dateFrom ? def.dateTo : s.dateTo;
  return { ...s, dateFrom: def.dateFrom, dateTo };
}

export async function loadSettings(dir, today = new Date()) {
  let s;
  try { s = cleanSearch(JSON.parse(await readFile(join(dir, 'settings.json'), 'utf8'))); }
  catch { return defaultSearch(today); }
  s = rollDates(s, today);
  return validateSearch(s, today).ok ? s : defaultSearch(today);
}

export async function saveSettings(dir, s) {
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'settings.json'), JSON.stringify(s, null, 2));
}
