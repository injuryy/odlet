# Letenky – lovec výhodných spiatočných letov (návrh)

Dátum: 2026-12-09

## Prečo a pre koho
Pre jedného človeka, ktorý lieta zo Slovenska a z blízkych letísk. Chce na jednom mieste vidieť
**spiatočné lety, ktoré sú naozaj nezvyčajne lacné**, bez prechádzania aerolinky po jednej.
K letu chce hneď možnosť zarezervovať ubytovanie v cieli (hotel, Airbnb, vila, Booking).
Vzor vzhľadu a pocitu: Kiwi, Pelikán – moderné, prehľadné, karty s cenou a cieľom.

## Ciele
- Hľadať **len spiatočné** lety z: BTS Bratislava, KSC Košice, TAT Poprad, VIE Viedeň,
  BUD Budapešť, KRK Krakov, KTW Katovice (zoznam sa dá v nastaveniach upraviť).
- Ciele „hocikam“ – appka sama nájde, kam sa dá lacno letieť.
- Každej ponuke dať **skóre výhodnosti** a zvýrazniť len tie, ktoré sú výrazne pod bežnou cenou.
- Hľadanie na tlačidlo **aj** automaticky každých N minút, kým appka beží; nová super ponuka
  = upozornenie v prehliadači (notifikácia Windows).
- Po rozkliknutí letu: detail (časy tam/späť, letisko, aerolinka, cena), tlačidlo na kúpu letu
  a **ubytovanie** – odkazy na Booking, Airbnb a Google Hotels s vyplneným mestom, dátumami
  a počtom osôb.

## Čo to nie je (non-goals)
- Nekupuje letenky ani nerezervuje ubytovanie – iba otvorí stránku predajcu.
- Neukazuje ceny ubytovania priamo v appke (Booking/Airbnb nemajú voľné rozhranie).
- Nie je to verejná stránka pre iných ľudí, beží len u používateľa.

## Čím by to zlyhalo, aj keby to technicky fungovalo (anti-goals)
- Zaplaví ťa stovkami „lacných“ letov, ktoré nie sú ničím výnimočné.
- Ukáže cenu, ktorá u predajcu už neplatí, a nepovie, aká je stará.
- Je pomalé alebo škaredé – appka má pôsobiť ako hotový produkt.
- Agresívne bombarduje aerolinky požiadavkami a dostane blok.

## Obmedzenia (zistené)
- **Ryanair**: verejné rozhranie na spiatočné ceny funguje bez kľúča (overené 9. 12. 2026,
  napr. BTS → Rím Ciampino tam aj späť za 29,98 €). Hlavný zdroj.
- **Wizz Air**: priamo je chránený proti robotom (403). Nebudeme ho obchádzať;
  Wizz Air sa dostane do výsledkov cez Travelpayouts.
- **Travelpayouts (Aviasales)**: bezplatný kľúč, pokrýva väčšinu aeroliniek vrátane Wizz Air,
  ceny sú z vyrovnávacej pamäte (môžu byť pár hodín staré). Voliteľné – bez kľúča appka beží
  len s Ryanairom.
- Na počítači je Node.js 26, Python nie je. Žiadne platené služby.

## Zvažované prístupy
1. **Lokálna web appka (Node server + stránka v prehliadači)** – ZVOLENÉ používateľom.
   Rýchla, nemíňa limit Clauda, môže hľadať na pozadí, neskôr sa dá zabaliť do programu.
2. Stránka v Claudovi, hľadá Claude – míňa limit, pomalé, aerolinky blokujú volania zo stránky.
3. Desktopový program (Electron) – to isté ako 1, len ťažšie, nič navyše.

## Ako to bude postavené (rozhodnuté)
- Priečinok `F:\projekty\letenky`. Node.js bez frameworkov a s minimom závislostí;
  dáta v JSON súboroch v `data/`.
- **Server** (`server.js`): podáva stránku, má API pre stránku a plánovač automatického hľadania.
- **Zdroje** ako samostatné moduly s rovnakým výstupom (jedna „ponuka“ = trasa, dátumy tam/späť,
  časy, aerolinka, cena spolu, mena, zdroj, čas zistenia, odkaz na kúpu):
  - `ryanair` – `farfnd/v4/roundTripFares` pre každé odletisko, okno dátumov po mesiacoch
    (aby bolo pre každý cieľ viac cien na porovnanie), dĺžka pobytu podľa nastavenia.
  - `travelpayouts` – len ak je v `.env` kľúč.
