import { flightUrl, stayLinks } from './links.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fold = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const plural = (n, one, few, many) => `${n} ${n === 1 ? one : n >= 2 && n <= 4 ? few : many}`;
const eur = n => new Intl.NumberFormat('sk-SK', { maximumFractionDigits: n % 1 ? 2 : 0, minimumFractionDigits: n % 1 ? 2 : 0 }).format(n) + '\u00a0€';
const dayFmt = new Intl.DateTimeFormat('sk-SK', { weekday: 'short', day: 'numeric', month: 'numeric' });
const longFmt = new Intl.DateTimeFormat('sk-SK', { weekday: 'long', day: 'numeric', month: 'long' });
const shortDate = new Intl.DateTimeFormat('sk-SK', { day: 'numeric', month: 'numeric' });
const clock = new Intl.DateTimeFormat('sk-SK', { hour: '2-digit', minute: '2-digit' });
const monthFmt = new Intl.DateTimeFormat('sk-SK', { month: 'long' });
const asLocal = iso => new Date(iso.slice(0, 19));
const time = iso => iso ? iso.slice(11, 16) : '';
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const nights = n => plural(n, 'noc', 'noci', 'nocí');

// kód, názov, „z …“
const ORIGINS = [
  ['BTS', 'Bratislava', 'Bratislavy'], ['KSC', 'Košice', 'Košíc'], ['TAT', 'Poprad', 'Popradu'], ['VIE', 'Viedeň', 'Viedne'],
  ['BUD', 'Budapešť', 'Budapešti'], ['KRK', 'Krakov', 'Krakova'], ['KTW', 'Katovice', 'Katovíc'],
];
const originName = o => ORIGINS.find(x => x[0] === o.origin.code)?.[1] ?? o.origin.citySk;
const fromOrigin = o => 'z ' + (ORIGINS.find(x => x[0] === o.origin.code)?.[2] ?? o.origin.citySk);

const STALE_HOURS = 24;      // cena letu staršia ako deň → upozorniť
const OLD_SCAN_HOURS = 18;   // celé hľadanie je nezvyčajne staré
const RELOAD_MINUTES = 10;   // po návrate na kartu prehliadača načítať nové dáta
const MAX_PER_CITY = 2;
const PAGE = matchMedia('(max-width: 720px)').matches ? 12 : 24;

