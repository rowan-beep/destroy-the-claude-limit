// The cockpit's screens seen from the pilot's eye (src/aircraft/models/cockpit.ts, cockpitLayouts.ts): nothing may stand in
// front of them. On the Su-57 the stick hid more than half of the lower centre display and the HUD's box almost half of
// the control panel's screen under it. Every cockpit is built in Node and looked at with rays.
// (the landing gear handle is left out: it has its own update and its own test)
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

async function cockpits() {
  const { AirframeVisual } = await import('../../src/aircraft/models/visual');
  // (every jet: Santa's sleigh has no cockpit interior)
  const { JET_TYPES: AIRCRAFT_TYPES, SPECS } = await import('../../src/aircraft/specs');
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
    const { stick, gearLever } = c as unknown as { stick: THREE.Group; gearLever: THREE.Group };
    return { type, c, stick, gearLever };
  });
}
const all = cockpits();
type Pit = Awaited<typeof all>[number];

/** how much of each screen (0..1) something stands in front of, the stick held at `pitch`, `roll` */
function hidden({ c, gearLever }: Pit, pitch = 0, roll = 0): Map<string, number> {
  c.update({ pitch, roll, yaw: 0, throttle: 0.8, gearPos: 0, gearHandleDown: false, lock: false, shoot: false, masterCaution: false, fireL: false, fireR: false, blink: false });
  c.root.updateMatrixWorld(true);
  const solid: THREE.Object3D[] = [];
  c.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && !(m.material as THREE.Material).transparent && m.parent !== gearLever) solid.push(m);
  });
  const N = 12, out = new Map<string, number>();
  for (const s of c.slots) {
    let n = 0;
    for (let i = 0; i < N; i++)
      for (let j = 0; j < N; j++) {
        const d = s.screen.localToWorld(new THREE.Vector3(((i + 0.5) / N - 0.5) * s.mount.sw, ((j + 0.5) / N - 0.5) * s.mount.sh, 0)).sub(c.eye);
        const len = d.length();
        if (new THREE.Raycaster(c.eye, d.normalize(), 0, len - 0.003).intersectObjects(solid, false).some((h) => h.object !== s.screen)) n++;
      }
    out.set(s.mount.def.id, n / (N * N));
  }
  return out;
}

test('Su-57: every screen is in full view, the stick centred, pulled or to the side', async () => {
  const su57 = (await all).find((p) => p.type === 'SU57')!;
  for (const [pitch, roll] of [[0, 0], [0.5, 0], [1, 0], [0, 1], [0, -1]])
    for (const [id, part] of hidden(su57, pitch, roll)) assert.equal(part, 0, `${id}: ${Math.round(part * 100)}% hidden with the stick at ${pitch}, ${roll}`);
});

test('every jet: no more than a tenth of any screen is hidden with the stick centred', async () => {
  for (const p of await all) for (const [id, part] of hidden(p)) assert.ok(part <= 0.1, `${p.type} ${id}: ${Math.round(part * 100)}% hidden`);
});

test("the Su-57's short stick: 10 cm off the shaft (the F/A-18E's 3 cm), the grip still on it; the other centre sticks full length", async () => {
  for (const { type, c, stick } of await all) {
    if (c.layout.stick === 'side') continue;
    const at = stick.rotation.clone();
    stick.rotation.set(0, 0, 0);
    c.root.updateMatrixWorld(true);
    const base = stick.getWorldPosition(new THREE.Vector3()).y;
    const shaft = new THREE.Box3().setFromObject(stick.children[0]), grip = new THREE.Box3();
    for (const o of stick.children.slice(1)) grip.expandByObject(o);
    stick.rotation.copy(at);
    assert.ok(Math.abs(shaft.min.y - base) < 1e-6, `${type}: the shaft stands on its base`);
    assert.ok(Math.abs(shaft.max.y - base - (0.33 - (c.layout.stickShort ?? 0))) < 1e-6, `${type}: shaft ${(shaft.max.y - base).toFixed(3)} m`);
    assert.ok(grip.min.y < shaft.max.y && grip.max.y > shaft.max.y, `${type}: the grip is on the shaft`);
  }
});
