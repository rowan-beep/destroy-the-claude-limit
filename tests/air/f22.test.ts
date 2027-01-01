// The F-22A, measured on its maker's three-view drawing, on 3D models and on photographs: its size, the closed skin, both ducts down to the
// fans, the slots between the wing's pieces, the flat nozzles, the gear and its doors, the weapon bays with what hangs in them, and its marks.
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
  const { buildF22 } = await import('../../src/aircraft/models/f22');
  const ac = new Aircraft('F22', 'blue', 'T');
  const v = new AirframeVisual(ac);
  buildF22(v);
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
/** how far along the ray it first meets one of the triangles (`front`: one that faces it, as the screen shows them) */
const hit = (T: THREE.Vector3[][], from: number[], to: number[], front = false): number => {
  const a = V(from[0], from[1], from[2]), ray = new THREE.Ray(a, V(to[0], to[1], to[2]).sub(a).normalize()), h = new THREE.Vector3();
  let d = Infinity;
  for (const [p, q, r] of T) if (ray.intersectTriangle(p, q, r, front, h)) d = Math.min(d, h.distanceTo(a));
  return d;
};

test('F-22A: the published size, one seat, both sides alike', async () => {
  const { SPECS } = await import('../../src/aircraft/specs'), S = SPECS.F22;
  assert.equal(S.crew, 1);
  const j = await jet();
  assert.equal(j.v.pilots.length, 1);
  pose(j, { gearPos: 0 });
  const b = new THREE.Box3().setFromPoints(tris(j.v, solid).flat());
  // 18.92 m long, 13.56 m across; 4.91 m from the ground to the fins' tips on the maker's side view
  near(b.max.z - b.min.z, 18.92, 0.12, 'length');
  near(b.max.x - b.min.x, 13.56, 0.04, 'span');
  near(b.max.x + b.min.x, 0, 0.004, 'left and right alike');
  near(b.max.y + S.gear.height, 4.91, 0.06, 'height on its wheels');
});

test('F-22A: every mesh is whole triangles with real numbers', async () => {
  const j = await jet();
  j.v.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const p = m.geometry.getAttribute('position'), n = m.geometry.getIndex()?.count ?? p.count;
    assert.equal(n % 3, 0, 'a mesh has ' + n + ' corners');
    for (let i = 0; i < p.count; i++) assert.ok(Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i)), 'a broken point');
  });
});

test('F-22A: the nose widens without a dip, the edges run parallel, and wings, tailplanes and fins stand where they were measured', async () => {
  const F = await import('../../src/aircraft/models/f22Shape');
  let wide = 0, up = -9;
  for (let z = F.NOSE_Z + 0.06; z <= -5.9; z += 0.04) {
    const r = F.outline(z), xs = Math.max(...r.map((p) => p[0])), hi = Math.max(...r.map((p) => p[1]));
    assert.ok(xs >= wide - 2e-3 && hi >= up - 2e-3, 'the nose has a dip at z ' + z.toFixed(2));
    [wide, up] = [xs, hi];
  }
  // (42 degrees of sweep on wing and tailplane; the trailing edges of both the same 17)
  const turn = (f: (x: number) => number, a: number, b: number) => (Math.atan((f(b) - f(a)) / (b - a)) * 180) / Math.PI;
  near(turn(F.wingLe, 3, 6), 42, 1, 'the leading edge of the wing');
  near(turn(F.stab.le, 3, 4), 42, 1, 'the leading edge of the tailplane');
  near(turn(F.wingTe, 3, 5), -17.5, 1, 'the trailing edge of the wing');
  near(turn(F.stab.te, 3, 4), -17, 1, 'the trailing edge of the tailplane');
  near((F.CANT * 180) / Math.PI, 28, 1, 'the fins lean out');
  near(F.TIP * 2, 13.56, 0.01, 'the span');
});

