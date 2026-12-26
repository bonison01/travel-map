// travel-map-video/lib/tiles.ts
// Online map images. The preview draws whatever has arrived; the export waits until each frame is complete.
import { ONLINE } from './platform';
import type { Cam, Look } from './types';

export type TileMap = {
  url: string;
  max: number;
  /** Design units across one tile. Larger keeps street names readable in a video. */
  size: number;
  /** The images already show borders and names. */
  labelled: boolean;
  credit: string;
};
export const TILES: Partial<Record<Look, TileMap>> = {
  streets: {
    // Loaded straight from the tile server, as its usage policy prefers.
    url: process.env.NEXT_PUBLIC_STREETS_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    max: 19,
    size: 400,
    labelled: true,
    credit: process.env.NEXT_PUBLIC_STREETS_CREDIT || '© OpenStreetMap contributors',
  },
  satellite: {
    url: '/api/tiles/satellite/{z}/{x}/{y}',
    max: 14,
    size: 300,
    labelled: false,
    credit: 'Sentinel-2 cloudless, s2maps.eu, by EOX (modified Copernicus Sentinel data 2016 and 2017)',
  },
  topo: {
    url: '/api/tiles/topo/{z}/{x}/{y}',
    max: 16,
    size: 400,
    labelled: true,
    credit: '© OpenStreetMap contributors, SRTM, OpenTopoMap (CC BY-SA)',
  },
};
const DRAWN: Look[] = ['atlas', 'terrain', 'night', 'plain', 'antique', 'blueprint'];
export const MAP_CHOICES: Look[] = ONLINE ? [...DRAWN, 'streets', 'satellite', 'topo'] : DRAWN;

type Tile = { image: ImageBitmap | null; failed: boolean; ready: Promise<void> };
type Need = { z: number; x: number; y: number; wrap: number; alpha: number };
const KEEP = 500;
const AT_ONCE = 6;
const cache = new Map<string, Tile>();
const waiting: (() => void)[] = [];
const listeners = new Set<() => void>();
let running = 0;

/** Calls back each time another map image arrives. */
export function onTile(fn: () => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

const keyOf = (m: TileMap, z: number, x: number, y: number) => `${m.url}|${z}/${x}/${y}`;

async function download(url: string) {
  if (running >= AT_ONCE) await new Promise<void>((go) => waiting.push(go));
  running++;
  try {
    for (let attempt = 0; ; attempt++) {
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
        if (!res.ok) throw Error(String(res.status));
        return await createImageBitmap(await res.blob());
      } catch (e) {
        if (attempt >= 2) throw e;
        await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
      }
    }
  } finally {
    running--;
    waiting.shift()?.();
  }
}

function request(m: TileMap, z: number, x: number, y: number): Tile {
  const key = keyOf(m, z, x, y);
  const old = cache.get(key);
  if (old) {
    // Most recently used goes last.
    cache.delete(key);
    cache.set(key, old);
    return old;
  }
  const tile: Tile = { image: null, failed: false, ready: Promise.resolve() };
  const url = m.url.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y));
  tile.ready = download(url).then(
    (image) => {
      tile.image = image;
      listeners.forEach((fn) => fn());
    },
    () => {
      tile.failed = true;
      // Let a later view try again.
      setTimeout(() => cache.get(key) === tile && cache.delete(key), 15_000);
    },
  );
  cache.set(key, tile);
  for (const [k, t] of cache) {
    if (cache.size <= KEEP) break;
    if (t.image) cache.delete(k);
  }
  return tile;
}

/** The images one view needs. Between two zoom levels, both are used so that one can fade into the other. */
function needed(m: TileMap, W: number, H: number, cam: Cam, q: number): Need[] {
  const level = Math.max(1, Math.min(m.max, Math.log2(cam.s / (q * m.size))));
  const base = Math.floor(level);
  // Photos can blend. Two sizes of the same street names on top of each other are unreadable, so labelled maps switch at once.
  const part = level - base;
  const fade = base >= m.max ? 0 : m.labelled ? +(part >= 0.5) : Math.max(0, Math.min(1, (part - 0.4) / 0.2));
  const out: Need[] = [];
  const add = (z: number, alpha: number) => {
    const n = 2 ** z;
    const x0 = Math.floor((cam.x - W / 2 / cam.s) * n);
    const x1 = Math.floor((cam.x + W / 2 / cam.s) * n);
    const y0 = Math.max(0, Math.floor((cam.y - H / 2 / cam.s) * n));
    const y1 = Math.min(n - 1, Math.floor((cam.y + H / 2 / cam.s) * n));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) out.push({ z, y, x: ((x % n) + n) % n, wrap: Math.floor(x / n), alpha });
  };
  if (fade < 1) add(base, 1);
  if (fade > 0) add(base + 1, fade);
  return out;
}

export function drawTiles(c: CanvasRenderingContext2D, m: TileMap, W: number, H: number, cam: Cam, q: number) {
  c.imageSmoothingQuality = 'high';
  for (const t of needed(m, W, H, cam, q)) {
    const n = 2 ** t.z;
    // Whole pixels, so that neighbours meet without a seam.
    const left = Math.round((t.x / n + t.wrap - cam.x) * cam.s + W / 2);
    const right = Math.round(((t.x + 1) / n + t.wrap - cam.x) * cam.s + W / 2);
    const top = Math.round((t.y / n - cam.y) * cam.s + H / 2);
    const bottom = Math.round(((t.y + 1) / n - cam.y) * cam.s + H / 2);
    const { image } = request(m, t.z, t.x, t.y);
    c.globalAlpha = t.alpha;
    if (image) c.drawImage(image, left, top, right - left, bottom - top);
    else if (t.alpha === 1)
      // Not here yet: enlarge the matching corner of a wider image.
      for (let up = 1; up <= 5 && t.z - up >= 1; up++) {
        const wide = cache.get(keyOf(m, t.z - up, t.x >> up, t.y >> up))?.image;
        if (!wide) continue;
        const part = wide.width / 2 ** up;
        const sx = (t.x % 2 ** up) * part;
        const sy = (t.y % 2 ** up) * part;
        c.drawImage(wide, sx, sy, part, part, left, top, right - left, bottom - top);
        break;
      }
  }
  c.globalAlpha = 1;
}

/** Waits for every image in a view. False if any could not be loaded. */
export async function loadTiles(m: TileMap, W: number, H: number, cam: Cam, q: number) {
  const tiles = needed(m, W, H, cam, q).map((t) => request(m, t.z, t.x, t.y));
  if (tiles.some((t) => !t.image && !t.failed)) await Promise.all(tiles.map((t) => t.ready));
  return tiles.every((t) => t.image);
}
