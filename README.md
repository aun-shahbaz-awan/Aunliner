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

Add `?q=high` or `?q=low` to any URL to force the rendering quality. Without it the site starts at the screen's own resolution (up to 2x) with shadows, contact shading and bloom. If the frame rate stays under 40, resolution steps down one notch at a time, and shadows and shading are only switched off at the lowest step.

To inspect the aircraft model from any angle, add `?cam=x,y,z,tx,ty,tz` to the home or flights URL: camera position and look-at point in metres, in the aircraft's own frame (nose toward -z). For example `/flights?cam=17,3.5,-52,0,0.5,-30` is a close view of the nose.

The cabin has the same thing: add `?icam=x,y,z,tx,ty,tz` to a booking URL (`/book/...`). Positions are in metres in the cabin's frame: x across, y up from the floor, z from the nose wall (0) to the tail (50). It skips the boarding fly-through and pins the camera there.

## Where things live

| Path | What it is |
| --- | --- |
| `src/components/three/World.tsx` | The persistent canvas: camera director (all camera moves and the boarding fly-through), sun and shadows, post-processing, quality switch |
| `src/components/three/Aircraft.tsx` | Exterior, lofted from measured sections: nose, tail cone and wing proportions follow the supplied reference model; flight-deck glazing, aerofoil wings with winglets, engines with fan blades, livery, lights |
| `src/components/three/Cabin.tsx` | Interior assembly: side walls and window reveals, vaulted ceiling with cove lighting, bins, service units, seats (full detail near the camera, lighter far away), blankets and pillows on taken seats, screens, cabin lighting and reflections |
| `src/components/three/cabinGeometry.ts` | Cabin shell models: fuselage lining, window reveals, bin doors and latches, ceiling bays, service units, curtains |
| `src/components/three/seatGeometry.ts` | Seat models: Economy and Premium Economy row seats, Business Studio pod, First Suite |
| `src/components/three/geoKit.ts` | Modelling helpers shared by the two files above, including the upholstered-pad generator used for every cushion |
| `src/components/three/Meals.tsx` | The six dishes and the tray table |
| `src/components/three/Sky.tsx` | Sky, sun, stars and cloud deck for the four times of day |
| `src/components/three/surfaces.ts` | Loads the images in `public/textures` and lays them over materials at true physical scale |
| `src/components/three/textures.ts` | Textures drawn at run time: signs, screens, light ramps, the cabin reflection map |
| `public/textures`, `scripts/make-textures.py` | Surface images (cloth, leather, quilting, carpet, walnut, plastic, brushed metal, aircraft skin) and the script that bakes them. Sources are in `CREDITS.md` |
| `src/components/FlightCarousel.tsx` | Flight selection |
| `src/components/booking/Journey.tsx` | Cabin UI: seats, meals, details |
| `src/components/booking/SeatMap.tsx` | Top seat map (also the keyboard and screen-reader route to every seat) |
| `src/lib/cabin.ts` | Aircraft layout, seat positions, fees, cabin specs |
| `src/lib/flights.ts`, `src/lib/airports.ts` | Routes, schedules and fares (generated, stable per route and date) |
| `src/lib/store.ts` | Booking state (kept for the browser session) and 3D view state |
| `src/app/api/booking/route.ts` | Server-side seat validation and booking reference |

All models are generated in code. The only image files are the surface textures in `public/textures` (about 2.5 MB in total).

## Not connected yet

- **Flights and availability** are generated in `src/lib`. Replace `searchFlights` and `isOccupied` with calls to a real source.
- **Payment** is not taken. `src/app/api/booking/route.ts` validates the seats and returns a reference; the payment provider and database write go there.
- **Email** is collected but no message is sent.
