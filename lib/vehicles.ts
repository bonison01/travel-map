// travel-map-video/lib/vehicles.ts
// Every vehicle is drawn around 0,0 facing right, about 100 units long.
import type { Mode } from './types';

type C = CanvasRenderingContext2D;
type Painter = (c: C, col: string, t: number) => void;
export const MODES: Record<Mode, string> = {
  plane: 'Plane',
  car: 'Car',
  train: 'Train',
  bus: 'Bus',
  ship: 'Ship',
  motorbike: 'Motorbike',
  bicycle: 'Bicycle',
  walk: 'Walk',
};
export const UPRIGHT: Partial<Record<Mode, 1>> = { motorbike: 1, bicycle: 1, walk: 1 };
export function shade(hex: string, k: number) {
  const n = parseInt(hex.slice(1), 16),
    f = (v: number) => Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k);
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}
const D = '#17272e',
  G = '#26434f',
  W = '#fff';
function kit(c: C) {
  const F = (col: string, fn: (c: C) => void) => {
    c.beginPath();
    fn(c);
    c.fillStyle = col;
    c.fill();
  };
  return {
    F,
    rr: (col: string, x: number, y: number, w: number, h: number, r: number) =>
      F(col, () => c.roundRect(x, y, w, h, r)),
    ln: (col: string, w: number, ...p: [number, number][]) => {
      c.beginPath();
      p.forEach(([x, y], i) => {
        if (i) c.lineTo(x, y);
        else c.moveTo(x, y);
      });
      c.strokeStyle = col;
      c.lineWidth = w;
      c.lineCap = c.lineJoin = 'round';
      c.stroke();
    },
    o: (col: string, x: number, y: number, r: number) => F(col, () => c.arc(x, y, r, 0, 7)),
    ring: (col: string, w: number, x: number, y: number, r: number) => {
      c.beginPath();
      c.arc(x, y, r, 0, 7);
      c.strokeStyle = col;
      c.lineWidth = w;
      c.stroke();
    },
  };
}
const plane = (c: C) => {
  // outline, reused for the ground shadow
  c.moveTo(56, 0);
  c.bezierCurveTo(54, -6, 44, -8, 34, -8);
  c.lineTo(14, -8);
  c.lineTo(-14, -52);
  c.lineTo(-25, -52);
  c.lineTo(-9, -8);
  c.lineTo(-34, -6);
  c.lineTo(-46, -21);
  c.lineTo(-54, -21);
  c.lineTo(-47, 0);
  c.lineTo(-54, 21);
  c.lineTo(-46, 21);
  c.lineTo(-34, 6);
  c.lineTo(-9, 8);
  c.lineTo(-25, 52);
  c.lineTo(-14, 52);
  c.lineTo(14, 8);
  c.lineTo(34, 8);
  c.bezierCurveTo(44, 8, 54, 6, 56, 0);
  c.closePath();
};
export function planeShadow(c: C) {
  c.beginPath();
  plane(c);
  c.fill();
}

