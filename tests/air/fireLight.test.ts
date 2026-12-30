// The light of burning things (src/render/fireLights.ts, fireShapes.ts): it falls on what is round it, it never pops,
// and flares, rocket motors and guns burn the way they do on film.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { cockpitFire, FIRE_COLOR, FIRE_DECAY, FireLights, flashCurve, nightGain, pickFires, REAL_FIRES, tameFireLight, type Fire } from '../../src/render/fireLights';
import { flareBurn, flareWind, gunShot, motorFlame } from '../../src/render/fireShapes';
import { VOL_FIRES, VOLUME } from '../../src/render/volume';
import { AirframeVisual } from '../../src/aircraft/models/visual';
import { PLUMES } from '../../src/aircraft/models/plume';
import { Aircraft } from '../../src/aircraft/aircraft';
import { createAirframe } from '../../src/aircraft/models';
import { AIRCRAFT_TYPES, SPECS } from '../../src/aircraft/specs';

const noop = (): unknown =>
  new Proxy(function () {}, { get: (_t, k) => (k === 'width' || k === 'height' ? 64 : k === 'data' ? new Uint8ClampedArray(64 * 64 * 4) : noop()), apply: () => noop() });
(globalThis as Record<string, unknown>).document ??= {
  createElement: () => ({ width: 64, height: 64, style: {}, getContext: () => noop(), toDataURL: () => '' }),
};

const EYE = new THREE.Vector3(0, 0, 0);
const fire = (x: number, power: number): Fire => ({ x, y: 0, z: 0, r: 1, g: 1, b: 1, power, size: 0.5 });

test('fires: the strongest ones here are picked, and one that drops off the list has already faded out', () => {
  const near = fire(20, 10), far = fire(400, 10), blast = fire(300, 40000), wreck = fire(60, 10);
  const got = pickFires([far, near, blast, wreck], 3, EYE, null);
  assert.deepEqual(got.map((g) => g.fire), [blast, near, wreck]);
  // two fires trade places as one comes nearer: neither one's light jumps
  let last: Map<Fire, number> | null = null;
  const others = [fire(10, 10), fire(12, 10)];
  const stays = fire(50, 10);
  for (let x = 80; x > 30; x -= 0.25) {
    const comes = fire(x, 10);
    const now = new Map(pickFires([...others, stays, comes], 3, EYE, null).map((g) => [g.fire === comes ? near : g.fire, g.k]));
    if (last) for (const f of [stays, near]) assert.ok(Math.abs((now.get(f) ?? 0) - (last.get(f) ?? 0)) < 0.04, `jumps at ${x} m`);
    last = now;
  }
});

test('fires: a flare by the jet counts even when the camera is far off', () => {
  const jet = new THREE.Vector3(900, 0, 0);
  const got = pickFires([fire(905, 10), fire(100, 10), fire(110, 10), fire(120, 10)], 1, EYE, jet);
  assert.equal(got[0].fire.x, 905);
});

test('fires: their light is stronger to an eye used to the dark', () => {
  assert.equal(nightGain(1.3), 1);
  assert.ok(nightGain(0.3) > 1.5 && nightGain(0.3) < nightGain(0));
  assert.ok(nightGain(0) <= 8);
});

test('fires: the scene always has the same number of lights (one more would build every shader anew), shared by flight and replay', () => {
  const scene = new THREE.Scene();
  const a = new FireLights(scene), b = new FireLights(scene);
  assert.equal(a.lights, b.lights);
  const count = (): number => scene.children.filter((o) => (o as THREE.PointLight).isPointLight && o.visible).length;
  assert.equal(count(), REAL_FIRES);
  a.begin();
  for (let i = 0; i < 40; i++) a.add(i * 3, 0, -20, FIRE_COLOR.flare, 13, 0.5);
  a.finish(0.016, EYE, null);
  assert.equal(count(), REAL_FIRES);
  assert.ok(a.lights.every((l) => l.intensity > 0));
  assert.ok(VOLUME.volFireN.value > 0 && VOLUME.volFireN.value <= VOL_FIRES);
  // (the lights are in the scene's frame, the smoke's in the eye's)
  a.clear();
  assert.ok(a.lights.every((l) => l.intensity === 0));
  assert.equal(VOLUME.volFireN.value, 0);
});

