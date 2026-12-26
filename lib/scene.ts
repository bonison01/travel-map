// travel-map-video/lib/scene.ts
// Turns a trip into a timeline, and draws any single moment of it. Preview and export share this code.
import { drawBase, FONT, LOOKS } from './basemap';
import { along, countryAt, heading, km, legPath, px, py } from './geo';
import { TILES } from './tiles';
import type { Cam, Mode, Photos, Plan, Roads, Segment, Trip } from './types';
import { drawVehicle, planeShadow, carriage, UPRIGHT } from './vehicles';

const mix = (a: number, b: number, t: number) => a + (b - a) * t,
  clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
type Topdown = Exclude<Mode, 'train'>;
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  soft = (t: number) => mix(t, t * t * (3 - 2 * t), 0.85),
  out = (t: number) => 1 - (1 - t) ** 3;
const pop = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2);
const union = (bs: number[][]) => [
  Math.min(...bs.map((b) => b[0])),
  Math.min(...bs.map((b) => b[1])),
  Math.max(...bs.map((b) => b[2])),
  Math.max(...bs.map((b) => b[3])),
];

// Key for a road between two places. Coordinates are part of it, so moving a stop never shows an old road.
export const roadKey = (a: { lon: number; lat: number; mode: string }, b: { lon: number; lat: number }) =>
  `${a.mode}:${a.lon},${a.lat}:${b.lon},${b.lat}`;

export function plan(trip: Trip, photos?: Photos, roads?: Roads): Plan {
  const S = trip.stops,
    legs: Plan['legs'] = [];
  let x = S.length ? px(S[0].lon) : 0;
  const at = S.length ? [{ x, y: py(S[0].lat) }] : [];
  for (let i = 1; i < S.length; i++) {
    const a = S[i - 1],
      b = S[i],
      road = trip.roads ? roads?.get(roadKey(a, b)) : undefined,
      path = legPath(a, b, a.mode, x, !!(i % 2), road?.line);
    x = path.pts.at(-1)![0];
    at.push({ x, y: py(b.lat) });
    const real = km(a, b);
    legs.push({
      path,
      mode: a.mode,
      real,
      km: a.km > 0 ? +a.km : (road?.km ?? real),
      before: 0,
      road: !!road,
      from: a,
      to: b,
    });
  }
  const pauses = S.map((s, i): number => (i === 0 || (s.pass && i < S.length - 1) ? 0 : photos?.has(s.id) ? 2.6 : 1.1));
  const intro = trip.title ? 3.2 : 1.6,
    outro = legs.length ? 3.2 : 1,
    fixed = intro + outro + pauses.reduce((a, b) => a + b, 0);
  const w = legs.map((l) => Math.sqrt(Math.max(l.real, 1))),
    sum = w.reduce((a, b) => a + b, 0) || 1;
  const min = fixed + legs.length * 1.3,
    want = Math.max(trip.length, min),
    spare = want - fixed - legs.length * 1.3;
  const segs: Segment[] = [{ k: 'intro', i: 0, a: 0, b: intro }];
  let t = intro,
    done = 0;
  legs.forEach((l, i) => {
    const d = 1.3 + (spare * w[i]) / sum;
    l.before = done;
    done += l.km;
    segs.push({ k: 'leg', i, a: t, b: (t += d) });
    if (pauses[i + 1]) segs.push({ k: 'hold', i: i + 1, a: t, b: (t += pauses[i + 1]) });
  });
  segs.push({ k: 'outro', i: 0, a: t, b: (t += outro) });
  // first arrival per place, so a round trip does not label its start twice
  const same = at.map((p, i) =>
    at.findIndex((q) => Math.abs(((((p.x - q.x) % 1) + 1.5) % 1) - 0.5) < 1e-5 && Math.abs(p.y - q.y) < 1e-5),
  );
  const arrive = S.map((_, i) => (i ? segs.find((s) => s.k === 'leg' && s.i === i - 1)!.b : 0));
  return {
    trip,
    legs,
    at,
    same,
    arrive,
    segs,
    duration: t,
    min,
    total: done,
    countries: S.map((s) => countryAt(s.lon, s.lat)),
    box: legs.length
      ? union(legs.map((l) => l.path.box))
      : at.length
        ? [x - 0.03, at[0].y - 0.03, x + 0.03, at[0].y + 0.03]
        : [0.05, 0.2, 0.95, 0.75],
    cams: {},
  };
}
export const stopTime = (P: Plan, i: number) =>
  i === 0 ? P.segs[0].b * 0.75 : Math.min(P.duration, P.arrive[i] + 0.7);

