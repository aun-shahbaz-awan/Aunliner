import { NextResponse } from 'next/server';
import { flightById } from '@/lib/flights';
import { SEAT_BY_ID, isOccupied } from '@/lib/cabin';

interface BookingRequest {
  flightId?: string;
  email?: string;
  passengers?: { name?: string; seatId?: string | null }[];
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * Creates a booking reference. Seat validation runs on the server so a client
 * cannot book a taken or non-existent seat. Storage (database, payment capture)
 * plugs in here.
 */
export async function POST(req: Request) {
  let body: BookingRequest;
  try {
    body = (await req.json()) as BookingRequest;
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
  const flight = body.flightId ? flightById(body.flightId) : undefined;
  if (!flight) return NextResponse.json({ error: 'This flight is no longer available.' }, { status: 404 });
  const pax = body.passengers ?? [];
  if (pax.length === 0 || pax.length > 9) {
    return NextResponse.json({ error: 'A booking needs between 1 and 9 travellers.' }, { status: 400 });
  }
  const seen = new Set<string>();
  for (const p of pax) {
    if (!p.name || p.name.trim().length < 2) {
      return NextResponse.json({ error: 'Every traveller needs a full name.' }, { status: 400 });
    }
    const seat = p.seatId ? SEAT_BY_ID[p.seatId] : undefined;
    if (!seat) return NextResponse.json({ error: 'Every traveller needs a seat.' }, { status: 400 });
    if (seen.has(seat.id) || isOccupied(flight.id, seat)) {
      return NextResponse.json({ error: `Seat ${seat.id} has just been taken. Please choose another.` }, { status: 409 });
    }
    seen.add(seat.id);
  }
  if (!body.email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(body.email)) {
    return NextResponse.json({ error: 'Enter a valid email address for the confirmation.' }, { status: 400 });
  }
  let pnr = '';
  for (let i = 0; i < 6; i++) pnr += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  return NextResponse.json({ pnr, issuedAt: new Date().toISOString() });
}
