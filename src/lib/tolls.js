// Works out which tolls a car trip can hit, from where it starts and ends.
// Taxis must use E-ZPass and pass the discounted toll on to the passenger, so
// every amount here is the E-ZPass rate.
//
// A crossing with a free alternative (a tunnel vs the Queensboro Bridge) is a
// range starting at 0, because the driver picks the route.

import { tollRateAt } from '../data/tolls.js';
import { nyClock } from './traffic.js';
import { destinationById } from '../data/destinations.js';

// Middle of the Hudson, south to north, as [lat, lng].
const HUDSON = [[40.65, -74.05], [40.7, -74.025], [40.746, -74.0165], [40.77, -74.004], [40.85, -73.955], [41.0, -73.895]];

function hudsonLng(lat) {
  if (lat <= HUDSON[0][0]) return HUDSON[0][1];
  for (let i = 1; i < HUDSON.length; i++) {
    const [aLat, aLng] = HUDSON[i - 1], [bLat, bLng] = HUDSON[i];
    if (lat <= bLat) return aLng + ((lat - aLat) / (bLat - aLat)) * (bLng - aLng);
  }
  return HUDSON.at(-1)[1];
}

const BY_BOROUGH = { Manhattan: 'manhattan', Brooklyn: 'longIsland', Queens: 'longIsland', 'New Jersey': 'nj' };
const BY_AIRPORT = { JFK: 'longIsland', LGA: 'longIsland', EWR: 'nj' };

/**
 * Which side of the water a place is on: 'nj', 'manhattan', 'longIsland'
 * (Brooklyn, Queens, Nassau, Suffolk), 'statenIsland', or 'mainland' (the
 * Bronx, Westchester, Connecticut). `borough` is the nearby preset's borough.
 */
export function tollRegion(place, borough = null) {
  if (place.kind === 'airport') return BY_AIRPORT[place.id];
  if (place.kind === 'preset') return BY_BOROUGH[destinationById[place.id].borough];
  const { lat, lng } = place;
  if (lat < 40.648 && lng < -74.05 && lng > -74.26) return 'statenIsland';
  if (lng < hudsonLng(lat)) return 'nj';
  if (BY_BOROUGH[borough] && BY_BOROUGH[borough] !== 'nj') return BY_BOROUGH[borough];
  // East River, then Long Island Sound, which drifts north as it runs east.
  const soundLat = Math.min(41.17, 40.79 + (lng + 73.9) * 0.35);
  return lat > soundLat ? 'mainland' : 'longIsland';
}

/** Port Authority peak: weekdays 6 to 10am and 4 to 8pm, weekends 11am to 9pm. */
export function isHudsonPeak(date) {
  const { hour, day } = nyClock(date);
  if (day === 0 || day === 6) return hour >= 11 && hour < 21;
  return (hour >= 6 && hour < 10) || (hour >= 16 && hour < 20);
}

function hudsonToll(date) {
  const r = tollRateAt('panynj', date);
  return isHudsonPeak(date) ? r.peak : r.offPeak;
}

/** Hudson toll over the time the car could reach the crossing. */
function hudsonRange(date, windowMin) {
  const seen = [];
  for (let m = 0; m <= windowMin; m += 15) seen.push(hudsonToll(new Date(date.getTime() + m * 60_000)));
  return [Math.min(...seen), Math.max(...seen)];
}

const RFK_SIDE = new Set(['harlem', 'upper-east-side', 'upper-west-side']);

/**
 * Tolls for a car trip, as breakdown lines plus their total range.
 * returnToll: 'charged' when the passenger also owes the driver's toll back
 * into New York (yellow cab to Newark), 'maybe' when it depends on the company.
 */
export function tollsFor({ from, to, manhattanId = null, date, driveMin = 60, returnToll = null }) {
  const lines = [];
  const add = (label, range) => { if (range[1] > 0) lines.push({ label, range }); };
  const mta = tollRateAt('mtaMajor', date).ezpass;
  const between = (a, b) => (from === a && to === b) || (from === b && to === a);

  if (from === 'nj' && to !== 'nj') add('Hudson River toll into New York', hudsonRange(date, driveMin));
  if (to === 'nj' && from !== 'nj' && returnToll) {
    const back = hudsonRange(date, driveMin * 2);
    if (returnToll === 'charged') add("Driver's return toll into New York", back);
    else add("Driver's return toll, if the company charges it", [0, back[1]]);
  }

  if (between('longIsland', 'manhattan')) {
    const name = !manhattanId ? 'an MTA bridge or tunnel' : RFK_SIDE.has(manhattanId) ? 'the RFK Bridge' : 'the Queens Midtown Tunnel';
    add(`Toll if the driver takes ${name}`, [0, mta]);
  } else if (between('longIsland', 'nj') || between('longIsland', 'mainland')) {
    add('Toll if the driver takes an MTA bridge or tunnel', [0, mta]);
  } else if (between('manhattan', 'mainland')) {
    add('Toll if the driver takes the Henry Hudson Bridge', [0, tollRateAt('henryHudson', date).ezpass]);
  } else if ((from === 'statenIsland') !== (to === 'statenIsland') && from !== 'nj' && to !== 'nj') {
    add('Verrazzano-Narrows Bridge toll', [mta, mta]);
    if (from === 'mainland' || to === 'mainland') add('Toll if the driver takes an MTA bridge or tunnel', [0, mta]);
  }

  const total = lines.reduce(([lo, hi], l) => [lo + l.range[0], hi + l.range[1]], [0, 0]).map((n) => +n.toFixed(2));
  return { lines, total };
}
