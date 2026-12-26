// travel-map-video/components/Settings.tsx
'use client';
import { LOOKS } from '@/lib/basemap';
import { MAP_CHOICES, TILES } from '@/lib/tiles';
import type { Plan, Trip } from '@/lib/types';

type Props = {
  trip: Trip;
  plan: Plan;
  musicName: string;
  onChange: (edit: Partial<Trip>, tag?: string) => void;
  onMusic: (file: File | null) => void;
};

const SELECTS = [
  {
    key: 'ratio',
    label: 'Shape',
    options: { '16:9': 'Wide 16:9', '9:16': 'Vertical 9:16', '1:1': 'Square 1:1', '4:5': 'Portrait 4:5' },
  },
  { key: 'camera', label: 'Camera', options: { leg: 'Frame each leg', close: 'Follow closely', all: 'Whole route' } },
  { key: 'units', label: 'Units', options: { km: 'Kilometres', mi: 'Miles' } },
] as const;
const TICKS = [
  ['borders', 'Borders'],
  ['names', 'Place names'],
  ['tint', 'Colour visited'],
  ['hud', 'Distance counter'],
] as const;

export default function Settings({ trip, plan, musicName, onChange, onMusic }: Props) {
  return (
    <>
      <section>
        <h2>Look</h2>
        <div id="looks">
          {MAP_CHOICES.map((k) => {
            const { sea, tints, label } = LOOKS[k];
            const background = `linear-gradient(120deg,${sea} 45%,${tints[0]} 45% 62%,${tints[1]} 62% 80%,${tints[2]} 80%)`;
            return (
              <button key={k} type="button" aria-pressed={trip.look === k} onClick={() => onChange({ look: k })}>
                <i style={{ background, border: '1px solid var(--line)' }} />
                {label}
              </button>
            );
          })}
        </div>
        {TILES[trip.look] && (
          <p className="note">This view loads map images from the internet, so making the video takes longer.</p>
        )}
        <div className="grid">
          {SELECTS.map(({ key, label, options }) => (
            <label key={key}>
              {label}
              <select value={trip[key]} onChange={(e) => onChange({ [key]: e.target.value })}>
                {Object.entries(options).map(([v, text]) => (
                  <option key={v} value={v}>
                    {text}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <label>
            Vehicle size
            <select value={trip.vsize} onChange={(e) => onChange({ vsize: +e.target.value })}>
              <option value={0.7}>Small</option>
              <option value={1}>Medium</option>
              <option value={1.4}>Large</option>
            </select>
          </label>
          <label>
            Route colour
            <input type="color" value={trip.color} onChange={(e) => onChange({ color: e.target.value }, 'color')} />
          </label>
          <label>
            Vehicle colour
            <input type="color" value={trip.vcolor} onChange={(e) => onChange({ vcolor: e.target.value }, 'vcolor')} />
          </label>
        </div>
        <div className="grid" style={{ gap: '0 12px' }}>
          {TICKS.map(([key, label]) => (
            <label key={key} className="tick">
              <input type="checkbox" checked={trip[key]} onChange={(e) => onChange({ [key]: e.target.checked })} />
              {label}
            </label>
          ))}
        </div>
      </section>
      <section>
        <h2>Story</h2>
        <label>
          Title
          <input
            maxLength={60}
            placeholder="No title"
            value={trip.title}
            onChange={(e) => onChange({ title: e.target.value }, 'title')}
          />
        </label>
        <label>
          Subtitle
          <input
            maxLength={80}
            placeholder="Dates or names"
            value={trip.sub}
            onChange={(e) => onChange({ sub: e.target.value }, 'sub')}
          />
        </label>
        <label>
          <span>
            Length: {Math.round(plan.duration)} seconds
            {plan.min > trip.length && ' (the shortest for these stops)'}
          </span>
          <input
            type="range"
            min={8}
            max={120}
            value={trip.length}
            onChange={(e) => onChange({ length: +e.target.value }, 'length')}
            style={{ height: 36, accentColor: 'var(--red)' }}
          />
        </label>
        <div className="row">
          <span className="filebtn">
            <input
              type="file"
              accept="audio/*"
              aria-label="Add music"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onMusic(file);
                e.target.value = '';
              }}
            />
            Add music
          </span>
          <span className="fname note">{musicName || 'Uses a file you have the rights to'}</span>
          {musicName && (
            <button type="button" onClick={() => onMusic(null)}>
              Remove
            </button>
          )}
        </div>
      </section>
    </>
  );
}
