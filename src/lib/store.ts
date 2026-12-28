'use client';

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { CabinClass } from './cabin';
import { SEAT_BY_ID } from './cabin';
import type { Flight, SkyTime } from './flights';

export interface Passenger {
  name: string;
  seatId: string | null;
  meal: string;
}

export interface Extras {
  bags: number;
  wifi: boolean;
  lounge: boolean;
  fastTrack: boolean;
}

export interface Booking {
  pnr: string;
  flightId: string;
  issuedAt: string;
  total: number;
  email: string;
}

interface BookingState {
  flightId: string | null;
  cabin: CabinClass;
  passengers: Passenger[];
  activePax: number;
  extras: Extras;
  booking: Booking | null;
  startBooking: (flightId: string, cabin: CabinClass, pax: number) => void;
  setActivePax: (i: number) => void;
  assignSeat: (seatId: string) => void;
  clearSeat: (i: number) => void;
  setPassengerName: (i: number, name: string) => void;
  setMeal: (i: number, meal: string) => void;
  setExtras: (e: Partial<Extras>) => void;
  setBooking: (b: Booking | null) => void;
}

export const MEALS = [
  { id: 'chef', name: 'Chef’s selection', note: 'Seared beef fillet, potato purée, glazed carrots', kcal: 640 },
  { id: 'halal', name: 'Chicken biryani', note: 'Halal. Saffron rice, raita, fresh herbs', kcal: 590 },
  { id: 'vegetarian', name: 'Garden pasta', note: 'Vegetarian. Rigatoni, tomato, basil, parmesan', kcal: 520 },
  { id: 'vegan', name: 'Grain bowl', note: 'Vegan. Quinoa, avocado, edamame, roast squash', kcal: 480 },
  { id: 'gluten-free', name: 'Grilled salmon', note: 'Gluten-free. Asparagus, lemon, new potatoes', kcal: 540 },
  { id: 'child', name: 'Little flyer', note: 'For children. Mini burger, fries, apple juice', kcal: 450 },
];

const blankPax = (n: number): Passenger[] =>
  Array.from({ length: n }, () => ({ name: '', seatId: null, meal: MEALS[0].id }));

const noExtras: Extras = { bags: 0, wifi: false, lounge: false, fastTrack: false };

export const useBooking = create<BookingState>()(
  persist(
    (set, get) => ({
      flightId: null,
      cabin: 'economy',
      passengers: blankPax(1),
      activePax: 0,
      extras: noExtras,
      booking: null,
      startBooking: (flightId, cabin, pax) => {
        const cur = get();
        // Keep the selection if the traveller returns to the same flight.
        if (cur.flightId === flightId && cur.passengers.length === pax && !cur.booking) {
          set({ cabin });
          return;
        }
        set({ flightId, cabin, passengers: blankPax(pax), activePax: 0, extras: noExtras, booking: null });
      },
      setActivePax: (i) => set({ activePax: i }),
      assignSeat: (seatId) => {
        const { passengers, activePax } = get();
        const takenBy = passengers.findIndex((p) => p.seatId === seatId);
        if (takenBy >= 0) {
          // already chosen by someone in the party: select that traveller instead of moving the seat
          if (takenBy !== activePax) set({ activePax: takenBy });
          return;
        }
        const next = passengers.map((p) => ({ ...p }));
        next[activePax].seatId = seatId;
        const pending = next.findIndex((p) => !p.seatId);
        set({ passengers: next, activePax: pending >= 0 ? pending : activePax });
      },
      clearSeat: (i) =>
        set({ passengers: get().passengers.map((p, k) => (k === i ? { ...p, seatId: null } : p)), activePax: i }),
      setPassengerName: (i, name) =>
        set({ passengers: get().passengers.map((p, k) => (k === i ? { ...p, name } : p)) }),
      setMeal: (i, meal) => set({ passengers: get().passengers.map((p, k) => (k === i ? { ...p, meal } : p)) }),
      setExtras: (e) => set({ extras: { ...get().extras, ...e } }),
      setBooking: (booking) => set({ booking }),
    }),
    {
      name: 'aunliner-booking-v2',
      storage: createJSONStorage(() => sessionStorage),
      skipHydration: true,
    },
  ),
);

export const EXTRA_PRICES = { bag: 45, wifi: 19, lounge: 59, fastTrack: 15 };

export interface PriceLine {
  label: string;
  amount: number;
}

export function priceBreakdown(flight: Flight, passengers: Passenger[], extras: Extras, cabin: CabinClass) {
  const lines: PriceLine[] = [];
  let fares = 0;
  let seatFees = 0;
  for (const p of passengers) {
    const seat = p.seatId ? SEAT_BY_ID[p.seatId] : undefined;
    fares += flight.fares[seat ? seat.cls : cabin];
    seatFees += seat ? seat.fee : 0;
  }
  const n = passengers.length;
  lines.push({ label: n > 1 ? `${n} fares` : 'Fare', amount: fares });
  if (seatFees) lines.push({ label: 'Seat selection', amount: seatFees });
  if (extras.bags) lines.push({ label: extras.bags > 1 ? `${extras.bags} extra bags` : 'Extra bag', amount: extras.bags * EXTRA_PRICES.bag });
  if (extras.wifi) lines.push({ label: 'Streaming Wi-Fi', amount: n * EXTRA_PRICES.wifi });
  if (extras.lounge) lines.push({ label: 'Lounge access', amount: n * EXTRA_PRICES.lounge });
  if (extras.fastTrack) lines.push({ label: 'Fast-track security', amount: n * EXTRA_PRICES.fastTrack });
  const subtotal = lines.reduce((s, l) => s + l.amount, 0);
  const taxes = Math.round(subtotal * 0.085 + 24 * n);
  lines.push({ label: 'Taxes and airport charges', amount: taxes });
  return { lines, total: subtotal + taxes };
}

