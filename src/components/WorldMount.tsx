'use client';

import dynamic from 'next/dynamic';
import { useEffect, useRef } from 'react';
import { playChime, useCabinSound, useHydratedBooking } from '@/lib/hooks';
import { useBooking, useView } from '@/lib/store';

const World = dynamic(() => import('./three/World'), { ssr: false });

/** Mounted once in the root layout so the 3D world survives navigation between pages. */
export default function WorldMount() {
  useHydratedBooking();
  const ready = useView((s) => s.ready);
  const sound = useView((s) => s.sound);
  const stage = useView((s) => s.stage);
  const seated = useBooking((s) => s.passengers.filter((p) => p.seatId).length);
  const prev = useRef(seated);
  useCabinSound(sound, stage === 'cabin');

  useEffect(() => {
    if (seated > prev.current && useView.getState().sound) playChime();
    prev.current = seated;
  }, [seated]);

  return (
    <>
      <World />
      <div className={`veil ${ready ? 'veil--gone' : ''}`} aria-hidden={ready}>
        <span className="veil__mark">Aunliner</span>
        <span className="veil__bar" />
      </div>
    </>
  );
}
