// Airbase scenery: the paving and its markings (airpave.ts), the buildings (airbase.ts), the runway numbers,
// edge/approach lighting, the beacon and working PAPI glide-slope lights.

import * as THREE from 'three';
import { lampPoints } from '../render/night';
import { bakeLamps, FIELD_LAMPS, lampFixtures, lampStrength, type GroundLamp } from '../render/lampLight';
import { darkness, SUN_UNIT } from '../render/fireLights';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { AIRFIELDS, AirfieldDef, activeMap } from './islands';
import { baseGeometry, TOWER } from './airbase';
import { fieldMats, lightBase, paintMat, paveGeometry } from './airpave';
import { digitSheet, signGeometry, numberGeometry } from './airsigns';

import { RUNWAY_Y } from './airfieldMeshes.consts';
export { RUNWAY_Y };
function runwayNumber(heading: number): string {
  const n = Math.round(heading / 10) % 36 || 36;
  return String(n).padStart(2, '0');
}

interface PapiLight {
  mesh: THREE.Mesh;
  angle: number;
  world: THREE.Vector3;
}

export class AirfieldView {
  readonly group = new THREE.Group();
  private papi: PapiLight[] = [];
  /** small parts, too small to see from far off */
  private near: THREE.Object3D[] = [];
  private lights: THREE.Points;
  private beacon: THREE.Mesh;
  /** the light of its lamps on the ground, worked out when the camera first comes near */
  private lampLight: ReturnType<typeof bakeLamps> | null = null;
  private lamps: GroundLamp[] = [];
  private t = Math.random() * 10;
  private orange = new THREE.MeshLambertMaterial({ color: 0xc9682a });

  constructor(readonly f: AirfieldDef) {
    const m = fieldMats(activeMap.id === 'dune');
    const g = this.group;
    g.name = 'airfield-' + f.id;
    g.position.set(f.x, f.elev, f.z);
    g.rotation.y = (-f.heading * Math.PI) / 180;
    const L = f.length;
    const W = f.width;

    // --- paving and paint, the buildings (shared by every base of the team)
    const put = (geo: THREE.BufferGeometry, mat: THREE.Material, cast = false): THREE.Mesh => {
      const q = new THREE.Mesh(geo, mat);
      q.castShadow = cast;
      q.receiveShadow = true;
      g.add(q);
      return q;
    };
    const pave = paveGeometry(L, W);
    put(pave.shoulder, m.shoulder);
    put(pave.concrete, m.concrete);
    put(pave.asphalt, m.asphalt);
    put(pave.black, m.black);
    put(pave.white, m.white);
    put(pave.yellow, m.yellow);
    const base = baseGeometry(f.team === 'red' ? 'red' : 'blue', L);
    put(base.main, m.struct, true);
    put(base.glass, m.glass);
    put(base.lit, m.lit);
    this.near.push(put(base.detail, m.struct, true));
    // the runway's numbers (read from the approach), the boards with the thousands of feet left
    put(numberGeometry(runwayNumber(f.heading), runwayNumber(f.heading + 180), L), paintMat(digitSheet()));
    this.near.push(put(signGeometry(L, W), new THREE.MeshLambertMaterial({ map: digitSheet(true) })));

    // rotating beacon on the tower
    this.beacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 10, 8),
      new THREE.MeshBasicMaterial({ color: f.team === 'blue' ? 0x66aaff : 0xff5544 }),
    );
    this.beacon.position.set(TOWER.x, TOWER.beacon, TOWER.z);
    const bc = new THREE.BufferGeometry();
    bc.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3));
    bc.setAttribute('color', new THREE.Float32BufferAttribute(f.team === 'blue' ? [0.4, 0.66, 1] : [1, 0.33, 0.26], 3));
    this.beacon.add(new THREE.Points(bc, lampPoints({ lens: 0.4, minPx: 1.5, reach: 6 })));
    g.add(this.beacon);

    // --- lighting ---------------------------------------------------------
    const pts: number[] = [];
    const cols: number[] = [];
    const push = (x: number, y: number, z: number, c: [number, number, number], ground = 1) => {
      pts.push(x, y, z);
      cols.push(...c);
      this.lamps.push([x, z, [c[0] * ground, c[1] * ground, c[2] * ground]]);
    };
    for (let a = -L / 2; a <= L / 2; a += 60) {
      push(-W / 2 - 1.5, RUNWAY_Y + 0.4, -a, [1, 0.95, 0.8]);
      push(W / 2 + 1.5, RUNWAY_Y + 0.4, -a, [1, 0.95, 0.8]);
    }
    for (let x = -W / 2; x <= W / 2; x += 3) {
      push(x, RUNWAY_Y + 0.4, L / 2 + 2, [0.2, 1, 0.3], 0.3); // threshold green (near end)
      push(x, RUNWAY_Y + 0.4, -L / 2 - 2, [1, 0.2, 0.15], 0.3); // runway end red (far end)
    }
    // approach lighting (ALSF style) before the near threshold. (Its lamps point up at the pilot: GUESS, a tenth of
    // their light spills on the grass)
    const SPILL = 0.1;
    for (let d = 30; d <= 900; d += 30) {
      push(0, RUNWAY_Y + 1, L / 2 + d, [1, 1, 0.9], SPILL);
      if (d % 150 === 0) for (let x = -15; x <= 15; x += 3) push(x, RUNWAY_Y + 1, L / 2 + d, [1, 1, 0.9], SPILL);
    }
    for (let d = 30; d <= 600; d += 30) push(0, RUNWAY_Y + 1, -L / 2 - d, [1, 1, 0.9], SPILL);
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    lg.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    this.lights = new THREE.Points(
      lg,
      lampPoints({ lens: 0.3, reach: 2.2 }),
    );
    g.add(this.lights);
    // the lamps themselves: a stake with a small glass dome on it
    const fix = lampFixtures(pts, cols, RUNWAY_Y - 0.2);
    g.add(new THREE.Mesh(fix.stakes, new THREE.MeshLambertMaterial({ vertexColors: true })), new THREE.Mesh(fix.domes, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })));

    // PAPI: 4 boxes left of the near threshold, 300 m in
    for (let i = 0; i < 4; i++) {
      // (the lenses, in a housing on two legs)
      const mesh = new THREE.Mesh(papiLens(), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      const across = -W / 2 - 15 - i * 9;
      const along = -L / 2 + 300;
      mesh.position.set(across, RUNWAY_Y + 0.6, -along);
      g.add(mesh);
      put(papiBox(), this.orange).position.copy(mesh.position);
      this.papi.push({ mesh, angle: [3.5, 3.17, 2.83, 2.5][i], world: new THREE.Vector3() });
    }
    g.updateMatrixWorld(true);
    for (const p of this.papi) p.mesh.getWorldPosition(p.world);
  }

  /** hand its lamps' light to the ground's materials, as strong as `k` */
  light(k: number): void {
    this.lampLight ??= bakeLamps(this.lamps, 0.75, 1.5);
    FIELD_LAMPS.lampMap.value = this.lampLight.map;
    FIELD_LAMPS.lampRect.value.copy(this.lampLight.rect);
    FIELD_LAMPS.lampTo.value.copy(this.group.matrixWorld).invert();
    FIELD_LAMPS.lampK.value = k;
  }

  update(dt: number, cam: THREE.Vector3): void {
    const close = Math.hypot(cam.x - this.f.x, cam.z - this.f.z) < 7000;
    for (const q of this.near) q.visible = close;
    this.t += dt;
    const on = Math.sin(this.t * 4) > 0.3;
    this.beacon.visible = on;
    for (const p of this.papi) {
      const dx = cam.x - p.world.x, dz = cam.z - p.world.z;
      const hd = Math.sqrt(dx * dx + dz * dz);
      const ang = (Math.atan2(cam.y - p.world.y, hd) * 180) / Math.PI;
      (p.mesh.material as THREE.MeshBasicMaterial).color.setHex(ang > p.angle ? 0xffffff : 0xff2010);
      // GUESS (by eye): beams this strong are read from miles out, so far off they keep a size the screen can show
      const k = papiSize(hd);
      p.mesh.scale.set(k.w, k.h, 1);
      p.mesh.position.y = RUNWAY_Y + 0.6 + (k.h - 1) * 0.17;
    }
  }
}

