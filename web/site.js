import { flightUrl, stayLinks } from './links.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fold = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const plural = (n, one, few, many) => `${n} ${n === 1 ? one : n >= 2 && n <= 4 ? few : many}`;
const eur = n => new Intl.NumberFormat('sk-SK', { maximumFractionDigits: n % 1 ? 2 : 0, minimumFractionDigits: n % 1 ? 2 : 0 }).format(n) + ' €';
const dayFmt = new Intl.DateTimeFormat('sk-SK', { weekday: 'short', day: 'numeric', month: 'numeric' });
const longFmt = new Intl.DateTimeFormat('sk-SK', { weekday: 'long', day: 'numeric', month: 'long' });
const shortDate = new Intl.DateTimeFormat('sk-SK', { day: 'numeric', month: 'numeric' });
const asLocal = iso => new Date(iso.slice(0, 19));
const time = iso => iso ? iso.slice(11, 16) : '';
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const ORIGINS = [
  ['BTS', 'Bratislava'], ['KSC', 'Košice'], ['TAT', 'Poprad'], ['VIE', 'Viedeň'],
  ['BUD', 'Budapešť'], ['KRK', 'Krakov'], ['KTW', 'Katovice'],
];
const STALE_HOURS = 24;
const MAX_PER_CITY = 2;

function ago(iso) {
  const m = Math.round((Date.now() - new Date(iso)) / 60000);
  if (m < 1) return 'práve teraz';
  if (m < 60) return `pred ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `pred ${h} h`;
  const d = Math.round(h / 24);
  return `pred ${d} ${d === 1 ? 'dňom' : 'dňami'}`;
}

/* ---------- Filtre (pamätajú sa v prehliadači) ---------- */
const saved = JSON.parse(localStorage.getItem('odlet.web') || '{}');
const F = {
  origins: saved.origins ?? ORIGINS.map(o => o[0]),
  adults: saved.adults ?? 1,
  children: saved.children ?? 0,
  dateFrom: '', dateTo: '',
  minNights: saved.minNights ?? 2,
  maxNights: saved.maxNights ?? 10,
  maxPrice: saved.maxPrice ?? null,
  dest: '',
};
const form = $('#filters');
const save = () => localStorage.setItem('odlet.web', JSON.stringify({ origins: F.origins, adults: F.adults, children: F.children, minNights: F.minNights, maxNights: F.maxNights, maxPrice: F.maxPrice }));

function initFilters() {
  $('#origins').innerHTML = ORIGINS.map(([c, n]) => `<button type="button" class="chip" data-code="${c}" aria-pressed="${F.origins.includes(c)}"><b>${c}</b>${n}</button>`).join('');
  $('[data-field=adults] output').textContent = F.adults;
  $('[data-field=children] output').textContent = F.children;
  form.minNights.value = F.minNights;
  form.maxNights.value = F.maxNights;
  form.maxPrice.value = F.maxPrice ?? '';
}

$('#origins').addEventListener('click', e => {
  const b = e.target.closest('.chip');
  if (!b) return;
  const c = b.dataset.code;
  F.origins = F.origins.includes(c) ? F.origins.filter(x => x !== c) : [...F.origins, c];
  b.setAttribute('aria-pressed', F.origins.includes(c));
  save(); render();
});
$$('.stepper').forEach(st => st.addEventListener('click', e => {
  const b = e.target.closest('button[data-step]');
  if (!b) return;
  const f = st.dataset.field;
  F[f] = Math.max(f === 'adults' ? 1 : 0, Math.min(9, F[f] + Number(b.dataset.step)));
  st.querySelector('output').textContent = F[f];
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
  save(); render();
});

/* ---------- Dáta ---------- */
let D = null;

function visibleOffers() {
  const now = new Date();
  const nowStr = `${ymd(now)}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const q = fold(F.dest);
  const pax = F.adults + F.children;
  const search = { adults: F.adults, children: F.children };
  const perCity = new Map();
  const list = [];
  for (const raw of D.offers) {
    const stale = now - new Date(raw.priceCheckedAt) > STALE_HOURS * 3600e3;
    const tier = stale && raw.tier === 'super' ? 'good' : raw.tier;
    const o = { ...raw, tier, stale };
    if (o.out.dep.slice(0, 16) <= nowStr) continue;
    if (!F.origins.includes(o.origin.code)) continue;
    if (F.dateFrom && o.out.dep.slice(0, 10) < F.dateFrom) continue;
    if (F.dateTo && o.out.dep.slice(0, 10) > F.dateTo) continue;
    if (o.nights < Math.min(F.minNights, F.maxNights) || o.nights > Math.max(F.minNights, F.maxNights)) continue;
    if (F.maxPrice && o.pricePerPerson > F.maxPrice) continue;
    if (q && ![o.dest.city, o.dest.citySk, o.dest.countrySk, o.dest.code].some(v => fold(v).includes(q))) continue;
    list.push(o);
  }
  const order = { super: 0, good: 1 };
  list.sort((a, b) => order[a.tier] - order[b.tier] || (b.discountPct ?? -1) - (a.discountPct ?? -1) || a.pricePerPerson - b.pricePerPerson);
  return list.filter(o => {
    const n = perCity.get(o.dest.citySk) ?? 0;
    if (n >= MAX_PER_CITY) return false;
    perCity.set(o.dest.citySk, n + 1);
    return true;
  }).map(o => ({ ...o, total: Math.round(o.pricePerPerson * pax * 100) / 100, flightUrl: flightUrl(o, search), stay: stayLinks(o, search) }));
}