function cams(P: Plan, W: number, H: number) {
  const key = W + 'x' + H;
  if (P.cams[key]) return P.cams[key];
  // The least ground a view may show, in km. Drawn maps have nothing to show closer in; photo and street maps do.
  const closest = TILES[P.trip.look] ? 1.5 : 40;
  const m = Math.min(W, H),
    tall = H > W * 1.1;
  const fit = (b: number[], pad: number, top: number, low: number): Cam => {
    const cy = (b[1] + b[3]) / 2,
      cx = (b[0] + b[2]) / 2,
      lat = Math.PI * (1 - 2 * cy),
      worldKm = 40075 / Math.cosh(lat);
    const s = Math.min(
      (W * (1 - 2 * pad)) / Math.max(b[2] - b[0], 1e-9),
      (H * (1 - top - low)) / Math.max(b[3] - b[1], 1e-9),
      (m * worldKm) / closest,
    );
    const S = Math.max(s, W * 0.8);
    return { x: cx, y: cy + ((low - top) * H) / 2 / S, s: S };
  };
  const all = fit(P.box, tall ? 0.15 : 0.14, tall ? 0.14 : 0.15, tall ? 0.38 : 0.29),
    legs = P.legs.map((l) => fit(l.path.box, tall ? 0.17 : 0.18, tall ? 0.2 : 0.2, tall ? 0.25 : 0.24));
  // choose a label side for each stop once, from the whole-route view, so labels never jump
  const sides: number[] = [],
    taken: number[][] = [],
    u = m / 1080,
    c = document.createElement('canvas').getContext('2d')!;
  c.font = `800 ${34 * u}px ${FONT}`;
  P.at.forEach((p, i) => {
    if (P.same[i] !== i || P.trip.stops[i].pass) {
      sides[i] = 0;
      return;
    }
    const x = (p.x - all.x) * all.s + W / 2,
      y = (p.y - all.y) * all.s + H / 2,
      w = c.measureText(P.trip.stops[i].name).width + 40 * u,
      h = 58 * u;
    const opt = [
      [x - w / 2, y - h - 26 * u],
      [x - w / 2, y + 26 * u],
      [x + 26 * u, y - h / 2],
      [x - w - 26 * u, y - h / 2],
    ].map(([a, b]) => [a, b, a + w, b + h]);
    const cost = (r: number[]) =>
      taken.reduce(
        (s, q) =>
          s +
          Math.max(0, Math.min(r[2], q[2]) - Math.max(r[0], q[0])) *
            Math.max(0, Math.min(r[3], q[3]) - Math.max(r[1], q[1])),
        0,
      ) +
      (r[0] < 0 || r[2] > W ? w * h * 0.6 : 0) +
      P.at.reduce((s, q) => {
        const X = (q.x - all.x) * all.s + W / 2,
          Y = (q.y - all.y) * all.s + H / 2;
        return s + (q !== p && X > r[0] && X < r[2] && Y > r[1] && Y < r[3] ? w * h * 0.2 : 0);
      }, 0);
    let k = 0;
    opt.forEach((r, j) => {
      if (cost(r) < cost(opt[k]) - 1) k = j;
    });
    sides[i] = k;
    taken.push(opt[k]);
  });
  return (P.cams[key] = { all, legs, sides });
}
function blend(a: Cam, b: Cam, t: number): Cam {
  // a zoom that keeps its focus steady
  if (t <= 0) return a;
  if (t >= 1) return b;
  const s = Math.exp(mix(Math.log(a.s), Math.log(b.s), t)),
    q = Math.abs(a.s / b.s - 1) < 0.02 ? t : (1 / s - 1 / a.s) / (1 / b.s - 1 / a.s);
  return { x: mix(a.x, b.x, q), y: mix(a.y, b.y, q), s };
}
type Cams = ReturnType<typeof cams>;
function legCam(P: Plan, C: Cams, i: number, u: number): Cam {
  const v = P.trip.camera;
  if (v === 'all' || !P.legs[i]) return C.all;
  const c = C.legs[i],
    p = along(P.legs[i].path, u * P.legs[i].path.total),
    k = v === 'close' ? 1 : 0.38,
    z = v === 'close' ? 2.3 : 1.22;
  return { x: mix(c.x, p.x, k), y: mix(c.y, p.y, k), s: c.s * z };
}
export function viewAt(P: Plan, W: number, H: number, t: number) {
  const C = cams(P, W, H),
    g = P.segs.find((s) => t < s.b) || P.segs.at(-1)!,
    u = clamp((t - g.a) / (g.b - g.a));
  let cam = C.all,
    leg = -1,
    p = 0;
  if (g.k === 'intro') cam = blend(C.all, legCam(P, C, 0, 0), ease(clamp((u - 0.45) / 0.55)));
  if (g.k === 'leg') {
    leg = g.i;
    p = soft(u);
    cam = legCam(P, C, leg, p);
    if (P.trip.stops[leg].pass && leg) {
      const q = clamp((t - g.a) / Math.min(1, (g.b - g.a) * 0.6));
      cam = blend(legCam(P, C, leg - 1, 1), cam, ease(q));
    }
  }
  if (g.k === 'hold') {
    leg = g.i - 1;
    p = 1;
    cam = blend(
      legCam(P, C, leg, 1),
      P.legs[g.i] ? legCam(P, C, g.i, 0) : legCam(P, C, leg, 1),
      ease(clamp((u - 0.3) / 0.7)),
    );
  }
  if (g.k === 'outro') {
    leg = P.legs.length - 1;
    p = 1;
    cam = blend(legCam(P, C, leg, 1), C.all, ease(clamp(u / 0.6)));
  }
  return { cam, seg: g, u, leg, p, C };
}

