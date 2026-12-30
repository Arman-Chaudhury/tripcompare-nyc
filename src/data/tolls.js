// Bridge and tunnel tolls for a two-axle passenger car (which is what a taxi or
// car service pays). Rates are listed by start date so a scheduled increase
// switches on by itself, without a deploy.
//
// RULE: never edit an old rate when a toll changes. Add a new entry with its
// own `from` date, so a trip planned for last week still prices correctly.

export const TOLLS_LAST_VERIFIED = '2026-12-30';

export const tollRates = {
  // Lincoln, Holland, GWB, Bayonne, Goethals, Outerbridge. Same rate at all six.
  // Collected entering New York only; nothing is collected entering New Jersey.
  panynj: {
    source: 'https://www.panynj.gov/bridges-tunnels/en/tolls.html',
    rates: [
      { from: null, peak: 16.79, offPeak: 14.79, mail: 23.3 },
      { from: '2027-01-03T00:01:00-05:00', peak: 17.67, offPeak: 16.17, mail: 24.42 },
    ],
  },
  // RFK, Whitestone, Throgs Neck, Verrazzano, Queens Midtown, Hugh L. Carey.
  mtaMajor: {
    source: 'https://www.mta.info/fares-and-tolls/bridges-and-tunnels/tolls-by-vehicles',
    rates: [{ from: null, ezpass: 7.46, mail: 12.03 }],
  },
  henryHudson: {
    source: 'https://www.mta.info/fares-and-tolls/bridges-and-tunnels/tolls-by-vehicles',
    rates: [{ from: null, ezpass: 3.42, mail: 8.87 }],
  },
};

/** The rate entry in force at `date`. */
export function tollRateAt(key, date) {
  const t = date.getTime();
  return tollRates[key].rates.filter((r) => r.from === null || Date.parse(r.from) <= t).at(-1);
}

export const tollSources = () => [...new Set(Object.values(tollRates).map((r) => r.source))];
