import { Suspense } from 'react';
import Journey from '@/components/booking/Journey';

export const metadata = { title: 'Your cabin. Aunliner' };

export default async function BookPage({ params }: { params: Promise<{ flightId: string }> }) {
  const { flightId } = await params;
  return (
    <Suspense fallback={null}>
      <Journey flightId={decodeURIComponent(flightId)} />
    </Suspense>
  );
}
