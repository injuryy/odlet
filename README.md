# Odlet

Odlet hľadá **spiatočné letenky, ktoré sú výrazne lacnejšie, než na danej trase bývajú**. Odlety: Bratislava, Košice, Poprad, Viedeň, Budapešť, Krakov a Katovice.

**Stránka: https://injuryy.github.io/odlet/**

Letenky nepredáva. Ukáže let, cenu a porovnanie s bežnou cenou a odkáže na stránku aerolinky. K cieľu pridá odkazy na ubytovanie (Booking.com, Airbnb, Google Hotels) s vyplnenými dátumami.

## Ako to funguje

1. GitHub Action niekoľkokrát denne prečíta ceny spiatočných letov Ryanairu na najbližších 6 mesiacov, pobyt 2 až 10 nocí.
2. Každú cenu si zapíše do histórie trasy (`site-data/history.json`, najviac 120 dní a 200 cien na trasu).
3. **Bežná cena** je medián cien trasy z histórie a z aktuálneho hľadania. Pri málo údajoch sa použijú ceny do toho istého cieľa zo všetkých letísk.
4. Na stránku sa dostanú len výhodné lety:
   - **Super**: aspoň o 40 % lacnejšie ako bežne, alebo do 40 € tam aj späť (ak to na trase nie je bežná cena),
   - **Dobré**: aspoň o 20 % lacnejšie.
5. Hotová stránka sa nasadí na GitHub Pages. Filtre bežia v prehliadači návštevníka.

Keď sa časť cien nepodarí prečítať, ponuky z tejto časti ostanú najviac 24 hodín s pôvodným časom overenia. Keď zlyhá celé hľadanie, ostane posledný výsledok aj s jeho časom a stránka na výpadok upozorní. Cena overená pred viac ako 24 hodinami sa nikdy neoznačí ako Super.

## Obmedzenia

- **Ceny platia v čase overenia.** Pri každej ponuke je napísané, kedy to bolo. Konečnú cenu ukáže až stránka aerolinky.
- Ceny sú za jednu osobu, bez batožiny do podpalubia. Pre viac osôb stránka cenu len vynásobí.
- Hľadanie je naplánované každé 4 hodiny, GitHub ho však často spustí neskôr alebo vynechá.
- Bez kľúča Travelpayouts sú v ponuke len lety Ryanairu.
- „Bežná cena“ vychádza z cien, ktoré Odlet sám videl. Nie je to oficiálny údaj aerolinky.
- Projekt **nie je prepojený s Ryanairom** ani s inou aerolinkou, a nie je nimi schválený. Používa rozhranie, ktoré nie je zdokumentované a môže sa kedykoľvek zmeniť.

## Spustenie u seba

Treba [Node.js](https://nodejs.org) 20 alebo novší. Projekt nemá žiadne závislosti, `npm install` netreba.

```bash
git clone https://github.com/injuryy/odlet.git
cd odlet
npm start
```

Otvor http://localhost:5173. Lokálna verzia má vlastné nastavenie hľadania a po prvom hľadaní ho opakuje každých 30 minút (prepínač „Sledujem ceny“). Údaje ukladá do `data/`; po zmazaní priečinka začne odznova.

| Príkaz | Čo robí |
|---|---|
| `npm start` | lokálna aplikácia |
| `npm test` | testy (treba aj Git) |
| `npm run build:site` | vyhľadá lety a poskladá verejnú stránku do `site/` |
| `node scripts/build-site.js --no-scan` | poskladá stránku z posledných dát, bez hľadania |
| `npm run preview:site` | náhľad `site/` na http://localhost:5174 |

### Ďalšie aerolinky (voliteľné)

S bezplatným kľúčom z [travelpayouts.com](https://www.travelpayouts.com) pribudnú priame lety ďalších aeroliniek. Lokálne skopíruj `.env.example` na `.env` a doplň `TRAVELPAYOUTS_TOKEN`. Pre verejnú stránku ho pridaj v GitHube cez Settings → Secrets and variables → Actions. Kľúč nikdy necommituj.

## Čo je kde

| Cesta | Obsah |
|---|---|
| `src/` | zdroje cien, hodnotenie ponúk, história, odkazy |
| `scripts/` | zostavenie stránky a uloženie dát |
| `web/` | verejná stránka |
| `server.js`, `public/` | lokálna aplikácia |
| `site-data/` | posledné ponuky a história cien, zapisuje ich Action |
| `test/` | testy |
| `docs/` | pôvodný návrh a plán |