test('F-22A: the keel ahead of the intakes is one rounded V, the same on the jet flown and on a plain one', async () => {
  const { keelRow, KEEL_Z, LIP_Z } = await import('../../src/aircraft/models/f22Shape'), { setModelDensity, modelDensity } = await import('../../src/aircraft/models/kit'), was = modelDensity();
  const rows = (d: number) => { setModelDensity(d); const r: number[][][] = []; for (let z = LIP_Z; z <= KEEL_Z; z += 0.2) r.push(keelRow(z)); setModelDensity(was); return r; };
  const fine = rows(4), plain = rows(1), at = (r: number[][], x: number) => { const i = Math.max(1, r.findIndex((p) => p[0] >= x)), [a, b] = [r[i - 1], r[i]]; return a[1] + ((b[1] - a[1]) * (x - a[0])) / Math.max(1e-9, b[0] - a[0]); };
  fine.forEach((r, i) => {
    for (let k = 1; k < r.length; k++) assert.ok(r[k][0] >= r[k - 1][0] - 1e-6 && r[k][1] >= r[k - 1][1] - 1e-6, 'row ' + i + ' runs out and up all the way');
    for (const x of [0.02, 0.05, 0.1]) if (r[r.length - 1][0] > x) near(at(plain[i], x), at(r, x), 0.012, 'row ' + i + ' at ' + x);
  });
});

test('F-22A: no looking through the jet: not at the intakes, the nozzles, the slots of the flaps, the roots or the shut belly', async () => {
  const j = await jet(), F = await import('../../src/aircraft/models/f22Shape'), { belly } = await import('../../src/aircraft/models/f22Gear');
  pose(j, { gearPos: 0 });
  const T = tris(j.v, solid);
  const down = (x: number, z: number, what: string) => assert.ok(hit(T, [x, 3, z], [x, -3, z]) < 5, 'daylight at ' + what + ', x ' + x.toFixed(3) + ', z ' + z.toFixed(3));
  for (const s of [1, -1]) {
    for (const [x, y] of [[0, 0], [0.2, 0.1], [-0.2, -0.1], [0.3, 0], [-0.32, 0.05]]) assert.ok(hit(T, [(F.ENGINE.x + x) * s, -0.12 + y, 9.5], [(F.ENGINE.x + x) * s, -0.12 + y, 2]) < 8, 'daylight up a nozzle at ' + x + ', ' + y);
    for (const [x, y] of [[1.0, -0.4], [1.3, -0.4], [1.2, -0.7], [1.5, -0.35], [1.1, -0.85]]) assert.ok(hit(T, [x * s, y, -6], [x * s, y, 5]) < 8, 'daylight in an intake at ' + x * s + ', ' + y);
    // straight down, every 2 mm across each slot
    for (let z = -0.62; z < -0.25; z += 0.031) for (let x = 2.36; x < 2.6; x += 0.002) if (z > F.wingLe(x) + 0.03) down(x * s, z, "the leading-edge flap's inner end");
    for (let x = 2.7; x < 6.7; x += 0.37) for (let d = -0.05; d < 0.06; d += 0.002) down(x * s, F.lefHinge(x) + d, "the leading-edge flap's hinge");
    for (let x = 2.25; x < 5.9; x += 0.31) for (let d = -0.05; d < 0.08; d += 0.002) down(x * s, (x < F.SPLIT ? F.flapHinge : F.aileronHinge)(x) + d, "a trailing flap's hinge");
    for (const x0 of [F.SPLIT, F.AILERON_OUT]) for (let z = 4.6; z < F.wingTe(x0) - 0.06; z += 0.05) for (let x = x0 - 0.02; x < x0 + 0.02; x += 0.002) down(x * s, z, 'a gap between two flaps');
    // along the wing's root, over the body's edge
    for (let z = -0.85; z < 4.4; z += 0.073) for (let d = -0.03; d < 0.03; d += 0.004) down((F.edgeX(z) + d) * s, z, "the wing's root");
  }
  // from below: the first thing is the skin, or a shut door
  for (const [x0, x1, z0, z1] of [[0.003, 1.1, -2.9, 1.5], [0.003, 0.24, -5, -3.4], [1.1, 1.8, 1.65, 2.8]]) for (let z = z0; z < z1; z += 0.097) for (let x = x0; x < x1; x += 0.083) for (const s of [-1, 1]) {
    const y = belly(x, z), d = hit(T, [x * s, -3, z], [x * s, 0, z]) - 3;
    assert.ok(d < y + 0.03, 'a hole in the shut belly at x ' + (x * s).toFixed(2) + ', z ' + z.toFixed(2) + ': ' + ((d - y) * 100).toFixed(1) + ' cm deep');
  }
});

