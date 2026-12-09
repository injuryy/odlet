# Odlet

Lovec výhodných spiatočných letov zo Slovenska a okolia (BTS, KSC, TAT, VIE, BUD, KRK, KTW).

## Spustenie
```
cd F:\projekty\letenky
npm start
```
Otvor http://localhost:5173. Alebo povedz Claudovi „spusti Odlet“ (konfigurácia `odlet` v `F:\projekty\.claude\launch.json`).

Kým server beží, hľadá sám každých 30 minút (prepínač „Sledujem ceny“ hore).

## Viac aerolíniek (Wizz Air a ďalšie)
1. Bezplatná registrácia na travelpayouts.com → API token.
2. Skopíruj `.env.example` na `.env` a doplň `TRAVELPAYOUTS_TOKEN=...`.
3. Reštartuj server.

## Dáta
`data/` – nastavenie hľadania, história cien (z nej sa počíta „bežná cena“), posledné výsledky. Zmazaním sa appka vráti na začiatok.

## Testy
`npm test`

## Verejná stránka (GitHub Pages)
- `web/` – verejná stránka (filtre bežia u návštevníka), `scripts/build-site.js` ju poskladá do `site/`.
- `.github/workflows/aktualizacia.yml` – každé 4 hodiny hľadá lety, uloží históriu do `site-data/` a nasadí stránku.
- Lokálny náhľad: `npm run build:site` (alebo `node scripts/build-site.js --no-scan`), potom `npm run preview:site` → http://localhost:5174
- Travelpayouts na webe: v GitHube Settings → Secrets → Actions pridaj `TRAVELPAYOUTS_TOKEN`.
