// travel-map-video/components/ExportBar.tsx
'use client';
import { useEffect, useRef, useState } from 'react';
import { render, type Rendered } from '@/lib/export';
import { saveFile } from '@/lib/platform';
import type { Photos, Plan } from '@/lib/types';

type Props = {
  plan: Plan;
  photos: Photos;
  music: AudioBuffer | null;
  ready: boolean;
  busy: boolean;
  setBusy: (on: boolean) => void;
  onError: (message: string) => void;
};

export default function ExportBar({ plan, photos, music, ready, busy, setBusy, onError }: Props) {
  const [quality, setQuality] = useState(1080);
  const [fps, setFps] = useState(30);
  const [progress, setProgress] = useState({ done: 0, left: 0 });
  const [video, setVideo] = useState<(Rendered & { url: string }) | null>(null);
  const job = useRef<AbortController | null>(null);

  const create = async () => {
    const abort = new AbortController();
    job.current = abort;
    setProgress({ done: 0, left: 0 });
    setBusy(true);
    const began = performance.now();
    try {
      const made = await render({
        plan,
        photos,
        music,
        short: quality,
        fps,
        signal: abort.signal,
        onProgress: (done) =>
          setProgress({ done, left: ((performance.now() - began) / 1000) * ((1 - done) / Math.max(done, 0.001)) }),
      });
      setVideo({ ...made, url: URL.createObjectURL(made.blob) });
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) {
        console.error(e);
        onError(e instanceof Error && e.message ? e.message : 'The video could not be created. Try 720p.');
      }
    }
    setBusy(false);
  };
  useEffect(() => () => job.current?.abort(), []);

  if (busy)
    return (
      <div className="row">
        <progress max={1} value={progress.done} aria-label="Creating video" />
        <span className="note">
          {Math.floor(progress.done * 100)}%
          {progress.done > 0.05 && progress.done < 1 && `, ${Math.max(1, Math.round(progress.left))} s left`}
        </span>
        <button type="button" onClick={() => job.current?.abort()}>
          Cancel
        </button>
      </div>
    );
  return (
    <div className="row" id="exp">
      <div className="row">
        <select aria-label="Video quality" value={quality} onChange={(e) => setQuality(+e.target.value)}>
          <option value={720}>720p</option>
          <option value={1080}>1080p</option>
          <option value={1440}>1440p</option>
        </select>
        <select aria-label="Frames per second" value={fps} onChange={(e) => setFps(+e.target.value)}>
          <option value={30}>30 fps</option>
          <option value={60}>60 fps</option>
        </select>
      </div>
      <button type="button" className="go" disabled={!ready || !plan.legs.length} onClick={create}>
        Create video
      </button>
      {video && <Finished video={video} title={plan.trip.title} onClose={() => setVideo(null)} />}
    </div>
  );
}

function Finished({
  video,
  title,
  onClose,
}: {
  video: Rendered & { url: string };
  title: string;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
  }, []);
  const [note, setNote] = useState('');
  const close = () => {
    URL.revokeObjectURL(video.url);
    onClose();
  };
  const name = `${(title || 'travel map').replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'travel map'}.${video.ext}`;
  return (
    <dialog ref={dialog} onClose={close}>
      <div>
        <h2>Your video is ready</h2>
        <video src={video.url} controls playsInline loop autoPlay />
        <p className="note">
          {video.W} by {video.H}, {video.ext.toUpperCase()}, {(video.blob.size / 1048576).toFixed(1)} MB.
          {video.silent && ' This browser could not add the music.'}
          {video.gaps && ' Some map images did not load, so parts of the map may look blurred or blank.'}
          {note && ` ${note}.`}
        </p>
        <div className="row">
          <button type="button" className="go" onClick={async () => setNote(await saveFile(video.blob, name))}>
            Save video
          </button>
          <button type="button" onClick={() => dialog.current?.close()}>
            Back to editing
          </button>
        </div>
      </div>
    </dialog>
  );
}
