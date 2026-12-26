// The F/A-18E Super Hornet, measured on War Thunder's Block 2 and checked on photographs: its size, the one seat, the closed skin,
// the gear that folds into its bays, the speedbrakes in the wing's extensions, the hook and the weapon stations.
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
  const { buildFA18 } = await import('../../src/aircraft/models/fa18');
  const ac = new Aircraft('FA18EF', 'blue', 'T');
  const v = new AirframeVisual(ac);
  buildFA18(v);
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
/** the triangles in sight of the meshes `sel` takes, in the body's frame */
const tris = (v: Jet['v'], sel: (m: THREE.Mesh) => boolean = () => true): THREE.Vector3[][] => {
  const out: THREE.Vector3[][] = [], inv = v.body.matrixWorld.clone().invert();
  v.body.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !sel(m)) return;
    for (let q: THREE.Object3D | null = m; q; q = q.parent) if (!q.visible) return;
    const M = inv.clone().multiply(m.matrixWorld), p = m.geometry.getAttribute('position'), ix = m.geometry.getIndex();
    const at = (i: number) => new THREE.Vector3().fromBufferAttribute(p, ix ? ix.getX(i) : i).applyMatrix4(M);
    for (let i = 0; i + 2 < (ix ? ix.count : p.count); i += 3) out.push([at(i), at(i + 1), at(i + 2)]);
  });
  return out;
};
const solid = (m: THREE.Mesh) => !(m.material as THREE.Material).transparent && (m.material as THREE.Material).blending !== THREE.AdditiveBlending;
/** how far along the ray it first meets one of the triangles */
const hit = (T: THREE.Vector3[][], from: number[], to: number[]): number => {
  const a = new THREE.Vector3(...from), ray = new THREE.Ray(a, new THREE.Vector3(...to).sub(a).normalize()), h = new THREE.Vector3();
  let d = Infinity;
  for (const [p, q, r] of T) if (ray.intersectTriangle(p, q, r, false, h)) d = Math.min(d, h.distanceTo(a));
  return d;
};

test('F/A-18E: one seat, one pilot, and the published size', async () => {
  const { SPECS } = await import('../../src/aircraft/specs');
  assert.equal(SPECS.FA18EF.name, 'F/A-18E Super Hornet');
  assert.equal(SPECS.FA18EF.crew, 1);
  const j = await jet();
  assert.equal(j.v.pilots.length, 1);
  pose(j, { gearPos: 0 });
  const b = new THREE.Box3().setFromPoints(tris(j.v, solid).flat());
  // 18.31 m long, 13.62 m across with its wingtip missiles, 4.88 m tall on its wheels
  near(b.max.z - b.min.z, 18.31, 0.2, 'length');
  near(b.max.x - b.min.x, 12.93, 0.03, 'span over its rails');
  const tip = SPECS.FA18EF.stations.find((s) => s.id === 11)!;
  near(2 * (tip.attachX! + 0.22), 13.62, 0.15, 'span with a missile on each tip, its fins included');
  near(b.max.y + SPECS.FA18EF.gear.height, 4.88, 0.12, 'height on its wheels');
  near(b.max.x + b.min.x, 0, 0.004, 'left and right alike');
});

test('F/A-18E: every mesh is whole triangles with real numbers', async () => {
  const j = await jet();
  j.v.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const p = m.geometry.getAttribute('position'), n = m.geometry.getIndex()?.count ?? p.count;
    assert.equal(n % 3, 0, `a mesh has ${n} corners`);
    for (let i = 0; i < p.count; i++) assert.ok(Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i)), 'a broken point');
  });
});

