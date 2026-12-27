// The Eurofighter Typhoon, measured on 3D models of the real jet and checked on photographs: its size, the closed skin, the gear that folds
// into its bays, the air brake behind the cockpit, the slats, the nozzles, the two different wingtip pods, and the weapon stations with
// their pylons and the tank.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

const noop = (): unknown =>
  new Proxy(function () {}, { get: (_t, k) => (k === 'width' || k === 'height' ? 64 : k === 'data' ? new Uint8ClampedArray(64 * 64 * 4) : noop()), apply: () => noop() });
(globalThis as Record<string, unknown>).document ??= {
  createElement: () => ({ width: 64, height: 64, style: {}, getContext: () => noop(), toDataURL: () => '' }),
};
const near = (a: number, b: number, tol: number, what: string) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a.toFixed(3)} (want ${b} +- ${tol})`);

async function jet() {
  const { AirframeVisual } = await import('../../src/aircraft/models/visual');
  const { Aircraft } = await import('../../src/aircraft/aircraft');
  const { buildTyphoon } = await import('../../src/aircraft/models/typhoon');
  const ac = new Aircraft('TYPHOON', 'blue', 'T');
  const v = new AirframeVisual(ac);
  buildTyphoon(v);
  v.root.updateMatrixWorld(true);
  return { v, ac };
}
type Jet = Awaited<ReturnType<typeof jet>>;
/** fly it at the given pose for three seconds */
const pose = ({ v, ac }: Jet, set: Record<string, unknown>) => {
  Object.assign(ac.fm, { onGround: false, agl: 500 }, set);
  for (let i = 0; i < 60; i++) v.update(0.05);
  v.root.updateMatrixWorld(true);
};
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const corners = (g: THREE.BufferGeometry, M = new THREE.Matrix4()): THREE.Vector3[][] => {
  const p = g.getAttribute('position'), ix = g.getIndex(), n = ix ? ix.count : p.count, out: THREE.Vector3[][] = [];
  const at = (i: number) => new THREE.Vector3().fromBufferAttribute(p, ix ? ix.getX(i) : i).applyMatrix4(M);
  for (let i = 0; i + 2 < n; i += 3) out.push([at(i), at(i + 1), at(i + 2)]);
  return out;
};
/** the triangles in sight of the meshes `sel` takes under `top`, in the body's frame */
const tris = (v: Jet['v'], sel: (m: THREE.Mesh) => boolean = () => true, top: THREE.Object3D = v.body): THREE.Vector3[][] => {
  const out: THREE.Vector3[][] = [], inv = v.body.matrixWorld.clone().invert();
  top.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !sel(m)) return;
    for (let q: THREE.Object3D | null = m; q; q = q.parent) if (!q.visible) return;
    for (const t of corners(m.geometry, inv.clone().multiply(m.matrixWorld))) out.push(t);
  });
  return out;
};
const solid = (m: THREE.Mesh) => !(m.material as THREE.Material).transparent && (m.material as THREE.Material).blending !== THREE.AdditiveBlending;
/** how far along the ray it first meets one of the triangles */
const hit = (T: THREE.Vector3[][], from: number[], to: number[]): number => {
  const a = V(from[0], from[1], from[2]), ray = new THREE.Ray(a, V(to[0], to[1], to[2]).sub(a).normalize()), h = new THREE.Vector3();
  let d = Infinity;
  for (const [p, q, r] of T) if (ray.intersectTriangle(p, q, r, false, h)) d = Math.min(d, h.distanceTo(a));
  return d;
};
/** a missile, bomb or tank as a rod: its middle, half its length, its radius, the way it points */
async function rods(ids: Record<number, string>) {
  const { SPECS } = await import('../../src/aircraft/specs'), { storeCenterX, storeCenterY, storeRadius, storeGeometry } = await import('../../src/aircraft/models/stores');
  return SPECS.TYPHOON.stations.filter((s) => ids[s.id]).map((s) => {
    const store = ids[s.id] as Parameters<typeof storeRadius>[0], g = storeGeometry(store, 'TYPHOON');
    g.computeBoundingBox();
    const [z0, z1] = [g.boundingBox!.min.z, g.boundingBox!.max.z], c = V(storeCenterX(s, store), storeCenterY(s, store), s.pos[2]), way = V(Math.sign(s.pos[0]) * Math.sin(s.toeIn ?? 0), Math.sin(s.noseDown ?? 0), 1).normalize();
    // (its thickness along its length, from ring to ring: a missile's nose is pointed)
    const p = g.getAttribute('position'), rings = new Map<number, number>();
    for (let i = 0; i < p.count; i++) { const q = Math.hypot(p.getX(i), p.getY(i)), k = Math.round(p.getZ(i) * 200) / 200; if (q <= storeRadius(store) * 1.02) rings.set(k, Math.max(rings.get(k) ?? 0, q)); }
    const body = [...rings].sort((m, n) => m[0] - n[0]);
    const balls = Array.from({ length: 161 }, (_, i) => { const z = z0 + ((z1 - z0) * i) / 160, k = Math.max(1, body.findIndex(([q]) => q >= z)), [a, b] = [body[k - 1], body[k]], u = Math.max(0, Math.min(1, (z - a[0]) / (b[0] - a[0] || 1))); return { c: c.clone().addScaledVector(way, z), r: a[1] + (b[1] - a[1]) * u }; });
    return { s, store, balls, r: storeRadius(store), a: c.clone().addScaledVector(way, z0), b: c.clone().addScaledVector(way, z1) };
  });
}

test('Typhoon: the published size, one seat, both sides alike but for the pods on its wingtips', async () => {
  const { SPECS } = await import('../../src/aircraft/specs'), S = SPECS.TYPHOON;
  assert.equal(S.crew, 1);
  const j = await jet();
  assert.equal(j.v.pilots.length, 1);
  pose(j, { gearPos: 0 });
  const P = tris(j.v, solid).flat(), b = new THREE.Box3().setFromPoints(P);
  // 15.96 m long, 10.95 m across its pods, 5.28 m tall on its wheels (it stands three and a half degrees nose up, ours stands level)
  near(b.max.z - b.min.z, 15.96, 0.08, 'length');
  near(b.max.x - b.min.x, 10.95, 0.12, 'span, the lamps on its sides included');
  near(b.max.x + b.min.x, 0, 0.004, 'left and right alike');
  // (the wheels hang 1.9 m under the fin's top along the jet's own axes: height from the main wheels' ground line up to the cap, leaned back)
  near((b.max.y + S.gear.height) * Math.cos(0.061) - (7.4 - S.gear.main) * Math.sin(0.061), 5.28, 0.3, 'height on its wheels');
  // the left pod ends round, the right one is cut off square, with the lids of the two decoys in it
  const back = (s: number, r0: number, r1: number) => Math.max(...P.filter((p) => { const d = Math.hypot(p.x - s * 5.364, p.y + 0.282); return p.x * s > 5.2 && d >= r0 && d <= r1; }).map((p) => p.z));
  assert.ok(back(1, 0.1, 0.13) > 5.36, `the right pod's rim ends at ${back(1, 0.1, 0.13).toFixed(2)}`);
  assert.ok(back(-1, 0.1, 0.13) < 5.2, `the left pod's rim ends at ${back(-1, 0.1, 0.13).toFixed(2)}`);
});

