// The F-35A Lightning II: its published figures, its stores (two bays side by side, each an air-to-air
// station and a heavy one; three pylons a wing), the model built in Node against its real size, and how it
// flies: top speed, sustained turn and no supercruise past the limit the maker gives.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

// a stand-in canvas: the model paints textures (decals) these checks never look at
const noop = (): unknown =>
  new Proxy(function () {}, { get: (_t, k) => (k === 'width' || k === 'height' ? 64 : k === 'data' ? new Uint8ClampedArray(64 * 64 * 4) : noop()), apply: () => noop() });
(globalThis as Record<string, unknown>).document ??= {
  createElement: () => ({ width: 64, height: 64, style: {}, getContext: () => noop(), toDataURL: () => '' }),
};

const near = (a: number, b: number, tol: number, what: string) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} (want ${b} +- ${tol})`);

test('F-35A: the published figures', async () => {
  const { SPECS, AIRCRAFT_TYPES } = await import('../../src/aircraft/specs');
  assert.ok(AIRCRAFT_TYPES.includes('F35A'));
  const s = SPECS.F35A;
  near(s.length, 15.67, 0.01, 'length');
  near(s.span, 10.7, 0.01, 'span');
  near(s.height, 4.38, 0.01, 'height');
  near(s.wingArea, 42.7, 0.01, 'wing area');
  assert.equal(s.engines, 1);
  assert.equal(s.thrustMilLbf, 28000);
  assert.equal(s.thrustAbLbf, 43000);
  near(s.emptyMass, 29300 * 0.45359237, 1, 'empty mass');
  near(s.internalFuel, 18250 * 0.45359237, 1, 'internal fuel');
  assert.equal(s.maxMach, 1.6);
  assert.equal(s.ceilingFt, 50000);
  assert.equal(s.gLimit, 9);
  assert.equal(s.gun.rounds, 180);
  assert.equal(s.gun.caliberMm, 25);
  assert.equal(s.tvcDeg, 0);
  // stealth is not modelled: the same conventional signature as the other fifth-generation jets
  assert.ok(s.rcs >= SPECS.F22.rcs - 1 && s.rcs <= SPECS.J20.rcs + 1);
});

test('F-35A: two bays side by side with two stations each; every loadout fits its stations', async () => {
  const { SPECS } = await import('../../src/aircraft/specs');
  const s = SPECS.F35A;
  const inside = s.stations.filter((st) => st.mount === 'internal');
  assert.equal(inside.length, 4);
  for (const bay of ['left', 'right'] as const) {
    const b = inside.filter((st) => st.bay === bay);
    assert.equal(b.length, 2, `${bay} bay`);
    for (const st of b) assert.equal(Math.sign(st.pos[0]), bay === 'left' ? -1 : 1, `${st.label} on the ${bay}`);
    // the outer station takes the 2,000 lb bombs, the inner one only AMRAAMs
    const [inner, outer] = [...b].sort((p, q) => Math.abs(p.pos[0]) - Math.abs(q.pos[0]));
    assert.deepEqual(inner.allowed, ['AIM120D']);
    assert.ok(outer.allowed.includes('GBU31') && outer.allowed.includes('AIM120D'));
  }
  assert.equal(s.stations.filter((st) => st.mount === 'pylon').length, 6);
  for (const lo of s.loadouts)
    for (const [id, store] of Object.entries(lo.stores)) {
      const st = s.stations.find((x) => x.id === +id);
      assert.ok(st && st.allowed.includes(store as never), `${lo.id}: ${store} on station ${id}`);
    }
  // the stealth loadouts carry nothing outside
  for (const id of ['f35-stealth', 'f35-strike']) {
    const lo = s.loadouts.find((l) => l.id === id)!;
    for (const sid of Object.keys(lo.stores)) assert.equal(s.stations.find((x) => x.id === +sid)!.mount, 'internal', `${id} station ${sid}`);
  }
});

test('F-35A: the model is the real size, one round nozzle, two bays of two doors, no HUD glass', async () => {
  const visual = await import('../../src/aircraft/models/visual');
  const common = await import('../../src/aircraft/models/common');
  const { buildF35A } = await import('../../src/aircraft/models/f35a');
  const { SPECS } = await import('../../src/aircraft/specs');
  const { COCKPIT_LAYOUTS } = await import('../../src/aircraft/models/cockpitLayouts');
  const spec = SPECS.F35A;
  const v = new visual.AirframeVisual({ type: 'F35A', spec, callsign: 'T', stations: [], team: 'blue' } as never);
  common.takeMainWing();
  buildF35A(v);
  common.takeMainWing();
  v.root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  v.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry || m.userData.flame || (m.material as THREE.Material).blending === THREE.AdditiveBlending) return;
    m.geometry.computeBoundingBox();
    box.union(m.geometry.boundingBox!.clone().applyMatrix4(m.matrixWorld));
  });
  const size = box.getSize(new THREE.Vector3());
  near(size.z, spec.length, spec.length * 0.03, 'model length');
  near(size.x, spec.span, spec.span * 0.03, 'model span');
  assert.equal(v.nozzles.length, 1);
  assert.equal(v.bayDoors.length, 4);
  for (const bay of ['left', 'right']) assert.equal(v.bayDoors.filter((d) => d.bay === bay).length, 2, `${bay} bay doors`);
  assert.equal(COCKPIT_LAYOUTS.F35A.hud.style, 'hmd');
  assert.ok(v.canopy, 'canopy');
});

test('F-35A: Mach 1.6 at altitude, no faster; a sustained turn of about 4.6 G at half fuel (Mach 0.8, 15,000 ft)', async () => {
  const { Aircraft } = await import('../../src/aircraft/aircraft');
  const { PHYSICS_DT } = await import('../../src/core/constants');
  const { noseAim } = await import('../../src/ai/noseAim');
  const { atmosphere } = await import('../../src/core/atmosphere');
  // top speed: full afterburner, held level at 11 km for four minutes
  const a = new Aircraft('F35A', 'blue' as never, 'T');
  a.fm.setAirborne(new THREE.Vector3(0, 11000, 0), 0, 600 * 0.5144, 0);
  const steps = Math.round(1 / 60 / PHYSICS_DT);
  for (let f = 0; f < 240 * 60; f++) {
    const aim = a.fm.fwd.clone();
    aim.y = (11000 - a.fm.pos.y) * 0.0005;
    noseAim(a, aim.normalize(), { gOverride: false });
    a.controls.throttle = 1.1;
    for (let k = 0; k < steps; k++) a.fm.step(PHYSICS_DT, a.controls);
  }
  const M = a.fm.vel.length() / a.fm.soundSpeed;
  assert.ok(M > 1.55 && M < 1.66, `top speed Mach ${M.toFixed(2)}`);
  // sustained turn: the lift where full-burner thrust equals drag, at half fuel
  const b = new Aircraft('F35A', 'blue' as never, 'T');
  const alt = 15000 * 0.3048;
  b.fm.setAirborne(new THREE.Vector3(0, alt, 0), 0, 250, 0);
  const fm = b.fm as unknown as { fuelInternal: number; rpm: number[]; ab: number[]; mass: number; engineThrust(i: number, alt: number, M: number, atm: unknown): { t: number }; cdOf(cl: number, M: number): number };
  fm.fuelInternal = b.spec.internalFuel * 0.5;
  fm.rpm.fill(1);
  fm.ab.fill(1);
  const atm = atmosphere(alt);
  const T = fm.engineThrust(0, alt, 0.8, atm).t;
  const q = 0.5 * atm.rho * (0.8 * atm.a) ** 2;
  let cl = 0;
  while (fm.cdOf(cl, 0.8) * q * b.spec.wingArea < T) cl += 0.001;
  const n = (cl * q * b.spec.wingArea) / (fm.mass * 9.80665);
  assert.ok(n > 4.3 && n < 4.9, `sustained ${n.toFixed(2)} G`);
});

test('F-35A: the outline matches the 3D reference model (side and front, within 8 cm)', async () => {
  // First read off a two-view drawing; now set to a 3D scan of a reference model (scaled to the real
  // 15.67 m length) wherever the two differ, the overall height kept at the real jet's. Body frame, nose tip
  // at z -8, y up from the nose tip's datum. Side view: the top and bottom of the silhouette at z; front
  // view: the half-width of the silhouette at height y (the body's own run out from the middle).
  const SIDE: [number, number, number][] = [
    // z, top, bottom (the 3D model: the chin under the sensor fairing, the shallower lower nose, the keel
    // fairing behind the bays hanging to -0.95 m)
    [-7.0, 0.36, -0.52], [-5.5, 1.0, -0.52], [-4.25, 1.3, -0.68], [-2.0, 1.19, -0.84],
    [0.0, 1.06, -0.84], [2.0, 1.01, -0.84], [3.75, 0.96, -0.95], [6.0, 2.56, NaN],
  ];
  const FRONT: [number, number][] = [
    // y, half-width of the middle run (canopy and upper body); fins: outer edge (the 3D model: the canopy
    // 0.8-0.9 m wide near its top, the lower body as wide as the intakes)
    [1.21, 0.22], [1.01, 0.38], [0.82, 0.55], [0.62, 0.83], [-0.56, 1.51], [-0.68, 1.43],
  ];
  const FIN_OUT: [number, number][] = [[1.9, 2.03], [1.31, 1.84]];
  const visual = await import('../../src/aircraft/models/visual');
  const { buildF35A } = await import('../../src/aircraft/models/f35a');
  const { SPECS } = await import('../../src/aircraft/specs');
  const v = new visual.AirframeVisual({ type: 'F35A', spec: SPECS.F35A, callsign: 'T', stations: [], team: 'blue' } as never);
  buildF35A(v);
  v.root.updateMatrixWorld(true);
  const P = 30.5;
  const side = new Map<number, number[]>(), front = new Map<number, number[]>();
  const gear = new Set<THREE.Object3D>();
  for (const g of (v as unknown as { gear: { pivot: THREE.Object3D }[] }).gear ?? []) g.pivot.traverse((o) => gear.add(o));
  const put = (m: Map<number, number[]>, i: number, j: number) => {
    const r = m.get(i);
    if (r) r.push(j);
    else m.set(i, [j]);
  };
  const fill = (m: Map<number, number[]>, a: number[], b: number[], c: number[]) => {
    const e = (p: number[], q: number[], r: number[]) => (p[0] - r[0]) * (q[1] - r[1]) - (q[0] - r[0]) * (p[1] - r[1]);
    for (let i = Math.floor(Math.min(a[0], b[0], c[0]) * P); i <= Math.ceil(Math.max(a[0], b[0], c[0]) * P); i++)
      for (let j = Math.floor(Math.min(a[1], b[1], c[1]) * P); j <= Math.ceil(Math.max(a[1], b[1], c[1]) * P); j++) {
        const p = [(i + 0.5) / P, (j + 0.5) / P];
        const d1 = e(p, a, b), d2 = e(p, b, c), d3 = e(p, c, a);
        if (!((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0))) put(m, i, j);
      }
  };
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
  v.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || gear.has(m)) return;
    for (let p: THREE.Object3D | null = m; p; p = p.parent) if (!p.visible) return;
    const mats = (Array.isArray(m.material) ? m.material : [m.material]) as THREE.Material[];
    if (mats.some((x) => x.blending === THREE.AdditiveBlending)) return;
    const pos = m.geometry.attributes.position, idx = m.geometry.index;
    const n = idx ? idx.count : pos.count;
    for (let t = 0; t < n; t += 3) {
      A.fromBufferAttribute(pos, idx ? idx.getX(t) : t).applyMatrix4(m.matrixWorld);
      B.fromBufferAttribute(pos, idx ? idx.getX(t + 1) : t + 1).applyMatrix4(m.matrixWorld);
      C.fromBufferAttribute(pos, idx ? idx.getX(t + 2) : t + 2).applyMatrix4(m.matrixWorld);
      if (Math.min(A.y, B.y, C.y) < -1.3) continue;
      fill(side, [A.z, A.y], [B.z, B.y], [C.z, C.y]);
      // front: rows keyed by height, the x cells in them
      fill(front, [A.y, A.x], [B.y, B.x], [C.y, C.x]);
    }
  });
  const tol = 0.08;
  for (const [z, top, bot] of SIDE) {
    const col = side.get(Math.floor(z * P))!;
    near((Math.max(...col) + 1) / P, top, tol, `side top at z ${z}`);
    if (!Number.isNaN(bot)) near(Math.min(...col) / P, bot, tol, `side bottom at z ${z}`);
  }
  const row = (y: number) => [...new Set(front.get(Math.floor(y * P))!.filter((x) => x >= 0))].sort((a, b) => a - b);
  for (const [y, hw] of FRONT) {
    const r = row(y);
    let q = 0;
    while (q + 1 < r.length && r[q + 1] === r[q] + 1) q++;
    near((r[q] + 1) / P, hw, tol, `front half-width at y ${y}`);
  }
  for (const [y, hw] of FIN_OUT) {
    const r = row(y);
    near((r[r.length - 1] + 1) / P, hw, tol, `fin outer edge at y ${y}`);
  }
});

test('F-35A: the body cross-sections match the 3D reference model (half-widths within 8 cm)', async () => {
  // half-widths read off a 3D scan of a reference model (scaled to the real length), at three heights
  // per station: the V-shaped lower nose, the lower body as wide as the intakes back to the wing's
  // trailing edge (the bays and the main gear's bays), the spine above the wing root
  const { F35A_SHAPE } = await import('../../src/aircraft/models/f35a');
  const { ring, mirrorHalf } = await import('../../src/aircraft/models/kit');
  const REF: [number, number, number][] = [
    // [z, y, half-width]
    [-6.8, -0.3, 0.3], [-6.8, 0.0, 0.48],
    [-5.5, -0.5, 0.33], [-5.5, -0.3, 0.44], [-5.5, 0.1, 0.64],
    [-4.7, -0.5, 0.39], [-4.7, 0.2, 0.73],
    [0.6, -0.6, 1.54], [0.6, -0.5, 1.55], [0.6, 0.7, 0.64], [0.6, 0.9, 0.33],
    [2.0, -0.5, 1.56],
    [3.05, -0.5, 1.53],
    [4.4, -0.5, 0.71], [5.0, -0.4, 0.59],
  ];
  const widthAt = (z: number, y: number) => {
    // (smoothed as the model's own loft is: creases where its body has them)
    const loop = ring(mirrorHalf(F35A_SHAPE.body(z)), [...F35A_SHAPE.sub, ...F35A_SHAPE.sub.slice().reverse()]);
    let w = 0;
    for (let i = 0; i < loop.length; i++) {
      const a = loop[i], b = loop[(i + 1) % loop.length];
      if ((a[1] - y) * (b[1] - y) > 0 || a[1] === b[1]) continue;
      w = Math.max(w, Math.abs(a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1])));
    }
    return w;
  };
  for (const [z, y, hw] of REF) near(widthAt(z, y), hw, 0.08, `half-width at z ${z}, y ${y}`);
});

test('F-35A: the skin faces outward and the intake ducts stay inside it', async () => {
  // a loft run the wrong way round is see-through from outside (its far side shows instead), and a duct
  // that comes up through the roof shows as a black crack; both look like holes in the skin
  const visual = await import('../../src/aircraft/models/visual');
  const { buildF35A } = await import('../../src/aircraft/models/f35a');
  const { SPECS } = await import('../../src/aircraft/specs');
  const v = new visual.AirframeVisual({ type: 'F35A', spec: SPECS.F35A, callsign: 'T', stations: [], team: 'blue' } as never);
  buildF35A(v);
  v.root.updateMatrixWorld(true);
  const gear = new Set<THREE.Object3D>();
  for (const g of (v as unknown as { gear: { pivot: THREE.Object3D }[] }).gear ?? []) g.pivot.traverse((o) => gear.add(o));
  // (sorted into 10 cm slices of z, so each look only tries the triangles near it)
  const slices = new Map<number, { a: THREE.Vector3; b: THREE.Vector3; c: THREE.Vector3; duct: boolean }[]>();
  v.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry || gear.has(o)) return;
    const mat = m.material as THREE.MeshStandardMaterial;
    const duct = !!mat.color && ['3a3e42', '08090a'].includes(mat.color.getHexString());
    if (mat !== v.paintMat && !duct) return;
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(p, i + k).applyMatrix4(m.matrixWorld));
      for (let k = Math.floor(Math.min(a.z, b.z, c.z) * 10); k <= Math.floor(Math.max(a.z, b.z, c.z) * 10); k++) {
        const r = slices.get(k);
        if (r) r.push({ a, b, c, duct });
        else slices.set(k, [{ a, b, c, duct }]);
      }
    }
  });
  // the first surface met looking straight down (dir -1) or straight up (dir 1) at (x, z)
  const first = (x: number, z: number, dir: 1 | -1) => {
    let best: { y: number; ny: number; duct: boolean } | null = null;
    for (const { a, b, c, duct } of slices.get(Math.floor(z * 10)) ?? []) {
      if (Math.min(a.x, b.x, c.x) > x || Math.max(a.x, b.x, c.x) < x || Math.min(a.z, b.z, c.z) > z || Math.max(a.z, b.z, c.z) < z) continue;
      const ny = (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z);
      if (Math.abs(ny) < 1e-9) continue;
      const u = ((c.x - a.x) * (z - a.z) - (c.z - a.z) * (x - a.x)) / ny, w = ((x - a.x) * (b.z - a.z) - (z - a.z) * (b.x - a.x)) / ny;
      if (u < 0 || w < 0 || u + w > 1) continue;
      const y = a.y + u * (b.y - a.y) + w * (c.y - a.y);
      if (!best || (y - best.y) * dir < 0) best = { y, ny, duct };
    }
    return best;
  };
  const bad: string[] = [];
  let met = 0;
  for (const sx of [-1, 1])
    for (let x = 0.9; x <= 1.9; x += 0.053)
      for (let z = -3.4; z <= 3.9; z += 0.117)
        for (const dir of [-1, 1] as const) {
          // (from below, ahead of the swept-back bottom lip, one looks up into the open mouth)
          if (dir === 1 && z < -2.75) continue;
          const h = first(x * sx, z, dir);
          if (h) met++;
          if (h && (h.duct || h.ny * dir > 0)) bad.push(`${dir < 0 ? 'top' : 'bottom'} ${(x * sx).toFixed(2)},${h.y.toFixed(2)},${z.toFixed(2)}${h.duct ? ' duct' : ''}`);
        }
  // closer together along the inner edge of the intake's roof, where a duct shows as a crack 1 cm wide
  for (const sx of [-1, 1])
    for (let x = 0.95; x <= 1.3; x += 0.0097)
      for (let z = -3.3; z <= -2.4; z += 0.013) {
        const h = first(x * sx, z, -1);
        if (h?.duct) bad.push(`roof ${(x * sx).toFixed(2)},${h.y.toFixed(2)},${z.toFixed(2)} duct`);
      }
  assert.ok(met > 4000, `only ${met} looks met the skin`);
  assert.ok(bad.length === 0, `${bad.length} places seen from inside: ${bad.slice(0, 12).join(' | ')}`);
});

test('F-35A: the paint sheets cover the whole jet, nose to tailplanes and tip to tip', async () => {
  const visual = await import('../../src/aircraft/models/visual');
  const { buildF35A } = await import('../../src/aircraft/models/f35a');
  const { SPECS } = await import('../../src/aircraft/specs');
  const v = new visual.AirframeVisual({ type: 'F35A', spec: SPECS.F35A, callsign: 'T', stations: [], team: 'blue' } as never);
  buildF35A(v);
  v.root.updateMatrixWorld(true);
  // (past its sheet's edge the paint is the last row smeared on: until v7 the tail, from z 3.1 back)
  const { skinBox, skinH } = v.paintMat!.userData.skinUniforms as { skinBox: { value: THREE.Vector4 }; skinH: { value: number } };
  const [half, z0, len, y0] = skinBox.value.toArray();
  const box = new THREE.Box3();
  v.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.material === v.paintMat) box.union(new THREE.Box3().setFromBufferAttribute(m.geometry.getAttribute('skin') as THREE.BufferAttribute));
  });
  assert.ok(box.max.z > 7 && box.min.z < -7, 'the painted skin was found');
  assert.ok(box.min.z >= z0 - 0.01 && box.max.z <= z0 + 2 * half + 0.01, `from above and below: z ${box.min.z} to ${box.max.z}, the sheet ${z0} to ${z0 + 2 * half}`);
  assert.ok(box.max.x <= half && box.min.x >= -half, 'tip to tip');
  assert.ok(box.max.z <= z0 + len + 0.01, 'from the side');
  assert.ok(box.min.y >= y0 - 0.01 && box.max.y <= y0 + skinH.value + 0.01, `the side's height: ${box.min.y} to ${box.max.y}, the sheet ${y0} to ${y0 + skinH.value}`);
});
