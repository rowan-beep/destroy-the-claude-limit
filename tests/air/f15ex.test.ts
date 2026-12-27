// The F-15EX's model, built in Node and measured: its published size, the fins and the canopy where photos
// of the jet have them, the square-ended tail fairings, and its weapons clear of the conformal tanks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import type { AirframeVisual } from '../../src/aircraft/models/visual';

// a stand-in canvas: the model paints textures (decals) these checks never look at
const noop = (): unknown =>
  new Proxy(function () {}, { get: (_t, k) => (k === 'width' || k === 'height' ? 64 : k === 'data' ? new Uint8ClampedArray(64 * 64 * 4) : noop()), apply: () => noop() });
(globalThis as Record<string, unknown>).document ??= {
  createElement: () => ({ width: 64, height: 64, style: {}, getContext: () => noop(), toDataURL: () => '' }),
};

const near = (a: number, b: number, tol: number, what: string) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a.toFixed(3)} (want ${b} +- ${tol})`);

async function build(): Promise<{ pts: THREE.Vector3[]; nozzles: AirframeVisual['nozzles']; spec: (typeof import('../../src/aircraft/specs'))['SPECS']['F15EX'] }> {
  const visual = await import('../../src/aircraft/models/visual');
  const common = await import('../../src/aircraft/models/common');
  const { buildF15EX } = await import('../../src/aircraft/models/f15ex');
  const { SPECS } = await import('../../src/aircraft/specs');
  const spec = SPECS.F15EX;
  const v = new visual.AirframeVisual({ type: 'F15EX', spec, callsign: 'T', stations: [], team: 'blue' } as never);
  common.takeMainWing();
  buildF15EX(v);
  v.wingSections = common.takeMainWing();
  v.root.updateMatrixWorld(true);
  const inv = v.body.matrixWorld.clone().invert();
  const gear = new Set<THREE.Object3D>();
  for (const g of v.gear) g.pivot.traverse((o) => gear.add(o));
  const pts: THREE.Vector3[] = [];
  v.body.traverse((o) => {
    const m = o as THREE.Mesh;
    // the painted airframe only (and its moving surfaces)
    if (!m.isMesh || gear.has(m) || m.material !== v.paintMat) return;
    const M = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld);
    const p = m.geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const q = new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(M);
      assert.ok(Number.isFinite(q.x + q.y + q.z), 'NaN in the airframe');
      pts.push(q);
    }
  });
  return { pts, nozzles: v.nozzles, spec };
}

test('F-15EX: the model is the published size, and its fins, canopy and tail are where the photos have them', async () => {
  const { pts, nozzles } = await build();
  const ext = (k: 'x' | 'y' | 'z', sel: (p: THREE.Vector3) => boolean = () => true) => {
    let lo = Infinity, hi = -Infinity;
    for (const p of pts) if (sel(p)) { lo = Math.min(lo, p[k]); hi = Math.max(hi, p[k]); }
    return [lo, hi] as const;
  };
  const [z0, z1] = ext('z'), [x0, x1] = ext('x');
  near(z1 - z0, 19.45, 0.05, 'length (63.8 ft)');
  near(x1 - x0, 13.05, 0.05, 'span (42.8 ft)');
  near(x1 + x0, 0, 0.01, 'symmetry');
  // the stabilators: 28 ft 3 in across
  const [, st] = ext('x', (p) => p.z > 7.5 && p.y < 0.2);
  near(st, 4.305, 0.02, 'stabilator half span');
  // the fins: the leading edge's sweep between 1 m and 3 m up, upright, 3.5 m apart
  const fin = (y: number) => ext('z', (p) => Math.abs(p.y - y) < 0.12 && Math.abs(Math.abs(p.x) - 1.78) < 0.08);
  const sweep = (Math.atan2(fin(3)[0] - fin(1)[0], 2) * 180) / Math.PI;
  near(sweep, 36.7, 3, 'fin leading edge sweep');
  near(fin(3)[0], 7.2, 0.2, 'fin leading edge 3 m up');
  // the canopy's crown: the turtle deck right behind the glass, no hump further aft
  const top = (z: number) => ext('y', (p) => Math.abs(p.z - z) < 0.12 && Math.abs(p.x) < 0.05)[1];
  near(top(0.2), 0.81, 0.05, 'spine at z 0.2');
  // the radome's depth, off a side photo of the jet with its camera solved (0.51 m at z -9.28, 0.67 at -9, 0.80 at -8.72)
  for (const z of [-9.2, -8.7]) {
    // (at the ring of the mesh nearest z)
    const at = pts.reduce((b, p) => (Math.abs(p.z - z) < Math.abs(b - z) ? p.z : b), Infinity);
    const [lo, hi] = ext('y', (p) => Math.abs(p.z - at) < 0.01);
    const photo = at < -9 ? 0.51 + (at + 9.28) * 0.57 : 0.67 + (at + 9) * 0.46;
    near(hi - lo, photo, 0.05, `radome depth at z ${at.toFixed(2)}`);
  }
  // the intakes' top lip: nodded down, well forward
  const [lipZ] = ext('z', (p) => Math.abs(p.x) > 1.4 && Math.abs(p.x) < 1.5 && p.y > 0.4);
  near(lipZ, -4.42, 0.08, 'intake top lip');
  // and the cowl lip at the bottom of the mouth
  const [cowlZ] = ext('z', (p) => Math.abs(p.x) > 0.95 && Math.abs(p.x) < 1.25 && p.y > -0.75 && p.y < -0.6 && p.z < -1.5);
  near(cowlZ, -2.32, 0.05, 'intake bottom lip');
  // between the engines the body has a flat floor, above and below
  const floor = pts.filter((p) => Math.abs(p.z - 5.3) < 0.05 && Math.abs(p.x) < 0.09 && p.y > 0).map((p) => p.y);
  assert.ok(floor.length > 2 && Math.max(...floor) - Math.min(...floor) < 0.02, 'flat valley between the engines');
  // the tail fairings end square at z 9, deep to the end, not in a point
  const [by0, by1] = ext('y', (p) => Math.abs(p.z - 9) < 0.02 && p.x > 1.5 && p.x < 1.8);
  assert.ok(by1 - by0 > 0.35, `tail fairing's end ${(by1 - by0).toFixed(2)} m deep`);
  near(ext('z', (p) => p.x > 1.5 && p.x < 1.8 && p.y > -0.06 && p.y < 0.08)[1], 9.16, 0.03, 'the lower antenna behind it');
  // beside the nozzles the fairing is a wedge: its inner side slopes down to a low nose, no square box
  const slope = ext('y', (p) => p.z > 7.7 && p.z < 7.9 && p.x > 1.25 && p.x < 1.42)[1];
  assert.ok(slope < 0.02, `tail fairing's inner nose ${slope.toFixed(2)} m up`);
  // and the painted body stops at the black rings: nothing painted stands between the nozzles
  assert.equal(pts.filter((p) => Math.abs(p.x) < 0.2 && p.z > 7.1 && p.y < 1).length, 0, 'painted parts between the nozzles');
  near(nozzles.length, 2, 0, 'nozzles');
  for (const n of nozzles) {
    near(Math.abs(n.pos.x), 0.72, 0.01, 'nozzle axis');
    near(n.area![0], 0.694, 0.01, 'nozzle closed');
    assert.ok(n.area![1] > 1.1, 'nozzle open');
    near(n.swing!, 0.5, 0, 'two seconds end to end');
  }
});

test('F-15EX: the two missiles under each conformal tank do not overlap, and the gun opens in the shoulder fairing', async () => {
  const { pts, spec } = await build();
  const { storeCenterY, storeRadius, STORE_LENGTH_AIM120 } = { ...(await import('../../src/aircraft/models/stores')), STORE_LENGTH_AIM120: 3.66 };
  for (const [f, a] of [[5, 6], [9, 8]]) {
    const F = spec.stations.find((s) => s.id === f)!, A = spec.stations.find((s) => s.id === a)!;
    assert.ok(A.pos[2] - F.pos[2] > STORE_LENGTH_AIM120, `stations ${f} and ${a}: ${(A.pos[2] - F.pos[2]).toFixed(2)} m apart`);
    for (const s of [F, A]) {
      let low = Infinity;
      for (const p of pts) if (p.x * Math.sign(s.pos[0]) > 1.85 && Math.abs(p.z - s.pos[2]) < 1.2 && p.x * Math.sign(s.pos[0]) < 2.1) low = Math.min(low, p.y);
      assert.ok(storeCenterY(s, 'AIM120D') + storeRadius('AIM120D') <= low + 0.1, `station ${s.id}: missile inside the tank`);
    }
  }
  const [gx, gy, gz] = spec.gun.port;
  let d = Infinity;
  for (const p of pts) d = Math.min(d, Math.hypot(p.x - gx, p.y - gy, p.z - gz));
  assert.ok(d < 0.12, `gun port ${d.toFixed(2)} m off the airframe`);
});

test('F-15EX: the wing, tailplanes and fins are as thick as the real sections, and the belly is rounded between the intakes', async () => {
  const { pts } = await build();
  // thickness of a panel: its points near a span station and depth, highest less lowest
  const thick = (k: 'x' | 'y', sel: (p: THREE.Vector3) => boolean) => {
    const v = pts.filter(sel).map((p) => p[k]);
    assert.ok(v.length > 1, 'no points there');
    return Math.max(...v) - Math.min(...v);
  };
  near(thick('y', (p) => p.x > 2.4 && p.x < 3 && p.z > 7.2 && p.z < 8.4 && Math.abs(p.y + 0.09) < 0.2), 0.112, 0.015, 'tailplane thickness');
  near(thick('x', (p) => p.x > 1.5 && p.x < 2 && p.y > 1.4 && p.y < 2 && p.z > 6 && p.z < 8), 0.106, 0.02, 'fin thickness');
  // the wing root's trailing edge hangs low: its top at the flap, 2.2 m out
  const flap = pts.filter((p) => Math.abs(p.x - 2.4) < 0.25 && p.z > 4.1 && p.z < 4.5 && p.y > 0.2 && p.y < 0.7).map((p) => p.y);
  assert.ok(Math.max(...flap) < 0.45, `the wing root's rear top is at ${Math.max(...flap).toFixed(3)} (under 0.45)`);
  // between the intakes the body is an egg, not a box: half a metre down it is under 0.35 m to each side
  const low = pts.filter((p) => p.z > -4 && p.z < -2.9 && p.y < -0.48 && p.y > -0.54 && Math.abs(p.x) < 0.65).map((p) => Math.abs(p.x));
  assert.ok(low.length > 0 && Math.max(...low) < 0.35, 'the belly between the intakes is rounded');
});

