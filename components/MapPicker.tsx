// travel-map-video/components/MapPicker.tsx
'use client';
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { drawBase, FONT, LOOKS } from '@/lib/basemap';
import { nameFor } from '@/lib/cities';
import { px, py, unproject } from '@/lib/geo';
import { locate, placeAt } from '@/lib/places';
import { CAN_LOCATE, ONLINE } from '@/lib/platform';
import { MAP_CHOICES, onTile, TILES } from '@/lib/tiles';
import type { Cam, LonLat, Look, Place, Stop } from '@/lib/types';
import Icon from './Icon';
import PlaceInput from './PlaceInput';

type Props = {
  stops: Stop[];
  color: string;
  /** The stop being moved. Without it, the picker adds a new one. */
  moving?: Stop;
  /** A name to keep. Without one, the name follows the pin. */
  name?: string;
  onRemove: (stop: Stop) => void;
  onUndo: () => void;
  /** Look for the device's location as soon as the map opens. */
  startAtMe?: boolean;
  onDone: (place: Omit<Place, 'place'>, where: 'start' | 'end' | 'move') => void;
  onClose: () => void;
};

const VIEWS: Look[] = (['streets', 'satellite', 'topo', 'atlas', 'night'] as Look[]).filter((v) =>
  MAP_CHOICES.includes(v),
);
const ZOOM_STEP = 1.8;

