'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Logo, SoundToggle, Trail } from './Chrome';
import StageSetter from './StageSetter';
import { airportByCode } from '@/lib/airports';
import { CLASS_INFO, CLASS_ORDER, SEATS_BY_CLASS, isOccupied, type CabinClass } from '@/lib/cabin';
import { searchFlights } from '@/lib/flights';
import { clock, dayOffset, duration, isoDatePlus, longDate, money } from '@/lib/format';
import { useStepGesture } from '@/lib/hooks';
import { useView } from '@/lib/store';

function Arrow({ dir }: { dir: 1 | -1 }) {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true" style={{ transform: dir === -1 ? 'scaleX(-1)' : undefined }}>
      <path d="M5 14h17m-7-7 7 7-7 7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** One departure at a time, each shown as the aircraft in the light it leaves in. Scroll, swipe or use the arrows. */
export default function FlightCarousel() {
  const params = useSearchParams();
  const router = useRouter();
  const from = (params.get('from') ?? 'DXB').toUpperCase();
  const to = (params.get('to') ?? 'LHR').toUpperCase();
  const pax = Math.min(6, Math.max(1, Number(params.get('pax')) || 1));
  const paramDate = params.get('date') ?? '';
  const [date, setDate] = useState('');
  const slide = useView((s) => s.slide);
  const setSlide = useView((s) => s.setSlide);
  const setSky = useView((s) => s.setSky);
  const setRoute = useView((s) => s.setRoute);

  useEffect(() => {
    setDate(/^\d{4}-\d{2}-\d{2}$/.test(paramDate) ? paramDate : isoDatePlus(14));
  }, [paramDate]);

  const a = airportByCode(from);
  const b = airportByCode(to);
  const flights = useMemo(() => (date ? searchFlights(from, to, date) : []), [from, to, date]);
  const n = flights.length;
  const i = n ? ((slide % n) + n) % n : 0;
  const f = flights[i];

  useEffect(() => {
    if (f) {
      setSky(f.sky);
      setRoute([f.from.code, f.to.code]);
    }
  }, [f, setSky, setRoute]);

  const go = (dir: 1 | -1) => n && setSlide((i + dir + n) % n, dir);
  useStepGesture(go, n > 1);

  const left = useMemo(() => {
    const out = {} as Record<CabinClass, number>;
    if (f) for (const c of CLASS_ORDER) out[c] = SEATS_BY_CLASS[c].filter((s) => !isOccupied(f.id, s)).length;
    return out;
  }, [f]);

  const choose = (cabin: CabinClass) => f && router.push(`/book/${f.id}?cabin=${cabin}&pax=${pax}`);

  return (
    <main className="flights">
      <StageSetter stage="flights" />
      <header className="bar bar--clear">
        <Logo />
        <Trail at={0} />
        <SoundToggle />
      </header>

      <div className="flights__route">
        <p>
          {a?.city ?? from} to {b?.city ?? to}
        </p>
        <p className="flights__when">
          {date ? longDate(date) : ''}, {pax} traveller{pax > 1 ? 's' : ''}
          <Link href="/#book">Change search</Link>
        </p>
      </div>

      {!f && date && (
        <div className="flights__empty">
          <h1>We do not fly this route.</h1>
          <p>Choose two different cities to see flights.</p>
          <Link className="btn btn--accent" href="/#book">
            Change search
          </Link>
        </div>
      )}

      {f && (
        <>
          <div className="flights__deck">
            <section className="flights__card" key={f.id} aria-live="polite">
              <p className="flights__tag">
                {f.tag}
                <span>
                  {i + 1} of {n}
                </span>
              </p>
              <h1>
                {clock(f.departMin)}
                <small>{f.from.code}</small>
              </h1>
              <p className="flights__meta">
                Arrives {clock(f.arriveMin)}
                {dayOffset(f.arriveMin) > 0 ? ' next day' : ''} in {f.to.city}. Non-stop, {duration(f.durationMin)}. Flight {f.number}.
              </p>
            </section>

            <div className="flights__controls">
              <div className="flights__arrows">
                <button className="flights__arrow" onClick={() => go(-1)} aria-label="Previous flight">
                  <Arrow dir={-1} />
                </button>
                <button className="flights__arrow" onClick={() => go(1)} aria-label="Next flight">
                  <Arrow dir={1} />
                </button>
              </div>
              <div className="flights__dots" role="tablist" aria-label="Departures">
                {flights.map((x, k) => (
                  <button key={x.id} role="tab" aria-selected={k === i} className={k === i ? 'on' : ''} onClick={() => setSlide(k, k > i ? 1 : -1)}>
                    <span>{clock(x.departMin)}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="fares">
            <p className="fares__lead">Board this flight in</p>
            {[...CLASS_ORDER].reverse().map((c) => (
              <button key={c} className="fare" onClick={() => choose(c)}>
                <i style={{ background: CLASS_INFO[c].color }} />
                <span className="fare__name">{CLASS_INFO[c].name}</span>
                <span className="fare__price">{money(f.fares[c])}</span>
                <span className="fare__left">{left[c] < 9 ? `${left[c]} seats left` : CLASS_INFO[c].layout.replace(/ /g, '')}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </main>
  );
}