test('F-15EX: the painted details lie on the jet, and the raised ones stand on its skin', async () => {
  const { DETAILS } = await import('../../src/aircraft/models/f15exDetails');
  assert.ok(DETAILS.length > 300, 'the details are all there: ' + DETAILS.length);
  for (const [canvas, , kind, v] of DETAILS) {
    assert.ok(v.length >= 2 && v.length % 2 === 0, kind + ': pairs of numbers');
    for (let i = 0; i < v.length; i += 2) {
      const [x, y, z] = canvas === 's' ? [0, v[i + 1], v[i]] : [v[i], 0, v[i + 1]];
      assert.ok(Math.abs(x) < 6.53 && y > -1 && y < 4 && z > -9.9 && z < 9.7, kind + ' off the jet at ' + [x, y, z].join(', '));
    }
  }
  const { pts } = await build();
  const at = (x: number, z: number, r: number) => pts.filter((p) => Math.hypot(p.x - x, p.z - z) < r);
  // the six-sided fairing (at one of its rear corners) hangs 5-10 cm under the belly, and the tanks' scoops stand out of their sides
  const under = Math.min(...at(0.11, 0.095, 0.035).map((p) => p.y)), belly = Math.min(...at(0, 0.6, 0.15).map((p) => p.y));
  assert.ok(belly - under > 0.03 && belly - under < 0.14, 'belly fairing ' + (belly - under).toFixed(3));
  const side = Math.max(...pts.filter((p) => Math.abs(p.z - 3.4) < 0.1 && Math.abs(p.y + 0.3) < 0.05).map((p) => p.x));
  near(side, 2.19, 0.03, 'tank scoop');
});

test('F-15EX: the nozzle petals are stiff plates that swing about the ring, and the tiles inside slide straight in', async () => {
  const { nozzleF15EX } = await import('../../src/aircraft/models/nozzles');
  const z0 = 6.98, nz = nozzleF15EX({ cx: 0, cy: 0, z0, z1: 7.96, r0: 0.583, r1: 0.48, floor: 5.68 });
  type Pt = [THREE.Vector3, THREE.Vector3];
  const both = (g: THREE.BufferGeometry): Pt[] => {
    const p = g.attributes.position, q = g.morphAttributes.position![0];
    assert.equal(p.count, q.count);
    return Array.from({ length: p.count }, (_, i) => [new THREE.Vector3().fromBufferAttribute(p, i), new THREE.Vector3().fromBufferAttribute(q, i)]);
  };
  const r = (v: THREE.Vector3) => Math.hypot(v.x, v.y);
  const out = both(nz.outer);
  for (const [c, o] of out) assert.ok(Number.isFinite(r(c) + c.z + r(o) + o.z), 'NaN in the nozzle');
  // the exit: the petals' tips 0.33 m out closed, 0.53 m open
  const tips = out.filter(([c]) => c.z > z0 + 0.945 && Math.abs(c.x) < 0.09 && c.y > 0);
  near(Math.max(...tips.map(([c]) => r(c))), 0.335, 0.01, 'closed exit');
  near(Math.max(...tips.map(([, o]) => r(o))), 0.532, 0.012, 'open exit');
  // the top petal: its outside keeps its shape (nothing bends or stretches), and it swings 14.8 degrees about its root
  const d = nz.outer.getAttribute('nzd'), petal = out.filter((_, i) => d.getZ(i) > 0.5 && d.getY(i) >= 0.192 - 1e-6).slice(0, 180);
  assert.ok(petal.length > 100, 'petal points: ' + petal.length);
  for (let i = 0; i < petal.length; i += 7)
    for (let j = i + 1; j < petal.length; j += 11) near(petal[i][0].distanceTo(petal[j][0]), petal[i][1].distanceTo(petal[j][1]), 1e-4, 'petal stays stiff');
  const root = petal.reduce((a, b) => (b[0].z < a[0].z ? b : a)), same = petal.filter(([c]) => Math.abs(c.x - root[0].x) < 0.06), tip = same.reduce((a, b) => (b[0].z > a[0].z ? b : a));
  const dir = (k: 0 | 1) => Math.atan2(tip[k].y - root[k].y, tip[k].z - root[k].z);
  near(((dir(1) - dir(0)) * 180) / Math.PI, 14.8, 0.3, 'petal swing');
  // the tiles near the exit move out level, every point of a tile by the same amount
  const tile = both(nz.inner).filter(([c]) => c.z > z0 + 0.3);
  assert.ok(tile.length > 500);
  for (const [c, o] of tile) near(c.distanceTo(o), Math.hypot(0.195, 0.025), 2e-3, 'tile slides');
});

test('F-15EX: the petals lap over each other, open, closed and halfway', async () => {
  const { nozzleF15EX } = await import('../../src/aircraft/models/nozzles');
  const g = nozzleF15EX({ cx: 0, cy: 0, z0: 6.98, z1: 7.96, r0: 0.583, r1: 0.48, floor: 5.68 }).outer;
  const p = g.attributes.position, q = g.morphAttributes.position![0], d = g.getAttribute('nzd');
  for (const open of [0, 0.5, 1]) {
    const at = (i: number) => new THREE.Vector3().fromBufferAttribute(p, i).lerp(new THREE.Vector3().fromBufferAttribute(q, i), open);
    // each petal's outside, by petal (the grid is 18 rows of 10, left edge first)
    const ids: number[] = [];
    for (let i = 0; i < p.count; i++) if (d.getZ(i) > 0.5 && d.getY(i) >= 0.192 - 1e-6) ids.push(i);
    assert.equal(ids.length, 12 * 18 * 10);
    const grid = (k: number) => Array.from({ length: 18 }, (_, row) => Array.from({ length: 10 }, (_, c) => at(ids[((k + 12) % 12) * 180 + row * 10 + c])));
    const me = grid(0), next = grid(1);
    for (let row = 0; row < 11; row++) {
      // (as far as the cut corners) my right edge stands over the next petal's surface at the same angle
      const e = me[row][9], ang = Math.atan2(e.x, e.y);
      const a = next[row].map((v) => Math.atan2(v.x, v.y)), c = a.findIndex((v, i) => i > 0 && v >= ang && a[i - 1] <= ang);
      assert.ok(c > 0, `row ${row}: no lap at ${open}`);
      const f = (ang - a[c - 1]) / (a[c] - a[c - 1]), under = Math.hypot(next[row][c - 1].x, next[row][c - 1].y) * (1 - f) + Math.hypot(next[row][c].x, next[row][c].y) * f;
      const gap = Math.hypot(e.x, e.y) - under;
      assert.ok(gap > 0 && gap < 0.04, `row ${row}, open ${open}: the edge is ${(gap * 1000).toFixed(1)} mm over the next petal`);
    }
  }
});

test('F-15EX: the pods under the intakes hang where the real ones do, from mounts that reach the trunk', async () => {
  const visual = await import('../../src/aircraft/models/visual');
  const common = await import('../../src/aircraft/models/common');
  const { buildF15EX } = await import('../../src/aircraft/models/f15ex');
  const { SPECS } = await import('../../src/aircraft/specs');
  const v = new visual.AirframeVisual({ type: 'F15EX', spec: SPECS.F15EX, callsign: 'T', stations: [], team: 'blue' } as never);
  common.takeMainWing();
  buildF15EX(v);
  common.takeMainWing();
  const box = [new THREE.Box3(), new THREE.Box3()];
  v.body.traverse((o) => {
    if (o.name !== 'pod') return;
    const g = (o as THREE.Mesh).geometry;
    g.computeBoundingBox();
    box[g.boundingBox!.min.x < 0 ? 0 : 1].union(g.boundingBox!);
  });
  const [l, r] = box;
  near(l.min.z - r.min.z, 0.08, 0.015, 'the right nose ahead of the left one');
  near((l.min.x + l.max.x) / 2, -1.21, 0.005, 'left pod across');
  near((r.min.x + r.max.x) / 2, 1.21, 0.005, 'right pod across');
  near(r.max.z - r.min.z, 1.99, 0.02, 'right pod length');
  for (const b of box) assert.ok(b.max.y - b.min.y > 0.6, 'the mount reaches up to the trunk');
  // the two mounts are the same, mirrored: every point above the pods has its twin on the other side
  const above = [new Set<string>(), new Set<string>()], top = Math.min(l.max.y, r.max.y) - 0.3;
  v.body.traverse((o) => {
    if (o.name !== 'pod') return;
    const p = (o as THREE.Mesh).geometry.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > top) above[p.getX(i) < 0 ? 0 : 1].add([Math.abs(p.getX(i)), p.getY(i), p.getZ(i)].map((n) => n.toFixed(3)).join());
  });
  assert.ok(above[0].size > 60, 'mount points: ' + above[0].size);
  assert.deepEqual([...above[0]].sort(), [...above[1]].sort());
});