function ago(iso) {
  const m = Math.round((Date.now() - new Date(iso)) / 60000);
  if (m < 1) return 'práve teraz';
  if (m < 60) return `pred ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `pred ${h} h`;
  const d = Math.round(h / 24);
  return `pred ${d} ${d === 1 ? 'dňom' : 'dňami'}`;
}
const moment = iso => `${shortDate.format(new Date(iso))} o ${clock.format(new Date(iso))}`;

/* ---------- Filtre (pamätajú sa v prehliadači) ---------- */
const NIGHTS = [2, 10];
function readSaved() {
  try { return JSON.parse(localStorage.getItem('odlet.web')) || {}; } catch { return {}; }
}
const saved = readSaved();
const int = (v, min, max, d) => Number.isInteger(v) && v >= min && v <= max ? v : d;
const F = {
  origins: ORIGINS.map(o => o[0]).filter(c => Array.isArray(saved.origins) && saved.origins.includes(c)), // prázdne = všetky
  adults: int(saved.adults, 1, 9, 1),
  children: int(saved.children, 0, 9, 0),
  dateFrom: '', dateTo: '',
  minNights: int(saved.minNights, 1, 30, NIGHTS[0]),
  maxNights: int(saved.maxNights, 1, 30, NIGHTS[1]),
  maxPrice: saved.maxPrice > 0 ? Number(saved.maxPrice) : null,
  dest: '',
};
if (F.origins.length === ORIGINS.length) F.origins = [];
let sort = ['price', 'date'].includes(saved.sort) ? saved.sort : 'best';
let allDates = false;
let limit = PAGE;

const form = $('#filters');
function save() {
  const { origins, adults, children, minNights, maxNights, maxPrice } = F;
  try { localStorage.setItem('odlet.web', JSON.stringify({ origins, adults, children, minNights, maxNights, maxPrice, sort })); } catch { /* súkromný režim */ }
}

const nightsChanged = () => F.minNights > NIGHTS[0] || F.maxNights < NIGHTS[1];
const RESET = { origins: [], dateFrom: '', dateTo: '', minNights: NIGHTS[0], maxNights: NIGHTS[1], maxPrice: null, dest: '' };

/** Prepíše formulár podľa F (po zmene z tlačidla, nie počas písania). */
function fillForm() {
  form.dateFrom.value = F.dateFrom;
  form.dateTo.value = F.dateTo;
  form.minNights.value = F.minNights;
  form.maxNights.value = F.maxNights;
  form.maxPrice.value = F.maxPrice ?? '';
  form.dest.value = F.dest;
}
function apply(patch) {
  Object.assign(F, patch);
  fillForm();
  changed();
}
function changed() {
  limit = PAGE;
  save();
  render();
}

function monthRange(key) {
  const [y, m] = key.split('-').map(Number);
  return { dateFrom: `${key}-01`, dateTo: ymd(new Date(y, m, 0)) };
}
const chip = (data, on, text, cls = '') => `<button type="button" class="chip ${cls}" ${data} aria-pressed="${on}">${text}</button>`;

/** Prekreslí tlačidlá na mieste, aby klávesnica nestratila zameranie. */
function setChips(el, html) {
  const tmp = document.createElement('div');
  tmp.innerHTML = html;
  const old = [...el.children], fresh = [...tmp.children];
  if (old.length !== fresh.length) { el.replaceChildren(...fresh); return; }
  fresh.forEach((b, i) => {
    for (const a of b.attributes) old[i].setAttribute(a.name, a.value);
    if (old[i].innerHTML !== b.innerHTML) old[i].innerHTML = b.innerHTML;
  });
}

function renderFilters() {
  const count = code => D ? D.offers.filter(o => matches(o, { ...F, origins: [code] })).length : null;
  setChips($('#origins'), chip('data-code=""', !F.origins.length, 'Všetky') + ORIGINS.map(([c, n]) => {
    const k = count(c);
    return chip(`data-code="${c}"`, F.origins.includes(c), `<b>${c}</b>${n}${k === null ? '<span class="n"></span>' : `<span class="n" aria-label="${plural(k, 'ponuka', 'ponuky', 'ponúk')}">${k}</span>`}`, k === 0 ? 'none' : '');
  }).join(''));

  const now = nowStr();
  const months = D ? [...new Set(D.offers.filter(o => o.out.dep.slice(0, 16) > now).map(o => o.out.dep.slice(0, 7)))].sort() : [];
  setChips($('#months'), chip('data-month=""', !F.dateFrom && !F.dateTo, 'Hocikedy') + months.map(k => {
    const r = monthRange(k);
    return chip(`data-month="${k}"`, F.dateFrom === r.dateFrom && F.dateTo === r.dateTo, monthFmt.format(asLocal(k + '-01T00:00:00')));
  }).join(''));

  for (const f of ['adults', 'children']) {
    const st = $(`[data-field=${f}]`);
    st.querySelector('output').textContent = F[f];
    st.querySelector('[data-step="-1"]').disabled = F[f] <= (f === 'adults' ? 1 : 0);
    st.querySelector('[data-step="1"]').disabled = F[f] >= 9;
  }
  // čo je nastavené v schovanej časti (telefón)
  const customDates = (F.dateFrom || F.dateTo) && !$('#months [data-month]:not([data-month=""])[aria-pressed=true]');
  const hidden = [customDates, F.dest, nightsChanged(), F.maxPrice, F.adults + F.children > 1].filter(Boolean).length;
  $('#more-toggle').textContent = form.classList.contains('expanded') ? 'Menej filtrov' : 'Ďalšie filtre' + (hidden ? ` · nastavené ${hidden}` : '');
  renderActive();
}

/* ---------- Zapnuté filtre nad výsledkami, každý sa dá zrušiť zvlášť ---------- */
const dayMonth = s => shortDate.format(asLocal(s + 'T00:00:00'));
function activeFilters() {
  const list = F.origins.map(c => [ORIGINS.find(o => o[0] === c)[1], () => ({ origins: F.origins.filter(x => x !== c) })]);
  const [from, to] = F.dateFrom && F.dateTo && F.dateFrom > F.dateTo ? [F.dateTo, F.dateFrom] : [F.dateFrom, F.dateTo];
  if (from || to) {
    const m = monthRange((from || to).slice(0, 7));
    const text = m.dateFrom === from && m.dateTo === to ? monthFmt.format(asLocal(from + 'T00:00:00'))
      : from && to ? `odlet ${dayMonth(from)} – ${dayMonth(to)}` : from ? `odlet od ${dayMonth(from)}` : `odlet do ${dayMonth(to)}`;
    list.push([text, () => ({ dateFrom: '', dateTo: '' })]);
  }
  if (F.dest) list.push([`do: ${F.dest}`, () => ({ dest: '' })]);
  if (nightsChanged()) {
    const a = Math.min(F.minNights, F.maxNights), b = Math.max(F.minNights, F.maxNights);
    list.push([a === b ? nights(a) : `${a} – ${nights(b)}`, () => ({ minNights: NIGHTS[0], maxNights: NIGHTS[1] })]);
  }
  if (F.maxPrice) list.push([`do ${eur(F.maxPrice)} / os.`, () => ({ maxPrice: null })]);
  return list;
}
function renderActive() {
  const list = activeFilters();
  $('#active').hidden = !list.length;
  setChips($('#active-list'), list.map(([text], i) =>
    `<button type="button" class="tag" data-i="${i}" aria-label="Zrušiť filter: ${esc(text)}">${esc(text)}<i aria-hidden="true">✕</i></button>`).join(''));
}
$('#active-list').addEventListener('click', e => {
  const b = e.target.closest('.tag');
  if (!b) return;
  const i = Number(b.dataset.i);
  apply(activeFilters()[i][1]());
  const rest = $$('#active-list .tag');
  (rest[Math.min(i, rest.length - 1)] ?? $('#count')).focus();
});

$('#origins').addEventListener('click', e => {
  const b = e.target.closest('.chip');
  if (!b) return;
  const c = b.dataset.code;
  let next = !c ? [] : F.origins.includes(c) ? F.origins.filter(x => x !== c) : [...F.origins, c];
  if (next.length === ORIGINS.length) next = [];
  apply({ origins: next });
});
$('#months').addEventListener('click', e => {
  const b = e.target.closest('.chip');
  if (!b) return;
  const on = b.getAttribute('aria-pressed') === 'true';
  apply(b.dataset.month && !on ? monthRange(b.dataset.month) : { dateFrom: '', dateTo: '' });
});
$('#more-toggle').addEventListener('click', e => {
  e.currentTarget.setAttribute('aria-expanded', form.classList.toggle('expanded'));
  renderFilters();
});
$$('.stepper').forEach(st => st.addEventListener('click', e => {
  const b = e.target.closest('button[data-step]');
  if (!b) return;
  const f = st.dataset.field;
  F[f] = Math.max(f === 'adults' ? 1 : 0, Math.min(9, F[f] + Number(b.dataset.step)));
  save(); render();
}));
form.addEventListener('input', () => {
  const n = (v, d) => { const x = parseInt(v, 10); return Number.isFinite(x) ? Math.max(1, Math.min(30, x)) : d; };
  F.dateFrom = form.dateFrom.value;
  F.dateTo = form.dateTo.value;
  F.minNights = n(form.minNights.value, 1);
  F.maxNights = n(form.maxNights.value, 30);
  const p = parseFloat(form.maxPrice.value);
  F.maxPrice = p > 0 ? p : null;
  F.dest = form.dest.value.trim();
  changed();
});
form.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input')) e.target.blur(); });
$('#sort').addEventListener('change', e => { sort = e.target.value; changed(); });
$('#reset').addEventListener('click', () => { apply(RESET); $('#count').focus(); });

/* ---------- Dáta ---------- */
let D = null;
let loadedAt = 0;

function nowStr() {
  const now = new Date();
  return `${ymd(now)}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

function matches(o, f) {
  const day = o.out.dep.slice(0, 10);
  const [from, to] = f.dateFrom && f.dateTo && f.dateFrom > f.dateTo ? [f.dateTo, f.dateFrom] : [f.dateFrom, f.dateTo];
  if (o.out.dep.slice(0, 16) <= nowStr()) return false;
  if (f.origins.length && !f.origins.includes(o.origin.code)) return false;
  if (from && day < from) return false;
  if (to && day > to) return false;
  if (o.nights < Math.min(f.minNights, f.maxNights) || o.nights > Math.max(f.minNights, f.maxNights)) return false;
  if (f.maxPrice && o.pricePerPerson > f.maxPrice) return false;
  const q = fold(f.dest);
  return !q || [o.dest.city, o.dest.citySk, o.dest.countrySk, o.dest.code].some(v => fold(v).includes(q));
}

/** Doplní ponuku o stav ceny, súčet a odkazy pre zvolený počet osôb. */
function enrich(raw) {
  const search = { adults: F.adults, children: F.children };
  const stale = Date.now() - new Date(raw.priceCheckedAt) > STALE_HOURS * 3600e3;
  return {
    ...raw, stale, tier: stale && raw.tier === 'super' ? 'good' : raw.tier,
    total: Math.round(raw.pricePerPerson * (F.adults + F.children) * 100) / 100,
    flightUrl: flightUrl(raw, search), stay: stayLinks(raw, search),
  };
}

const TIER = { super: 0, good: 1 };
const byBest = (a, b) => TIER[a.tier] - TIER[b.tier] || (b.discountPct ?? -1) - (a.discountPct ?? -1) || a.pricePerPerson - b.pricePerPerson;
const SORTS = {
  best: byBest,
  price: (a, b) => a.pricePerPerson - b.pricePerPerson || byBest(a, b),
  date: (a, b) => a.out.dep.localeCompare(b.out.dep) || byBest(a, b),
};

function cardHtml(o, i) {
  const pct = o.discountPct ? `−${o.discountPct} %` : o.pricePerPerson <= 40 ? 'do 40 €' : '';
  const pax = F.adults + F.children;
  return `
    <a class="card ${o.tier}" href="#let=${encodeURIComponent(o.id)}" data-id="${esc(o.id)}" style="animation-delay:${Math.min(i, 20) * 25}ms">
      <div class="card-body">
        <div class="card-top"><span>${esc(fromOrigin(o))} · ${esc(o.origin.code)} → ${esc(o.dest.code)}</span><span class="pct">${pct}</span></div>
        <h3>${esc(o.dest.citySk)}</h3>
        <div class="country">${esc(o.dest.countrySk)}</div>
        <div class="dates">${dayFmt.format(asLocal(o.out.dep))} – ${dayFmt.format(asLocal(o.back.dep))} · ${nights(o.nights)}</div>
        <div class="times">odlet ${time(o.out.dep)}, návrat ${time(o.back.dep)} · ${esc(o.airline)}</div>
      </div>
      <div>
        <div class="card-price">
          <span class="was">${o.baseline && o.discountPct ? `bežne <s>${eur(Math.round(o.baseline))}</s>` : ''}</span>
          <span class="price">${eur(o.pricePerPerson)}<small>/ os.</small></span>
        </div>
        <div class="sub">
          <span class="${o.stale ? 'old' : ''}">overené ${ago(o.priceCheckedAt)}${pax > 1 ? ` · spolu ${eur(o.total)}` : ''}</span>
          <span class="go">Detail →</span>
        </div>
      </div>
    </a>`;
}

/** Keď nič nesedí: ktorý jeden filter stačí uvoľniť a koľko ponúk pribudne. */
function relaxations() {
  return [
    F.origins.length && ['Všetky letiská', { origins: [] }],
    (F.dateFrom || F.dateTo) && ['Hocikedy', { dateFrom: '', dateTo: '' }],
    F.dest && ['Kamkoľvek', { dest: '' }],
    F.maxPrice && ['Bez limitu ceny', { maxPrice: null }],
    nightsChanged() && ['Ľubovoľný počet nocí', { minNights: NIGHTS[0], maxNights: NIGHTS[1] }],
  ].filter(Boolean)
    .map(([label, patch]) => ({ label, patch, n: D.offers.filter(o => matches(o, { ...F, ...patch })).length }))
    .filter(r => r.n > 0);
}

let intro = true;
let options = [];
function render() {
  renderFilters();
  if (!D) return;
  const el = $('#results');
  const every = D.offers.filter(o => matches(o, F)).map(enrich).sort(SORTS[sort]);
  const perCity = new Map();
  const cities = new Set(every.map(o => o.dest.citySk)).size;
  const list = allDates || cities <= 3 ? every : every.filter(o => {
    const n = (perCity.get(o.dest.citySk) ?? 0) + 1;
    perCity.set(o.dest.citySk, n);
    return n <= MAX_PER_CITY;
  });
  $('#count').textContent = every.length
    ? `${plural(every.length, 'ponuka', 'ponuky', 'ponúk')} do ${cities} ${cities === 1 ? 'mesta' : 'miest'}`
    : 'Žiadna ponuka';

  if (!every.length) {
    options = relaxations();
    const any = D.offers.some(o => matches(o, RESET));
    el.innerHTML = any ? `
      <div class="empty">
        <h2>Pre tieto filtre nič výnimočné</h2>
        <p>${options.length ? 'Skús uvoľniť jeden z filtrov:' : 'Skús viac letísk, širšie dátumy alebo vyšší rozpočet.'}</p>
        <div class="btns">
          ${options.map((r, i) => `<button type="button" class="btn ghost" data-relax="${i}">${r.label} (${r.n})</button>`).join('')}
          <button type="button" class="btn ghost" data-relax="all">Zrušiť všetky filtre</button>
        </div>
      </div>` : `
      <div class="empty">
        <h2>Teraz tu nie je žiadna výnimočná ponuka</h2>
        <p>Pri poslednom hľadaní (${moment(D.generatedAt)}) nebol žiadny let výrazne lacnejší ako bežne. Skús to neskôr dnes.</p>
      </div>`;
    return;
  }

  const page = list.slice(0, limit);
  let i = 0;
  const grid = offers => `<div class="grid ${intro ? 'intro' : ''}">${offers.map(o => cardHtml(o, i++)).join('')}</div>`;
  const total = t => list.filter(o => o.tier === t).length;
  const sup = page.filter(o => o.tier === 'super');
  const good = page.filter(o => o.tier === 'good');
  const left = list.length - page.length;
  const moreDates = every.length - list.length;
  el.innerHTML = [
    sort !== 'best' && `<h2 class="sr">Ponuky</h2>${grid(page)}`,
    sort === 'best' && sup.length && `
      <div class="section-head"><h2><em>Super</em> ponuky<small>${total('super')}</small></h2><p>Aspoň o 40 % lacnejšie ako bežne, alebo do 40 € tam aj späť</p></div>
      ${grid(sup)}`,
    sort === 'best' && good.length && `
      <div class="section-head"><h2>Dobré ponuky<small>${total('good')}</small></h2><p>Aspoň o 20 % lacnejšie ako bežne</p></div>
      ${grid(good)}`,
    (left > 0 || moreDates > 0 || allDates) && `
      <div class="after">
        ${left > 0 ? `<button type="button" class="btn ghost" data-more>Ukázať ďalšie (zostáva ${left})</button>` : ''}
        ${moreDates > 0 ? `<button type="button" class="link" data-dates="1">Do každého mesta vidíš najviac ${MAX_PER_CITY} termíny. Ukázať všetkých ${every.length}</button>` : ''}
        ${allDates ? `<button type="button" class="link" data-dates="">Ukázať najviac ${MAX_PER_CITY} termíny na mesto</button>` : ''}
      </div>`,
  ].filter(Boolean).join('');
  intro = false;
}

let opened = false; // detail otvorený kliknutím → zavretie sa vráti v histórii
const plainClick = e => !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey);
$('#results').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (b?.dataset.relax) {
    apply(b.dataset.relax === 'all' ? RESET : options[b.dataset.relax].patch);
    $('#count').focus();
  } else if (b && 'more' in b.dataset) {
    const seen = new Set($$('.card').map(c => c.dataset.id));
    limit += PAGE;
    render();
    $$('.card').find(c => !seen.has(c.dataset.id))?.focus({ preventScroll: true });
  } else if (b && 'dates' in b.dataset) {
    allDates = Boolean(b.dataset.dates);
    limit = PAGE;
    render();
    $('#count').focus();
  } else if (b && 'retry' in b.dataset) {
    b.disabled = true;
    b.textContent = 'Načítavam…';
    load();
  }
});
$('.view').addEventListener('click', e => {
  const a = e.target.closest('a[data-id]');
  if (a && plainClick(e)) opened = true;
});

