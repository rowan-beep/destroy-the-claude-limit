// The wing vapour's fit (src/render/vapor.ts): fitting the vapour to a jet's airframe used to drop 600 to 1700 rays through
// its far model, each tested against every triangle (30 000 to 80 000), the first time each jet pulled hard: a 0.3 to
// 1.4 s freeze per jet in a 5v5. Now the probe sorts the triangles onto a grid first, the fit is kept per model, and
// the combat renderer fits each jet as its model is built. Checked here, in Node, on every jet's real model: the probe
// answers exactly as the old THREE.Raycaster probe did, the vapour comes out the same, and it is fast.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

// a stand-in canvas: the models paint textures (decals, cockpit screens) these checks never look at
const noop = (): unknown =>
  new Proxy(function () {}, { get: (_t, k) => (k === 'width' || k === 'height' ? 64 : k === 'data' ? new Uint8ClampedArray(64 * 64 * 4) : noop()), apply: () => noop() });
(globalThis as Record<string, unknown>).document ??= {
  createElement: () => ({ width: 64, height: 64, style: {}, getContext: () => noop(), toDataURL: () => '' }),
};

const load = async () => {
  const models = await import('../../src/aircraft/models');
  const specs = await import('../../src/aircraft/specs');
  const vapor = await import('../../src/render/vapor');
  return { models, specs, vapor };
};

/** the probe as it was (7.15.32): a THREE.Raycaster through every triangle of every part */
function raycasterProbe(parts: { geo: THREE.BufferGeometry }[]): (x: number, z: number) => number | null {
  const meshes = parts.map((p) => {
    const m = new THREE.Mesh(p.geo, new THREE.MeshBasicMaterial());
    m.matrixAutoUpdate = false;
    m.matrixWorld.identity();
    return m;
  });
  const rc = new THREE.Raycaster();
  const o = new THREE.Vector3(), d = new THREE.Vector3(0, -1, 0);
  return (x, z) => {
    o.set(x, 8, z);
    rc.set(o, d);
    let best: number | null = null;
    for (const m of meshes) for (const h of rc.intersectObject(m, false)) if (best === null || h.point.y > best) best = h.point.y;
    return best;
  };
}

const jet = (type: string) => ({ type, spec: undefined as never, callsign: 'T', stations: [], team: 'blue', fm: { mach: 0.8 } });

/** the vapour prisms' corners on a jet (every hull mesh the effect hung on the airframe) */
function hullCorners(root: THREE.Object3D): number[] {
  const out: number[] = [];
  root.traverse((o) => {
    if (o.name === 'vapor-hull') out.push(...((o as THREE.Mesh).geometry.attributes.position.array as Float32Array));
  });
  return out;
}

/** the tailplanes and canards the vapour sits on */
function tailMeshes(v: { surfaces: { kind: string; pivot: THREE.Object3D }[] }): THREE.Mesh[] {
  return v.surfaces
    .filter((s) => s.kind === 'stab' || s.kind === 'canard')
    .map((s) => s.pivot.children.find((c) => (c as THREE.Mesh).isMesh) as THREE.Mesh | undefined)
    .filter((m): m is THREE.Mesh => !!m);
}

test('the probe: the highest face hit from above, back faces and anything above 8 m left out', async () => {
  const { vapor } = await load();
  const quad = (y: number, up: boolean, x0 = -1, x1 = 1) => {
    const g = new THREE.PlaneGeometry(x1 - x0, 2);
    g.rotateX(up ? -Math.PI / 2 : Math.PI / 2);
    g.translate((x0 + x1) / 2, y, 0);
    return g;
  };
  const probe = vapor.probeFromParts([{ geo: quad(0.5, true) }, { geo: quad(1, false) }, { geo: quad(9, true) }, { geo: quad(0.2, true, 2, 4) }]);
  const near = (v: number | null, want: number) => v !== null && Math.abs(v - want) < 1e-6;
  assert.ok(near(probe(0, 0), 0.5), 'the face-up square under the face-down one');
  assert.ok(near(probe(3, 0.5), 0.2), 'the second square');
  assert.equal(probe(1.5, 0), null, 'between the squares');
  assert.equal(probe(0, 5), null, 'off the side');
  assert.equal(vapor.probeFromParts([])(0, 0), null, 'nothing to probe');
});