/** how much wider and higher a PAPI unit's lenses are drawn `d` metres away (1: their real size) */
export const papiSize = (d: number): { w: number; h: number } => ({ w: Math.min(5, Math.max(1, d / 800)), h: Math.min(18, Math.max(1, d / 220)) });

let lens: THREE.BufferGeometry | null = null;
/** the three lenses of a PAPI unit, facing the approach */
const papiLens = (): THREE.BufferGeometry => (lens ??= mergeGeometries([-0.45, 0, 0.45].map((x) => new THREE.CircleGeometry(0.17, 16).translate(x, 0, 0.5))));
let house: THREE.BufferGeometry | null = null;
const papiBox = (): THREE.BufferGeometry =>
  (house ??= mergeGeometries([new THREE.BoxGeometry(1.5, 0.55, 0.9), new THREE.BoxGeometry(1.6, 0.05, 1.15).translate(0, 0.3, 0.1), ...[-0.55, 0.55].map((x) => new THREE.BoxGeometry(0.1, 0.7, 0.5).translate(x, -0.55, 0))]));

export class AirfieldRenderer {
  readonly views: AirfieldView[] = [];
  private lastT = performance.now();

  constructor(scene: THREE.Scene) {
    for (const f of AIRFIELDS) {
      // carriers are drawn by the carrier renderer
      if (f.carrier) continue;
      const v = new AirfieldView(f);
      scene.add(v.group);
      this.views.push(v);
    }
  }

  update(cam: THREE.Vector3): void {
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.lastT) / 1000);
    this.lastT = now;
    let near: AirfieldView | null = null, nearD = Infinity;
    for (const v of this.views) {
      const dx = cam.x - v.f.x, dz = cam.z - v.f.z;
      const d = Math.sqrt(dx * dx + dz * dz);
      v.group.visible = d < 90000;
      if (d < nearD) {
        nearD = d;
        near = v;
      }
      if (v.group.visible) v.update(dt, cam);
    }
    // (the pools are too small to see from further than this)
    const dark = darkness();
    lightBase(dark, SUN_UNIT);
    const fade = Math.min(1, Math.max(0, (9000 - nearD) / 3000));
    if (near && fade > 0) near.light(lampStrength(dark) * fade);
    else FIELD_LAMPS.lampK.value = 0;
  }
}
