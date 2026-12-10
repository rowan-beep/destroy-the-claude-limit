// The helmet display (src/ui/hud/helmet.ts, HudPainter.drawHmd): it used to draw its figures over the cockpit's screens
// whenever the pilot looked down at them. Here every cockpit with one is built in Node, the pilot looks all round it
// through the real camera, and the real helmet display is drawn on a canvas that only writes down what it is asked to.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import type { AircraftType } from '../../src/aircraft/specs';
import type { Cockpit } from '../../src/aircraft/models/cockpit';
import { Aircraft } from '../../src/aircraft/aircraft';
import { CameraRig } from '../../src/render/cameraRig';
import { HudPainter } from '../../src/ui/hud/hudDraw';
import { BELOW_RIM, Blanking, FADE_MS, belowRim, boxTouches, cockpitRim, textBox } from '../../src/ui/hud/helmet';
import { DEG } from '../../src/core/constants';

// a stand-in canvas: the cockpits paint textures these checks never look at
const noop = (): unknown =>
  new Proxy(function () {}, { get: (_t, k) => (k === 'width' || k === 'height' ? 64 : k === 'data' ? new Uint8ClampedArray(64 * 64 * 4) : noop()), apply: () => noop() });
(globalThis as Record<string, unknown>).document ??= {
  createElement: () => ({ width: 64, height: 64, style: {}, getContext: () => noop(), toDataURL: () => '' }),
};

const W = 1440, H = 900;

async function cockpits(): Promise<{ type: AircraftType; ck: Cockpit; solid: THREE.Object3D[] }[]> {
  const { AirframeVisual } = await import('../../src/aircraft/models/visual');
  const { SPECS } = await import('../../src/aircraft/specs');
  // (not the SR-71 and the X-15: no helmet display)
  const build: [AircraftType, (v: InstanceType<typeof AirframeVisual>) => void][] = [
    ['F15EX', (await import('../../src/aircraft/models/f15ex')).buildF15EX],
    ['FA18EF', (await import('../../src/aircraft/models/fa18')).buildFA18],
    ['F16C', (await import('../../src/aircraft/models/f16')).buildF16],
    ['TYPHOON', (await import('../../src/aircraft/models/typhoon')).buildTyphoon],
    ['SU35', (await import('../../src/aircraft/models/su35')).buildSu35],
    ['RAFALE', (await import('../../src/aircraft/models/rafale')).buildRafale],
    ['F22', (await import('../../src/aircraft/models/f22')).buildF22],
    ['MIG31', (await import('../../src/aircraft/models/mig31')).buildMig31],
    ['SU57', (await import('../../src/aircraft/models/su57')).buildSu57],
    ['GRIPEN', (await import('../../src/aircraft/models/gripen')).buildGripen],
    ['J20', (await import('../../src/aircraft/models/j20')).buildJ20],
  ];
  return build.map(([type, make]) => {
    const v = new AirframeVisual({ type, spec: SPECS[type], callsign: 'T', stations: [], team: 'blue' } as never);
    make(v);
    const ck = v.getCockpit();
    ck.root.updateMatrixWorld(true);
    const solid: THREE.Object3D[] = [];
    ck.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && !(m.material as THREE.Material).transparent) solid.push(m);
    });
    return { type, ck, solid };
  });
}
const all = cockpits();

interface Shown { s: string; x: number; y: number; size: number; align: 'left' | 'right' | 'center' }

