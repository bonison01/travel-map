// travel-map-video/hooks/useTrip.ts
'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BASE, PRESETS, readTrip } from '@/lib/trips';
import type { Trip } from '@/lib/types';

const KEY = 'travel-map-video';

function first(): Trip {
  try {
    const kept = readTrip(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
    if (kept) return kept;
  } catch {
    // Storage can be blocked. The example trip works without it.
  }
  return { ...BASE, ...PRESETS['India, north to south']() };
}

/** The trip, with undo. Changes that share a tag within 1.5 s count as one step, so dragging a slider is one undo. */
export function useTrip() {
  const [state, setState] = useState(() => ({ trip: first(), past: [] as Trip[] }));
  const last = useRef({ tag: '', at: 0 });

  const change = useCallback((edit: Partial<Trip> | ((t: Trip) => Partial<Trip>), tag = '') => {
    const now = Date.now();
    const merge = tag !== '' && tag === last.current.tag && now - last.current.at < 1500;
    last.current = { tag, at: now };
    setState(({ trip, past }) => ({
      trip: { ...trip, ...(typeof edit === 'function' ? edit(trip) : edit) },
      past: merge ? past : [...past.slice(-59), trip],
    }));
  }, []);

  const undo = useCallback(() => {
    last.current = { tag: '', at: 0 };
    setState(({ trip, past }) => ({ trip: past.at(-1) ?? trip, past: past.slice(0, -1) }));
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state.trip));
    } catch {
      // Not remembered this time.
    }
  }, [state.trip]);

  return { trip: state.trip, change, undo, canUndo: state.past.length > 0 };
}
