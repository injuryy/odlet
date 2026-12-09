# Odlet – plán implementácie

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Lokálna web appka, ktorá hľadá spiatočné lety zo SK a okolia, vyberá len naozaj výhodné a k letu ponúka ubytovanie.

**Architecture:** Node server (`server.js`) bez frameworku podáva statickú stránku z `public/` a JSON API. Zdroje cien sú moduly s rovnakým výstupom `Offer`; skenovač ich zavolá, ohodnotí ponuky voči histórii cien a uloží stav do `data/*.json`. Stránka (vanilla JS) sa pýta API a ukazuje výsledky.

**Tech Stack:** Node.js 26 (vstavaný `fetch`, `node:http`, `node:test`), ES moduly, žiadne npm závislosti.

**Spec:** `docs/navrh.md`

## Global Constraints
- Len spiatočné lety. Predvolené odletiská: BTS, KSC, TAT, VIE, BUD, KRK, KTW.
- Predvolené: 1 dospelý, 0 detí, pobyt 2–7 nocí, najbližších 6 mesiacov, auto-hľadanie každých 30 min.
- „Super“ = zľava ≥ 40 % alebo cena za osobu tam aj späť ≤ 40 €; „Dobrá“ = zľava ≥ 20 %; ostatné sa v prehľade nezobrazia.
- Cena spolu = cena za osobu × (dospelí + deti); v detaile poznámka, že presnú cenu potvrdí aerolinka.
- Wizz Air sa nevolá priamo (len cez Travelpayouts). Medzi požiadavkami na ten istý zdroj pauza ≥ 1,5 s.
- Vzhľad B „Nočný let“: pozadie #121417, karty #1A1D21, rámik #2A2E34, text #E9E6DF, tlmený #8C8A84, akcent #C9A86A / #E9D3A4. Bez emoji, bez hravých farieb.
- Celé UI po slovensky. Port 5173. Projekt nie je git repo – kroky „commit“ vynechať.

## Review Focus
1. Zdroj spadne / timeout / zmení formát → ostatné zdroje sa ukážu, v UI je nenápadná hláška „Ryanair teraz neodpovedá“, appka nespadne.
2. Filtre bez výsledkov → prázdny stav s návrhom (rozšíriť dátumy alebo rozpočet), nie prázdna stránka.
3. Stará cena → karta aj detail ukazujú „cena overená pred X h“; staršie ako 24 h sa nezaradia medzi Super.
4. Neplatný vstup (0 dospelých, min. nocí > max., dátum v minulosti) → chyba pri poli, hľadanie sa nespustí; server to odmietne aj sám (400).
5. Rovnaká ponuka v ďalšom skene → nenotifikuje sa znova.

---

## Typ `Offer` (zdieľaný všetkými úlohami)
```js
{ id: string,                 // `${source}:${origin}-${dest}:${outDate}:${backDate}`
  source: 'ryanair'|'travelpayouts', airline: string,
  origin: { code, city, country }, dest: { code, city, country },
  out:  { dep: ISO, arr: ISO|null, flightNo: string|null },
  back: { dep: ISO, arr: ISO|null, flightNo: string|null },
  nights: number, pricePerPerson: number, currency: 'EUR',
  priceCheckedAt: ISO,        // kedy zdroj cenu naposledy overil
  bookUrl: string|null }
```
Ohodnotená ponuka = `Offer & { baseline: number|null, discountPct: number|null, tier: 'super'|'good'|'normal', stale: boolean }`.

`Search` (nastavenie hľadania): `{ origins: string[], dateFrom: 'YYYY-MM-DD', dateTo: 'YYYY-MM-DD', minNights, maxNights, adults, children, maxPricePerPerson: number|null, destQuery: string, autoMinutes: number }`.

---

### Task 1: Kostra, nastavenia a odkazy

**Files:**
- Create: `package.json` (`"type":"module"`, scripts `start: node server.js`, `test: node --test`)
- Create: `src/settings.js`, `src/links.js`
- Create: `.env.example` (`TRAVELPAYOUTS_TOKEN=`)
- Test: `test/settings.test.js`, `test/links.test.js`