test('every jet: the probe answers as the Raycaster did (wing fit rays, and a grid over each tailplane / canard)', async () => {
  const { models, specs, vapor } = await load();
  let asked = 0;
  for (const type of specs.AIRCRAFT_TYPES) {
    const ac = { ...jet(type), spec: specs.SPECS[type] } as never;
    const v = models.createAirframe(ac);
    const parts = v.farLod!.parts;
    const fast = vapor.probeFromParts(parts), slow = raycasterProbe(parts);
    // the rays the wing fit drops (every 10th checked against the Raycaster: it is slow, that is the point)
    const rays: [number, number][] = [];
    new vapor.VaporFx(ac, v, null, (x, z) => (rays.push([x, z]), fast(x, z))).dispose();
    assert.ok(rays.length > 300, `${type}: only ${rays.length} rays in the wing fit`);
    for (let i = 0; i < rays.length; i += 10) {
      const [x, z] = rays[i];
      assert.equal(fast(x, z), slow(x, z), `${type}: wing ray at (${x.toFixed(3)}, ${z.toFixed(3)})`);
      asked++;
    }
    // the tailplanes and canards: a 20 cm grid over each, past its edges
    for (const m of tailMeshes(v)) {
      const g = m.geometry;
      g.computeBoundingBox();
      const bb = g.boundingBox!;
      const pf = vapor.probeFromParts([{ geo: g }]), ps = raycasterProbe([{ geo: g }]);
      for (let x = bb.min.x - 0.1; x <= bb.max.x + 0.1; x += 0.2)
        for (let z = bb.min.z - 0.1; z <= bb.max.z + 0.1; z += 0.2) {
          assert.equal(pf(x, z), ps(x, z), `${type}: tail surface at (${x.toFixed(3)}, ${z.toFixed(3)})`);
          asked++;
        }
    }
    models.releaseAirframe(v);
  }
  assert.ok(asked > 2000, `only ${asked} rays compared`);
});

test('F-16C and Gripen: the vapour prisms are the same as the Raycaster-fitted ones, to the last bit', async () => {
  const { models, specs, vapor } = await load();
  for (const type of ['F16C', 'GRIPEN'] as const) {
    const ac = { ...jet(type), spec: specs.SPECS[type] } as never;
    const old = models.createAirframe(ac), now = models.createAirframe(ac);
    const a = new vapor.VaporFx(ac, old, null, raycasterProbe(old.farLod!.parts));
    vapor.prepareVaporFit(ac, now);
    const b = new vapor.VaporFx(ac, now, null, vapor.wingFit(ac, now));
    const ca = hullCorners(old.root), cb = hullCorners(now.root);
    assert.ok(ca.length > 1000, `${type}: no vapour prisms`);
    assert.deepEqual(cb, ca, `${type}: the prisms moved`);
    a.dispose();
    b.dispose();
    models.releaseAirframe(old);
    models.releaseAirframe(now);
  }
});

test('every jet: fitted once per model as it is built; the first hard pull then costs next to nothing', async () => {
  const { models, specs, vapor } = await load();
  for (const type of specs.AIRCRAFT_TYPES) {
    const ac = { ...jet(type), spec: specs.SPECS[type] } as never;
    const v1 = models.createAirframe(ac), v2 = models.createAirframe(ac);
    let t = performance.now();
    vapor.prepareVaporFit(ac, v1);
    const prep = performance.now() - t;
    // GUESS (a loose bound for slow machines): fitting a model takes 6 to 18 ms here; the old fit took 300 to 1400 ms
    assert.ok(prep < 250, `${type}: fitting took ${prep.toFixed(0)} ms`);
    // a second jet of the same type and team shares the fit, and fitting it again is a lookup
    t = performance.now();
    vapor.prepareVaporFit(ac, v2);
    assert.ok(performance.now() - t < 5, `${type}: the second jet was fitted again`);
    assert.equal(vapor.wingFit(ac, v2), vapor.wingFit(ac, v1), `${type}: two fits for one model`);
    // the effect itself, on the first hard pull: hulls, materials, the barrier cloud (1 to 3 ms here)
    t = performance.now();
    const vf = new vapor.VaporFx(ac, v2, null, vapor.wingFit(ac, v2));
    const make = performance.now() - t;
    assert.ok(make < 100, `${type}: making the vapour took ${make.toFixed(0)} ms`);
    // and it is the same vapour as on the first jet
    const vf1 = new vapor.VaporFx(ac, v1, null, vapor.wingFit(ac, v1));
    assert.deepEqual(hullCorners(v2.root), hullCorners(v1.root), `${type}: two jets of one model got different vapour`);
    vf.dispose();
    vf1.dispose();
    models.releaseAirframe(v1);
    models.releaseAirframe(v2);
  }
});
