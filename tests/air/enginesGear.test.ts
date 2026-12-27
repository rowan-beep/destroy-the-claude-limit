// The engines seen from behind and the landing gear of the F-15EX, F-16C, F/A-18E, Rafale C, F-35A and Su-35S, after close-up photographs: the
// wheels' holes, the walls that must face the eye, the pipes that must be closed at their far end, and the legs' small parts, which must
// go up into the bays with the legs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

const noop = (): unknown =>
  new Proxy(function () {}, { get: (_t, k) => (k === 'width' || k === 'height' ? 64 : k === 'data' ? new Uint8ClampedArray(64 * 64 * 4) : noop()), apply: () => noop() });
(globalThis as Record<string, unknown>).document ??= {
  createElement: () => ({ width: 64, height: 64, style: {}, getContext: () => noop(), toDataURL: () => '' }),
};

/** the holes of each jet's main wheel, counted on photographs, and the circle to count them on (a fraction of the tyre's radius) */
const JETS = {
  F15EX: { holes: 14, ring: 0.372 },
  F16C: { holes: 13, ring: 0.36 },
  FA18EF: { holes: 6, ring: 0.277 },
  RAFALE: { holes: 9, ring: 0.287 },
  F35A: { holes: 9, ring: 0.388 },
  SU35: { holes: 18, ring: 0.1546 },
} as const;
type Name = keyof typeof JETS;

const built = new Map<Name, Awaited<ReturnType<typeof make>>>();
async function make(name: Name) {
  const { AirframeVisual } = await import('../../src/aircraft/models/visual');
  const { Aircraft } = await import('../../src/aircraft/aircraft');
  const build = {
    F15EX: async () => (await import('../../src/aircraft/models/f15ex')).buildF15EX,
    F16C: async () => (await import('../../src/aircraft/models/f16')).buildF16,
    FA18EF: async () => (await import('../../src/aircraft/models/fa18')).buildFA18,
    RAFALE: async () => (await import('../../src/aircraft/models/rafale')).buildRafale,
    F35A: async () => (await import('../../src/aircraft/models/f35a')).buildF35A,
    SU35: async () => (await import('../../src/aircraft/models/su35')).buildSu35,
  }[name];
  const ac = new Aircraft(name, 'blue', 'T'), v = new AirframeVisual(ac);
  (await build())(v);
  return { v, ac };
}
const jet = async (name: Name) => { const j = built.get(name) ?? (await make(name)); built.set(name, j); return j; };
type Jet = Awaited<ReturnType<typeof make>>;
const pose = ({ v, ac }: Jet, set: Record<string, unknown>) => {
  Object.assign(ac.fm, { onGround: false, agl: 500 }, set);
  for (let i = 0; i < 60; i++) v.update(0.05);
  v.root.updateMatrixWorld(true);
};

interface Soup { t: Float64Array; side: Int8Array; mesh: THREE.Mesh[]; of: Int32Array }
/** the triangles in sight of what `sel` takes, in the body's frame, moved to wherever their morphs have them */
function soup(v: Jet['v'], sel: (m: THREE.Mesh) => boolean): Soup {
  const t: number[] = [], side: number[] = [], mesh: THREE.Mesh[] = [], of: number[] = [], inv = v.body.matrixWorld.clone().invert(), p = new THREE.Vector3();
  v.body.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !sel(m)) return;
    for (let q: THREE.Object3D | null = m; q; q = q.parent) if (!q.visible) return;
    const mat = m.material as THREE.MeshStandardMaterial;
    if ((mat.transparent && mat.opacity < 0.99) || mat.blending === THREE.AdditiveBlending || mat.colorWrite === false) return;
    const a = m.geometry.getAttribute('position'), ix = m.geometry.getIndex(), n = ix ? ix.count : a.count, W = inv.clone().multiply(m.matrixWorld), id = mesh.push(m) - 1;
    for (let i = 0; i + 2 < n; i += 3) {
      for (let k = 0; k < 3; k++) { m.getVertexPosition(ix ? ix.getX(i + k) : i + k, p).applyMatrix4(W); t.push(p.x, p.y, p.z); }
      side.push(mat.side); of.push(id);
    }
  });
  return { t: Float64Array.from(t), side: Int8Array.from(side), mesh, of: Int32Array.from(of) };
}
/** what a ray along `d` meets, nearest first: how far, the mesh, and if its face looks at the eye (or has two faces) */
function hits(s: Soup, o: number[], d: number[]): { q: number; m: THREE.Mesh; shown: boolean }[] {
  const out: { q: number; m: THREE.Mesh; shown: boolean }[] = [], { t } = s, [dx, dy, dz] = d, [ox, oy, oz] = o;
  for (let i = 0, k = 0; k < s.of.length; i += 9, k++) {
    const e1x = t[i + 3] - t[i], e1y = t[i + 4] - t[i + 1], e1z = t[i + 5] - t[i + 2], e2x = t[i + 6] - t[i], e2y = t[i + 7] - t[i + 1], e2z = t[i + 8] - t[i + 2];
    const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-12) continue;
    const sx = ox - t[i], sy = oy - t[i + 1], sz = oz - t[i + 2], u = (sx * px + sy * py + sz * pz) / det;
    if (u < 0 || u > 1) continue;
    const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, w = (dx * qx + dy * qy + dz * qz) / det;
    if (w < 0 || u + w > 1) continue;
    const q = (e2x * qx + e2y * qy + e2z * qz) / det;
    if (q > 0) out.push({ q, m: s.mesh[s.of[k]], shown: s.side[k] === THREE.DoubleSide || (det > 0) === (s.side[k] === THREE.FrontSide) });
  }
  return out.sort((a, b) => a.q - b.q);
}
const inside = (o: THREE.Object3D, roots: THREE.Object3D[]) => { for (let q: THREE.Object3D | null = o; q; q = q.parent) if (roots.includes(q)) return true; return false; };
/** where a leg's wheel stands, left to right, in the body's frame */
const across = (v: Jet['v'], l: Jet['v']['gear'][number]) => v.body.worldToLocal(new THREE.Vector3().setFromMatrixPosition(l.rig!.wheels[0].matrixWorld)).x;
/** a leg with its wheels, braces and links */
const parts = (l: Jet['v']['gear'][number]): THREE.Object3D[] => [l.pivot, ...l.rig!.braces.flatMap((b) => [b.m1, b.m2])];

