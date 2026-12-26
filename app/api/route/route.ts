// travel-map-video/app/api/route/route.ts
// Looks up one road route. Runs on the server so results are cached for every visitor
// and the routing service can be swapped without touching the browser code.
import type { NextRequest } from 'next/server';

const BASE = process.env.ROUTING_BASE_URL ?? 'https://routing.openstreetmap.de';
const PROFILES = new Set(['car', 'bike', 'foot']);
const MONTH = 60 * 60 * 24 * 30;
const MAX_POINTS = 1500;

function point(value: string | null) {
  const [lon, lat] = (value ?? '').split(',').map(Number);
  return value && Number.isFinite(lon) && Number.isFinite(lat) && Math.abs(lon) <= 180 && Math.abs(lat) <= 85
    ? `${lon.toFixed(5)},${lat.toFixed(5)}`
    : null;
}

type Osrm = {
  code: string;
  routes?: { distance: number; geometry: { coordinates: [number, number][] } }[];
};

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const from = point(q.get('from'));
  const to = point(q.get('to'));
  const profile = q.get('profile') ?? 'car';
  if (!from || !to || !PROFILES.has(profile))
    return Response.json({ error: 'Send from and to as lon,lat, and profile as car, bike or foot.' }, { status: 400 });

  try {
    const res = await fetch(
      `${BASE}/routed-${profile}/route/v1/driving/${from};${to}?overview=simplified&geometries=geojson`,
      {
        headers: { 'User-Agent': process.env.MAP_USER_AGENT ?? 'travel-map-video' },
        signal: AbortSignal.timeout(15_000),
        next: { revalidate: MONTH },
      },
    );
    const data = (await res.json().catch(() => null)) as Osrm | null;
    if (data?.code === 'NoRoute' || data?.code === 'NoSegment')
      return Response.json({ error: 'No road connects these places.' }, { status: 404 });
    const route = res.ok ? data?.routes?.[0] : undefined;
    if (!route) return Response.json({ error: 'The routing service is not answering.' }, { status: 502 });

    const all = route.geometry.coordinates;
    const step = Math.max(1, Math.ceil(all.length / MAX_POINTS));
    const line = all.filter((_, i) => i % step === 0 || i === all.length - 1);
    return Response.json(
      { km: route.distance / 1000, line },
      { headers: { 'Cache-Control': `public, max-age=86400, s-maxage=${MONTH}` } },
    );
  } catch {
    return Response.json({ error: 'The routing service is not answering.' }, { status: 502 });
  }
}