test('F-15EX: the gear, its doors, the hook, the speedbrake jack and the intakes move like the real ones', async () => {
  const visual = await import('../../src/aircraft/models/visual');
  const common = await import('../../src/aircraft/models/common');
  const { buildF15EX } = await import('../../src/aircraft/models/f15ex');
  const { Aircraft } = await import('../../src/aircraft/aircraft');
  const ac = new Aircraft('F15EX', 'blue', 'T');
  const fm = ac.fm;
  const t = new visual.AirframeVisual(ac);
  common.takeMainWing();
  buildF15EX(t);
  t.wingSections = common.takeMainWing();
  t.mergeStatic();
  // (a jet in the game is a copy of the template: its moving parts must be its own)
  const v = t.cloneFor(ac);
  const run = (s: number) => { for (let k = 0; k < s * 20; k++) v.update(0.05); v.root.updateMatrixWorld(true); };
  const body = (o: THREE.Object3D, p = new THREE.Vector3()) => v.body.worldToLocal(o.localToWorld(p.clone()));
  fm.onGround = true;
  fm.gearPos = 1;
  fm.throttleLever = 0.5;
  run(1);
  // the wheels: 6.5 m and 11.95 m behind the nose's tip (a photo of the jet), where the flight model has them
  const legs = v.gear.filter((g) => g.rig);
  const wheels = legs.map((g) => body(g.rig!.wheels[0]));
  near(wheels[0].z, -3.32, 0.03, 'nose wheel');
  near(wheels[0].z, ac.spec.gear.nose, 0.03, 'nose wheel and flight model');
  for (const w of wheels.slice(1)) {
    near(w.z, ac.spec.gear.main, 0.03, 'main wheel and flight model');
    near(Math.abs(w.x), ac.spec.gear.track, 0.05, 'track');
    near(w.y - 0.438, -ac.spec.gear.height, 0.01, 'tyre on the ground');
  }
  near(wheels[0].y - 0.279, -ac.spec.gear.height, 0.01, 'nose tyre on the ground');
  // the big doors are shut again with the gear down, open while the legs travel, and everything is in with it up
  const big = v.gear.filter((g) => g.cycle);
  assert.equal(big.length, 5);
  // (the skin cut out under each shut door shows in its place: see f15exBays.ts)
  const plug = (o: THREE.Object3D) => 'shown' in o;
  assert.ok(big.every((g) => !g.pivot.visible && g.hideWhenUp.every((o) => (plug(o) ? o.visible : !o.visible))), 'bay doors shut, gear down');
  // off the ground the oleos come out: the mains hang 24 cm lower, the nose wheel 28, on the copy as well; on the way down
  // to the runway they never reach through it
  fm.onGround = false;
  fm.agl = 500;
  run(3);
  near(body(legs[1].rig!.wheels[0]).y, -2.043, 0.01, 'main axle, oleo out');
  near(body(legs[0].rig!.wheels[0]).y, -2.22, 0.01, 'nose axle, oleo out');
  for (const h of [0.4, 0.2, 0.05, 0]) {
    fm.agl = ac.spec.gear.height + h;
    run(1);
    for (const [k, g] of legs.entries()) assert.ok(body(g.rig!.wheels[0]).y - (k ? 0.438 : 0.279) > -ac.spec.gear.height - h - 0.01, `a wheel reaches under the runway from ${h} m up`);
  }
  fm.agl = 500;
  fm.gearPos = 0.5;
  run(0.2);
  assert.ok(big.every((g) => g.pivot.visible && Math.abs(g.pivot.quaternion.w) > 0.999), 'bay doors wide open half way');
  fm.gearPos = 0.03;
  run(0.2);
  // folded, the main wheels lie flat: their axles stand up
  for (const g of legs.slice(1)) {
    const a = body(g.rig!.wheels[0], new THREE.Vector3(1, 0, 0)).sub(body(g.rig!.wheels[0]));
    assert.ok(Math.abs(a.y) > 0.97, `main wheel flat in its bay: axle y ${a.y.toFixed(2)}`);
  }
  fm.gearPos = 0;
  run(0.2);
  assert.ok(v.gear.every((g) => !g.pivot.visible), 'all in');
  // the hook: 57 deg down in the air, its point on the runway (not through it) on the ground
  const hook = v.movers.find((m) => m.drive === 'hook')!;
  const tip = () => body(hook.pivot, hook.tip!.clone().sub(hook.pivot.position));
  near(tip().y, -0.1, 0.01, 'hook stowed');
  fm.hookDown = true;
  run(2);
  assert.ok(tip().y < -2.1 && hook.show.every((o) => o.visible), `hook down: ${tip().y.toFixed(2)}`);
  near(tip().z, ac.spec.gear.main + 4.6, 0.15, 'the hook is where the wire is caught');
  fm.onGround = true;
  fm.gearPos = 1;
  fm.groundPitch = 8;
  run(1);
  const p = (8 * Math.PI) / 180;
  const h = tip().y * Math.cos(p) - tip().z * Math.sin(p);
  assert.ok(h > -ac.spec.gear.height - 0.01, `hook above the deck, nose high: ${h.toFixed(2)}`);
  fm.groundPitch = 0;
  fm.hookDown = false;
  run(2);
  near(tip().y, -0.1, 0.01, 'hook stowed again');
  assert.equal(t.movers[0].pivot.quaternion.w, 1, 'the template itself never moves');
  // the canopy stays shut, in one piece with the windscreen, parked or not (the owner's choice)
  assert.deepEqual(v.movers.map((m) => m.drive), ['hook']);
  assert.equal(v.canopy!.parent, v.body);
  // the speedbrake's jack and well: there only with the brake open, the jack reaching from one to the other
  const s = v.speedbrake!.strut!;
  assert.ok(!s.barrel.visible);
  fm.speedbrakePos = 1;
  run(0.1);
  assert.ok(s.barrel.visible && s.rod.visible && v.speedbrake!.show!.every((o) => o.visible));
  const gap = s.base.distanceTo(body(v.speedbrake!.pivot, s.at));
  assert.ok(gap > s.len && gap < 2 * s.len, `jack ${gap.toFixed(2)} m`);
  // the intakes: down with the gear, level in fast flight, down again nose high
  const tilt = () => v.inletMorphs[0].morphTargetInfluences![0];
  assert.ok(v.inletMorphs.length >= 3);
  fm.rpm.fill(1);
  run(2);
  near(tilt(), 1, 1e-6, 'intakes down with the gear');
  fm.onGround = false;
  fm.gearPos = 0;
  fm.alpha = 0;
  run(2);
  near(tilt(), 0, 1e-6, 'intakes level');
  fm.alpha = 0.35;
  run(2);
  near(tilt(), 1, 1e-6, 'intakes down, nose high');
});

test('the other jets keep their gear as it was: no shutting bay doors, no turning legs, no hook or canopy parts', async () => {
  const visual = await import('../../src/aircraft/models/visual');
  const { Aircraft } = await import('../../src/aircraft/aircraft');
  const { buildGripen } = await import('../../src/aircraft/models/gripen');
  const v = new visual.AirframeVisual(new Aircraft('GRIPEN', 'blue', 'T'));
  buildGripen(v);
  assert.ok(v.gear.length > 3 && v.gear.every((g) => !g.cycle && !g.lead && !g.twist));
  assert.equal(v.movers.length + v.inletMorphs.length, 0);
});

test('F-15EX: the gear and its doors swing clear of the pods under the intakes, and of each other', async () => {
  const visual = await import('../../src/aircraft/models/visual');
  const common = await import('../../src/aircraft/models/common');
  const { buildF15EX } = await import('../../src/aircraft/models/f15ex');
  const { Aircraft } = await import('../../src/aircraft/aircraft');
  const ac = new Aircraft('F15EX', 'blue', 'T');
  const v = new visual.AirframeVisual(ac);
  common.takeMainWing();
  buildF15EX(v);
  common.takeMainWing();
  // the pods as cylinders: body radius round their axis, nose to tail
  const pods: { x: number; y: number; r: number; z0: number; z1: number }[] = [];
  v.body.traverse((o) => {
    if (o.name !== 'pod') return;
    const b = new THREE.Box3().setFromBufferAttribute((o as THREE.Mesh).geometry.getAttribute('position') as THREE.BufferAttribute);
    if (b.max.z - b.min.z < 1) return; // (the left pod's window)
    const r = (b.max.x - b.min.x) / 2;
    pods.push({ x: (b.min.x + b.max.x) / 2, y: b.min.y + r, r, z0: b.min.z, z1: b.max.z });
  });
  assert.equal(pods.length, 2);
  // where photos of an F-15EX have them
  const [left, right] = pods.sort((a, b) => a.x - b.x);
  near(left.z0, -2.33, 0.08, 'left pod nose');
  near(left.z1, 0.16, 0.08, 'left pod tail');
  near(right.z0, -2.36, 0.03, 'right pod nose');
  for (const p of pods) near(p.y, -1.22, 0.06, 'pod axis');
  // points all over the moving parts, every 4 cm at most
  const parts: { o: THREE.Mesh; pivot: THREE.Object3D; pts: THREE.Vector3[] }[] = [];
  for (const g of v.gear) {
    g.pivot.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const p = m.geometry.getAttribute('position'), ix = m.geometry.index, pts: THREE.Vector3[] = [];
      const at = (i: number) => new THREE.Vector3().fromBufferAttribute(p as THREE.BufferAttribute, ix ? ix.getX(i) : i);
      for (let i = 0; i < (ix ? ix.count : p.count); i += 3) {
        const a = at(i), b = at(i + 1), c = at(i + 2);
        const n = Math.max(1, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / 0.04));
        for (let j = 0; j <= n; j++) for (let k = 0; k <= n - j; k++) pts.push(a.clone().multiplyScalar(1 - (j + k) / n).addScaledVector(b, j / n).addScaledVector(c, k / n));
      }
      parts.push({ o: m, pivot: g.pivot, pts });
    });
  }
  ac.fm.onGround = false;
  ac.fm.agl = 500;
  let least = Infinity, between = 0.03, where = '';
  const q = new THREE.Vector3(), near3 = new THREE.Vector3(), tri = new THREE.Triangle();
  // each door's own triangles (skin, lining and hinges, not its rod), binned in its pivot's frame: whatever comes within 3 cm
  const C = 0.05, cell = (p: THREE.Vector3) => `${Math.floor(p.x / C)},${Math.floor(p.y / C)},${Math.floor(p.z / C)}`;
  v.root.updateMatrixWorld(true);
  const legs = v.gear.filter((g) => g.rig), doors = v.gear.filter((g) => !g.rig);
  const round = [[legs[0], doors.filter((d) => Math.abs(d.pivot.position.x) < 0.25)], [legs[2], doors.filter((d) => d.pivot.position.x > 0.25)]] as const;
  assert.deepEqual(round.map((r) => r[1].length), [2, 3]);
  const grids = new Map(round.flatMap(([, ds]) => ds).map((d) => {
    const xyz: number[] = [], bins = new Map<string, number[]>(), inv = d.pivot.matrixWorld.clone().invert(), p = new THREE.Vector3();
    for (const { o, pivot } of parts) {
      if (pivot !== d.pivot || o.userData.rodAt) continue;
      const a = o.geometry.getAttribute('position') as THREE.BufferAttribute, ix = o.geometry.index, M = inv.clone().multiply(o.matrixWorld);
      for (let i = 0; i < (ix ? ix.count : a.count); i++) xyz.push(...p.fromBufferAttribute(a, ix ? ix.getX(i) : i).applyMatrix4(M).toArray());
    }
    for (let i = 0; i < xyz.length; i += 9) {
      const [lo, hi] = [Math.min, Math.max].map((f, e) => [0, 1, 2].map((k) => Math.floor((f(xyz[i + k], xyz[i + 3 + k], xyz[i + 6 + k]) + (e ? 0.03 : -0.03)) / C)));
      for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) {
        const k = `${x},${y},${z}`, l = bins.get(k);
        if (l) l.push(i);
        else bins.set(k, [i]);
      }
    }
    return [d, { xyz, bins }] as const;
  }));
  for (let gp = 1; gp > 0.02; gp -= 0.04) {
    ac.fm.gearPos = gp;
    v.update(0.05);
    v.root.updateMatrixWorld(true);
    const inv = v.body.matrixWorld.clone().invert();
    // the right main leg and the nose leg, wheels, against the doors round them
    for (const [leg, near] of round) for (const d of near) {
      if (!d.pivot.visible) continue;
      const g = grids.get(d)!, to = d.pivot.matrixWorld.clone().invert();
      for (const t of parts) {
        if (t.pivot !== leg.pivot) continue;
        const m = to.clone().multiply(t.o.matrixWorld);
        for (const s of t.pts) {
          q.copy(s).applyMatrix4(m);
          for (const i of g.bins.get(cell(q)) ?? []) {
            tri.a.fromArray(g.xyz, i);
            tri.b.fromArray(g.xyz, i + 3);
            tri.c.fromArray(g.xyz, i + 6);
            const c = tri.closestPointToPoint(q, near3).distanceTo(q);
            if (c < between) { between = c; where = `door at ${d.pivot.position.toArray().map((x) => x.toFixed(2))}, gear ${gp.toFixed(2)}`; }
          }
        }
      }
    }
    for (const t of parts) {
      if (!t.pivot.visible) continue;
      const m = inv.clone().multiply(t.o.matrixWorld);
      for (const s of t.pts) {
        q.copy(s).applyMatrix4(m);
        for (const p of pods) {
          const dz = Math.max(p.z0 - q.z, 0, q.z - p.z1), dr = Math.hypot(q.x - p.x, q.y - p.y) - p.r;
          least = Math.min(least, dz > 0 ? Math.hypot(dz, Math.max(dr, 0)) : dr);
        }
      }
    }
  }
  assert.ok(between > 0.005, `a leg to its doors: ${(between * 100).toFixed(1)} cm, ${where}`);
  assert.ok(least > 0.08, `gear to pod: ${(least * 100).toFixed(0)} cm`);
});