/** the pilot looks `yaw` (left +) and `pitch` (up +) degrees off the nose; what the helmet display then shows */
function look(type: AircraftType, ck: Cockpit, yaw: number, pitch: number, bandit?: THREE.Vector3) {
  const p = new Aircraft(type, 'blue', 'TEST');
  const fm = p.fm;
  fm.pos.set(500, 3000, -700);
  fm.quat.setFromEuler(new THREE.Euler(0.1, 0.7, -0.2));
  fm.fwd.set(0, 0, -1).applyQuaternion(fm.quat);
  fm.right.set(1, 0, 0).applyQuaternion(fm.quat);
  fm.up.set(0, 1, 0).applyQuaternion(fm.quat);
  const cam = new THREE.PerspectiveCamera(70, W / H, 0.5, 1e5);
  const rig = new CameraRig(cam);
  rig.setMode('cockpit');
  const eye = ck.eye.clone().applyQuaternion(fm.quat).add(fm.pos);
  for (let i = 0; i < 90; i++) {
    rig.lookYaw = yaw * DEG;
    rig.lookPitch = pitch * DEG;
    rig.update(1 / 60, p, eye);
  }
  cam.updateMatrixWorld();
  const los = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
  p.headLos = los;
  const t = new Aircraft('SU35', 'red', 'BANDIT');
  if (bandit) t.fm.pos.copy(cam.position).addScaledVector(bandit.clone().applyQuaternion(fm.quat).normalize(), 4000);
  p.helmetTarget = () => (bandit ? t : null);
  const texts: Shown[] = [];
  let reticle = 0, cue = false;
  const own: Record<string, unknown> = {
    font: '', textAlign: 'left', globalAlpha: 1,
    fillText: (s: string, x: number, y: number) =>
      void (Number(own.globalAlpha) > 0.01 && texts.push({ s, x, y, size: Number(/(\d+)px/.exec(String(own.font))![1]), align: own.textAlign as Shown['align'] })),
    arc: (_x: number, _y: number, r: number) => void (r === 16 && (reticle = Number(own.globalAlpha))),
    strokeRect: () => void (cue = true),
  };
  const ctx = new Proxy(own, { get: (o, k) => (k in o ? o[k as string] : () => undefined), set: (o, k, v) => ((o[k as string] = v), true) });
  const hud = new HudPainter({} as HTMLCanvasElement, ctx as unknown as CanvasRenderingContext2D);
  hud.w = W;
  hud.h = H;
  hud.drawHmd({ player: p, renderer: { camera: cam }, cockpitView: { active: ck }, sim: {} } as never);
  // the screens on the window, worked out from the cockpit itself
  const screens = ck.slots.map((s) => {
    const q: number[] = [];
    for (const [a, b] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) {
      const w = s.screen.localToWorld(new THREE.Vector3((a * s.mount.sw) / 2, (b * s.mount.sh) / 2, 0)).applyQuaternion(fm.quat).add(fm.pos);
      const o = hud.project(cam, w);
      if (!o.front) return { id: s.mount.def.id, q: [] as number[] };
      q.push(o.x, o.y);
    }
    return { id: s.mount.def.id, q };
  }).filter((s) => s.q.length);
  // the line of sight and the eyes in the jet's axes
  const inv = fm.quat.clone().invert();
  return { texts, reticle, cue, screens, dir: los.clone().applyQuaternion(inv), at: cam.position.clone().sub(fm.pos).applyQuaternion(inv) };
}

test('looking all round every cockpit: no figure of the helmet display lies on a screen', async () => {
  let shown = 0;
  for (const { type, ck } of await all)
    for (let yaw = -120; yaw <= 120; yaw += 12)
      for (let pitch = -64; pitch <= 24; pitch += 4) {
        const v = look(type, ck, yaw, pitch);
        shown += v.texts.length;
        for (const t of v.texts) {
          const b = textBox(t.s, t.x, t.y, t.size, t.align);
          for (const s of v.screens) assert.ok(!boxTouches(b, s.q), `${type} looking ${yaw}, ${pitch}: "${t.s}" on ${s.id}`);
        }
      }
  assert.ok(shown > 1000, `the display is drawn at all (${shown})`);
});

test('it blanks looking at any screen on the panel or into the lap', async () => {
  for (const { type, ck } of await all) {
    const at = ck.slots.filter((s) => !s.mount.onGlare).map((s) => ({ id: s.mount.def.id, d: s.screen.getWorldPosition(new THREE.Vector3()).sub(ck.eye) }));
    at.push({ id: 'the lap', d: new THREE.Vector3(0.1, -0.7, -0.15) });
    for (const { id, d } of at) {
      const v = look(type, ck, -Math.atan2(d.x, -d.z) / DEG, Math.atan2(d.y, Math.hypot(d.x, d.z)) / DEG);
      assert.equal(v.texts.length, 0, `${type}: "${v.texts[0]?.s}" while looking at ${id}`);
      assert.equal(v.reticle, 0, `${type}: the reticle while looking at ${id}`);
    }
  }
});

