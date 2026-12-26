// travel-map-video/lib/export.ts
// Renders every frame in order and encodes it in the browser, so slow computers still give smooth video.
import {
  Output,
  Mp4OutputFormat,
  WebMOutputFormat,
  BufferTarget,
  CanvasSource,
  AudioBufferSource,
  canEncodeVideo,
  canEncodeAudio,
} from 'mediabunny';
import { draw, viewAt } from './scene';
import { loadTiles, TILES } from './tiles';
import type { Photos, Plan, Ratio } from './types';

export const SIZES: Record<Ratio, [number, number]> = {
  '16:9': [16, 9],
  '9:16': [9, 16],
  '1:1': [1, 1],
  '4:5': [4, 5],
};
export function dims(ratio: Ratio, short: number) {
  const [a, b] = SIZES[ratio],
    k = short / Math.min(a, b);
  return [a * k, b * k].map((v) => Math.round(v / 2) * 2);
}

async function pickCodec(width: number, height: number, bitrate: number) {
  if (typeof VideoEncoder === 'undefined') return null;
  for (const [codec, ext] of [
    ['avc', 'mp4'],
    ['vp9', 'webm'],
    ['vp8', 'webm'],
    ['av1', 'mp4'],
  ] as const)
    if (await canEncodeVideo(codec, { width, height, bitrate })) return { codec, ext };
  return null;
}
async function fitAudio(buf: AudioBuffer, seconds: number) {
  // trims to the video, loops short tracks, fades the end
  const rate = 48000,
    ctx = new OfflineAudioContext(2, Math.ceil(seconds * rate), rate),
    s = ctx.createBufferSource(),
    g = ctx.createGain();
  s.buffer = buf;
  s.loop = true;
  g.gain.setValueAtTime(1, Math.max(0, seconds - 2));
  g.gain.linearRampToValueAtTime(0, seconds);
  s.connect(g).connect(ctx.destination);
  s.start();
  return ctx.startRendering();
}
export type Rendered = { blob: Blob; ext: 'mp4' | 'webm'; W: number; H: number; silent: boolean; gaps: boolean };
type Job = {
  plan: Plan;
  photos: Photos;
  music: AudioBuffer | null;
  short: number;
  fps: number;
  signal: AbortSignal;
  onProgress: (v: number) => void;
};
export async function render({ plan, photos, music, short, fps, signal, onProgress }: Job): Promise<Rendered> {
  const [W, H] = dims(plan.trip.ratio, short),
    bitrate = Math.round(W * H * fps * 0.22),
    pick = await pickCodec(W, H, bitrate);
  if (!pick)
    throw Error(
      'This browser cannot create video at this size. Try 720p, or open the page in a current version of Chrome, Edge or Safari.',
    );
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d', { alpha: false })!;
  const output = new Output({
    format: pick.ext === 'mp4' ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(),
    target: new BufferTarget(),
  });
  const video = new CanvasSource(canvas, { codec: pick.codec, bitrate, keyFrameInterval: 2 });
  output.addVideoTrack(video, { frameRate: fps });
  let audio: AudioBufferSource | null = null,
    silent = false;
  if (music) {
    const opts = { numberOfChannels: 2, sampleRate: 48000, bitrate: 192000 };
    let codec: 'aac' | 'opus' | null = null;
    for (const k of pick.ext === 'mp4' ? (['aac', 'opus'] as const) : (['opus'] as const))
      if (!codec && (await canEncodeAudio(k, opts))) codec = k;
    if (codec) {
      audio = new AudioBufferSource({ codec, bitrate: 192000 });
      output.addAudioTrack(audio);
    } else silent = true;
  }
  await output.start();
  if (audio) {
    await audio.add(await fitAudio(music!, plan.duration));
    audio.close();
  }
  const tiles = TILES[plan.trip.look];
  let gaps = false;
  const N = Math.round(plan.duration * fps);
  let breath = performance.now();
  try {
    for (let i = 0; i < N; i++) {
      if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
      if (tiles && !(await loadTiles(tiles, W, H, viewAt(plan, W, H, i / fps).cam, Math.min(W, H) / 1080))) gaps = true;
      draw(c, W, H, plan, i / fps, photos);
      await video.add(i / fps, 1 / fps);
      if (performance.now() - breath > 60) {
        onProgress(i / N);
        await new Promise<void>((r) => {
          const m = new MessageChannel();
          m.port1.onmessage = () => {
            m.port1.close();
            r();
          };
          m.port2.postMessage(0);
        });
        breath = performance.now();
      }
    }
    onProgress(1);
    await output.finalize();
  } catch (e) {
    await output.cancel().catch(() => {});
    throw e;
  }
  return { blob: new Blob([output.target.buffer!], { type: 'video/' + pick.ext }), ext: pick.ext, W, H, silent, gaps };
}
