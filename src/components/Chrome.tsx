'use client';

import Link from 'next/link';
import { useView } from '@/lib/store';

export function Logo({ onLight = false }: { onLight?: boolean }) {
  return (
    <Link href="/" className={`logo ${onLight ? 'logo--ink' : ''}`} aria-label="Aunliner home">
      <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
        <circle cx="11" cy="11" r="11" fill="#ff4f00" />
        <path d="M3.5 13.2c4.2-4.6 10.6-5 15-2.2-4.4-.3-9.6.5-15 2.2Z" fill="#fff" />
      </svg>
      <span>Aunliner</span>
    </Link>
  );
}

const TRAIL = ['Flight', 'Seats', 'Meals', 'Details'];

/** Progress through the booking. `at` is the index of the current step. */
export function Trail({ at }: { at: number }) {
  return (
    <ol className="trail" aria-label="Booking progress">
      {TRAIL.map((t, i) => (
        <li key={t} className={i === at ? 'is-now' : i < at ? 'is-done' : ''} aria-current={i === at ? 'step' : undefined}>
          <span>{i + 1}</span>
          {t}
        </li>
      ))}
    </ol>
  );
}

export function SoundToggle() {
  const sound = useView((s) => s.sound);
  const setSound = useView((s) => s.setSound);
  return (
    <button className="icon-btn" aria-pressed={sound} onClick={() => setSound(!sound)} title={sound ? 'Turn sound off' : 'Turn sound on'}>
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
        <path d="M2 6.5h3l4-3.2v11.4l-4-3.2H2z" fill="currentColor" />
        {sound ? (
          <path d="M11.5 5.5a4.5 4.5 0 0 1 0 7M13.6 3.4a7.5 7.5 0 0 1 0 11.2" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        ) : (
          <path d="m12 6.5 4 5m0-5-4 5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        )}
      </svg>
      <span className="sr-only">{sound ? 'Sound on' : 'Sound off'}</span>
    </button>
  );
}