test('F/A-18E: the body has the section it was measured with', async () => {
  const { bodyRing, BODY } = await import('../../src/aircraft/models/fa18Shape');
  // z, the widest point, the belly, the top (picked on the model)
  for (const z of [-7.5, -6, -3, 0, 3, 6]) {
    const r = bodyRing(z);
    for (const [x, y] of r) assert.ok(r.some(([a, b]) => Math.abs(a + x) < 1e-6 && Math.abs(b - y) < 1e-6), `the body is not the same on both sides at z ${z}`);
  }
  // the nose runs out to its tip without a dip: from above and below its outline only ever opens
  let up = -9, down = 9, wide = 0;
  for (let z = -9; z <= -7; z += 0.05) {
    const r = bodyRing(z), xs = Math.max(...r.map((p) => p[0])), hi = Math.max(...r.map((p) => p[1])), lo = Math.min(...r.map((p) => p[1]));
    assert.ok(xs >= wide - 1e-3 && hi >= up - 1e-3 && lo <= down + 1e-3, `the nose has a dip at z ${z.toFixed(2)}`);
    [wide, up, down] = [xs, hi, lo];
  }
  // the spine's side runs back in a smooth line, always closing in: no waves in it
  const at = (z: number): number => { const r = BODY(z); return r[16][0]; };
  for (let z = 0.8; z <= 4.1; z += 0.1) {
    const a = at(z), b = at(z + 0.1), c = at(z + 0.2 > 4.19 ? 4.19 : z + 0.2);
    assert.ok(b < a + 1e-4, `the spine widens at z ${z.toFixed(1)}`);
    if (z < 3.9) assert.ok(Math.abs(a - 2 * b + c) < 0.004, `the spine's side waves at z ${z.toFixed(1)}`);
  }
});

test('F/A-18E: no looking through the jet: not at the intakes, the tail, or the shut belly', async () => {
  const j = await jet(), shape = await import('../../src/aircraft/models/fa18Shape');
  pose(j, { gearPos: 0 });
  const T = tris(j.v, solid);
  for (const s of [1, -1]) {
    // into the intakes: the duct bends in to the fan's face, nothing but metal at its end
    for (const [x, y] of [[0.98, -0.2], [1.1, 0], [1.2, -0.35]]) {
      const d = hit(T, [x * s, y, -3], [x * s * 0.86, y + 0.12, 3]);
      assert.ok(d < 7.2, `daylight in an intake at ${x}, ${y}`);
    }
    // up the nozzles
    for (const [x, y] of [[0, 0], [0.15, 0.1], [-0.2, 0.05], [0, -0.22]]) assert.ok(hit(T, [(0.472 + x) * s, 0.099 + y, 12], [(0.472 + x * 0.7) * s, 0.099 + y * 0.7, 3]) < 9, `daylight up a nozzle at ${x}, ${y}`);
  }
  // from ahead, low between each intake and the body: the front of the wider body behind them is walled up
  const behind = shape.bodyRing(shape.JOIN_Z + 0.01);
  const within = (x: number, y: number): boolean => behind.reduce((odd, [ax, ay], i) => { const [bx, by] = behind[(i + 1) % behind.length]; return (ay > y) !== (by > y) && x < ax + ((y - ay) / (by - ay)) * (bx - ax) ? !odd : odd; }, false);
  let rays = 0;
  for (const s of [1, -1]) for (let x = 0.1; x < 0.44; x += 0.01) for (let y = -0.7; y < -0.46; y += 0.01) {
    if (![[0, 0], [0.008, 0], [-0.008, 0], [0, 0.008], [0, -0.008]].every(([a, b]) => within(x + a, y + b))) continue; // (under the belly: open air)
    rays++;
    assert.ok(hit(T, [x * s, y, -2.5], [x * s, y, 5]) < shape.JOIN_Z + 2.5 + 0.01, `daylight between intake and body at ${(x * s).toFixed(2)}, ${y.toFixed(2)}`);
  }
  assert.ok(rays > 100, `only ${rays} looks`);
  // between the engines
  for (const y of [-0.1, 0.05, 0.2]) assert.ok(hit(T, [0, y, 12], [0, y, 0]) < 4.8, `daylight between the engines at ${y}`);
  // the belly with the doors shut: from below, over the bays, the first thing is the skin
  for (let z = -5.2; z < 4; z += 0.23) for (const x of [-1, -0.75, -0.5, -0.12, 0.12, 0.5, 0.75, 1]) {
    if (z < 0.3 && Math.abs(x) > 0.3) continue; // (ahead of the intakes the trunk is narrow)
    const d = hit(T, [x, -3, z], [x, 0, z]);
    assert.ok(d < 3.02, `a hole in the shut belly at x ${x}, z ${z.toFixed(2)}`);
  }
});