**Interfaces:**
- Produces: `defaultSearch(today: Date): Search`; `validateSearch(s): { ok: boolean, errors: Record<string,string> }`; `loadSettings(dir): Promise<Search>`; `saveSettings(dir, s): Promise<void>` (súbor `data/settings.json`).
- Produces: `flightUrl(offer, search): string|null`; `stayLinks(offer, search): { booking, airbnb, google }` (každé `string`).

- [ ] **Step 1: Testy**
  - `defaultSearch(new Date('2026-12-09'))` → origins 7 letísk podľa Global Constraints, `dateFrom '2026-12-10'`, `dateTo '2027-06-09'`, `minNights 2`, `maxNights 7`, `adults 1`, `children 0`, `autoMinutes 30`.
  - `validateSearch` vráti chybu pre `adults: 0`, `minNights: 5, maxNights: 3`, `dateFrom` v minulosti, prázdne `origins`.
  - `stayLinks` pre Rím 24.–28. 1. 2027, 2 dospelí: booking URL obsahuje `ss=Rome`, `checkin=2027-01-24`, `checkout=2027-01-28`, `group_adults=2`; airbnb `/s/Rome/homes` + `checkin`, `checkout`, `adults=2`; google obsahuje mesto.
  - `flightUrl` pre ryanair ponuku obsahuje `originIata=BTS`, `destinationIata=CIA`, `dateOut=2027-01-24`, `dateIn=2027-01-28`, `adults=2`, `isReturn=true`; pre travelpayouts vráti `offer.bookUrl`.
- [ ] **Step 2:** `npm test` → FAIL (moduly neexistujú).
- [ ] **Step 3:** Implementovať. Ubytovanie: dátumy = `out.dep` a `back.dep` (len dátum), deti sa posielajú ako `group_children` / `children`. Ryanair odkaz: `https://www.ryanair.com/sk/sk/trip/flights/select?...`.
- [ ] **Step 4:** `npm test` → PASS.

### Task 2: Zdroj Ryanair

**Files:**
- Create: `src/sources/ryanair.js`, `src/sources/util.js`
- Test: `test/ryanair.test.js`, fixture `test/fixtures/ryanair-roundtrip.json` (skutočná odpoveď uložená z API, skrátená na 3 ponuky)

**Interfaces:**
- Produces: `parseRyanair(json, origin: string, now: Date): Offer[]`; `fetchRyanair(search, { fetch, sleep }): Promise<{ offers: Offer[], errors: string[] }>`.
- Produces (util): `monthWindows(dateFrom, dateTo): Array<{from,to}>`; `politeFetchJson(url, { fetch, timeoutMs=15000 })`.

- [ ] **Step 1: Testy**
  - `parseRyanair(fixture, 'BTS')` → 3 ponuky; prvá: dest `CIA`, city `Rome`, `pricePerPerson 29.98`, `nights 4`, `out.flightNo 'FR4225'`, `priceCheckedAt` z `outbound.priceUpdated` (staršia z dvoch hodnôt), `source 'ryanair'`.
  - `monthWindows('2026-12-10','2027-02-15')` → 3 okná (dec, jan, feb) orezané na zadaný rozsah.
  - `fetchRyanair` s falošným `fetch`, ktorý pre jedno okno hodí chybu → vráti ponuky z ostatných okien a 1 text v `errors`.
  - Volá sa URL `https://services-api.ryanair.com/farfnd/v4/roundTripFares` s `departureAirportIataCode`, `outboundDepartureDateFrom/To`, `inboundDepartureDateFrom/To` (= okno + min/max nocí), `durationFrom/To`, `currency=EUR`, `market=sk-sk`; medzi volaniami `sleep(1500)`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implementovať. Iteruje origins × mesačné okná. Ak je `maxPricePerPerson`, pošle `priceValueTo` (cena jedným smerom = polovica).
