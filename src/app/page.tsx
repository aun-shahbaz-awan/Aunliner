import Link from 'next/link';
import { Logo } from '@/components/Chrome';
import NetworkGlobe from '@/components/NetworkGlobe';
import SearchStrip from '@/components/SearchStrip';
import StageSetter from '@/components/StageSetter';
import { AIRPORTS } from '@/lib/airports';
import { CLASS_INFO, CLASS_ORDER, SEATS_BY_CLASS } from '@/lib/cabin';

const STEPS = [
  {
    title: 'Pick your departure',
    text: 'Scroll through the day’s flights. Each one is shown in the light you will actually leave in: first light, midday, golden hour or night.',
  },
  {
    title: 'Board and walk the cabin',
    text: 'The camera takes you through the door and down the aisle. Every seat is where it will be on the day, and the seat map above keeps the whole aircraft in view.',
  },
  {
    title: 'Sit down, then choose',
    text: 'Take any free seat and look around. Check the window, the screen and the legroom before you commit to it.',
  },
  {
    title: 'See dinner before you order it',
    text: 'Your tray table folds down and the menu arrives on it, one dish at a time. Scroll to change it.',
  },
];

export default function Home() {
  return (
    <main className="home">
      <StageSetter stage="home" sky="dusk" />
      <section className="hero">
        <header className="bar bar--clear">
          <Logo />
          <nav aria-label="Main">
            <a href="#how">How it works</a>
            <a href="#cabins">Cabins</a>
            <a href="#network">Network</a>
          </nav>
        </header>
        <div className="hero__copy">
          <h1>Choose your seat from inside the aircraft.</h1>
          <p>Board in 3D, walk the aisle, sit down and look out of the window. Then book the exact seat you tried.</p>
        </div>
        <SearchStrip />
      </section>

      <div className="sheet">
        <section className="block" id="how">
          <h2>Booking a flight, the way you would choose a table.</h2>
          <ol className="how">
            {STEPS.map((s, i) => (
              <li key={s.title}>
                <span className="how__n">{i + 1}</span>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="block" id="cabins">
          <h2>One aircraft, four cabins.</h2>
          <p className="lede">Every Aunliner flight is the A9 Horizon, so the seat you explore here is the seat you get.</p>
          <div className="spec" role="table" aria-label="Cabin comparison">
            <div className="spec__row spec__row--head" role="row">
              <span role="columnheader">Cabin</span>
              <span role="columnheader">Layout</span>
              <span role="columnheader">Pitch</span>
              <span role="columnheader">Width</span>
              <span role="columnheader">Screen</span>
              <span role="columnheader">Seats</span>
            </div>
            {CLASS_ORDER.map((c) => {
              const info = CLASS_INFO[c];
              return (
                <div className="spec__row" role="row" key={c}>
                  <span role="cell" className="spec__name">
                    <i style={{ background: info.color }} />
                    <b>{info.name}</b>
                    <small>{info.material}</small>
                  </span>
                  <span role="cell" data-label="Layout">{info.layout}</span>
                  <span role="cell" data-label="Pitch">{info.pitch}</span>
                  <span role="cell" data-label="Width">{info.width}</span>
                  <span role="cell" data-label="Screen">{info.screen}</span>
                  <span role="cell" data-label="Seats">{SEATS_BY_CLASS[c].length}</span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="block block--split" id="network">
          <div>
            <h2>{AIRPORTS.length} cities through Dubai.</h2>
            <ul className="cities">
              {AIRPORTS.filter((a) => a.code !== 'DXB').map((a) => (
                <li key={a.code}>
                  <Link href={`/flights?from=DXB&to=${a.code}`}>
                    <span>{a.city}</span>
                    <small>{a.code}</small>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <NetworkGlobe />
        </section>

        <footer className="foot">
          <Logo onLight />
          <span>Aunliner is a concept airline.</span>
          <a href="#book">Find flights</a>
        </footer>
      </div>
    </main>
  );
}