test('F-15EX: plain grey from the factory, the two-tone camouflage a skin for this jet alone, grey intakes', async () => {
  const visual = await import('../../src/aircraft/models/visual');
  const common = await import('../../src/aircraft/models/common');
  const { paintAirframe } = await import('../../src/aircraft/models');
  const { buildF15EX } = await import('../../src/aircraft/models/f15ex');
  const { buildF16 } = await import('../../src/aircraft/models/f16');
  const { WRAPS, wrapsFor, defaultPaint, randomPaint } = await import('../../src/aircraft/models/paint');
  const { SPECS, AIRCRAFT_TYPES } = await import('../../src/aircraft/specs');
  type Skin = THREE.MeshStandardMaterial & { userData: { skinUniforms: Record<string, THREE.IUniform> } };
  // only the F-15EX's paint shop lists it, and no random paint job hands it to another jet
  for (const t of AIRCRAFT_TYPES) assert.equal(wrapsFor(t).some((w) => w.id === 'eagle'), t === 'F15EX', t);
  assert.equal(wrapsFor('F16').length, WRAPS.filter((w) => !w.only).length);
  for (let i = 0; i < 400; i++) assert.notEqual(randomPaint().wrap, 'eagle');
  const eagle = WRAPS.find((w) => w.id === 'eagle')!;
  const cfg = { ...defaultPaint(), mode: 'wrap' as const, wrap: eagle.id, color: eagle.a, color2: eagle.b };
  const worn = (type: 'F15EX' | 'F16', make: (v: AirframeVisual) => void) => {
    const v = new visual.AirframeVisual({ type, spec: SPECS[type], callsign: 'T', stations: [], team: 'blue' } as never);
    common.takeMainWing();
    make(v);
    common.takeMainWing();
    v.mergeStatic(); // (as the game does)
    const base = v.paintMat as Skin;
    const on = () => {
      const s = new Set<THREE.Material>();
      v.body.traverse((o) => { const m = (o as THREE.Mesh).material as Skin | undefined; if (m?.userData?.skinUniforms && !m.userData.bare) s.add(m); });
      assert.equal(s.size, 1, 'one paint on the whole jet');
      return [...s][0] as Skin;
    };
    paintAirframe(v, cfg);
    if (type === 'F15EX') {
      // both pods and their mounts wear the same skin as the jet
      let pods = 0;
      const jet = on().userData.skinUniforms;
      v.body.traverse((o) => {
        const u = ((o as THREE.Mesh).material as Skin | undefined)?.userData?.skinUniforms;
        // (the same settings object, so the same colours whatever is picked; only the drawn markings are left out)
        if ((o as THREE.Mesh).material && ((o as THREE.Mesh).material as Skin).userData?.bare && u && ['customMode', 'customA', 'customB', 'customTex', 'brightness', 'paintTop', 'aoTex'].every((k) => u[k] === jet[k]) && u.skinBot !== jet.skinBot) pods++;
      });
      assert.ok(pods > 0, 'pods in the jet\'s paint');
    }
    const mode = on().userData.skinUniforms.customMode.value as number;
    paintAirframe(v, null);
    assert.equal(on(), base, 'back to the factory paint');
    return { v, base, mode };
  };
  const f15 = worn('F15EX', buildF15EX);
  assert.equal(f15.mode, 8);
  assert.equal(worn('F16', buildF16).mode, 0, 'another jet keeps its factory paint');
  // the factory paint: no patches, one neutral grey above and below
  const u = f15.base.userData.skinUniforms;
  assert.equal((u.camo.value as THREE.Vector4).w, 0);
  const top = u.paintTop.value as THREE.Color;
  assert.ok(top.equals(u.paintBot.value as THREE.Color));
  assert.ok(Math.max(top.r, top.g, top.b) / Math.min(top.r, top.g, top.b) < 1.2, 'a neutral grey');
  // the lining of the intakes is a darker shade of that grey, all the way in
  let lightest = 0;
  f15.v.body.traverse((o) => {
    const m = o as THREE.Mesh, mat = m.material as THREE.MeshStandardMaterial;
    if (!m.isMesh || mat.customProgramCacheKey?.() !== 'f15-intake-duct-v1') return;
    const c = m.geometry.attributes.color;
    for (let i = 0; i < c.count; i++) lightest = Math.max(lightest, c.getY(i) * mat.color.g);
  });
  near(lightest, 0.65 * top.g, 0.02, 'the lining at the lips');
});

test('F-15EX: the wing is one unbroken skin ahead of its flaps and ailerons', async () => {
  const visual = await import('../../src/aircraft/models/visual');
  const common = await import('../../src/aircraft/models/common');
  const { buildF15EX } = await import('../../src/aircraft/models/f15ex');
  const { SPECS } = await import('../../src/aircraft/specs');
  const v = new visual.AirframeVisual({ type: 'F15EX', spec: SPECS.F15EX, callsign: 'T', stations: [], team: 'blue' } as never);
  common.takeMainWing();
  buildF15EX(v);
  common.takeMainWing();
  v.root.updateMatrixWorld(true);
  const inv = v.body.matrixWorld.clone().invert();
  const at = new THREE.Vector3(), n = new THREE.Vector3();
  let seen = 0, edges = 0;
  v.body.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.material !== v.paintMat) return;
    const M = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld);
    const p = m.geometry.getAttribute('position'), q = m.geometry.getAttribute('normal');
    for (let i = 0; i < p.count; i++) {
      at.fromBufferAttribute(p, i).applyMatrix4(M);
      const x = Math.abs(at.x);
      // the top skin at the flap's root (the boom's wall, hidden in the wing, ends at 2.045) and at the kink, from behind the leading edge to just ahead of the hinge
      if (!((x > 2.046 && x < 2.08) || (x > 4.02 && x < 4.08)) || at.z < x - 2.1 || at.z > 4.4 || at.y < 0.34 || at.y > 0.75) continue;
      seen++;
      // (where two closed panels met, the edges' normals leaned sideways: the dark line)
      if (Math.abs(n.fromBufferAttribute(q, i).x) > 0.3) edges++;
    }
  });
  assert.ok(seen > 40, `${seen} points looked at`);
  assert.equal(edges, 0, 'no panel edge from the leading edge to the flaps');
});

test('F-15EX: the lit inside of a nozzle does not show between its petals, open, halfway or closed', async () => {
  const { nozzleF15EX } = await import('../../src/aircraft/models/nozzles');
  const z0 = 6.98, nz = nozzleF15EX({ cx: 0, cy: 0, z0, z1: 7.96, r0: 0.583, r1: 0.48, floor: 5.68 });
  const tris = (g: THREE.BufferGeometry, open: number) => {
    const p = g.attributes.position, q = g.morphAttributes.position![0], ix = g.index!;
    const at = (i: number) => new THREE.Vector3().fromBufferAttribute(p, i).lerp(new THREE.Vector3().fromBufferAttribute(q, i), open);
    const out: [THREE.Vector3, THREE.Vector3, THREE.Vector3][] = [];
    for (let i = 0; i < ix.count; i += 3) {
      const t: [THREE.Vector3, THREE.Vector3, THREE.Vector3] = [at(ix.getX(i)), at(ix.getX(i + 1)), at(ix.getX(i + 2))];
      // (only the top of the nozzle behind its ring is looked at)
      if (Math.max(...t.map((v) => v.y)) > 0.15 && Math.max(...t.map((v) => v.z)) > z0 - 0.1) out.push(t);
    }
    return out;
  };
  const hit = new THREE.Vector3(), ray = new THREE.Ray();
  const first = (list: ReturnType<typeof tris>) => {
    let d = Infinity;
    for (const [a, b, c] of list) if (ray.intersectTriangle(a, b, c, false, hit)) d = Math.min(d, hit.distanceTo(ray.origin));
    return d;
  };
  for (const open of [0, 0.5, 1]) {
    const shell = tris(nz.outer, open), lit = tris(nz.inner, open);
    // where the petals end now
    const tip = z0 + 0.93 + 0.03 * open;
    let leaks = 0, rays = 0;
    // points all over one petal and both its seams, looked at from behind, the side and slantwise along the seams
    for (let a = -17; a <= 17; a += 1.7)
      for (let z = z0 + 0.17; z < tip; z += 0.018)
        for (const [side, fwd] of [[0, 0], [1.2, 0], [-1.2, 0], [0, 1.3], [0.8, 1], [-0.8, 1], [1.6, 1.4], [-1.6, 1.4]]) {
          const A = (a * Math.PI) / 180, up = new THREE.Vector3(Math.sin(A), Math.cos(A), 0), across = new THREE.Vector3(Math.cos(A), -Math.sin(A), 0);
          // (the target is on the petal's outside; the eye is out from it, never looking in through the exit)
          const u = (z - z0 - 0.19) / 0.76, r = 0.56 + (0.335 - 0.56 + open * 0.197) * Math.max(0, u);
          const eye = up.clone().addScaledVector(across, side).add(new THREE.Vector3(0, 0, fwd)).normalize();
          ray.origin.copy(up).multiplyScalar(r).setZ(z).addScaledVector(eye, 0.08);
          if (ray.origin.z > tip) continue;
          ray.direction.copy(eye).negate();
          rays++;
          if (first(lit) < first(shell)) leaks++;
        }
    assert.ok(rays > 5000, `${rays} looks`);
    assert.equal(leaks, 0, `open ${open}: the glow shows in ${leaks} of ${rays} looks`);
  }
});