function cardHtml(o, i) {
  const pct = o.discountPct ? `−${o.discountPct} %` : o.pricePerPerson <= 40 ? 'do 40 €' : '';
  const pax = F.adults + F.children;
  return `
    <button type="button" class="card ${o.tier}" data-id="${esc(o.id)}" style="animation-delay:${Math.min(i, 20) * 25}ms">
      <div class="card-body">
        <div class="card-top"><span>${esc(o.origin.code)} → ${esc(o.dest.code)}</span><span class="pct">${pct}</span></div>
        <h3>${esc(o.dest.citySk)}</h3>
        <div class="country">${esc(o.dest.countrySk)}</div>
        <div class="dates">${dayFmt.format(asLocal(o.out.dep))} – ${dayFmt.format(asLocal(o.back.dep))} · ${plural(o.nights, 'noc', 'noci', 'nocí')}</div>
      </div>
      <div>
        <div class="card-price">
          <span class="was">${o.baseline && o.discountPct ? eur(Math.round(o.baseline)) : ''}</span>
          <span class="price">${eur(o.pricePerPerson)}<small>/ os.</small></span>
        </div>
        <div class="sub">
          <span class="${o.stale ? 'old' : ''}">overené ${ago(o.priceCheckedAt)}</span>
          <span>${pax > 1 ? `spolu ${eur(o.total)}` : esc(o.airline)}</span>
        </div>
      </div>
    </button>`;
}

let shown = [];
function render() {
  if (!D) return;
  shown = visibleOffers();
  const el = $('#results');
  if (!shown.length) {
    el.innerHTML = `
      <div class="empty">
        <h2>Pre tieto filtre nič výnimočné</h2>
        <p>Skús viac letísk, širšie dátumy, iný počet nocí alebo vyšší rozpočet. Ponuky sa obnovujú každé 4 hodiny.</p>
      </div>`;
    return;
  }
  const sup = shown.filter(o => o.tier === 'super');
  const good = shown.filter(o => o.tier === 'good');
  let i = 0;
  el.innerHTML = [
    sup.length && `
      <div class="section-head"><h2><em>Super</em> ponuky</h2><p>Aspoň o 40 % lacnejšie ako bežne, alebo do 40 € tam aj späť</p></div>
      <div class="grid">${sup.map(o => cardHtml(o, i++)).join('')}</div>`,
    good.length && `
      <div class="section-head"><h2>Dobré ponuky</h2><p>Aspoň o 20 % lacnejšie ako bežne</p></div>
      <div class="grid">${good.map(o => cardHtml(o, i++)).join('')}</div>`,
  ].filter(Boolean).join('');
}

$('#results').addEventListener('click', e => {
  const card = e.target.closest('.card');
  if (card) openDetail(card.dataset.id);
});