test('F/A-18E: the gear folds into its bays behind shut doors', async () => {
  const j = await jet(), { v } = j, { SPECS } = await import('../../src/aircraft/specs'), g = SPECS.FA18EF.gear;
  const legs = v.gear.filter((l) => l.rig), nose = legs.find((l) => Math.abs(l.rig!.hinge.x) < 0.01)!, mains = legs.filter((l) => l !== nose);
  assert.equal(mains.length, 2);
  const at = (o: THREE.Object3D) => v.body.worldToLocal(new THREE.Vector3().setFromMatrixPosition(o.matrixWorld));
  Object.assign(j.ac.fm, { gearPos: 1, onGround: true, agl: 0 });
  for (let i = 0; i < 40; i++) v.update(0.05);
  v.root.updateMatrixWorld(true);
  for (const m of mains) {
    const w = at(m.rig!.wheels[0]);
    near(Math.abs(w.x), g.track, 0.02, 'main wheel, out');
    near(w.z, g.main, 0.02, 'main wheel, back');
  }
  assert.equal(nose.rig!.wheels.length, 2);
  pose(j, { gearPos: 1 });
  const out = at(nose.rig!.wheels[0]);
  near(nose.retractDeg, 100.9, 0.5, 'the nose leg\'s swing');
  pose(j, { gearPos: 0.03 });
  const up = at(nose.rig!.wheels[0]);
  assert.ok(up.z < out.z - 0.8 && up.y > out.y + 0.6, 'the nose leg does not swing forward and up');
  for (const m of mains) {
    const w = at(m.rig!.wheels[0]);
    assert.ok(Math.abs(w.x) < 1.05 && w.y > -0.65 && w.z > 1.5 && w.z < 3.6, `a main wheel is stowed at ${w.toArray().map((q) => q.toFixed(2))}`);
    // (lying nearly flat)
    const ax = new THREE.Vector3(1, 0, 0).transformDirection(m.rig!.wheels[0].matrixWorld);
    assert.ok(Math.abs(ax.y) > 0.7, `a main wheel stands in its bay: ${ax.y.toFixed(2)}`);
  }
  // nothing of the legs hangs out of the shut belly
  const { bodyRing } = await import('../../src/aircraft/models/fa18Shape');
  pose(j, { gearPos: 0.0 });
  for (const l of legs) {
    const T: THREE.Vector3[] = [], inv = v.body.matrixWorld.clone().invert();
    l.pivot.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const p = m.geometry.getAttribute('position'), M = inv.clone().multiply(m.matrixWorld);
      for (let i = 0; i < p.count; i++) T.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(M));
    });
    for (const p of T) {
      const lo = Math.min(...bodyRing(p.z).map((q) => q[1]));
      assert.ok(p.y > lo - 0.02, `a stowed leg reaches ${((lo - p.y) * 100).toFixed(1)} cm below the belly at ${p.toArray().map((q) => q.toFixed(2))}`);
    }
  }
});

test('F/A-18E: the speedbrakes rise from the wing\'s extensions, and both rudders swing out with them', async () => {
  const j = await jet(), { v } = j;
  const sb = v.speedbrake!;
  assert.ok(sb && sb.more?.length === 1, 'two panels');
  const top = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o, true).applyMatrix4(v.body.matrixWorld.clone().invert());
  pose(j, { gearPos: 0, speedbrakePos: 0 });
  const panels = [sb.pivot, sb.more![0].pivot], shut = panels.map(top);
  near(shut[0].min.x + shut[1].max.x, 0, 0.01, 'one on each side');
  const rud = v.surfaces.filter((s) => s.kind === 'rudder');
  assert.equal(rud.length, 2);
  pose(j, { speedbrakePos: 1 });
  panels.forEach((p, i) => assert.ok(top(p).max.y > shut[i].max.y + 0.3, 'a panel does not rise'));
  // (the air pushes them up from the front: hinged ahead, open behind)
  for (const s of rud) {
    const back = new THREE.Vector3(0, 0, 0.5).applyQuaternion(s.pivot.quaternion);
    assert.ok(back.x * Math.sign(s.pivot.position.x) > 0.15, `a rudder's trailing edge goes ${back.x.toFixed(2)} m on the ${s.pivot.position.x > 0 ? 'right' : 'left'}`);
  }
});

