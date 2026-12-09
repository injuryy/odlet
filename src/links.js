const day = iso => String(iso).slice(0, 10);

export function flightUrl(offer, search) {
  if (offer.source !== 'ryanair') return offer.bookUrl ?? null;
  const adults = String(search.adults);
  const children = String(search.children ?? 0);
  const dateOut = day(offer.out.dep);
  const dateIn = day(offer.back.dep);
  const p = new URLSearchParams({
    adults, teens: '0', children, infants: '0',
    dateOut, dateIn,
    isConnectedFlight: 'false', discount: '0', promoCode: '', isReturn: 'true',
    originIata: offer.origin.code, destinationIata: offer.dest.code,
    // tp* parametre Ryanair potrebuje, inak stránka nenačíta výber letov
    tpAdults: adults, tpTeens: '0', tpChildren: children, tpInfants: '0',
    tpStartDate: dateOut, tpEndDate: dateIn, tpDiscount: '0', tpPromoCode: '',
    tpOriginIata: offer.origin.code, tpDestinationIata: offer.dest.code,
  });
  // /sk/sk/ na Ryanairi neexistuje (404); ie/en = angličtina v eurách
  return `https://www.ryanair.com/ie/en/trip/flights/select?${p}`;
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
