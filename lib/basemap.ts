// travel-map-video/lib/basemap.ts
// The map itself, without the trip: either drawn from Natural Earth data or built from online map tiles.
import { map } from './geo';
import { drawTiles, TILES } from './tiles';
import type { Cam, Look } from './types';

type LookStyle = {
  label: string;
  sea: string;
  ring: string;
  tints: string[];
  line: string;
  ink: string;
  paper: string;
  name: string;
  river: string;
  state: string;
  visit: number;
  wash?: string;
  /** Outline behind place names, for busy backgrounds. */
  halo?: string;
};
export const LOOKS: Record<Look, LookStyle> = {
  atlas: {
    label: 'Atlas',
    sea: '#8fd3e4',
    ring: '#b4e4ef',
    tints: ['#f7e08c', '#f6b9a0', '#bfe09b', '#e6bfe0', '#fbd0a0'],
    line: '#ffffff',
    ink: '#10262e',
    paper: '#ffffff',
    name: '#10262e',
    river: '#6fc0d6',
    state: '#ffffff',
    visit: 0.3,
  },
  terrain: {
    label: 'Terrain',
    sea: '#1f6f8b',
    ring: '#3b93ab',
    tints: ['#7fae62', '#8fb86a', '#a2b96a', '#76a566', '#b3bd78'],
    line: '#e9f0cf',
    ink: '#0d2a35',
    paper: '#ffffff',
    name: '#143018',
    river: '#2f86a3',
    state: '#e9f0cf',
    visit: 0.55,
    wash: '#f3e39a',
  },
  night: {
    label: 'Night',
    sea: '#12222e',
    ring: '#1b3342',
    tints: ['#2f5560', '#345d5f', '#2b4d5c', '#3a6166', '#2e5057'],
    line: '#12222e',
    ink: '#ffffff',
    paper: '#0b161e',
    name: '#cfe6ea',
    river: '#1c3848',
    state: '#12222e',
    visit: 0.36,
  },
  plain: {
    label: 'Plain',
    sea: '#ffffff',
    ring: '#eef1f2',
    tints: ['#d9dfe1', '#d9dfe1', '#d9dfe1', '#d9dfe1', '#d9dfe1'],
    line: '#ffffff',
    ink: '#10262e',
    paper: '#ffffff',
    name: '#5a6c73',
    river: '#f6f8f8',
    state: '#ffffff',
    visit: 0.22,
  },
  antique: {
    label: 'Antique',
    sea: '#cdbf9b',
    ring: '#b9a97f',
    tints: ['#efe3c2', '#e6d3a8', '#dcc9a0', '#ead9b5', '#e0cda9'],
    line: '#8a6f47',
    ink: '#3b2a17',
    paper: '#fbf4e0',
    name: '#4a3520',
    river: '#a8a37f',
    state: '#b39a6d',
    visit: 0.24,
  },
  blueprint: {
    label: 'Blueprint',
    sea: '#123f8c',
    ring: '#1b4c9e',
    tints: ['#1f56ad', '#1f56ad', '#1f56ad', '#1f56ad', '#1f56ad'],
    line: '#a9c8ff',
    ink: '#ffffff',
    paper: '#0b2b63',
    name: '#dbe8ff',
    river: '#5f8fdc',
    state: '#5f8fdc',
    visit: 0.14,
    wash: '#ffffff',
  },
  streets: {
    label: 'Streets',
    sea: '#aad3df',
    ring: '#aad3df',
    tints: ['#f2efe9', '#c8dfa8', '#f7c98b'],
    line: '#ffffff',
    ink: '#10262e',
    paper: '#ffffff',
    name: '#10262e',
    river: '#aad3df',
    state: '#ffffff',
    visit: 0.12,
  },
  satellite: {
    label: 'Satellite',
    sea: '#0c1f38',
    ring: '#0c1f38',
    tints: ['#3f5a35', '#6d6b45', '#2c4a2e'],
    line: '#ffffff',
    ink: '#10262e',
    paper: '#ffffff',
    name: '#ffffff',
    river: '#0c1f38',
    state: '#ffffff',
    visit: 0.12,
    halo: '#0a1a2ab0',
  },
  topo: {
    label: 'Topographic',
    sea: '#97d2e3',
    ring: '#97d2e3',
    tints: ['#a5d18b', '#e6c79a', '#c98f63'],
    line: '#ffffff',
    ink: '#10262e',
    paper: '#ffffff',
    name: '#10262e',
    river: '#97d2e3',
    state: '#ffffff',
    visit: 0.12,
  },
};

export const FONT = 'Overpass,"Segoe UI",system-ui,sans-serif';
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));

export type BaseOptions = {
  look: Look;
  color: string;
  borders: boolean;
  names: boolean;
  /** Visited countries and how far each has filled in, 0..1. */
  seen?: Map<string, number>;
  /** True where a town name would collide with something else. */
  skip?: (x: number, y: number) => boolean;
};

