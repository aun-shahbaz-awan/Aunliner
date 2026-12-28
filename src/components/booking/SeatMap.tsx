'use client';

import { useMemo, useRef } from 'react';
import { CABIN, CLASS_INFO, CLASS_ORDER, SEATS, SECTIONS, seatTraits, type Seat } from '@/lib/cabin';
import type { Flight } from '@/lib/flights';
import { money } from '@/lib/format';
import { useBooking, useView, type SeatFilter } from '@/lib/store';

const L = CABIN.length;

function passes(f: SeatFilter, s: Seat) {
  if (f === 'window') return s.window;
  if (f === 'aisle') return s.aisle;
  if (f === 'legroom') return s.extraLegroom || s.cls === 'first' || s.cls === 'business';
  return true;
}

const SHORT = { first: 'First', business: 'Business', premium: 'Premium', economy: 'Economy' } as const;

const ZONES = CLASS_ORDER.map((c) => {
  const secs = SECTIONS.filter((s) => s.cls === c);
  const z0 = Math.min(...secs.map((s) => s.zStart)) - 1;
  const z1 = Math.max(...secs.map((s) => s.zStart + (s.rows - 1) * s.pitch)) + 0.6;
  return { cls: c, z0, z1 };
});

/** The whole aircraft from above, docked at the top of the cabin view. Mirrors the 3D cabin and works by keyboard. */
export default function SeatMap({ flight, occupied, readOnly = false }: { flight: Flight; occupied: Set<string>; readOnly?: boolean }) {
  const passengers = useBooking((s) => s.passengers);
  const assignSeat = useBooking((s) => s.assignSeat);
  const focusZ = useView((s) => s.focusZ);
  const filter = useView((s) => s.filter);
  const hoverId = useView((s) => s.hoverId);
  const mode = useView((s) => s.mode);
  const setFocusZ = useView((s) => s.setFocusZ);
  const setHover = useView((s) => s.setHover);
  const track = useRef<HTMLDivElement>(null);

  const picked = useMemo(() => new Map(passengers.map((p, i) => [p.seatId, i] as const)), [passengers]);

  const jump = (e: React.MouseEvent) => {
    const el = track.current;
    if (readOnly || !el || (e.target as HTMLElement).closest('button')) return;
    const r = el.getBoundingClientRect();
    if (mode === 'seat') useView.getState().setMode('walk');
    setFocusZ(((e.clientX - r.left) / r.width) * L);
  };

  return (
    <div className="map" aria-label="Seat map" data-scroll>
      <div className="map__track" ref={track} onClick={jump}>
        {ZONES.map((z) => (
          <span key={z.cls} className="map__zone" style={{ left: `${(z.z0 / L) * 100}%`, width: `${((z.z1 - z.z0) / L) * 100}%` }}>
            {SHORT[z.cls]}
          </span>
        ))}
        {!readOnly && <span className="map__cursor" style={{ left: `${(focusZ / L) * 100}%` }} aria-hidden="true" />}
        {SEATS.map((s) => {
          const taken = occupied.has(s.id);
          const mine = picked.get(s.id);
          const big = s.cls === 'first' || s.cls === 'business';
          const state = mine !== undefined ? 'mine' : taken ? 'taken' : passes(filter, s) ? 'free' : 'dim';
          return (
            <button
              key={s.id}
              className={`mseat ${state} ${big ? 'big' : ''} ${hoverId === s.id ? 'hover' : ''}`}
              style={{
                left: `${(s.z / L) * 100}%`,
                top: `${56 + (s.x / 2.6) * 36}%`,
                background: state === 'free' || state === 'dim' ? CLASS_INFO[s.cls].color : undefined,
              }}
              disabled={taken || readOnly}
              aria-label={`Seat ${s.id}, ${CLASS_INFO[s.cls].name}, ${seatTraits(s).join(', ') || 'standard'}, ${
                taken ? 'taken' : mine !== undefined ? `chosen for traveller ${mine + 1}` : money(flight.fares[s.cls] + s.fee)
              }`}
              onMouseEnter={() => !taken && !readOnly && setHover(s.id)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setFocusZ(s.z)}
              onClick={() => {
                assignSeat(s.id);
                setFocusZ(s.z);
              }}
            />
          );
        })}
      </div>
    </div>
  );
}
