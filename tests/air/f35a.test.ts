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
  near(size.z, spec.length, 0.06, 'model length');
  near(size.x, spec.span, 0.06, 'model span');
  assert.equal(v.nozzles.length, 1);
  assert.equal(v.bayDoors.filter((d) => d.bay !== 'gun').length, 4);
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

test('F-35A: the outline matches the 3D reference model (side and front, within 5 cm)', async () => {
  // Read off a dense scan of the reference model (scaled to the real 15.67 m length). Body frame, nose tip at
  // z -8, y up from the nose tip's datum. Side view: the top and bottom of the silhouette at z; front view:
  // the half-width of the silhouette at height y (the body's own run out from the middle, the wings with it).
  const SIDE: [number, number, number][] = [
    // z, top, bottom (from z 6 on the fins)
    [-7.0, 0.28, -0.532], [-6.4, 0.446, -0.726], [-5.5, 0.922, -0.699], [-4.25, 1.212, -0.774], [-3.4, 1.135, -0.82],
    [-2.0, 1.084, -0.974], [0.0, 0.958, -1.017], [2.0, 0.878, -1.062], [3.75, 0.794, -1.156], [6.0, 2.19, NaN], [6.6, 2.184, NaN],
  ];
  const FRONT: [number, number][] = [[1.21, 0.119], [1.01, 0.346], [0.82, 0.472], [-0.56, 1.601], [-0.8, 1.481]];
  const FIN_OUT: [number, number][] = [[1.9, 2.101], [1.31, 1.905], [0.8, 1.734]];
  const j = await jet(), { v } = j;
  pose(j, { gearPos: 0 }); // (the wheel rods are hung in their places on the way)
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
  const tol = 0.05;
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

test('F-35A: the body cross-sections match the 3D reference model (half-widths within 4 cm)', async () => {
  // half-widths read off the same scan, at a few heights per station: the nose, over the intakes, the body
  // between the wings, the tail
  const { outline } = await import('../../src/aircraft/models/f35aShape');
  const REF: [number, number, number][] = [
    // [z, y, half-width]
    [-6.8, -0.3, 0.338], [-6.8, -0.1, 0.44], [-6.8, 0.1, 0.428],
    [-5.5, -0.45, 0.433], [-5.5, -0.2, 0.532], [-5.5, 0.2, 0.602], [-5.5, 0.5, 0.457],
    [-4.7, -0.45, 0.507], [-4.7, 0.0, 0.686], [-4.7, 0.4, 0.63],
    [-2.4, -0.6, 1.431], [-2.4, -0.3, 1.544], [-2.4, 0.6, 0.788],
    [-1.2, -0.6, 1.527], [-1.2, -0.3, 1.628], [-1.2, 0.6, 0.84], [-1.2, 0.9, 0.362],
    [0.6, -0.6, 1.559], [0.6, -0.4, 1.702], [0.6, 0.7, 0.576], [0.6, 0.9, 0.256],
    [2.0, -0.7, 1.521], [2.0, -0.5, 1.66], [2.0, 0.7, 0.527],
    [3.05, -0.7, 1.459], [3.05, -0.5, 1.611], [3.05, 0.6, 0.611],
    [4.4, -0.2, 1.657], [5.0, -0.4, 1.452], [5.6, -0.05, 1.657],
  ];
  const widthAt = (z: number, y: number) => {
    const half = outline(z);
    let w = 0;
    for (let i = 0; i + 1 < half.length; i++) {
      const a = half[i], b = half[i + 1];
      if ((a[1] - y) * (b[1] - y) > 0 || a[1] === b[1]) continue;
      w = Math.max(w, a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]));
    }
    return w;
  };
  for (const [z, y, hw] of REF) near(widthAt(z, y), hw, 0.04, `half-width at z ${z}, y ${y}`);
});