/* ---------- Detail (adresa #let=…, takže funguje tlačidlo Späť aj zdieľanie) ---------- */
let lastId = null;
function offerFromHash() {
  if (!location.hash.startsWith('#let=')) return null;
  try { return decodeURIComponent(location.hash.slice(5)); } catch { return ''; }
}

function syncDetail() {
  const id = offerFromHash();
  if (id === null) return hideDetail();
  if (!D) return;
  const raw = D.offers.find(x => x.id === id);
  if (raw) return showDetail(enrich(raw));
  history.replaceState(null, '', location.pathname + location.search);
  opened = false;
  hideDetail();
  showNotice('Let z tohto odkazu už nie je medzi výhodnými ponukami – cena sa zmenila alebo termín prešiel. Pozri si aktuálne ponuky nižšie.');
}

function showDetail(o) {
  const pax = F.adults + F.children;
  const paxTxt = plural(F.adults, 'dospelý', 'dospelí', 'dospelých') + (F.children ? ', ' + plural(F.children, 'dieťa', 'deti', 'detí') : '');
  const from = originName(o), to = o.dest.citySk;
  const gone = o.out.dep.slice(0, 16) <= nowStr();
  const leg = (label, l, a, b) => `
    <div class="leg-head"><span>${label}</span><span>${esc(longFmt.format(asLocal(l.dep)))}${l.flightNo ? ' · ' + esc(l.flightNo) : ''}</span></div>
    <div class="leg">
      <div><div class="t">${time(l.dep)}</div><div class="c">${esc(a)}</div></div>
      <div class="mid"><i></i>${esc(o.airline)}</div>
      <div class="r"><div class="t">${l.arr ? time(l.arr) : '—'}${l.arr && l.arr.slice(0, 10) > l.dep.slice(0, 10) ? '<span class="plus">ďalší deň</span>' : ''}</div><div class="c">${esc(b)}</div></div>
    </div>`;
  const shop = o.flightUrl ? new URL(o.flightUrl).hostname.replace(/^www\./, '') : '';
  const others = D.offers.filter(x => x.id !== o.id && x.dest.citySk === to && matches(x, { ...F, dest: '' }))
    .sort(SORTS.price).slice(0, 5);
  const d = $('#drawer');
  d.innerHTML = `
    <button class="close" type="button" aria-label="Zavrieť">✕</button>
    <div class="d-route">${esc(o.origin.code)} → ${esc(o.dest.code)} · ${esc(o.airline.toUpperCase())}</div>
    <h2 class="d-city" id="d-city">${esc(to)}</h2>
    <div class="d-country">${esc(o.dest.countrySk)} · ${esc(fromOrigin(o))}</div>
    <span class="d-badge ${o.tier}">${o.tier === 'super' ? 'Super ponuka' : 'Dobrá ponuka'}${o.discountPct ? ` · o ${o.discountPct} % lacnejšie ako bežne` : ''}</span>
    <div class="d-share">
      <button type="button" class="btn ghost" id="share"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3A4.5 4.5 0 0 0 13 4.6l-1 1M14 10a4.5 4.5 0 0 0-6.4 0l-3 3A4.5 4.5 0 0 0 11 19.4l1-1"/></svg>${canShare() ? 'Zdieľať let' : 'Kopírovať odkaz'}</button>
      <span role="status" id="share-msg"></span>
    </div>
    <div class="d-sec">
      <h3>Lety · ${nights(o.nights)}</h3>
      ${leg('Tam', o.out, from, to)}
      <div style="height:14px"></div>
      ${leg('Späť', o.back, to, from)}
    </div>
    <div class="d-sec">
      <h3>Cena tam aj späť</h3>
      <div class="d-price">
        <span class="muted">Za osobu${o.baseline && o.discountPct ? ` · bežne <s>${eur(Math.round(o.baseline))}</s>` : ''}</span><span>${eur(o.pricePerPerson)}</span>
        <span class="muted">Spolu · ${esc(paxTxt)}</span><span class="big">${eur(o.total)}</span>
      </div>
      <p class="note">Cena overená ${moment(o.priceCheckedAt)}<span class="screen-only"> (${ago(o.priceCheckedAt)})</span>${o.stale ? ' – môže byť už iná' : ''}. Je to najnižšia cena za 1 osobu bez batožiny do podpalubia${pax > 1 ? '; presnú cenu pre všetkých potvrdí stránka predajcu' : ''}.${o.baseline && o.discountPct ? ' „Bežne“ je stredná cena letov na tejto trase (pri málo dátach do tohto cieľa), ktoré Odlet doteraz videl, v rôznych termínoch.' : ''}</p>
    </div>
    <div class="buy">
      <div><b>${eur(o.total)}</b><span>${pax > 1 ? `spolu za ${pax}` : 'za osobu'}</span><span>overené ${ago(o.priceCheckedAt)}</span></div>
      ${gone ? '<span>Tento let už odletel.</span>' : o.flightUrl ? `<a class="btn gold" href="${esc(o.flightUrl)}" target="_blank" rel="noopener nofollow" aria-label="Kúpiť na ${esc(shop)}, nová karta">Kúpiť na ${esc(shop)}</a>` : '<span>Let nájdeš na stránke aerolinky.</span>'}
    </div>
    <div class="d-sec screen-only">
      <h3>Ubytovanie · ${shortDate.format(asLocal(o.out.dep))} – ${shortDate.format(asLocal(o.back.dep))}, ${esc(paxTxt)}</h3>
      <div class="stay">
        <a href="${esc(o.stay.booking)}" target="_blank" rel="noopener nofollow"><div><b>Booking.com</b><span>Hotely, apartmány a vily v meste ${esc(to)}</span></div><span class="arr" aria-hidden="true">→</span></a>
        <a href="${esc(o.stay.airbnb)}" target="_blank" rel="noopener nofollow"><div><b>Airbnb</b><span>Celé byty, domy a vily od miestnych</span></div><span class="arr" aria-hidden="true">→</span></a>
        <a href="${esc(o.stay.google)}" target="_blank" rel="noopener nofollow"><div><b>Google Hotels</b><span>Porovnanie cien naprieč stránkami</span></div><span class="arr" aria-hidden="true">→</span></a>
      </div>
      <p class="note">Otvorí sa stránka s vyplneným mestom, dátumami a počtom osôb.</p>
    </div>
    ${others.length ? `
    <div class="d-sec screen-only">
      <h3>Ďalšie termíny · ${esc(to)}</h3>
      <ul class="others">${others.map(x => `<li><a href="#let=${encodeURIComponent(x.id)}" data-id="${esc(x.id)}"><span>${dayFmt.format(asLocal(x.out.dep))} – ${dayFmt.format(asLocal(x.back.dep))}<small>${esc(fromOrigin(x))} · ${nights(x.nights)} · overené ${ago(x.priceCheckedAt)}</small></span><b>${eur(x.pricePerPerson)}</b></a></li>`).join('')}</ul>
    </div>` : ''}
    <p class="d-sec print-only">Odlet nepredáva letenky, konečnú cenu ukáže predajca${shop ? ` (${esc(shop)})` : ''}. Tento let na Odlete:<br>${esc(offerLink(o))}</p>`;
  d.querySelector('.close').addEventListener('click', closeDetail);
  d.querySelector('#share').addEventListener('click', () => share(o));
  lastId = o.id;
  d.scrollTop = 0;
  $('#scrim').hidden = false;
  d.setAttribute('aria-hidden', 'false');
  d.classList.add('open');
  document.documentElement.classList.add('locked');
  setBehind(true);
  d.focus();
}
function setBehind(inert) {
  for (const el of [$('.skip'), $('.top'), $('.view'), $('#to-top')]) el.inert = inert;
}
function hideDetail() {
  const d = $('#drawer');
  if (!d.classList.contains('open')) return;
  d.classList.remove('open');
  d.setAttribute('aria-hidden', 'true');
  $('#scrim').hidden = true;
  document.documentElement.classList.remove('locked');
  setBehind(false);
  ($$('#results .card').find(c => c.dataset.id === lastId) ?? $('#count')).focus({ preventScroll: true });
}
function closeDetail() {
  if (offerFromHash() === null) return hideDetail();
  if (opened) { opened = false; history.back(); return; }
  history.replaceState(null, '', location.pathname + location.search);
  hideDetail();
}
/** Čistý odkaz na let, bez parametrov, ktoré do adresy pridali iné stránky. */
const offerLink = o => `${location.origin}${location.pathname}#let=${encodeURIComponent(o.id)}`;
// systémové zdieľanie len na dotykových zariadeniach; na počítači je rýchlejšie skopírovať odkaz
const canShare = () => Boolean(navigator.share) && matchMedia('(pointer: coarse)').matches;
async function share(o) {
  const msg = $('#share-msg');
  msg.textContent = '';
  $('.d-share .manual')?.remove();
  const text = `${o.dest.citySk} ${fromOrigin(o)}, ${shortDate.format(asLocal(o.out.dep))} – ${shortDate.format(asLocal(o.back.dep))} za ${eur(o.pricePerPerson)} na osobu (cena overená ${moment(o.priceCheckedAt)})`;
  const url = offerLink(o);
  if (canShare()) {
    try { return await navigator.share({ title: 'Odlet', text, url }); }
    catch (e) { if (e.name === 'AbortError') return; } // návštevník si to rozmyslel
  }
  try {
    await navigator.clipboard.writeText(url);
    if (msg.isConnected) msg.textContent = '✓ Odkaz je skopírovaný';
  } catch {
    if (!msg.isConnected) return;
    msg.textContent = 'Kopírovanie nevyšlo. Skopíruj si odkaz odtiaľto:';
    const field = Object.assign(document.createElement('input'), { className: 'manual', readOnly: true, value: url });
    field.setAttribute('aria-label', 'Odkaz na let');
    msg.after(field);
    field.focus();
    field.select();
  }
}
$('#drawer').addEventListener('click', e => {
  const a = e.target.closest('a[data-id]');
  if (!a || !plainClick(e)) return;
  e.preventDefault(); // nahradiť, nie pridať do histórie – Späť potom vedie na zoznam
  location.replace(a.getAttribute('href'));
});
$('#scrim').addEventListener('click', closeDetail);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#drawer').classList.contains('open')) closeDetail(); });
addEventListener('hashchange', syncDetail);

