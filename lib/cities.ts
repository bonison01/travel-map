// travel-map-video/lib/cities.ts
import { km, setTowns } from './geo';
import { dataUrl } from './platform';
import type { City, LonLat, Place } from './types';

type Row = [name: string, country: string, region: string, lon: number, lat: number, population: number];

// Common names the GeoNames list files under another spelling.
const EXTRA: Row[] = [
  ['Kochi', 'IN', '', 76.27, 9.94, 677381],
  ['Goa', 'IN', '', 73.83, 15.5, 1458545],
  ['Bangalore', 'IN', '', 77.594, 12.972, 8443675],
  ['Bengaluru', 'IN', '', 77.594, 12.972, 8443675],
  ['Calcutta', 'IN', '', 88.363, 22.563, 4631392],
  ['Bombay', 'IN', '', 72.883, 19.073, 12691836],
  ['Madras', 'IN', '', 80.279, 13.088, 4328063],
  ['Bali', 'ID', '', 115.217, -8.65, 4320000],
];
const SHORT: Record<string, string> = { uk: 'gb', usa: 'us', uae: 'ae' };

let cities: City[] = [];
export const citiesReady = () => cities.length > 0;

const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

const regions = new Intl.DisplayNames(['en'], { type: 'region' });
const country = (code: string) => {
  try {
    return regions.of(code) ?? code;
  } catch {
    return code;
  }
};

const toCity = ([n, c, a, lon, lat, p]: Row): City => ({ n, k: plain(n), c, a, lon, lat, p });

export async function loadCities() {
  const res = await fetch(dataUrl('data/cities.json'));
  if (!res.ok) throw Error(`cities: ${res.status}`);
  const known = ((await res.json()) as Row[]).map(toCity);
  setTowns(known);
  cities = [...known, ...EXTRA.map(toCity)].sort((a, b) => b.p - a.p);
}

/** Accepts "Leh", "Birmingham, UK" or "34.16, 77.58". */
export function findPlaces(query: string): Place[] {
  const co = query.match(/^\s*(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)\s*$/);
  if (co && Math.abs(+co[1]) <= 85 && Math.abs(+co[2]) <= 180)
    return [{ n: `${co[1]}, ${co[2]}`, lat: +co[1], lon: +co[2], place: 'Map coordinates' }];

  const [name, where] = plain(query)
    .split(',')
    .map((s) => s.trim());
  if (!name) return [];
  const exact: City[] = [];
  const starts: City[] = [];
  for (const c of cities) {
    if (!c.k.startsWith(name)) continue;
    if (
      where &&
      !plain(country(c.c)).startsWith(where) &&
      c.a.toLowerCase() !== where &&
      c.c.toLowerCase() !== (SHORT[where] ?? where)
    )
      continue;
    (c.k === name ? exact : starts).push(c);
    if (exact.length + starts.length > 400) break;
  }
  return [...exact, ...starts]
    .slice(0, 6)
    .map((c) => ({ n: c.n, lon: c.lon, lat: c.lat, place: (c.a ? `${c.a}, ` : '') + country(c.c) }));
}

/** The nearest known town, favouring bigger places. */
/** A starting name for a pin: the town it is in, or the one it is near. */
export function nameFor(at: LonLat): string {
  const near = nearestCity(at);
  return !near ? 'My stop' : km(at, near) < 4 ? near.n : `Near ${near.n}`;
}

export function nearestCity(at: LonLat): City | null {
  let best = 60;
  let near: City | null = null;
  for (const c of cities) {
    if (Math.abs(c.lat - at.lat) > 0.6) continue;
    const d = km(at, c) * (c.p > 1e5 ? 0.6 : 1);
    if (d < best) {
      best = d;
      near = c;
    }
  }
  return near;
}
