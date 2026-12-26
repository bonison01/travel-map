// travel-map-video/components/PlaceInput.tsx
'use client';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { citiesReady, findPlaces } from '@/lib/cities';
import { searchEverywhere } from '@/lib/places';
import { CAN_LOCATE, ONLINE } from '@/lib/platform';
import type { Place } from '@/lib/types';

type Props = {
  value: string;
  label: string;
  placeholder?: string;
  autoFocus?: boolean;
  onChoose: (place: Place) => void;
  /** Typed text that was not picked from the list, used to relabel a stop. */
  onRename?: (name: string) => void;
  /** Adds "Choose on the map" to the list. Gets the typed text if it differs from the current value. */
  onMap?: (typed: string, startAtMe: boolean) => void;
  onFocus?: () => void;
};
type Option = { key: string; text: string; hint?: string; action?: boolean; run: () => void };

export default function PlaceInput({
  value,
  label,
  placeholder,
  autoFocus,
  onChoose,
  onRename,
  onMap,
  onFocus,
}: Props) {
  const [text, setText] = useState(value);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Place[]>([]);
  const [active, setActive] = useState(-1);
  // Results from the wider search, which only runs when asked for.
  const [wide, setWide] = useState<'no' | 'busy' | 'done' | 'failed'>('no');
  const latest = useRef(value);
  const leaving = useRef(false);
  const listId = useId();

  useEffect(() => setText(value), [value]);

  const query = text.trim();
  const searching = open && query !== '' && text !== value;

  const close = () => {
    setOpen(false);
    setItems([]);
    setWide('no');
    setActive(-1);
  };
  const choose = (place: Place) => {
    close();
    setText(onRename ? place.n : '');
    onChoose(place);
  };
  const type = (next: string) => {
    const found = next.trim() ? findPlaces(next) : [];
    latest.current = next;
    setText(next);
    setItems(found);
    setWide('no');
    setOpen(true);
    setActive(next.trim() ? 0 : -1);
  };
  const widen = async () => {
    const asked = text;
    latest.current = asked;
    setWide('busy');
    try {
      const found = await searchEverywhere(asked.trim());
      if (latest.current !== asked) return;
      setItems(found);
      setActive(0);
      setWide('done');
    } catch {
      if (latest.current === asked) setWide('failed');
    }
  };
  const toMap = (startAtMe: boolean) => {
    // The map takes over from here, so losing focus must not save half-typed text as a name.
    leaving.current = true;
    const typed = query !== value ? query : '';
    close();
    setText(value);
    onMap?.(typed, startAtMe);
  };

  const options: Option[] = items.map((p) => ({
    key: `${p.n}${p.lon},${p.lat}`,
    text: p.n,
    hint: p.place,
    run: () => choose(p),
  }));
  if (ONLINE && searching && wide === 'no' && query.length > 2)
    options.push({ key: 'wide', text: `Search more places for “${query}”`, action: true, run: () => void widen() });
  if (onMap) {
    options.push({ key: 'map', text: 'Choose on the map', action: true, run: () => toMap(false) });
    if (CAN_LOCATE) options.push({ key: 'me', text: 'Use my location', action: true, run: () => toMap(true) });
  }
  const status = !searching
    ? ''
    : wide === 'busy'
      ? 'Searching'
      : wide === 'failed'
        ? 'The wider search is not answering. Try again in a moment.'
        : items.length
          ? ''
          : !citiesReady()
            ? 'City list is still loading.'
            : wide === 'done'
              ? 'No match. Try a nearby town or coordinates.'
              : 'Not in the built-in list.';
  const shown = open && (options.length > 0 || status !== '');

  const leave = () => {
    close();
    if (leaving.current) {
      leaving.current = false;
      return;
    }
    if (!onRename) return;
    if (query && query !== value) onRename(query);
    else setText(value);
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setOpen(true);
      const n = options.length;
      if (n) setActive((i) => (e.key === 'ArrowDown' ? (i + 1) % n : (Math.max(i, 0) - 1 + n) % n));
    } else if (e.key === 'Enter' && shown && options[active]) {
      e.preventDefault();
      options[active].run();
    } else if (e.key === 'Escape' && shown) {
      // Close the list only, not a dialog around it.
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  };

  return (
    <div style={{ position: 'relative' }}>
      <input
        role="combobox"
        aria-label={label}
        aria-expanded={shown}
        aria-controls={listId}
        aria-activedescendant={shown && active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        maxLength={60}
        value={text}
        placeholder={placeholder}
        autoFocus={autoFocus}
        onChange={(e) => type(e.target.value)}
        onKeyDown={key}
        onFocus={() => {
          leaving.current = false;
          setOpen(true);
          onFocus?.();
        }}
        onBlur={leave}
      />
      {shown && (
        <div className="list" role="listbox" id={listId}>
          {status && (
            <p className="note" style={{ padding: '10px 12px' }}>
              {status}
            </p>
          )}
          {options.map((o, i) => (
            <button
              key={o.key}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              type="button"
              tabIndex={-1}
              className={`${i === active ? 'on' : ''}${o.action ? ' action' : ''}`}
              onPointerDown={(e) => e.preventDefault()}
              onClick={o.run}
            >
              <b>{o.text}</b>
              {o.hint && <small>{o.hint}</small>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
