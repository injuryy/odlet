const day = iso => String(iso).slice(0, 10);

export function flightUrl(offer, search) {
  if (offer.source !== 'ryanair') return offer.bookUrl ?? null;
  const p = new URLSearchParams({
    adults: String(search.adults),
    teens: '0',
    children: String(search.children ?? 0),
    infants: '0',
    dateOut: day(offer.out.dep),
    dateIn: day(offer.back.dep),
    isConnectedFlight: 'false',
    discount: '0',
    promoCode: '',
    isReturn: 'true',
    originIata: offer.origin.code,
    destinationIata: offer.dest.code,
  });
  return `https://www.ryanair.com/sk/sk/trip/flights/select?${p}`;
}

export function stayLinks(offer, search) {
  const city = offer.dest.city;
  const checkin = day(offer.out.dep);
  const checkout = day(offer.back.dep);
  const adults = String(search.adults);
  const children = String(search.children ?? 0);

  const booking = new URL('https://www.booking.com/searchresults.sk.html');
  booking.search = new URLSearchParams({
    ss: city, checkin, checkout, group_adults: adults, group_children: children,
    no_rooms: '1', selected_currency: 'EUR',
  });
  if (+children > 0) for (let i = 0; i < +children; i++) booking.searchParams.append('age', '8');

  const airbnb = new URL(`https://www.airbnb.com/s/${encodeURIComponent(city)}/homes`);
  airbnb.search = new URLSearchParams({ checkin, checkout, adults, children, currency: 'EUR' });

  const google = new URL('https://www.google.com/travel/search');
  google.search = new URLSearchParams({
    q: `ubytovanie ${city} ${checkin} až ${checkout} ${+adults + +children} osoby`,
    hl: 'sk', curr: 'EUR',
  });

  return { booking: booking.href, airbnb: airbnb.href, google: google.href };
}