test('fires: a blast is a flash and then the glow of its fireball, and is over', () => {
  assert.equal(flashCurve(0) > 1, true);
  for (let u = 0; u < 1; u += 0.02) assert.ok(flashCurve(u + 0.02) < flashCurve(u));
  assert.ok(flashCurve(0.3) > 0.05, 'the fireball still lights what is round it');
  assert.ok(flashCurve(1) < 1e-3);
  const f = new FireLights(new THREE.Scene());
  f.flash(new THREE.Vector3(0, 0, -100), 25000, 10, 1);
  let lit = 0;
  for (let i = 0; i < 90; i++) {
    f.begin();
    f.finish(1 / 60, EYE, null);
    if (f.lights[0].intensity > 0) lit++;
  }
  assert.ok(lit >= 58 && lit <= 62, `${lit} frames`);
  f.clear();
});

test('fires: in the cockpit only what burns above the sills lights the panel, not what is under the belly', () => {
  const scene = new THREE.Scene(), f = new FireLights(scene), out = new THREE.PointLight(), up = new THREE.Vector3(0, 1, 0);
  const at = (y: number): number => {
    f.begin();
    f.add(0, y, -5, FIRE_COLOR.motor, 10, 0.3);
    f.finish(0.016, EYE, null);
    cockpitFire(scene, EYE, up, out);
    return out.intensity;
  };
  assert.ok(at(4) > 5 * at(-4));
  f.clear();
  cockpitFire(scene, EYE, up, out);
  assert.equal(out.intensity, 0);
});

test('fires: the limit on their light is in the shader once, and only for lights with their own fall-off', () => {
  const src = (): string => THREE.ShaderChunk.lights_fragment_begin;
  tameFireLight();
  tameFireLight();
  assert.equal(src().split('fireShoulder').length, 2);
  // (three.js lights, the space game's too, fall off by 2)
  assert.notEqual(FIRE_DECAY, 2);
  assert.ok(src().includes(`pointLights[ 0 ].decay - ${FIRE_DECAY.toFixed(1)}`));
  assert.equal(new THREE.PointLight().decay, 2);
});

test('flares: flare up, burn unsteadily and die; the wind draws their flame out behind them', () => {
  assert.ok(flareBurn(0, 4, 1) < 0.2);
  let lo = 9, hi = 0;
  for (let t = 0.2; t < 3.3; t += 0.01) {
    const k = flareBurn(t, 4, 1);
    lo = Math.min(lo, k);
    hi = Math.max(hi, k);
  }
  assert.ok(lo > 0.7 && hi < 1.05 && hi - lo > 0.08, `${lo} ${hi}`);
  assert.ok(flareBurn(4, 4, 1) < 0.01);
  const dir = new THREE.Vector3();
  const fast = { ...flareWind(new THREE.Vector3(0, 0, -200), dir) };
  assert.ok(dir.z > 0.95, 'points back along its way');
  const slow = { ...flareWind(new THREE.Vector3(0, -2, 0), dir) };
  assert.ok(dir.y > 0.99, 'stands up when it hangs in the air');
  assert.ok(fast.len > 2 * slow.len);
});

test('missiles: a classic motor burns longer and brighter than a reduced-smoke one, and all shoot out at ignition', () => {
  const old = { ...motorFlame(1, 0.15, 'boost', 2, 1000) }, clean = { ...motorFlame(0.4, 0.15, 'boost', 2, 1000) };
  assert.ok(old.len > clean.len && old.power > clean.power && old.clean < clean.clean);
  const ignition = { ...motorFlame(1, 0.15, 'boost', 0.01, 1000) };
  assert.ok(ignition.len > 2 * old.len && ignition.power > 1.5 * old.power);
  assert.ok(motorFlame(1, 0.15, 'sustain', 5, 1000).len < old.len);
  // thin air lets it spread
  assert.ok(motorFlame(1, 0.15, 'boost', 2, 14000).r > old.r);
});

