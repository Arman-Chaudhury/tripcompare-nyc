// Route-math sanity checks from the spec. Run: npm run check
import { getFare, fares } from '../src/data/fares.js';
import { buildOptions } from '../src/lib/options.js';
import { annotateTimeValue } from '../src/lib/timeValue.js';
import { airportPlace, presetPlace } from '../src/lib/geo.js';

const offPromo = new Date('2026-10-15T14:00:00-04:00'); // Wed 2pm, promo expired, off-peak
const onPromo = new Date('2026-08-20T14:00:00-04:00');
const peak = new Date('2026-10-15T08:00:00-04:00'); // Wed 8am → arrives ~8:45, peak
let fail = 0;
const eq = (label, got, want) => {
  const ok = Math.abs(got - want) < 0.011;
  if (!ok) fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}: got ${got}, want ${want}`);
};

eq('AirTrain base (no promo)', getFare('airtrain_jfk', offPromo), 8.75);
eq('AirTrain promo', getFare('airtrain_jfk', onPromo), 4.4);

const find = (opts, id) => opts.find((o) => o.id === id);

let { options } = buildOptions({ origin: airportPlace('JFK'), destination: presetPlace('midtown'), date: offPromo });
eq('JFK→Midtown AirTrain+E (base)', find(options, 'jfk-airtrain-e').cost[0], 11.75);
eq('JFK→Midtown AirTrain+LIRR off-peak', find(options, 'jfk-airtrain-lirr').cost[0], 14.0);
({ options } = buildOptions({ origin: airportPlace('JFK'), destination: presetPlace('midtown'), date: peak }));
eq('JFK→Midtown AirTrain+LIRR peak', find(options, 'jfk-airtrain-lirr').cost[0], 16.0);
({ options } = buildOptions({ origin: airportPlace('JFK'), destination: presetPlace('midtown'), date: onPromo }));
eq('JFK→Midtown AirTrain+E (promo)', find(options, 'jfk-airtrain-e').cost[0], 7.4);

const taxi = find(options, 'taxi');
console.log(`INFO JFK→Midtown taxi Wed 2pm: $${taxi.cost[0]}–${taxi.cost[1]}, ${taxi.time[0]}–${taxi.time[1]} min (spec: ~$90–115, 45–75+ min)`);
const lirr = find(options, 'jfk-airtrain-lirr');
console.log(`INFO AirTrain+LIRR to Penn: ${lirr.time[0]}–${lirr.time[1]} min (spec: ~50–60)`);
const rs = find(options, 'uber');
console.log(`INFO UberX JFK→Midtown Wed 2pm: $${rs.cost[0]}–${rs.cost[1]} (spec: ~$60–110)`);
console.log('INFO modes JFK→Midtown:', options.map((o) => `${o.id} $${o.costMid.toFixed(0)} ${o.costPerMile.toFixed(2)}/mi ${o.costPerMin.toFixed(2)}/min`).join(' | '));
const pm = buildOptions({ origin: airportPlace('JFK'), destination: presetPlace('midtown'), date: new Date('2026-10-15T17:30:00-04:00') });
const t2 = find(pm.options, 'taxi');
console.log(`INFO JFK→Midtown taxi Wed 5:30pm: $${t2.cost[0]}–${t2.cost[1]}, ${t2.time[0]}–${t2.time[1]} min (rush surcharge applies)`);

// Custom address (Nominatim-free): Times Sq coords → should snap to Midtown with transit.
const ts = { kind: 'custom', id: 'x', name: '1560 Broadway', lat: 40.758, lng: -73.9855 };
const c = buildOptions({ origin: airportPlace('JFK'), destination: ts, date: offPromo });
console.log(`INFO custom Times Sq: trip→${c.trip.dest.id}, lastMile ${c.trip.lastMileMi.toFixed(2)} mi, ${c.options.length} options, transit=${c.options.some(o=>o.kind==='transit')}`);
const far = buildOptions({ origin: { kind:'custom', id:'y', name:'Yonkers', lat: 40.93, lng: -73.90 }, destination: presetPlace('midtown'), date: offPromo });
console.log(`INFO Yonkers→Midtown (no airport): ${far.options.map(o=>o.id).join(', ')} | ${far.trip.notes[0]}`);

// Every (airport, destination) pairing yields options and every fare key resolves.
import { destinations, airports } from '../src/data/destinations.js';
for (const ap of Object.keys(airports))
  for (const d of destinations) {
    const { options } = buildOptions({ origin: airportPlace(ap), destination: presetPlace(d.id), date: offPromo });
    const rev = buildOptions({ origin: presetPlace(d.id), destination: airportPlace(ap), date: offPromo }).options;
    if (rev.filter((o) => o.id !== 'shuttle').length !== options.filter((o) => o.id !== 'shuttle').length) { fail++; console.log(`FAIL reverse mismatch ${ap}←${d.id}`); }
    const ann = annotateTimeValue(options);
    if (!options.length) { fail++; console.log(`FAIL no options ${ap}→${d.id}`); }
    for (const o of ann) {
      if (!(o.cost[0] <= o.cost[1]) || !(o.time[0] <= o.time[1])) { fail++; console.log(`FAIL bad range ${ap}→${d.id} ${o.id}`); }
      for (const k of o.fareKeys ?? []) if (!fares[k]) { fail++; console.log(`FAIL unknown fare ${k}`); }
    }
  }
// Help-a-passenger needs: group totals and luggage/mobility filters.
import { applyNeed, needToQuery, needFromQuery, carsForParty } from '../src/lib/assist.js';
{
  const base = buildOptions({ origin: airportPlace('JFK'), destination: presetPlace('midtown'), date: offPromo }).options;
  const g5 = applyNeed(base, { need: 'group', party: 5 }).options;
  eq('group of 5: taxi × 2 cars', find(g5, 'taxi').cost[0], find(base, 'taxi').cost[0] * 2);
  eq('group of 5: AirTrain+E × 5 seats', find(g5, 'jfk-airtrain-e').cost[0], +(find(base, 'jfk-airtrain-e').cost[0] * 5).toFixed(2));
  eq('group of 5: time unchanged', find(g5, 'taxi').time[1], find(base, 'taxi').time[1]);
  eq('cars for 4 / 5 / 8', carsForParty(4) * 100 + carsForParty(5) * 10 + carsForParty(8), 122);
  const lga = buildOptions({ origin: airportPlace('LGA'), destination: presetPlace('astoria'), date: offPromo }).options;
  if (!find(lga, 'citibike')) { fail++; console.log('FAIL LGA→Astoria should offer Citi Bike'); }
  for (const need of ['luggage', 'mobility', 'group']) if (find(applyNeed(lga, { need, party: 2 }).options, 'citibike')) { fail++; console.log(`FAIL ${need} should drop Citi Bike`); }
  if (applyNeed(lga, { need: 'cheapest' }).options !== lga) { fail++; console.log('FAIL non-filter need must pass options through'); }
  const q = needToQuery('group', 12);
  if (q.party !== '8' || q.sort !== 'value') { fail++; console.log('FAIL group query', q); }
  const back = needFromQuery({ need: 'group', party: '3' });
  if (back.need !== 'group' || back.party !== 3) { fail++; console.log('FAIL needFromQuery', back); }
  if (needFromQuery({ need: 'bogus' }).need !== null) { fail++; console.log('FAIL unknown need must be ignored'); }
}

// Route-text translation coverage: every string the engine can emit, for every
// trip and time of day, must have an entry (exact or template) in each dictionary.
import { tx, hasTranslation, routeTextLanguages, localizeOption } from '../src/lib/routeText.js';
import { strings } from '../src/lib/i18n.js';
{
  const custom = { kind: 'custom', id: 'x', name: '1560 Broadway', lat: 40.758, lng: -73.9855 };
  const farAway = { kind: 'custom', id: 'y', name: 'Yonkers', lat: 40.93, lng: -73.90 };
  const nearJfk = { kind: 'custom', id: 'z', name: 'Rosedale', lat: 40.6627, lng: -73.7355 };
  const times = ['2026-10-15T14:00', '2026-10-15T08:00', '2026-10-15T17:30', '2026-10-16T02:00', '2026-10-17T13:00', '2026-08-20T14:00'].map((d) => new Date(`${d}:00-04:00`));
  const trips = [];
  for (const ap of Object.keys(airports)) for (const d of destinations) trips.push([airportPlace(ap), presetPlace(d.id)], [presetPlace(d.id), airportPlace(ap)]);
  trips.push([airportPlace('JFK'), custom], [farAway, presetPlace('midtown')], [airportPlace('LGA'), farAway], [airportPlace('JFK'), airportPlace('LGA')], [nearJfk, presetPlace('midtown')], [presetPlace('midtown'), nearJfk]);
  const statenIsland = { kind: 'custom', id: 's', name: 'St. George', lat: 40.6437, lng: -74.0739 };
  trips.push([airportPlace('JFK'), statenIsland], [airportPlace('EWR'), farAway], [airportPlace('JFK'), airportPlace('EWR')]);
  const emitted = new Set();
  for (const [o, d] of trips) for (const date of times) for (const weather of ['clear', 'rain']) {
    const { options, trip } = buildOptions({ origin: o, destination: d, date, weather });
    trip.notes.forEach((n) => emitted.add(n));
    const withGroup = [...options, ...applyNeed(options, { need: 'group', party: 5 }).options, ...applyNeed(options, { need: 'group', party: 2 }).options];
    for (const x of withGroup) {
      emitted.add(x.name); x.steps?.forEach((v) => emitted.add(v)); x.tips?.forEach((v) => emitted.add(v));
      x.warnings.forEach((w) => emitted.add(w.text)); x.breakdown.forEach((b) => emitted.add(b.label)); if (x.promo) emitted.add(x.promo.label);
    }
  }
  for (const lang of routeTextLanguages) {
    const missing = [...emitted].filter((s) => !hasTranslation(lang, s));
    if (missing.length) { fail++; console.log(`FAIL ${lang} route text: ${missing.length} untranslated string(s):`); missing.forEach((m) => console.log(`   ${JSON.stringify(m)}`)); }
    else console.log(`PASS ${lang} route text covers all ${emitted.size} engine strings`);
    const unresolved = [...emitted].map((s) => tx(lang, s)).filter((s) => /\{\w+\}/.test(s));
    if (unresolved.length) { fail++; console.log(`FAIL ${lang} leaves placeholders: ${unresolved.slice(0, 3).join(' | ')}`); }
  }
  eq('template: meter label substitutes miles', tx('es', 'Meter: $3.00 + $0.70 × ⅕ mi (13.8 mi)').includes('13.8') ? 1 : 0, 1);
  eq('template: surge label translated inside breakdown', tx('es', 'Demand multiplier (highDemand)').includes('alta demanda') ? 1 : 0, 1);
  eq('unknown strings pass through', tx('zh', 'Some brand-new tip') === 'Some brand-new tip' ? 1 : 0, 1);
  const base = buildOptions({ origin: airportPlace('JFK'), destination: presetPlace('midtown'), date: offPromo }).options;
  const zhTaxi = localizeOption(find(base, 'taxi'), 'zh');
  eq('localizeOption keeps numbers', zhTaxi.cost[0], find(base, 'taxi').cost[0]);
  if (zhTaxi.name !== '黄色出租车') { fail++; console.log('FAIL zh taxi name', zhTaxi.name); }
  // UI string tables: every language has every English key.
  for (const [lang, table] of Object.entries(strings)) {
    const missing = Object.keys(strings.en).filter((k) => !(k in table));
    const extra = Object.keys(table).filter((k) => !(k in strings.en));
    if (missing.length || extra.length) { fail++; console.log(`FAIL ui strings ${lang}: missing ${missing.join(',')} extra ${extra.join(',')}`); }
  }
}

// Canceled-flight rights card and Airports tab data.
import { parseFlight, entitlements, AIRLINES, flightsLink } from '../src/lib/rebook.js';
import { airportTransitLinks, AIRPORT_FACTS, SMALL_AIRPORTS } from '../src/data/airportFacts.js';
import { hotels } from '../src/data/hotels.js';
{
  const status = (r, key) => r.items.find((i) => i.key === key)?.status ?? 'absent';
  const before = new Date('2026-10-01T12:00:00-04:00'), after = new Date('2026-10-20T12:00:00-04:00');
  if (parseFlight('dl 123')?.code !== 'DL' || parseFlight('B6-1234')?.number !== 1234 || parseFlight('hello') !== null || parseFlight('9W 12')?.code !== '9W') { fail++; console.log('FAIL parseFlight'); }
  const dl = entitlements({ event: 'canceled', cause: 'airline', hours: 4, overnight: true, airline: AIRLINES.DL, date: before });
  const want = { refund: 'yes', rebookSame: 'yes', rebookPartner: 'yes', meal: 'yes', hotel: 'yes', transport: 'yes', cashUS: 'no', credit: 'absent', eu261: 'absent' };
  for (const [k, v] of Object.entries(want)) if (status(dl, k) !== v) { fail++; console.log(`FAIL DL controllable overnight: ${k} ${status(dl, k)} want ${v}`); }
  if (dl.flags.includes('reclassified')) { fail++; console.log('FAIL reclassified flag before effective date'); }
  if (!entitlements({ event: 'canceled', cause: 'airline', airline: AIRLINES.DL, date: after }).flags.includes('reclassified')) { fail++; console.log('FAIL reclassified flag after effective date'); }
  const f9 = entitlements({ event: 'delayed', cause: 'airline', hours: 6, overnight: true, airline: AIRLINES.F9 });
  if (status(f9, 'hotel') !== 'no' || status(f9, 'rebookPartner') !== 'no' || status(f9, 'meal') !== 'yes' || status(f9, 'refund') !== 'yes') { fail++; console.log('FAIL Frontier commitments', f9.items); }
  const wx = entitlements({ event: 'delayed', cause: 'weather', hours: 8, overnight: true, airline: AIRLINES.UA });
  if (status(wx, 'hotel') !== 'no' || status(wx, 'meal') !== 'no' || status(wx, 'rebookSame') !== 'maybe' || !wx.flags.includes('weatherInsurance')) { fail++; console.log('FAIL weather case', wx.items, wx.flags); }
  if (status(entitlements({ event: 'delayed', cause: 'airline', hours: 2, airline: AIRLINES.UA }), 'refund') !== 'no') { fail++; console.log('FAIL 2h domestic delay is not significant'); }
  if (status(entitlements({ event: 'delayed', cause: 'airline', hours: 4, intl: true, airline: AIRLINES.UA }), 'refund') !== 'no') { fail++; console.log('FAIL 4h international delay is not significant'); }
  if (status(entitlements({ event: 'delayed', cause: 'airline', hours: 6, intl: true, airline: AIRLINES.UA }), 'refund') !== 'yes') { fail++; console.log('FAIL 6h international delay is significant'); }
  const b6 = entitlements({ event: 'delayed', cause: 'airline', hours: 3, airline: AIRLINES.B6 });
  if (status(b6, 'credit') !== 'yes' || status(b6, 'miles') !== 'absent') { fail++; console.log('FAIL JetBlue credit'); }
  const af = entitlements({ event: 'canceled', cause: 'unknown', airline: AIRLINES.AF });
  if (status(af, 'eu261') !== 'maybe' || !af.flags.includes('askCause')) { fail++; console.log('FAIL Air France EU261'); }
  if (status(entitlements({ event: 'canceled', cause: 'weather', airline: AIRLINES.BA }), 'eu261') !== 'no') { fail++; console.log('FAIL BA weather EU261'); }
  const bump = entitlements({ event: 'bumped', cause: 'airline', hours: 3, airline: null });
  if (status(bump, 'bump') !== 'yes' || status(bump, 'refund') !== 'absent' || bump.items[0].vars.long !== '$2,150' || !bump.flags.includes('airlineUnknown')) { fail++; console.log('FAIL bumped case', bump); }
  const ek = entitlements({ event: 'canceled', cause: 'airline', airline: AIRLINES.EK });
  if (!ek.flags.includes('foreignNoDashboard') || status(ek, 'rebookSame') !== 'yes') { fail++; console.log('FAIL foreign carrier without dashboard'); }
  // Every item the card can emit has its label and reason strings in every language.
  const cases = [dl, f9, wx, b6, af, bump, ek, entitlements({ event: 'canceled', cause: 'airline', overnight: true, hours: 12, airline: AIRLINES.AS }), entitlements({ event: 'delayed', cause: 'unknown', hours: 4, overnight: true, airline: AIRLINES.AC })];
  const keys = new Set();
  for (const c of cases) for (const i of c.items) { keys.add(`right_${i.key}`); keys.add(`right_${i.key}_${i.status}`); }
  for (const c of cases) for (const f of c.flags) keys.add(`flag_${f}`);
  for (const [lang, table] of Object.entries(strings)) {
    const missing = [...keys].filter((k) => !(k in table));
    if (missing.length) { fail++; console.log(`FAIL ${lang} rights strings missing: ${missing.join(', ')}`); }
  }
  if (!flightsLink({ from: 'JFK', to: 'lax', date: '2026-10-17' }).includes(encodeURIComponent('Flights from JFK to LAX on 2026-10-17'))) { fail++; console.log('FAIL flightsLink'); }
  // Airport-to-airport transit sums come from the verified fare table.
  const tl = airportTransitLinks(offPromo);
  eq('JFK–LGA transit = AirTrain + subway', tl['JFK-LGA'].cost, getFare('airtrain_jfk', offPromo) + getFare('subway', offPromo));
  eq('EWR–LGA transit = subway + NJT', tl['EWR-LGA'].cost, getFare('subway', offPromo) + getFare('njt_ewr_penn', offPromo));
  // Airport facts, hotel notes, and small-airport text all have translations.
  const text = [];
  for (const f of Object.values(AIRPORT_FACTS)) text.push(f.terminals, f.hubs, f.transitText, f.note);
  for (const a of SMALL_AIRPORTS) text.push(a.where, a.transit);
  for (const list of Object.values(hotels)) for (const h of list) { text.push(h.area); if (h.note) text.push(h.note); }
  for (const l of Object.values(tl)) text.push(l.steps);
  for (const lang of routeTextLanguages) {
    const missing = text.filter((s) => !hasTranslation(lang, s));
    if (missing.length) { fail++; console.log(`FAIL ${lang} airport/hotel text untranslated: ${missing.map((m) => JSON.stringify(m)).join(', ')}`); }
    else console.log(`PASS ${lang} airport/hotel text covers all ${text.length} strings`);
  }
  for (const code of Object.keys(airports)) if (!hotels[code]?.length || !AIRPORT_FACTS[code]) { fail++; console.log(`FAIL missing hotels or facts for ${code}`); }
}

// Tolls: rates by start date, Port Authority peak hours, and who pays in which direction.
import { tollRateAt } from '../src/data/tolls.js';
import { tollRegion, tollsFor, isHudsonPeak } from '../src/lib/tolls.js';
{
  const at = (s) => new Date(`${s}-05:00`);
  eq('PA peak toll, last minute of 2026 rates', tollRateAt('panynj', at('2027-01-03T00:00:00')).peak, 16.79);
  eq('PA peak toll, first minute of 2027 rates', tollRateAt('panynj', at('2027-01-03T00:01:00')).peak, 17.67);
  eq('PA off-peak toll in 2027', tollRateAt('panynj', at('2027-02-01T12:00:00')).offPeak, 16.17);

  const peakCases = [
    ['Wed 5:59am', '2027-01-06T05:59:00', false], ['Wed 6am', '2027-01-06T06:00:00', true], ['Wed 10am', '2027-01-06T10:00:00', false],
    ['Wed 4pm', '2027-01-06T16:00:00', true], ['Wed 8pm', '2027-01-06T20:00:00', false],
    ['Sat 10:59am', '2027-01-09T10:59:00', false], ['Sat 11am', '2027-01-09T11:00:00', true], ['Sun 9pm', '2027-01-10T21:00:00', false],
  ];
  for (const [name, t, want] of peakCases) eq(`PA peak: ${name}`, +isHudsonPeak(at(t)), +want);

  const noon = at('2027-01-06T12:00:00'), nine30 = at('2027-01-06T09:30:00');
  const total = (from, to, extra = {}) => tollsFor({ from, to, date: noon, driveMin: 60, ...extra }).total;
  const pair = (label, got, want) => { eq(`${label} (low)`, got[0], want[0]); eq(`${label} (high)`, got[1], want[1]); };
  pair('NJ to Manhattan pays the Hudson toll', total('nj', 'manhattan'), [16.17, 16.17]);
  pair('Manhattan to NJ pays nothing', total('manhattan', 'nj'), [0, 0]);
  pair('cab to Newark owes the return toll (peak could start by then)', total('manhattan', 'nj', { returnToll: 'charged', driveMin: 120 }), [16.17, 17.67]);
  pair('leaving 9:30am can cross at peak or off-peak', tollsFor({ from: 'nj', to: 'manhattan', date: nine30, driveMin: 60 }).total, [16.17, 17.67]);
  pair('Queens to Manhattan has a free bridge', total('longIsland', 'manhattan'), [0, 7.46]);
  pair('NJ to Queens can add an MTA toll', total('nj', 'longIsland'), [16.17, 23.63]);
  pair('Queens to Staten Island must use the Verrazzano', total('longIsland', 'statenIsland'), [7.46, 7.46]);
  pair('Queens to Brooklyn is free', total('longIsland', 'longIsland'), [0, 0]);

  // Real points on each side of the water.
  const points = [
    ['Hoboken Terminal', 40.7349, -74.0278, 'nj'], ['Chelsea Piers', 40.7466, -74.0086, 'manhattan', 'Manhattan'], ['Weehawken ferry', 40.7603, -74.0215, 'nj', 'Manhattan'],
    ['Battery Park', 40.7033, -74.017, 'manhattan', 'Manhattan'], ['Fort Lee', 40.8509, -73.9701, 'nj', 'Manhattan'], ['Princeton', 40.3573, -74.6672, 'nj'],
    ['St. George, Staten Island', 40.6437, -74.0739, 'statenIsland'], ['Bay Ridge', 40.6264, -74.0299, 'longIsland'], ['Garden City', 40.7268, -73.6343, 'longIsland'],
    ['Montauk', 41.0359, -71.9545, 'longIsland'], ['Yankee Stadium', 40.8296, -73.9262, 'mainland'], ['Yonkers', 40.9312, -73.8988, 'mainland'],
    ['Greenwich, CT', 41.0262, -73.6282, 'mainland'], ['Bridgeport, CT', 41.1792, -73.1894, 'mainland'],
  ];
  for (const [name, lat, lng, want, borough] of points) {
    const got = tollRegion({ kind: 'custom', id: name, name, lat, lng }, borough ?? null);
    if (got !== want) fail++;
    console.log(`${got === want ? 'PASS' : 'FAIL'} ${name} is in ${want}${got === want ? '' : `, got ${got}`}`);
  }

  // Through the engine: the breakdown line and the direction rule.
  const taxiFor = (o, d) => find(buildOptions({ origin: o, destination: d, date: noon }).options, 'taxi');
  const line = (o, text) => o.breakdown.find((b) => b.label.includes(text));
  eq('JFK→Midtown shows the tunnel toll', line(taxiFor(airportPlace('JFK'), presetPlace('midtown')), 'Queens Midtown Tunnel').range[1], 7.46);
  eq('EWR→Midtown shows one Hudson toll', line(taxiFor(airportPlace('EWR'), presetPlace('midtown')), 'Hudson River').amount, 16.17);
  eq('EWR→Jersey City has no toll', +taxiFor(airportPlace('EWR'), presetPlace('jersey-city')).breakdown.some((b) => /toll/i.test(b.label)), 0);
  eq('Jersey City→JFK charges the Hudson toll', line(taxiFor(presetPlace('jersey-city'), airportPlace('JFK')), 'Hudson River').amount, 16.17);
}

console.log(fail ? `\n${fail} failure(s)` : '\nAll sanity checks passed.');
process.exit(fail ? 1 : 0);