- **Skóre výhodnosti**: pre každú trasu (odkiaľ → kam) appka ukladá históriu nájdených cien.
  Bežná cena = medián z histórie aj z aktuálneho hľadania. Skóre = o koľko % je ponuka pod
  bežnou cenou. Kategórie: **Super** (≥ 40 % pod bežnou cenou alebo spolu do 40 €),
  **Dobrá** (≥ 20 %), ostatné sa v hlavnom prehľade nezobrazujú. Hranice sa dajú zmeniť.
- **Úvodné vyhľadávanie (na začiatku, ako na Kiwi)**: veľký formulár hneď po otvorení:
  počet dospelých a detí, odkiaľ (zaškrtnuté letiská), kedy (rozsah dátumov alebo „kedykoľvek
  v najbližších X mesiacoch“), dĺžka pobytu (napr. 2–7 nocí), max. rozpočet (na osobu alebo spolu),
  voliteľne kam (krajina/mesto alebo „hocikam“). Nastavenie sa zapamätá a používa ho aj
  automatické hľadanie. Výsledky ukazujú **cenu za osobu aj spolu za všetkých**.
  Aerolinky vo voľných cenníkoch uvádzajú cenu za 1 osobu a nezaručia, že je toľko miest
  za tú cenu – preto sa celková cena počíta ako cena × počet osôb a v detaile je poznámka,
  že presnú cenu pre všetkých potvrdí stránka aerolinky (odkaz na kúpu už má počet osôb vyplnený).
- **Stránka s výsledkami**: tmavý moderný vzhľad, hore zhrnutie hľadania (dá sa upraviť), mriežka kariet zoradená podľa skóre
  (mesto, krajina, cena spolu, zľava v %, dátumy, odletisko), stav „naposledy hľadané pred X min“
  a prepínač automatického hľadania. Detail ponuky v bočnom paneli: let tam a späť, odkaz na kúpu,
  sekcia **Ubytovanie** s tlačidlami Booking / Airbnb / Google Hotels.
- **Automatické hľadanie**: predvolene každých 30 min, s pauzami medzi požiadavkami, aby
  aerolinky neblokovali. Nové super ponuky → notifikácia v prehliadači.
- **Spustenie**: `npm start` alebo cez Clauda (konfigurácia v `.claude/launch.json`),
  otvorí sa na `http://localhost:5173` (port je voľba staviteľa).

## Vzhľad (zvolené: B „Nočný let“)
Tmavý grafit (#121417 pozadie, #1A1D21 karty, tenké rámiky #2A2E34), text #E9E6DF, tlmený #8C8A84,
jediný akcent jemná zlatá (#C9A86A / #E9D3A4) – len pre zľavu, super ceny a stav „sledujem“.
Elegantné, nie hravé: žiadne emoji, žiadne kričiace farby, veľa vzduchu, štíhle písmo,
kódy letísk (BTS → CIA), preškrtnutá bežná cena vedľa aktuálnej. Pracovný názov „Odlet“.

## Nechané na staviteľa
- Presný dizajn kariet a farby (v duchu Kiwi/Pelikán, tmavý režim).
- Fotky/ilustrácie miest (ak bez kľúčov, tak napr. gradient + vlajka/emoji krajiny).
- Formát odkazov na kúpu letu a ubytovania, ošetrenie chýb a výpadkov zdrojov.

## Moje rozhodnutia (na kontrolu)
- Pridané letiská Poprad a Katovice.
- Wizz Air len cez Travelpayouts, nie priamo.
- Hranice „Super“ = 40 % alebo do 40 €, „Dobrá“ = 20 %.
- Automatické hľadanie každých 30 minút.
- Ubytovanie sa hľadá pre rovnaký počet osôb a presne na dni medzi príletom a odletom.
- Predvolene 1 dospelý, pobyt 2–7 dní, najbližších 6 mesiacov.