test('guns: every flash is its own, some rounds hardly flash, and none reaches absurdly far', () => {
  const seen = new Set<number>();
  let dim = 0, n = 0;
  for (let i = 0; i < 400; i++) {
    const s = { ...gunShot((i + 0.5) / 45, 6000) };
    assert.ok(s.k > 0 && s.k <= 1.1 && s.long > 0.6 && s.long < 1.3);
    seen.add(Math.round(s.seed * 1e4));
    if (s.k < 0.3) dim++;
    n++;
  }
  assert.ok(seen.size > 380);
  assert.ok(dim / n > 0.12 && dim / n < 0.3, `${dim} of ${n}`);
  // a slow gun flashes once a round
  assert.equal(gunShot(0.05, 600).n, gunShot(0.09, 600).n);
});

test('afterburners: a Flanker burns blue, and so does the copy of it the game flies', () => {
  const ac = { type: 'SU35', spec: SPECS.SU35, callsign: 'T', stations: [], team: 'red' } as never;
  const v = new AirframeVisual(ac);
  v.nozzles = [{ pos: new THREE.Vector3(0, 0, 8), radius: 0.5 }];
  v.buildFlames(PLUMES.al41);
  assert.equal(v.bluePlume, true);
  assert.equal(v.cloneFor(ac).bluePlume, true);
});

test('guns: the fire comes out of the gun on every jet: on its skin, not inside it and not in the air ahead of it', () => {
  const armed = AIRCRAFT_TYPES.filter((t) => SPECS[t].gun.rounds > 0);
  assert.equal(armed.length, 11);
  for (const type of armed) {
    const ac = new Aircraft(type, 'blue', 'T'), v = createAirframe(ac);
    // (a gun behind a door fires with it open: gunDoor.test.ts)
    for (const d of v.bayDoors) if (d.bay === 'gun') d.pivot.quaternion.setFromAxisAngle(d.axis, (d.maxDeg * Math.PI) / 180);
    v.root.updateMatrixWorld(true);
    const p = new THREE.Vector3(...SPECS[type].gun.port), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), q = new THREE.Vector3(), tri = new THREE.Triangle();
    let near = Infinity, ahead = Infinity;
    // (the Super Hornet's lies flush in the top of the nose: its fire leaves just above the skin)
    const ray = new THREE.Ray(p.clone().add(new THREE.Vector3(0, type === 'FA18EF' ? 0.1 : 0, -0.01)), new THREE.Vector3(0, 0, -1));
    v.body.traverse((o) => {
      const m = o as THREE.Mesh, at = m.isMesh && !Array.isArray(m.material) && !m.material.transparent ? m.geometry.attributes.position : null;
      // (the simple copies for far away and for the shadow keep every door shut)
      if (!at || !m.visible || m.name === 'shadow-proxy' || m.parent?.name === 'far-lod') return;
      const ix = m.geometry.index, n = ix ? ix.count : at.count;
      for (let i = 0; i + 2 < n; i += 3) {
        const [e, f, g] = [i, i + 1, i + 2].map((k) => (ix ? ix.getX(k) : k));
        tri.set(a.fromBufferAttribute(at, e).applyMatrix4(m.matrixWorld), b.fromBufferAttribute(at, f).applyMatrix4(m.matrixWorld), c.fromBufferAttribute(at, g).applyMatrix4(m.matrixWorld));
        if (!(tri.getArea() > 1e-9)) continue; // (a triangle squeezed to a line has no nearest point)
        near = Math.min(near, tri.closestPointToPoint(p, q).distanceTo(p));
        if (ray.intersectTriangle(tri.a, tri.b, tri.c, false, q)) ahead = Math.min(ahead, q.distanceTo(p));
      }
    });
    assert.ok(near < 0.15, `${type}: ${near.toFixed(2)} m from the jet`);
    assert.ok(ahead > 0.6, `${type}: the jet's own skin is ${ahead.toFixed(2)} m ahead of its gun`);
  }
  // the Gripen's is low on its left side, in a trough ahead of the intake
  assert.ok(SPECS.GRIPEN.gun.port[0] < -0.3 && SPECS.GRIPEN.gun.port[1] < -0.4);
});