test('F-15EX: the body meets the canopy rail all the way back, no gap under it', async () => {
  const visual = await import('../../src/aircraft/models/visual');
  const common = await import('../../src/aircraft/models/common');
  const { sectionAt } = await import('../../src/aircraft/models/builder');
  const { buildF15EX } = await import('../../src/aircraft/models/f15ex');
  const { SPECS } = await import('../../src/aircraft/specs');
  const { setModelDensity } = await import('../../src/aircraft/models/kit');
  // the jets in the air, and the finer model the hangar and your own jet use: its rings lie elsewhere
  for (const density of [1, 2]) {
    const v = new visual.AirframeVisual({ type: 'F15EX', spec: SPECS.F15EX, callsign: 'T', stations: [], team: 'blue' } as never);
    common.takeMainWing();
    setModelDensity(density);
    try {
      buildF15EX(v);
    } finally {
      setModelDensity(1);
    }
    common.takeMainWing();
    v.root.updateMatrixWorld(true);
    // the skin's triangles around the glass's foot, in the body's frame (seen from above: x and z)
    const inv = v.body.matrixWorld.clone().invert(), tris: THREE.Vector3[][] = [];
    v.body.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || m.material !== v.paintMat) return;
      const M = inv.clone().multiply(m.matrixWorld), at = m.geometry.getAttribute('position'), ix = m.geometry.index;
      for (let i = 0; i < (ix ? ix.count : at.count); i += 3) {
        const t = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(at, ix ? ix.getX(i + k) : i + k).applyMatrix4(M));
        if (t.some((p) => p.y > 0.5 && p.z > -6.6 && p.z < -2.2 && Math.abs(p.x) < 0.7)) tris.push(t);
      }
    });
    const topAt = (x: number, z: number) => {
      let y = -9;
      for (const [a, b, c] of tris) {
        if (Math.min(a.z, b.z, c.z) > z || Math.max(a.z, b.z, c.z) < z) continue;
        const d = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z);
        if (Math.abs(d) < 1e-12) continue;
        const u = ((x - a.x) * (c.z - a.z) - (c.x - a.x) * (z - a.z)) / d, w = ((b.x - a.x) * (z - a.z) - (x - a.x) * (b.z - a.z)) / d;
        if (u >= -1e-6 && w >= -1e-6 && u + w <= 1 + 1e-6) y = Math.max(y, a.y + u * (b.y - a.y) + w * (c.y - a.y));
      }
      return y;
    };
    const gaps: string[] = [];
    let seen = 0;
    const tail = v.canopySections![v.canopySections!.length - 1].z;
    for (let z = -6.3; z <= tail + 0.04; z += 0.02) {
      const s = sectionAt(v.canopySections!, z);
      // the skin's height right under the rail (it must reach the strip along the glass's foot, 1.1 cm under the glass's edge)
      const x = s.w * 0.99, y = (s.y ?? 0) + 0.015;
      for (const sx of [-1, 1]) {
        seen++;
        const top = topAt(sx * (x + 0.005), z);
        if (top < y - 0.026) gaps.push(`${z.toFixed(2)}:${(y - 0.026 - top).toFixed(3)}`);
      }
    }
    assert.ok(seen > 300);
    assert.deepEqual(gaps, [], `the rail stands clear of the body (model density ${density})`);
  }
});

test('F-15EX: the gear folds as on the animated 3D model, and tucks away inside the skin', async () => {
  const visual = await import('../../src/aircraft/models/visual');
  const common = await import('../../src/aircraft/models/common');
  const { buildF15EX } = await import('../../src/aircraft/models/f15ex');
  const { Aircraft } = await import('../../src/aircraft/aircraft');
  const ac = new Aircraft('F15EX', 'blue', 'T');
  const v = new visual.AirframeVisual(ac);
  common.takeMainWing();
  buildF15EX(v);
  common.takeMainWing();
  const legs = v.gear.filter((g) => g.rig);
  const nose = legs.find((g) => g.rig!.hinge.x === 0)!, mains = legs.filter((g) => g.rig!.hinge.x !== 0);
  assert.equal(mains.length, 2);
  // the pins: the mains' slanted (outboard end higher and further forward), the nose leg's level and square
  for (const m of mains) {
    const s = Math.sign(m.rig!.hinge.x), a = m.axis;
    near(a.x, 0.958, 0.01, 'main pin across');
    near(a.y * s, 0.191, 0.02, 'main pin: outboard end up');
    near(a.z * s, -0.215, 0.01, 'main pin: outboard end forward');
    near(m.retractDeg, 90.3, 0.5, 'main swing');
    assert.equal(m.inboard ?? 0, 0);
  }
  near(nose.axis.x, 1, 1e-6, 'nose pin');
  near(nose.retractDeg, 99.1, 0.5, 'nose swing');
  // the wheels on their way up, where the model's are, a fifth, three fifths and all of the way (body frame, right side), with
  // the oleos out; the axles too: the main wheel is turned by its collar as the leg swings
  ac.fm.onGround = false;
  ac.fm.agl = 500;
  const frame = () => v.body.matrixWorld.clone().invert();
  const track: [number, number[], number[]][] = [[0.2, [1.327, -1.982, 1.641], [0.932, 0.032, -0.36]], [0.6, [1.027, -1.44, 0.949], [0.506, 0.552, -0.663]], [1, [0.748, -0.603, 0.783], [-0.016, 0.989, -0.148]]];
  for (const [k, c, a] of track) {
    // (the gear lever's place for that much of the swing)
    let lo = 0, hi = 1;
    for (let i = 0; i < 14; i++) {
      ac.fm.gearPos = (lo + hi) / 2;
      for (let j = 0; j < 30; j++) v.update(0.05);
      const done = (2 * Math.acos(Math.min(1, Math.abs(mains[0].pivot.quaternion.w))) * 180) / Math.PI / 90.3;
      if (done < k - 0.001) hi = ac.fm.gearPos;
      else lo = ac.fm.gearPos;
    }
    v.root.updateMatrixWorld(true);
    for (const m of mains) {
      const s = Math.sign(m.rig!.hinge.x), w = m.rig!.wheels[0], M = frame().multiply(w.matrixWorld);
      const p = new THREE.Vector3().applyMatrix4(M), x = new THREE.Vector3(1, 0, 0).applyMatrix4(M).sub(p);
      const off = p.distanceTo(new THREE.Vector3(s * c[0], c[1], c[2]));
      assert.ok(off < 0.045, `a main wheel is ${(off * 100).toFixed(1)} cm off the model's, ${k} of the way up: ${p.toArray().map((q) => q.toFixed(3))}`);
      assert.ok(x.dot(new THREE.Vector3(a[0], s * a[1], s * a[2])) > Math.cos((4 * Math.PI) / 180), `a main wheel is turned otherwise than the model's, ${k} of the way up: ${x.toArray().map((q) => q.toFixed(2))}`);
      // (only the collar below the leg's foot turns with it)
      assert.ok(m.rig!.turner && Math.abs(2 * Math.acos(Math.min(1, Math.abs(m.rig!.turner.quaternion.w))) - (k * Math.PI) / 2) < 0.03, 'the collar turns with the wheel');
    }
  }
  // stowed: the legs turn about their pins only (no rising into the bays), the main wheels lie flat with their outer
  // faces up, every part above the shut doors
  ac.fm.onGround = false;
  ac.fm.gearPos = 0.03;
  v.update(0.05);
  v.root.updateMatrixWorld(true);
  const inv = v.body.matrixWorld.clone().invert();
  const lowest = (o: THREE.Object3D) => {
    let lo = Infinity;
    o.traverse((x) => {
      const m = x as THREE.Mesh;
      if (!m.isMesh) return;
      const M = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld), p = m.geometry.getAttribute('position'), q = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) lo = Math.min(lo, q.fromBufferAttribute(p, i).applyMatrix4(M).y);
    });
    return lo;
  };
  for (const m of mains) {
    assert.ok(m.pivot.position.distanceTo(m.rig!.hinge) < 1e-6, 'a main leg rose off its pin');
    const s = Math.sign(m.rig!.hinge.x), w = m.rig!.wheels[0];
    // (the wheel's axle: its own x; outboard on the ground, so its outer face is -x on the left, +x on the right)
    const ax = new THREE.Vector3(1, 0, 0).transformDirection(w.matrixWorld).transformDirection(inv);
    assert.ok(Math.abs(ax.y) > Math.cos(12 * (Math.PI / 180)), `a main wheel does not lie flat (axle ${ax.y.toFixed(2)} up)`);
    assert.ok(s * ax.y > 0, 'a main wheel lies with its inner face up');
    assert.ok(lowest(m.pivot) > -0.845, `a main leg hangs below its shut doors: ${lowest(m.pivot).toFixed(3)}`);
    const c = new THREE.Vector3().setFromMatrixPosition(w.matrixWorld).applyMatrix4(inv);
    assert.ok(c.z > 0.6 && c.z < 1.6 && Math.abs(c.x) > 0.6 && Math.abs(c.x) < 1.0, `a main wheel stows outside its bay: ${c.toArray().map((x) => x.toFixed(2))}`);
  }
  assert.ok(nose.pivot.position.distanceTo(nose.rig!.hinge) < 1e-6, 'the nose leg rose off its pin');
  assert.ok(lowest(nose.rig!.wheels[0]) > -0.58, `the nose wheel hangs below its shut doors: ${lowest(nose.rig!.wheels[0]).toFixed(3)}`);
});

test('F-15EX: the main wheels have the cast hub on photographs of F-15EXs: a plate with fourteen holes, its rim bolts, a dark cap', async () => {
  const visual = await import('../../src/aircraft/models/visual');
  const common = await import('../../src/aircraft/models/common');
  const { buildF15EX } = await import('../../src/aircraft/models/f15ex');
  const { partMaterials } = await import('../../src/aircraft/models/parts');
  const { Aircraft } = await import('../../src/aircraft/aircraft');
  const v = new visual.AirframeVisual(new Aircraft('F15EX', 'blue', 'T'));
  common.takeMainWing();
  buildF15EX(v);
  common.takeMainWing();
  const mains = v.gear.filter((g) => g.rig && g.rig.hinge.x !== 0);
  assert.equal(mains.length, 2);
  for (const m of mains) {
    const w = m.rig!.wheels[0];
    const s = Math.sign(m.rig!.hinge.x);
    // the spoked hub every other jet has is gone from these wheels
    assert.equal(w.children.filter((c) => (c as THREE.Mesh).material === partMaterials().hub).length, 0);
    // the plate: points on a ray through a hole's centre (fourteen of them, one half a step from straight up) miss it; between holes they hit
    const meshes = w.children.filter((c) => (c as THREE.Mesh).isMesh) as THREE.Mesh[];
    const R = 0.438 * 0.6, hw = 0.249 / 2;
    const ray = new THREE.Raycaster();
    let root: THREE.Object3D = w;
    while (root.parent) root = root.parent;
    root.updateMatrixWorld(true);
    const M = w.matrixWorld, toW = (o: THREE.Vector3, d: THREE.Vector3) => ray.set(o.applyMatrix4(M), d.transformDirection(M));
    const hits = (a: number) => {
      const o = new THREE.Vector3(s * 0.3, Math.sin(a) * R * 0.6, -Math.cos(a) * R * 0.6); // (the plate is drawn flat, then stood on edge)
      toW(o, new THREE.Vector3(-s, 0, 0));
      ray.far = 0.3 - hw * 0.55 + 0.002;
      return ray.intersectObjects(meshes, false).length > 0;
    };
    let holes = 0, solid = 0;
    for (let k = 0; k < 14; k++) {
      if (!hits(Math.PI / 2 + ((k + 0.5) / 14) * Math.PI * 2)) holes++;
      if (hits(Math.PI / 2 + (k / 14) * Math.PI * 2)) solid++;
    }
    assert.equal(holes, 14, 'fourteen holes');
    assert.equal(solid, 14, 'plate between the holes');
    // the tyre is the model's: 43.8 cm in radius, 25 cm wide, round-shouldered
    const tyre = w.children.find((c) => (c as THREE.Mesh).material === partMaterials().tire) as THREE.Mesh, tp = tyre.geometry.getAttribute('position');
    let rad = 0, wide = 0, shoulder = 0;
    for (let i = 0; i < tp.count; i++) {
      const r = Math.hypot(tp.getY(i), tp.getZ(i)), x = Math.abs(tp.getX(i));
      rad = Math.max(rad, r);
      wide = Math.max(wide, x);
      if (r > 0.42) shoulder = Math.max(shoulder, x);
    }
    near(rad, 0.438, 0.002, 'tyre radius');
    near(wide, 0.1245, 0.002, 'half its width');
    near(shoulder, 0.079, 0.012, 'half its width 2 cm in from the tread');
    // the cap covers the middle and stands proud of the plate
    toW(new THREE.Vector3(s * 0.3, R * 0.12, 0), new THREE.Vector3(-s, 0, 0));
    ray.far = 1;
    const hit = ray.intersectObjects(meshes, false)[0];
    assert.ok(hit && 0.3 - hit.distance > hw * 0.56 + 0.02, 'cap in front of the plate');
  }
});

