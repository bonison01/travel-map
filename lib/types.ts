// travel-map-video/lib/types.ts
export type Mode = 'plane' | 'car' | 'train' | 'bus' | 'ship' | 'motorbike' | 'bicycle' | 'walk';
export type Look = 'atlas' | 'terrain' | 'night' | 'plain' | 'antique' | 'blueprint' | 'streets' | 'satellite' | 'topo';
export type Ratio = '16:9' | '9:16' | '1:1' | '4:5';
export type LonLat = { lon: number; lat: number };

export type Stop = LonLat & {
  id: string;
  name: string;
  /** How you travel from this stop to the next one. */
  mode: Mode;
  /** Typed distance to the next stop, in km. 0 means work it out. */
  km: number;
  /** Bends the route without a pause or a label. */
  pass: boolean;
};

export type Trip = {
  stops: Stop[];
  title: string;
  sub: string;
  length: number;
  look: Look;
  ratio: Ratio;
  camera: 'leg' | 'close' | 'all';
  color: string;
  vcolor: string;
  vsize: number;
  units: 'km' | 'mi';
  borders: boolean;
  names: boolean;
  tint: boolean;
  hud: boolean;
  /** Follow real roads where a routing service can find one. */
  roads: boolean;
};

export type City = LonLat & { n: string; k: string; c: string; a: string; p: number };
export type Place = LonLat & { n: string; place: string };

export type Road = { km: number; line: [number, number][] };
export type Roads = Map<string, Road>;
export type Photos = Map<string, ImageBitmap>;

/** Web Mercator, 0..1 on each axis. x can run past that range when a route crosses the Pacific. */
export type LegPath = { pts: number[][]; len: number[]; total: number; box: number[] };
/** Centre of the picture and pixels per world width. */
export type Cam = { x: number; y: number; s: number };
export type Segment = { k: 'intro' | 'leg' | 'hold' | 'outro'; i: number; a: number; b: number };
export type Leg = {
  path: LegPath;
  mode: Mode;
  real: number;
  km: number;
  before: number;
  road: boolean;
  from: Stop;
  to: Stop;
};
export type Plan = {
  trip: Trip;
  legs: Leg[];
  at: { x: number; y: number }[];
  same: number[];
  arrive: number[];
  segs: Segment[];
  duration: number;
  /** Shortest length these stops allow, in seconds. */
  min: number;
  total: number;
  countries: (string | undefined)[];
  box: number[];
  cams: Record<string, { all: Cam; legs: Cam[]; sides: number[] }>;
};
