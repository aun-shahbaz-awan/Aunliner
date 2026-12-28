'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Logo, SoundToggle, Trail } from '../Chrome';
import SeatMap from './SeatMap';
import SeatTooltip from './SeatTooltip';
import {
  CLASS_FOCUS_Z,
  CLASS_INFO,
  CLASS_ORDER,
  SEATS_BY_CLASS,
  SEAT_BY_ID,
  occupiedSet,
  seatTraits,
  type CabinClass,
} from '@/lib/cabin';
import { flightById, type Flight, type SkyTime } from '@/lib/flights';
import { clock, duration, longDate, money } from '@/lib/format';
import { useHydratedBooking, useStepGesture } from '@/lib/hooks';
import {
  EXTRA_PRICES,
  MEALS,
  MOOD_OPTIONS,
  priceBreakdown,
  useBooking,
  useView,
  type SeatFilter,
  type ViewMode,
} from '@/lib/store';

const MODES: { id: ViewMode; label: string }[] = [
  { id: 'walk', label: 'Aisle' },
  { id: 'overview', label: 'Cut-away' },
  { id: 'seat', label: 'Seated' },
];

const FILTERS: { id: SeatFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'window', label: 'Window' },
  { id: 'aisle', label: 'Aisle' },
  { id: 'legroom', label: 'Legroom' },
];

const SKIES: { id: SkyTime; label: string }[] = [
  { id: 'dawn', label: 'Dawn' },
  { id: 'day', label: 'Day' },
  { id: 'dusk', label: 'Dusk' },
  { id: 'night', label: 'Night' },
];

const HINTS: Record<ViewMode, string> = {
  walk: 'Drag to look around. Scroll to walk. Click a seat to choose it, click it again to sit down.',
  overview: 'Drag to glide along the cabin. Scroll to zoom. Click a seat to choose it.',
  seat: 'Drag to look around from this seat.',
};

function Lines({ flight }: { flight: Flight }) {
  const { passengers, extras, cabin } = useBooking();
  const price = priceBreakdown(flight, passengers, extras, cabin);
  return (
    <dl className="lines">
      {price.lines.map((l) => (
        <div key={l.label}>
          <dt>{l.label}</dt>
          <dd>{money(l.amount)}</dd>
        </div>
      ))}
      <div className="lines__total">
        <dt>Total</dt>
        <dd>{money(price.total)}</dd>
      </div>
    </dl>
  );
}

/* ------------------------------------------------------------------ seats */

