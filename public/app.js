const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const plural = (n, one, few, many) => `${n} ${n === 1 ? one : n >= 2 && n <= 4 ? few : many}`;
const eur = n => new Intl.NumberFormat('sk-SK', { maximumFractionDigits: n % 1 ? 2 : 0, minimumFractionDigits: n % 1 ? 2 : 0 }).format(n) + ' €';
const dayFmt = new Intl.DateTimeFormat('sk-SK', { weekday: 'short', day: 'numeric', month: 'numeric' });
const longFmt = new Intl.DateTimeFormat('sk-SK', { weekday: 'long', day: 'numeric', month: 'long' });
const shortDate = new Intl.DateTimeFormat('sk-SK', { day: 'numeric', month: 'numeric' });
const asLocal = iso => new Date(iso.slice(0, 19));
const time = iso => iso ? iso.slice(11, 16) : '';
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function ago(iso) {
  if (!iso) return '';
  const m = Math.round((Date.now() - new Date(iso)) / 60000);
  if (m < 1) return 'práve teraz';
  if (m < 60) return `pred ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `pred ${h} h`;
  const d = Math.round(h / 24);
  return `pred ${d} ${d === 1 ? 'dňom' : 'dňami'}`;
}

let S = null;           // posledný stav zo servera
let view = 'search';
let pollTimer = null;
const freshIds = new Set(JSON.parse(sessionStorage.getItem('odlet.fresh') || '[]'));

/* ---------------- API ---------------- */
async function api(path, body) {
  const r = await fetch(path, body === undefined ? {} : {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, data: j };
}

async function refresh() {
  clearTimeout(pollTimer);
  try {
    const { ok, data } = await api('/api/state');
    if (ok) onState(data);
  } catch { showNotice('Appka Odlet neodpovedá. Je server spustený?'); }
  pollTimer = setTimeout(refresh, S?.scan.running ? 2500 : 30000);
}

function onState(next) {
  const prevFinished = S?.scan.finishedAt;
  S = next;
  if (!formTouched) fillForm(S.search);
  renderTop();
  if (view === 'results') renderResults();
  if (S.scan.finishedAt && S.scan.finishedAt !== prevFinished) handleNewSuper();
}

/* ---------------- Formulár ---------------- */
let formTouched = false;
const form = $('#search-form');
const formState = { adults: 1, children: 0, origins: [] };

function fillForm(s) {
  formState.adults = s.adults;
  formState.children = s.children;
  formState.origins = [...s.origins];
  $('[data-field=adults] output').textContent = s.adults;
  $('[data-field=children] output').textContent = s.children;
  form.dateFrom.value = s.dateFrom;
  form.dateTo.value = s.dateTo;
  form.minNights.value = s.minNights;
  form.maxNights.value = s.maxNights;
  form.maxPricePerPerson.value = s.maxPricePerPerson ?? '';
  form.destQuery.value = s.destQuery;
  renderOrigins();
}

function renderOrigins() {
  $('#origins').innerHTML = (S?.origins ?? []).map(o => `
    <button type="button" class="chip" data-code="${esc(o.code)}" aria-pressed="${formState.origins.includes(o.code)}">
      <b>${esc(o.code)}</b>${esc(o.city)}
    </button>`).join('');
}

$('#origins').addEventListener('click', e => {
  const b = e.target.closest('.chip');
  if (!b) return;
  formTouched = true;
  const c = b.dataset.code;
  formState.origins = formState.origins.includes(c) ? formState.origins.filter(x => x !== c) : [...formState.origins, c];
  b.setAttribute('aria-pressed', formState.origins.includes(c));
  clearErr('origins');
});

$$('.stepper').forEach(st => st.addEventListener('click', e => {
  const b = e.target.closest('button[data-step]');
  if (!b) return;
  formTouched = true;
  const f = st.dataset.field;
  const min = f === 'adults' ? 1 : 0;
  formState[f] = Math.max(min, Math.min(9, formState[f] + Number(b.dataset.step)));
  st.querySelector('output').textContent = formState[f];
  clearErr(f);
}));

$$('.quick button').forEach(b => b.addEventListener('click', () => {
  formTouched = true;
  const from = new Date(); from.setDate(from.getDate() + 1);
  const to = new Date(); to.setMonth(to.getMonth() + Number(b.dataset.months));
  form.dateFrom.value = ymd(from);
  form.dateTo.value = ymd(to);
  clearErr('dateFrom'); clearErr('dateTo');
}));

form.addEventListener('input', e => { formTouched = true; if (e.target.name) clearErr(e.target.name); });

function clearErr(f) { const el = $(`[data-err="${f}"]`); if (el) el.textContent = ''; }
function showErrors(errs) {
  $$('[data-err]').forEach(el => { el.textContent = errs[el.dataset.err] || ''; });
  const first = Object.keys(errs)[0];
  (form[first] || $(`[data-err="${first}"]`))?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
}

function readForm() {
  const num = v => v === '' ? NaN : Number(v);
  const price = form.maxPricePerPerson.value.trim();
  return {
    ...S.search,
    origins: formState.origins,
    adults: formState.adults,
    children: formState.children,
    dateFrom: form.dateFrom.value,
    dateTo: form.dateTo.value,
    minNights: num(form.minNights.value),
    maxNights: num(form.maxNights.value),
    maxPricePerPerson: price === '' ? null : Number(price),
    destQuery: form.destQuery.value.trim(),
  };
}

function validate(s) {
  const e = {};
  const today = ymd(new Date());
  if (!s.origins.length) e.origins = 'Vyber aspoň jedno letisko.';
  if (!s.dateFrom) e.dateFrom = 'Zadaj dátum.';
  else if (s.dateFrom < today) e.dateFrom = 'Dátum je v minulosti.';
  if (!s.dateTo) e.dateTo = 'Zadaj dátum.';
  else if (s.dateFrom && s.dateTo < s.dateFrom) e.dateTo = 'Koniec je pred začiatkom.';
  const okN = n => Number.isInteger(n) && n >= 1 && n <= 30;
  if (!okN(s.minNights)) e.minNights = 'Zadaj 1 až 30 nocí.';
  if (!okN(s.maxNights)) e.maxNights = 'Zadaj 1 až 30 nocí.';
  if (!e.minNights && !e.maxNights && s.minNights > s.maxNights) e.minNights = 'Najmenej nocí nemôže byť viac ako najviac.';
  if (s.maxPricePerPerson !== null && !(s.maxPricePerPerson > 0)) e.maxPricePerPerson = 'Zadaj kladnú sumu alebo nechaj prázdne.';
  return e;
}

form.addEventListener('submit', async e => {
  e.preventDefault();
  const s = readForm();
  const errs = validate(s);
  if (Object.keys(errs).length) return showErrors(errs);
  const btn = form.querySelector('[type=submit]');
  btn.disabled = true;
  // klik na Hľadať je gesto používateľa → vhodná chvíľa spýtať sa na upozornenia
  if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
  try {
    const { ok, status, data } = await api('/api/search', s);
    if (status === 400) return showErrors(data.errors || {});
    if (!ok) return showErrors({ destQuery: 'Hľadanie sa nepodarilo spustiť. Skús znova.' });
    formTouched = false;
    localStorage.setItem('odlet.started', '1');
    onState(data);
    show('results');
    refresh();
  } finally { btn.disabled = false; }
});

/* ---------------- Horná lišta ---------------- */
function renderTop() {
  const sc = S.scan;
  const w = $('#watch');
  w.setAttribute('aria-pressed', sc.autoOn);
  let txt;
  if (sc.running) txt = `Hľadám… ${Math.round(sc.progress * 100)} %`;
  else if (sc.autoOn) txt = `Sledujem ceny${sc.finishedAt ? ' · ' + ago(sc.finishedAt) : ''}`;
  else txt = sc.finishedAt ? `Hľadané ${ago(sc.finishedAt)} · sledovanie vypnuté` : 'Sledovanie vypnuté';
  $('#watch-text').textContent = txt;
  w.title = sc.autoOn ? 'Klikni pre vypnutie automatického hľadania' : 'Klikni a appka bude hľadať sama každých ' + S.search.autoMinutes + ' minút';

  const p = $('#progress');
  p.classList.toggle('on', sc.running);
  p.firstElementChild.style.width = sc.running ? `${Math.max(4, sc.progress * 100)}%` : '100%';

  $('#scan-now').hidden = view !== 'results' || sc.running;
  const sum = $('#summary');
  sum.hidden = view !== 'results';
  if (view === 'results') {
    const s = S.search;
    const pax = plural(s.adults, 'dospelý', 'dospelí', 'dospelých') + (s.children ? ', ' + plural(s.children, 'dieťa', 'deti', 'detí') : '');
    const orig = s.origins.length > 2 ? `${s.origins[0]} +${s.origins.length - 1}` : s.origins.join(', ');
    const dates = `${shortDate.format(new Date(s.dateFrom))} – ${shortDate.format(new Date(s.dateTo))}`;
    const chips = [
      ['Kto', pax], ['Odkiaľ', orig], ['Kedy', dates], ['Pobyt', `${s.minNights}–${s.maxNights} nocí`],
      ['Rozpočet', s.maxPricePerPerson ? `do ${eur(s.maxPricePerPerson)}` : 'bez limitu'],
      ['Kam', s.destQuery || 'kamkoľvek'],
    ];
    sum.innerHTML = chips.map(([k, v]) => `<button type="button" title="Upraviť hľadanie"><small>${k}</small>${esc(v)}</button>`).join('');
  }
}

$('#summary').addEventListener('click', e => { if (e.target.closest('button')) show('search'); });
$('#logo').addEventListener('click', e => { e.preventDefault(); show('search'); });
$('#scan-now').addEventListener('click', async () => {
  const { data } = await api('/api/scan', {});
  if (data?.scan) onState(data);
  refresh();
});
$('#watch').addEventListener('click', async () => {
  const on = !S.scan.autoOn;
  if (on && 'Notification' in window && Notification.permission === 'default') {
    try { await Notification.requestPermission(); } catch { /* nevadí */ }
  }
  const { ok } = await api('/api/auto', { on });
  if (ok) refresh();
});

/* ---------------- Výsledky ---------------- */
function showNotice(text) {
  const n = $('#notice');
  n.hidden = !text;
  n.textContent = text || '';
}

function cardHtml(o, i) {
  const pct = o.discountPct ? `−${o.discountPct} %` : o.pricePerPerson <= 40 ? 'do 40 €' : '';
  const pax = S.search.adults + S.search.children;
  return `
    <button type="button" class="card ${o.tier}${freshIds.has(o.id) ? ' fresh' : ''}" data-id="${esc(o.id)}" style="animation-delay:${Math.min(i, 20) * 25}ms">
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

function renderResults() {
  const sc = S.scan;
  const el = $('#results');
  const offers = sc.matchesSearch || !sc.running ? S.offers : [];

  const notes = [];
  const names = [...new Set(sc.errors.map(e => e.split(' ')[0].replace(':', '')))];
  const who = `${names.join(' a ')} teraz ${names.length > 1 ? 'neodpovedajú' : 'neodpovedá'}`;
  if (sc.kept) notes.push(`${who}. Ukazujem výsledky z hľadania ${ago(sc.finishedAt)} – skúsim to znova pri ďalšom hľadaní.`);
  else if (sc.errors.length) notes.push(`${who} úplne – ukazujem, čo sa podarilo nájsť.`);
  if (!sc.matchesSearch && !sc.running && sc.finishedAt) notes.push('Výsledky sú z predchádzajúceho hľadania. Klikni na „Hľadať teraz“.');
  showNotice(notes.join(' '));

  if (!offers.length && (sc.running || !sc.finishedAt)) {
    el.innerHTML = `
      <p class="loading-text">Prehľadávam aerolinky z ${plural(S.search.origins.length, 'letiska', 'letísk', 'letísk')}… ${Math.round(sc.progress * 100)} %</p>
      <div class="grid">${'<div class="skeleton"></div>'.repeat(8)}</div>`;
    return;
  }
  if (!offers.length && sc.errors.length && !sc.totalFound) {
    el.innerHTML = `
      <div class="empty">
        <h2>Aerolinky teraz neodpovedajú</h2>
        <p>${esc(who)}, takže nevieme povedať, či sú lety lacné. Skús to o chvíľu znova.</p>
        <div class="btns"><button class="btn ghost" type="button" data-act="retry">Skúsiť znova</button></div>
      </div>`;
    return;
  }
  if (!offers.length) {
    el.innerHTML = `
      <div class="empty">
        <h2>Teraz nič výnimočné</h2>
        <p>Pre tieto podmienky sme nenašli let, ktorý by bol výrazne lacnejší ako bežne. Skús širšie obdobie, viac letísk alebo vyšší rozpočet${sc.autoOn ? ' – alebo nechaj appku sledovať ceny, ozve sa sama' : ''}.</p>
        <div class="btns">
          <button class="btn ghost" type="button" data-act="edit">Upraviť hľadanie</button>
          ${sc.autoOn ? '' : '<button class="btn gold" type="button" data-act="watch">Sledovať ceny</button>'}
        </div>
      </div>`;
    return;
  }
  const sup = offers.filter(o => o.tier === 'super');
  const good = offers.filter(o => o.tier === 'good');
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
  if (card) return openDetail(card.dataset.id);
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'edit') show('search');
  if (act === 'watch') $('#watch').click();
  if (act === 'retry') $('#scan-now').click();
});