test('F/A-18E: the front flaps droop, the hook swings down', async () => {
  const j = await jet(), { v } = j;
  const lefs = v.surfaces.filter((s) => s.kind === 'lef');
  assert.ok(lefs.length >= 4, 'two pieces a side');
  for (const s of lefs) assert.ok(new THREE.Vector3(0, 0, -0.3).applyAxisAngle(s.axis, 0.3).y < -0.03, 'a leading-edge flap swings up');
  assert.equal(v.movers.length, 1);
  const low = () => new THREE.Box3().setFromObject(v.movers[0].pivot, true).min.y;
  pose(j, { gearPos: 0, hookDown: false });
  const up = low();
  pose(j, { hookDown: true });
  assert.ok(low() < up - 0.8, `the hook's end drops ${(up - low()).toFixed(2)} m`);
});

test('F/A-18E: the weapon stations stand in pairs where the real jet has them', async () => {
  const { SPECS } = await import('../../src/aircraft/specs');
  const st = SPECS.FA18EF.stations;
  assert.equal(st.length, 11);
  for (const s of st) assert.ok(Math.abs(s.pos[0]) < 1e-9 || st.some((o) => o.pos[0] === -s.pos[0] && o.pos[1] === s.pos[1] && o.pos[2] === s.pos[2]), `${s.label} has no twin`);
  const pylons = st.filter((s) => s.mount === 'pylon' && s.pos[0] > 1.5).map((s) => s.pos[0]).sort((a, b) => a - b);
  assert.deepEqual(pylons, [2.3, 3.45, 4.3]);
});

test('F/A-18E: the canopy ends in a round tail that lies on the spine, with no step and no hole round it', async () => {
  const { LOFTS, TAIL_Z, GLASS_END, GLASS_TIP, glassSheet, railFoot, bodyRing } = await import('../../src/aircraft/models/fa18Shape');
  /** the first row of a sheet of glass, foot to foot */
  const row = (z: number) => { const p = glassSheet([z, z + 0.004]).getAttribute('position'), n = p.count / 2; return Array.from({ length: n }, (_, i) => new THREE.Vector3().fromBufferAttribute(p, i)); };
  // the glass's rear edge: furthest back in the middle, the same on both sides
  const edge = row(GLASS_END), mid = edge[(edge.length - 1) / 2];
  near(mid.x, 0, 1e-6, 'the edge\'s middle');
  near(mid.z - edge[0].z, 0.065, 0.01, 'how much further back the middle is than the foot');
  edge.forEach((p, i) => near(p.z, edge[edge.length - 1 - i].z, 1e-6, 'one side against the other'));
  // the painted tail behind it closes in to nothing, its foot on the spine's skin
  let last = 1;
  for (const z of [-2.7, -2.66, -2.62, -2.58, -2.54, -2.5, GLASS_TIP]) {
    const w = Math.abs(row(z)[0].x);
    assert.ok(w < last, `the tail widens at ${z}`);
    last = w;
  }
  assert.ok(last < 0.05, `the tail's tip is ${last.toFixed(3)} wide`);
  for (const z of [-2.58, -2.54, -2.5]) {
    const f = row(z)[0], ring = bodyRing(z), y = Math.max(...ring.flatMap((a, i) => { const b = ring[(i + 1) % ring.length], x = Math.abs(f.x); return (a[0] - x) * (b[0] - x) <= 0 && a[0] !== b[0] ? [a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1])] : []; }));
    near(f.y, y, 0.004, `the tail's foot on the spine at ${z}`);
  }
  // where the cockpit's skin hands over to the spine's: one outline
  const a = LOFTS.cockpit.profile(TAIL_Z), b = LOFTS.back.profile(TAIL_Z);
  for (let i = 0; i < 16; i++) assert.ok(Math.hypot(a[i][0] - b[i][0], a[i][1] - b[i][1]) < 0.003, `a step at point ${i} behind the canopy`);
  // the canopy's sill runs past the bow in a straight line
  const y0 = railFoot(-5.2).y, y1 = railFoot(-4.72).y;
  for (let z = -5.15; z < -4.75; z += 0.05) near(railFoot(z).y, y0 + ((y1 - y0) * (z + 5.2)) / 0.48, 0.005, `the sill at ${z.toFixed(2)}`);
});