test('F-22A: each intake leads down its own bent duct to its own fan, and nothing stands in it', async () => {
  const j = await jet(), { hull, FAN } = await import('../../src/aircraft/models/f22Shape');
  // (with the wheels in and all shut, and with every bay open and its walls there)
  const D = corners(hull().duct), parts = (gearPos: number, bays: number) => { for (const b of ['main', 'left', 'right'] as const) j.ac.bayDoor[b] = bays; pose(j, { gearPos }); return tris(j.v, solid); }, all = [...parts(0, 0), ...parts(1, 1)].filter((t) => t.some((p) => p.z > -3.4) && t.some((p) => p.z < 2.6));
  for (const s of [-1, 1]) {
    for (let i = 0; i < 12; i++) for (const r of [0.12, 0.25, 0.37]) {
      const a = (i / 12) * 2 * Math.PI, to = V((FAN.x + Math.cos(a) * r) * s, FAN.y + Math.sin(a) * r, FAN.z), from = V(FAN.x * s, FAN.y, FAN.z - 0.32);
      assert.ok(hit(all, from.toArray(), to.toArray()) < from.distanceTo(to) + 0.2, 'daylight at the fan, ' + (a * 57.3).toFixed(0) + ' degrees, ' + r + ' m out');
    }
    // from the duct's middle out to every side its own wall comes first (up to the nose of the fan)
    for (let z = -3.16; z < 1.7; z += 0.04) {
      const own = D.filter((t) => t.some((p) => p.z >= z) && t.some((p) => p.z <= z)), near = all.filter((t) => t.some((p) => p.z >= z) && t.some((p) => p.z <= z) && t.some((p) => p.x * s > 0));
      const row = D.flat().filter((p) => p.x * s > 0 && Math.abs(p.z - z) < 0.12), b = new THREE.Box3().setFromPoints(row), c = b.getCenter(V(0, 0, 0));
      for (let k = 0; k < 90; k++) {
        const a = (k / 90) * 2 * Math.PI, m = [c.x, c.y, z], out = [c.x + Math.cos(a), c.y + Math.sin(a), z], d = hit(own, m, out);
        if (d < 0.8) assert.ok(hit(near, m, out) > d - 0.003, `something pokes ${((d - hit(near, m, out)) * 1000).toFixed(0)} mm into the duct at z ` + z.toFixed(2) + ', ' + (a * 57.3).toFixed(0) + ' degrees');
      }
    }
  }
});

test('F-22A: the main legs fold in under the ducts, the nose leg forward, all behind shut doors', async () => {
  const j = await jet(), { v } = j, { SPECS } = await import('../../src/aircraft/specs'), { belly } = await import('../../src/aircraft/models/f22Gear'), g = SPECS.F22.gear;
  const legs = v.gear.filter((l) => l.rig), nose = legs.find((l) => Math.abs(l.rig!.hinge.x) < 0.01)!, mains = legs.filter((l) => l !== nose);
  assert.equal(mains.length, 2);
  const at = (o: THREE.Object3D) => v.body.worldToLocal(new THREE.Vector3().setFromMatrixPosition(o.matrixWorld));
  Object.assign(j.ac.fm, { gearPos: 1, onGround: true, agl: 0 });
  for (let i = 0; i < 40; i++) v.update(0.05);
  v.root.updateMatrixWorld(true);
  for (const m of mains) {
    assert.equal(m.rig!.wheels.length, 1, 'one wheel a leg');
    const w = at(m.rig!.wheels[0]);
    near(Math.abs(w.x), g.track, 0.04, 'main wheel, out');
    near(w.z, g.main, 0.04, 'main wheel, back');
  }
  near(at(nose.rig!.wheels[0]).z, g.nose, 0.04, 'nose wheel');
  // (a wheelbase of 6.04 m and a track of 3.23 m)
  near(g.main - g.nose, 6.04, 0.02, 'wheelbase');
  near(g.track * 2, 3.23, 0.01, 'track');
  pose(j, { gearPos: 1 });
  const out = legs.map((l) => at(l.rig!.wheels[0]));
  pose(j, { gearPos: 0.03 });
  legs.forEach((l, i) => {
    const w = at(l.rig!.wheels[0]), o = out[i], way = 'a wheel goes from ' + o.toArray().map((q) => q.toFixed(2)) + ' to ' + w.toArray().map((q) => q.toFixed(2));
    assert.ok(l === nose ? w.y > o.y + 0.7 && w.z < o.z - 0.7 : w.y > o.y + 1.1 && Math.abs(w.z - o.z) < 0.15, way);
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
      const lo = belly(Math.abs(p.x), p.z);
      assert.ok(p.y > lo, 'a stowed wheel reaches ' + ((lo - p.y) * 100).toFixed(1) + ' cm below the belly at ' + p.toArray().map((q) => q.toFixed(2)));
    }
  }));
});

