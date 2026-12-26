// travel-map-video/lib/geo.ts
// Map data, projection and route geometry. World coordinates: Web Mercator, 0..1 on each axis.
import { geoContains, geoDistance, geoInterpolate } from 'd3-geo';
import { feature, neighbors } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import type { FeatureCollection, MultiPolygon, Polygon } from 'geojson';
import { dataUrl } from './platform';
import type { City, LegPath, LonLat, Mode } from './types';

type Atlas = Topology<{ countries: GeometryCollection<{ name: string }> }>;
type Bounds = { x0: number; y0: number; x1: number; y1: number };
type Poly = Bounds & { id: string; name: string; p: Path2D; edge: Path2D; rings: number[][][] };
type Label = { name: string; x: number; y: number; s: number };
type Layer = { polys: Poly[]; labels: Label[] };
type Detail = Bounds & { kind: 's' | 'r' | 'l'; z: number; p: Path2D };
type Town = { n: string; x: number; y: number; z: number; big: boolean };

const R = Math.PI / 180;
export const px = (lon: number) => lon / 360 + 0.5;
export const py = (lat: number) => {
  const s = Math.sin(Math.max(-85, Math.min(85, lat)) * R);
  return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
};
export const unproject = (x: number, y: number): [number, number] => [
  ((((x % 1) + 1) % 1) - 0.5) * 360,
  (2 * Math.atan(Math.exp((0.5 - y) * 2 * Math.PI)) - Math.PI / 2) / R,
];
export const km = (a: LonLat, b: LonLat) => geoDistance([a.lon, a.lat], [b.lon, b.lat]) * 6371;

export const map: {
  mid: Layer | null;
  fine: Layer | null;
  tint: Record<string, number>;
  detail: Detail[];
  towns: Town[];
} = { mid: null, fine: null, tint: {}, detail: [], towns: [] };
let feats: FeatureCollection<Polygon | MultiPolygon, { name: string }>['features'] = [];
const countries = (t: Atlas) =>
  (feature(t, t.objects.countries) as FeatureCollection<Polygon | MultiPolygon, { name: string }>).features;
async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(dataUrl(url));
  if (!r.ok) throw Error(`${url}: ${r.status}`);
  return r.json();
}

// Each polygon keeps its own path and bounds so that only what is on screen gets drawn.
function build(topo: Atlas): Layer {
  const polys: Poly[] = [],
    labels: Label[] = [];
  for (const f of countries(topo)) {
    if (!f.geometry) continue;
    const list = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    let big: Poly | null = null;
    for (const rings of list) {
      const p = new Path2D(),
        edge = new Path2D();
      let x0 = 9,
        y0 = 9,
        x1 = -9,
        y1 = -9;
      for (const ring of rings) {
        let cut = true,
          turn = 0;
        // shapes that cross ±180° are unrolled so they stay in one piece (Antarctica circles the pole, so it is left as is)
        ring.forEach(([lon, lat]: number[], i: number) => {
          if (i && f.id !== '010') {
            const d = lon - ring[i - 1][0];
            if (d > 180) turn--;
            if (d < -180) turn++;
          }
          const x = px(lon) + turn,
            y = py(lat);
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
          if (i) p.lineTo(x, y);
          else p.moveTo(x, y);
          // the ±180° seam is a cut in the data, not a coast
          const seam = Math.abs(lon) > 179.98 || lat < -84.9;
          if (cut || (seam && ring[i - 1] && (Math.abs(ring[i - 1][0]) > 179.98 || ring[i - 1][1] < -84.9)))
            edge.moveTo(x, y);
          else edge.lineTo(x, y);
          cut = false;
        });
        p.closePath();
      }
      const o: Poly = { id: String(f.id), name: f.properties.name, p, edge, x0, y0, x1, y1, rings };
      polys.push(o);
      if (!big || (x1 - x0) * (y1 - y0) > (big.x1 - big.x0) * (big.y1 - big.y0)) big = o;
    }
    if (big && f.properties.name !== 'Siachen Glacier') labels.push({ name: f.properties.name, ...centre(big) });
  }
  return { polys, labels };
}
// Widest inside run near the middle of the shape: a label point that stays on land.
function centre(o: Poly) {
  const pts = o.rings[0].map(([a, b]) => [px(a), py(b)]);
  let best = { x: (o.x0 + o.x1) / 2, y: (o.y0 + o.y1) / 2, s: 0 };
  for (const k of [0.35, 0.42, 0.5, 0.58, 0.65]) {
    const y = o.y0 + (o.y1 - o.y0) * k,
      xs: number[] = [];
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = pts[i - 1],
        [c, d] = pts[i];
      if (b > y !== d > y) xs.push(a + ((y - b) / (d - b)) * (c - a));
    }
    xs.sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i += 2)
      if (xs[i] - xs[i - 1] > best.s) best = { x: (xs[i] + xs[i - 1]) / 2, y, s: xs[i] - xs[i - 1] };
  }
  return best;
}
export async function loadMap() {
  const t = await getJson<Atlas>('data/countries-50m.json'),
    g = t.objects.countries.geometries,
    n = neighbors(g),
    c: number[] = [];
  g.forEach((x, i) => {
    const used = new Set(n[i].map((j) => c[j]));
    let k = i % 5;
    while (used.has(k) && used.size < 5) k = (k + 1) % 5;
    c[i] = k;
    map.tint[String(x.id)] ??= k;
  });
  feats = countries(t);
  map.mid = build(t);
}
export async function loadFine() {
  map.fine = build(await getJson<Atlas>('data/countries-10m.json'));
}
export async function loadDetail() {
  map.detail = (await getJson<[Detail['kind'], number, number[]][]>('data/detail.json')).map(([kind, z, v]) => {
    const p = new Path2D();
    let x0 = 9,
      y0 = 9,
      x1 = -9,
      y1 = -9;
    for (let i = 0; i < v.length; i += 2) {
      const x = px(v[i] / 1000),
        y = py(v[i + 1] / 1000);
      if (i) p.lineTo(x, y);
      else p.moveTo(x, y);
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    return { kind, z, p, x0, y0, x1, y1 };
  });
}
// Background towns, biggest first. Each gets the zoom at which it first appears without crowding a bigger one.
export function setTowns(cities: City[]) {
  const LAST = 13;
  const taken = Array.from({ length: LAST }, () => new Set<number>());
  const cell = (z: number, x: number, y: number) => {
    const n = 2 ** z * 1.9;
    return [Math.floor(x * n), Math.floor(y * n * 2.2)];
  };
  const crowded = (z: number, x: number, y: number) => {
    const [a, b] = cell(z, x, y);
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) if (taken[z].has((a + i) * 65536 + b + j)) return true;
    return false;
  };
  map.towns = [];
  for (const c of cities.slice(0, 45000)) {
    const x = px(c.lon),
      y = py(c.lat);
    let z = 3;
    while (z < LAST && crowded(z, x, y)) z++;
    for (let k = z; k < LAST; k++) {
      const [a, b] = cell(k, x, y);
      taken[k].add(a * 65536 + b);
    }
    if (z < LAST) map.towns.push({ n: c.n, x, y, z, big: c.p > 1e6 });
  }
}
export const countryAt = (lon: number, lat: number) => {
  const id = feats.find((f) => geoContains(f, [lon, lat]))?.id;
  return id === undefined ? undefined : String(id);
};