const NOZ = { cx: 0, cy: 0, z0: 7.5755, z1: 8.2095, r0: 0.4435, r1: 0.321 };
/** the petals' outsides, a grid each (rows root to tip, columns left edge to right), at the given opening */
async function petals(open: number) {
  const { nozzleFA18 } = await import('../../src/aircraft/models/nozzles');
  const g = nozzleFA18(NOZ).outer, p = g.attributes.position, q = g.morphAttributes.position![0], d = g.getAttribute('nzd');
  const at = (i: number) => new THREE.Vector3().fromBufferAttribute(p, i).lerp(new THREE.Vector3().fromBufferAttribute(q, i), open);
  const ids: number[] = [];
  for (let i = 0; i < p.count; i++) if (d.getZ(i) > 0.5 && d.getX(i) > 0.01) ids.push(i);
  const rows = 24, cols = 12;
  assert.equal(ids.length, 12 * rows * cols, 'twelve petals');
  return Array.from({ length: 12 }, (_, k) => Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => at(ids[k * rows * cols + r * cols + c]))));
}

test('F/A-18E: the nozzle\'s petals are stiff plates that swing 7 degrees about their roots', async () => {
  const shut = await petals(0), wide = await petals(1), r = (v: THREE.Vector3) => Math.hypot(v.x, v.y);
  for (let k = 0; k < 12; k++) {
    const a = shut[k].flat(), b = wide[k].flat();
    // nothing bends or stretches
    for (let i = 0; i < a.length; i += 7) for (let j = i + 1; j < a.length; j += 13) near(a[i].distanceTo(a[j]), b[i].distanceTo(b[j]), 1e-4, 'petal stays stiff');
    const swing = (g: THREE.Vector3[][]) => g[23][6].clone().sub(g[0][6]).normalize();
    near((swing(shut[k]).angleTo(swing(wide[k])) * 180) / Math.PI, 7.19, 0.1, 'swing');
    // the root stays in its slot in the body
    for (let c = 0; c < 12; c++) assert.ok(shut[k][0][c].distanceTo(wide[k][0][c]) < 0.003, 'the root moves');
  }
  // the exit, as on the animated model
  near(shut.reduce((s, k) => s + r(k[23][6]), 0) / 12, 0.263, 0.004, 'shut');
  near(wide.reduce((s, k) => s + r(k[23][6]), 0) / 12, 0.341, 0.004, 'open');
});

test('F/A-18E: the petals lap over each other, shut, halfway and open', async () => {
  for (const open of [0, 0.5, 1]) {
    const P = await petals(open);
    for (let k = 0; k < 12; k++) for (let row = 1; row < 17; row++) {
      // (from the small notch at its root as far as the cut corner) the right edge stands a little over the next petal
      const e = P[k][row][11], n = P[(k + 1) % 12][row], turn = (v: THREE.Vector3) => Math.atan2(e.x * v.y - e.y * v.x, e.x * v.x + e.y * v.y);
      const c = n.findIndex((v, i) => i > 0 && turn(v) <= 0 && turn(n[i - 1]) >= 0);
      assert.ok(c > 0, `petal ${k}, row ${row}: no lap at ${open}`);
      const f = turn(n[c - 1]) / (turn(n[c - 1]) - turn(n[c])), gap = Math.hypot(e.x, e.y) - Math.hypot(...n[c - 1].clone().lerp(n[c], f).toArray().slice(0, 2));
      assert.ok(gap > 0.0005 && gap < 0.016, `petal ${k}, row ${row}, open ${open}: the edge is ${(gap * 1000).toFixed(1)} mm over the next petal`);
    }
  }
});