test('F-22A: the gear doors shut flush, stand open with the legs down, and each has its twin', async () => {
  const j = await jet(), { v } = j, doors = v.gear.filter((l) => l.door), turned = (gp: number) => { pose(j, { gearPos: gp }); return doors.map((d) => 2 * Math.acos(Math.min(1, Math.abs(d.pivot.quaternion.w)))); };
  const shut = turned(0), down = turned(1);
  doors.forEach((d, i) => {
    assert.ok(shut[i] < 0.01, 'a door stands open with the gear up');
    assert.ok(down[i] > 0.8, 'a door is only ' + down[i].toFixed(2) + ' open with the gear down');
    assert.ok(doors.some((o) => o !== d && o.pivot.position.clone().setX(-o.pivot.position.x).distanceTo(d.pivot.position) < 1e-4), 'a door without a twin');
  });
});

test('F-22A: the bays: doors shut flush; open, the missiles swing out clear of them and of each other, on arms that stay on the jet', async () => {
  const j = await jet(), { v, ac } = j, { SPECS } = await import('../../src/aircraft/specs'), S = SPECS.F22, { storeCenterX, storeCenterY, storeGeometry } = await import('../../src/aircraft/models/stores'), { bayArms } = await import('../../src/aircraft/models/racks');
  const bays = ['main', 'left', 'right'] as const;
  const open = (k: number) => { for (const b of bays) ac.bayDoor[b] = k; pose(j, { gearPos: 0 }); };
  const doors = v.bayDoors.filter((d) => d.bay !== 'gun');
  for (const b of bays) assert.ok(doors.some((d) => d.bay === b), b + ' has doors');
  open(0);
  for (const d of doors) assert.ok(Math.abs(d.pivot.quaternion.w) > 0.99999, 'a bay door stands open');
  // every pair of stations is the mirror of itself
  for (const [l, r] of [[1, 8], [2, 7], [3, 6], [4, 5]]) {
    const a = S.stations.find((s) => s.id === l)!, b = S.stations.find((s) => s.id === r)!;
    for (const [p, q] of [[a.pos, b.pos], [a.bayOut!, b.bayOut!]]) assert.ok(p[0] === -q[0] && p[1] === q[1] && p[2] === q[2], l + ' and ' + r);
    assert.ok(a.armX === -b.armX! && a.armY === b.armY && a.allowed.join() === b.allowed.join(), l + ' and ' + r + ': arms');
  }
  const smooth = (e0: number, e1: number, x: number) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
  const cell = (p: THREE.Vector3) => Math.floor(p.x / 0.05) + ',' + Math.floor(p.y / 0.05) + ',' + Math.floor(p.z / 0.05);
  const loads = S.loadouts.filter((l) => l.stores);
  assert.ok(loads.length > 0);
  for (const k of [0, 0.3, 0.55, 0.8, 1]) {
    open(k);
    const D = doors.flatMap((d) => tris(v, () => true, d.pivot).flat());
    for (const l of loads) {
      const own = Object.entries(l.stores).map(([id, w]) => {
        const s = S.stations.find((q) => q.id === +id)!, t = smooth(0.35, 1, k), at = s.pos.map((p, i) => p + (s.bayOut![i] - p) * t);
        const P = corners(storeGeometry(w as never, 'F22')).flat().map((p) => p.add(V(storeCenterX(s, w as never) - s.pos[0] + at[0], storeCenterY(s, w as never) - s.pos[1] + at[1], at[2])));
        return { s, w, P, box: new THREE.Box3().setFromPoints(P).expandByScalar(0.02), set: new Set(P.map(cell)) };
      });
      for (const a of own) {
        for (const p of D) if (a.box.containsPoint(p) && a.set.has(cell(p))) assert.ok(a.P.every((q) => q.distanceTo(p) > 0.004), l.id + ', bays at ' + k + ': a door touches the ' + a.w + ' on ' + a.s.label + ' at ' + p.toArray().map((q) => q.toFixed(2)));
        for (const b of own) if (b.s.id > a.s.id && a.box.intersectsBox(b.box)) for (const p of a.P) if (b.box.containsPoint(p)) assert.ok(b.P.every((q) => q.distanceTo(p) > 0.012), l.id + ': ' + a.s.label + ' and ' + b.s.label + ' touch at ' + p.toArray().map((q) => q.toFixed(2)));
      }
    }
  }
  // two arms a launcher, each from the launcher's back to a place inside the bay
  for (const s of S.stations) for (const w of s.allowed) {
    const arms = bayArms(s, w);
    assert.equal(arms.length, 2);
    for (const a of arms) assert.ok(a.to[0] === s.armX && a.to[1] === s.armY && a.to[1] > s.pos[1], s.label);
  }
  assert.equal(bayArms(SPECS.F35A.stations.find((s) => s.bay)!, 'AIM120D' as never).length, 0, 'other jets keep their own launchers');
});