for (const name of Object.keys(JETS) as Name[]) {
  test(`${name}: the main wheels have the real one's holes, their walls facing the eye, and nothing shows through them`, async () => {
    const j = await jet(name), { holes, ring } = JETS[name];
    pose(j, { gearPos: 1 });
    const inv = j.v.body.matrixWorld.clone().invert();
    const mains = j.v.gear.filter((l) => l.rig && Math.abs(across(j.v, l)) > 0.6);
    assert.equal(mains.length, 2);
    for (const l of mains) {
      const wheel = l.rig!.wheels[0], q0 = l.rig!.wheelR * ring, s = soup(j.v, (m) => inside(m, [wheel])), c = new THREE.Vector3().setFromMatrixPosition(wheel.matrixWorld).applyMatrix4(inv), e = Math.sign(c.x);
      const M = new THREE.Matrix4().multiplyMatrices(inv, wheel.matrixWorld), at = (x: number, a: number, r: number) => new THREE.Vector3(x, Math.sin(a) * r, Math.cos(a) * r).applyMatrix4(M);
      const out = at(1, 0, 0).sub(at(0, 0, 0)).x * e > 0 ? 1 : -1, d = at(-out, 0, 0).sub(at(0, 0, 0)).toArray(), n = holes * 40;
      const depth = Array.from({ length: n }, (_, i) => {
        const h = hits(s, at(out * 0.6, (i / n) * Math.PI * 2, q0).toArray(), d).filter((q) => q.shown);
        assert.ok(h.length, `${name}: the wheel is open at ${i}`);
        return h[0].q;
      });
      const face = [...depth].sort((a, b) => a - b)[Math.floor(n * 0.2)], deep = depth.map((q) => q > face + 0.012);
      assert.equal(deep.filter((x, i) => x && !deep[(i + n - 1) % n]).length, holes, `${name}: holes in the main wheel`);
      // from a slant, what the eye meets first is never the back of a face
      const back = new THREE.Vector3(-out, 0.42, 0.3).transformDirection(M);
      let bad = 0;
      for (let i = 0; i < n; i++) {
        const p = at(0, (i / n) * Math.PI * 2, q0).addScaledVector(back, -0.6), h = hits(s, p.toArray(), back.toArray());
        const k = h.findIndex((q) => q.shown);
        if (k < 0 || (k > 0 && h[k].q - h[0].q > 0.004)) bad++;
      }
      assert.ok(bad <= n * 0.01, `${name}: ${bad} of ${n} rays meet a wheel's face from behind`);
    }
  });

  test(`${name}: the engines are shut off at the far end and whole inside, petals open and shut`, async () => {
    const j = await jet(name);
    for (const lit of [0, 1]) {
      j.ac.fm.rpm.fill(1);
      j.ac.fm.ab.fill(lit);
      pose(j, { gearPos: 0 });
      const noz = j.v.nozzles[0], r = noz.radius, c = noz.parent ? j.v.body.worldToLocal(noz.parent.localToWorld(noz.pos.clone())) : noz.pos; // (a nozzle that swivels: from its gimbal)
      const s = soup(j.v, (m) => m.geometry.getAttribute('position') !== undefined);
      let bad = 0, n = 0;
      for (let a = 0; a < 24; a++) for (const k of [0.06, 0.18, 0.3, 0.42, 0.54]) {
        const y = c.y + Math.sin((a / 24) * Math.PI * 2 + k) * r * k, x = c.x + Math.cos((a / 24) * Math.PI * 2 + k) * r * k, h = hits(s, [x, y, c.z + 3], [0, 0, -1]), f = h.findIndex((q) => q.shown);
        n++;
        assert.ok(f >= 0 && h[f].q > 3 && h[f].q < 7, `${name}: something shuts the pipe at ${k}, ${f >= 0 ? h[f].q.toFixed(2) : 'nothing'}`);
        if (f > 0 && h[f].q - h[0].q > 0.02) bad++;
      }
      assert.ok(bad <= 1, `${name}: ${bad} of ${n} looks into the pipe go through a face's back`);
    }
  });

  test(`${name}: with the gear up nothing of a leg shows, and the left and right legs are alike`, async () => {
    const j = await jet(name);
    pose(j, { gearPos: 0.0001 });
    const legs = j.v.gear.filter((l) => l.rig), all = legs.flatMap(parts), STEP = 0.02;
    const s = soup(j.v, () => true), top = new Map<number, [number, boolean]>(), leg = s.mesh.map((m) => inside(m, all));
    // the lowest thing over each spot of the ground under the jet
    for (let k = 0, i = 0; k < s.of.length; k++, i += 9) {
      const { t } = s, xs = [t[i], t[i + 3], t[i + 6]], zs = [t[i + 2], t[i + 5], t[i + 8]], ar = (xs[1] - xs[0]) * (zs[2] - zs[0]) - (xs[2] - xs[0]) * (zs[1] - zs[0]);
      if (Math.abs(ar) < 1e-10) continue;
      for (let a = Math.ceil(Math.min(...xs) / STEP); a <= Math.max(...xs) / STEP; a++) for (let b = Math.ceil(Math.min(...zs) / STEP); b <= Math.max(...zs) / STEP; b++) {
        const x = a * STEP, z = b * STEP, u = ((xs[1] - x) * (zs[2] - z) - (xs[2] - x) * (zs[1] - z)) / ar, w = ((xs[2] - x) * (zs[0] - z) - (xs[0] - x) * (zs[2] - z)) / ar;
        if (u < 0 || w < 0 || u + w > 1) continue;
        const y = u * t[i + 1] + w * t[i + 4] + (1 - u - w) * t[i + 7], key = (a + 1000) * 4096 + b + 1000, was = top.get(key);
        if (!was || y < was[0]) top.set(key, [y, leg[s.of[k]]]);
      }
    }
    assert.equal([...top.values()].filter((q) => q[1]).length, 0, `${name}: a leg shows in the belly`);
    pose(j, { gearPos: 1 });
    const box = (l: (typeof legs)[number]) => { const q = soup(j.v, (m) => inside(m, parts(l))), b = new THREE.Box3(); for (let i = 0; i < q.t.length; i += 3) b.expandByPoint(new THREE.Vector3(q.t[i], q.t[i + 1], q.t[i + 2])); return { b, n: q.of.length }; };
    const [a, b] = legs.filter((l) => Math.abs(across(j.v, l)) > 0.6).sort((p, q) => across(j.v, p) - across(j.v, q)).map(box);
    assert.equal(a.n, b.n);
    const d = Math.max(Math.abs(a.b.min.x + b.b.max.x), Math.abs(a.b.max.x + b.b.min.x), Math.abs(a.b.min.y - b.b.min.y), Math.abs(a.b.max.z - b.b.max.z), Math.abs(a.b.min.z - b.b.min.z));
    assert.ok(d < 0.004, `${name}: left and right legs differ by ${d.toFixed(4)}`);
  });
}