test('Typhoon: every mesh is whole triangles with real numbers', async () => {
  const j = await jet();
  j.v.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const p = m.geometry.getAttribute('position'), n = m.geometry.getIndex()?.count ?? p.count;
    assert.equal(n % 3, 0, `a mesh has ${n} corners`);
    for (let i = 0; i < p.count; i++) assert.ok(Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i)), 'a broken point');
  });
});

test('Typhoon: the nose has no dip, and the wings, canards and fin stand where they were measured', async () => {
  const { outline, wing, canard, fin, NOSE_Z, FLAPS, SLAT, TIP } = await import('../../src/aircraft/models/typhoonShape');
  let up = -9, down = 9, wide = 0;
  for (let z = NOSE_Z + 0.04; z <= -5.95; z += 0.04) {
    const r = outline(z), xs = Math.max(...r.map((p) => p[0])), hi = Math.max(...r.map((p) => p[1])), lo = Math.min(...r.map((p) => p[1]));
    assert.ok(xs >= wide - 1e-3 && hi >= up - 1e-3 && lo <= down + 1e-3, `the nose has a dip at z ${z.toFixed(2)}`);
    [wide, up, down] = [xs, hi, lo];
  }
  // a 53-degree delta; canards swept 45 or so; the fin
  near((Math.atan(wing.le(3) - wing.le(2)) * 180) / Math.PI, 53, 0.6, 'the wing\'s sweep');
  near(wing.le(3), 0.65, 0.02, 'wing, leading edge');
  near(wing.te(3), 5.0, 0.02, 'wing, trailing edge');
  near(canard.le(1.5), -4.62, 0.02, 'canard, leading edge');
  near(fin.te(3.1), 7.8, 0.02, 'fin, trailing edge');
  assert.ok(SLAT[0] > FLAPS[0] && FLAPS[0] < FLAPS[1] && FLAPS[1] < FLAPS[2] && FLAPS[2] < TIP);
});

