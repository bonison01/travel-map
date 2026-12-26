// travel-map-video/lib/places.ts
// Search and naming beyond the built-in town list.
import type { LonLat, Place } from './types';

async function ask(query: Record<string, string>, signal?: AbortSignal): Promise<Place[]> {
  const res = await fetch(`/api/places?${new URLSearchParams(query)}`, { signal });
  if (!res.ok) throw Error(`places: ${res.status}`);
  return res.json();
}
export const searchEverywhere = (q: string) => ask({ q });
export const placeAt = async (at: LonLat, signal?: AbortSignal) =>
  (await ask({ lat: at.lat.toFixed(5), lon: at.lon.toFixed(5) }, signal))[0] ?? null;

/** Where the device is. Rejects with a message that can be shown as it is. */
export const locate = () =>
  new Promise<LonLat>((done, fail) => {
    if (!navigator.geolocation)
      return fail(Error('This browser cannot share your location. Tap the map to place the pin.'));
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => done({ lon: coords.longitude, lat: coords.latitude }),
      (e) =>
        fail(
          Error(
            e.code === e.PERMISSION_DENIED
              ? 'Location is blocked. Allow it in your browser settings for this site, or tap the map.'
              : 'Your location could not be found. Try again, or tap the map.',
          ),
        ),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
    );
  });