test('F-35A: the skin faces outward and the intake ducts stay inside it', async () => {
  // a loft run the wrong way round is see-through from outside (its far side shows instead), and a duct
  // that comes up through the roof shows as a black crack; both look like holes in the skin
  const visual = await import('../../src/aircraft/models/visual');
  const { buildF35A } = await import('../../src/aircraft/models/f35a');
  const { partMaterials } = await import('../../src/aircraft/models/parts');
  const { SPECS } = await import('../../src/aircraft/specs');
  const v = new visual.AirframeVisual({ type: 'F35A', spec: SPECS.F35A, callsign: 'T', stations: [], team: 'blue' } as never);
  buildF35A(v);
  v.root.updateMatrixWorld(true);
  // (sorted into 10 cm slices of z, so each look only tries the triangles near it)
  const slices = new Map<number, { a: THREE.Vector3; b: THREE.Vector3; c: THREE.Vector3; duct: boolean }[]>();
  v.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry) return;
    const mat = m.material as THREE.MeshStandardMaterial;
    const duct = mat === partMaterials().duct;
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
      for (let z = -3.22; z <= -2.4; z += 0.013) { // (from the lip's corner back: ahead of it one looks into the mouth)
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

/** a jet that can be flown at a given pose */
async function jet() {
  const { AirframeVisual } = await import('../../src/aircraft/models/visual');
  const { Aircraft } = await import('../../src/aircraft/aircraft');
  const { buildF35A } = await import('../../src/aircraft/models/f35a');
  const ac = new Aircraft('F35A', 'blue', 'T');
  const v = new AirframeVisual(ac);
  buildF35A(v);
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
/** the solid triangles in sight, in the body's frame */
const tris = (v: Jet['v']): THREE.Vector3[][] => {
  const out: THREE.Vector3[][] = [], inv = v.body.matrixWorld.clone().invert();
  v.body.traverse((o) => {
    const m = o as THREE.Mesh, mat = m.material as THREE.Material;
    if (!m.isMesh || mat.transparent || mat.blending === THREE.AdditiveBlending) return;
    for (let q: THREE.Object3D | null = m; q; q = q.parent) if (!q.visible) return;
    const M = inv.clone().multiply(m.matrixWorld), p = m.geometry.getAttribute('position'), ix = m.geometry.getIndex();
    const at = (i: number) => new THREE.Vector3().fromBufferAttribute(p, ix ? ix.getX(i) : i).applyMatrix4(M);
    for (let i = 0; i + 2 < (ix ? ix.count : p.count); i += 3) out.push([at(i), at(i + 1), at(i + 2)]);
  });
  return out;
};
/** how far along the ray it first meets one of the triangles */
const hit = (T: THREE.Vector3[][], from: number[], to: number[]): number => {
  const a = new THREE.Vector3(...from), ray = new THREE.Ray(a, new THREE.Vector3(...to).sub(a).normalize()), h = new THREE.Vector3();
  let d = Infinity;
  for (const [p, q, r] of T) if (ray.intersectTriangle(p, q, r, false, h)) d = Math.min(d, h.distanceTo(a));
  return d;
};

test('F-35A: every mesh is whole triangles with real numbers', async () => {
  const { v } = await jet();
  v.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const p = m.geometry.getAttribute('position'), ix = m.geometry.getIndex();
    assert.equal((ix ? ix.count : p.count) % 3, 0, `${m.name || 'a mesh'}: whole triangles`);
    for (const [name, a] of Object.entries(m.geometry.attributes)) for (const q of (a as THREE.BufferAttribute).array) assert.ok(Number.isFinite(q), `${m.name || 'a mesh'}: ${name} has ${q}`);
  });
});

test('F-35A: no looking through the jet: not at the intakes, the nozzle, the tail, or the shut belly', async () => {
  const j = await jet(), { belly } = await import('../../src/aircraft/models/f35aGear');
  pose(j, { gearPos: 0 });
  const T = tris(j.v);
  for (const s of [1, -1]) for (const [x, y] of [[1.15, -0.1], [1.25, 0.05], [1.3, -0.25], [1.05, -0.35]]) assert.ok(hit(T, [x * s, y, -4.5], [x * s, y, 4]) < 8.5, `daylight in an intake at ${x * s}, ${y}`);
  for (const [x, y] of [[0, 0], [0.12, 0.08], [-0.15, 0.05], [0, -0.2], [0.3, 0.1], [-0.05, 0.33], [-0.35, -0.1]]) assert.ok(hit(T, [x, y - 0.06, 9], [x, y - 0.06, 2]) < 8, `daylight up the nozzle at ${x}, ${y}`);
  // from below, over the bays: the first thing is the skin, or a shut door
  for (let z = -6; z < 3.4; z += 0.233) for (const x of [-1.9, -1.7, -1.3, -0.9, -0.6, -0.25, 0.25, 0.6, 0.9, 1.3, 1.7, 1.9]) {
    if ((z < -2.2 && Math.abs(x) > 0.3) || (Math.abs(x) > 1.6 && (z < 0.2 || z > 2.2))) continue;
    const y = belly(x, z), d = hit(T, [x, -3, z], [x, 0, z]) - 3;
    assert.ok(d < y + 0.03, `a hole in the shut belly at x ${x}, z ${z.toFixed(2)}: ${((d - y) * 100).toFixed(1)} cm deep`);
  }
});

test('F-35A: the gear folds forward into its bays behind shut doors', async () => {
  const j = await jet(), { v } = j, { SPECS } = await import('../../src/aircraft/specs'), { belly } = await import('../../src/aircraft/models/f35aGear'), g = SPECS.F35A.gear;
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
  legs.forEach((l, i) => { const w = at(l.rig!.wheels[0]); assert.ok(w.z < out[i].z - 0.5 && w.y > out[i].y + 0.9, `a wheel goes from ${out[i].toArray().map((q) => q.toFixed(2))} to ${w.toArray().map((q) => q.toFixed(2))}`); });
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

test('F-35A: no brake panel: the rudders swing outward and the flaps come down to slow it, and go back', async () => {
  const j = await jet(), { v } = j;
  assert.equal(v.speedbrake, null);
  /** where a surface's trailing edge goes, half a metre behind its hinge */
  const edge = (kind: string) => v.surfaces.filter((s) => s.kind === kind).map((s) => { const p = new THREE.Vector3(0, 0, 0.5).applyQuaternion(s.pivot.quaternion); return { out: p.x * s.side, y: p.y }; });
  pose(j, { gearPos: 0, flapPos: 0, speedbrakePos: 0 });
  const r0 = edge('rudder'), f0 = edge('flaperon');
  assert.deepEqual([r0.length, f0.length], [2, 2]);
  pose(j, { speedbrakePos: 1 });
  const r1 = edge('rudder'), f1 = edge('flaperon');
  for (const s of [0, 1]) {
    assert.ok(r1[s].out > r0[s].out + 0.12, `a rudder goes ${(r1[s].out - r0[s].out).toFixed(2)} m outward`);
    assert.ok(f1[s].y < f0[s].y - 0.06, `a flap goes ${(f0[s].y - f1[s].y).toFixed(2)} m down`);
  }
  near(r1[0].out, r1[1].out, 0.002, 'both rudders alike');
  near(f1[0].y, f1[1].y, 0.002, 'both flaps alike');
  pose(j, { speedbrakePos: 0 });
  near(edge('rudder')[0].out, r0[0].out, 0.002, 'back where it was');
});

test('F-35A: the fins have their own piece of the side paint sheet, and the wall beside the nozzle stays plain', async () => {
  const { v } = await jet(), u = v.paintMat!.userData.skinUniforms as Record<string, { value: THREE.Vector4 }>;
  assert.ok((u.finMove.value as unknown as THREE.Vector2).length() > 1, 'the fins\' marks would lie on the body too');
  assert.ok(u.plainIn.value.x > 0 && u.plainIn.value.z > u.plainIn.value.y, 'the plain wall');
});

test('F-35A: a body section looked up is the section itself, and a height between two is between theirs', async () => {
  const { outline, section, skinY } = await import('../../src/aircraft/models/f35aShape');
  for (const cm of [-620, -300, 0, 210, 450]) assert.ok(section(cm).every(([x, y]) => { const o = outline(cm / 100); let d = Infinity; for (let i = 0; i + 1 < o.length; i++) { const [a, b] = [o[i], o[i + 1]], dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))); d = Math.min(d, Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y)); } return d < 0.002; }), `section at ${cm} cm`);
  for (const [x, z] of [[0.2, -5], [0.6, -1.5], [0.8, 1.234], [0.4, 3.333]]) {
    const y = skinY(x, z, true), lo = skinY(x, z - 0.005, true), hi = skinY(x, z + 0.005, true);
    assert.ok(y >= Math.min(lo, hi) - 0.002 && y <= Math.max(lo, hi) + 0.002, `the back at ${x}, ${z}`);
  }
});