test('Typhoon: no looking through the jet: not at the intakes, the nozzles, the hinges, or the shut belly', async () => {
  const j = await jet(), { belly } = await import('../../src/aircraft/models/typhoonGear'), { ENGINE, flapHinge, RUDDER } = await import('../../src/aircraft/models/typhoonShape');
  pose(j, { gearPos: 0 });
  const T = tris(j.v, solid);
  for (const s of [1, -1]) {
    for (const [x, y] of [[0.3, -0.7], [0.5, -0.75], [0.7, -0.6], [0.2, -0.85]]) assert.ok(hit(T, [x * s, y, -4.6], [x * s, y, 4]) < 8.5, `daylight in an intake at ${x * s}, ${y}`);
    for (const [x, y] of [[0, 0], [0.12, 0.08], [-0.15, 0.05], [0, -0.15], [0.3, 0.1], [-0.05, 0.33]]) assert.ok(hit(T, [(ENGINE.x + x) * s, ENGINE.y + y, 9], [(ENGINE.x + x) * s, ENGINE.y + y, 2]) < 8, `daylight up a nozzle at ${x}, ${y}`);
    // straight down on the flaps' hinge
    for (let x = 1.4; x < 5.1; x += 0.31) for (const d of [-0.004, 0.01, 0.03]) assert.ok(hit(T, [x * s, 2, flapHinge(x) + d], [x * s, -3, flapHinge(x) + d]) < 3, `daylight at the flaps' hinge at ${x.toFixed(2)}`);
  }
  for (let y = 1; y < 3; y += 0.23) for (const d of [-0.003, 0.012, 0.035]) assert.ok(hit(T, [-3, y, RUDDER.hinge(y) + d], [3, y, RUDDER.hinge(y) + d]) < 3.2, `daylight at the rudder's hinge at ${y.toFixed(2)}`);
  // from below, over the bays: the first thing is the skin, or a shut door
  for (let z = -2.5; z < 2.2; z += 0.187) for (const x of [-1.8, -1.45, -0.8, -0.45, -0.12, 0.12, 0.45, 0.8, 1.45, 1.8]) {
    if ((z < 0.8 && Math.abs(x) > 0.3) || z > 1.9) continue;
    const y = belly(x, z), d = hit(T, [x, -3, z], [x, 0, z]) - 3;
    assert.ok(d < y + 0.03, `a hole in the shut belly at x ${x}, z ${z.toFixed(2)}: ${((d - y) * 100).toFixed(1)} cm deep`);
  }
});

