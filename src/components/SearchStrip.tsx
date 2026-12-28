'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AIRPORTS } from '@/lib/airports';
import { isoDatePlus } from '@/lib/format';

export default function SearchStrip({ initial }: { initial?: { from?: string; to?: string; date?: string; pax?: number } }) {
  const router = useRouter();
  const [from, setFrom] = useState(initial?.from ?? 'DXB');
  const [to, setTo] = useState(initial?.to ?? 'LHR');
  const [date, setDate] = useState(initial?.date ?? '');
  const [minDate, setMinDate] = useState('');
  const [pax, setPax] = useState(initial?.pax ?? 1);
  const [error, setError] = useState('');

  useEffect(() => {
    setMinDate(isoDatePlus(0));
    setDate((d) => d || isoDatePlus(14));
  }, []);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (from === to) return setError('Choose two different cities.');
    if (!date) return setError('Choose a departure date.');
    setError('');
    router.push(`/flights?from=${from}&to=${to}&date=${date}&pax=${pax}`);
  };

  return (
    <form className="strip" onSubmit={submit} id="book">
      <label className="strip__cell">
        <span>From</span>
        <select value={from} onChange={(e) => setFrom(e.target.value)}>
          {AIRPORTS.map((a) => (
            <option key={a.code} value={a.code}>
              {a.city}, {a.code}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="strip__swap"
        onClick={() => {
          setFrom(to);
          setTo(from);
        }}
        aria-label="Swap origin and destination"
      >
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
          <path d="M3 6h11l-3-3M15 12H4l3 3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <label className="strip__cell">
        <span>To</span>
        <select value={to} onChange={(e) => setTo(e.target.value)}>
          {AIRPORTS.map((a) => (
            <option key={a.code} value={a.code}>
              {a.city}, {a.code}
            </option>
          ))}
        </select>
      </label>
      <label className="strip__cell">
        <span>Departure</span>
        <input type="date" value={date} min={minDate} onChange={(e) => setDate(e.target.value)} required />
      </label>
      <label className="strip__cell strip__cell--pax">
        <span>Travellers</span>
        <select value={pax} onChange={(e) => setPax(Number(e.target.value))}>
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" className="strip__go">
        Find flights
      </button>
      {error && (
        <p className="strip__error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