test('F-15EX: the wheel bays are open and lined with the doors open, and the belly is whole again with the gear up', async () => {
  const visual = await import('../../src/aircraft/models/visual');
  const common = await import('../../src/aircraft/models/common');
  const { buildF15EX } = await import('../../src/aircraft/models/f15ex');
  const { Aircraft } = await import('../../src/aircraft/aircraft');
  const ac = new Aircraft('F15EX', 'blue', 'T');
  const fm = ac.fm;
  const t = new visual.AirframeVisual(ac);
  common.takeMainWing();
  buildF15EX(t);
  t.wingSections = common.takeMainWing();
  t.mergeStatic();
  // (as in the game: a copy of the template, whose shut skin must follow its own doors)
  const v = t.cloneFor(ac);
  fm.onGround = false;
  const pose = (gp: number) => { fm.gearPos = gp; for (let k = 0; k < 40; k++) v.update(0.05); v.root.updateMatrixWorld(true); };
  const meshes = () => {
    const out: THREE.Mesh[] = [];
    v.body.traverseVisible((o) => { const m = o as THREE.Mesh; if (m.isMesh) out.push(m); });
    return out;
  };
  const ray = new THREE.Raycaster();
  // the first thing a sight line from `eye` towards p meets, in the body frame (each face seen from the side the game
  // draws it from: the skin's inside is not drawn, so a line that gets past a bay ends on nothing)
  const first = (eye: THREE.Vector3, p: THREE.Vector3, ms: THREE.Mesh[]) => {
    const W = v.body.matrixWorld;
    ray.set(eye.clone().applyMatrix4(W), p.clone().sub(eye).normalize().transformDirection(W));
    ray.far = 30;
    const h = ray.intersectObjects(ms, false)[0];
    return h ? h.point.clone().applyMatrix4(W.clone().invert()) : null;
  };
  // openings (x0, x1, z0, z1, the bay's roof at most)
  const holes: [number, number, number, number, number][] = [[0.42, 1.3, 0.27, 1.34, -0.2], [-1.3, -0.42, 0.27, 1.34, -0.2], [0.85, 1.2, 1.44, 2.24, -0.2], [-1.2, -0.85, 1.44, 2.24, -0.2], [-0.16, 0.16, -5.55, -3.27, 0.06]];
  const grid = (h: (typeof holes)[number], k: number) => {
    const [x0, x1, z0, z1] = h, out: [number, number][] = [];
    for (let i = 0; i <= k; i++) for (let j = 0; j <= k; j++) out.push([x0 + ((x1 - x0) * i) / k, z0 + ((z1 - z0) * j) / k]);
    return out;
  };
  // gear up, doors shut: straight up from below, the belly's skin is there under every opening (and how high it is)
  pose(0.0);
  let ms = meshes();
  const skin = holes.map((h) => grid(h, 6).map(([x, z]) => {
    const p = first(new THREE.Vector3(x, -4, z), new THREE.Vector3(x, 0, z), ms);
    assert.ok(p && p.y < -0.5, `skin under the shut door at ${x.toFixed(2)}, ${z.toFixed(2)}: ${p?.y.toFixed(3)}`);
    return new THREE.Vector3(x, p!.y + 0.01, z);
  }));
  // doors open, legs on their way: every sight line into a bay (to a point a centimetre in) ends on something in it,
  // never past it
  pose(0.8);
  ms = meshes();
  const eyes = [new THREE.Vector3(0, -4, 1), new THREE.Vector3(-3, -3, -1), new THREE.Vector3(3, -3, 3.5), new THREE.Vector3(0, -3, -7), new THREE.Vector3(-2, -2.5, -4)];
  let escaped = 0, n = 0;
  const where: string[] = [];
  holes.forEach((h, k) => {
    for (const q of skin[k]) for (const eye of eyes) {
      const p = first(eye, q, ms);
      n++;
      if (!p || p.y > h[4] + 0.01) { escaped++; if (where.length < 8) where.push(`at ${q.toArray().map((u) => u.toFixed(2))} from ${eye.toArray()} -> ${p?.toArray().map((u) => u.toFixed(2))}`); }
    }
    // ... and they do go in: from straight below, the middle of each opening shows something well above the skin
    // (not under the legs' bays: the legs hang there)
    if (k === 2 || k === 3) return;
    const c = skin[k][24];
    const p = first(new THREE.Vector3(c.x, -4, c.z), c, ms);
    assert.ok(p && p.y > c.y + 0.12, `the bay at ${c.x.toFixed(2)}, ${c.z.toFixed(2)} is open: ${p?.toArray().map((u) => u.toFixed(3))} skin ${c.y.toFixed(3)}`);
  });
  assert.equal(escaped, 0, `${escaped} of ${n} sight lines pass the bays: ${where.join('; ')}`);
  // and with the gear down (the big doors shut again): the wheels' openings are closed, the legs' open
  pose(1);
  ms = meshes();
  for (const k of [0, 1]) {
    const c = skin[k][24];
    const p = first(new THREE.Vector3(c.x, -4, c.z), c, ms);
    assert.ok(p && p.y < c.y, 'the wheel bay is shut with the gear down');
  }
  for (const k of [2, 3]) {
    const c = skin[k][24];
    const p = first(new THREE.Vector3(c.x, -4, c.z), c, ms);
    // (the leg hangs below it: what is seen is the leg, or the bay, but not skin)
    assert.ok(!p || p.y > c.y || p.y < c.y - 0.1, "the leg's bay is open with the gear down");
  }
});