/* ---------------- Detail ---------------- */
let lastFocus = null;
function openDetail(id) {
  const o = S.offers.find(x => x.id === id);
  if (!o) return;
  const s = S.search;
  const pax = s.adults + s.children;
  const paxTxt = plural(s.adults, 'dospelý', 'dospelí', 'dospelých') + (s.children ? ', ' + plural(s.children, 'dieťa', 'deti', 'detí') : '');
  const leg = (label, l, from, to) => `
    <div class="leg-head"><span>${label}</span><span>${esc(longFmt.format(asLocal(l.dep)))}${l.flightNo ? ' · ' + esc(l.flightNo) : ''}</span></div>
    <div class="leg">
      <div><div class="t">${time(l.dep)}</div><div class="c">${esc(from)}</div></div>
      <div class="mid"><i></i>${esc(o.airline)}</div>
      <div class="r"><div class="t">${l.arr ? time(l.arr) : '—'}</div><div class="c">${esc(to)}</div></div>
    </div>`;
  const nightsTxt = plural(o.nights, 'noc', 'noci', 'nocí');
  const d = $('#drawer');
  d.innerHTML = `
    <button class="close" type="button" aria-label="Zavrieť">✕</button>
    <div class="d-route">${esc(o.origin.code)} → ${esc(o.dest.code)} · ${esc(o.airline.toUpperCase())}</div>
    <h2 class="d-city">${esc(o.dest.citySk)}</h2>
    <div class="d-country">${esc(o.dest.countrySk)} · z ${esc(o.origin.citySk)}</div>
    <span class="d-badge ${o.tier}">${o.tier === 'super' ? 'Super ponuka' : 'Dobrá ponuka'}${o.discountPct ? ` · o ${o.discountPct} % lacnejšie ako bežne` : ''}</span>

    <div class="d-sec">
      <h4>Lety · ${nightsTxt}</h4>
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
      <div class="d-actions">
        ${o.flightUrl ? `<a class="btn gold" href="${esc(o.flightUrl)}" target="_blank" rel="noopener">Kúpiť let</a>` : ''}
      </div>
    </div>

    <div class="d-sec">
      <h4>Ubytovanie · ${shortDate.format(asLocal(o.out.dep))} – ${shortDate.format(asLocal(o.back.dep))}, ${esc(paxTxt)}</h4>
      <div class="stay">
        <a href="${esc(o.stay.booking)}" target="_blank" rel="noopener"><div><b>Booking.com</b><span>Hotely, apartmány a vily v meste ${esc(o.dest.citySk)}</span></div><span class="arr">→</span></a>
        <a href="${esc(o.stay.airbnb)}" target="_blank" rel="noopener"><div><b>Airbnb</b><span>Celé byty, domy a vily od miestnych</span></div><span class="arr">→</span></a>
        <a href="${esc(o.stay.google)}" target="_blank" rel="noopener"><div><b>Google Hotels</b><span>Porovnanie cien naprieč stránkami</span></div><span class="arr">→</span></a>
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

/* ---------------- Upozornenia ---------------- */
function handleNewSuper() {
  const visible = new Set(S.offers.map(o => o.id));
  const ids = S.scan.newSuper.filter(id => visible.has(id));
  ids.forEach(id => freshIds.add(id));
  sessionStorage.setItem('odlet.fresh', JSON.stringify([...freshIds].slice(-300)));
  const key = 'odlet.notified';
  if (!ids.length || localStorage.getItem(key) === S.scan.finishedAt) return;
  localStorage.setItem(key, S.scan.finishedAt);
  if (view === 'results') renderResults();
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const best = S.offers.find(o => o.id === ids[0]);
  const n = new Notification(ids.length === 1 ? 'Nová super ponuka' : `${ids.length} nové super ponuky`, {
    body: best ? `${best.dest.citySk} z ${best.origin.citySk} za ${eur(best.pricePerPerson)} tam aj späť` : '',
    tag: 'odlet',
  });
  n.onclick = () => { window.focus(); show('results'); if (best) openDetail(best.id); };
}

/* ---------------- Prepínanie obrazoviek ---------------- */
function show(v) {
  view = v;
  $('#view-search').hidden = v !== 'search';
  $('#view-results').hidden = v !== 'results';
  if (v === 'search' && S) { formTouched = false; fillForm(S.search); $$('[data-err]').forEach(e => e.textContent = ''); }
  if (S) { renderTop(); if (v === 'results') renderResults(); }
  window.scrollTo({ top: 0 });
}

(async function init() {
  const { ok, data } = await api('/api/state').catch(() => ({ ok: false }));
  if (!ok) { show('results'); return showNotice('Appka Odlet neodpovedá. Je server spustený?'); }
  S = data;
  fillForm(S.search);
  const started = localStorage.getItem('odlet.started') || S.scan.finishedAt;
  show(started ? 'results' : 'search');
  if (S.scan.finishedAt) handleNewSuper();
  pollTimer = setTimeout(refresh, S.scan.running ? 2500 : 30000);
})();