test('F-35A: the wing pylons stand where the real ones do, reach into the wing, stay clear of the flaps, and match left to right', async () => {
  const { SPECS } = await import('../../src/aircraft/specs');
  const { jetRacks } = await import('../../src/aircraft/models/racks');
  const { wingAt, wing } = await import('../../src/aircraft/models/f35aShape');
  const { v } = await jet();
  const st = (id: number) => SPECS.F35A.stations.find((s) => s.id === id)!;
  // the programme office's stores drawing: 121 and 167.5 inches from the middle; the outer missile beyond its pylon, 193 inches or a little more
  near(st(8).pos[0], 121 * 0.0254, 0.005, 'inner pylon');
  near(st(9).pos[0], 167.5 * 0.0254, 0.005, 'middle pylon');
  assert.ok(st(10).pos[0] > 193 * 0.0254 && st(10).pos[0] < 5.2, 'outer missile');
  // both flaps of a wing as far down as they go
  v.root.updateMatrixWorld(true);
  const inv = v.body.matrixWorld.clone().invert(), flaps: THREE.Vector3[][] = [];
  for (const s of v.surfaces) if (s.kind === 'lef' || s.kind === 'flaperon') {
    s.pivot.quaternion.setFromAxisAngle(s.axis, (s.maxDeg * Math.PI) / 180);
    s.pivot.updateMatrixWorld(true);
    s.pivot.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const M = inv.clone().multiply(m.matrixWorld), p = m.geometry.getAttribute('position'), ix = m.geometry.getIndex(), at = (i: number) => new THREE.Vector3().fromBufferAttribute(p, ix ? ix.getX(i) : i).applyMatrix4(M);
      for (let i = 0; i + 2 < (ix ? ix.count : p.count); i += 3) flaps.push([at(i), at(i + 1), at(i + 2)]);
    });
  }
  assert.ok(flaps.length > 1000, `${flaps.length} triangles of flaps`);
  const box = (T: THREE.Vector3[]) => new THREE.Box3().setFromPoints(T);
  const boxes = flaps.map(box);
  for (const [l, r] of [[3, 8], [2, 9], [1, 10]]) for (const store of st(r).allowed) {
    const tri = [l, r].map((id) => {
      const g = jetRacks(SPECS.F35A, [{ def: st(id), store }]).geo!, p = g.getAttribute('position'), ix = g.getIndex()!, at = (i: number) => new THREE.Vector3().fromBufferAttribute(p, ix.getX(i));
      return Array.from({ length: ix.count / 3 }, (_, i) => [at(i * 3), at(i * 3 + 1), at(i * 3 + 2)]);
    });
    const what = `station ${r} with ${store}`, own = tri[1].flat(), X = r === 10 ? 4.914 : st(r).pos[0];
    // into the wing from below, and not out of its top
    const inside = own.filter((p) => Math.abs(p.x - X) < 0.08 && p.z > wing.le(p.x) + 0.05 && p.z < wing.te(p.x) - 0.05 && p.y > wingAt(p.x, p.z)[0] + 0.005);
    const zs = inside.map((p) => p.z);
    assert.ok(Math.max(...zs) - Math.min(...zs) > 0.6, `${what}: the pylon meets the wing along ${(Math.max(...zs) - Math.min(...zs)).toFixed(2)} m`);
    for (const p of own) if (p.z > wing.le(p.x) + 0.02 && p.z < wing.te(p.x) - 0.02) assert.ok(p.y < wingAt(p.x, p.z)[1] - 0.004, `${what}: a corner at ${p.toArray().map((q) => q.toFixed(2))} comes out of the wing's top`);
    // no edge of the pylon goes through a drooped flap
    for (const T of tri[1]) {
      const b = box(T);
      flaps.forEach((F, i) => {
        if (!b.intersectsBox(boxes[i])) return;
        for (const [A, B] of [[T, F], [F, T]]) for (let e = 0; e < 3; e++) {
          const from = A[e], to = A[(e + 1) % 3], len = from.distanceTo(to);
          if (len > 1e-5) assert.ok(hit([B], from.toArray(), to.toArray()) > len, `${what}: touches a drooped flap at ${from.toArray().map((q) => q.toFixed(2))}`);
        }
      });
    }
    // the left one is the right one's mirror image
    const [bl, br] = tri.map((T) => box(T.flat()));
    near(bl.min.x, -br.max.x, 0.003, `${what}: outer edge`);
    near(bl.max.x, -br.min.x, 0.003, `${what}: inner edge`);
    near(bl.min.y, br.min.y, 0.003, `${what}: lowest point`);
    near(bl.max.z, br.max.z, 0.003, `${what}: rear end`);
  }
});