test('it never blanks while the pilot looks outside', async () => {
  const rc = new THREE.Raycaster();
  let outside = 0;
  for (const { type, ck, solid } of await all)
    for (let yaw = -125; yaw <= 125; yaw += 10)
      for (let pitch = -44; pitch <= 30; pitch += 3) {
        const v = look(type, ck, yaw, pitch);
        if (v.dir.z < -Math.cos(12 * DEG)) continue; // (over the HUD: off, as always)
        // (clear 2 degrees above and below too: not a slit between the side wall and the canopy rail)
        const el = Math.asin(v.dir.y), flat = Math.cos(el);
        const clear = [-2, 0, 2].every((d) => {
          const k = Math.cos(el + d * DEG) / flat;
          rc.set(v.at, new THREE.Vector3(v.dir.x * k, Math.sin(el + d * DEG), v.dir.z * k));
          rc.far = 3;
          return !rc.intersectObjects(solid, false).length;
        });
        if (!clear) continue;
        if (v.screens.some((s) => boxTouches({ x0: W / 2 - 28, y0: H / 2 - 28, x1: W / 2 + 28, y1: H / 2 + 28 }, s.q))) continue;
        outside++;
        assert.equal(v.reticle, 1, `${type} looking ${yaw}, ${pitch}: blanked with a clear view out`);
      }
  assert.ok(outside > 2000, `${outside} directions`);
});

test('the lock cue: on a bandit in view even when the rest is blanked, not on one behind the panel', async () => {
  const { type, ck } = (await all)[0];
  // looking down at the panel, the bandit over the glare shield to the left
  const over = look(type, ck, 20, -32, new THREE.Vector3(-0.5, -0.05, -1));
  assert.equal(over.reticle, 0);
  assert.ok(over.cue);
  assert.ok(!look(type, ck, 20, -32, new THREE.Vector3(-0.3, -0.7, -1)).cue);
});

test('the rim, the outline check and the fade', async () => {
  const ck = (await all)[0].ck;
  const rim = cockpitRim(ck.layout, ck.eye, ck.v.canopySections);
  const o = new THREE.Vector3();
  const dir = (az: number, el: number) => new THREE.Vector3(Math.sin(az * DEG) * Math.cos(el * DEG), Math.sin(el * DEG), -Math.cos(az * DEG) * Math.cos(el * DEG));
  for (const az of [0, 30, 60, 90, 130, -30, -90]) {
    assert.ok(belowRim(rim, o, dir(az, 0)) < 0, `level at ${az}: out`);
    assert.ok(belowRim(rim, o, dir(az, -50)) > BELOW_RIM, `50 down at ${az}: in`);
    // a degree lower is a degree further below the rim
    assert.ok(Math.abs(belowRim(rim, o, dir(az, -31)) - belowRim(rim, o, dir(az, -30)) - DEG) < 1e-9);
  }
  assert.ok(belowRim(rim, o, new THREE.Vector3(0, -1, 0)) > BELOW_RIM);
  const tilted = [100, 0, 200, 100, 100, 200, 0, 100];
  assert.ok(boxTouches({ x0: 90, y0: 90, x1: 110, y1: 110 }, tilted));
  assert.ok(!boxTouches({ x0: 0, y0: 0, x1: 40, y1: 40 }, tilted), 'in its corner, not on it');
  assert.ok(boxTouches({ x0: 0, y0: 0, x1: 40, y1: 40 }, tilted, 15));
  const b = new Blanking();
  assert.equal(b.step('a', false, true, 0), 1);
  assert.ok(Math.abs(b.step('a', true, false, FADE_MS / 2) - 0.5) < 1e-9);
  assert.equal(b.step('a', true, false, FADE_MS * 2), 0);
  assert.equal(b.step('a', false, false, FADE_MS * 4), 0, 'on the edge: it stays as it was');
  assert.equal(b.step('a', false, true, FADE_MS * 6), 1);
});
