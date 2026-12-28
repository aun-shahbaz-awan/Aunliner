'use client';

import { useEffect, useRef } from 'react';
import { CLASS_INFO, SEAT_BY_ID, seatTraits } from '@/lib/cabin';
import type { Flight } from '@/lib/flights';
import { money } from '@/lib/format';
import { useView } from '@/lib/store';

export default function SeatTooltip({ flight }: { flight: Flight }) {
  const hoverId = useView((s) => s.hoverId);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const el = ref.current;
      if (!el) return;
      const x = Math.min(window.innerWidth - 236, e.clientX + 18);
      const y = Math.min(window.innerHeight - 110, Math.max(12, e.clientY + 18));
      el.style.transform = `translate(${x}px, ${y}px)`;
    };
    window.addEventListener('pointermove', move);
    return () => window.removeEventListener('pointermove', move);
  }, []);

  const seat = hoverId ? SEAT_BY_ID[hoverId] : undefined;
  return (
    <div ref={ref} className={`tip ${seat ? 'show' : ''}`} role="status">
      {seat && (
        <>
          <strong>{seat.id}</strong>
          <span>{CLASS_INFO[seat.cls].name}</span>
          <p>{seatTraits(seat).join(', ')}</p>
          <p className="tip__price">
            {money(flight.fares[seat.cls] + seat.fee)}
            {seat.fee > 0 ? ` including ${money(seat.fee)} for the seat` : ''}
          </p>
        </>
      )}
    </div>
  );
}
