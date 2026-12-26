// travel-map-video/lib/routing.ts
import type { Mode } from './types';

export type Profile = 'car' | 'bike' | 'foot';

/** Which routing profile fits a mode. Trains, ships and planes have none, so they keep the drawn curve. */
export const PROFILE: Partial<Record<Mode, Profile>> = {
  car: 'car',
  bus: 'car',
  motorbike: 'car',
  bicycle: 'bike',
  walk: 'foot',
};