test('Typhoon: each intake ends at the engine\'s fan: no daylight round it or at the lip, and nothing pokes into the duct', async () => {
  const j = await jet(), { hull } = await import('../../src/aircraft/models/typhoonShape');
  pose(j, { gearPos: 0 });
  const by = (t: THREE.Vector3[], k: 'x' | 'y' | 'z', lo: number, hi: number) => t.some((p) => p[k] > lo) && t.some((p) => p[k] < hi), here = (t: THREE.Vector3[]) => by(t, 'x', -1, 1) && by(t, 'y', -1.3, 0.4) && by(t, 'z', -3.7, 1);
  const b = hull(), f = b.fan, all = tris(j.v, solid).filter(here), every = corners(b.duct);
  for (const s of [-1, 1]) {
    const mine = (t: THREE.Vector3[]) => t.some((p) => p.x * s > 0), T = all.filter(mine), D = every.filter(mine);
    // from inside the duct at the whole of its far end
    for (let i = 0; i < 24; i++) for (const r of [0.02, 0.15, 0.26, 0.34, 0.372]) {
      const a = (i / 24) * 2 * Math.PI, to = V((f.x + Math.cos(a) * r) * s, f.y + Math.sin(a) * r, f.z), from = V(0.51 * s, -0.12, -0.2);
      assert.ok(hit(T, from.toArray(), to.toArray()) < from.distanceTo(to) + 0.03, `daylight at the fan, ${i * 15} degrees, ${r} m out`);
    }
    // from ahead at the floor just behind the lip
    for (let x = 0.08; x < 0.76; x += 0.0125) for (const z of [-3.118, -3.11, -3.1, -3.07]) assert.ok(hit(T, [x * s, -0.55, -3.6], [x * s, hitY(D, x * s, z), z]) < 1.1, `a slit behind the lip at ${(x * s).toFixed(3)}`);
    // straight down in the duct: its own floor comes first
    for (let z = -2.9; z < 0.2; z += 0.035) for (let x = 0.24; x < 0.72; x += 0.03) {
      const d = hit(D, [x * s, -0.42, z], [x * s, -3, z]);
      if (d < 1) assert.ok(hit(T, [x * s, -0.42, z], [x * s, -3, z]) > d - 0.002, `something pokes through the duct's floor at ${(x * s).toFixed(2)}, ${z.toFixed(2)}`);
    }
  }
});
/** how high the duct's floor is */
const hitY = (D: THREE.Vector3[][], x: number, z: number): number => { const d = hit(D, [x, -0.55, z], [x, -3, z]); return Number.isFinite(d) ? -0.55 - d : -0.9; };

test('Typhoon: the tail is shut between the engines: from behind, no way into the housing under the fin or past the nozzles', async () => {
  const j = await jet();
  pose(j, { gearPos: 0 });
  const T = tris(j.v, solid);
  // (the plate at the housing's end stands at 6.72, the wall round each nozzle at 6.3)
  for (let y = 0.39; y < 0.6; y += 0.021) for (const x of [-0.105, -0.07, -0.03, 0, 0.03, 0.07, 0.105]) assert.ok(hit(T, [x, y, 9], [x, y, 2]) < 2.32, `the housing is open at ${x}, ${y.toFixed(2)}`);
  for (const s of [-1, 1]) for (let y = -0.2; y < 0.13; y += 0.03) for (const x of [0.05, 0.056, 0.061]) assert.ok(hit(T, [x * s, y, 9], [x * s, y, 2]) < 2.8, `daylight beside a nozzle at ${x * s}, ${y.toFixed(2)}`);
  // the scoop at the fin's foot: its lip is closed from mouth to skin
  for (let i = 0; i < 24; i++) { const a = (i / 24) * 2 * Math.PI, x = Math.cos(a) * 0.099, y = 1.006 + Math.sin(a) * 0.101; assert.ok(hit(T, [x, y, 2.9], [x, y, 5]) < 0.36, `a gap in the scoop's lip at ${i * 15} degrees`); }
});