test("F-15EX: the gear doors are pieces of the belly that hang on the animated 3D model's hinge lines", async () => {
  const { AirframeVisual } = await import('../../src/aircraft/models/visual');
  const { buildF15EX } = await import('../../src/aircraft/models/f15ex');
  const { SPECS } = await import('../../src/aircraft/specs');
  const v = new AirframeVisual({ type: 'F15EX', spec: SPECS.F15EX, callsign: 'T', stations: [], team: 'blue' } as never);
  buildF15EX(v);
  // the doors: every gear entry with no wheel of its own (rig) is a door
  const doors = v.gear.filter((g) => !g.rig);
  assert.equal(doors.length, 8);
  // the model's: two points on each hinge line (right side), how far it opens, and what it hangs on. (The nose bay's opens
  // 9 degrees further than the model's 76.8, clear of the wheel's fork.)
  const want: { a: number[]; b: number[]; open: number; both: boolean; rail: boolean }[] = [
    { a: [0.719, -0.822, 1.4], b: [0.839, -0.82, 2.32], open: 88.7, both: true, rail: false },
    { a: [1.326, -0.798, 0.3], b: [1.353, -0.803, 1.3], open: 96.7, both: true, rail: true },
    { a: [0.401, -0.726, 0.3], b: [0.228, -0.618, 1.3], open: 58, both: true, rail: true },
    { a: [-0.213, -0.551, -5.5], b: [-0.213, -0.539, -4.2], open: 86, both: false, rail: false },
    { a: [-0.2, -0.551, -3.264], b: [0.2, -0.551, -3.264], open: 105.1, both: false, rail: false },
  ];
  const left = new Set(doors), p = new THREE.Vector3();
  for (const w of want) for (const s of w.both ? [1, -1] : [1]) {
    const a = new THREE.Vector3(s * w.a[0], w.a[1], w.a[2]), b = new THREE.Vector3(s * w.b[0], w.b[1], w.b[2]), dir = b.clone().sub(a).normalize();
    const what = `the door hinged at ${a.toArray()}`;
    const line = new THREE.Line3(a, b), off = (d: (typeof doors)[number]) => line.closestPointToPoint(d.pivot.position, false, p).distanceTo(d.pivot.position);
    const d = [...left].sort((x, y) => off(x) - off(y))[0];
    left.delete(d);
    assert.ok(off(d) < 0.002 && Math.abs(d.axis.dot(dir)) > 0.99999, `${what} hangs on another line`);
    near(Math.abs(d.retractDeg), w.open, 0.1, what + ' opens');
    // shut, every part of it is back where it was cut out of the belly; open, it hangs down
    const shut = new THREE.Matrix4().compose(d.pivot.position, new THREE.Quaternion().setFromAxisAngle(d.axis, (d.retractDeg * Math.PI) / 180), new THREE.Vector3(1, 1, 1));
    const skin = d.pivot.children.filter((o) => (o as THREE.Mesh).isMesh && (o as THREE.Mesh).geometry.getAttribute('skin')) as THREE.Mesh[];
    assert.ok(skin.length > 0, what + ' has no skin of the belly on it');
    for (const m of skin) {
      m.updateMatrix();
      const M = shut.clone().multiply(m.matrix), g = m.geometry.getAttribute('position');
      let low = Infinity;
      const q = new THREE.Vector3(), r = new THREE.Vector3();
      for (let i = 0; i < g.count; i += 7) {
        q.fromBufferAttribute(g, i);
        assert.ok(r.copy(q).applyMatrix4(M).distanceTo(q) < 1e-4, what + ' does not shut flush');
        low = Math.min(low, q.applyMatrix4(m.matrix).y);
      }
      assert.ok(low < -0.24, `${what} does not hang down: ${low.toFixed(2)}`);
    }
    // the hinges, only the kinds the model has: a rail of knuckles down the main bay doors' whole edge, two on the others,
    // all of them on the hinge line
    const dark = d.pivot.children.filter((o) => ((o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined)?.color?.getHex() === 0x3a3d3f) as THREE.Mesh[];
    const steel = d.pivot.children.filter((o) => ((o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined)?.color?.getHex() === 0x8e9294) as THREE.Mesh[];
    assert.deepEqual([dark.length, steel.length], w.rail ? [1, 0] : [0, 1], what + "'s hinges");
    const at = new Set<number>(), g = (dark[0] ?? steel[0]).geometry.getAttribute('position');
    for (let i = 0; i < g.count; i++) {
      p.fromBufferAttribute(g, i).sub(a);
      const along = p.dot(dir);
      if (p.addScaledVector(dir, -along).length() < 0.03) at.add(Math.round(along / 0.07));
    }
    assert.ok(at.size >= (w.rail ? 9 : 2), `${what}: hinges at ${at.size} places along its line`);
  }
});

test("F-15EX: the doors' rods, as on the model, stay fixed at both ends and clear of the wheels", async () => {
  const visual = await import('../../src/aircraft/models/visual');
  const common = await import('../../src/aircraft/models/common');
  const { buildF15EX } = await import('../../src/aircraft/models/f15ex');
  const { Aircraft } = await import('../../src/aircraft/aircraft');
  const ac = new Aircraft('F15EX', 'blue', 'T');
  const fm = ac.fm;
  const t = new visual.AirframeVisual(ac);
  common.takeMainWing();
  buildF15EX(t);
  t.wingSections = common.takeMainWing();
  t.mergeStatic();
  // (a copy, as in the game: the rod must be found and moved on the copy's own door)
  const v = t.cloneFor(ac);
  fm.onGround = false;
  const rods: THREE.Mesh[] = [];
  v.body.traverse((o) => { if (o.userData.rodTo) rods.push(o as THREE.Mesh); });
  // the nose bay door's and the main leg doors' from their bays, the nose leg door's from the leg
  assert.equal(rods.length, 4, 'four door rods, as on the model');
  const nose = v.gear.find((g) => g.rig && g.pivot.position.z < -2)!;
  const W = (o: THREE.Object3D, p: THREE.Vector3) => v.body.worldToLocal(o.localToWorld(p.clone()));
  const doorOf = new Map(rods.map((rod) => {
    // (and it is still the rod itself, not merged with the parts beside it into one mesh that is then stretched)
    rod.geometry.computeBoundingBox();
    const bb = rod.geometry.boundingBox!;
    assert.ok(Math.abs(bb.min.y) < 1e-3 && Math.abs(bb.max.y - 1) < 1e-3 && bb.max.x - bb.min.x < 0.03, 'the rod was merged with the parts beside it');
    const door = v.gear.find((g) => g.pivot === rod.parent)!;
    assert.ok(door && !door.rig, 'on a door');
    return [rod, door] as const;
  }));
  let seen = 0;
  for (let gp = 1; gp >= 0; gp -= 0.02) {
    fm.gearPos = gp;
    for (let k = 0; k < 3; k++) v.update(0.05);
    v.root.updateMatrixWorld(true);
    for (const [rod, door] of doorOf) {
      if (!door.pivot.visible) continue;
      seen++;
      // its ends: on the door's lugs, and on the bay's bracket or the leg's clamp, whatever the door's angle
      const vec = (q: unknown) => new THREE.Vector3(...(q as [number, number, number]));
      const a = W(rod, new THREE.Vector3(0, 0, 0)), b = W(rod, new THREE.Vector3(0, 1, 0));
      const to = rod.userData.rodLeg === undefined ? vec(rod.userData.rodTo) : W(nose.pivot, vec(rod.userData.rodTo));
      assert.ok(a.distanceTo(W(door.pivot, vec(rod.userData.rodAt))) < 0.002, `a rod leaves its lugs at ${gp.toFixed(2)}`);
      assert.ok(b.distanceTo(to) < 0.002, `a rod leaves its bracket at ${gp.toFixed(2)}`);
      // clear of the wheels: no point of it inside a tyre (its axle along the wheel's x)
      for (const leg of v.gear.filter((g) => g.rig)) {
        const w = leg.rig!.wheels[0], R = leg.rig!.wheelR;
        const c = W(w, new THREE.Vector3()), ax = W(w, new THREE.Vector3(1, 0, 0)).sub(c).normalize();
        for (let s = 0; s <= 1; s += 0.05) {
          const p = a.clone().lerp(b, s).sub(c);
          const along = p.dot(ax), off = p.clone().addScaledVector(ax, -along).length();
          assert.ok(!(Math.abs(along) < (leg === nose ? 0.09 : 0.13) && off < R + 0.01), `a rod runs through a wheel at ${gp.toFixed(2)}`);
        }
      }
    }
  }
  assert.ok(seen > 20, 'the doors were seen open');
});

test('F-15EX: the body follows the 3D model: drooped nose, a channel beside the spine, engine humps with a valley between', async () => {
  const visual = await import('../../src/aircraft/models/visual');
  const { buildF15EX } = await import('../../src/aircraft/models/f15ex');
  const { SPECS } = await import('../../src/aircraft/specs');
  const v = new visual.AirframeVisual({ type: 'F15EX', spec: SPECS.F15EX, callsign: 'T', stations: [], team: 'blue' } as never);
  buildF15EX(v);
  v.root.updateMatrixWorld(true);
  const toBody = v.body.matrixWorld.clone().invert(), pivot = v.speedbrake!.pivot;
  // every painted triangle, cut at a station: the outline's points, and the height of the skin's top at x
  const list: number[] = [], brake: THREE.Vector3[] = [];
  v.body.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.material !== v.paintMat) return;
    const M = toBody.clone().multiply(m.matrixWorld), p = m.geometry.getAttribute('position'), ix = m.geometry.index;
    const q = Array.from({ length: p.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(M));
    if (m.parent === pivot) brake.push(...q);
    for (let i = 0; i < (ix ? ix.count : p.count); i++) { const { x, y, z } = q[ix ? ix.getX(i) : i]; list.push(x, y, z); }
  });
  const tris = Float64Array.from(list);
  const top = (z: number, x: number): number => {
    let best = -9;
    for (let i = 0; i < tris.length; i += 9) {
      const az = tris[i + 2], bz = tris[i + 5], cz = tris[i + 8];
      if ((az < z && bz < z && cz < z) || (az > z && bz > z && cz > z)) continue;
      const ax = tris[i], ay = tris[i + 1], bx = tris[i + 3], by = tris[i + 4], cx = tris[i + 6], cy = tris[i + 7];
      const d = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
      if (Math.abs(d) < 1e-12) continue;
      const u = ((x - ax) * (cz - az) - (cx - ax) * (z - az)) / d, w = ((bx - ax) * (z - az) - (x - ax) * (bz - az)) / d;
      if (u >= 0 && w >= 0 && u + w <= 1) best = Math.max(best, ay + u * (by - ay) + w * (cy - ay));
    }
    return best;
  };
  // the nose's tip hangs a quarter of a metre under the body's datum
  let tip = [0, 9];
  for (let i = 0; i < tris.length; i += 3) if (tris[i + 2] < tip[1]) tip = [tris[i + 1], tris[i + 2]];
  near(tip[0], -0.255, 0.03, 'height of the nose tip');
  // the channel beside the spine: its floor well under the intake's top, climbing aft until it closes on the deck
  for (const [z, floor] of [[-2.35, 0.41], [-2.0, 0.473], [-1.6, 0.542], [-1.2, 0.598]]) {
    near(top(z, 0.635), floor, 0.02, `channel floor at z ${z}`);
    near(top(z, 0.8), 0.632, 0.02, `intake top at z ${z}`);
    assert.ok(top(z, 0.48) > floor + 0.09, `the spine's side stands up steeply at z ${z}: ${top(z, 0.48).toFixed(3)}`);
  }
  near(top(-0.8, 0.62), 0.637, 0.012, 'the channel closed on the deck');
  // the engine humps, and the flat valley between them
  for (const [z, hump, valley] of [[2.8, 0.602, 0.52], [3.3, 0.624, 0.49], [3.85, 0.649, 0.447]]) {
    near(top(z, 0.7), hump, 0.015, `engine hump at z ${z}`);
    near(top(z, 0.22), valley, 0.015, `valley at z ${z}`);
    assert.ok(top(z, 1.25) < hump - 0.08, `the hump's outer foot at z ${z}`);
  }
  // the speedbrake: widest a little behind its hinge, tapering aft
  const half = (z: number) => Math.max(...brake.filter((p) => Math.abs(p.z - z) < 0.05).map((p) => Math.abs(p.x)));
  near(half(-0.55), 0.435, 0.02, 'speedbrake half width at its hinge');
  near(half(0.15), 0.545, 0.015, 'speedbrake half width at its corner');
  near(half(2.3), 0.402, 0.015, 'speedbrake half width at its rear edge');
  // the sensor wedges under the canopy's sill: thick at the front, tapering aft
  const out = (z: number) => {
    let x = 0;
    for (let i = 0; i < tris.length; i += 9)
      for (const [a, b] of [[0, 3], [3, 6], [6, 0]]) {
        const za = tris[i + a + 2] - z, zb = tris[i + b + 2] - z;
        if (za * zb >= 0) continue;
        const f = za / (za - zb), y = tris[i + a + 1] + (tris[i + b + 1] - tris[i + a + 1]) * f;
        if (y > 0.78 && y < 0.95) x = Math.max(x, tris[i + a] + (tris[i + b] - tris[i + a]) * f);
      }
    return x;
  };
  near(out(-4.13), 0.742, 0.012, 'sensor wedge at its widest');
  assert.ok(out(-4.1) > out(-3.8) + 0.06 && out(-3.8) > out(-3.5) + 0.04, 'the sensor wedge tapers aft');
  // both wedges the right way out: their tops face up (the left one was inside out, and drawn black)
  for (const sx of [-1, 1]) {
    let up = 0;
    for (let i = 0; i < tris.length; i += 9) {
      const X = (k: number) => sx * tris[i + k], Z = (k: number) => tris[i + k];
      const widest = Math.max(X(0), X(3), X(6)), zs = [Z(2), Z(5), Z(8)];
      // (the top face: the only triangle there that reaches from the wall's front end to its rear end and out to the edge)
      if (widest < 0.72 || widest > 0.76 || Math.min(...zs) > -4.3 || Math.max(...zs) < -3.4 || Math.min(...zs) < -4.5 || Math.max(...zs) > -3.2) continue;
      const a = [tris[i + 3] - tris[i], tris[i + 5] - tris[i + 2]], b = [tris[i + 6] - tris[i], tris[i + 8] - tris[i + 2]];
      up += Math.sign(a[1] * b[0] - a[0] * b[1]);
    }
    assert.equal(up, 1, `the ${sx < 0 ? 'left' : 'right'} sensor wedge's top faces up`);
  }
  // the canopy is glass above only: no pane across the sill, in front of the crew
  (v.canopy!.material as THREE.Material).side = THREE.DoubleSide;
  const ray = new THREE.Raycaster();
  for (const z of [-5.2, -4.4, -3.6, -3.2, -2.9]) {
    ray.set(v.body.localToWorld(new THREE.Vector3(0.1, 3, z)), new THREE.Vector3(0, -1, 0).transformDirection(v.body.matrixWorld));
    assert.equal(ray.intersectObject(v.canopy!, false).length, 1, `one layer of glass over the cockpit at z ${z}`);
  }
});

