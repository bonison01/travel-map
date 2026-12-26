// travel-map-video/components/Player.tsx
'use client';
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react';
import { SIZES } from '@/lib/export';
import { draw } from '@/lib/scene';
import { onTile } from '@/lib/tiles';
import type { Photos, Plan } from '@/lib/types';
import Icon from './Icon';

export type PlayerHandle = { seek: (t: number) => void; play: () => void; pause: () => void; isPlaying: () => boolean };

type Props = {
  ref: Ref<PlayerHandle>;
  plan: Plan;
  photos: Photos;
  music: AudioBuffer | null;
  /** Goes up each time more map data has arrived. */
  mapVersion: number;
  /** True while a video is being made: the preview stands still. */
  busy: boolean;
  message: string;
  children: ReactNode;
};

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export default function Player({ ref, plan, photos, music, mapVersion, busy, message, children }: Props) {
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scrub = useRef<HTMLInputElement>(null);
  const time = useRef<HTMLSpanElement>(null);
  const audio = useRef<{ ctx: AudioContext; node: AudioBufferSourceNode } | null>(null);
  // Position lives outside React state: it changes every frame and only the canvas and slider need it.
  const live = useRef({
    t: plan.legs.length ? plan.segs[1].a + (plan.segs[1].b - plan.segs[1].a) * 0.6 : 0,
    dirty: true,
  });
  const [playing, setPlaying] = useState(false);
  const [soundFrom, setSoundFrom] = useState(0);
  const [w, h] = SIZES[plan.trip.ratio];

  const show = useCallback(() => {
    const { t } = live.current;
    live.current.dirty = true;
    if (scrub.current) scrub.current.value = String(t);
    if (time.current) time.current.textContent = `${clock(t)} / ${clock(plan.duration)}`;
  }, [plan.duration]);

  const seek = useCallback(
    (t: number) => {
      live.current.t = Math.max(0, Math.min(plan.duration, t));
      setSoundFrom(live.current.t);
      show();
    },
    [plan.duration, show],
  );
  const play = useCallback(() => {
    if (!plan.legs.length) return;
    if (live.current.t >= plan.duration - 0.05) live.current.t = 0;
    setSoundFrom(live.current.t);
    setPlaying(true);
  }, [plan]);
  const pause = useCallback(() => setPlaying(false), []);
  useImperativeHandle(ref, () => ({ seek, play, pause, isPlaying: () => playing }), [seek, play, pause, playing]);

  // Redraw whenever the picture would change.
  useEffect(() => {
    live.current.t = Math.min(live.current.t, plan.duration);
    show();
  }, [plan, photos, mapVersion, busy, show]);

  // Online map images arrive after the picture is first drawn.
  useEffect(() => onTile(() => void (live.current.dirty = true)), []);

  // Fit the canvas to the space available.
  useEffect(() => {
    const box = frame.current;
    const view = canvas.current;
    if (!box || !view) return;
    const fit = () => {
      const k = Math.min(box.clientWidth / w, box.clientHeight / h);
      if (k <= 0) return;
      const sharp = Math.min(devicePixelRatio || 1, 1.5);
      view.style.width = `${w * k}px`;
      view.style.height = `${h * k}px`;
      view.width = Math.round(w * k * sharp);
      view.height = Math.round(h * k * sharp);
      live.current.dirty = true;
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(box);
    return () => ro.disconnect();
  }, [w, h]);

  // The draw loop.
  useEffect(() => {
    const view = canvas.current;
    const ctx = view?.getContext('2d', { alpha: false });
    if (!view || !ctx || busy) return;
    let id = 0;
    let before = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - before) / 1000);
      before = now;
      if (playing) {
        live.current.t = Math.min(plan.duration, live.current.t + dt);
        show();
        if (live.current.t >= plan.duration) setPlaying(false);
      }
      if (live.current.dirty) {
        live.current.dirty = false;
        draw(ctx, view.width, view.height, plan, live.current.t, photos);
      }
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [plan, photos, playing, busy, show]);

  // Music follows the preview.
  useEffect(() => {
    if (!playing || !music || busy) return;
    const ctx = audio.current?.ctx ?? new AudioContext();
    const node = ctx.createBufferSource();
    node.buffer = music;
    node.loop = true;
    node.connect(ctx.destination);
    void ctx.resume();
    node.start(0, soundFrom % music.duration);
    audio.current = { ctx, node };
    return () => node.stop();
  }, [playing, music, busy, soundFrom]);

  // Space plays and pauses, unless a control has focus.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== ' ' || busy || (e.target as HTMLElement).closest('input,select,button,summary,dialog,a')) return;
      e.preventDefault();
      if (playing) pause();
      else play();
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [busy, playing, play, pause]);

  return (
    <main id="stage" className={h > w ? 'tall' : ''}>
      <div id="frame" ref={frame}>
        <canvas id="view" ref={canvas} aria-label="Video preview" onClick={busy ? undefined : playing ? pause : play} />
        <p id="msg" role="status">
          {message}
        </p>
      </div>
      <div id="bar">
        <div className="row">
          <button
            type="button"
            className="icon"
            aria-label={playing ? 'Pause' : 'Play'}
            disabled={busy}
            onClick={playing ? pause : play}
          >
            <Icon name={playing ? 'pause' : 'play'} />
          </button>
          <input
            id="scrub"
            ref={scrub}
            type="range"
            min={0}
            max={plan.duration}
            step={0.001}
            defaultValue={live.current.t}
            disabled={busy}
            aria-label="Position in video"
            onChange={(e) => seek(+e.target.value)}
          />
          <span id="time" ref={time} />
        </div>
        {children}
      </div>
    </main>
  );
}