test('Typhoon: the main legs fold inward and the nose leg back, into their bays behind shut doors', async () => {
  const j = await jet(), { v } = j, { SPECS } = await import('../../src/aircraft/specs'), { belly } = await import('../../src/aircraft/models/typhoonGear'), g = SPECS.TYPHOON.gear;
  const legs = v.gear.filter((l) => l.rig), nose = legs.find((l) => Math.abs(l.rig!.hinge.x) < 0.01)!, mains = legs.filter((l) => l !== nose);
  assert.equal(mains.length, 2);
  const at = (o: THREE.Object3D) => v.body.worldToLocal(new THREE.Vector3().setFromMatrixPosition(o.matrixWorld));
  Object.assign(j.ac.fm, { gearPos: 1, onGround: true, agl: 0 });
  for (let i = 0; i < 40; i++) v.update(0.05);
  v.root.updateMatrixWorld(true);
  for (const m of mains) {
    const w = at(m.rig!.wheels[0]);
    near(Math.abs(w.x), g.track, 0.03, 'main wheel, out');
    near(w.z, g.main, 0.03, 'main wheel, back');
  }
  near(at(nose.rig!.wheels[0]).z, g.nose, 0.03, 'nose wheel');
  assert.equal(nose.rig!.wheels.length, 1, 'one nose wheel');
  pose(j, { gearPos: 1 });
  const out = legs.map((l) => at(l.rig!.wheels[0]));
  pose(j, { gearPos: 0.03 });
  legs.forEach((l, i) => {
    const w = at(l.rig!.wheels[0]), o = out[i], way = `a wheel goes from ${o.toArray().map((q) => q.toFixed(2))} to ${w.toArray().map((q) => q.toFixed(2))}`;
    assert.ok(w.y > o.y + 0.7, way);
    if (l === nose) assert.ok(w.z > o.z + 0.7, way);
    else assert.ok(Math.abs(w.x) < Math.abs(o.x) - 0.7, way);
  });
  // nothing of the wheels hangs out of the shut belly
  pose(j, { gearPos: 0.001 });
  const inv = v.body.matrixWorld.clone().invert(), p = new THREE.Vector3();
  for (const l of legs) l.rig!.wheels.forEach((w) => w.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const a = m.geometry.getAttribute('position'), M = inv.clone().multiply(m.matrixWorld);
    for (let i = 0; i < a.count; i += 3) {
      p.fromBufferAttribute(a, i).applyMatrix4(M);
      const lo = belly(p.x, p.z);
      assert.ok(p.y > lo, `a stowed wheel reaches ${((lo - p.y) * 100).toFixed(1)} cm below the belly at ${p.toArray().map((q) => q.toFixed(2))}`);
    }
  }));
});

test('Typhoon: no wheel, leg, link or hose goes through a door on the way up', async () => {
  const j = await jet(), { v } = j, { belly, INNER, PLATE, NOSE_DOOR } = await import('../../src/aircraft/models/typhoonGear');
  const within = (x: number, z: number, p: readonly (readonly number[])[]) => { let c = false; for (let i = 0, k = p.length - 1; i < p.length; k = i++) if (p[i][1] > z !== p[k][1] > z && x < ((p[k][0] - p[i][0]) * (z - p[i][1])) / (p[k][1] - p[i][1]) + p[i][0]) c = !c; return c; };
  const legs = v.gear.filter((l) => l.rig), shown = (o: THREE.Object3D | null): boolean => !o || (o.visible && shown(o.parent)), p = new THREE.Vector3(), M = new THREE.Matrix4();
  let seen = 0;
  for (let gp = 0.04; gp <= 1; gp += 0.03) {
    pose(j, { gearPos: gp });
    for (const l of v.gear.filter((d) => d.door)) {
      const h = l.pivot.position, nose = h.z < 0, plan = nose ? NOSE_DOOR : Math.abs(h.x) > 1 ? PLATE : INNER, s = nose ? 1 : Math.sign(h.x), inv = l.pivot.matrixWorld.clone().invert(), parts: THREE.Mesh[] = [];
      for (const q of legs) {
        const x = q.rig!.hinge.x;
        if (nose ? Math.abs(x) > 0.01 : x * s <= 0.01) continue;
        for (const o of [q.pivot, ...q.rig!.braces.flatMap((b) => [b.m1, b.m2])]) o.traverse((m) => { if ((m as THREE.Mesh).isMesh && shown(m)) parts.push(m as THREE.Mesh); });
      }
      for (const m of parts) {
        const a = m.geometry.getAttribute('position');
        M.copy(inv).multiply(m.matrixWorld);
        for (let i = 0; i < a.count; i += 2) {
          // (where the point stands over the door as if it were shut)
          p.fromBufferAttribute(a, i).applyMatrix4(M).add(h);
          if (!within(p.x * s, p.z, plan)) continue;
          const up = p.y - belly(p.x, p.z);
          if (up < -0.25) continue;
          seen++;
          assert.ok(up > 0.004, `gear ${gp.toFixed(2)}: something of a leg reaches ${(-up * 100).toFixed(1)} cm through a door at ${p.toArray().map((q) => q.toFixed(2))}`);
        }
      }
    }
  }
  assert.ok(seen > 1000, 'the legs pass over their doors');
});

