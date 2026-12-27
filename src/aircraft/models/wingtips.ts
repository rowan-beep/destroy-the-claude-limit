// What some jets wear on their wingtips depends on their load: a missile's launch rail when the tip station is loaded, something else when
// it is not. The jet's own file enters how to draw both; visual.ts draws the right one each time it hangs the stores.

import type * as THREE from 'three';
import type { AircraftType } from '../specs';
import type { AirframeVisual } from './visual';

export interface Wingtips {
  /** the two tip stations, left and right (`id` in specs.ts) */
  stations: readonly [number, number];
  /** one wingtip's parts (body frame), with or without a missile there; they are taken off again with `remove`, never disposed: keep the geometry for the next time */
  make(v: AirframeVisual, side: -1 | 1, armed: boolean): THREE.Object3D[];
}

export const WINGTIPS: Partial<Record<AircraftType, Wingtips>> = {};
