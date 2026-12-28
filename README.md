# Aunliner

A flight-booking experience that stays in 3D from the first screen to the boarding pass. One persistent scene (sky, aircraft, cabin) sits behind every page and a single camera travels through it.

## Run it

```bash
npm install      # or pnpm install
npm run dev      # http://localhost:3000
npm run build    # production build
npm start        # serve the production build
```

Requires Node.js 20 or newer. The dependencies changed in this version (post-processing was added, three.js is pinned to 0.187), so install again after updating.

## The journey

1. `/` — the aircraft over a moving cloud deck at dusk, with the flight search.
2. `/flights` — one departure at a time, each shown as the aircraft in the light it leaves in (dawn, midday, golden hour, night). Scroll, swipe, use the arrow keys or the on-screen arrows; the current aircraft pulls away and the next arrives. Choose a cabin to board.
3. `/book/[flightId]` — the camera flies to the door, through it and down the aisle to the chosen cabin (click to skip). The seat map for the whole aircraft is docked at the top.
   - **Seats**: Aisle (walk), Cut-away (model view from above) and Seated views. Click a seat to choose it, click it again to sit in it. Taken seats have passengers in them.
   - **Meals**: the camera sits at the chosen seat, the table is laid and each dish is modelled on it. Scroll, swipe or use the arrows to change the dish.
   - **Details**: traveller names, extras and confirmation, still seated in the cabin.
4. `/confirmation` — boarding passes over the aircraft flying on.

Add `?q=high` or `?q=low` to any URL to force the rendering quality. Without it the site starts on high (ambient occlusion, soft shadows, bloom) and drops to low by itself if the frame rate falls.

To inspect the aircraft model from any angle, add `?cam=x,y,z,tx,ty,tz` to the home or flights URL: camera position and look-at point in metres, in the aircraft's own frame (nose toward -z). For example `/flights?cam=17,3.5,-52,0,0.5,-30` is a close view of the nose.

## Where things live

| Path | What it is |
| --- | --- |
| `src/components/three/World.tsx` | The persistent canvas: camera director (all camera moves and the boarding fly-through), sun and shadows, post-processing, quality switch |
| `src/components/three/Aircraft.tsx` | Exterior, lofted from measured sections: nose, tail cone and wing proportions follow the supplied reference model; flight-deck glazing, aerofoil wings with winglets, engines with fan blades, livery, lights |
| `src/components/three/Cabin.tsx` | Interior: shell, windows, bins, seats, passengers, screens, lighting |
| `src/components/three/cabinGeometry.ts` | Seat and suite models, fuselage lining, window cut-outs, bins |
| `src/components/three/Meals.tsx` | The six dishes and the tray table |
| `src/components/three/Sky.tsx` | Sky, sun, stars and cloud deck for the four times of day |
| `src/components/three/textures.ts` | Generated materials: weave, leather, carpet, walnut, signage, screens |
| `src/components/FlightCarousel.tsx` | Flight selection |
| `src/components/booking/Journey.tsx` | Cabin UI: seats, meals, details |
| `src/components/booking/SeatMap.tsx` | Top seat map (also the keyboard and screen-reader route to every seat) |
| `src/lib/cabin.ts` | Aircraft layout, seat positions, fees, cabin specs |
| `src/lib/flights.ts`, `src/lib/airports.ts` | Routes, schedules and fares (generated, stable per route and date) |
| `src/lib/store.ts` | Booking state (kept for the browser session) and 3D view state |
| `src/app/api/booking/route.ts` | Server-side seat validation and booking reference |

Everything in 3D is generated in code: there are no model, texture or HDR files to host.

## Not connected yet

- **Flights and availability** are generated in `src/lib`. Replace `searchFlights` and `isOccupied` with calls to a real source.
- **Payment** is not taken. `src/app/api/booking/route.ts` validates the seats and returns a reference; the payment provider and database write go there.
- **Email** is collected but no message is sent.