test('Typhoon: the torque links keep square to the legs, however far the shocks are out, the hoses outboard on both sides', async () => {
  const j = await jet(), { v } = j, x = new THREE.Vector3();
  for (const onGround of [true, false]) {
    pose(j, { gearPos: 1, onGround, agl: onGround ? 0 : 500 });
    for (const l of v.gear.filter((q) => q.rig)) for (const o of [l.rig!.links!.upper, l.rig!.links!.lower]) {
      x.set(1, 0, 0).applyQuaternion(o.quaternion);
      assert.ok(x.x > 0.98, `a link is turned sideways: ${x.toArray().map((q) => q.toFixed(2))}`);
    }
  }
});

test('Typhoon: the air brake behind the cockpit swings up over its bay, and lies flush when it is shut', async () => {
  const j = await jet(), { v } = j, { BRAKE } = await import('../../src/aircraft/models/typhoonDetails'), b = v.speedbrake!;
  assert.ok(b);
  const rear = () => { const P = tris(v, () => true, b.pivot).flat(); return P.reduce((m, p) => (p.y > m.y ? p : m), V(0, -9, 0)); };
  pose(j, { gearPos: 0, speedbrakePos: 0 });
  assert.ok(b.show!.every((m) => !m.visible), 'the bay is not drawn under the shut brake');
  const shut = rear().y;
  pose(j, { speedbrakePos: 1 });
  assert.ok(b.show!.every((m) => m.visible), 'the bay shows');
  const open = rear();
  near(open.y - shut, (BRAKE.z1 - BRAKE.z0) * Math.sin((BRAKE.deg * Math.PI) / 180), 0.25, 'the brake\'s rear edge rises');
  pose(j, { speedbrakePos: 0 });
  near(rear().y, shut, 0.002, 'back flush');
});

test('Typhoon: the slats droop, the canards turn, the flaps match left to right', async () => {
  const j = await jet(), S = j.v.surfaces, kind = (k: string) => S.filter((s) => s.kind === k);
  assert.deepEqual(['lef', 'flap', 'aileron', 'canard', 'rudder'].map((k) => kind(k).length), [2, 2, 2, 2, 1]);
  for (const s of kind('lef')) assert.ok(V(0, 0, -0.3).applyAxisAngle(s.axis, 0.3).y < -0.03, 'a slat swings up');
  for (const k of ['lef', 'flap', 'aileron', 'canard']) {
    const [a, b] = kind(k);
    near(a.pivot.position.x, -b.pivot.position.x, 1e-6, `${k}: a pair`);
    near(a.pivot.position.y, b.pivot.position.y, 1e-6, `${k}: as high`);
    near(a.pivot.position.z, b.pivot.position.z, 1e-6, `${k}: as far back`);
  }
});

test('Typhoon: the cockpit\'s tub stays inside the skin', async () => {
  const { COCKPITS } = await import('../../src/aircraft/models/cockpitLayouts') as unknown as { COCKPITS?: Record<string, { tubMax?: number }> };
  const { glassFoot, skinX } = await import('../../src/aircraft/models/typhoonShape');
  const max = COCKPITS?.TYPHOON?.tubMax ?? 0.45;
  // (its walls stand just under the canopy's rail)
  for (let z = -4.6; z < -2.8; z += 0.1) { const w = skinX(glassFoot(z).y - 0.06, z); assert.ok(max < w, `at z ${z.toFixed(1)} the body is ${w.toFixed(3)} m out`); }
});