/* ---------- Detail ---------- */
let lastFocus = null;
function openDetail(id) {
  const o = shown.find(x => x.id === id);
  if (!o) return;
  const pax = F.adults + F.children;
  const paxTxt = plural(F.adults, 'dospelý', 'dospelí', 'dospelých') + (F.children ? ', ' + plural(F.children, 'dieťa', 'deti', 'detí') : '');
  const leg = (label, l, from, to) => `
    <div class="leg-head"><span>${label}</span><span>${esc(longFmt.format(asLocal(l.dep)))}${l.flightNo ? ' · ' + esc(l.flightNo) : ''}</span></div>
    <div class="leg">
      <div><div class="t">${time(l.dep)}</div><div class="c">${esc(from)}</div></div>
      <div class="mid"><i></i>${esc(o.airline)}</div>
      <div class="r"><div class="t">${l.arr ? time(l.arr) : '—'}</div><div class="c">${esc(to)}</div></div>
    </div>`;
  const d = $('#drawer');
  d.innerHTML = `
    <button class="close" type="button" aria-label="Zavrieť">✕</button>
    <div class="d-route">${esc(o.origin.code)} → ${esc(o.dest.code)} · ${esc(o.airline.toUpperCase())}</div>
    <h2 class="d-city">${esc(o.dest.citySk)}</h2>
    <div class="d-country">${esc(o.dest.countrySk)} · z ${esc(o.origin.citySk)}</div>
    <span class="d-badge ${o.tier}">${o.tier === 'super' ? 'Super ponuka' : 'Dobrá ponuka'}${o.discountPct ? ` · o ${o.discountPct} % lacnejšie ako bežne` : ''}</span>
    <div class="d-sec">
      <h4>Lety · ${plural(o.nights, 'noc', 'noci', 'nocí')}</h4>
      ${leg('Tam', o.out, o.origin.citySk, o.dest.citySk)}
      <div style="height:14px"></div>
      ${leg('Späť', o.back, o.dest.citySk, o.origin.citySk)}
    </div>
    <div class="d-sec">
      <h4>Cena tam aj späť</h4>
      <div class="d-price">
        <span class="muted">Za osobu${o.baseline && o.discountPct ? ` · bežne <s>${eur(Math.round(o.baseline))}</s>` : ''}</span><span>${eur(o.pricePerPerson)}</span>
        <span class="muted">Spolu · ${esc(paxTxt)}</span><span class="big">${eur(o.total)}</span>
      </div>
      <p class="note">Cena overená ${ago(o.priceCheckedAt)}${o.stale ? ' – môže byť už iná' : ''}. Aerolinky uvádzajú najnižšiu cenu za 1 osobu${pax > 1 ? '; presnú cenu pre všetkých potvrdí stránka aerolinky' : ''}. Bez batožiny do podpalubia.</p>
      <div class="d-actions">${o.flightUrl ? `<a class="btn gold" href="${esc(o.flightUrl)}" target="_blank" rel="noopener nofollow">Kúpiť let</a>` : ''}</div>
    </div>
    <div class="d-sec">
      <h4>Ubytovanie · ${shortDate.format(asLocal(o.out.dep))} – ${shortDate.format(asLocal(o.back.dep))}, ${esc(paxTxt)}</h4>
      <div class="stay">
        <a href="${esc(o.stay.booking)}" target="_blank" rel="noopener nofollow"><div><b>Booking.com</b><span>Hotely, apartmány a vily v meste ${esc(o.dest.citySk)}</span></div><span class="arr">→</span></a>
        <a href="${esc(o.stay.airbnb)}" target="_blank" rel="noopener nofollow"><div><b>Airbnb</b><span>Celé byty, domy a vily od miestnych</span></div><span class="arr">→</span></a>
        <a href="${esc(o.stay.google)}" target="_blank" rel="noopener nofollow"><div><b>Google Hotels</b><span>Porovnanie cien naprieč stránkami</span></div><span class="arr">→</span></a>
      </div>
      <p class="note">Otvorí sa stránka s vyplneným mestom, dátumami a počtom osôb.</p>
    </div>`;
  lastFocus = document.activeElement;
  $('#scrim').hidden = false;
  d.setAttribute('aria-hidden', 'false');
  requestAnimationFrame(() => { d.classList.add('open'); d.focus(); });
  d.querySelector('.close').addEventListener('click', closeDetail);
}
function closeDetail() {
  const d = $('#drawer');
  d.classList.remove('open');
  d.setAttribute('aria-hidden', 'true');
  $('#scrim').hidden = true;
  lastFocus?.focus?.();
}
$('#scrim').addEventListener('click', closeDetail);
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeDetail(); });

/* ---------- Štart ---------- */
async function load() {
  try {
    const r = await fetch(`deals.json?t=${Math.floor(Date.now() / 600000)}`);
    if (!r.ok) throw new Error(r.status);
    D = await r.json();
    $('#updated').innerHTML = `<span class="dot"></span>Aktualizované ${ago(D.generatedAt)}`;
    const n = $('#notice');
    n.hidden = !D.errors?.length;
    if (D.errors?.length) n.textContent = 'Pri poslednej aktualizácii niektoré aerolinky neodpovedali – ponuky môžu byť staršie.';
    render();
  } catch {
    $('#results').innerHTML = '<div class="empty"><h2>Ponuky sa nepodarilo načítať</h2><p>Skús obnoviť stránku o chvíľu.</p></div>';
  }
}
initFilters();
load();