/* ---------- Späť hore (až po dlhšom posúvaní) ---------- */
const toTop = $('#to-top');
addEventListener('scroll', () => { toTop.hidden = scrollY < innerHeight * 2; }, { passive: true });
toTop.addEventListener('click', () => {
  $('.logo').focus({ preventScroll: true }); // tlačidlo sa schová, zameranie sa nesmie stratiť
  scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
});

/* ---------- Svetlý a tmavý vzhľad (prvé nastavenie robí skript v hlavičke) ---------- */
const root = document.documentElement;
function setTheme(t) {
  root.dataset.theme = t;
  $('meta[name="theme-color"]').content = t === 'light' ? '#F7F5F0' : '#121417';
  const label = t === 'light' ? 'Zapnúť tmavý vzhľad' : 'Zapnúť svetlý vzhľad';
  $('#theme').setAttribute('aria-label', label);
  $('#theme').title = label;
}
const savedTheme = () => { try { return localStorage.getItem('odlet.theme'); } catch { return null; } };
$('#theme').addEventListener('click', () => {
  const t = root.dataset.theme === 'light' ? 'dark' : 'light';
  try { localStorage.setItem('odlet.theme', t); } catch { /* súkromný režim: platí do zavretia stránky */ }
  setTheme(t);
});
// kým si návštevník nevyberie sám, stránka sleduje systém
matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', e => { if (!savedTheme()) setTheme(e.matches ? 'light' : 'dark'); });
setTheme(root.dataset.theme || 'dark');