- [ ] **Step 4:** `npm test` → PASS.

### Task 3: Zdroj Travelpayouts (voliteľný)

**Files:**
- Create: `src/sources/travelpayouts.js`
- Test: `test/travelpayouts.test.js`, fixture `test/fixtures/tp-prices.json` (ručne podľa dokumentácie v3)

**Interfaces:**
- Produces: `parseTravelpayouts(json, cities: Map<code,{city,country}>, now): Offer[]`; `fetchTravelpayouts(search, { fetch, sleep, token }): Promise<{ offers, errors }>`. Bez `token` vráti `{ offers: [], errors: [] }` bez volania.

- [ ] **Step 1: Testy** – parsovanie `data[]` (`origin`, `destination`, `departure_at`, `return_at`, `price`, `airline`, `flight_number`, `link`) na `Offer`; `bookUrl = 'https://www.aviasales.com' + link`; zdroj nemá presný čas overenia → `priceCheckedAt = now − 6 h`, aby UI nepôsobilo, že cena je úplne čerstvá; bez tokenu žiadne volanie.
- [ ] **Step 2:** FAIL. **Step 3:** Implementovať: `GET https://api.travelpayouts.com/aviasales/v3/prices_for_dates?origin&departure_at=YYYY-MM&return_at=YYYY-MM&one_way=false&currency=eur&sorting=price&limit=1000&token`, mestá z `https://api.travelpayouts.com/data/en/cities.json` uložené v `data/cities.json`. Odfiltrovať ponuky, kde nights mimo min/max. **Step 4:** PASS.

### Task 4: Hodnotenie a história cien

**Files:**
- Create: `src/score.js`, `src/history.js`
- Test: `test/score.test.js`, `test/history.test.js`

**Interfaces:**
- Produces: `median(nums): number|null`; `scoreOffers(offers: Offer[], history: Record<routeKey, number[]>, now: Date): ScoredOffer[]` (zoradené: super, good, normal; vnútri podľa `discountPct` zostupne, potom ceny).
- Produces: `routeKey(offer) = origin.code + '-' + dest.code`; `loadHistory(dir)`, `saveHistory(dir, h)`; `addToHistory(h, offers, now): h` (každá trasa max. 200 posledných cien, záznamy `{p, t}` starších ako 120 dní vyhodiť).

- [ ] **Step 1: Testy**
  - baseline = medián z histórie trasy ∪ cien tej trasy v aktuálnom skene; pri < 3 hodnotách sa vezme medián všetkých cien do toho istého `dest.code` (zo všetkých odletísk); stále < 3 → `baseline null`, `discountPct null`.
  - Cena 30, baseline 79 → `discountPct 62`, `tier 'super'`. Cena 93, baseline 141 → 34, `'good'`. Cena 38 bez baseline → `'super'` (≤ 40 €). Cena 100, baseline 110 → `'normal'`.
  - `priceCheckedAt` staršie ako 24 h → `stale true` a tier najviac `'good'`.
  - `addToHistory` neduplikuje tú istú ponuku (rovnaké `id`) v jednom dni.
- [ ] **Step 2:** FAIL. **Step 3:** Implementovať. **Step 4:** PASS.

### Task 5: Skenovač a server

**Files:**
- Create: `src/scanner.js`, `server.js`
- Create: `F:\projekty\.claude\launch.json` (config `odlet`: `node letenky/server.js`, port 5173)
- Test: `test/scanner.test.js`, `test/server.test.js`

**Interfaces:**
- Consumes: Tasks 1–4.
- Produces: `createScanner({ dataDir, sources, now }) → { scan(search): Promise<ScanResult>, state(): ScanState, startAuto(getSearch), stopAuto() }`.
  `ScanResult = { offers: ScoredOffer[], newSuper: string[] (ids), errors: string[], finishedAt: ISO }`; `ScanState = { running, lastResult, nextRunAt, autoOn }`. Seen-ids ukladať v `data/seen.json`.