test("F-15EX: the body's small parts stand where the 3D model has them, and the wing has its blunt drooped front edge", async () => {
  const visual = await import('../../src/aircraft/models/visual');
  const { buildF15EX } = await import('../../src/aircraft/models/f15ex');
  const { SPECS } = await import('../../src/aircraft/specs');
  const v = new visual.AirframeVisual({ type: 'F15EX', spec: SPECS.F15EX, callsign: 'T', stations: [], team: 'blue' } as never);
  buildF15EX(v);
  v.root.updateMatrixWorld(true);
  const toBody = v.body.matrixWorld.clone().invert();
  const meshes: { m: THREE.Mesh; q: THREE.Vector3[]; ix: (i: number) => number; n: number }[] = [];
  v.body.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry?.getAttribute('position')) return;
    const M = toBody.clone().multiply(m.matrixWorld), p = m.geometry.getAttribute('position'), ix = m.geometry.index;
    meshes.push({ m, q: Array.from({ length: p.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(M)), ix: (i) => (ix ? ix.getX(i) : i), n: ix ? ix.count : p.count });
  });
  // where a line along an axis meets the triangles of `of`: the values on that axis
  const along = (of: typeof meshes, axis: 'x' | 'y', a: number, z: number): number[] => {
    const out: number[] = [], k = axis === 'x' ? 'y' : 'x';
    for (const { q, ix, n } of of) for (let i = 0; i + 2 < n; i += 3) {
      const A = q[ix(i)], B = q[ix(i + 1)], C = q[ix(i + 2)];
      if (Math.min(A.z, B.z, C.z) > z || Math.max(A.z, B.z, C.z) < z || Math.min(A[k], B[k], C[k]) > a || Math.max(A[k], B[k], C[k]) < a) continue;
      const d = (B[k] - A[k]) * (C.z - A.z) - (C[k] - A[k]) * (B.z - A.z);
      if (Math.abs(d) < 1e-12) continue;
      const u = ((a - A[k]) * (C.z - A.z) - (C[k] - A[k]) * (z - A.z)) / d, w = ((B[k] - A[k]) * (z - A.z) - (a - A[k]) * (B.z - A.z)) / d;
      if (u >= 0 && w >= 0 && u + w <= 1) out.push(A[axis] + u * (B[axis] - A[axis]) + w * (C[axis] - A[axis]));
    }
    return out;
  };
  const painted = meshes.filter(({ m }) => m.material === v.paintMat);
  const all = meshes.flatMap(({ m, q }) => (m.visible ? q : []));

  // the wing's front edge: 3.5 cm ahead of the straight 45-degree line, blunt, and drooped below it
  for (const [x, y] of [[3, 0.33], [4.5, 0.325]]) {
    const first = painted.flatMap(({ q }) => q).filter((p) => Math.abs(p.x - x) < 0.12 && Math.abs(p.y - y) < 0.12 && Math.abs(p.z - (x - 2.475)) < 0.2);
    assert.ok(first.length > 0, `wing edge at x ${x}`);
    near(Math.min(...first.map((p) => p.z - p.x)), -2.475, 0.012, `wing edge ahead of its line at x ${x}`);
  }
  // the deck beside the engine humps runs level out to the wing's root: no trench along it
  for (const z of [4.2, 4.5, 4.8, 5.0]) {
    const h = [1.36, 1.4, 1.43, 1.46, 1.5].map((x) => Math.max(...along(painted, 'y', x, z)));
    assert.ok(Math.max(...h) - Math.min(...h) < 0.03, `deck at z ${z}: ${h.map((y) => y.toFixed(3))}`);
  }
  // the tank's nose is tucked up under the shoulder fairing
  for (const z of [-2.75, -2.6, -2.45]) {
    const ys = along(painted, 'y', 1.52, z).filter((y) => y > 0.1 && y < 0.6).sort((a, b) => a - b);
    assert.ok(ys.length >= 2, `tank and fairing at z ${z}`);
    // (from the tank's top up to the fairing's underside there is no open air: they overlap or touch)
    assert.ok(ys[1] - ys[0] < 0.03 || ys.length > 2, `gap over the tank's nose at z ${z}: ${ys.map((y) => y.toFixed(3))}`);
  }
  // the probes on the nose: a cone straight out of the middle of its round plate, the pitot tube low down ahead of it,
  // and neither goes along when the intakes tilt
  for (const sx of [-1, 1]) {
    const cone = all.filter((p) => p.x * sx > 0.66 && p.z > -6.4 && p.z < -6.15 && p.y > 0);
    assert.ok(cone.length > 8, 'angle-of-attack cone');
    near(cone.reduce((s, p) => s + p.y, 0) / cone.length, 0.16, 0.01, 'height of the angle-of-attack cone');
    near(cone.reduce((s, p) => s + p.z, 0) / cone.length, -6.27, 0.01, 'station of the angle-of-attack cone');
    const pitot = all.filter((p) => p.x * sx > 0.67 && p.x * sx < 0.71 && p.y < -0.2 && p.z < -6.5 && p.z > -7);
    near(Math.min(...pitot.map((p) => p.z)), -6.858, 0.01, 'tip of the pitot tube');
  }
  for (const { m, q } of meshes) {
    const d = m.geometry.morphAttributes.position?.[0];
    if (!v.inletMorphs.includes(m) || !d) continue;
    for (let i = 0; i < q.length; i++) if (q[i].z < -5.6) assert.ok(Math.abs(d.getY(i)) + Math.abs(d.getZ(i)) < 1e-6, 'the intakes take a part of the nose along');
  }
  // the gun's port is a hole, not a painted patch: past the right fairing's side there, barrels stand inside; the left is whole
  const side = (sx: number) => along(painted, 'x', 0.385, -2.02).filter((x) => x * sx > 1.6 && x * sx < 1.8);
  assert.equal(side(1).length, 0, 'skin across the gun port');
  assert.ok(side(-1).length > 0, 'the left fairing has a hole in it');
  const barrels = all.filter((p) => p.x > 1.55 && p.x < 1.75 && p.y > 0.31 && p.y < 0.46 && Math.abs(p.z + 1.975) < 0.012);
  assert.ok(barrels.length > 60, `gun barrels in the port: ${barrels.length} points`);
  // one round vent, on the right side only
  const vent = (sx: number) => meshes.filter(({ m }) => m.material !== v.paintMat).flatMap(({ q }) => q).filter((p) => p.x * sx > 0.55 && p.x * sx < 0.7 && Math.hypot(p.z + 2.587, p.y - 0.7) < 0.12).length;
  assert.ok(vent(1) > 40 && vent(-1) === 0, `round vent: right ${vent(1)}, left ${vent(-1)}`);
});

test('F-15EX: the nose bends smoothly to a small round tip, with no dip behind it', async () => {
  const { pts } = await build();
  // the nose's outline from the skin's own rings: above, below and to the side
  const rings = new Map<number, { top: number; bot: number; side: number }>();
  for (const p of pts) {
    if (p.z > -8.4) continue;
    const k = Math.round(p.z * 1e4) / 1e4, r = rings.get(k) ?? { top: -9, bot: 9, side: 0 };
    rings.set(k, { top: Math.max(r.top, p.y), bot: Math.min(r.bot, p.y), side: Math.max(r.side, Math.abs(p.x)) });
  }
  const zs = [...rings.keys()].sort((a, b) => a - b);
  assert.ok(zs.length > 12, `only ${zs.length} rings`);
  for (const [name, f] of [['top', (r: { top: number }) => r.top], ['bottom', (r: { bot: number }) => -r.bot], ['side', (r: { side: number }) => r.side]] as [string, (r: { top: number; bot: number; side: number }) => number][]) {
    // no ring lies inside the straight line between any two others
    for (let i = 0; i < zs.length; i++) for (let j = i + 2; j < zs.length; j++) for (let k = i + 1; k < j; k++) {
      const u = (zs[k] - zs[i]) / (zs[j] - zs[i]), chord = f(rings.get(zs[i])!) * (1 - u) + f(rings.get(zs[j])!) * u;
      assert.ok(f(rings.get(zs[k])!) > chord - 0.0012, `${name}: a dip of ${((chord - f(rings.get(zs[k])!)) * 1000).toFixed(1)} mm at z ${zs[k]}`);
    }
  }
});

test('F-15EX: the quick inside-the-duct test answers as trying every edge does', async () => {
  const { inLoop } = await import('../../src/aircraft/models/f15ex');
  // a dented ring with level edges and corners on round heights, so that points land right on them
  const loop = Array.from({ length: 40 }, (_, i): [number, number] => {
    const a = (i / 40) * Math.PI * 2, r = 1 + 0.35 * Math.cos(3 * a);
    return [Math.round(r * Math.cos(a) * 20) / 20, Math.round(r * Math.sin(a) * 20) / 20];
  });
  const plain = (x: number, y: number) => {
    let c = false;
    for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
      const [xi, yi] = loop[i], [xj, yj] = loop[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
  let inside = 0, outside = 0;
  for (let i = -60; i <= 60; i++) for (let k = -60; k <= 60; k++) {
    const x = i / 40, y = k / 40, want = plain(x, y);
    assert.equal(inLoop(x, y, loop), want, `at ${x}, ${y}`);
    if (want) inside++;
    else outside++;
  }
  assert.ok(inside > 2000 && outside > 2000, `${inside} in, ${outside} out`);
});

test('F-15EX: cutting an opening leaves far parts alone and loses no skin', async () => {
  const { cut, box } = await import('../../src/aircraft/models/f15exBays');
  const area = (g: THREE.BufferGeometry) => {
    const p = g.attributes.position, ix = g.index!, at = (i: number) => new THREE.Vector3().fromBufferAttribute(p as THREE.BufferAttribute, ix.getX(i));
    let sum = 0;
    for (let i = 0; i < ix.count; i += 3) sum += new THREE.Triangle(at(i), at(i + 1), at(i + 2)).getArea();
    return sum;
  };
  const sheet = new THREE.PlaneGeometry(2, 2, 7, 7), before = area(sheet);
  assert.equal(cut(sheet, box(1.001, 2, -1, 1, -1, 1)), null, 'a box just beside it takes nothing');
  assert.equal(area(sheet), before);
  const piece = cut(sheet, box(-0.31, 0.42, -0.23, 0.57, -1, 1))!;
  near(area(piece), 0.73 * 0.8, 1e-5, 'the piece');
  near(area(sheet), before - 0.73 * 0.8, 1e-5, 'what is left');
  // (one that only reaches 1 mm over its edge still cuts)
  near(area(cut(sheet, box(0.999, 2, -2, 2, -1, 1))!), 0.002, 1e-5, 'a sliver');
});
