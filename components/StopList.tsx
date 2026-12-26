// travel-map-video/components/StopList.tsx
'use client';
import { useState, type ReactNode } from 'react';
import { km } from '@/lib/geo';
import { roadKey } from '@/lib/scene';
import { newStop } from '@/lib/trips';
import type { Mode, Photos, Roads, Stop, Trip } from '@/lib/types';
import { MODES } from '@/lib/vehicles';
import Icon from './Icon';
import PlaceInput from './PlaceInput';

type Props = {
  trip: Trip;
  photos: Photos;
  roads: Roads;
  adding: boolean;
  setAdding: (on: boolean) => void;
  onStops: (edit: (stops: Stop[]) => Stop[]) => void;
  onPhoto: (id: string, file: File | null) => void;
  onRemove: (stop: Stop) => void;
  /** Open the map to move this stop. */
  onMove: (stop: Stop) => void;
  /** Open the map from a search box: to replace a stop, or to add one. */
  onSearchMap: (stop: Stop | undefined, typed: string, startAtMe: boolean) => void;
  /** Show this stop, or the leg after it, in the preview. */
  onShow: (index: number, leg?: boolean) => void;
};

const patch = (stops: Stop[], i: number, p: Partial<Stop>) => stops.map((s, j) => (j === i ? { ...s, ...p } : s));

export default function StopList({
  trip,
  photos,
  roads,
  adding,
  setAdding,
  onStops,
  onPhoto,
  onRemove,
  onMove,
  onSearchMap,
  onShow,
}: Props) {
  const { stops, units } = trip;
  const perKm = units === 'mi' ? 0.621371 : 1;

  const swap = (i: number, d: number) => {
    onStops((all) => {
      const next = all.map((s) => ({ ...s, km: 0 }));
      [next[i], next[i + d]] = [next[i + d], next[i]];
      return next;
    });
    onShow(i + d);
  };

  return (
    <ol id="stops">
      {stops.map((stop, i) => {
        const last = i === stops.length - 1;
        const middle = i > 0 && !last;
        const to = stops[i + 1];
        const auto = to ? ((trip.roads && roads.get(roadKey(stop, to))?.km) || km(stop, to)) * perKm : 0;
        return (
          <li key={stop.id} className={`stop${stop.pass && middle ? ' pass' : ''}`}>
            <div className="body">
              <div className="stop-row">
                <PlaceInput
                  value={stop.name}
                  label={i ? `Stop ${i}` : 'Starting point'}
                  onMap={(typed, me) => onSearchMap(stop, typed, me)}
                  onFocus={() => onShow(i)}
                  onRename={(name) => onStops((all) => patch(all, i, { name }))}
                  onChoose={(p) => {
                    onStops((all) => {
                      const next = patch(all, i, { name: p.n, lon: p.lon, lat: p.lat, km: 0 });
                      return i ? patch(next, i - 1, { km: 0 }) : next;
                    });
                    onShow(i);
                  }}
                />
                <IconButton label={`Delete ${stop.name}`} onClick={() => onRemove(stop)}>
                  <Icon name="trash" />
                </IconButton>
              </div>
              <details className="menu">
                <summary>{photos.has(stop.id) ? 'Options (photo added)' : 'Options'}</summary>
                <div className="more">
                  <IconButton label={`Move ${stop.name} up`} disabled={!i} onClick={() => swap(i, -1)}>
                    <Icon name="up" />
                  </IconButton>
                  <IconButton label={`Move ${stop.name} down`} disabled={last} onClick={() => swap(i, 1)}>
                    <Icon name="down" />
                  </IconButton>
                  <button type="button" onClick={() => onMove(stop)}>
                    Move on map
                  </button>
                  {i > 0 &&
                    !stop.pass &&
                    (photos.has(stop.id) ? (
                      <button type="button" onClick={() => onPhoto(stop.id, null)}>
                        Remove photo
                      </button>
                    ) : (
                      <span className="filebtn">
                        <input
                          type="file"
                          accept="image/*"
                          aria-label={`Photo for ${stop.name}`}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) onPhoto(stop.id, file);
                            onShow(i);
                          }}
                        />
                        Add photo
                      </span>
                    ))}
                  {middle && (
                    <label className="tick">
                      <input
                        type="checkbox"
                        checked={stop.pass}
                        onChange={(e) => onStops((all) => patch(all, i, { pass: e.target.checked }))}
                      />
                      Pass-through
                    </label>
                  )}
                </div>
              </details>
              {to && (
                <div className="leg">
                  <select
                    aria-label={`How you travel from ${stop.name}`}
                    value={stop.mode}
                    onChange={(e) => {
                      onStops((all) => patch(all, i, { mode: e.target.value as Mode }));
                      onShow(i, true);
                    }}
                  >
                    {Object.entries(MODES).map(([mode, label]) => (
                      <option key={mode} value={mode}>
                        {label}
                      </option>
                    ))}
                  </select>
                  <Distance
                    key={`${stop.km}${units}`}
                    label={`Distance from ${stop.name}`}
                    value={stop.km * perKm}
                    auto={auto}
                    units={units}
                    onSave={(v) => onStops((all) => patch(all, i, { km: v / perKm }))}
                  />
                </div>
              )}
            </div>
          </li>
        );
      })}
      {(adding || stops.length < 2) && (
        <li className="stop">
          <div className="body">
            <PlaceInput
              key={stops.length}
              value=""
              label={stops.length ? 'Next destination' : 'Starting city'}
              placeholder={stops.length ? 'Next destination' : 'Starting city'}
              autoFocus={adding}
              onMap={(typed, me) => onSearchMap(undefined, typed, me)}
              onChoose={(p) => {
                onStops((all) => [...all, newStop(p.n, p.lon, p.lat, all.at(-1)?.mode)]);
                setAdding(stops.length < 1);
                onShow(stops.length);
              }}
            />
          </div>
        </li>
      )}
    </ol>
  );
}

function IconButton(p: { label: string; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      className="icon"
      aria-label={p.label}
      title={p.label}
      disabled={p.disabled}
      onClick={p.onClick}
    >
      {p.children}
    </button>
  );
}

const tidy = (v: number) => (v < 10 ? Math.round(v * 10) / 10 : Math.round(v));

type DistanceProps = { label: string; value: number; auto: number; units: string; onSave: (v: number) => void };

function Distance({ label, value, auto, units, onSave }: DistanceProps) {
  const [text, setText] = useState(value ? String(tidy(value)) : '');
  return (
    <div className="km">
      <input
        aria-label={label}
        inputMode="decimal"
        value={text}
        placeholder={auto < 10 ? auto.toFixed(1) : String(Math.round(auto))}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          const n = parseFloat(text.replace(/,/g, ''));
          const next = n > 0 ? n : 0;
          if (!next) setText('');
          if (tidy(next) !== tidy(value)) onSave(next);
        }}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      />
      <span>{units}</span>
    </div>
  );
}