test('F/A-18E: the lit inside of a nozzle does not show between its petals or past their cut corners', async () => {
  const { nozzleFA18 } = await import('../../src/aircraft/models/nozzles');
  const nz = nozzleFA18(NOZ), h = new THREE.Vector3(), ray = new THREE.Ray();
  for (const open of [0, 0.5, 1]) {
    const T = (g: THREE.BufferGeometry) => {
      const p = g.attributes.position, q = g.morphAttributes.position![0], ix = g.index!, out: THREE.Vector3[][] = [];
      const at = (i: number) => new THREE.Vector3().fromBufferAttribute(p, i).lerp(new THREE.Vector3().fromBufferAttribute(q, i), open);
      for (let i = 0; i < ix.count; i += 3) {
        const t = [0, 1, 2].map((k) => at(ix.getX(i + k)));
        if (Math.max(...t.map((v) => v.y)) > 0.1 && Math.max(...t.map((v) => v.z)) > NOZ.z0 - 0.06 && Math.min(...t.map((v) => Math.abs(v.x))) < 0.2) out.push(t);
      }
      return out;
    };
    const first = (list: THREE.Vector3[][]) => {
      let d = Infinity;
      for (const [a, b, c] of list) if (ray.intersectTriangle(a, b, c, false, h)) d = Math.min(d, h.distanceTo(ray.origin));
      return d;
    };
    const shell = T(nz.outer), lit = T(nz.inner), tip = NOZ.z0 + 0.622;
    let leaks = 0, rays = 0;
    for (let a = -17; a <= 17; a += 1.4) for (let z = NOZ.z0 + 0.02; z < tip; z += 0.02) for (const [side, fwd] of [[0, 0], [1.2, 0], [-1.2, 0], [0.8, 0.8], [-0.8, 0.8], [0, 1]]) {
      const A = (a * Math.PI) / 180, up = new THREE.Vector3(Math.sin(A), Math.cos(A), 0), across = new THREE.Vector3(Math.cos(A), -Math.sin(A), 0);
      const eye = up.clone().addScaledVector(across, side).add(new THREE.Vector3(0, 0, fwd)).normalize(), u = (z - NOZ.z0) / 0.634;
      ray.origin.copy(up).multiplyScalar(0.443 - (0.18 - 0.078 * open) * u * u).setZ(z).addScaledVector(eye, 0.1);
      // (from outside, never in through the exit)
      if (ray.origin.z > NOZ.z0 + 0.634) continue;
      ray.direction.copy(eye).negate();
      rays++;
      if (first(lit) < first(shell)) leaks++;
    }
    assert.ok(rays > 3000, `${rays} looks`);
    assert.equal(leaks, 0, `open ${open}: the glow shows in ${leaks} of ${rays} looks`);
  }
});

test('F/A-18E: the nozzles gather way, take two seconds or so end to end, and settle without a jolt', async () => {
  const J = await jet(), { v, ac } = J;
  assert.equal(v.nozzles.length, 2);
  near(v.nozzles[0].pos.x, -v.nozzles[1].pos.x, 1e-6, 'a pair');
  const now = () => v.nozzleMorphs[0].mesh.morphTargetInfluences![0], dt = 1 / 60;
  const run = (rpm: number, ab: number) => {
    ac.fm.rpm.fill(rpm);
    ac.fm.ab.fill(ab);
    ac.fm.onGround = false;
    const o = [now()];
    for (let i = 0; i < 60 * 6; i++) {
      v.update(dt);
      o.push(now());
    }
    return o;
  };
  run(0.05, 0);
  const shut = run(0.95, 0), lit = run(1, 1);
  for (const [o, from, to] of [[shut, 0.85, 0], [lit, 0, 1]] as const) {
    near(o[0], from, 0.03, 'start');
    near(o.at(-1)!, to, 0.03, 'end');
    const t = o.findIndex((x) => Math.abs(x - to) < 0.05) * dt;
    assert.ok(t > 1.4 && t < 3.2, `${t.toFixed(2)} s`);
    const speed = o.slice(1).map((x, i) => (x - o[i]) / dt);
    assert.ok(Math.max(...speed.map(Math.abs)) < 0.65, 'too fast');
    assert.ok(Math.abs(speed[1]) < 0.12, 'starts with a jolt');
  }
  // the flame starts inside the plates, wide open and shut
  const n = v.nozzles[0];
  near(n.radius * n.area![0], 0.22, 0.02, 'the flame, shut');
  assert.ok(n.radius * n.area![1] < 0.32, 'the flame, open');
});