test('landing gear details: a cast wheel has walls that face into its holes, whole triangles and real numbers', async () => {
  const { castWheel, band, hose, plate, flange, brake } = await import('../../src/aircraft/models/gearDetails');
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), up = V(0, 0, 0), top = V(0, 0.4, 0);
  const w = castWheel({ R: 0.25, hw: 0.1, s: 1, holes: 9, at: 0.5, size: [0.08, 0.1], bolts: 9 }), h = hose([up, V(0.1, 0.2, 0), top], 0.01), p = plate(up, top, 0.05, 1, V(0, 0, 1)), f = flange(up, top, 0.05, 0.01, 8), b = brake({ c: up, to: V(1, 0, 0), x: 0.05, reach: 0.05, pistons: [0, 90, 180], r: 0.1, q: 0.02, disc: 0.15 });
  const all = { cast: w.cast, bolts: w.bolts, well: w.well, hose: h.hose, ends: h.ends, sheet: p.sheet, print: p.print, ring: f.ring, heads: f.heads, band: band(up, top, 0.5, 0.05, 0.02, V(0, 0, 1)), star: b.cast, caps: b.caps, discs: b.discs, pipe: b.pipe };
  for (const [k, g] of Object.entries(all)) {
    const a = g.getAttribute('position');
    assert.equal((g.getIndex()?.count ?? a.count) % 3, 0, k);
    assert.ok(a.count > 0 && Array.from(a.array).every(Number.isFinite), k);
  }
});
