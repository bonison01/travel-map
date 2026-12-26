// travel-map-video/components/TravelMapApp.tsx
'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRoads } from '@/hooks/useRoads';
import { useTrip } from '@/hooks/useTrip';
import { loadCities } from '@/lib/cities';
import { CAN_LOCATE, ONLINE } from '@/lib/platform';
import { loadDetail, loadFine, loadMap } from '@/lib/geo';
import { plan as makePlan, stopTime } from '@/lib/scene';
import { newStop, PRESETS } from '@/lib/trips';
import type { Photos, Stop } from '@/lib/types';
import ExportBar from './ExportBar';
import Icon from './Icon';
import MapPicker from './MapPicker';
import Player, { type PlayerHandle } from './Player';
import Settings from './Settings';
import StopList from './StopList';

type Show = { stop: number; leg?: boolean } | 'start' | null;

export default function TravelMapApp() {
  const { trip, change, undo, canUndo } = useTrip();
  const { roads, loading: findingRoads, missing, retry } = useRoads(trip);
  const [photos, setPhotos] = useState<Photos>(() => new Map());
  const [music, setMusic] = useState<{ name: string; buffer: AudioBuffer } | null>(null);
  const [mapVersion, setMapVersion] = useState(0);
  const [message, setMessage] = useState('Loading the map');
  const [picker, setPicker] = useState<{ moving?: Stop; name?: string; startAtMe?: boolean } | null>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState<Show>(null);
  const player = useRef<PlayerHandle>(null);
  const ready = mapVersion > 0;

  // mapVersion is here because the plan also works out which countries the stops are in.
  const plan = useMemo(() => makePlan(trip, photos, roads), [trip, photos, roads, mapVersion]);

  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const say = useCallback((text: string, ms = 6000) => {
    clearTimeout(timer.current);
    setMessage(text);
    if (text && ms) timer.current = setTimeout(() => setMessage(''), ms);
  }, []);

  useEffect(() => {
    const more = () => setMapVersion((v) => v + 1);
    const fonts = Promise.race([
      Promise.all(['600', '800'].map((w) => document.fonts.load(`${w} 30px Overpass`))),
      new Promise((r) => setTimeout(r, 3000)),
    ]).catch(() => undefined);
    Promise.all([loadMap(), fonts])
      .then(() => {
        say('');
        more();
        loadCities().then(more, () => say('The city list could not load. You can still use Pick on map.'));
        loadDetail().then(more, () => undefined);
        loadFine().then(more, () => undefined);
      })
      .catch((e) => {
        console.error(e);
        say('The map could not load. Reload the page to try again.', 0);
      });
  }, [say]);

  // Moves the preview once the plan for the latest edit exists.
  useEffect(() => {
    if (!show) return;
    setShow(null);
    const p = player.current;
    if (!p) return;
    if (show === 'start') {
      p.seek(0);
      p.play();
    } else if (!p.isPlaying() && trip.stops[show.stop]) {
      const leg = show.leg && plan.segs.find((s) => s.k === 'leg' && s.i === show.stop);
      p.seek(leg ? (leg.a + leg.b) / 2 : stopTime(plan, show.stop));
    }
  }, [show, plan, trip.stops]);

  const toMap = () => document.getElementById('stage')?.scrollIntoView({ block: 'nearest' });
  const openMap = (options: NonNullable<typeof picker>) => {
    player.current?.pause();
    setPicker(options);
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input,dialog') || busy) return;
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key === 'z') {
        e.preventDefault();
        undo();
      }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [undo, busy]);

  const onStops = (edit: (stops: Stop[]) => Stop[]) => change((t) => ({ stops: edit(t.stops) }));

  const removeStop = (stop: Stop) =>
    onStops((all) => {
      const i = all.findIndex((s) => s.id === stop.id);
      // The leg before it now ends somewhere else, so a typed distance no longer holds.
      return all.map((s, j) => (j === i - 1 ? { ...s, km: 0 } : s)).filter((s) => s.id !== stop.id);
    });

  const onPhoto = async (id: string, file: File | null) => {
    let image: ImageBitmap | null = null;
    if (file) {
      try {
        const raw = await createImageBitmap(file);
        const k = Math.min(1, 1400 / Math.max(raw.width, raw.height));
        image = await createImageBitmap(raw, {
          resizeWidth: Math.round(raw.width * k),
          resizeHeight: Math.round(raw.height * k),
          resizeQuality: 'high',
        });
        raw.close();
      } catch {
        return say('That image could not be read. Try a JPEG or PNG.');
      }
    }
    setPhotos((old) => {
      const next = new Map(old);
      if (image) next.set(id, image);
      else next.delete(id);
      return next;
    });
  };

  const onMusic = async (file: File | null) => {
    if (!file) return setMusic(null);
    const ctx = new AudioContext();
    try {
      setMusic({ name: file.name, buffer: await ctx.decodeAudioData(await file.arrayBuffer()) });
    } catch {
      say('That audio file could not be read. Try an MP3 or WAV.');
    } finally {
      void ctx.close();
    }
  };

  return (
    <div id="app">
      <Player
        ref={player}
        plan={plan}
        photos={photos}
        music={music?.buffer ?? null}
        mapVersion={mapVersion}
        busy={busy}
        message={message}
      >
        <ExportBar
          plan={plan}
          photos={photos}
          music={music?.buffer ?? null}
          ready={ready && !findingRoads}
          busy={busy}
          setBusy={(on) => {
            if (on) {
              player.current?.pause();
              say('');
            }
            setBusy(on);
          }}
          onError={(m) => say(m, 12000)}
        />
      </Player>

      <aside id="panel" inert={busy}>
        <section>
          <div className="row" id="head">
            <h1>Travel map video</h1>
            <button
              type="button"
              className="icon"
              aria-label="Undo"
              title="Undo"
              disabled={!canUndo}
              onClick={() => {
                undo();
                say('');
              }}
            >
              <Icon name="undo" />
            </button>
          </div>
          <div className="row">
            <select
              aria-label="Load an example trip"
              value=""
              onChange={(e) => {
                const preset = PRESETS[e.target.value];
                if (!preset) return;
                change({ sub: '', look: 'atlas', ...preset() });
                setAdding(false);
                setShow('start');
                toMap();
              }}
            >
              <option value="">Example trips</option>
              {Object.keys(PRESETS).map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                player.current?.pause();
                change({ stops: [], title: '', sub: '' });
                setAdding(true);
              }}
            >
              New trip
            </button>
          </div>
        </section>

        <section>
          <h2>Route</h2>
          <StopList
            trip={trip}
            photos={photos}
            roads={roads}
            adding={adding}
            setAdding={setAdding}
            onStops={onStops}
            onPhoto={onPhoto}
            onRemove={(stop) => {
              removeStop(stop);
              say(`Deleted ${stop.name}. Press Undo to bring it back.`);
            }}
            onSearchMap={(moving, name, startAtMe) => openMap({ moving, name, startAtMe })}
            onMove={(stop) => openMap({ moving: stop, name: stop.name })}
            onShow={(stop, leg) => setShow({ stop, leg })}
          />
          <div className="more">
            <button type="button" onClick={() => setAdding(true)}>
              Add stop
            </button>
            <button type="button" onClick={() => openMap({})}>
              Pin on map
            </button>
            {CAN_LOCATE && (
              <button type="button" onClick={() => openMap({ startAtMe: true })}>
                My location
              </button>
            )}
          </div>
          {ONLINE && (
            <label className="tick">
              <input type="checkbox" checked={trip.roads} onChange={(e) => change({ roads: e.target.checked })} />
              Follow real roads
            </label>
          )}
          <p className="note route-status" role="status">
            {!trip.roads && 'Routes are drawn as curves with straight-line distances.'}
            {trip.roads && findingRoads && 'Finding roads.'}
            {trip.roads && !findingRoads && missing > 0 && (
              <>
                {missing === 1 ? 'One leg has' : `${missing} legs have`} no road route, so a curve is shown.
                <button type="button" className="linkish" onClick={retry}>
                  Try again
                </button>
              </>
            )}
            {trip.roads &&
              !findingRoads &&
              !missing &&
              'Road legs use OpenStreetMap roads, so those stop locations are sent to a routing service. Trains, ships and planes stay as curves.'}
          </p>
        </section>

        <Settings trip={trip} plan={plan} musicName={music?.name ?? ''} onChange={change} onMusic={onMusic} />

        <p className="note">
          Your route is remembered in this browser. Photos and music are not, and they are never uploaded.
          {ONLINE && ' Wider search, pins and real roads send place names or coordinates to map services.'}
          <br />
          Map: Natural Earth. Cities: <a href="https://www.geonames.org">GeoNames</a>, CC BY. Roads and wider search: ©{' '}
          <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>.
        </p>
      </aside>

      {picker && (
        <MapPicker
          stops={trip.stops}
          color={trip.color}
          moving={picker.moving}
          name={picker.name}
          onRemove={removeStop}
          onUndo={undo}
          startAtMe={picker.startAtMe}
          onClose={() => setPicker(null)}
          onDone={(p, where) => {
            const { moving } = picker;
            const spot = { name: p.n, lon: p.lon, lat: p.lat };
            if (where === 'move' && moving) {
              const i = trip.stops.findIndex((s) => s.id === moving.id);
              onStops((all) =>
                all.map((s, j) => (j === i ? { ...s, ...spot, km: 0 } : j === i - 1 ? { ...s, km: 0 } : s)),
              );
              setShow({ stop: i });
            } else if (where === 'start') {
              onStops((all) => [newStop(p.n, p.lon, p.lat, all[0]?.mode), ...all]);
              setShow({ stop: 0 });
            } else {
              onStops((all) => [...all, newStop(p.n, p.lon, p.lat, all.at(-1)?.mode)]);
              setShow({ stop: trip.stops.length });
            }
            setAdding(false);
            setPicker(null);
          }}
        />
      )}
    </div>
  );
}
