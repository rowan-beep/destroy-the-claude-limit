// Every jet looked over: no sheet of skin is see-through from behind, nothing stands across an intake or in a wheel bay,
// and the X-15 has its metal hood with two windows, its steel skids, and fins that end clear of the rocket's bell.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

const noop = (): unknown =>
  new Proxy(function () {}, { get: (_t, k) => (k === 'width' || k === 'height' ? 64 : k === 'data' ? new Uint8ClampedArray(64 * 64 * 4) : noop()), apply: () => noop() });
(globalThis as Record<string, unknown>).document ??= {
  createElement: () => ({ width: 64, height: 64, style: {}, getContext: () => noop(), toDataURL: () => '' }),
};
const near = (a: number, b: number, tol: number, what: string) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a.toFixed(3)} (want ${b} +- ${tol})`);
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
type Type = 'F15EX' | 'FA18EF' | 'F16C' | 'TYPHOON' | 'SU35' | 'RAFALE' | 'F22' | 'MIG31' | 'SR71' | 'X15' | 'SU57' | 'GRIPEN' | 'J20' | 'F35A';
const ALL: Type[] = ['F15EX', 'FA18EF', 'F16C', 'TYPHOON', 'SU35', 'RAFALE', 'F22', 'MIG31', 'SR71', 'X15', 'SU57', 'GRIPEN', 'J20', 'F35A'];

const made = new Map<Type, ReturnType<typeof build>>();
async function build(type: Type) {
  const { createAirframe } = await import('../../src/aircraft/models');
  const { Aircraft } = await import('../../src/aircraft/aircraft');
  const ac = new Aircraft(type, 'blue', 'T');
  // (the weapons are closed bodies of their own)
  for (const s of ac.stations) s.store = null;
  const v = createAirframe(ac);
  v.root.updateMatrixWorld(true);
  return { v, ac };
}
const jet = (type: Type) => made.get(type) ?? (made.set(type, build(type)), made.get(type)!);
type Jet = Awaited<ReturnType<typeof jet>>;
const gear = ({ v, ac }: Jet, pos: number) => {
  Object.assign(ac.fm, { onGround: false, agl: 500, gearPos: pos });
  for (let i = 0; i < 60; i++) v.update(0.05);
  v.root.updateMatrixWorld(true);
};
const shown = (o: THREE.Object3D): boolean => { for (let q: THREE.Object3D | null = o; q; q = q.parent) if (!q.visible) return false; return true; };
const mats = (m: THREE.Mesh): THREE.Material[] => (Array.isArray(m.material) ? m.material : [m.material]);
/** the triangles in sight that `sel` takes, in the body's frame */
const tris = ({ v }: Jet, sel: (m: THREE.Mesh) => boolean, top: THREE.Object3D = v.body): THREE.Vector3[][] => {
  const out: THREE.Vector3[][] = [], inv = v.body.matrixWorld.clone().invert();
  top.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !shown(m) || !sel(m)) return;
    const M = inv.clone().multiply(m.matrixWorld), p = m.geometry.getAttribute('position'), ix = m.geometry.getIndex(), n = ix ? ix.count : p.count;
    const at = (i: number) => new THREE.Vector3().fromBufferAttribute(p, ix ? ix.getX(i) : i).applyMatrix4(M);
    for (let i = 0; i + 2 < n; i += 3) out.push([at(i), at(i + 1), at(i + 2)]);
  });
  return out;
};
/** how far along the ray the first of these triangles stands (either side), or Infinity */
const first = (T: THREE.Vector3[][], from: THREE.Vector3, dir: THREE.Vector3): number => {
  const ray = new THREE.Ray(from, dir.clone().normalize()), hit = new THREE.Vector3();
  let best = Infinity;
  for (const [a, b, c] of T) if (ray.intersectTriangle(a, b, c, false, hit)) best = Math.min(best, hit.distanceTo(from));
  return best;
};
const painted = (m: THREE.Mesh) => mats(m).some((x) => !!x.userData.skinUniforms);

for (const type of ALL)
  test(`${type}: no solid part is see-through from behind`, async () => {
    const { ONE_SIDED } = await import('../../src/aircraft/models/inside');
    const { v } = await jet(type), bare: string[] = [];
    let coated = 0;
    v.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      for (const x of mats(m)) {
        if (x.userData.inside) { coated++; assert.equal(x.side, THREE.DoubleSide); }
        const lit = (x as THREE.MeshStandardMaterial).isMeshStandardMaterial || (x as THREE.MeshLambertMaterial).isMeshLambertMaterial;
        if (lit && x.side === THREE.FrontSide && !x.transparent && x.blending === THREE.NormalBlending && !x.userData[ONE_SIDED]) bare.push(m.name || x.type);
      }
    });
    assert.ok(coated > 3, `${coated} coated parts`);
    assert.deepEqual(bare, []);
  });

test('the coat keeps what a material did before, and is put on once', async () => {
  const { coatInsides } = await import('../../src/aircraft/models/inside');
  const m = new THREE.MeshStandardMaterial(), g = new THREE.Group();
  let runs = 0;
  m.onBeforeCompile = () => { runs++; };
  g.add(new THREE.Mesh(new THREE.PlaneGeometry(), m));
  coatInsides(g);
  const key = m.customProgramCacheKey();
  coatInsides(g);
  assert.equal(m.customProgramCacheKey(), key);
  const sh = { uniforms: {} as Record<string, unknown>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  m.onBeforeCompile(sh as never, null as never);
  assert.equal(runs, 1);
  assert.ok(sh.uniforms.insideNear && sh.vertexShader.includes('float away') && sh.fragmentShader.includes('gl_FrontFacing ) {'), 'the shader has both parts of the coat');
});

test('from the seat the skin round the pilot stays out of the way', async () => {
  const { INSIDE_NEAR } = await import('../../src/aircraft/models/inside');
  const { v } = await jet('X15');
  v.setCockpitView(true);
  assert.ok(INSIDE_NEAR.value > 3);
  v.setCockpitView(false);
  assert.equal(INSIDE_NEAR.value, 0);
});

for (const [type, x, y0, y1, z0, far] of [['FA18EF', 0.95, -0.35, -0.05, -2.2, 3.4], ['F15EX', 1.2, -0.3, -0.06, -3.6, 4.6]] as [Type, number, number, number, number, number][])
  test(`${type}: nothing stands across the intakes`, async () => {
    // straight back from the middle of the mouth, the first thing met is the duct's wall or the fan, deep inside
    const T = tris(await jet(type), () => true);
    for (const s of [1, -1]) for (const y of [y0, (y0 + y1) / 2, y1]) {
      const d = first(T, V(x * s, y, z0), V(0, 0, 1));
      assert.ok(d > far * 0.5 && d < far * 2.2, `${type} at ${x * s}, ${y}: ${d.toFixed(2)} m to the first thing in the duct`);
    }
  });

test('Typhoon: the main wheel bays are clear of the body side behind the wing root', async () => {
  const T = tris(await jet('TYPHOON'), painted);
  const c = new THREE.Vector3(), n = new THREE.Vector3();
  const left = T.filter(([a, b, d]) => {
    c.copy(a).add(b).add(d).divideScalar(3);
    n.subVectors(b, a).cross(d.clone().sub(a)).normalize();
    return Math.abs(c.x) > 1.1 && Math.abs(c.x) < 1.3 && c.z > 0.9 && c.z < 1.8 && c.y > -0.36 && c.y < -0.14 && Math.abs(n.x) > 0.7;
  });
  assert.equal(left.length, 0);
});

test('Su-57: with the slats down the body edge beside them is walled up and painted', async () => {
  const j = await jet('SU57'), T = tris(j, painted);
  for (const s of [1, -1]) {
    const d = first(T, V(3.5 * s, -0.17, 0.42), V(-s, 0, 0));
    assert.ok(d < 0.6, `${s}: ${d.toFixed(2)} m`);
  }
});

test('X-15: the fins end ahead of the base, clear of the rocket bell', async () => {
  const T = tris(await jet('X15'), painted).flat().filter((p) => Math.abs(p.x) < 0.15 && Math.abs(p.y) > 1);
  assert.ok(T.length > 0);
  assert.ok(Math.max(...T.map((p) => p.z)) < 7.4);
  // the lower one is the short stub that stays on for the landing
  near(Math.min(...T.map((p) => p.y)), -1.25, 0.12, 'the lower fin');
});

test('X-15: a metal hood with one flat window a side', async () => {
  const { WINDOW, hood, hoodX } = await import('../../src/aircraft/models/x15Parts');
  const { skin, glass } = hood();
  for (const g of [skin, glass]) {
    g.computeBoundingBox();
    near(g.boundingBox!.max.x + g.boundingBox!.min.x, 0, 1e-3, 'the hood is the same on both sides');
  }
  const two = (g: THREE.BufferGeometry) => { const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); return m; };
  const z = -4.8, y = 0.75, x = hoodX(y, z), ray = new THREE.Raycaster();
  for (const s of [1, -1]) {
    ray.set(V(2 * s, y, z), V(-s, 0, 0));
    near(ray.intersectObject(two(glass))[0].distance, 2 - x, 0.03, 'the window');
    assert.ok(ray.intersectObject(two(skin)).every((h) => Math.abs(h.point.x - x * s) > 0.05), 'no metal over the window');
  }
  // (straight ahead and above there is only metal)
  ray.set(V(0, 3, z), V(0, -1, 0));
  assert.ok(ray.intersectObject(two(skin)).length > 0 && ray.intersectObject(two(glass)).length === 0, 'metal over the head');
  assert.ok(WINDOW.length === 4);
});

test('X-15: it lands on two steel skids, folded forward along the outside of the body in flight', async () => {
  const j = await jet('X15'), { SKID } = await import('../../src/aircraft/models/x15Parts');
  const legs = j.v.gear.filter((g) => g.outside);
  assert.equal(legs.length, 4, 'a strut and a skid a side');
  const pts = () => legs.flatMap((g) => tris(j, () => true, g.pivot).flat());
  gear(j, 1);
  const down = pts();
  near(Math.min(...down.map((p) => p.y)), SKID.bottom, 0.02, 'the skids stand where the wheels stood');
  near(Math.max(...down.map((p) => p.x)) + Math.min(...down.map((p) => p.x)), 0, 0.01, 'both sides alike');
  gear(j, 0);
  const up = pts();
  assert.ok(up.length > 0, 'still in sight when up');
  assert.ok(Math.min(...up.map((p) => p.y)) > -0.95, 'drawn up against the body');
  assert.ok(Math.min(...up.map((p) => p.z)) < Math.min(...down.map((p) => p.z)) - 0.3, 'folded forward');
});

test('a second jet of the same kind has the coat too', async () => {
  const { createAirframe } = await import('../../src/aircraft/models');
  const { Aircraft } = await import('../../src/aircraft/aircraft');
  const v = createAirframe(new Aircraft('F16C', 'red', 'U'));
  await jet('F16C');
  const w = createAirframe(new Aircraft('F16C', 'blue', 'W'));
  for (const q of [v, w]) q.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) for (const x of mats(m)) if (x.userData.inside) assert.ok(x.customProgramCacheKey().includes('|inside-v1'), 'a copied material lost its coat');
  });
});

test('Su-57: nothing of the body stands in the rear weapon bay', async () => {
  const T = tris(await jet('SU57'), painted), c = new THREE.Vector3();
  const left = T.filter(([a, b, d]) => { c.copy(a).add(b).add(d).divideScalar(3); return Math.abs(c.x) < 0.56 && c.y > -0.4 && c.y < -0.18 && c.z > 3.2 && c.z < 8; });
  assert.equal(left.length, 0);
});

test('SR-71: no light comes through the joints across its back', async () => {
  // (skin runs on unbroken under each joint, a few millimetres down; more when measured straight down on the steep shoulder)
  const T = tris(await jet('SR71'), painted);
  for (const z of [-11.1, -4.54]) {
    const over = T.filter((t) => t.every((p) => Math.abs(p.z - z) < 0.06) && t.every((p) => p.y > 0.05) && t.some((p) => p.z > z + 0.006));
    for (const x of [0.05, 0.3, 0.6, 1, 1.4]) {
      const d = Math.min(first(over, V(x, 3, z + 0.006), V(0, -1, 0)), first(over, V(-x, 3, z + 0.02), V(0, -1, 0)));
      const skin = first(T, V(x, 3, z + 0.006), V(0, -1, 0));
      assert.ok(d - skin > 0.0005 && d - skin < 0.025, `z ${z}, x ${x}: the strip lies ${((d - skin) * 1000).toFixed(1)} mm down`);
    }
  }
});
