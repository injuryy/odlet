// Slovenské názvy častých miest (zdroje vracajú anglické).
const CITY_SK = {
  Rome: 'Rím', Milan: 'Miláno', Naples: 'Neapol', Venice: 'Benátky', Florence: 'Florencia', Turin: 'Turín',
  Bologna: 'Bologna', Bari: 'Bari', Palermo: 'Palermo', Catania: 'Catania', Pisa: 'Pisa', Genoa: 'Janov',
  Lamezia: 'Lamezia Terme', Brindisi: 'Brindisi', Cagliari: 'Cagliari', Trieste: 'Terst', Verona: 'Verona',
  London: 'Londýn', Dublin: 'Dublin', Edinburgh: 'Edinburgh', Manchester: 'Manchester', Liverpool: 'Liverpool',
  Paris: 'Paríž', Marseille: 'Marseille', Nice: 'Nice', Lyon: 'Lyon', Bordeaux: 'Bordeaux',
  Barcelona: 'Barcelona', Madrid: 'Madrid', Valencia: 'Valencia', Seville: 'Sevilla', Malaga: 'Málaga',
  Alicante: 'Alicante', 'Palma de Mallorca': 'Palma de Mallorca', Palma: 'Palma de Mallorca', Ibiza: 'Ibiza',
  Tenerife: 'Tenerife', 'Gran Canaria': 'Gran Canaria', 'Las Palmas': 'Gran Canaria', Lanzarote: 'Lanzarote',
  Lisbon: 'Lisabon', Porto: 'Porto', Faro: 'Faro', Madeira: 'Madeira', Funchal: 'Madeira',
  Athens: 'Atény', Thessaloniki: 'Solún', Corfu: 'Korfu', Crete: 'Kréta', Heraklion: 'Kréta (Heraklion)',
  Chania: 'Kréta (Chania)', Rhodes: 'Rodos', Kos: 'Kos', Zakynthos: 'Zakynthos', Santorini: 'Santorini',
  Paphos: 'Pafos', Larnaca: 'Larnaka', Malta: 'Malta', Valletta: 'Malta',
  Brussels: 'Brusel', Charleroi: 'Brusel (Charleroi)', Amsterdam: 'Amsterdam', Eindhoven: 'Eindhoven',
  Copenhagen: 'Kodaň', Stockholm: 'Štokholm', Oslo: 'Oslo', Helsinki: 'Helsinki', Reykjavik: 'Reykjavík',
  Berlin: 'Berlín', Munich: 'Mníchov', Hamburg: 'Hamburg', Frankfurt: 'Frankfurt', Cologne: 'Kolín nad Rýnom',
  Dusseldorf: 'Düsseldorf', Vienna: 'Viedeň', Prague: 'Praha', Warsaw: 'Varšava', Krakow: 'Krakov',
  Gdansk: 'Gdansk', Budapest: 'Budapešť', Bratislava: 'Bratislava', Zagreb: 'Záhreb', Split: 'Split',
  Dubrovnik: 'Dubrovník', Zadar: 'Zadar', Pula: 'Pula', Podgorica: 'Podgorica', Tirana: 'Tirana',
  Belgrade: 'Belehrad', Sofia: 'Sofia', Bucharest: 'Bukurešť', Burgas: 'Burgas', Varna: 'Varna',
  Istanbul: 'Istanbul', Antalya: 'Antalya', Dalaman: 'Dalaman', Bodrum: 'Bodrum', Izmir: 'Izmir',
  Marrakesh: 'Marakéš', Marrakech: 'Marakéš', Agadir: 'Agadir', Fez: 'Fez', Tangier: 'Tanger',
  Hurghada: 'Hurghada', 'Sharm el-Sheikh': 'Šarm aš-Šajch', Cairo: 'Káhira', Tel_Aviv: 'Tel Aviv',
  'Tel Aviv': 'Tel Aviv', Dubai: 'Dubaj', 'Abu Dhabi': 'Abu Dhabí', Amman: 'Ammán', Tbilisi: 'Tbilisi',
  Kutaisi: 'Kutaisi', Riga: 'Riga', Vilnius: 'Vilnius', Tallinn: 'Tallinn', Lviv: 'Ľvov', Kiev: 'Kyjev',
};
const countrySk = new Intl.DisplayNames(['sk'], { type: 'region' });

export const cityInSlovak = city => CITY_SK[city] || city;
export function countryInSlovak(code, fallback) {
  try { return (code && countrySk.of(code.toUpperCase())) || fallback; } catch { return fallback; }
}

/** malé písmená bez diakritiky */
export const fold = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