- Produces HTTP API:
  - `GET /api/state` → `{ search, scan: ScanState, offers (len super+good, filtrované podľa maxPricePerPerson a destQuery), hasTravelpayouts }`
  - `POST /api/search` body `Search` → validuje (400 `{errors}`), uloží, spustí sken, vráti `202`.
  - `POST /api/auto` body `{ on: boolean }`.
  - Každá ponuka v odpovedi má navyše `total`, `flightUrl`, `stay` (z Task 1).
  - Ostatné cesty → súbory z `public/`, inak 404.

- [ ] **Step 1: Testy** – sken so 2 falošnými zdrojmi, jeden hodí výnimku → výsledok má ponuky druhého a 1 chybu; druhý sken s tou istou super ponukou → `newSuper` prázdne; dva súbežné `scan()` → druhý počká / nespustí duplicitne; `POST /api/search` s `adults: 0` → 400; `GET /api/state` → 200 a `offers` je pole.
- [ ] **Step 2:** FAIL. **Step 3:** Implementovať. `.env` čítať ručne (bez dotenv). Server pri štarte zapne auto-hľadanie podľa uloženého nastavenia. **Step 4:** PASS.
- [ ] **Step 5:** Ručne: `npm start`, `curl localhost:5173/api/state` → JSON; po skene obsahuje reálne ponuky z Ryanairu.

### Task 6: Stránka „Nočný let“

**Files:**
- Create: `public/index.html`, `public/app.css`, `public/app.js`

**Interfaces:**
- Consumes: HTTP API z Task 5.

Obrazovky (všetko v jednom HTML, prepína JS):
1. **Úvodné hľadanie** (pri prvom spustení, a kedykoľvek cez „Upraviť hľadanie“): logo `ODLET.`; veľký formulár – dospelí/deti (− / + stepper), odletiská (čipy na zaškrtnutie, kódy + mesto), obdobie (dva dátumy + rýchle voľby „najbližšie 3 / 6 mesiacov“), noci (min–max), max. cena za osobu, kam (text, prázdne = „kamkoľvek“); tlačidlo „Hľadať lety“. Validácia na klientovi s chybou pri poli (Review Focus 4).
2. **Výsledky**: horná lišta – logo, čipy so zhrnutím hľadania (klik = upraviť), stav „Sledujem ceny · pred X min“ so zlatou bodkou a prepínač auto-hľadania, tlačidlo „Hľadať teraz“. Mriežka kariet (ako v náhľade B): `BTS → CIA`, zľava v %, mesto, dátumy + noci, preškrtnutá bežná cena, cena za osobu, menšie „spolu X €“ pri viac osobách, „overené pred X h“. Super karty majú zlatý akcent, Dobré tlmený. Počas skenu jemný progress v lište; chyby zdrojov ako tichá hláška. Prázdny stav (Review Focus 2).
3. **Detail** (panel sprava po kliknutí na kartu): let tam a späť (časy, čísla letov, letiská), cena za osobu a spolu, poznámka o potvrdení ceny, tlačidlo „Kúpiť let“ (nové okno), sekcia **Ubytovanie** – tri riadky Booking / Airbnb / Google Hotels s dátumami a počtom osôb, každý otvára odkaz z `stay`.
- Polling `GET /api/state` každých 5 s počas skenu, inak 60 s. Pri nových `newSuper` → `Notification` (povolenie sa pýta až po prvom kliknutí na prepínač sledovania) + zvýraznenie karty.
- Písmo: Inter z Google Fonts (fallback system-ui), čísla `font-variant-numeric: tabular-nums`. Responzívne do 1 stĺpca pod 700 px.

- [ ] **Step 1:** Implementovať tri obrazovky.
- [ ] **Step 2:** `preview_start odlet`, prejsť: úvodné hľadanie → výsledky → detail → odkazy na ubytovanie majú správne dátumy a počet osôb; screenshot.
- [ ] **Step 3:** Skontrolovať konzolu bez chýb a mobilnú šírku.
