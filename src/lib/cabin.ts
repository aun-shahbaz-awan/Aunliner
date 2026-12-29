import { rand01 } from './rng';

export type CabinClass = 'first' | 'business' | 'premium' | 'economy';
export const CLASS_ORDER: CabinClass[] = ['first', 'business', 'premium', 'economy'];

/** Cabin interior dimensions in metres. x = across, y = up, z = nose (0) to tail. */
export const CABIN = {
  length: 50,
  radius: 2.95,
  centerY: 0.9,
  ceilingY: 2.42,
  floorHalf: 2.8,
  windowY: 1.12,
  windowPitch: 0.82 / 1.5,
};

export interface Seat {
  id: string; // "32A"
  index: number; // position in the per-class instanced mesh
  row: number;
  letter: string;
  cls: CabinClass;
  x: number;
  z: number;
  window: boolean;
  aisle: boolean;
  middle: boolean;
  extraLegroom: boolean;
  fee: number; // seat selection fee on top of the cabin fare
}

interface Column {
  letter: string;
  x: number;
  window?: boolean;
  aisle?: boolean;
}

interface Section {
  cls: CabinClass;
  firstRow: number;
  rows: number;
  pitch: number;
  zStart: number;
  columns: Column[];
  legroomRows: number[];
}

const ECON: Column[] = [
  { letter: 'A', x: -2.38, window: true },
  { letter: 'B', x: -1.91 },
  { letter: 'C', x: -1.44, aisle: true },
  { letter: 'D', x: -0.47, aisle: true },
  { letter: 'E', x: 0 },
  { letter: 'F', x: 0.47, aisle: true },
  { letter: 'G', x: 1.44, aisle: true },
  { letter: 'H', x: 1.91 },
  { letter: 'K', x: 2.38, window: true },
];

const PREM: Column[] = [
  { letter: 'A', x: -2.36, window: true },
  { letter: 'B', x: -1.84, aisle: true },
  { letter: 'D', x: -0.78, aisle: true },
  { letter: 'E', x: -0.26 },
  { letter: 'F', x: 0.26 },
  { letter: 'G', x: 0.78, aisle: true },
  { letter: 'J', x: 1.84, aisle: true },
  { letter: 'K', x: 2.36, window: true },
];

const BUSI: Column[] = [
  { letter: 'A', x: -2.2, window: true, aisle: true },
  { letter: 'D', x: -0.5, aisle: true },
  { letter: 'G', x: 0.5, aisle: true },
  { letter: 'K', x: 2.2, window: true, aisle: true },
];

const FIRST: Column[] = [
  { letter: 'A', x: -2.15, window: true, aisle: true },
  { letter: 'D', x: -0.52, aisle: true },
  { letter: 'G', x: 0.52, aisle: true },
  { letter: 'K', x: 2.15, window: true, aisle: true },
];

export const SECTIONS: Section[] = [
  { cls: 'first', firstRow: 1, rows: 2, pitch: 2.3, zStart: 3.2, columns: FIRST, legroomRows: [] },
  { cls: 'business', firstRow: 5, rows: 8, pitch: 1.3, zStart: 8.0, columns: BUSI, legroomRows: [] },
  { cls: 'premium', firstRow: 20, rows: 5, pitch: 1.02, zStart: 20.6, columns: PREM, legroomRows: [20] },
  { cls: 'economy', firstRow: 30, rows: 12, pitch: 0.82, zStart: 26.4, columns: ECON, legroomRows: [30] },
  { cls: 'economy', firstRow: 42, rows: 13, pitch: 0.82, zStart: 38.3, columns: ECON, legroomRows: [42] },
];

function seatFee(cls: CabinClass, col: Column, row: number, legroom: boolean): number {
  if (cls === 'first' || cls === 'business') return 0;
  if (cls === 'premium') return legroom ? 45 : col.window ? 25 : 15;
  if (legroom) return 55;
  let fee = col.window ? 22 : col.aisle ? 18 : 12;
  if (row <= 33) fee += 8;
  return fee;
}

function buildSeats(): Seat[] {
  const out: Seat[] = [];
  const counters: Record<CabinClass, number> = { first: 0, business: 0, premium: 0, economy: 0 };
  for (const s of SECTIONS) {
    for (let r = 0; r < s.rows; r++) {
      const row = s.firstRow + r;
      const legroom = s.legroomRows.includes(row);
      for (const c of s.columns) {
        out.push({
          id: `${row}${c.letter}`,
          index: counters[s.cls]++,
          row,
          letter: c.letter,
          cls: s.cls,
          x: c.x,
          z: s.zStart + r * s.pitch,
          window: !!c.window,
          aisle: !!c.aisle,
          middle: !c.window && !c.aisle,
          extraLegroom: legroom,
          fee: seatFee(s.cls, c, row, legroom),
        });
      }
    }
  }
  return out;
}

export const SEATS: Seat[] = buildSeats();
export const SEAT_BY_ID: Record<string, Seat> = Object.fromEntries(SEATS.map((s) => [s.id, s]));
export const SEATS_BY_CLASS: Record<CabinClass, Seat[]> = {
  first: SEATS.filter((s) => s.cls === 'first'),
  business: SEATS.filter((s) => s.cls === 'business'),
  premium: SEATS.filter((s) => s.cls === 'premium'),
  economy: SEATS.filter((s) => s.cls === 'economy'),
};

