'use client';

import dynamic from 'next/dynamic';
import { useMemo } from 'react';
import { AIRPORTS, airportByCode } from '@/lib/airports';

const Globe = dynamic(() => import('./three/Globe'), { ssr: false });

export default function NetworkGlobe() {
  const routes = useMemo(() => {
    const hub = airportByCode('DXB')!;
    return AIRPORTS.filter((a) => a.code !== 'DXB').map((to) => ({ from: hub, to }));
  }, []);
  return (
    <div className="globe" aria-hidden="true">
      <Globe routes={routes} spin />
    </div>
  );
}