test('Typhoon: eleven weapon stations, five pairs and the middle one; each load fits and is the same on both sides', async () => {
  const { SPECS } = await import('../../src/aircraft/specs'), S = SPECS.TYPHOON, st = S.stations;
  assert.equal(st.length, 11);
  const same = (a: (typeof st)[0], b: (typeof st)[0]) => b.pos[0] === -a.pos[0] && b.pos[1] === a.pos[1] && b.pos[2] === a.pos[2] && b.hang === a.hang && b.attach === a.attach && b.railDrop === a.railDrop && b.noseDown === a.noseDown && b.toeIn === a.toeIn && b.mount === a.mount;
  for (const s of st) assert.ok(s.pos[0] === 0 || st.some((o) => same(s, o)), `${s.label} has no twin`);
  // measured: the wing stations on the reference model and the hardpoint diagram, the four missiles on the body's corners
  assert.deepEqual(st.filter((s) => s.mount === 'pylon' && s.pos[0] > 0).map((s) => s.pos[0]).sort((a, b) => a - b), [2.9, 3.725, 4.555]);
  assert.deepEqual(st.filter((s) => s.mount === 'semi-recessed' && s.pos[0] > 0).map((s) => s.pos[0]).sort((a, b) => a - b), [0.96, 1.047]);
  for (const l of S.loadouts) for (const [id, w] of Object.entries(l.stores)) {
    const s = st.find((q) => q.id === +id)!, twin = s.pos[0] === 0 ? s : st.find((o) => same(s, o))!;
    assert.ok(s.allowed.includes(w!), `${l.id}: ${w} does not fit ${s.label}`);
    assert.equal((l.stores as Record<number, string>)[twin.id], w, `${l.id}: ${s.label} and its twin differ`);
  }
});

test('Typhoon: each pylon reaches into the wing and not out of its top, clear of the moving flaps, and is its twin\'s mirror image', async () => {
  const { SPECS } = await import('../../src/aircraft/specs'), { jetRacks } = await import('../../src/aircraft/models/racks');
  const { wing, foilAt, depthOf } = await import('../../src/aircraft/models/typhoonShape');
  const st = (id: number) => SPECS.TYPHOON.stations.find((s) => s.id === id)!, j = await jet(), { v } = j;
  const wingAt = (x: number, z: number) => foilAt(wing, Math.abs(x), depthOf(wing, Math.abs(x), z)), moving: THREE.Vector3[][] = [];
  v.root.updateMatrixWorld(true);
  for (const s of v.surfaces) if (['lef', 'flap', 'aileron'].includes(s.kind) && s.side > 0) {
    s.pivot.quaternion.setFromAxisAngle(s.axis, (s.maxDeg * Math.PI) / 180);
    s.pivot.updateMatrixWorld(true);
    moving.push(...tris(v, (m) => !!m.geometry, s.pivot));
  }
  assert.ok(moving.length > 1000, `${moving.length} triangles of slats and flaps`);
  const box = (T: THREE.Vector3[]) => new THREE.Box3().setFromPoints(T), boxes = moving.map(box);
  for (const [l, r] of [[3, 9], [2, 10], [1, 11]]) for (const store of st(r).allowed) {
    const T = [l, r].map((id) => corners(jetRacks(SPECS.TYPHOON, [{ def: st(id), store }]).geo!)), own = T[1].flat(), what = `station ${r} with ${store}`;
    const X = st(r).pos[0], zs = own.filter((p) => Math.abs(p.x - X) < 0.12 && p.z > wing.le(p.x) + 0.05 && p.z < wing.te(p.x) - 0.05 && p.y > wingAt(p.x, p.z)[0] + 0.004).map((p) => p.z);
    assert.ok(Math.max(...zs) - Math.min(...zs) > 0.6, `${what}: the pylon meets the wing along ${(Math.max(...zs) - Math.min(...zs)).toFixed(2)} m`);
    for (const p of own) if (p.z > wing.le(p.x) + 0.02 && p.z < wing.te(p.x) - 0.02) assert.ok(p.y < wingAt(p.x, p.z)[1] - 0.003, `${what}: a corner at ${p.toArray().map((q) => q.toFixed(2))} comes out of the wing's top`);
    for (const t of T[1]) {
      const b = box(t);
      moving.forEach((F, i) => {
        if (!b.intersectsBox(boxes[i])) return;
        for (const [A, B] of [[t, F], [F, t]]) for (let e = 0; e < 3; e++) {
          const from = A[e], to = A[(e + 1) % 3], len = from.distanceTo(to);
          if (len > 1e-5) assert.ok(hit([B], from.toArray(), to.toArray()) > len, `${what}: touches a slat or a flap at ${from.toArray().map((q) => q.toFixed(2))}`);
        }
      });
    }
    const [bl, br] = T.map((t) => box(t.flat()));
    near(bl.min.x, -br.max.x, 0.004, `${what}: outer edge`);
    near(bl.max.x, -br.min.x, 0.004, `${what}: inner edge`);
    near(bl.min.y, br.min.y, 0.004, `${what}: lowest point`);
    near(bl.max.z, br.max.z, 0.004, `${what}: rear end`);
  }
});