export default function MapPicker({
  stops,
  color,
  moving,
  name: given = '',
  onRemove,
  onUndo,
  startAtMe,
  onDone,
  onClose,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const cam = useRef<Cam>({ x: 0.5, y: 0.42, s: 0 });
  const redraw = useRef<() => void>(() => undefined);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<'tap' | 'pan' | 'pin'>('tap');
  const asking = useRef<AbortController | null>(null);
  const [look, setLook] = useState<Look>(VIEWS[0]);
  const [pin, setPin] = useState<LonLat | null>(moving ? { lon: moving.lon, lat: moving.lat } : null);
  const [name, setName] = useState(given);
  const [typed, setTyped] = useState(given !== '');
  // An existing stop that was tapped, and the last one deleted here.
  const [picked, setPicked] = useState<Stop | null>(null);
  const [gone, setGone] = useState('');
  const [note, setNote] = useState('');
  const [locating, setLocating] = useState(false);

  const deepest = 256 * 2 ** (TILES[look] ? Math.min(19, TILES[look].max + 2) : 12);
  const limit = useCallback(
    (c: Cam): Cam => {
      const view = canvas.current;
      const sharp = devicePixelRatio || 1;
      const least = view ? Math.max(view.width, view.height * 0.7) : 256;
      return {
        x: ((c.x % 1) + 1) % 1,
        y: Math.max(0.05, Math.min(0.95, c.y)),
        s: Math.max(least, Math.min(deepest * sharp, c.s)),
      };
    },
    [deepest],
  );

  const goTo = useCallback(
    (at: LonLat, zoom: number) => {
      const sharp = devicePixelRatio || 1;
      // Drawn maps have little to show close in, so stay where neighbouring towns are visible.
      const z = TILES[look] ? zoom : Math.min(zoom, 8.5);
      cam.current = { x: px(at.lon), y: py(at.lat), s: 256 * 2 ** z * sharp };
      redraw.current();
    },
    [look],
  );

  const place = useCallback(
    (at: LonLat, known?: string) => {
      const spot = { lon: +at.lon.toFixed(5), lat: +at.lat.toFixed(5) };
      setPin(spot);
      setPicked(null);
      setGone('');
      setNote('');
      asking.current?.abort();
      if (known) return setName(known);
      if (typed) return;
      setName(nameFor(spot));
      if (!ONLINE) return;
      // Ask for a better name once the pin has settled.
      const ask = new AbortController();
      asking.current = ask;
      setTimeout(() => {
        if (ask.signal.aborted) return;
        placeAt(spot, ask.signal)
          .then((found) => found && !ask.signal.aborted && setName(found.n))
          .catch(() => undefined);
      }, 700);
    },
    [typed],
  );

  const findMe = useCallback(async () => {
    setLocating(true);
    setNote('Finding your location');
    try {
      const at = await locate();
      place(at);
      goTo(at, 14);
      setNote('');
    } catch (e) {
      setNote((e as Error).message);
    }
    setLocating(false);
  }, [goTo, place]);

  // Open on the trip so far, or on the stop being moved.
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    dialog.current?.showModal();
    const view = canvas.current;
    if (!view) return;
    view.focus();
    const sharp = devicePixelRatio || 1;
    if (moving) goTo(moving, 11);
    else if (stops.length === 1) goTo(stops[0], 7);
    else if (stops.length) {
      const xs = stops.map((s) => px(s.lon));
      const ys = stops.map((s) => py(s.lat));
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const s =
        0.7 * sharp * Math.min(view.clientWidth / Math.max(x1 - x0, 1e-4), view.clientHeight / Math.max(y1 - y0, 1e-4));
      cam.current = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, s };
    }
    if (startAtMe) void findMe();
  }, [moving, stops, startAtMe, findMe, goTo]);
  useEffect(() => () => asking.current?.abort(), []);

  // Drawing: only when something has changed.
  useEffect(() => {
    const view = canvas.current;
    const c = view?.getContext('2d', { alpha: false });
    if (!view || !c) return;
    let frame = 0;
    const paint = () => {
      frame = 0;
      const sharp = devicePixelRatio || 1;
      const q = sharp * 0.64;
      const { width: W, height: H } = view;
      const v = (cam.current = limit(cam.current));
      const L = LOOKS[look];
      const at = (p: LonLat) => {
        let x = px(p.lon) - v.x;
        x -= Math.round(x);
        return [x * v.s + W / 2, (py(p.lat) - v.y) * v.s + H / 2] as const;
      };
      const spots = stops.map(at);
      drawBase(c, W, H, v, q, {
        look,
        color,
        borders: true,
        names: true,
        skip: (x, y) => spots.some((p) => Math.hypot(p[0] - x, p[1] - y) < 14 * sharp),
      });
      c.font = `800 ${15 * sharp}px ${FONT}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      const labels: number[][] = [];
      for (const s of stops) {
        if (s.id === moving?.id) continue;
        const [x, y] = at(s);
        c.beginPath();
        c.arc(x, y, (s.id === picked?.id ? 11 : 7) * sharp, 0, 7);
        c.fillStyle = L.paper;
        c.fill();
        c.lineWidth = 4 * sharp;
        c.strokeStyle = color;
        c.stroke();
        const w = c.measureText(s.name).width + 14 * sharp;
        const box = [x - w / 2, y + 13 * sharp, x + w / 2, y + 37 * sharp];
        if (labels.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue;
        labels.push(box);
        c.fillStyle = L.paper;
        c.fillRect(x - w / 2, y + 13 * sharp, w, 24 * sharp);
        c.fillStyle = L.ink;
        c.fillText(s.name, x, y + 26 * sharp);
      }
      if (pin) {
        const [x, y] = at(pin);
        c.save();
        c.translate(x, y);
        c.scale(sharp, sharp);
        c.fillStyle = '#0a1c2440';
        c.beginPath();
        c.ellipse(0, 0, 9, 4, 0, 0, 7);
        c.fill();
        c.beginPath();
        c.moveTo(0, 0);
        c.bezierCurveTo(-5, -14, -17, -20, -17, -32);
        c.arc(0, -32, 17, Math.PI, 0);
        c.bezierCurveTo(17, -20, 5, -14, 0, 0);
        c.fillStyle = color;
        c.fill();
        c.lineWidth = 3;
        c.strokeStyle = '#fff';
        c.stroke();
        c.beginPath();
        c.arc(0, -32, 6, 0, 7);
        c.fillStyle = '#fff';
        c.fill();
        c.restore();
      }
    };
    const ask = () => {
      if (!frame) frame = requestAnimationFrame(paint);
    };
    redraw.current = ask;
    const fit = () => {
      const sharp = devicePixelRatio || 1;
      view.width = Math.round(view.clientWidth * sharp);
      view.height = Math.round(view.clientHeight * sharp);
      ask();
    };
    const ro = new ResizeObserver(fit);
    ro.observe(view);
    const stop = onTile(ask);
    fit();
    return () => {
      ro.disconnect();
      stop();
      cancelAnimationFrame(frame);
    };
  }, [look, pin, picked, color, stops, moving, limit]);

  const zoomBy = useCallback(
    (k: number, x?: number, y?: number) => {
      const view = canvas.current;
      if (!view) return;
      const dx = (x ?? view.width / 2) - view.width / 2;
      const dy = (y ?? view.height / 2) - view.height / 2;
      const a = cam.current;
      const s = limit({ ...a, s: a.s * k }).s;
      // Keep whatever is under the pointer where it is.
      cam.current = limit({ x: a.x + dx / a.s - dx / s, y: a.y + dy / a.s - dy / s, s });
      redraw.current();
    },
    [limit],
  );

  // React's wheel handler cannot stop the page from scrolling, so this one is added by hand.
  useEffect(() => {
    const view = canvas.current;
    if (!view) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = view.getBoundingClientRect();
      const k = Math.exp(-Math.max(-60, Math.min(60, e.deltaMode ? e.deltaY * 20 : e.deltaY)) * 0.006);
      zoomBy(k, ((e.clientX - r.left) / r.width) * view.width, ((e.clientY - r.top) / r.height) * view.height);
    };
    view.addEventListener('wheel', wheel, { passive: false });
    return () => view.removeEventListener('wheel', wheel);
  }, [zoomBy]);

  const spot = (e: PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const k = e.currentTarget.width / r.width;
    return { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k };
  };
  const ground = (p: { x: number; y: number }): LonLat => {
    const view = canvas.current!;
    const { x, y, s } = cam.current;
    const [lon, lat] = unproject(x + (p.x - view.width / 2) / s, y + (p.y - view.height / 2) / s);
    return { lon, lat };
  };
  const down = (e: PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = spot(e);
    fingers.current.set(e.pointerId, p);
    gesture.current = fingers.current.size > 1 ? 'pan' : 'tap';
    if (pin && fingers.current.size === 1) {
      const sharp = devicePixelRatio || 1;
      const { width, height } = e.currentTarget;
      const { x, y, s } = cam.current;
      let dx = px(pin.lon) - x;
      dx -= Math.round(dx);
      const near = Math.hypot(dx * s + width / 2 - p.x, (py(pin.lat) - y) * s + height / 2 - 28 * sharp - p.y);
      if (near < 26 * sharp) gesture.current = 'pin';
    }
  };
  const move = (e: PointerEvent<HTMLCanvasElement>) => {
    const old = fingers.current.get(e.pointerId);
    if (!old) return;
    const p = spot(e);
    const others = [...fingers.current].filter(([id]) => id !== e.pointerId).map(([, v]) => v);
    if (gesture.current === 'tap' && Math.hypot(p.x - old.x, p.y - old.y) < 6 * (devicePixelRatio || 1)) return;
    if (gesture.current === 'tap') gesture.current = 'pan';
    fingers.current.set(e.pointerId, p);
    if (gesture.current === 'pin') {
      const g = ground({ x: p.x, y: p.y + 28 * (devicePixelRatio || 1) });
      setPin({ lon: +g.lon.toFixed(5), lat: +g.lat.toFixed(5) });
      return;
    }
    const share = others.length ? 0.5 : 1;
    const a = cam.current;
    cam.current = limit({ ...a, x: a.x - ((p.x - old.x) * share) / a.s, y: a.y - ((p.y - old.y) * share) / a.s });
    if (others[0]) {
      const [o] = others;
      const k = Math.hypot(p.x - o.x, p.y - o.y) / Math.max(1, Math.hypot(old.x - o.x, old.y - o.y));
      zoomBy(k, (p.x + o.x) / 2, (p.y + o.y) / 2);
    }
    redraw.current();
  };
  const stopAt = (p: { x: number; y: number }) => {
    const view = canvas.current!;
    const { x, y, s } = cam.current;
    let best = 18 * (devicePixelRatio || 1);
    let hit: Stop | undefined;
    for (const stop of stops) {
      let dx = px(stop.lon) - x;
      dx -= Math.round(dx);
      const d = Math.hypot(dx * s + view.width / 2 - p.x, (py(stop.lat) - y) * s + view.height / 2 - p.y);
      if (d < best) {
        best = d;
        hit = stop;
      }
    }
    return hit;
  };
  const up = (e: PointerEvent<HTMLCanvasElement>) => {
    const had = fingers.current.delete(e.pointerId);
    if (!had || e.type === 'pointercancel') return;
    if (gesture.current === 'tap') {
      const p = spot(e);
      const hit = moving ? undefined : stopAt(p);
      if (hit) {
        asking.current?.abort();
        setPicked(hit);
        setPin(null);
        setGone('');
        setNote('');
      } else place(ground(p));
    } else if (gesture.current === 'pin' && pin) place(pin);
    if (fingers.current.size) gesture.current = 'pan';
  };
  const key = (e: KeyboardEvent<HTMLCanvasElement>) => {
    const view = e.currentTarget;
    const step = (view.width * 0.12) / cam.current.s;
    const pan: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    if (pan[e.key]) {
      const [x, y] = pan[e.key];
      cam.current = limit({ ...cam.current, x: cam.current.x + x, y: cam.current.y + y });
      redraw.current();
    } else if (e.key === '+' || e.key === '=') zoomBy(ZOOM_STEP);
    else if (e.key === '-') zoomBy(1 / ZOOM_STEP);
    else if (e.key === 'Enter' || e.key === ' ') place(ground({ x: view.width / 2, y: view.height / 2 }));
    else return;
    e.preventDefault();
  };

  const finish = (where: 'start' | 'end' | 'move') =>
    pin && onDone({ n: name.trim() || nameFor(pin), lon: pin.lon, lat: pin.lat }, where);

  return (
    <dialog
      ref={dialog}
      className="picker"
      aria-label={moving ? `Move ${moving.name}` : 'Pin a place'}
      onClose={onClose}
    >
      <div>
        <div className="picker-top">
          <PlaceInput
            value=""
            label="Search the map"
            placeholder="Search, or tap the map"
            onChoose={(p) => {
              place(p, given ? undefined : p.n);
              goTo(p, 12);
            }}
          />
          <button type="button" className="icon" aria-label="Close map" onClick={() => dialog.current?.close()}>
            <Icon name="remove" />
          </button>
        </div>
        <div className="picker-map">
          <canvas
            ref={canvas}
            tabIndex={0}
            role="application"
            aria-label="Map. Arrow keys move it, plus and minus zoom, Enter places the pin in the middle."
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
            onKeyDown={key}
          />
          <div className="picker-zoom">
            <button type="button" className="icon" aria-label="Zoom in" onClick={() => zoomBy(ZOOM_STEP)}>
              <Icon name="plus" />
            </button>
            <button type="button" className="icon" aria-label="Zoom out" onClick={() => zoomBy(1 / ZOOM_STEP)}>
              <Icon name="minus" />
            </button>
            {CAN_LOCATE && (
              <button
                type="button"
                className="icon"
                aria-label="My location"
                title="My location"
                disabled={locating}
                onClick={findMe}
              >
                <Icon name="locate" />
              </button>
            )}
          </div>
          <select
            className="picker-view"
            aria-label="Map view"
            value={look}
            onChange={(e) => setLook(e.target.value as Look)}
          >
            {VIEWS.map((v) => (
              <option key={v} value={v}>
                {LOOKS[v].label}
              </option>
            ))}
          </select>
          {TILES[look] && <p className="picker-credit">{TILES[look].credit}</p>}
        </div>
        <div className="picker-foot">
          <p className="note" role="status">
            {note ||
              (picked && `${picked.name} is on your route.`) ||
              (gone && `Deleted ${gone}.`) ||
              (pin
                ? `Pinned at ${pin.lat.toFixed(4)}, ${pin.lon.toFixed(4)}. Drag the pin to adjust it.`
                : stops.length && !moving
                  ? 'Tap the map to drop a pin, or tap a stop to delete it.'
                  : 'Tap the map to drop a pin. Drag to move around.')}
          </p>
          {picked ? (
            <div className="picker-actions">
              <button type="button" onClick={() => setPicked(null)}>
                Keep it
              </button>
              <button
                type="button"
                className="go"
                onClick={() => {
                  onRemove(picked);
                  setGone(picked.name);
                  setPicked(null);
                }}
              >
                Delete {picked.name}
              </button>
            </div>
          ) : (
            <div className="picker-actions">
              <input
                aria-label="Name for this place"
                placeholder="Name for this place"
                maxLength={60}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setTyped(e.target.value !== '');
                }}
              />
              {gone && (
                <button
                  type="button"
                  onClick={() => {
                    onUndo();
                    setGone('');
                  }}
                >
                  Undo
                </button>
              )}
              {moving ? (
                <button type="button" className="go" disabled={!pin} onClick={() => finish('move')}>
                  Use this place
                </button>
              ) : (
                <>
                  <button type="button" disabled={!pin} onClick={() => finish('start')}>
                    Start here
                  </button>
                  {stops.length > 0 && (
                    <button type="button" className="go" disabled={!pin} onClick={() => finish('end')}>
                      Add as next stop
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
