// travel-map-video/hooks/useRoads.ts
'use client';
import { useEffect, useRef, useState } from 'react';
import { PROFILE } from '@/lib/routing';
import { roadKey } from '@/lib/scene';
import type { Road, Roads, Trip } from '@/lib/types';

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Fetches road routes one at a time, at most one a second, to stay polite to a shared routing server. */
export function useRoads(trip: Trip) {
  const [roads, setRoads] = useState<Roads>(() => new Map());
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set());
  const [loading, setLoading] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const tried = useRef(new Set<string>());

  const wanted = trip.roads
    ? trip.stops.slice(0, -1).flatMap((s, i) => {
        const to = trip.stops[i + 1];
        const profile = PROFILE[s.mode];
        return profile ? [{ key: roadKey(s, to), profile, from: s, to }] : [];
      })
    : [];
  const signature = wanted.map((w) => w.key).join('|');

  useEffect(() => {
    let live = true;
    (async () => {
      const todo = wanted.filter((w) => !tried.current.has(w.key));
      if (!todo.length) return;
      setLoading(true);
      for (const [i, w] of todo.entries()) {
        if (i) await pause(1000);
        if (!live) return;
        tried.current.add(w.key);
        try {
          const q = new URLSearchParams({
            from: `${w.from.lon},${w.from.lat}`,
            to: `${w.to.lon},${w.to.lat}`,
            profile: w.profile,
          });
          const res = await fetch(`/api/route?${q}`);
          if (!res.ok) throw Error(String(res.status));
          const road = (await res.json()) as Road;
          setRoads((m) => new Map(m).set(w.key, road));
        } catch {
          setFailed((s) => new Set(s).add(w.key));
        }
      }
      if (live) setLoading(false);
    })();
    return () => {
      live = false;
      setLoading(false);
    };
    // The signature covers everything in `wanted` that matters here.
  }, [signature, attempt]);

  const retry = () => {
    failed.forEach((k) => tried.current.delete(k));
    setFailed(new Set());
    setAttempt((n) => n + 1);
  };
  return { roads, loading, missing: wanted.filter((w) => failed.has(w.key)).length, retry };
}
