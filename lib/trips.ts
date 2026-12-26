// travel-map-video/lib/trips.ts
import { LOOKS } from './basemap';
import { SIZES } from './export';
import { MAP_CHOICES } from './tiles';
import type { Mode, Stop, Trip } from './types';
import { MODES } from './vehicles';

export const newStop = (name: string, lon: number, lat: number, mode: Mode = 'car'): Stop => ({
  id: Math.random().toString(36).slice(2, 9),
  name,
  lon,
  lat,
  mode,
  km: 0,
  pass: false,
});

export const BASE: Trip = {
  stops: [],
  title: '',
  sub: '',
  length: 25,
  look: 'atlas',
  ratio: '16:9',
  camera: 'leg',
  color: '#d8232a',
  vcolor: '#1f7a8c',
  vsize: 1,
  units: 'km',
  borders: true,
  names: true,
  tint: true,
  hud: true,
  roads: false,
};

export const PRESETS: Record<string, () => Partial<Trip>> = {
  'India, north to south': () => ({
    title: 'Delhi to Kochi',
    length: 34,
    stops: [
      newStop('Delhi', 77.23, 28.65, 'car'),
      newStop('Agra', 78.02, 27.18, 'bus'),
      newStop('Jaipur', 75.79, 26.92, 'train'),
      newStop('Mumbai', 72.88, 19.07, 'ship'),
      newStop('Goa', 73.83, 15.5, 'plane'),
      newStop('Kochi', 76.27, 9.94),
    ],
  }),
  'Europe by rail': () => ({
    title: 'Europe by rail',
    length: 30,
    stops: [
      newStop('London', -0.13, 51.51, 'train'),
      newStop('Paris', 2.35, 48.86, 'train'),
      newStop('Zurich', 8.55, 47.37, 'train'),
      newStop('Venice', 12.33, 45.44, 'ship'),
      newStop('Split', 16.44, 43.51, 'bus'),
      newStop('Vienna', 16.37, 48.21),
    ],
  }),
  'Across the Pacific': () => ({
    title: 'Across the Pacific',
    length: 26,
    stops: [
      newStop('Sydney', 151.21, -33.87, 'plane'),
      newStop('Tokyo', 139.69, 35.69, 'plane'),
      newStop('Honolulu', -157.86, 21.31, 'ship'),
      newStop('San Francisco', -122.42, 37.77, 'motorbike'),
      newStop('Las Vegas', -115.14, 36.17),
    ],
  }),
  'Himalaya road trip': () => ({
    title: 'Road to Leh',
    length: 26,
    look: 'terrain',
    stops: [
      newStop('Chandigarh', 76.78, 30.73, 'car'),
      newStop('Shimla', 77.17, 31.1, 'motorbike'),
      newStop('Manali', 77.19, 32.24, 'motorbike'),
      newStop('Leh', 77.58, 34.16),
    ],
  }),
};

/** Checks a saved trip before it is used. Returns null if it is not one. */
export function readTrip(value: unknown): Trip | null {
  const d = value as Partial<Trip> | null;
  if (!d || !Array.isArray(d.stops)) return null;
  const stops = d.stops
    .filter((s) => Number.isFinite(s?.lon) && Number.isFinite(s?.lat) && s.mode in MODES)
    .map((s) => ({ ...newStop('', 0, 0), ...s, name: String(s.name) }));
  const trip: Trip = { ...BASE, ...d, stops };
  if (!(trip.look in LOOKS) || !MAP_CHOICES.includes(trip.look)) trip.look = BASE.look;
  if (!(trip.ratio in SIZES)) trip.ratio = BASE.ratio;
  return trip;
}
