import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flightUrl, stayLinks } from '../src/links.js';

const offer = {
  id: 'ryanair:BTS-CIA:2027-01-24:2027-01-28',
  source: 'ryanair',
  origin: { code: 'BTS', city: 'Bratislava', country: 'Slovakia' },
  dest: { code: 'CIA', city: 'Rome', country: 'Italy' },
  out: { dep: '2027-01-24T13:50:00', arr: '2027-01-24T15:30:00', flightNo: 'FR4225' },
  back: { dep: '2027-01-28T11:05:00', arr: '2027-01-28T12:40:00', flightNo: 'FR4226' },
  nights: 4, pricePerPerson: 29.98, currency: 'EUR', bookUrl: null,
};
const search = { adults: 2, children: 1 };

test('stayLinks vyplní mesto, dátumy a osoby', () => {
  const { booking, airbnb, google } = stayLinks(offer, search);
  const b = new URL(booking);
  assert.equal(b.hostname, 'www.booking.com');
  assert.equal(b.searchParams.get('ss'), 'Rome');
  assert.equal(b.searchParams.get('checkin'), '2027-01-24');
  assert.equal(b.searchParams.get('checkout'), '2027-01-28');
  assert.equal(b.searchParams.get('group_adults'), '2');
  assert.equal(b.searchParams.get('group_children'), '1');

  const a = new URL(airbnb);
  assert.equal(a.pathname, '/s/Rome/homes');
  assert.equal(a.searchParams.get('checkin'), '2027-01-24');
  assert.equal(a.searchParams.get('checkout'), '2027-01-28');
  assert.equal(a.searchParams.get('adults'), '2');
  assert.equal(a.searchParams.get('children'), '1');

  assert.match(decodeURIComponent(google), /Rome/);
});

test('flightUrl pre Ryanair má trasu, dátumy a osoby', () => {
  const u = new URL(flightUrl(offer, search));
  assert.equal(u.hostname, 'www.ryanair.com');
  assert.equal(u.pathname, '/ie/en/trip/flights/select'); // /sk/sk/ na Ryanairi neexistuje (404)
  assert.equal(u.searchParams.get('tpStartDate'), '2027-01-24');
  assert.equal(u.searchParams.get('tpEndDate'), '2027-01-28');
  assert.equal(u.searchParams.get('tpOriginIata'), 'BTS');
  assert.equal(u.searchParams.get('tpAdults'), '2');
  assert.equal(u.searchParams.get('originIata'), 'BTS');
  assert.equal(u.searchParams.get('destinationIata'), 'CIA');
  assert.equal(u.searchParams.get('dateOut'), '2027-01-24');
  assert.equal(u.searchParams.get('dateIn'), '2027-01-28');
  assert.equal(u.searchParams.get('adults'), '2');
  assert.equal(u.searchParams.get('children'), '1');
  assert.equal(u.searchParams.get('isReturn'), 'true');
});

test('flightUrl pre Travelpayouts vráti bookUrl', () => {
  const o = { ...offer, source: 'travelpayouts', bookUrl: 'https://www.aviasales.com/search/X' };
  assert.equal(flightUrl(o, search), 'https://www.aviasales.com/search/X');
});