test('Typhoon: missiles, bombs and tanks stay clear of each other, of the ground, and of the gear and its doors on their whole way', async () => {
  const { SPECS } = await import('../../src/aircraft/specs'), S = SPECS.TYPHOON, j = await jet(), { v } = j;
  const gear: { t: number; P: THREE.Vector3[] }[] = [];
  for (let t = 0; t <= 1.0001; t += 0.1) {
    pose(j, { gearPos: t });
    gear.push({ t, P: v.gear.flatMap((l) => (l.pivot.visible ? tris(v, () => true, l.pivot).flat().filter((_, i) => i % 3 === 0) : [])) });
  }
  const line = new THREE.Line3(), c = new THREE.Vector3();
  for (const l of S.loadouts) {
    const R = await rods(l.stores as Record<number, string>);
    for (const a of R) {
      line.set(a.a, a.b);
      for (const { t, P } of gear) {
        let least = Infinity;
        for (const p of P) { const d = line.closestPointToPoint(p, true, c).distanceTo(p) - a.r; if (d > 0.05) least = Math.min(least, d); else for (const q of a.balls) least = Math.min(least, q.c.distanceTo(p) - q.r); }
        assert.ok(least > 0.02, `${l.id}, gear at ${t.toFixed(1)}: ${(least * 100).toFixed(1)} cm from the ${a.store} on ${a.s.label}`);
      }
      assert.ok(Math.min(a.a.y, a.b.y) - a.r > -S.gear.height + 0.25, `${l.id}: the ${a.store} on ${a.s.label} nearly touches the ground`);
      // two bodies side by side
      for (const b of R) if (b.s.id > a.s.id) {
        let least = Infinity;
        for (let i = 0; i <= 40; i++) least = Math.min(least, new THREE.Line3(b.a, b.b).closestPointToPoint(a.a.clone().lerp(a.b, i / 40), true, c).distanceTo(a.a.clone().lerp(a.b, i / 40)) - a.r - b.r);
        assert.ok(least > 0.05, `${l.id}: ${(least * 100).toFixed(1)} cm between ${a.s.label} and ${b.s.label}`);
      }
    }
  }
});

test('Typhoon: the four body missiles lie half in their hollows; the tank is the long supersonic one, and only this jet has it', async () => {
  const { outline } = await import('../../src/aircraft/models/typhoonShape'), { storeGeometry, STORM_TANK_R } = await import('../../src/aircraft/models/stores');
  const within = (r: number[][], x: number, y: number) => { let o = false; const P = [...r, ...[...r].reverse().map(([a, b]) => [-a, b])]; P.forEach(([ax, ay], i) => { const [bx, by] = P[(i + 1) % P.length]; if (ay > y !== by > y && x < ax + ((y - ay) / (by - ay)) * (bx - ax)) o = !o; }); return o; };
  for (const m of (await rods({ 4: 'AIM120', 5: 'AIM120', 7: 'AIM120', 8: 'AIM120' }))) for (const k of [0.3, 0.5, 0.7]) {
    const p = m.a.clone().lerp(m.b, k), x = Math.abs(p.x);
    // (a hand outward and down from the missile's middle is open air: it is not swallowed by the body)
    assert.ok(!within(outline(p.z), x + 0.1, p.y - 0.1), `${m.s.label}: the missile is buried at z ${p.z.toFixed(2)}`);
  }
  const size = (jetName?: string) => { const g = storeGeometry('TANK', jetName); g.computeBoundingBox(); return g.boundingBox!.getSize(new THREE.Vector3()); };
  const own = size('TYPHOON');
  near(own.z, 4.75, 0.08, 'tank, long');
  near(own.y, 2 * STORM_TANK_R, 0.2, 'tank, thick');
  assert.ok(Math.abs(size('GRIPEN').z - own.z) > 0.05 || Math.abs(size('GRIPEN').y - own.y) > 0.02, 'the other jets keep their own tank');
});