test('F-22A: the front flaps droop, two flaps and two ailerons a side meet at the split, everything matches left to right', async () => {
  const j = await jet(), S = j.v.surfaces, kind = (k: string) => S.filter((s) => s.kind === k);
  assert.ok(kind('lef').length >= 2 && kind('flap').length >= 2 && kind('aileron').length >= 2 && kind('stab').length === 2 && kind('rudder').length === 2, S.map((s) => s.kind).join(' '));
  for (const s of kind('lef')) assert.ok(V(0, 0, -0.3).applyAxisAngle(s.axis, 0.3).y < -0.03, 'a front flap swings up');
  for (const k of ['lef', 'flap', 'aileron', 'stab', 'rudder']) {
    const L = kind(k).filter((s) => s.pivot.position.x < 0), R = kind(k).filter((s) => s.pivot.position.x > 0);
    assert.equal(L.length, R.length, k + ': pairs');
    for (const a of L) assert.ok(R.some((b) => a.pivot.position.clone().setX(-a.pivot.position.x).distanceTo(b.pivot.position) < 1e-5), k + ': one has no twin');
  }
});

test('F-22A: the fins wear their code on the outer faces only, and both sheets of the skin have room for it', async () => {
  const { FIN_SHEET, liveryF22 } = await import('../../src/aircraft/models/f22Paint'), { finAt, FIN_TOP } = await import('../../src/aircraft/models/f22Shape');
  assert.ok(FIN_SHEET.inner, 'the inner faces read a sheet of their own');
  for (const team of ['blue', 'red']) assert.ok(liveryF22(team), team);
  // the moved piece lies ahead of and above the body, inside the sheet (z -9.5 to 9.5, y -2 to 4)
  const top = finAt(FIN_TOP, 0, 5.4);
  assert.ok(top[1] + FIN_SHEET.dy < 4 && 3.4 + FIN_SHEET.dz > -9.5, 'the fin runs off the sheet');
});

test('F-22A: from the seat the side walls stand inside the glass, with no bow across it', async () => {
  const { COCKPIT_LAYOUTS } = await import('../../src/aircraft/models/cockpitLayouts');
  const { glassX } = await import('../../src/aircraft/models/f22Shape');
  const L = COCKPIT_LAYOUTS.F22, { v } = await jet();
  assert.equal(L.oneGlass, true);
  // (the wall beside the pilot, under the 6 cm rail along the glass's foot)
  assert.ok(L.tubMax! < glassX(v.cockpitEye.z) - 0.02, 'the wall stands outside the glass');
  assert.equal(v.canopyBows.length, 0);
  // (the SR-71's hood frames its windows by itself)
  assert.ok(Object.entries(COCKPIT_LAYOUTS).every(([k, l]) => k === 'F22' || k === 'SR71' || !l.oneGlass), 'another jet lost its bow');
});

test('F-22A: the duct bends twice, so no straight line leads from the mouth to the fan', async () => {
  const { hull, FAN } = await import('../../src/aircraft/models/f22Shape');
  const D = corners(hull().duct).filter((t) => t[0].x > 0), front = D.filter((t) => t[0].z < -3).flat(), c = front.reduce((m, p) => m.add(p), V(0, 0, 0)).multiplyScalar(1 / front.length);
  for (let i = 0; i < front.length; i += Math.max(1, Math.floor(front.length / 40))) for (const k of [0, 0.5, 0.9]) {
    const m = c.clone().lerp(front[i], k);
    // (the fan's rim, its blades and the tip of its nose, which stands furthest forward)
    for (let a = 0; a < 12; a++) for (const [r, dz] of [[0, 0.29], [0.2, 0.09], [0.39, 0.09]]) {
      const to = V(FAN.x + Math.cos(a * 0.5236) * r, FAN.y + Math.sin(a * 0.5236) * r, FAN.z - dz);
      assert.ok(hit(D, m.toArray(), to.toArray()) < m.distanceTo(to) - 0.01, 'the fan shows from ' + m.toArray().map((v) => v.toFixed(2)).join(', '));
    }
  }
});