export function carriage(c: C, col: string, front: boolean) {
  const { rr, F } = kit(c),
    d = shade(col, -0.3);
  rr(D, -27, -13, 54, 26, 6);
  if (front) {
    F(col, () => {
      c.moveTo(-26, -14);
      c.lineTo(10, -14);
      c.quadraticCurveTo(32, -12, 34, 0);
      c.quadraticCurveTo(32, 12, 10, 14);
      c.lineTo(-26, 14);
      c.closePath();
    });
    F(G, () => {
      c.moveTo(14, -10);
      c.quadraticCurveTo(26, -8, 27, 0);
      c.quadraticCurveTo(26, 8, 14, 10);
      c.quadraticCurveTo(18, 0, 14, -10);
    });
    rr(W, -24, -4, 34, 8, 3);
  } else {
    rr(col, -26, -14, 52, 28, 5);
    rr(W, -22, -4, 44, 8, 3);
  }
  F(d, () => {
    c.rect(-24, 9, front ? 36 : 48, 4);
  });
}
const draw: Record<Exclude<Mode, 'train'>, Painter> = {
  plane(c, col) {
    const { F, rr } = kit(c);
    F(W, plane);
    c.save();
    c.beginPath();
    plane(c);
    c.clip();
    c.fillStyle = '#c9d8de';
    c.fillRect(-60, 2, 120, 60);
    c.fillStyle = col;
    c.fillRect(-60, -60, 26, 120);
    c.beginPath();
    c.moveTo(-14, -60);
    c.lineTo(-40, -60);
    c.lineTo(-22, -38);
    c.lineTo(-4, -38);
    c.moveTo(-14, 60);
    c.lineTo(-40, 60);
    c.lineTo(-22, 38);
    c.lineTo(-4, 38);
    c.fill();
    c.restore();
    rr('#8fa4ad', 2, -29, 15, 8, 4);
    rr('#8fa4ad', 2, 21, 15, 8, 4);
    F(G, () => {
      c.moveTo(42, -5);
      c.quadraticCurveTo(50, -4, 51, 0);
      c.quadraticCurveTo(50, 4, 42, 5);
      c.closePath();
    });
    c.beginPath();
    plane(c);
    c.strokeStyle = D;
    c.lineWidth = 2;
    c.stroke();
  },
  car(c, col) {
    const { rr, F } = kit(c),
      d = shade(col, -0.25),
      l = shade(col, 0.25);
    for (const y of [-25, 17]) for (const x of [-30, 16]) rr(D, x, y, 16, 8, 3);
    rr(col, -44, -22, 88, 44, 14);
    rr(d, -40, 12, 78, 8, 4);
    rr(l, 20, -15, 18, 22, 6);
    F(G, () => {
      c.moveTo(6, -17);
      c.quadraticCurveTo(20, -14, 20, 0);
      c.quadraticCurveTo(20, 14, 6, 17);
      c.lineTo(2, 12);
      c.lineTo(2, -12);
      c.closePath();
    });
    F(G, () => {
      c.moveTo(-26, -15);
      c.lineTo(-20, -11);
      c.lineTo(-20, 11);
      c.lineTo(-26, 15);
      c.quadraticCurveTo(-33, 0, -26, -15);
    });
    rr(l, -20, -14, 22, 28, 5);
    rr('#fff3b0', 38, -17, 6, 9, 3);
    rr('#fff3b0', 38, 8, 6, 9, 3);
    rr('#7d1216', -44, -17, 4, 9, 2);
    rr('#7d1216', -44, 8, 4, 9, 2);
  },
  bus(c, col) {
    const { rr } = kit(c),
      d = shade(col, -0.25);
    for (const y of [-24, 17]) for (const x of [-36, 24]) rr(D, x, y, 15, 7, 3);
    rr(col, -52, -21, 104, 42, 8);
    rr(d, -49, 12, 97, 7, 3);
    rr(G, 40, -16, 8, 32, 3);
    rr(W, -44, -12, 76, 20, 4);
    rr('#c9d8de', -34, -8, 20, 12, 3);
    rr('#c9d8de', 2, -8, 20, 12, 3);
    rr('#fff3b0', 49, -17, 4, 7, 2);
    rr('#fff3b0', 49, 10, 4, 7, 2);
  },
  ship(c, col) {
    const { F, rr, o } = kit(c),
      hull = (k: number) => {
        c.moveTo(60 * k, 0);
        c.quadraticCurveTo(38 * k, -20 * k, 8, -21 * k);
        c.lineTo(-46 * k, -18 * k);
        c.quadraticCurveTo(-54 * k, 0, -46 * k, 18 * k);
        c.lineTo(8, 21 * k);
        c.quadraticCurveTo(38 * k, 20 * k, 60 * k, 0);
      };
    F('#ffffff88', () => {
      c.moveTo(-44, -16);
      c.lineTo(-92, -30);
      c.lineTo(-74, 0);
      c.lineTo(-92, 30);
      c.lineTo(-44, 16);
    });
    F(col, () => hull(1));
    F('#f2ead6', () => hull(0.82));
    rr(W, -34, -11, 48, 22, 4);
    rr('#c9d8de', -34, 4, 48, 7, 3);
    rr(G, 8, -9, 6, 18, 2);
    o(col, -10, 0, 7);
    o(D, -10, 0, 4);
    o(col, -25, 0, 7);
    o(D, -25, 0, 4);
    rr(D, 30, -1.5, 10, 3, 1);
  },
  motorbike(c, col, t) {
    const { o, F, ln } = kit(c);
    rider(c, col, t, 1);
    for (const x of [-30, 31]) {
      o(D, x, 24, 17);
      o('#c9d8de', x, 24, 8);
      o(D, x, 24, 3);
    }
    ln('#8fa4ad', 5, [31, 24], [18, -10], [8, -14]);
    F(col, () => {
      c.moveTo(-40, -2);
      c.lineTo(-6, 2);
      c.quadraticCurveTo(4, -12, 20, -6);
      c.lineTo(16, 12);
      c.lineTo(-6, 22);
      c.lineTo(-26, 12);
      c.closePath();
    });
    ln(D, 6, [-34, -3], [-6, 0]);
    o('#fff3b0', 24, -4, 5);
  },
  bicycle(c, col, t) {
    const { ring, ln, o } = kit(c);
    for (const x of [-29, 29]) {
      ring(D, 5, x, 20, 19);
      for (let i = 0; i < 3; i++) {
        const a = t * 7 + i * 1.05;
        ln(
          '#8fa4ad',
          1.5,
          [x - Math.cos(a) * 17, 20 - Math.sin(a) * 17],
          [x + Math.cos(a) * 17, 20 + Math.sin(a) * 17],
        );
      }
    }
    ln(col, 5, [-29, 20], [-12, -8], [18, -8], [-2, 20], [-29, 20]);
    ln(col, 5, [-12, -8], [-2, 20]);
    ln(col, 5, [29, 20], [16, -16]);
    ln(D, 5, [16, -16], [24, -19]);
    ln(D, 6, [-19, -13], [-6, -13]);
    rider(c, col, t, 0);
  },
  walk(c, col, t) {
    const { ln, o, rr } = kit(c),
      s = Math.sin(t * 7),
      leg = (k: number) => ln(k > 0 ? G : D, 9, [0, 8], [k * s * 10 + 3, 24], [k * s * 19 - 2, 42]);
    leg(-1);
    ln(shade(col, -0.3), 7, [0, -18], [-s * 13, -2], [-s * 13 + 7, 5]);
    rr(shade(col, -0.35), -20, -22, 16, 26, 6);
    rr(col, -9, -24, 19, 34, 8);
    leg(1);
    ln(shade(col, 0.2), 7, [1, -18], [s * 13, -2], [s * 13 + 7, 5]);
    o('#c98d62', 2, -36, 10);
    c.beginPath();
    c.arc(1, -38, 11, Math.PI, 0);
    c.fillStyle = D;
    c.fill();
    rr(D, 2, -40, 16, 4, 2);
  },
};
function rider(c: C, col: string, t: number, moto: number) {
  const { ln, o } = kit(c),
    a = t * 7;
  if (moto) {
    ln(G, 10, [-14, -6], [4, -2], [-2, 16]);
    ln(shade(col, -0.3), 13, [-14, -10], [-4, -34]);
    ln(shade(col, -0.3), 7, [-2, -30], [10, -20], [17, -14]);
    o(col, 2, -46, 12);
    ln(G, 6, [6, -46], [12, -45]);
  } else {
    for (const k of [0, Math.PI]) {
      const x = -2 + Math.cos(a + k) * 8,
        y = 20 + Math.sin(a + k) * 8;
      ln(k ? G : D, 7, [-12, -15], [(x - 12) / 2 + 13, (y - 15) / 2 - 3], [x, y]);
    }
    ln(shade(col, -0.3), 12, [-11, -19], [2, -39]);
    ln(shade(col, -0.3), 6, [3, -36], [12, -26], [22, -20]);
    o('#c98d62', 9, -49, 9);
    c.beginPath();
    c.arc(8, -51, 10, Math.PI, 0);
    c.fillStyle = col;
    c.fill();
  }
}
export const drawVehicle = (c: C, mode: Exclude<Mode, 'train'>, col: string, t: number) => draw[mode](c, col, t);
