// travel-map-video/app/api/places/route.ts
// Finds villages, landmarks and addresses (?q=), or names a point (?lat=&lon=).
// The default service allows one request a second and no search-as-you-type, so the app only calls this on request.
import type { NextRequest } from 'next/server';

const BASE = process.env.PLACES_BASE_URL ?? 'https://nominatim.openstreetmap.org';
const MONTH = 60 * 60 * 24 * 30;

type Found = { lat: string; lon: string; name?: string; display_name: string };

let next = 0;
async function turn() {
  const now = Date.now();
  const at = Math.max(now, next);
  if (at - now > 8000) throw Error('busy');
  next = at + 1100;
  await new Promise((r) => setTimeout(r, at - now));
}

const toPlace = (f: Found) => {
  const parts = f.display_name.split(', ');
  const n = f.name || parts[0];
  const rest = parts.filter((p, i) => !(i === 0 && p === n) && !/^\d[\d -]*$/.test(p));
  return { n, lat: +f.lat, lon: +f.lon, place: (rest.length > 3 ? [rest[0], ...rest.slice(-2)] : rest).join(', ') };
};

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const q = p.get('q')?.trim().slice(0, 120);
  const lat = Number(p.get('lat') || NaN);
  const lon = Number(p.get('lon') || NaN);
  const point = Math.abs(lat) <= 85 && Math.abs(lon) <= 180;
  if (!q && !point) return Response.json({ error: 'Send q, or lat and lon.' }, { status: 400 });

  const query = new URLSearchParams(
    q
      ? { q, format: 'jsonv2', limit: '6', 'accept-language': 'en' }
      : { lat: String(lat), lon: String(lon), zoom: '14', format: 'jsonv2', 'accept-language': 'en' },
  );
  try {
    await turn();
    const res = await fetch(`${BASE}/${q ? 'search' : 'reverse'}?${query}`, {
      headers: { 'User-Agent': process.env.MAP_USER_AGENT ?? 'travel-map-video' },
      signal: AbortSignal.timeout(12_000),
      next: { revalidate: MONTH },
    });
    if (!res.ok) throw Error(String(res.status));
    const data = (await res.json()) as Found[] | Found | { error: string };
    const list = Array.isArray(data) ? data : 'error' in data ? [] : [data];
    return Response.json(list.map(toPlace), { headers: { 'Cache-Control': 'public, max-age=86400' } });
  } catch {
    return Response.json({ error: 'The place search is not answering.' }, { status: 502 });
  }
}
