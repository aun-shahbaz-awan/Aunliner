import { Suspense } from 'react';
import FlightCarousel from '@/components/FlightCarousel';

export const metadata = { title: 'Choose your flight. Aunliner' };

export default function FlightsPage() {
  return (
    <Suspense fallback={null}>
      <FlightCarousel />
    </Suspense>
  );
}