test('the quick helpers the rebuilt jets are drawn with give exactly what the plain ones do', async () => {
  const { crSeg, crRun, edgesAt, sameplace } = await import('../../src/aircraft/models/kit');
  type P = [number, number];
  // a dented ring, some of its corners level with each other and on round numbers
  const ring = Array.from({ length: 90 }, (_, i): P => {
    const a = (i / 90) * Math.PI * 2, r = 1 + 0.35 * Math.cos(3 * a);
    return [Math.round(r * Math.cos(a) * 20) / 20, Math.round(r * Math.sin(a) * 20) / 20];
  });
  for (let i = 0; i < 87; i++) {
    const p = ring.slice(i, i + 4) as [P, P, P, P], run: P[] = [];
    crRun(...p, 0, 7, run);
    assert.deepEqual(run, Array.from({ length: 7 }, (_, k) => crSeg(...p, k / 7, [0, 0])));
  }
  const near = edgesAt(ring);
  for (let k = -70; k <= 70; k++) {
    const x = k / 50, hit = (i: number) => (ring[i][0] - x) * (ring[(i + 1) % 90][0] - x) <= 0, want = ring.map((_, i) => i).filter(hit);
    assert.deepEqual(near(x).filter(hit), want, `edges at ${x}`);
    assert.ok(near(x).length < 45, 'and only a few to look through');
  }
  const pts = new THREE.BufferAttribute(new Float32Array(9000).map((_, i) => Math.sin(i * 12.9898) * (i % 3 ? 0.01 : 0.02)), 3), seen = new Map<string, number>(), id = sameplace(pts, 1000);
  for (let i = 0; i < pts.count; i++) {
    const k = [pts.getX(i), pts.getY(i), pts.getZ(i)].map((v) => Math.round(v * 1000) + 0).join();
    if (!seen.has(k)) seen.set(k, i);
    assert.equal(id[i], seen.get(k));
  }
  assert.ok(seen.size > 100 && seen.size < pts.count, `${seen.size} places`);
});

test('cutting a hole in the skin loses none of it and leaves far parts alone', async () => {
  const { cut, below } = await import('../../src/aircraft/models/f16Gear');
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const box = (x0: number, x1: number, y0: number, y1: number) => [below(V(-1, 0, 0), -x0), below(V(1, 0, 0), x1), below(V(0, -1, 0), -y0), below(V(0, 1, 0), y1)];
  const area = (g: THREE.BufferGeometry) => {
    const p = g.attributes.position as THREE.BufferAttribute, ix = g.index!, at = (i: number) => new THREE.Vector3().fromBufferAttribute(p, ix.getX(i));
    let sum = 0;
    for (let i = 0; i < ix.count; i += 3) sum += new THREE.Triangle(at(i), at(i + 1), at(i + 2)).getArea();
    return sum;
  };
  // (a small sheet, and one with more points than 16-bit numbers can count)
  for (const n of [7, 260]) {
    const sheet = new THREE.PlaneGeometry(2, 2, n, n), size = sheet.index!.count;
    assert.equal(cut(sheet, box(1.001, 2, -1, 1)), null, 'a box just beside it takes nothing');
    assert.equal(sheet.index!.count, size);
    const piece = cut(sheet, box(-0.31, 0.42, -0.23, 0.57))!;
    assert.ok(Math.abs(area(piece) - 0.73 * 0.8) < 1e-4, `the piece: ${area(piece)}`);
    assert.ok(Math.abs(area(sheet) - (4 - 0.73 * 0.8)) < 1e-4, `what is left: ${area(sheet)}`);
  }
});