/** z at the middle of each cabin, used for "jump to cabin" */
export const CLASS_FOCUS_Z: Record<CabinClass, number> = {
  first: 4.2,
  business: 12.5,
  premium: 22.6,
  economy: 31,
};

const LOAD: Record<CabinClass, number> = { first: 0.36, business: 0.5, premium: 0.55, economy: 0.62 };

export function isOccupied(flightId: string, seat: Seat): boolean {
  return rand01(`${flightId}:${seat.id}`) < LOAD[seat.cls];
}

export function occupiedSet(flightId: string): Set<string> {
  const set = new Set<string>();
  for (const s of SEATS) if (isOccupied(flightId, s)) set.add(s.id);
  return set;
}

/** Aisle centre line (absolute x) at a given z, so the walk-through follows the cabin. */
export function aisleXAt(z: number): number {
  const t = Math.min(1, Math.max(0, (z - 25.0) / 1.2));
  const s = t * t * (3 - 2 * t);
  return 1.34 + (0.955 - 1.34) * s;
}

export interface ClassInfo {
  name: string;
  tagline: string;
  layout: string;
  pitch: string;
  width: string;
  recline: string;
  screen: string;
  color: string; // upholstery
  accent: string;
  material: string;
  perks: string[];
}

export const CLASS_INFO: Record<CabinClass, ClassInfo> = {
  first: {
    name: 'First Suite',
    tagline: 'A private room in the sky',
    layout: '1 – 2 – 1',
    pitch: '86 in',
    width: '34 in',
    recline: 'Full-flat 2.1 m bed',
    screen: '32″ 4K',
    material: 'Ivory leather, walnut',
    color: '#e6dccb',
    accent: '#8a6a45',
    perks: ['Closing suite doors', 'Dine on demand', 'Chauffeur transfer', 'Onboard shower spa'],
  },
  business: {
    name: 'Business Studio',
    tagline: 'Direct aisle access for everyone',
    layout: '1 – 2 – 1',
    pitch: '48 in',
    width: '24 in',
    recline: 'Full-flat 2.0 m bed',
    screen: '24″ 4K',
    material: 'Sand leather',
    color: '#b9a48a',
    accent: '#6f5a44',
    perks: ['Lie-flat bed', 'Lounge access', 'Chef-curated menu', 'Priority boarding'],
  },
  premium: {
    name: 'Premium Economy',
    tagline: 'More room, more recline',
    layout: '2 – 4 – 2',
    pitch: '40 in',
    width: '20 in',
    recline: '8 in with leg rest',
    screen: '15.6″ HD',
    material: 'Slate wool blend',
    color: '#5d6672',
    accent: '#3f4752',
    perks: ['Extra recline', 'Welcome drink', 'Two checked bags', 'Dedicated cabin'],
  },
  economy: {
    name: 'Economy',
    tagline: 'Thoughtful comfort, great value',
    layout: '3 – 3 – 3',
    pitch: '32 in',
    width: '18 in',
    recline: '5 in',
    screen: '13.3″ HD',
    material: 'Ink-blue weave',
    color: '#3e4d69',
    accent: '#28324a',
    perks: ['Seat-back entertainment', 'USB-C power', 'Hot meal included', 'Free messaging Wi-Fi'],
  },
};

export function seatTraits(seat: Seat): string[] {
  const t: string[] = [];
  if (seat.window) t.push('Window');
  if (seat.aisle && seat.cls !== 'first' && seat.cls !== 'business') t.push('Aisle');
  if (seat.cls === 'first' || seat.cls === 'business') t.push('Direct aisle access');
  if (seat.middle) t.push('Middle');
  if (seat.extraLegroom) t.push('Extra legroom');
  return t;
}

/** Luxury pods are mirrored so the console is always on the side away from the aisle. */
export function podMirrored(seat: Seat): boolean {
  return (seat.cls === 'first' || seat.cls === 'business') && (seat.letter === 'A' || seat.letter === 'G');
}

/** Sideways offset of the seat cushion inside its pod. */
export function seatOffsetX(seat: Seat): number {
  const base = seat.cls === 'first' ? -0.08 : seat.cls === 'business' ? -0.1 : 0;
  return podMirrored(seat) ? -base : base;
}

/** Eye position and default look direction when seated. */
export function seatEye(seat: Seat): { pos: [number, number, number]; yaw: number } {
  const side = seat.x > 0.2 ? 1 : seat.x < -0.2 ? -1 : 0;
  // yaw 0 looks toward the nose (-z); positive yaw turns toward +x (right-hand window)
  const yaw = side * (seat.window ? 0.3 : 0.18);
  const lux = seat.cls === 'first' || seat.cls === 'business';
  return { pos: [seat.x + seatOffsetX(seat), lux ? 1.26 : 1.27, seat.z + (lux ? 0.18 : 0.1)], yaw };
}

/** Centre of the table in front of a seat, where the meal is served. */
export function trayCentre(seat: Seat): [number, number, number] {
  const x = seat.x + seatOffsetX(seat);
  if (seat.cls === 'first') return [x, 0.74, seat.z - 0.42];
  if (seat.cls === 'business') return [x, 0.72, seat.z - 0.36];
  return [x, 0.7, seat.z - 0.34];
}
