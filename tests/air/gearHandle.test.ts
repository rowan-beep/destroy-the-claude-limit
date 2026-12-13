// The landing gear handle on the instrument panel (src/aircraft/models/cockpit.ts, `gear` in cockpitLayouts.ts): it
// used to stand at the panel's lower left corner on every jet, on top of whatever was there -- the F-15EX's standby
// display, the Su-57's warning panel. Every cockpit is built in Node and looked at from the pilot's eye.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import type { AircraftType } from '../../src/aircraft/specs';

// a stand-in canvas: the cockpits paint textures these checks never look at
const noop = (): unknown =>
  new Proxy(function () {}, { get: (_t, k) => (k === 'width' || k === 'height' ? 64 : k === 'data' ? new Uint8ClampedArray(64 * 64 * 4) : noop()), apply: () => noop() });
(globalThis as Record<string, unknown>).document ??= {
  createElement: () => ({ width: 64, height: 64, style: {}, getContext: () => noop(), toDataURL: () => '' }),
};

interface Rect { px: number; py: number; w: number; h: number }
/** the cockpit's private parts these checks look at */
interface Parts {
  gearLever: THREE.Group;
  gearGreens: { mesh: THREE.Mesh }[];
  controls: { px: number; py: number; label: string }[];
  panelTop: THREE.Vector3;
  nOut: THREE.Vector3;
  panelKeep(): Rect[];
  kneeNotch(): number;
}

async function cockpits() {
  const { AirframeVisual } = await import('../../src/aircraft/models/visual');
  // (every jet: Santa's sleigh has no cockpit interior)
  const { JET_TYPES: AIRCRAFT_TYPES, SPECS } = await import('../../src/aircraft/specs');
  const { GEAR_PLATE } = await import('../../src/aircraft/models/cockpitLayouts');
  const build: Record<AircraftType, (v: InstanceType<typeof AirframeVisual>) => void> = {
    F15EX: (await import('../../src/aircraft/models/f15ex')).buildF15EX,
    FA18EF: (await import('../../src/aircraft/models/fa18')).buildFA18,
    F16C: (await import('../../src/aircraft/models/f16')).buildF16,
    TYPHOON: (await import('../../src/aircraft/models/typhoon')).buildTyphoon,
    SU35: (await import('../../src/aircraft/models/su35')).buildSu35,
    RAFALE: (await import('../../src/aircraft/models/rafale')).buildRafale,
    F22: (await import('../../src/aircraft/models/f22')).buildF22,
    MIG31: (await import('../../src/aircraft/models/mig31')).buildMig31,
    SR71: (await import('../../src/aircraft/models/sr71')).buildSr71,
    X15: (await import('../../src/aircraft/models/x15')).buildX15,
    SU57: (await import('../../src/aircraft/models/su57')).buildSu57,
    GRIPEN: (await import('../../src/aircraft/models/gripen')).buildGripen,
    J20: (await import('../../src/aircraft/models/j20')).buildJ20,
    F35A: (await import('../../src/aircraft/models/f35a')).buildF35A,
  };
  return AIRCRAFT_TYPES.map((type) => {
    const v = new AirframeVisual({ type, spec: SPECS[type], callsign: 'T', stations: [], team: 'blue' } as never);
    build[type](v);
    const c = v.getCockpit();
    return { type, c, p: c as unknown as Parts, plate: { ...c.layout.gear, ...GEAR_PLATE } as Rect };
  });
}
const all = cockpits();

const pose = (gearHandleDown: boolean) => ({
  pitch: 0, roll: 0, yaw: 0, throttle: 0.8, gearPos: gearHandleDown ? 1 : 0, gearHandleDown,
  lock: false, shoot: false, masterCaution: false, fireL: false, fireR: false, blink: false,
});
const overlap = (a: Rect, b: Rect) => Math.abs(a.px - b.px) < (a.w + b.w) / 2 && Math.abs(a.py - b.py) < (a.h + b.h) / 2;

/** what stands between the eye and a point, nearest first (stopping 3 mm short of it) */
function between(eye: THREE.Vector3, to: THREE.Vector3, what: THREE.Object3D[]): THREE.Intersection[] {
  const d = to.clone().sub(eye);
  const len = d.length();
  return new THREE.Raycaster(eye, d.normalize(), 0, len - 0.003).intersectObjects(what, false);
}

test('the gear handle plate is on the panel, clear of every display, the knee notch and the switches', async () => {
  for (const { type, c, p, plate } of await all) {
    const L = c.layout, W = L.panelHalfWidth, H = L.panelHeight;
    L.displays.filter((d) => !d.onGlare).forEach((d, i) => assert.ok(!overlap(plate, p.panelKeep()[i]), `${type}: the plate is on the ${d.def.id} display`));
    const left = plate.px - plate.w / 2, foot = plate.py + plate.h / 2;
    assert.ok(left >= -W && plate.px < 0 && foot <= H && plate.py - plate.h / 2 > 0, `${type}: off the panel`);
    assert.ok(left + W + (H - foot) >= 0.05, `${type}: over the panel's cut corner`);
    assert.ok(plate.px + plate.w / 2 < -0.12 || foot < H - p.kneeNotch(), `${type}: over the knee notch`);
    for (const k of p.controls) assert.ok(!overlap(plate, { ...k, w: 0.03, h: 0.03 }), `${type}: the ${k.label} switch is under the plate`);
  }
});

test('from the pilot\'s eye the handle covers no screen, up or down', async () => {
  for (const { type, c, p } of await all)
    for (const down of [false, true]) {
      c.update(pose(down));
      c.root.updateMatrixWorld(true);
      for (const s of c.slots)
        for (let i = 0; i <= 10; i++)
          for (let j = 0; j <= 10; j++) {
            const at = s.screen.localToWorld(new THREE.Vector3((i / 10 - 0.5) * s.mount.sw, (j / 10 - 0.5) * s.mount.sh, 0));
            assert.equal(between(c.eye, at, p.gearLever.children).length, 0, `${type}: the handle (${down ? 'down' : 'up'}) is in front of ${s.mount.def.id}`);
          }
    }
});

test('the pilot sees the handle, up and down, and the three greens when it is down', async () => {
  for (const { type, c, p } of await all)
    for (const down of [false, true]) {
      c.update(pose(down));
      c.root.updateMatrixWorld(true);
      const solid: THREE.Object3D[] = [];
      c.root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && !(m.material as THREE.Material).transparent && m.parent !== p.gearLever && !p.gearGreens.some((g) => g.mesh === m)) solid.push(m);
      });
      const wheel = p.gearLever.children[1];
      const r = 0.016;
      for (const [x, z] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) {
        const hit = between(c.eye, wheel.localToWorld(new THREE.Vector3(x, 0.007, z)), solid);
        assert.equal(hit.length, 0, `${type}: the handle (${down ? 'down' : 'up'}) is hidden`);
      }
      if (down)
        for (const g of p.gearGreens) {
          const at = g.mesh.getWorldPosition(new THREE.Vector3()).addScaledVector(p.nOut, 0.004);
          assert.equal(between(c.eye, at, [...solid, ...p.gearLever.children]).length, 0, `${type}: a green light is hidden`);
        }
    }
});
