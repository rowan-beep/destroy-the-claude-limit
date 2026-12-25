// The weapon bar in the cockpit (ui.css, #hud.cockpit-clean .weapon-bar): bottom centre it lay on the middle screens of
// every jet. Here every cockpit is built in Node and its screens are put on the window through the pilot's camera, at
// several window sizes and fields of view; the bar, placed by the stylesheet's own numbers, must lie on none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import type { AircraftType } from '../../src/aircraft/specs';
import type { Cockpit } from '../../src/aircraft/models/cockpit';

// a stand-in canvas: the cockpits paint textures these checks never look at
const noop = (): unknown =>
  new Proxy(function () {}, { get: (_t, k) => (k === 'width' || k === 'height' ? 64 : k === 'data' ? new Uint8ClampedArray(64 * 64 * 4) : noop()), apply: () => noop() });
(globalThis as Record<string, unknown>).document ??= {
  createElement: () => ({ width: 64, height: 64, style: {}, getContext: () => noop(), toDataURL: () => '' }),
};

async function cockpits(): Promise<[AircraftType, Cockpit][]> {
  const { AirframeVisual } = await import('../../src/aircraft/models/visual');
  const { AIRCRAFT_TYPES, SPECS } = await import('../../src/aircraft/specs');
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
    ['F35A', (await import('../../src/aircraft/models/f35a')).buildF35A],
  ];
  // (the SR-71, the X-15 and Santa's sleigh are unarmed: no weapon bar)
  assert.equal(build.length, AIRCRAFT_TYPES.filter((t) => t !== 'SR71' && t !== 'X15' && t !== 'SLEIGH').length);
  return build.map(([type, make]) => {
    const v = new AirframeVisual({ type, spec: SPECS[type], callsign: 'T', stations: [], team: 'blue' } as never);
    make(v);
    const ck = v.getCockpit();
    ck.root.updateMatrixWorld(true);
    return [type, ck];
  });
}

const css = readFileSync('src/ui/ui.css', 'utf8');
/** the declarations of the rule with exactly this selector */
const rule = (sel: string): string => {
  const at = css.split('\n').find((l) => l.startsWith(sel + ' {'));
  assert.ok(at, `no rule ${sel}`);
  return at;
};
const px = (decl: string, prop: string) => Number(new RegExp(`[ {;]${prop}: (\\d+)px`).exec(decl)![1]);

const CLEAN = 'body:not(.touch-mode) #hud.cockpit-clean ';

/** the bar on a window `h` px high: [left, top, right, bottom] */
function bar(h: number): number[] {
  const place = rule(CLEAN + '.weapon-bar'), base = rule('.weapon-bar');
  const left = px(place, 'left'), bottom = px(base, 'bottom'), gap = px(base, 'gap');
  // three weapons of 42 px and the decoys of 36 (measured in the game; a little more here for other fonts)
  const high = 3 * 42 + 36 + 3 * gap + 12;
  return [left, h - bottom - high, left + px(rule(CLEAN + '.wslot'), 'width'), h - bottom];
}

/** the screens' extents on a window */
function screens(ck: Cockpit, w: number, h: number, fov: number, look?: THREE.Vector3) {
  const cam = new THREE.PerspectiveCamera(fov, w / h, 0.02, 40);
  cam.position.copy(ck.eye);
  if (look) cam.lookAt(look);
  cam.updateMatrixWorld();
  return ck.slots.map((s) => {
    const q = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([a, b]) => s.screen.localToWorld(new THREE.Vector3((a * s.mount.sw) / 2, (b * s.mount.sh) / 2, 0)).applyMatrix4(cam.matrixWorldInverse));
    const ahead = q.every((p) => p.z < -0.02);
    const xy = q.map((p) => p.applyMatrix4(cam.projectionMatrix)).map((p) => [(p.x * 0.5 + 0.5) * w, (0.5 - p.y * 0.5) * h]);
    const x = xy.map((p) => p[0]), y = xy.map((p) => p[1]);
    return { id: s.mount.def.id, s, ahead, box: [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)] };
  });
}
const hit = (a: number[], b: number[]) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

const WINDOWS = [[1920, 1080], [2560, 1080], [1440, 900], [1280, 720], [1024, 768]];

test('looking ahead, the weapon bar lies on no screen of any jet', async () => {
  for (const [type, ck] of await cockpits())
    for (const [w, h] of WINDOWS)
      for (const fov of [50, 60, 70, 80, 90, 100])
        for (const s of screens(ck, w, h, fov)) assert.ok(!s.ahead || !hit(bar(h), s.box), `${type} ${w}x${h} fov ${fov}: on ${s.id}`);
});

test('bottom centre, where it was, it lay on a screen of every jet (the check sees it)', async () => {
  for (const [type, ck] of await cockpits()) {
    if (type === 'RAFALE') continue; // (its middle screen stands higher since the rafale update)
    const old = [720 - 199, 848, 720 + 199, 890]; // 1440x900, measured in the game
    assert.ok(screens(ck, 1440, 900, 70).some((s) => s.ahead && hit(old, s.box)), type);
  }
});

test('looking straight at a screen, the weapon bar is not on that screen', async () => {
  for (const [type, ck] of await cockpits())
    for (const [w, h] of WINDOWS)
      for (const { id, s } of screens(ck, w, h, 70)) {
        const it = screens(ck, w, h, 70, s.screen.getWorldPosition(new THREE.Vector3())).find((o) => o.id === id)!;
        assert.ok(!hit(bar(h), it.box), `${type} ${w}x${h}: on ${id}`);
      }
});

test('the bar stands in a column in the cockpit only; elsewhere it is bottom centre as before', () => {
  assert.match(rule(CLEAN + '.weapon-bar'), /flex-direction: column/);
  assert.match(rule(CLEAN + '.weapon-bar'), /transform: none/);
  assert.match(rule('.weapon-bar'), /bottom: 10px; left: 50%; transform: translateX\(-50%\)/);
  assert.match(rule('body.touch-mode .weapon-bar'), /top: calc\(96px/);
});