/* ---------- Štart ---------- */
function showNotice(text) {
  const n = $('#notice');
  n.textContent = text;
  n.hidden = !text;
}

function renderFreshness() {
  if (!D) return;
  const old = Date.now() - new Date(D.generatedAt) > OLD_SCAN_HOURS * 3600e3;
  const u = $('#updated');
  u.innerHTML = `<span class="dot"></span>Aktualizované ${ago(D.generatedAt)}`;
  u.title = `Posledné hľadanie: ${moment(D.generatedAt)}`;
  u.classList.toggle('old', old);
  return old;
}

/** Jednorazové časti stránky, ktoré závisia len od dát. */
function renderStatic() {
  const old = renderFreshness();
  showNotice(old ? `Posledné hľadanie prebehlo ${moment(D.generatedAt)}. Ceny sa odvtedy mohli zmeniť, over si ich u predajcu.`
    : D.errors?.length ? 'Pri poslednej aktualizácii niektoré aerolinky neodpovedali – ponuky môžu byť staršie.' : '');

  const now = nowStr();
  const future = D.offers.filter(o => o.out.dep.slice(0, 16) > now).sort(SORTS.price);
  const names = new Set(future.flatMap(o => [o.dest.citySk, o.dest.countrySk]));
  $('#dests').innerHTML = [...names].sort((a, b) => a.localeCompare(b, 'sk')).map(n => `<option value="${esc(n)}">`).join('');

  const best = new Map();
  for (const o of future) if (!best.has(o.dest.citySk)) best.set(o.dest.citySk, o);
  if (best.size) $('#cheapest').innerHTML = [...best.values()].slice(0, 40).map(o =>
    `<li><a href="#let=${encodeURIComponent(o.id)}" data-id="${esc(o.id)}"><span><b>${esc(o.dest.citySk)}</b> ${esc(fromOrigin(o))}</span><span class="p">od ${eur(o.pricePerPerson)}</span></a></li>`).join('');

  const airlines = [...new Set(future.map(o => o.airline))].sort();
  $('#airlines').hidden = !airlines.length;
  $('#airlines').textContent = `V aktuálnych ponukách sú lety týchto aerolínií: ${airlines.join(', ')}. Iné aerolinky môžu mať na tej istej trase nižšiu cenu.`;
  form.dateFrom.min = form.dateTo.min = ymd(new Date());
}

async function load() {
  try {
    const r = await fetch(`deals.json?t=${Math.floor(Date.now() / 600000)}`, { signal: AbortSignal.timeout?.(20000) });
    if (!r.ok) throw new Error(r.status);
    const data = await r.json();
    if (!Array.isArray(data?.offers)) throw new Error('neplatné dáta');
    const first = !D;
    D = data;
    loadedAt = Date.now();
    renderStatic();
    render();
    if (first) syncDetail();
  } catch {
    if (D) return; // staré ponuky ostávajú aj s časom overenia
    $('#count').textContent = 'Ponuky nie sú k dispozícii';
    $('#results').innerHTML = `<div class="empty"><h2>Ponuky sa nepodarilo načítať</h2><p>${navigator.onLine === false ? 'Vyzerá to, že si bez internetu.' : 'Skús to o chvíľu znova.'} Najlacnejšie lety z posledného hľadania sú v zozname nižšie.</p><div class="btns"><button type="button" class="btn ghost" data-retry>Skúsiť znova</button></div></div>`;
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !D || $('#drawer').classList.contains('open')) return;
  if (Date.now() - loadedAt > RELOAD_MINUTES * 60e3) load();
});

$('#sort').value = sort;
fillForm();
renderFilters();
load();