export function draw(c: CanvasRenderingContext2D, W: number, H: number, P: Plan, t: number, photos?: Photos) {
  const T = P.trip,
    L = LOOKS[T.look],
    m = Math.min(W, H),
    q = m / 1080,
    { cam, seg, u, leg, p, C } = viewAt(P, W, H, t);
  const sx = (x: number) => (x - cam.x) * cam.s + W / 2,
    sy = (y: number) => (y - cam.y) * cam.s + H / 2;
  const seen = new Map<string, number>();
  if (T.tint)
    P.countries.forEach((id, i) => {
      if (!id || T.stops[i].pass) return;
      seen.set(id, Math.max(seen.get(id) || 0, clamp((t - P.arrive[i] + 0.2) / 0.8)));
    });
  drawBase(c, W, H, cam, q, {
    look: T.look,
    color: T.color,
    borders: T.borders,
    names: T.names,
    seen,
    // Leave room around the stops' own labels.
    skip: (x, y) =>
      P.at.some((p, i) => !T.stops[i].pass && Math.abs(sx(p.x) - x) < 150 * q && Math.abs(sy(p.y) - y) < 34 * q),
  });
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  if (!T.stops.length) return;
  /* route */
  const trace = (path: Plan['legs'][number]['path'], d: number) => {
    const e = along(path, d);
    c.beginPath();
    c.moveTo(sx(path.pts[0][0]), sy(path.pts[0][1]));
    for (let i = 1; i < e.i; i++) c.lineTo(sx(path.pts[i][0]), sy(path.pts[i][1]));
    c.lineTo(sx(e.x), sy(e.y));
  };
  c.lineCap = c.lineJoin = 'round';
  P.legs.forEach((l, i) => {
    if (i < leg) return;
    trace(l.path, l.path.total);
    c.setLineDash([1, 15 * q]);
    c.lineWidth = 5 * q;
    c.strokeStyle = L.halo ? '#ffffff' : L.ink;
    c.globalAlpha = L.halo ? 0.85 : 0.4;
    c.stroke();
    c.globalAlpha = 1;
    c.setLineDash([]);
  });
  for (const pass of [0, 1])
    P.legs.forEach((l, i) => {
      if (i > leg || (i === leg && p <= 0)) return;
      trace(l.path, i === leg ? p * l.path.total : l.path.total);
      c.lineWidth = (pass ? 8 : 15) * q;
      c.strokeStyle = pass ? T.color : L.paper;
      if (pass && l.mode === 'plane') c.setLineDash([22 * q, 16 * q]);
      c.stroke();
      c.setLineDash([]);
    });
  /* stops */
  const last = T.stops.length - 1;
  T.stops.forEach((s, i) => {
    if (s.pass && i && i < last) return;
    if (P.same[i] !== i) return;
    const a = P.at[i],
      x = sx(a.x),
      y = sy(a.y),
      k = clamp((t - P.arrive[i]) / 0.4);
    c.beginPath();
    c.arc(x, y, 13 * q * (k ? mix(0.7, 1, pop(k)) : 0.7), 0, 7);
    c.fillStyle = k ? T.color : L.paper;
    c.fill();
    c.lineWidth = 5 * q;
    c.strokeStyle = k ? L.paper : T.color;
    c.stroke();
  });
  /* vehicle */
  if (P.legs.length) {
    const li = Math.max(0, seg.k === 'hold' && u > 0.65 && P.legs[seg.i] ? seg.i : leg),
      l = P.legs[li],
      d = (li === leg ? p : 0) * l.path.total,
      e = { ...along(l.path, d), a: heading(l.path, d) };
    let z = q * 1.15 * T.vsize;
    if (seg.k === 'intro') z *= pop(clamp((u - 0.4) / 0.35));
    if (seg.k === 'outro') z *= 1 - ease(clamp(u / 0.35));
    if (seg.k === 'hold' && P.legs[seg.i] && P.legs[seg.i].mode !== P.legs[seg.i - 1].mode)
      z *= u < 0.65 ? 1 - ease(clamp((u - 0.45) / 0.2)) : pop(clamp((u - 0.65) / 0.3));
    if (z > 0.01) {
      const put = (o: { x: number; y: number; a: number }, k: number, fn: () => void, ox = 0, oy = 0, turn = 1) => {
        c.save();
        c.translate(sx(o.x) + ox, sy(o.y) + oy);
        if (turn) c.rotate(o.a);
        c.scale(k, k);
        fn();
        c.restore();
      };
      const w = seg.k === 'leg' ? t : 0;
      if (l.mode === 'plane') {
        const h = Math.sin(Math.PI * (li === leg ? p : 0)),
          k = z * (1 + 0.35 * h);
        c.fillStyle = '#0a1c2433';
        put(e, k * 0.95, () => planeShadow(c), (6 + 34 * h) * q, (8 + 44 * h) * q);
        put(e, k, () => drawVehicle(c, 'plane', T.vcolor, w));
      } else if (l.mode === 'train') {
        for (const n of [2, 1])
          if (d * cam.s > n * 60 * z)
            put({ ...along(l.path, d - (n * 60 * z) / cam.s), a: heading(l.path, d - (n * 60 * z) / cam.s) }, z, () =>
              carriage(c, T.vcolor, false),
            );
        put(e, z, () => carriage(c, T.vcolor, true));
      } else if (UPRIGHT[l.mode]) {
        const f = Math.cos(e.a) < 0 ? -1 : 1;
        c.fillStyle = '#0a1c2433';
        put(
          e,
          z,
          () => {
            c.beginPath();
            c.ellipse(0, 2, l.mode === 'walk' ? 18 : 44, 7, 0, 0, 7);
            c.fill();
          },
          0,
          0,
          0,
        );
        put(
          e,
          z,
          () => {
            c.scale(f, 1);
            c.translate(0, -40);
            drawVehicle(c, l.mode as Topdown, T.vcolor, w);
          },
          0,
          0,
          0,
        );
      } else {
        c.fillStyle = '#0a1c2433';
        put(
          e,
          z,
          () => {
            c.beginPath();
            c.roundRect(-46, -20, 94, 42, 12);
            c.fill();
          },
          5 * q,
          7 * q,
        );
        put(e, z, () => drawVehicle(c, l.mode as Topdown, T.vcolor, w));
      }
    }
  }
  /* stop labels */
  c.font = `800 ${34 * q}px ${FONT}`;
  T.stops.forEach((s, i) => {
    if ((s.pass && i && i < last) || P.same[i] !== i || !s.name) return;
    const k = i ? clamp((t - P.arrive[i] + 0.1) / 0.4) : clamp((t - 0.3) / 0.4),
      x = sx(P.at[i].x),
      y = sy(P.at[i].y);
    if (k <= 0 || x < -200 * q || x > W + 200 * q || y < -99 * q || y > H + 99 * q) return;
    const w = c.measureText(s.name).width + 36 * q,
      h = 54 * q,
      me = P.same,
      close =
        seg.k === 'hold'
          ? +(me[seg.i] === i)
          : seg.k === 'intro'
            ? i
              ? 0
              : clamp((u - 0.4) / 0.2)
            : seg.k === 'outro'
              ? me[last] === i
                ? 1 - clamp(u / 0.35)
                : 0
              : Math.max(
                  me[leg] === i ? 1 - clamp((p - 0.03) / 0.12) : 0,
                  me[leg + 1] === i ? clamp((p - 0.85) / 0.12) : 0,
                );
    const g = mix(28, 30 + 48 * T.vsize, ease(close)) * q,
      side = C.sides[i],
      tallRide = side === 0 && UPRIGHT[P.legs[Math.max(leg, 0)]?.mode] ? 46 * T.vsize * ease(close) * q : 0;
    const [X, Y] = [
        [x, y - g - tallRide - h / 2],
        [x, y + g + h / 2],
        [x + g + w / 2, y],
        [x - g - w / 2, y],
      ][side],
      z = pop(k);
    c.save();
    c.translate(X, Y);
    c.scale(z, z);
    c.beginPath();
    c.roundRect(-w / 2, -h / 2, w, h, 9 * q);
    c.fillStyle = L.paper;
    c.fill();
    c.fillStyle = L.ink;
    c.fillText(s.name, 0, 3 * q);
    c.restore();
  });
  /* photo */
  if (seg.k === 'hold' && photos?.has(T.stops[seg.i].id)) {
    const im = photos.get(T.stops[seg.i].id)!,
      d = seg.b - seg.a,
      k = pop(clamp((t - seg.a - 0.1) / 0.45)) * (1 - ease(clamp((t - seg.b + 0.45) / 0.4)));
    if (k > 0.01) {
      const max = m * 0.5,
        r = im.width / im.height,
        w = r > 1 ? max : max * r,
        h = r > 1 ? max / r : max,
        b = 14 * q,
        a = P.at[seg.i],
        e = viewAt(P, W, H, seg.a + 0.01).cam,
        ax = (a.x - e.x) * e.s + W / 2,
        ay = (a.y - e.y) * e.s + H / 2;
      const [X, Y] =
        W > H * 1.1 ? [ax > W / 2 ? W * 0.27 : W * 0.73, H * 0.45] : [W / 2, ay > H / 2 ? H * 0.27 : H * 0.66];
      c.save();
      c.translate(X, Y);
      c.rotate((seg.i % 2 ? -1 : 1) * 0.035);
      c.scale(k, k);
      c.fillStyle = '#0a1c2440';
      c.fillRect(-w / 2 - b + 8 * q, -h / 2 - b + 12 * q, w + 2 * b, h + 2 * b);
      c.fillStyle = '#fff';
      c.fillRect(-w / 2 - b, -h / 2 - b, w + 2 * b, h + 2 * b);
      c.drawImage(im, -w / 2, -h / 2, w, h);
      c.restore();
    }
  }
  /* counter */
  const F = T.units === 'mi' ? 0.621371 : 1,
    dist = (v: number) => {
      const n = v * F;
      return (P.total * F < 20 ? n.toFixed(1) : Math.round(n).toLocaleString('en-GB')) + ' ' + T.units;
    },
    pad = 44 * q;
  c.textBaseline = 'alphabetic';
  if (T.hud && P.legs.length) {
    const a = seg.k === 'intro' ? clamp((u - 0.8) / 0.2) : seg.k === 'outro' ? 1 - clamp(u / 0.2) : 1;
    if (a > 0) {
      const l = P.legs[Math.max(leg, 0)],
        [line, from] = named(P, Math.max(leg, 0)),
        big = dist(l.before - from + (leg < 0 ? 0 : p * l.km));
      c.globalAlpha = a;
      c.textAlign = 'left';
      c.font = `600 ${30 * q}px ${FONT}`;
      let z = 30 * q;
      const w1 = c.measureText(line).width;
      c.font = `800 ${64 * q}px ${FONT}`;
      const lim = W - 2 * pad - 56 * q,
        w = Math.min(Math.max(w1, c.measureText(big).width, 230 * q), lim) + 56 * q,
        h = 148 * q,
        y = H - pad - h;
      if (w1 > lim) z *= lim / w1;
      c.beginPath();
      c.roundRect(pad, y, w, h, 12 * q);
      c.fillStyle = L.paper;
      c.fill();
      c.fillStyle = L.ink;
      c.fillText(big, pad + 28 * q, y + 72 * q);
      c.font = `600 ${z}px ${FONT}`;
      c.fillText(line, pad + 28 * q, y + 118 * q);
      c.globalAlpha = 1;
    }
  }
  const credit = [
    TILES[T.look]?.credit,
    P.legs.some((l) => l.road) && T.look !== 'streets' ? '© OpenStreetMap contributors' : '',
  ]
    .filter(Boolean)
    .join('. ');
  if (credit) {
    c.font = `600 ${18 * q}px ${FONT}`;
    c.textAlign = 'right';
    c.globalAlpha = 0.75;
    c.fillStyle = L.paper;
    const w = c.measureText(credit).width;
    c.fillRect(W - w - 24 * q, 0, w + 24 * q, 32 * q);
    c.fillStyle = L.ink;
    c.fillText(credit, W - 12 * q, 22 * q);
    c.globalAlpha = 1;
  }
  /* title and closing bands */
  const band = (k: number, big: string, small: string) => {
    if (k <= 0 || !big) return;
    c.textAlign = 'left';
    let z = 104 * q;
    c.font = `800 ${z}px ${FONT}`;
    const lim = W - 2 * pad - 20 * q;
    let rows = [big];
    if (c.measureText(big).width > lim) {
      const ws = big.split(' ');
      rows = [''];
      for (const w of ws) {
        const n = (rows.at(-1)! + ' ' + w).trim();
        if (c.measureText(n).width > lim && rows.at(-1)) rows.push(w);
        else rows[rows.length - 1] = n;
      }
      const wide = Math.max(...rows.map((r) => c.measureText(r).width));
      if (wide > lim) z *= lim / wide;
    }
    const lh = z * 1.04,
      h = rows.length * lh + (small ? 62 * q : 0) + 76 * q,
      y = H - (H > W * 1.1 ? H * 0.12 : 0) - h * (H > W * 1.1 ? 1 : k);
    c.save();
    if (H > W * 1.1) {
      c.beginPath();
      c.rect(0, y, W * k, h);
      c.clip();
    }
    c.fillStyle = T.color;
    c.fillRect(0, y, W, h);
    c.fillStyle = ink(T.color);
    c.font = `800 ${z}px ${FONT}`;
    rows.forEach((r, i) => c.fillText(r, pad + 10 * q, y + 44 * q + z * 0.8 + i * lh));
    if (small) {
      let s = 40 * q;
      c.font = `600 ${s}px ${FONT}`;
      const w = c.measureText(small).width;
      if (w > lim) c.font = `600 ${(s * lim) / w}px ${FONT}`;
      c.fillText(small, pad + 10 * q, y + h - 38 * q);
    }
    c.restore();
  };
  if (seg.k === 'intro' && T.title) band(out(clamp(t / 0.5)) * (1 - ease(clamp((u - 0.62) / 0.25))), T.title, T.sub);
  if (seg.k === 'outro' && P.legs.length) {
    const n = T.stops.filter((s, i) => P.same[i] === i && !(s.pass && i < last)).length;
    band(out(clamp((u - 0.4) / 0.2)), dist(P.total), [T.title, `${n} stops`].filter(Boolean).join(', '));
  }
}
const ink = (h: string) => {
  const n = parseInt(h.slice(1), 16);
  return (n >> 16) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114 > 160 ? '#10262e' : '#fff';
};
function named(P: Plan, i: number): [string, number] {
  const S = P.trip.stops;
  let a = i,
    b = i + 1;
  while (a > 0 && S[a].pass) a--;
  while (b < S.length - 1 && S[b].pass) b++;
  return [`${S[a].name} to ${S[b].name}`, P.legs[a].before];
}