/* ---------- transient state for the 3D world (never persisted) ---------- */

/** Which part of the journey the persistent 3D world is showing. */
export type Stage = 'home' | 'flights' | 'cabin' | 'done';
/** Steps inside the cabin. */
export type Step = 'seats' | 'meals' | 'details';
export type ViewMode = 'overview' | 'walk' | 'seat';
export type Mood = 'auto' | 'warm' | 'daylight' | 'evening' | 'dusk' | 'night' | 'aurora';
export type SeatFilter = 'all' | 'window' | 'aisle' | 'legroom';
export type Quality = 'high' | 'low';

interface ViewState {
  /** true once the 3D world has drawn its first frame */
  ready: boolean;
  stage: Stage;
  step: Step;
  mode: ViewMode;
  boarding: boolean;
  /** when the boarding fly-through last ended (performance.now) */
  boardedAt: number;
  focusZ: number;
  seatViewId: string | null;
  hoverId: string | null;
  mood: Mood;
  sky: SkyTime;
  filter: SeatFilter;
  sound: boolean;
  quality: Quality;
  /** which departure the flight carousel shows, and the direction of the last change */
  slide: number;
  slideDir: 1 | -1;
  /** route painted on the seat-back screens */
  route: [string, string];
  setStage: (s: Stage) => void;
  setStep: (s: Step) => void;
  setMode: (m: ViewMode) => void;
  setBoarding: (b: boolean) => void;
  setFocusZ: (z: number) => void;
  sitIn: (seatId: string) => void;
  setHover: (id: string | null) => void;
  setMood: (m: Mood) => void;
  setSky: (s: SkyTime) => void;
  setFilter: (f: SeatFilter) => void;
  setSound: (s: boolean) => void;
  setQuality: (q: Quality) => void;
  setSlide: (i: number, dir: 1 | -1) => void;
  setRoute: (r: [string, string]) => void;
}

export const useView = create<ViewState>((set) => ({
  ready: false,
  stage: 'home',
  step: 'seats',
  mode: 'walk',
  boarding: false,
  boardedAt: 0,
  focusZ: 30,
  seatViewId: null,
  hoverId: null,
  mood: 'auto',
  sky: 'dusk',
  filter: 'all',
  sound: false,
  quality: 'high',
  slide: 0,
  slideDir: 1,
  route: ['DXB', 'LHR'],
  setStage: (stage) => set({ stage }),
  setStep: (step) => set({ step }),
  setMode: (mode) => set({ mode }),
  setBoarding: (boarding) => set(boarding ? { boarding } : { boarding, boardedAt: performance.now() }),
  setFocusZ: (focusZ) => set({ focusZ: Math.min(48.2, Math.max(2.2, focusZ)) }),
  sitIn: (seatViewId) => set({ seatViewId, mode: 'seat', focusZ: SEAT_BY_ID[seatViewId]?.z ?? 30 }),
  setHover: (hoverId) => set({ hoverId }),
  setMood: (mood) => set({ mood }),
  setSky: (sky) => set({ sky }),
  setFilter: (filter) => set({ filter }),
  setSound: (sound) => set({ sound }),
  setQuality: (quality) => set({ quality }),
  setSlide: (slide, slideDir) => set({ slide, slideDir }),
  setRoute: (route) => set({ route }),
}));

export interface MoodSpec {
  label: string;
  strip: string;
  ambient: string;
  intensity: number;
}

const MOOD_SPECS: Record<Exclude<Mood, 'auto'>, MoodSpec> = {
  warm: { label: 'Warm', strip: '#ffd9a8', ambient: '#fff0dc', intensity: 1.0 },
  daylight: { label: 'Daylight', strip: '#f2f6ff', ambient: '#f5f8ff', intensity: 1.05 },
  evening: { label: 'Evening', strip: '#ffb877', ambient: '#ffe0bf', intensity: 0.62 },
  dusk: { label: 'Dusk', strip: '#ff8a5c', ambient: '#ffc9ad', intensity: 0.6 },
  night: { label: 'Night', strip: '#3a52ff', ambient: '#8f9dff', intensity: 0.36 },
  aurora: { label: 'Aurora', strip: '#3fe6b4', ambient: '#a8f0dc', intensity: 0.45 },
};

const AUTO_MOOD: Record<SkyTime, Exclude<Mood, 'auto'>> = { dawn: 'warm', day: 'daylight', dusk: 'warm', night: 'evening' };

export const MOOD_OPTIONS: { id: Mood; label: string; swatch: string }[] = [
  { id: 'auto', label: 'Match the sky', swatch: 'conic-gradient(#ffd9a8, #f2f6ff, #ff8a5c, #3a52ff, #ffd9a8)' },
  ...(Object.keys(MOOD_SPECS) as Exclude<Mood, 'auto'>[]).map((id) => ({ id, label: MOOD_SPECS[id].label, swatch: MOOD_SPECS[id].strip })),
];

export function resolveMood(mood: Mood, sky: SkyTime): MoodSpec {
  return MOOD_SPECS[mood === 'auto' ? AUTO_MOOD[sky] : mood];
}