/** Draws the map. `q` is the size of one design unit in pixels (the video is designed 1080 units across its short side). */
export function drawBase(c: CanvasRenderingContext2D, W: number, H: number, cam: Cam, q: number, o: BaseOptions) {
  const L = LOOKS[o.look],
    tiles = TILES[o.look],
    zoom = Math.log2(cam.s / q / 256);
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.fillStyle = L.sea;
  c.fillRect(0, 0, W, H);
  if (tiles) drawTiles(c, tiles, W, H, cam, q);
  if (!map.mid) return;

  const sx = (x: number) => (x - cam.x) * cam.s + W / 2,
    sy = (y: number) => (y - cam.y) * cam.s + H / 2,
    x0 = cam.x - W / 2 / cam.s,
    x1 = cam.x + W / 2 / cam.s,
    y0 = cam.y - H / 2 / cam.s,
    y1 = cam.y + H / 2 / cam.s,
    src = map.fine && zoom > 5.8 ? map.fine : map.mid,
    // Street and topographic tiles already carry borders and names. Close in, the drawn outlines are too coarse to help.
    lines = o.borders && (!tiles || (!tiles.labelled && zoom < 11)),
    names = o.names && !tiles?.labelled;

  /* land */
  for (let k = Math.floor(x0) - 1; k <= Math.ceil(x1); k++) {
    const list = src.polys.filter(
      (p) =>
        p.x1 + k > x0 - 0.01 &&
        p.x0 + k < x1 + 0.01 &&
        p.y1 > y0 - 0.01 &&
        p.y0 < y1 + 0.01 &&
        Math.max(p.x1 - p.x0, p.y1 - p.y0) * cam.s > 0.8,
    );
    if (!list.length) continue;
    c.setTransform(cam.s, 0, 0, cam.s, (k - cam.x) * cam.s + W / 2, H / 2 - cam.y * cam.s);
    c.lineJoin = 'round';
    if (!tiles) {
      c.strokeStyle = L.ring;
      c.lineWidth = (20 * q) / cam.s;
      for (const p of list) c.stroke(p.edge);
    }
    for (const p of list) {
      const fill = o.borders ? L.tints[map.tint[p.id] ?? 0] : L.tints[0];
      if (!tiles) {
        c.fillStyle = fill;
        c.fill(p.p);
      }
      const v = o.seen?.get(p.id);
      if (v) {
        c.globalAlpha = v * L.visit;
        c.fillStyle = L.wash || o.color;
        c.fill(p.p);
        c.globalAlpha = 1;
      }
      if (!tiles && !o.borders) {
        c.strokeStyle = fill;
        c.lineWidth = (1.5 * q) / cam.s;
        c.stroke(p.edge);
      }
    }
    if (lines) {
      c.strokeStyle = L.line;
      c.lineWidth = (2.6 * q) / cam.s;
      for (const p of list) c.stroke(p.edge);
    }
  }

  /* rivers, lakes, state lines */
  if (!tiles || lines)
    for (let k = Math.floor(x0); k <= Math.floor(x1); k++) {
      c.setTransform(cam.s, 0, 0, cam.s, (k - cam.x) * cam.s + W / 2, H / 2 - cam.y * cam.s);
      for (const d of map.detail) {
        const state = d.kind === 's';
        if (state ? !lines : tiles) continue;
        const a = clamp((zoom - (state ? Math.max(5, d.z) : d.z + (d.kind === 'r' ? 0.8 : 0))) * 2);
        if (!a || d.x1 + k < x0 || d.x0 + k > x1 || d.y1 < y0 || d.y0 > y1) continue;
        if (Math.max(d.x1 - d.x0, d.y1 - d.y0) * cam.s < 3 * q) continue;
        c.globalAlpha = a * (state ? 0.6 : 1);
        if (d.kind === 'l') {
          c.fillStyle = L.sea;
          c.fill(d.p);
        } else {
          c.strokeStyle = state ? L.state : L.river;
          c.lineWidth = ((state ? 2 : 3) * q) / cam.s;
          c.stroke(d.p);
        }
      }
      c.globalAlpha = 1;
    }
  c.setTransform(1, 0, 0, 1, 0, 0);
  if (!names) return;

  /* names */
  const write = (text: string, x: number, y: number) => {
    if (L.halo) {
      c.strokeStyle = L.halo;
      c.lineWidth = 5 * q;
      c.strokeText(text, x, y);
    }
    c.fillText(text, x, y);
  };
  c.fillStyle = L.name;
  c.textBaseline = 'middle';
  c.textAlign = 'left';
  for (let k = Math.floor(x0); k <= Math.floor(x1); k++)
    for (const town of map.towns) {
      const a = clamp((zoom - 1.2 - town.z) * 6);
      if (!a) continue;
      const x = sx(town.x + k),
        y = sy(town.y);
      if (x < -200 * q || x > W || y < 0 || y > H || o.skip?.(x, y)) continue;
      c.globalAlpha = a * (L.halo ? 0.9 : 0.62);
      c.beginPath();
      c.arc(x, y, (town.big ? 6 : 4) * q, 0, 7);
      c.fill();
      c.font = `${town.big ? 800 : 600} ${(town.big ? 25 : 21) * q}px ${FONT}`;
      write(town.n, x + 11 * q, y + 2 * q);
    }
  c.textAlign = 'center';
  for (const l of src.labels)
    for (let k = Math.floor(x0) - 1; k <= Math.ceil(x1); k++) {
      const x = sx(l.x + k),
        y = sy(l.y),
        room = l.s * cam.s;
      if (x < -300 * q || x > W + 300 * q || y < 0 || y > H) continue;
      c.font = `600 ${clamp(room / 12, 17 * q, 46 * q)}px ${FONT}`;
      const a = clamp((room * 1.25 - c.measureText(l.name).width) / (60 * q)) * clamp((2200 * q - room) / (500 * q));
      if (a <= 0) continue;
      c.globalAlpha = a * (L.halo ? 0.85 : 0.5);
      write(l.name, x, y);
    }
  c.globalAlpha = 1;
}
