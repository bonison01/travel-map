// travel-map-video/app/api/tiles/[map]/[z]/[x]/[y]/route.ts
// Passes on satellite and topographic map images. Coming from this site, they can be drawn into a video.
const MONTH = 60 * 60 * 24 * 30;
const SOURCES: Record<string, { url: string; max: number }> = {
  satellite: {
    url:
      process.env.SATELLITE_TILE_URL ??
      'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg',
    max: 14,
  },
  topo: { url: process.env.TOPO_TILE_URL ?? 'https://a.tile.opentopomap.org/{z}/{x}/{y}.png', max: 16 },
};

type Params = { params: Promise<{ map: string; z: string; x: string; y: string }> };

export async function GET(_req: Request, { params }: Params) {
  const { map, z, x, y } = await params;
  const source = Object.hasOwn(SOURCES, map) ? SOURCES[map] : undefined;
  const whole = [z, x, y].every((v) => /^\d{1,6}$/.test(v));
  if (!source || !whole || +z > source.max || +x >= 2 ** +z || +y >= 2 ** +z)
    return new Response('Not a map image', { status: 404 });
  try {
    const res = await fetch(source.url.replace('{z}', z).replace('{x}', x).replace('{y}', y), {
      headers: { 'User-Agent': process.env.MAP_USER_AGENT ?? 'travel-map-video' },
      signal: AbortSignal.timeout(15_000),
      next: { revalidate: MONTH },
    });
    const type = res.headers.get('content-type') ?? '';
    if (!res.ok || !type.startsWith('image/')) throw Error(String(res.status));
    return new Response(await res.arrayBuffer(), {
      headers: { 'Content-Type': type, 'Cache-Control': `public, max-age=604800, s-maxage=${MONTH}` },
    });
  } catch {
    return new Response('The map service is not answering', { status: 502 });
  }
}
