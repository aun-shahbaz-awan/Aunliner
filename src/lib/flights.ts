import { airportByCode, distanceKm, type Airport } from './airports';
import { hashString, mulberry32 } from './rng';
import type { CabinClass } from './cabin';

export type SkyTime = 'dawn' | 'day' | 'dusk' | 'night';

export interface Flight {
  id: string; // e.g. AU204-DXB-LHR-2027-01-14
  number: string;
  from: Airport;
  to: Airport;
  date: string; // yyyy-mm-dd (local departure date)
  departMin: number; // minutes after local midnight at origin
  durationMin: number;
  arriveMin: number; // minutes after local midnight at destination (may exceed 1440)
  distanceKm: number;
  aircraft: string;
  fares: Record<CabinClass, number>;
  tag: string;
  /** what the sky looks like at departure */
  sky: SkyTime;
}

const DEPARTURES: { base: number; tag: string; sky: SkyTime }[] = [
  { base: 6 * 60 + 10, tag: 'First light', sky: 'dawn' },
  { base: 11 * 60 + 40, tag: 'Midday', sky: 'day' },
  { base: 17 * 60 + 50, tag: 'Golden hour', sky: 'dusk' },
  { base: 23 * 60 + 15, tag: 'Overnight', sky: 'night' },
];

export const AIRCRAFT_NAME = 'Aunliner A9 Horizon';

function buildFlight(from: Airport, to: Airport, date: string, slot: number): Flight {
  const rng = mulberry32(hashString(`${from.code}${to.code}${date}${slot}`));
  const dist = distanceKm(from, to);
  const durationMin = Math.round((dist / 870) * 60 + 38 + rng() * 14);
  const departMin = DEPARTURES[slot].base + Math.round(rng() * 4) * 5;
  const arriveMin = departMin + durationMin + (to.tz - from.tz) * 60;
  const base = 70 + dist * 0.062;
  const wobble = 0.88 + rng() * 0.3;
  const economy = Math.round((base * wobble) / 5) * 5;
  const num = 100 + (hashString(from.code + to.code) % 800) + slot * 2;
  return {
    id: `AU${num}-${from.code}-${to.code}-${date}`,
    number: `AU ${num}`,
    from,
    to,
    date,
    departMin,
    durationMin,
    arriveMin,
    distanceKm: Math.round(dist),
    aircraft: AIRCRAFT_NAME,
    fares: {
      economy,
      premium: Math.round((economy * 1.75) / 5) * 5,
      business: Math.round((economy * 3.9) / 10) * 10,
      first: Math.round((economy * 7.2) / 10) * 10,
    },
    tag: DEPARTURES[slot].tag,
    sky: DEPARTURES[slot].sky,
  };
}

export function searchFlights(fromCode: string, toCode: string, date: string): Flight[] {
  const from = airportByCode(fromCode);
  const to = airportByCode(toCode);
  if (!from || !to || from.code === to.code) return [];
  return DEPARTURES.map((_, i) => buildFlight(from, to, date, i));
}

export function flightById(id: string): Flight | undefined {
  const m = /^AU(\d+)-([A-Z]{3})-([A-Z]{3})-(\d{4}-\d{2}-\d{2})$/.exec(id);
  if (!m) return undefined;
  return searchFlights(m[2], m[3], m[4]).find((f) => f.id === id);
}
