export interface Airport {
  code: string;
  city: string;
  name: string;
  country: string;
  lat: number;
  lon: number;
  tz: number; // UTC offset in hours (standard time, used for display only)
}

export const AIRPORTS: Airport[] = [
  { code: 'DXB', city: 'Dubai', name: 'Dubai International', country: 'United Arab Emirates', lat: 25.25, lon: 55.36, tz: 4 },
  { code: 'LHR', city: 'London', name: 'Heathrow', country: 'United Kingdom', lat: 51.47, lon: -0.45, tz: 0 },
  { code: 'CDG', city: 'Paris', name: 'Charles de Gaulle', country: 'France', lat: 49.01, lon: 2.55, tz: 1 },
  { code: 'MXP', city: 'Milan', name: 'Malpensa', country: 'Italy', lat: 45.63, lon: 8.72, tz: 1 },
  { code: 'FRA', city: 'Frankfurt', name: 'Frankfurt am Main', country: 'Germany', lat: 50.04, lon: 8.56, tz: 1 },
  { code: 'IST', city: 'Istanbul', name: 'Istanbul Airport', country: 'Türkiye', lat: 41.26, lon: 28.74, tz: 3 },
  { code: 'JFK', city: 'New York', name: 'John F. Kennedy', country: 'United States', lat: 40.64, lon: -73.78, tz: -5 },
  { code: 'LAX', city: 'Los Angeles', name: 'Los Angeles International', country: 'United States', lat: 33.94, lon: -118.41, tz: -8 },
  { code: 'ISB', city: 'Islamabad', name: 'Islamabad International', country: 'Pakistan', lat: 33.55, lon: 72.83, tz: 5 },
  { code: 'LHE', city: 'Lahore', name: 'Allama Iqbal', country: 'Pakistan', lat: 31.52, lon: 74.4, tz: 5 },
  { code: 'DEL', city: 'Delhi', name: 'Indira Gandhi', country: 'India', lat: 28.56, lon: 77.1, tz: 5.5 },
  { code: 'SIN', city: 'Singapore', name: 'Changi', country: 'Singapore', lat: 1.36, lon: 103.99, tz: 8 },
  { code: 'HND', city: 'Tokyo', name: 'Haneda', country: 'Japan', lat: 35.55, lon: 139.78, tz: 9 },
  { code: 'SYD', city: 'Sydney', name: 'Kingsford Smith', country: 'Australia', lat: -33.94, lon: 151.18, tz: 10 },
  { code: 'JNB', city: 'Johannesburg', name: 'O. R. Tambo', country: 'South Africa', lat: -26.14, lon: 28.25, tz: 2 },
  { code: 'GRU', city: 'São Paulo', name: 'Guarulhos', country: 'Brazil', lat: -23.43, lon: -46.47, tz: -3 },
];

export const airportByCode = (code: string): Airport | undefined =>
  AIRPORTS.find((a) => a.code === code.toUpperCase());

const R_KM = 6371;
const rad = (d: number) => (d * Math.PI) / 180;

export function distanceKm(a: Airport, b: Airport): number {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R_KM * Math.asin(Math.sqrt(h));
}
