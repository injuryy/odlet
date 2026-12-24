// Postaví verejnú statickú verziu Odletu do priečinka site/ (pre GitHub Pages).
// Spúšťa ho GitHub Action každé 4 hodiny; dá sa spustiť aj ručne: npm run build:site
import { mkdir, writeFile, readFile, copyFile, readdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultSearch } from '../src/settings.js';
import { fetchRyanair } from '../src/sources/ryanair.js';
import { fetchTravelpayouts } from '../src/sources/travelpayouts.js';
import { buildDeals } from '../src/deals.js';
import { saveHistory, readJson, writeJson } from '../src/history.js';
import { cityInSlovak, countryInSlovak } from '../src/names.js';

// 2. pád miest odletu pre zoznam vo vyhľadávačoch („z Krakova“)
const Z_MESTA = { BTS: 'Bratislavy', KSC: 'Košíc', TAT: 'Popradu', VIE: 'Viedne', BUD: 'Budapešti', KRK: 'Krakova', KTW: 'Katovíc' };

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'site');
const DATA = join(ROOT, 'site-data'); // história cien sa commituje do repozitára
const WEB = join(ROOT, 'web');
const SITE_URL = (process.env.SITE_URL || 'http://localhost:5174/').replace(/\/?$/, '/');
const UPDATE_HOURS = 4;

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function scan(now) {
  // široké hľadanie – zúženie (osoby, noci, rozpočet, cieľ) robí stránka u návštevníka
  const search = { ...defaultSearch(now), minNights: 2, maxNights: 10 };
  const log = msg => process.stdout.write(msg + '\n');
  const parts = await Promise.all([
    fetchRyanair(search, { onProgress: p => { if (Math.round(p * 100) % 25 === 0) log(`Ryanair ${Math.round(p * 100)} %`); } }),
    fetchTravelpayouts(search, { token: process.env.TRAVELPAYOUTS_TOKEN, dataDir: DATA }),
  ]);
  return { offers: parts.flatMap(p => p.offers), errors: parts.flatMap(p => p.errors), failed: parts.flatMap(p => p.failed ?? []) };
}

function toPublic(o) {
  return {
    id: o.id, source: o.source, airline: o.airline,
    origin: { code: o.origin.code, city: o.origin.city, citySk: cityInSlovak(o.origin.city) },
    dest: { code: o.dest.code, city: o.dest.city, citySk: cityInSlovak(o.dest.city), countrySk: countryInSlovak(o.dest.countryCode, o.dest.country) },
    out: o.out, back: o.back, nights: o.nights, pricePerPerson: o.pricePerPerson,
    priceCheckedAt: o.priceCheckedAt, bookUrl: o.bookUrl,
    baseline: o.baseline, discountPct: o.discountPct, tier: o.tier,
  };
}

/** Viditeľný textový prehľad pre vyhľadávače (a ľudí bez JavaScriptu). */
function seoList(offers) {
  const best = new Map();
  for (const o of offers) {
    const k = o.dest.citySk;
    if (!best.has(k) || o.pricePerPerson < best.get(k).pricePerPerson) best.set(k, o);
  }
  const rows = [...best.values()].sort((a, b) => a.pricePerPerson - b.pricePerPerson).slice(0, 40);
  return rows.map(o => `<li><b>${esc(o.dest.citySk)}</b> (${esc(o.dest.countrySk)}) z ${esc(Z_MESTA[o.origin.code] || o.origin.citySk)} – spiatočná letenka od ${o.pricePerPerson.toFixed(2).replace('.', ',')} €</li>`).join('\n          ');
}

async function main() {
  const now = new Date();
  await mkdir(OUT, { recursive: true });
  const prev = await readJson(DATA, 'deals.json', null, { strict: true });
  let deals;
  // --no-scan: len poskladá stránku z posledných dát (na úpravy vzhľadu), site-data nemení
  if (process.argv.includes('--no-scan') && prev) {
    deals = prev;
  } else {
    const history = await readJson(DATA, 'history.json', {}, { strict: true });
    const built = buildDeals({ prev, scan: await scan(now), history, now, updateHours: UPDATE_HOURS, toPublic });
    deals = built.deals;
    if (built.history) await saveHistory(DATA, built.history);
    else console.warn('Žiadne nové ponuky – nechávam predchádzajúce.');
    // v GitHub Actions sa ukáže ako upozornenie pri behu
    for (const e of deals.errors) console.warn(`::warning::${e}`);
    await writeJson(DATA, 'deals.json', deals);
  }
  await writeFile(join(OUT, 'deals.json'), JSON.stringify(deals));

  // statické súbory
  // verzia v adresách súborov → prehliadač si po zmene nenechá starú verziu
  const V = Date.now().toString(36);
  for (const f of await readdir(WEB)) {
    if (f === 'index.html') continue;
    if (f === 'site.js') await writeFile(join(OUT, f), (await readFile(join(WEB, f), 'utf8')).replace("from './links.js'", `from './links.js?v=${V}'`));
    else await copyFile(join(WEB, f), join(OUT, f));
  }
  await copyFile(join(ROOT, 'public', 'app.css'), join(OUT, 'app.css'));
  await copyFile(join(ROOT, 'src', 'links.js'), join(OUT, 'links.js'));

  const updated = new Intl.DateTimeFormat('sk-SK', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Bratislava' }).format(new Date(deals.generatedAt));
  const html = (await readFile(join(WEB, 'index.html'), 'utf8'))
    .replaceAll('{{SITE_URL}}', SITE_URL)
    .replace('href="app.css"', `href="app.css?v=${V}"`)
    .replace('href="site.css"', `href="site.css?v=${V}"`)
    .replace('src="site.js"', `src="site.js?v=${V}"`)
    .replaceAll('{{UPDATED}}', esc(updated))
    .replaceAll('{{COUNT}}', String(deals.offers.length))
    .replace('{{SEO_LIST}}', seoList(deals.offers));
  await writeFile(join(OUT, 'index.html'), html);
  await writeFile(join(OUT, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${SITE_URL}sitemap.xml\n`);
  await writeFile(join(OUT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${SITE_URL}</loc><lastmod>${deals.generatedAt.slice(0, 10)}</lastmod><changefreq>hourly</changefreq></url></urlset>\n`);
  await writeFile(join(OUT, '.nojekyll'), '');
  console.log(`Hotovo: ${deals.offers.length} výhodných z ${deals.totalFound} letov, chyby: ${deals.errors.length}`);
}

main().catch(e => { console.error(e); process.exit(1); });
