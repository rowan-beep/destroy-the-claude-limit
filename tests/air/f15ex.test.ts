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
  // the six-sided fairing (at one of its corners) hangs 5-10 cm under the belly, and the tanks' scoops stand out of their sides
  const under = Math.min(...at(0.145, 0.01, 0.05).map((p) => p.y)), belly = Math.min(...at(0, 0.6, 0.15).map((p) => p.y));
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
  near(wheels[0].z, -3.35, 0.03, 'nose wheel');
  near(wheels[0].z, ac.spec.gear.nose, 0.03, 'nose wheel and flight model');
  for (const w of wheels.slice(1)) {
    near(w.z, ac.spec.gear.main, 0.03, 'main wheel and flight model');
    near(Math.abs(w.x), ac.spec.gear.track, 0.05, 'track');
    near(w.y - 0.457, -ac.spec.gear.height, 0.02, 'tyre on the ground');
  }
  // the big doors are shut again with the gear down, open while the legs travel, and everything is in with it up
  const big = v.gear.filter((g) => g.cycle);
  assert.equal(big.length, 5);
  assert.ok(big.every((g) => !g.pivot.visible && g.hideWhenUp.every((o) => !o.visible)), 'bay doors shut, gear down');
  fm.onGround = false;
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
  // (the F-16C has its own hook and doors since f16c v18: the F-22 stands for the jets that keep the plain gear)
  const { buildF22 } = await import('../../src/aircraft/models/f22');
  const v = new visual.AirframeVisual(new Aircraft('F22', 'blue', 'T'));
  buildF22(v);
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
  let least = Infinity, between = Infinity;
  const q = new THREE.Vector3();
  for (let gp = 1; gp > 0.02; gp -= 0.04) {
    ac.fm.gearPos = gp;
    v.update(0.05);
    v.root.updateMatrixWorld(true);
    const inv = v.body.matrixWorld.clone().invert();
    // a main leg and its wheel against its bay's open doors (flat plates: the box of each in its own frame)
    if (gp > 0.2 && gp < 0.86) {
      const leg = v.gear.filter((g) => g.rig)[2];
      for (const d of v.gear.filter((g) => !g.rig && g.pivot.position.x > 0.1)) {
        const plate = d.pivot.children[0] as THREE.Mesh;
        // the plate's own tilt: its hinge edge to its free edge
        const geo = plate.geometry.clone();
        geo.computeBoundingBox();
        const bb = geo.boundingBox!;
        const a = Math.atan2(Math.max(0, bb.max.x - 0.01), -bb.min.y);
        const un = new THREE.Matrix4().makeRotationZ(-a);
        geo.applyMatrix4(un).computeBoundingBox();
        const to = un.clone().multiply(d.pivot.matrixWorld.clone().invert());
        for (const t of parts) {
          if (t.pivot !== leg.pivot) continue;
          const m = to.clone().multiply(t.o.matrixWorld);
          for (const s of t.pts) between = Math.min(between, geo.boundingBox!.distanceToPoint(q.copy(s).applyMatrix4(m)));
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
  assert.ok(between > 0.02, `main leg to its doors: ${(between * 100).toFixed(0)} cm`);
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
  assert.equal(wrapsFor('F16').length, WRAPS.length - 1);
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
  const v = new visual.AirframeVisual({ type: 'F15EX', spec: SPECS.F15EX, callsign: 'T', stations: [], team: 'blue' } as never);
  common.takeMainWing();
  buildF15EX(v);
  common.takeMainWing();
  v.root.updateMatrixWorld(true);
  const skin: THREE.Object3D[] = [];
  v.body.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.material === v.paintMat) skin.push(m);
  });
  const side = THREE.DoubleSide;
  (v.paintMat as THREE.Material).side = side;
  const ray = new THREE.Raycaster();
  const gaps: string[] = [];
  let seen = 0;
  for (let z = -6.3; z <= -2.36; z += 0.02) {
    const s = sectionAt(v.canopySections!, z);
    // the skin's height right under the rail (buildCanopy: 2.8 cm thick, 1.5 cm above the glass's edge)
    const x = s.w * 0.99, y = (s.y ?? 0) + 0.015;
    for (const sx of [-1, 1]) {
      ray.set(v.body.localToWorld(new THREE.Vector3(sx * (x + 0.005), 3, z)), new THREE.Vector3(0, -1, 0).transformDirection(v.body.matrixWorld));
      const hit = ray.intersectObjects(skin, false)[0];
      seen++;
      const top = hit ? v.body.worldToLocal(hit.point.clone()).y : -9;
      if (top < y - 0.026) gaps.push(`${z.toFixed(2)}:${(y - 0.026 - top).toFixed(3)}`);
    }
  }
  assert.ok(seen > 300);
  assert.deepEqual(gaps, [], 'the rail stands clear of the body');
});