function SeatsStep({ flight, occupied }: { flight: Flight; occupied: Set<string> }) {
  const { passengers, activePax, cabin } = useBooking();
  const setActivePax = useBooking((s) => s.setActivePax);
  const clearSeat = useBooking((s) => s.clearSeat);
  const assignSeat = useBooking((s) => s.assignSeat);
  const mode = useView((s) => s.mode);
  const seatViewId = useView((s) => s.seatViewId);
  const filter = useView((s) => s.filter);
  const mood = useView((s) => s.mood);
  const sky = useView((s) => s.sky);
  const v = useView.getState();
  const [light, setLight] = useState(false);
  const [open, setOpen] = useState(true);

  useEffect(() => {
    if (window.innerWidth < 980) setOpen(false);
  }, []);
  // on small screens the traveller sheet would cover the view from the seat
  useEffect(() => {
    if (mode === 'seat' && window.innerWidth < 980) setOpen(false);
  }, [mode, seatViewId]);

  const allSeated = passengers.length > 0 && passengers.every((p) => p.seatId);
  const missing = passengers.filter((p) => !p.seatId).length;
  const seatView = seatViewId ? SEAT_BY_ID[seatViewId] : undefined;
  const activeSeat = passengers[activePax]?.seatId ? SEAT_BY_ID[passengers[activePax].seatId as string] : undefined;
  const price = priceBreakdown(flight, passengers, useBooking.getState().extras, cabin);

  const setMode = (m: ViewMode) => {
    if (m === 'seat') {
      const first = passengers.find((p) => p.seatId);
      const target = activeSeat ?? (first ? SEAT_BY_ID[first.seatId as string] : undefined) ?? SEATS_BY_CLASS[cabin].find((s) => !occupied.has(s.id) && s.window);
      if (target) v.sitIn(target.id);
      return;
    }
    v.setMode(m);
  };

  const hop = (dir: 1 | -1) => {
    if (!seatView) return;
    const list = SEATS_BY_CLASS[seatView.cls].filter((s) => !occupied.has(s.id));
    const i = list.findIndex((s) => s.id === seatView.id);
    const next = list[(i + dir + list.length) % list.length];
    if (next) v.sitIn(next.id);
  };

  const mine = seatView ? passengers.findIndex((p) => p.seatId === seatView.id) : -1;
  const taken = seatView ? occupied.has(seatView.id) : false;

  return (
    <>
      <SeatTooltip flight={flight} />
      <div className="rail">
        <div className="seg" role="group" aria-label="View">
          {MODES.map((m) => (
            <button key={m.id} className={mode === m.id ? 'on' : ''} aria-pressed={mode === m.id} onClick={() => setMode(m.id)}>
              {m.label}
            </button>
          ))}
        </div>
        <div className="jump" role="group" aria-label="Go to cabin">
          {CLASS_ORDER.map((c) => (
            <button
              key={c}
              onClick={() => {
                if (mode === 'seat') v.setMode('walk');
                v.setFocusZ(CLASS_FOCUS_Z[c]);
              }}
            >
              <i style={{ background: CLASS_INFO[c].color }} />
              <span>{CLASS_INFO[c].name}</span>
              <small>{money(flight.fares[c])}</small>
            </button>
          ))}
        </div>
        <div className="seg seg--row" role="group" aria-label="Show seats">
          {FILTERS.map((f) => (
            <button key={f.id} className={filter === f.id ? 'on' : ''} aria-pressed={filter === f.id} onClick={() => v.setFilter(f.id)}>
              {f.label}
            </button>
          ))}
        </div>
        <button className="rail__toggle" aria-expanded={light} onClick={() => setLight((x) => !x)}>
          Light and sky
        </button>
        {light && (
          <div className="lightbox">
            <p>Cabin lighting</p>
            <div className="swatches">
              {MOOD_OPTIONS.map((m) => (
                <button key={m.id} className={mood === m.id ? 'on' : ''} aria-pressed={mood === m.id} onClick={() => v.setMood(m.id)} title={m.label}>
                  <i style={{ background: m.swatch }} />
                  <span>{m.label}</span>
                </button>
              ))}
            </div>
            <p>Outside</p>
            <div className="seg seg--row">
              {SKIES.map((s) => (
                <button key={s.id} className={sky === s.id ? 'on' : ''} aria-pressed={sky === s.id} onClick={() => v.setSky(s.id)}>
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <aside className={`dock ${open ? 'open' : ''}`}>
        <button className="dock__toggle" onClick={() => setOpen((x) => !x)} aria-expanded={open}>
          <span>
            {passengers.length - missing} of {passengers.length} seats chosen
          </span>
          <strong>{money(price.total)}</strong>
        </button>
        <div className="dock__body" data-scroll>
          <h2>Who sits where</h2>
          <ul className="pax">
            {passengers.map((p, i) => {
              const seat = p.seatId ? SEAT_BY_ID[p.seatId] : undefined;
              return (
                <li key={i} className={i === activePax ? 'active' : ''}>
                  <button className="pax__main" onClick={() => setActivePax(i)} aria-pressed={i === activePax}>
                    <span className="pax__who">
                      Traveller {i + 1}
                      <small>{seat ? `${CLASS_INFO[seat.cls].name}, ${seatTraits(seat)[0]?.toLowerCase() ?? 'standard'}` : i === activePax ? 'Click a seat in the cabin' : 'No seat yet'}</small>
                    </span>
                    <span className={`pax__seat ${seat ? '' : 'empty'}`}>{seat ? seat.id : 'Choose'}</span>
                  </button>
                  {seat && (
                    <div className="pax__actions">
                      <button onClick={() => v.sitIn(seat.id)}>Sit here</button>
                      <button onClick={() => clearSeat(i)}>Change</button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <Lines flight={flight} />
          <p className="note">The fare follows the cabin of the seat you choose.</p>
          <button className="btn btn--accent btn--block" disabled={!allSeated} onClick={() => v.setStep('meals')}>
            {allSeated ? 'Choose meals' : `Choose ${missing} more seat${missing === 1 ? '' : 's'}`}
          </button>
        </div>
      </aside>

      {mode === 'seat' && seatView && (
        <section className="seatbar" aria-live="polite">
          <button className="seatbar__nav" onClick={() => hop(-1)} aria-label="Previous free seat">
            ‹
          </button>
          <div className="seatbar__id">
            <strong>{seatView.id}</strong>
            <span>{CLASS_INFO[seatView.cls].name}</span>
          </div>
          <dl>
            <div>
              <dt>Position</dt>
              <dd>{seatTraits(seatView)[0] ?? 'Standard'}</dd>
            </div>
            <div>
              <dt>Pitch</dt>
              <dd>{CLASS_INFO[seatView.cls].pitch}</dd>
            </div>
            <div>
              <dt>Recline</dt>
              <dd>{CLASS_INFO[seatView.cls].recline}</dd>
            </div>
            <div>
              <dt>Fare</dt>
              <dd>{money(flight.fares[seatView.cls] + seatView.fee)}</dd>
            </div>
          </dl>
          <div className="seatbar__actions">
            {taken ? (
              <span>This seat is taken</span>
            ) : mine >= 0 ? (
              <span className="ok">Chosen for traveller {mine + 1}</span>
            ) : (
              <button className="btn btn--accent" onClick={() => assignSeat(seatView.id)}>
                Choose for traveller {activePax + 1}
              </button>
            )}
            <button className="btn btn--line" onClick={() => v.setMode('walk')}>
              Stand up
            </button>
          </div>
          <button className="seatbar__nav" onClick={() => hop(1)} aria-label="Next free seat">
            ›
          </button>
        </section>
      )}
      {mode !== 'seat' && <p className="hint">{HINTS[mode]}</p>}
    </>
  );
}

/* ------------------------------------------------------------------ meals */

function MealsStep() {
  const { passengers, activePax } = useBooking();
  const setActivePax = useBooking((s) => s.setActivePax);
  const setMeal = useBooking((s) => s.setMeal);
  const v = useView.getState();
  const pax = passengers[activePax];
  const idx = Math.max(0, MEALS.findIndex((m) => m.id === pax?.meal));
  const meal = MEALS[idx];

  const turn = (dir: 1 | -1) => setMeal(activePax, MEALS[(idx + dir + MEALS.length) % MEALS.length].id);
  useStepGesture(turn);

  const last = activePax >= passengers.length - 1;

  return (
    <>
      <section className="plate" aria-live="polite">
        <p className="plate__count">
          {idx + 1} of {MEALS.length}
        </p>
        <h1 key={meal.id}>{meal.name}</h1>
        <p key={`${meal.id}n`}>{meal.note}</p>
        <div className="plate__nav">
          <button onClick={() => turn(-1)} aria-label="Previous dish">
            ‹
          </button>
          <button onClick={() => turn(1)} aria-label="Next dish">
            ›
          </button>
          <span>Scroll or swipe to change the dish</span>
        </div>
      </section>

      <aside className="dock open dock--meals">
        <div className="dock__body" data-scroll>
          <h2>Your meal at seat {pax?.seatId}</h2>
          {passengers.length > 1 && (
            <div className="seg seg--row" role="group" aria-label="Traveller">
              {passengers.map((p, i) => (
                <button key={i} className={i === activePax ? 'on' : ''} aria-pressed={i === activePax} onClick={() => setActivePax(i)}>
                  {p.seatId}
                </button>
              ))}
            </div>
          )}
          <ul className="menu">
            {MEALS.map((m) => (
              <li key={m.id}>
                <button className={m.id === meal.id ? 'on' : ''} aria-pressed={m.id === meal.id} onClick={() => setMeal(activePax, m.id)}>
                  <span>
                    {m.name}
                    {m.id === meal.id && <em>{m.note}</em>}
                  </span>
                  <small>{m.kcal} kcal</small>
                </button>
              </li>
            ))}
          </ul>
          <p className="note">Included in every fare. Change it up to 24 hours before departure.</p>
          <div className="dock__row">
            <button className="btn btn--line" onClick={() => v.setStep('seats')}>
              Back to seats
            </button>
            <button className="btn btn--accent" onClick={() => (last ? v.setStep('details') : setActivePax(activePax + 1))}>
              {last ? 'Traveller details' : `Next: seat ${passengers[activePax + 1]?.seatId}`}
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}

/* ------------------------------------------------------------------ details */

function DetailsStep({ flight }: { flight: Flight }) {
  const router = useRouter();
  const { passengers, extras, cabin } = useBooking();
  const setPassengerName = useBooking((s) => s.setPassengerName);
  const setExtras = useBooking((s) => s.setExtras);
  const setBooking = useBooking((s) => s.setBooking);
  const setActivePax = useBooking((s) => s.setActivePax);
  const v = useView.getState();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const n = passengers.length;
  const price = priceBreakdown(flight, passengers, extras, cabin);

  const confirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await fetch('/api/booking', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ flightId: flight.id, email, passengers: passengers.map((p) => ({ name: p.name, seatId: p.seatId })) }),
      });
      const data = (await res.json()) as { pnr?: string; issuedAt?: string; error?: string };
      if (!res.ok || !data.pnr) {
        setError(data.error ?? 'The booking did not go through. Try again.');
        return;
      }
      setBooking({ pnr: data.pnr, flightId: flight.id, issuedAt: data.issuedAt ?? new Date().toISOString(), total: price.total, email });
      router.push('/confirmation');
    } catch {
      setError('The booking service could not be reached. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside className="dock open dock--wide">
      <form className="dock__body" onSubmit={confirm} data-scroll>
        <h2>Traveller details</h2>
        {passengers.map((p, i) => (
          <label className="field" key={i}>
            <span>
              Seat {p.seatId}, {MEALS.find((m) => m.id === p.meal)?.name}
            </span>
            <input
              type="text"
              value={p.name}
              onChange={(e) => setPassengerName(i, e.target.value)}
              onFocus={() => setActivePax(i)}
              autoComplete={i === 0 ? 'name' : 'off'}
              placeholder="Full name, as on passport"
              minLength={2}
              required
            />
          </label>
        ))}
        <label className="field">
          <span>Contact email</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="you@example.com" required />
        </label>

        <h2>Extras</h2>
        <div className="extra">
          <div>
            <strong>Extra checked bag</strong>
            <span>23 kg, {money(EXTRA_PRICES.bag)} each</span>
          </div>
          <div className="stepper">
            <button type="button" onClick={() => setExtras({ bags: Math.max(0, extras.bags - 1) })} aria-label="Remove a bag" disabled={extras.bags === 0}>
              −
            </button>
            <output aria-live="polite">{extras.bags}</output>
            <button type="button" onClick={() => setExtras({ bags: Math.min(n * 3, extras.bags + 1) })} aria-label="Add a bag">
              +
            </button>
          </div>
        </div>
        {(
          [
            ['wifi', 'Streaming Wi-Fi', EXTRA_PRICES.wifi],
            ['lounge', 'Lounge access', EXTRA_PRICES.lounge],
            ['fastTrack', 'Fast-track security', EXTRA_PRICES.fastTrack],
          ] as const
        ).map(([key, title, cost]) => (
          <label key={key} className="extra">
            <div>
              <strong>{title}</strong>
              <span>{money(cost)} per traveller</span>
            </div>
            <input type="checkbox" checked={extras[key]} onChange={(e) => setExtras({ [key]: e.target.checked })} />
          </label>
        ))}

        <Lines flight={flight} />
        <p className="note">Card payment is not connected yet, so no money is taken. Confirming holds the seats and issues boarding passes.</p>
        {error && (
          <p className="note note--error" role="alert">
            {error}
          </p>
        )}
        <div className="dock__row">
          <button type="button" className="btn btn--line" onClick={() => v.setStep('meals')}>
            Back to meals
          </button>
          <button className="btn btn--accent" type="submit" disabled={busy}>
            {busy ? 'Confirming' : `Confirm booking, ${money(price.total)}`}
          </button>
        </div>
      </form>
    </aside>
  );
}

/* ------------------------------------------------------------------ shell */

export default function Journey({ flightId }: { flightId: string }) {
  const params = useSearchParams();
  const ready = useHydratedBooking();
  const flight = useMemo(() => flightById(flightId), [flightId]);
  const occupied = useMemo(() => occupiedSet(flightId), [flightId]);
  const bookedFlightId = useBooking((s) => s.flightId);
  const startBooking = useBooking((s) => s.startBooking);
  const step = useView((s) => s.step);
  const boarding = useView((s) => s.boarding);
  const stage = useView((s) => s.stage);

  const cabinParam = params.get('cabin') as CabinClass | null;
  const paxParam = Math.min(6, Math.max(1, Number(params.get('pax')) || 1));

  useEffect(() => {
    if (!ready || !flight) return;
    const c = cabinParam && CLASS_ORDER.includes(cabinParam) ? cabinParam : 'economy';
    startBooking(flight.id, c, paxParam);
    const v = useView.getState();
    v.setSky(flight.sky);
    v.setRoute([flight.from.code, flight.to.code]);
    v.setStep('seats');
    v.setMode('walk');
    v.setFocusZ({ first: 2.3, business: 7.4, premium: 19.9, economy: 26.2 }[c]);
    v.setStage('cabin');
    document.documentElement.dataset.stage = 'cabin';
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, flight?.id]);

  useEffect(
    () => () => {
      document.body.style.cursor = '';
      useView.getState().setHover(null);
    },
    [],
  );

  if (!flight) {
    return (
      <main className="lost">
        <Logo />
        <h1>This flight could not be found.</h1>
        <p>The link may be out of date. Search again to see current flights.</p>
        <Link className="btn btn--accent" href="/#book">
          Find flights
        </Link>
      </main>
    );
  }

  const live = ready && bookedFlightId === flight.id && stage === 'cabin';
  const at = step === 'seats' ? 1 : step === 'meals' ? 2 : 3;

  return (
    <main className={`cabin cabin--${step} ${boarding ? 'is-boarding' : ''}`}>
      <header className="bar bar--solid">
        <Logo onLight />
        <p className="bar__flight">
          <strong>
            {flight.from.code} to {flight.to.code}
          </strong>
          <span>
            {longDate(flight.date)}, {clock(flight.departMin)}, {duration(flight.durationMin)}
          </span>
        </p>
        <Trail at={at} />
        <SoundToggle />
        <Link className="bar__link" href={`/flights?from=${flight.from.code}&to=${flight.to.code}&date=${flight.date}&pax=${paxParam}`}>
          Change flight
        </Link>
      </header>
      {live && <SeatMap flight={flight} occupied={occupied} readOnly={step !== 'seats'} />}

      {boarding && (
        <div className="boarding">
          <p>Boarding flight {flight.number}</p>
          <span>Click anywhere to skip</span>
        </div>
      )}

      {live && !boarding && step === 'seats' && <SeatsStep flight={flight} occupied={occupied} />}
      {live && !boarding && step === 'meals' && <MealsStep />}
      {live && !boarding && step === 'details' && <DetailsStep flight={flight} />}
    </main>
  );
}
