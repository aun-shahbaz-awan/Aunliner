'use client';

import Link from 'next/link';
import { useEffect, useMemo } from 'react';
import { Logo, SoundToggle } from '../Chrome';
import { CLASS_INFO, SEAT_BY_ID } from '@/lib/cabin';
import { flightById } from '@/lib/flights';
import { clock, longDate, money } from '@/lib/format';
import { useHydratedBooking } from '@/lib/hooks';
import { hashString, mulberry32 } from '@/lib/rng';
import { MEALS, useBooking, useView } from '@/lib/store';

function Barcode({ value }: { value: string }) {
  const bars = useMemo(() => {
    const rng = mulberry32(hashString(value));
    return Array.from({ length: 64 }, () => 1 + Math.floor(rng() * 4));
  }, [value]);
  let x = 0;
  return (
    <svg className="barcode" viewBox="0 0 220 44" preserveAspectRatio="none" role="img" aria-label={`Barcode for ${value}`}>
      {bars.map((w, i) => {
        const rect = i % 2 === 0 ? <rect key={i} x={x} y={0} width={w} height={44} /> : null;
        x += w + 0.4;
        return rect;
      })}
    </svg>
  );
}

export default function Confirmation() {
  const ready = useHydratedBooking();
  const { booking, passengers } = useBooking();
  const flight = useMemo(() => (booking ? flightById(booking.flightId) : undefined), [booking]);

  useEffect(() => {
    const v = useView.getState();
    if (flight) v.setSky(flight.sky);
    v.setStage('done');
    document.documentElement.dataset.stage = 'done';
  }, [flight]);

  if (!ready) return null;

  if (!booking || !flight) {
    return (
      <main className="lost">
        <Logo />
        <h1>No booking to show.</h1>
        <p>Boarding passes appear here once a booking is confirmed.</p>
        <Link className="btn btn--accent" href="/#book">
          Find flights
        </Link>
      </main>
    );
  }

  const boarding = flight.departMin - 45;

  return (
    <main className="done">
      <header className="bar bar--clear">
        <Logo />
        <SoundToggle />
      </header>
      <div className="done__head">
        <h1>You are going to {flight.to.city}.</h1>
        <p>
          Booking reference <strong>{booking.pnr}</strong>. Total {money(booking.total)}, booked with {booking.email}.
        </p>
      </div>

      <div className="passes">
        {passengers.map((p, i) => {
          const seat = p.seatId ? SEAT_BY_ID[p.seatId] : undefined;
          if (!seat) return null;
          const info = CLASS_INFO[seat.cls];
          const meal = MEALS.find((m) => m.id === p.meal)?.name ?? '';
          return (
            <article key={i} className="pass" style={{ animationDelay: `${i * 0.12}s` }}>
              <div className="pass__main">
                <header>
                  <span className="pass__brand">Aunliner</span>
                  <span>{info.name}</span>
                </header>
                <div className="pass__route">
                  <div>
                    <strong>{flight.from.code}</strong>
                    <span>{flight.from.city}</span>
                  </div>
                  <i aria-hidden="true" />
                  <div>
                    <strong>{flight.to.code}</strong>
                    <span>{flight.to.city}</span>
                  </div>
                </div>
                <dl>
                  <div>
                    <dt>Traveller</dt>
                    <dd>{p.name}</dd>
                  </div>
                  <div>
                    <dt>Flight</dt>
                    <dd>{flight.number}</dd>
                  </div>
                  <div>
                    <dt>Date</dt>
                    <dd>{longDate(flight.date)}</dd>
                  </div>
                  <div>
                    <dt>Boarding</dt>
                    <dd>{clock(boarding)}</dd>
                  </div>
                  <div>
                    <dt>Departs</dt>
                    <dd>{clock(flight.departMin)}</dd>
                  </div>
                  <div>
                    <dt>Meal</dt>
                    <dd>{meal}</dd>
                  </div>
                </dl>
              </div>
              <div className="pass__stub">
                <span>Seat</span>
                <strong>{seat.id}</strong>
                <Barcode value={`${booking.pnr}${seat.id}`} />
                <small>{booking.pnr}</small>
              </div>
            </article>
          );
        })}
      </div>

      <div className="done__actions">
        <button className="btn btn--accent" onClick={() => window.print()}>
          Print boarding passes
        </button>
        <Link className="btn btn--glass" href="/">
          Book another flight
        </Link>
      </div>
    </main>
  );
}