// One leg as evenly measured points. x may run past 0..1 so a Pacific crossing stays continuous.
// With a road, the leg follows it instead of the drawn curve.
export function legPath(
  a: LonLat,
  b: LonLat,
  mode: Mode,
  startX: number,
  flip: boolean,
  road?: [number, number][],
): LegPath {
  if (road && road.length > 1) {
    let last = startX;
    return measure(
      even(
        [[a.lon, a.lat], ...road, [b.lon, b.lat]].map(([lon, lat]) => {
          let x = px(lon);
          while (x - last > 0.5) x--;
          while (last - x > 0.5) x++;
          last = x;
          return [x, py(lat)];
        }),
        420,
      ),
    );
  }
  const N = 140,
    pts: number[][] = [],
    air = mode === 'plane',
    d = geoDistance([a.lon, a.lat], [b.lon, b.lat]);
  const gc = geoInterpolate([a.lon, a.lat], [b.lon, b.lat]);
  let last = startX;
  for (let i = 0; i <= N; i++) {
    const [lon, lat] = d < 1e-9 ? [a.lon, a.lat] : gc(i / N);
    let x = px(lon);
    while (x - last > 0.5) x--;
    while (last - x > 0.5) x++;
    last = x;
    pts.push([x, py(lat)]);
  }
  const [ax, ay] = pts[0],
    [bx, by] = pts[N],
    dx = bx - ax,
    dy = by - ay,
    L = Math.hypot(dx, dy);
  if (L > 1e-9) {
    let nx = -dy / L,
      ny = dx / L;
    if (air ? ny > 0 : flip) {
      nx = -nx;
      ny = -ny;
    }
    const amp = L * (air ? 0.13 * Math.max(0, 1 - L * 2.5) : 0.07);
    pts.forEach((p, i) => {
      const t = i / N,
        k = air ? Math.sin(Math.PI * t) : Math.sin(Math.PI * t) * 0.55 + Math.sin(2 * Math.PI * t) * 0.6;
      p[0] += nx * amp * k;
      p[1] += ny * amp * k;
    });
  }
  return measure(pts);
}
function even(p: number[][], n: number) {
  // the same line as n evenly spaced points
  const m = measure(p);
  return Array.from({ length: n + 1 }, (_, i) => {
    const q = along(m, (m.total * i) / n);
    return [q.x, q.y];
  });
}
function measure(pts: number[][]): LegPath {
  const N = pts.length - 1,
    len = [0];
  for (let i = 1; i <= N; i++) len[i] = len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  const xs = pts.map((p) => p[0]),
    ys = pts.map((p) => p[1]);
  return { pts, len, total: len[N], box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
}
export function along(path: LegPath, d: number) {
  const { pts, len, total } = path;
  d = Math.max(0, Math.min(total, d));
  let i = 1,
    hi = len.length - 1;
  while (i < hi) {
    const m = (i + hi) >> 1;
    if (len[m] < d) i = m + 1;
    else hi = m;
  }
  const s = len[i] - len[i - 1] || 1,
    t = (d - len[i - 1]) / s,
    [ax, ay] = pts[i - 1],
    [bx, by] = pts[i];
  return { x: ax + (bx - ax) * t, y: ay + (by - ay) * t, a: Math.atan2(by - ay, bx - ax), i };
}

// Direction of travel, averaged over a short stretch so that bends in a real road do not make the vehicle twitch.
export function heading(path: LegPath, d: number) {
  const w = path.total * 0.012,
    a = along(path, d - w),
    b = along(path, d + w);
  return a.x === b.x && a.y === b.y ? 0 : Math.atan2(b.y - a.y, b.x - a.x);
}
