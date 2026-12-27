// The F-16C's model, built in Node and measured: the real jet's published size, an intake that is open all the way
// to the fan, gear that folds without the wheels meeting, and parts that sit on the skin.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

// a stand-in canvas: the model paints textures (decals) these checks never look at
const noop = (): unknown =>
  new Proxy(function () {}, { get: (_t, k) => (k === 'width' || k === 'height' ? 64 : k === 'data' ? new Uint8ClampedArray(64 * 64 * 4) : noop()), apply: () => noop() });
(globalThis as Record<string, unknown>).document ??= {
  createElement: () => ({ width: 64, height: 64, style: {}, getContext: () => noop(), toDataURL: () => '' }),
};

const near = (a: number, b: number, tol: number, what: string) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a.toFixed(3)} (want ${b} +- ${tol})`);

async function build() {
  const { AirframeVisual } = await import('../../src/aircraft/models/visual');
  const { buildF16 } = await import('../../src/aircraft/models/f16');
  const { SPECS } = await import('../../src/aircraft/specs');
  const spec = SPECS.F16C;
  const v = new AirframeVisual({ type: 'F16C', spec, callsign: 'T', stations: [], team: 'blue' } as never);
  buildF16(v);
  v.root.updateMatrixWorld(true);
  const inv = v.body.matrixWorld.clone().invert();
  const gear = new Set<THREE.Object3D>();
  for (const g of v.gear) {
    g.pivot.traverse((o) => gear.add(o));
    for (const h of g.hideWhenUp) gear.add(h);
  }
  /** every triangle's corners in the body frame, of the meshes `sel` takes */
  const tris = (sel: (m: THREE.Mesh) => boolean): THREE.Vector3[][] => {
    const out: THREE.Vector3[][] = [];
    v.body.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !sel(m)) return;
      const M = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld);
      const p = m.geometry.getAttribute('position'), ix = m.geometry.getIndex();
      const at = (i: number) => new THREE.Vector3().fromBufferAttribute(p, ix ? ix.getX(i) : i).applyMatrix4(M);
      for (let i = 0; i < (ix ? ix.count : p.count); i += 3) out.push([at(i), at(i + 1), at(i + 2)]);
    });
    return out;
  };
  return { v, spec, gear, tris };
}

test('F-16C: the published size, both sides alike, no broken points', async () => {
  const { v, spec, gear, tris } = await build();
  const all = tris((m) => !gear.has(m) && m !== v.canopy && !v.flames.some((f) => f.layers.some((l) => l.mesh === m))).flat();
  for (const p of all) assert.ok(Number.isFinite(p.x + p.y + p.z), 'NaN in the airframe');
  const skin = tris((m) => m.material === v.paintMat).flat();
  const r = (pts: THREE.Vector3[], k: 'x' | 'y' | 'z') => pts.reduce((a, p) => [Math.min(a[0], p[k]), Math.max(a[1], p[k])], [99, -99]);
  const tail = r(skin, 'z')[1];
  const nose = all.filter((p) => Math.abs(p.x) < 0.05 && p.z < -7.3).reduce((a, p) => Math.min(a, p.z), 0);
  near(tail - nose, 15.06, 0.07, 'length with the pitot (49 ft 5 in)');
  const [x0, x1] = r(skin, 'x');
  near(x1 - x0, 9.45, 0.05, 'span over the launchers (31 ft)');
  near(x1 + x0, 0, 0.01, 'symmetry');
  // the top of the fin's cap above the wheels' ground line
  near(r(skin.filter((p) => p.z > 6.6), 'y')[1] + spec.gear.height, 5.09, 0.03, 'height (16 ft 8 in)');
});

test('F-16C: the intake is open from its mouth to the fan, and the duct stays inside the body', async () => {
  const { v, tris } = await build();
  const skin = tris((m) => m.material === v.paintMat);
  // nothing painted crosses the inside of the mouth: rays straight back from in front of it
  const ray = new THREE.Ray(), hit = new THREE.Vector3();
  for (const [x, y] of [[0.15, -0.55], [-0.15, -0.55], [0.3, -0.62], [-0.3, -0.62], [0.1, -0.76], [-0.1, -0.76]]) {
    ray.set(new THREE.Vector3(x, y, -3.9), new THREE.Vector3(0, 0, 1));
    for (const [a, b, c] of skin) {
      if (Math.min(a.z, b.z, c.z) > -1.3 || Math.max(a.z, b.z, c.z) < -3.9) continue;
      if (ray.intersectTriangle(a, b, c, false, hit)) assert.ok(hit.z > -1.3, `skin across the intake at x ${x}, y ${y}, z ${hit.z.toFixed(2)}`);
    }
  }
  const { partMaterials } = await import('../../src/aircraft/models/parts');
  const duct = partMaterials().duct;
  const low = tris((m) => m.material === duct).flat().filter((p) => p.z > -2.9).reduce((a, p) => Math.min(a, p.y), 9);
  assert.ok(low > -0.872, `the duct pokes out of the belly (${low.toFixed(3)})`);
});

test('F-16C: the intake hangs clear of the keel, its upper lip juts forward like a visor', async () => {
  const { v, tris } = await build();
  const skin = tris((m) => m.material === v.paintMat);
  const hits = (o: THREE.Vector3, d: THREE.Vector3, k: 'y' | 'z'): number[] => {
    const ray = new THREE.Ray(o, d), h = new THREE.Vector3(), out: number[] = [];
    for (const [a, b, c] of skin) if (ray.intersectTriangle(a, b, c, false, h)) out.push(h[k]);
    return out.sort((p, q) => p - q);
  };
  // air between the keel and the intake's roof, beside the blade
  for (const x of [0.15, 0.4, -0.4]) {
    const ys = hits(new THREE.Vector3(x, -1.5, -3.2), new THREE.Vector3(0, 1, 0), 'y').filter((y) => y < 0);
    const keel = ys[ys.length - 1], roof = ys[ys.length - 2];
    assert.ok(keel - roof > 0.04 && roof < -0.2, `no air over the intake at x ${x}: ${roof.toFixed(3)} to ${keel.toFixed(3)}`);
  }
  // the mouth's edge: far forward at the top's middle, back at the sides, straight down from there
  const edge = (sel: (p: THREE.Vector3) => boolean) => skin.flat().filter((p) => p.z < -2.9 && p.z > -3.8 && p.y < -0.28 && sel(p)).reduce((a, p) => Math.min(a, p.z), 9);
  // (the lip is nearly a blade along the visor, blunt at the bottom)
  const thick = (x: number, z: number) => { const ys = hits(new THREE.Vector3(x, -1.5, z), new THREE.Vector3(0, 1, 0), 'y').filter((y) => y < -0.27); return ys[ys.length - 1] - ys[0]; };
  for (const x of [-0.45, 0, 0.45]) assert.ok(thick(x, -3.45) < 0.025, `the visor's edge is ${thick(x, -3.45).toFixed(3)} m thick at x ${x}`);
  const top = edge((p) => Math.abs(p.x) < 0.3 && p.y < -0.3 && p.y > -0.36), side = edge((p) => Math.abs(p.x) > 0.6 && p.y < -0.52), low = edge((p) => Math.abs(p.x) < 0.2 && p.y < -0.78);
  near(top, -3.47, 0.03, 'the upper lip');
  near(side, -3.235, 0.02, 'the side of the mouth');
  assert.ok(Math.abs(low - side) < 0.02, `the mouth does not drop straight from its sides to its foot (${(low - side).toFixed(3)})`);
  // (the visor runs almost the whole width, not only its middle)
  near(edge((p) => Math.abs(Math.abs(p.x) - 0.6) < 0.025 && p.y > -0.36), top, 0.06, 'the upper lip near its corners');
});

test('F-16C: the intake keeps its width back to the trunk, without a pinch or a step where the two meet', async () => {
  const { v, tris } = await build();
  const skin = tris((m) => m.material === v.paintMat);
  const wide = (y: number, z: number, s: number): number => {
    const ray = new THREE.Ray(new THREE.Vector3(s * 1.6, y, z), new THREE.Vector3(-s, 0, 0)), h = new THREE.Vector3();
    let best = 0;
    for (const [a, b, c] of skin) if (ray.intersectTriangle(a, b, c, false, h)) best = Math.max(best, h.x * s);
    return best;
  };
  // (below the position light's blister; from 5 cm behind the lip to ahead of the main gear)
  for (const s of [-1, 1]) {
    let last = wide(-0.5, -3.1, s);
    near(last, 0.755, 0.01, 'half width behind the lip');
    for (let z = -3.0; z < -1; z += 0.05) {
      const w = wide(-0.5, z, s);
      assert.ok(Math.abs(w - last) < 0.012, `a step of ${(w - last).toFixed(3)} m at z ${z.toFixed(2)}`);
      last = w;
    }
    assert.ok(wide(-0.5, -2.05, s) > 0.725, `the intake pinches in (${wide(-0.5, -2.05, s).toFixed(3)})`);
  }
});

test('F-16C: the engine sits high and deep in the intake, half hidden by the roof, and a channel runs beside the diverter', async () => {
  const { v, tris } = await build();
  const { partMaterials } = await import('../../src/aircraft/models/parts');
  const duct = tris((m) => m.material === partMaterials().duct), skin = tris((m) => m.material === v.paintMat), all = [...duct, ...skin];
  const first = (o: THREE.Vector3, to: THREE.Vector3, set: THREE.Vector3[][]): THREE.Vector3 | null => {
    const ray = new THREE.Ray(o, to.clone().sub(o).normalize()), h = new THREE.Vector3();
    let best: THREE.Vector3 | null = null;
    for (const [a, b, c] of set) if (ray.intersectTriangle(a, b, c, false, h) && (!best || h.distanceTo(o) < best.distanceTo(o))) best = h.clone();
    return best;
  };
  // from straight ahead: the fan's lower half shows, its top does not
  const seen = (x: number, y: number) => first(new THREE.Vector3(x, -0.6, -8), new THREE.Vector3(x, y, -0.45), all);
  const open = seen(0.15, -0.45), roof = seen(0.15, -0.05);
  assert.ok(open && open.z > -0.75, `the fan is hidden (${open?.z.toFixed(2)})`);
  assert.ok(roof && roof.z < -1, `the fan's top shows (${roof?.z.toFixed(2)})`);
  // the channel between keel and roof, outboard of the diverter, stays open well aft of its front
  for (const s of [-1, 1]) {
    const h = first(new THREE.Vector3(s * 1.2, -0.235, -2.6), new THREE.Vector3(0, -0.235, -2.6), skin);
    assert.ok(h && Math.abs(h.x) < 0.56, `no channel beside the diverter (${h?.x.toFixed(2)})`);
  }
});

test('F-16C: the gear stands where the real one does and folds without its wheels meeting', async () => {
  const { v, spec } = await build();
  const { updateGear } = await import('../../src/aircraft/models/gear');
  near(spec.gear.main - spec.gear.nose, 4.0, 0.05, 'wheelbase (13 ft 2 in)');
  near(spec.gear.track * 2, 2.36, 0.02, 'wheel track (7 ft 9 in)');
  const legs = v.gear.filter((g) => g.rig);
  assert.equal(legs.length, 3);
  const pts = (g: (typeof legs)[0]) => {
    const out: THREE.Vector3[] = [];
    for (const w of g.rig!.wheels) w.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const p = m.geometry.getAttribute('position');
      for (let i = 0; i < p.count; i += 3) out.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld));
    });
    return out;
  };
  const mo = { roll: 0, rate: 0, steer: 0 };
  for (let k = 0; k <= 20; k++) {
    updateGear(v.gear, { gearPos: 1 - k / 20, onGround: false, gs: 0, yaw: 0, squat: 0, sp: 0, sr: 0, dt: 0.02, detail: true }, mo);
    v.root.updateMatrixWorld(true);
    if (!legs[1].pivot.visible) continue;
    for (const g of legs) {
      const x = pts(g).map((p) => p.x);
      const side = Math.sign(g.rig!.hinge.x);
      if (side) assert.ok(Math.min(...x.map((q) => q * side)) > 0.005, `main wheel over the centre line, step ${k}`);
    }
  }
  // (the nose wheel lies flat once it is up)
  const y = pts(legs.find((g) => g.rig!.hinge.x === 0)!).map((p) => p.y);
  assert.ok(Math.max(...y) - Math.min(...y) < 0.28, 'nose wheel not flat');
});

test('F-16C: the gun fires from its port, and the hook and speedbrake are there to move', async () => {
  const { v, spec, tris } = await build();
  const [gx, gy, gz] = spec.gun.port;
  const d = tris((m) => m.material === v.paintMat).flat().reduce((a, p) => Math.min(a, Math.hypot(p.x - gx, p.y - gy, p.z - gz)), 9);
  assert.ok(d < 0.15, `gun port ${d.toFixed(2)} m off the airframe`);
  assert.equal(v.movers.length, 1);
  assert.equal(v.speedbrake!.more!.length, 3);
  // lowered, the hook's point reaches below the wheels with the nose up; stowed it stays under the tail
  const { tip, pivot, maxDeg } = v.movers[0];
  const arm = tip!.clone().sub(pivot.position).applyAxisAngle(new THREE.Vector3(1, 0, 0), (maxDeg * Math.PI) / 180);
  assert.ok(pivot.position.y + arm.y < -1.9, 'hook too short');
});

test('F-16C: the body flows into the strakes and the wing in a hollow curve, and its belly is round', async () => {
  const { v, tris } = await build();
  const skin = tris((m) => m.material === v.paintMat);
  const ray = new THREE.Ray(), hit = new THREE.Vector3();
  /** the skin's height at x, z: from above (dir -1) or from below (dir 1) */
  const height = (x: number, z: number, dir: 1 | -1): number => {
    ray.set(new THREE.Vector3(x, -3 * dir, z), new THREE.Vector3(0, dir, 0));
    let best = NaN;
    for (const [a, b, c] of skin) {
      if (Math.min(a.z, b.z, c.z) > z || Math.max(a.z, b.z, c.z) < z || Math.min(a.x, b.x, c.x) > x || Math.max(a.x, b.x, c.x) < x) continue;
      if (ray.intersectTriangle(a, b, c, false, hit) && !(hit.y * dir > best * dir)) best = hit.y;
    }
    return best;
  };
  // measured on War Thunder's F-16C Block 50 (points picked in its viewer): z, the top at x 0.35 / 0.6 / 0.8 / 1.0; the belly's
  // middle is the mean of four side-on photographs (92-0893, 91-0395 twice, 96-0080), about 3 cm higher than the model's
  for (const [z, a, b, c, d, belly] of [
    [-1.5, 0.737, 0.404, 0.208, 0.103, -0.896],
    [-0.4, 0.678, 0.422, 0.251, 0.168, -0.88],
    [0.52, 0.656, 0.427, 0.278, 0.201, -0.855],
    [1.66, 0.645, 0.44, 0.309, 0.231, -0.818],
  ]) {
    for (const s of [1, -1]) {
      near(height(0.35 * s, z, -1), a, 0.02, `top at x 0.35, z ${z}`);
      near(height(0.6 * s, z, -1), b, 0.02, `top at x 0.6, z ${z}`);
      near(height(0.8 * s, z, -1), c, 0.02, `top at x 0.8, z ${z}`);
      near(height(1.0 * s, z, -1), d, 0.02, `top at x 1.0, z ${z}`);
    }
    near(height(0.03, z, 1), belly, 0.012, `belly at z ${z}`);
    assert.ok(height(0.6, z, 1) > belly + 0.16, `the belly's corner is not round at z ${z}`);
  }
});

test('F-16C: the wing, the tailplanes and the fin stand where they were measured', async () => {
  const { v, tris } = await build();
  const all = tris((m) => m.material === v.paintMat).flat();
  const range = (pts: THREE.Vector3[], k: 'y' | 'z') => pts.reduce((a, p) => [Math.min(a[0], p[k]), Math.max(a[1], p[k])], [99, -99]);
  for (const s of [1, -1]) {
    // the wing just inside its launcher: 1.2 m of chord, ending on the straight trailing edge
    const tip = range(all.filter((p) => p.x * s > 4.4 && p.x * s < 4.64 && p.z < 3.2 && Math.abs(p.y) < 0.2), 'z');
    near(tip[1], 3.1, 0.02, 'wing trailing edge');
    near(tip[0], 1.86, 0.06, 'wing leading edge just inside the launcher');
    // the tailplanes: level with the nozzle's middle at the root, sloping down 10 degrees
    const stab = all.filter((p) => p.x * s > 1.2 && p.z > 3.6 && p.y < 0.5);
    near(range(stab, 'z')[1], 6.872, 0.02, 'tailplane trailing edge');
    const root = range(stab.filter((p) => p.x * s < 1.4), 'y');
    near((root[0] + root[1]) / 2, 0.01, 0.04, 'tailplane root height');
    const end = range(stab.filter((p) => p.x * s > 2.7), 'y');
    near((end[0] + end[1]) / 2, -0.26, 0.04, 'tailplane tip height');
  }
  near(range(all.filter((p) => p.y > 3.0), 'z')[1], 7.15, 0.02, 'fin tip');
  // the wing is the published 4 percent thick (and its camber), and the belly fins' trailing edge is upright
  const mid = range(all.filter((p) => Math.abs(p.x - 3) < 0.08 && p.z < 3.2 && p.z > 0.2), 'y');
  near(mid[1] - mid[0], 0.04 * 2.5 + 0.015, 0.01, 'wing thickness at x 3');
  const fins = all.filter((p) => Math.abs(p.x) > 0.5 && Math.abs(p.x) < 0.8 && p.y < -0.84 && p.z > 2.4);
  near(range(fins, 'z')[1], 4.143, 0.02, 'belly fin trailing edge');
  near(range(fins, 'y')[0], -1.302, 0.02, 'belly fin tip');
});

test('F-16C: the leading-edge flaps droop, the flaperons are wide at the root, the tailplanes are thin, the lamps hang on the nose door', async () => {
  const { v, tris } = await build();
  const { partMaterials } = await import('../../src/aircraft/models/parts');
  const lefs = v.surfaces.filter((s) => s.kind === 'lef'), flaps = v.surfaces.filter((s) => s.kind === 'flaperon');
  assert.equal(lefs.length, 4); // (two pieces a side, meeting at the flaperon's end)
  for (const s of lefs) {
    // a point ahead of the hinge goes down when the surface turns the way it is driven
    const ahead = new THREE.Vector3(0, 0, -0.3).applyAxisAngle(s.axis, 0.3);
    assert.ok(ahead.y < -0.03, 'the leading-edge flap swings up');
  }
  for (const s of flaps.filter((f) => Math.abs(f.pivot.position.x) < 1.3)) near(3.155 - s.pivot.position.z, 0.947, 0.02, 'flaperon chord at the root');
  const skin = tris((m) => m.material === v.paintMat);
  for (const s of [1, -1]) {
    // near the tailplane's tip: the skin's two sides about 5 cm apart, thinning toward its edges
    const thick = (z: number): number => {
      const ray = new THREE.Ray(new THREE.Vector3(2.5007 * s, -2, z), new THREE.Vector3(0, 1, 0)), h = new THREE.Vector3(), ys: number[] = [];
      for (const [a, b, c] of skin) if (ray.intersectTriangle(a, b, c, false, h) && h.y < 0.3) ys.push(h.y);
      return Math.max(...ys) - Math.min(...ys);
    };
    near(thick(6.0), 0.052, 0.006, 'the tailplane\'s thickness');
    assert.ok(thick(5.7) < 0.03, `the tailplane is ${(thick(5.7) * 100).toFixed(1)} cm thick near its front`);
  }
  const lens = partMaterials().lens;
  const legs = v.gear.filter((g) => g.rig);
  for (const g of legs) g.pivot.traverse((o) => assert.notEqual((o as THREE.Mesh).material, lens, 'lamps on a leg'));
  assert.equal(v.gear.filter((g) => !g.rig && g.pivot.children.some((o) => (o as THREE.Mesh).material === lens)).length, 1, 'lamps on the nose door');
});

test('F-16C: from the side, its outline is that of a real Block 50', async () => {
  // (the nose and the canopy measured on War Thunder's model; laid over side-on photographs of 92-0893 and 91-366 (Wikimedia Commons) it follows both
  // jets' outlines to about 1 cm, where the earlier numbers here ran 2 to 11 cm low)
  const { v, spec, gear, tris } = await build();
  const flames = new Set(v.flames.flatMap((f) => f.layers.map((l) => l.mesh)));
  const all = tris((m) => !gear.has(m) && !flames.has(m as never));
  /** the outline's top (k 1) or bottom (k -1) at z, near the middle of the jet */
  const edge = (z: number, k: 1 | -1): number => {
    let best = -9;
    for (const t of all) for (let i = 0; i < 3; i++) {
      const a = t[i], b = t[(i + 1) % 3];
      if (a.z > z === b.z > z) continue;
      const u = (z - a.z) / (b.z - a.z), x = a.x + (b.x - a.x) * u;
      if (Math.abs(x) < 0.2) best = Math.max(best, k * (a.y + (b.y - a.y) * u));
    }
    return k * best;
  };
  for (const [z, top, bottom] of [[-7.0, -0.004, -0.307], [-6.6, 0.139, -0.342], [-6.2, 0.263, -0.35], [-5.8, 0.37, -0.343]]) {
    near(edge(z, 1), top, 0.012, `the nose's top at z ${z}`);
    near(edge(z, -1), bottom, 0.012, `the nose's underside at z ${z}`);
  }
  for (const [z, top] of [[-4.6, 0.816], [-4.2, 1.025], [-3.8, 1.14], [-3.4, 1.178], [-2.6, 1.125], [-2.0, 1.012]]) near(edge(z, 1), top, 0.012, `the canopy at z ${z}`);
  for (const [z, bottom] of [[-4.6, -0.3], [-4.0, -0.257]]) near(edge(z, -1), bottom, 0.025, `the keel at z ${z}`);
  // the nozzle ends 45 cm behind the rudder's foot; air shows under the fin's housing ahead of it
  near(tris((m) => v.nozzleMorphs.some((n) => n.mesh === m)).flat().reduce((q, p) => Math.max(q, p.z), -9), 6.69, 0.02, 'the nozzle\'s end');
  // the strake's sharp edge runs low and level from the nose to the wing
  const skin = tris((m) => m.material === v.paintMat).flat();
  for (const [z, y] of [[-4.26, 0], [-2.9, 0.028], [-1.5, 0.013]]) {
    const near1 = skin.filter((p) => p.x > 0 && Math.abs(p.z - z) < 0.06 && p.y > -0.2), w = Math.max(...near1.map((p) => p.x));
    const at = near1.filter((p) => p.x > w - 0.02).map((p) => p.y);
    near(at.reduce((a, b) => a + b, 0) / at.length, y, 0.03, `the strake's edge at z ${z}`);
  }
  assert.ok(spec.stations.find((s) => s.label === 'CL')!.pos[1] - 0.38 + spec.gear.height > 0.1, 'the centre tank touches the ground');
});

test('F-16C: no gap between the flaperon and the body, and a warning receiver under each wing\'s leading edge', async () => {
  const { v, tris } = await build();
  const skin = tris((m) => m.material === v.paintMat);
  const ray = new THREE.Ray(), h = new THREE.Vector3();
  for (const s of [-1, 1]) {
    for (const z of [2.0, 2.3, 2.6, 2.78]) for (const x of [1.13, 1.2, 1.3, 1.41, 1.5]) {
      ray.set(new THREE.Vector3(s * (x + 0.0013), 3, z), new THREE.Vector3(0, -1, 0));
      assert.ok(skin.some(([a, b, c]) => ray.intersectTriangle(a, b, c, false, h)), `daylight at x ${x}, z ${z}`);
    }
    const lef = v.surfaces.filter((f) => f.kind === 'lef' && f.side === s && Math.abs(f.pivot.position.x) > 3);
    assert.equal(lef.length, 1);
    assert.equal(lef[0].pivot.children.length, 2, 'the receiver does not move with its flap');
  }
});

test('F-16C: the speedbrakes are hollow wedges, and their links stay on from shut to open', async () => {
  const { v, spec, tris } = await build();
  const sb = v.speedbrake!, petals = [sb, ...sb.more!];
  const fm = { speedbrakePos: 0, hookDown: false };
  (v as unknown as { ac: unknown }).ac = { spec, fm };
  const set = (deg: number) => {
    fm.speedbrakePos = deg / sb.maxDeg;
    for (const p of petals) p.pivot.quaternion.setFromAxisAngle(p.axis, (deg * Math.PI) / 180);
    const w = v as unknown as { updateMovers(dt: number, alive: boolean, aoa: number): void; placeBrakeLinks(): void };
    w.updateMovers(0.1, true, 0);
    w.placeBrakeLinks();
    v.root.updateMatrixWorld(true);
  };
  const skin = (i: number) => tris((m) => m.parent === petals[i].pivot && m.material === v.paintMat).flat();
  assert.equal(v.splitBrake!.links.length, 2);
  set(0);
  assert.ok(sb.show!.every((o) => !o.visible), 'the insides show through the shut brake');
  for (let i = 0; i < 4; i++) {
    const p = skin(i), z = p.map((q) => q.z);
    near(Math.max(...z), 3.155 + 3.32, 0.02, 'the trailing edge (3.32 m behind the wing\'s, on a photograph from above and on the model)');
    // thick at the root, thin at the trailing edge; shut, the two of a pair do not cut into each other
    const rise = (q: THREE.Vector3) => (q.y - 0.041) * Math.cos(Math.PI / 18) + (Math.abs(q.x) - 0.88) * Math.sin(Math.PI / 18);
    const up = v.splitBrake!.links.flatMap((l) => l.arms).find((a) => a.petal === i)!.out.y > 0 ? 1 : -1;
    // (the lower petals carry the aft part of the long blister under the hinge: look inboard of it)
    const root = p.filter((q) => q.z < 5.625 && (up > 0 || Math.abs(q.x) < 0.845)).map((q) => up * rise(q)), tip = p.filter((q) => q.z > 6.455).map((q) => up * rise(q));
    near(Math.max(...root), 0.098, 0.004, 'half the depth at the root');
    assert.ok(Math.max(...tip) < 0.01, 'the trailing edge is thick');
    assert.ok(Math.min(...root, ...tip) > 0, 'the petals of a pair overlap');
  }
  for (const deg of [1, 10, 25, 43, 60]) {
    set(deg);
    if (deg === 1) v.splitBrake!.links.forEach((l) => near(l.fork.position.z, 0.378, 0.01, 'the fork, shut'));
    assert.ok(sb.show!.every((o) => o.visible));
    for (const l of v.splitBrake!.links) for (const a of l.arms) {
      const end = new THREE.Vector3(0, 0, -a.len).applyQuaternion(a.o.quaternion).add(a.o.position);
      const held = a.at.clone().applyQuaternion(petals[a.petal].pivot.quaternion).add(petals[a.petal].pivot.position);
      assert.ok(end.distanceTo(held) < 0.002, `a link is ${(end.distanceTo(held) * 100).toFixed(1)} cm off its petal at ${deg} degrees`);
    }
  }
  v.splitBrake!.links.forEach((l) => near(l.fork.position.z, 0.255, 0.01, 'the fork, open'));
  // the far model has the petals shut: no insides left hanging in the air
  (v as unknown as { far: boolean }).far = true;
  set(60);
  assert.ok(sb.show!.every((o) => !o.visible), 'the insides show on the far model');
  (v as unknown as { far: boolean }).far = false;
  // open to the gear-down limit with the nose 13 degrees up and the main wheels on the runway, they clear it
  set(v.splitBrake!.gearDeg);
  const a = (13 * Math.PI) / 180;
  for (let i = 0; i < 4; i++) for (const q of skin(i)) assert.ok((q.y + spec.gear.height) * Math.cos(a) - (q.z - spec.gear.main) * Math.sin(a) > 0.08, 'the brake strikes the runway');
});

test('F-16C: ahead of the speedbrakes the shelf is a slab with a flat, upright side', async () => {
  const { v, tris } = await build();
  const body = tris((m) => m.parent === v.body && m.material === v.paintMat);
  const ray = new THREE.Ray(), h = new THREE.Vector3();
  for (const z of [3.3, 3.5, 4.0, 4.4, 4.8, 5.2]) for (const s of [1, -1]) {
    // how far out the side stands from its foot to its top edge: flat, and leaning out by no more than 3 cm
    const out = [-0.05, 0, 0.03, 0.06, 0.09, 0.12].map((y) => {
      ray.set(new THREE.Vector3(3 * s, y, z), new THREE.Vector3(-s, 0, 0));
      let x = -9;
      for (const [a, b, c] of body) if (ray.intersectTriangle(a, b, c, false, h)) x = Math.max(x, h.x * s);
      return x;
    });
    out.forEach((x) => near(x, 1.076, 0.018, `the shelf's upright side at ${z}`));
    assert.ok(out[5] - out[0] > 0 && out[5] - out[0] < 0.03, `the side leans ${(out[5] - out[0]).toFixed(3)} at ${z}`);
  }
  // the flaps run right in to it: no strip of wing is left standing between them when they come down
  const strip = body.filter((t) => t.every((q) => q.z > 2.7 && q.z < 3.16) && t.some((q) => Math.abs(q.x) > 1.125 && Math.abs(q.x) < 3.5));
  assert.equal(strip.length, 0, 'a strip of fixed wing beside the flap');
});

test('F-16C: the speedbrakes keep clear of the nozzle and the tailplanes all the way open', async () => {
  const { v, tris } = await build();
  const sb = v.speedbrake!, petals = [sb, ...sb.more!];
  // how far out along the tailplane's axle a point lies, and where the tailplane begins
  const t = Math.PI / 18, lean = (q: THREE.Vector3) => Math.abs(q.x) * Math.cos(t) - q.y * Math.sin(t);
  const stabs = v.surfaces.filter((s) => s.kind === 'stab').map((s) => s.pivot as THREE.Object3D);
  const root = Math.min(...tris((m) => stabs.includes(m.parent!)).flat().map(lean));
  near(root, 1.06, 0.03, 'the tailplane\'s root');
  for (const deg of [0, 15, 30, 45, 60]) {
    for (const p of petals) p.pivot.quaternion.setFromAxisAngle(p.axis, (deg * Math.PI) / 180);
    v.root.updateMatrixWorld(true);
    for (const p of petals) for (const q of tris((m) => m.parent === p.pivot && m.material === v.paintMat).flat()) {
      assert.ok(Math.hypot(q.x, q.y - 0.01) > (q.z < 5.95 ? 0.62 : 0.6), `a petal touches the body or the nozzle at ${deg} degrees`);
      // the tailplane turns about its drooping axle, so its root stays in one leaning plane; the petals must stay inside it
      const out = lean(q) - root;
      assert.ok(out < 0, `a petal is ${(out * 1000).toFixed(0)} mm into the tailplane at ${deg} degrees`);
    }
  }
});

test('F-16C: the gear doors are the skin itself: shut, they leave no hole in the belly; open, there is a real bay', async () => {
  const { v } = await build();
  const { updateGear, updateSkinDoors } = await import('../../src/aircraft/models/gear');
  const mo = { roll: 0, rate: 0, steer: 0 };
  const paint = v.gear.find((g) => g.flush)!.pivot.children.map((c) => (c as THREE.Mesh).material).find((m) => v.body.children.some((c) => (c as THREE.Mesh).material === m))!;
  /** how high a ray from below gets before it meets something painted (or anything, with `all`) */
  const up = (x: number, z: number, all = false): number => {
    v.root.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(v.body.localToWorld(new THREE.Vector3(x, -3, z)), new THREE.Vector3(0, 1, 0));
    const seen: THREE.Object3D[] = [];
    v.body.traverseVisible((o) => { if ((o as THREE.Mesh).isMesh && (all || (o as THREE.Mesh).material === paint)) seen.push(o); });
    const h = ray.intersectObjects(seen, false)[0];
    return h ? v.body.worldToLocal(h.point.clone()).y : 9;
  };
  const st = (gearPos: number, detail = true) => {
    updateGear(v.gear, { gearPos, onGround: false, gs: 0, yaw: 0, squat: 0, sp: 0, sr: 0, dt: 0.02, detail }, mo);
    updateSkinDoors(v.gear, gearPos);
  };
  const spots: [number, number][] = [];
  for (const x of [0.13, 0.25, 0.4, 0.55]) for (const z of [-0.26, 0.1, 0.57, 1.0, 1.38]) spots.push([x, z], [-x, z]);
  for (const x of [-0.17, -0.05, 0.07, 0.17]) for (const z of [-2.55, -2.1, -1.7, -1.3]) spots.push([x, z]);
  for (const far of [false, true]) {
    st(0, !far);
    for (const [x, z] of spots) {
      const y = up(x, z), r = Math.abs(x);
      assert.ok(y < -0.47, `a hole in the belly at ${x}, ${z} (${y.toFixed(2)})`);
      // (and it is level with the skin on the opening's far side: the keel between the bays)
      if (r < 0.14 && z > -0.3) near(y, up(0.06, z), 0.03, `the shut door's edge at ${x}, ${z}`);
    }
    assert.ok(v.gear.filter((g) => g.rig).every((g) => !g.pivot.visible), 'the legs are out of sight once they are up');
  }
  st(1);
  for (const [x, z] of [[0.3, 0.0], [-0.3, 0.0], [0.35, 1.0], [-0.08, -1.5]]) {
    const y = up(x, z, true);
    assert.ok(y > -0.76 && y < 0, `no bay over ${x}, ${z} (${y.toFixed(2)})`);
  }
  // each main door has swung out past the body's side, clear of the wheel
  const doors = v.gear.filter((g) => g.flush);
  assert.equal(doors.length, 3);
  for (const g of doors) {
    const b = new THREE.Box3().setFromObject(g.pivot);
    if (Math.abs(g.pivot.position.x) > 0.5) assert.ok(Math.max(b.max.x, -b.min.x) > 0.9, 'a main door stays shut');
    else assert.ok(b.min.y < -1.15, 'the nose door stays shut');
  }
});

test('F-16C: the main legs stand on three struts that stay joined all the way through the fold', async () => {
  const { v } = await build();
  const { updateGear } = await import('../../src/aircraft/models/gear');
  const mo = { roll: 0, rate: 0, steer: 0 };
  const legs = v.gear.filter((g) => g.rig);
  assert.equal(legs.length, 3);
  for (const g of legs) if (g.rig!.hinge.x) assert.deepEqual(g.rig!.braces.map((b) => b.kind).sort(), ['fold', 'jack', 'jack']);
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let k = 0; k <= 20; k++) {
    updateGear(v.gear, { gearPos: 1 - k / 20, onGround: false, gs: 0, yaw: 0, squat: 0, sp: 0, sr: 0, dt: 0.02, detail: true }, mo);
    v.root.updateMatrixWorld(true);
    for (const g of legs) if (g.pivot.visible) for (const q of g.rig!.braces) {
      if (q.kind === 'fold') {
        // (the two girders meet at their knee, and reach from the keel to the leg, neither of them stretched)
        a.set(0, 1, 0).applyMatrix4(q.m1.matrixWorld);
        b.set(0, 0, 0).applyMatrix4(q.m2.matrixWorld);
        near(a.distanceTo(b), 0, 0.005, `the drag brace's joint, step ${k}`);
        near(a.distanceTo(a.clone().set(0, 0, 0).applyMatrix4(q.m1.matrixWorld)), q.l1, 0.01, `the drag brace's length, step ${k}`);
        near(b.distanceTo(b.clone().set(0, 1, 0).applyMatrix4(q.m2.matrixWorld)), q.l2, 0.01, `the drag brace's other length, step ${k}`);
      } else {
        // (the ram never leaves its barrel)
        a.set(0, 0, 0).applyMatrix4(q.m1.matrixWorld);
        b.set(0, 0, 0).applyMatrix4(q.m2.matrixWorld);
        assert.ok(a.distanceTo(b) < q.l1 + q.l2 + 0.001, `a strut comes apart at step ${k}: ${a.distanceTo(b).toFixed(2)} of ${(q.l1 + q.l2).toFixed(2)}`);
      }
    }
  }
});

test('F-16C: the canopy\'s tail runs out smoothly, and the fin\'s housing ends in a slim square slab with a step', async () => {
  const { v, tris } = await build();
  const all = tris((m) => !v.flames.some((f) => f.layers.some((l) => l.mesh === m)));
  const ray = new THREE.Ray(), h = new THREE.Vector3();
  /** the highest point over x, z */
  const top = (x: number, z: number) => {
    ray.set(new THREE.Vector3(x, 3, z), new THREE.Vector3(0, -1, 0));
    let y = -9;
    for (const [a, b, c] of all) if (ray.intersectTriangle(a, b, c, false, h)) y = Math.max(y, h.y);
    return y;
  };
  // down the canopy's tail the line only falls, and evenly: no lump where the glass ends
  let last = top(0.0007, -2.5);
  for (let z = -2.45; z < -1.55; z += 0.05) {
    const y = top(0.0007, z), fall = last - y;
    assert.ok(fall > 0.0015 && fall < 0.06, `the canopy's tail falls ${(fall * 100).toFixed(1)} cm in 5 cm at z ${z.toFixed(2)}`);
    last = y;
  }
  // the housing's end: 11 to 12 cm wide right up to near its top, its upper half 11 cm further back than the lower one (War Thunder's model)
  const skin = tris((m) => m.material === v.paintMat).flat().filter((p) => p.z > 6.1 && p.z < 6.4 && Math.abs(p.x) < 0.3 && p.y > 0.6 && p.y < 1.21);
  const far = (lo: number, hi: number, k: 'x' | 'z') => Math.max(...skin.filter((p) => p.y > lo && p.y < hi).map((p) => p[k]));
  near(far(0.95, 1.21, 'z') - far(0.69, 0.86, 'z'), 0.112, 0.01, 'the step');
  near(far(0.69, 0.86, 'x'), 0.058, 0.006, 'the lower half\'s half width');
  near(far(1.15, 1.17, 'x'), 0.058, 0.006, 'the half width just under its top');
});

test('F-16C: dark gaps open between the nozzle\'s flaps toward their tips', async () => {
  const { v } = await build();
  const p = v.nozzleMorphs[0].mesh.geometry.getAttribute('position');
  // how far the surface dips between the flaps, near their tips and at their root
  const dip = (z0: number, z1: number) => {
    let a = 9, b = 0;
    for (let i = 0; i < p.count; i++) if (p.getZ(i) > z0 && p.getZ(i) < z1) { const r = Math.hypot(p.getX(i), p.getY(i) - 0.01); a = Math.min(a, r); b = Math.max(b, r); }
    return b - a;
  };
  assert.ok(dip(6.52, 6.62) > 0.03, `at the tips ${dip(6.52, 6.62).toFixed(3)}`);
  assert.ok(dip(6.06, 6.12) < 0.03, `at the root ${dip(6.06, 6.12).toFixed(3)}`);
});

test('F-16C: the F-15EX\'s nozzle (the same F110): no daylight through it from behind, shut or open', async () => {
  const { v } = await build();
  v.root.updateMatrixWorld(true);
  const ray = new THREE.Ray(), h = new THREE.Vector3();
  const morphs = new Set(v.nozzleMorphs.map((n) => n.mesh as THREE.Object3D));
  for (const open of [false, true]) {
    // the nozzle (shut or open) and the body's end round it: every face but those square to the line of sight, like
    // the disc at the pipe's end, which would hide any gap
    const tri: THREE.Vector3[][] = [], noz: THREE.Vector3[] = [];
    v.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || !mesh.visible) return;
      const g = mesh.geometry, p = g.getAttribute('position'), ix = g.getIndex(), isNoz = morphs.has(mesh);
      const m = isNoz && open ? g.morphAttributes.position[0] : null;
      const at = (i: number) => {
        const q = new THREE.Vector3().fromBufferAttribute(p, i);
        if (m) {
          const d = new THREE.Vector3().fromBufferAttribute(m, i);
          q.copy(g.morphTargetsRelative ? q.add(d) : d);
        }
        return q.applyMatrix4(mesh.matrixWorld);
      };
      const n = ix ? ix.count : p.count, id = (k: number) => (ix ? ix.getX(k) : k);
      for (let i = 0; i < n; i += 3) {
        const t = [at(id(i)), at(id(i + 1)), at(id(i + 2))];
        const lo = Math.min(t[0].z, t[1].z, t[2].z), hi = Math.max(t[0].z, t[1].z, t[2].z);
        if (hi < 5.3 || hi - lo < 1e-4) continue;
        tri.push(t);
        if (isNoz) noz.push(...t);
      }
    });
    // the rim: straight in from behind, all the way round, from just inside it to 3 cm in, past the tiles' ends
    const rim = Math.max(...noz.filter((p) => p.z > 6.5).map((p) => Math.hypot(p.x, p.y - 0.01)));
    for (let a = 0.011; a < Math.PI * 2; a += 0.05)
      for (let r = rim - 0.03; r < rim - 0.008; r += 0.002) {
        ray.set(new THREE.Vector3(Math.cos(a) * r, 0.01 + Math.sin(a) * r, 8), new THREE.Vector3(0, 0, -1));
        assert.ok(tri.some(([p, q, s]) => ray.intersectTriangle(p, q, s, false, h)), `daylight ${open ? 'open' : 'shut'} at ${a.toFixed(2)} rad, ${((rim - r) * 100).toFixed(1)} cm in from the rim`);
      }
  }
});

test('F-16C: the main wheels lie over in their bays and turn upright as the legs swing out, clear of the doors and the skin', async () => {
  const { v } = await build();
  const { updateGear, updateSkinDoors } = await import('../../src/aircraft/models/gear');
  const mo = { roll: 0, rate: 0, steer: 0 };
  const pose = (gearPos: number) => {
    // (long enough for the oleos to come out)
    for (let i = 0; i < 4; i++) updateGear(v.gear, { gearPos, onGround: false, gs: 0, yaw: 0, squat: 0, sp: 0, sr: 0, dt: 0.5, detail: true }, mo);
    updateSkinDoors(v.gear, gearPos);
    v.root.updateMatrixWorld(true);
  };
  const leg = v.gear.find((g) => g.rig && g.rig.hinge.x > 0.01)!, nose = v.gear.find((g) => g.rig && g.rig.hinge.x === 0)!;
  const axle = (g: typeof leg) => new THREE.Vector3(1, 0, 0).transformDirection(g.rig!.wheels[0].matrixWorld);
  const at = (g: typeof leg) => new THREE.Vector3().setFromMatrixPosition(g.rig!.wheels[0].matrixWorld);
  pose(1);
  assert.ok(Math.abs(axle(leg).x) > 0.999, 'a main wheel does not stand upright with the gear down');
  const down = at(leg);
  pose(0.1);
  const up = at(leg);
  assert.ok(Math.abs(axle(leg).y) > 0.7, `a stowed main wheel stands on edge (${axle(leg).y.toFixed(2)})`);
  assert.ok(Math.abs(axle(nose).y) > 0.99, 'the stowed nose wheel does not lie flat');
  // (the wheel goes out as it comes down: halfway, it is out over the door, not straight under its bay)
  pose(0.5);
  assert.ok(at(leg).x > (up.x + down.x) / 2 - 0.15 && at(leg).y < -0.8, 'a main wheel drops straight down');
  // (what lies on top of the folded nose wheel is out of sight once it is in, also after the game has merged the parts:
  // it would come up through the floor of the intake)
  v.mergeStatic();
  pose(0.2);
  assert.ok(!nose.turn!.hide!.visible && nose.turn!.hide!.children.length > 0, 'the nose fork shows in the intake');
  nose.turn!.o!.traverseVisible((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const q = m.geometry.getAttribute('position'), ix = m.geometry.index;
    for (let i = 0; i < (ix ? ix.count : q.count); i++) {
      const w = new THREE.Vector3().fromBufferAttribute(q, ix ? ix.getX(i) : i).applyMatrix4(m.matrixWorld);
      assert.ok(w.y < -0.7, `the folded nose leg comes up into the intake: ${w.toArray().map((x) => x.toFixed(2)).join(' ')}`);
    }
  });
  const ray = new THREE.Raycaster(), c = new THREE.Vector3(), p = new THREE.Vector3(), d = new THREE.Vector3();
  const skin: THREE.Object3D[] = [];
  v.body.traverse((o) => { if ((o as THREE.Mesh).isMesh && (o as THREE.Mesh).material === v.paintMat) skin.push(o); });
  for (let k = 0; k <= 40; k++) {
    pose(1 - k / 40);
    if (!leg.pivot.visible) continue;
    for (const g of [leg, nose]) {
      c.copy(at(g));
      // (from the wheel's middle to points round its tyre: no skin, and no door, between)
      const tyre = g.rig!.wheels[0].children.map((o) => o as THREE.Mesh).concat(g.rig!.wheels[0] as THREE.Mesh).filter((m) => m.isMesh).sort((a, b) => b.geometry.getAttribute('position').count - a.geometry.getAttribute('position').count)[0];
      const a = tyre.geometry.getAttribute('position');
      for (let i = 0; i < a.count; i += 23) {
        p.fromBufferAttribute(a, i).applyMatrix4(tyre.matrixWorld);
        ray.set(c, d.subVectors(p, c).normalize());
        ray.far = p.distanceTo(c) - 0.004;
        const h = ray.intersectObjects(skin, false)[0];
        assert.ok(!h, `a wheel goes through the skin, step ${k}: ${h && h.point.toArray().map((q) => q.toFixed(2)).join(' ')}`);
      }
    }
  }
});

test('F-16C: a thin wedge stands between the belly and the intake, with daylight on both sides of it', async () => {
  const { v, tris } = await build();
  const skin = tris((m) => m.material === v.paintMat);
  const ray = new THREE.Ray(), h = new THREE.Vector3();
  /** where a line from the left, sloping in through the gap, first meets something (its distance from the middle) */
  const wall = (z: number): number => {
    ray.set(new THREE.Vector3(-1.2, -0.22 + (z + 3.28) * 0.06, z), new THREE.Vector3(1.2, -0.04, 0).normalize());
    let x = 9;
    for (const [a, b, c] of skin) if (ray.intersectTriangle(a, b, c, false, h)) x = Math.min(x, h.x);
    return -x;
  };
  assert.ok(wall(-3.32) < 0, 'something plugs the gap ahead of the wedge');
  assert.ok(wall(-3.27) < 0.03, `the wedge starts blunt (${wall(-3.27).toFixed(2)})`);
  near(wall(-2.6), 0.18, 0.02, 'the wedge half way');
  near(wall(-2.1), 0.4, 0.02, 'the wedge near its back');
  assert.ok(wall(-1.84) < 0.52, 'the body begins too far forward');
  near(wall(-1.76), 0.6, 0.03, 'the body behind its step');
});

test("F-16C: the doors' actuators and hinges, as on the model, stay on the door and the bay and clear of the wheels", async () => {
  const visual = await import('../../src/aircraft/models/visual');
  const common = await import('../../src/aircraft/models/common');
  const { buildF16 } = await import('../../src/aircraft/models/f16');
  const { Aircraft } = await import('../../src/aircraft/aircraft');
  const ac = new Aircraft('F16C', 'blue', 'T');
  const fm = ac.fm;
  const t = new visual.AirframeVisual(ac);
  common.takeMainWing();
  buildF16(t);
  t.wingSections = common.takeMainWing();
  t.mergeStatic();
  // (a copy, as in the game: the rods must be found and moved on the copy's own doors)
  const v = t.cloneFor(ac);
  fm.onGround = false;
  const rods: THREE.Mesh[] = [];
  v.body.traverse((o) => { if (o.userData.rodTo) rods.push(o as THREE.Mesh); });
  assert.equal(rods.length, 3, 'an actuator on each main door and on the nose door, as on the model');
  const doors = rods.map((r) => v.gear.find((g) => g.pivot === r.parent)!);
  assert.ok(doors.every((d) => d && !d.rig && d.flush), 'each on a door cut from the skin');
  assert.equal(doors.filter((d) => d.pivot.position.z > 0).length, 2, 'two on the main doors');
  // the main doors' hinge tubes: down their whole hinge edge, along z
  for (const d of doors.filter((g) => g.pivot.position.z > 0)) {
    const dark = d.pivot.children.find((c) => c.name === 'door-hinge') as THREE.Mesh;
    assert.ok(dark, 'a hinge on the main door');
    dark.geometry.computeBoundingBox();
    const b = dark.geometry.boundingBox!;
    assert.ok(b.max.z - b.min.z > 1.5 && b.max.x - b.min.x < 0.1 && Math.abs(b.max.x + b.min.x) < 0.06, 'the hinge runs down the door\'s hinge line');
  }
  const W = (o: THREE.Object3D, p: THREE.Vector3) => v.body.worldToLocal(o.localToWorld(p.clone()));
  const wheels = v.gear.filter((g) => g.rig).flatMap((g) => g.rig!.wheels.map((w) => ({ w, R: g.rig!.wheelR })));
  let seen = 0;
  for (let gp = 1; gp >= -0.001; gp -= 0.02) {
    fm.gearPos = Math.max(0, gp);
    for (let k = 0; k < 3; k++) v.update(0.05);
    v.root.updateMatrixWorld(true);
    rods.forEach((rod, i) => {
      const door = doors[i];
      if (!door.pivot.visible) return;
      seen++;
      // its ends: on the door's lugs and on the bay's bracket, whatever the door's angle
      const a = W(rod, new THREE.Vector3(0, 0, 0)), b = W(rod, new THREE.Vector3(0, 1, 0));
      const at = W(door.pivot, new THREE.Vector3(...(rod.userData.rodAt as [number, number, number])));
      assert.ok(a.distanceTo(at) < 0.002, `an actuator leaves its lugs at ${gp.toFixed(2)}`);
      assert.ok(b.distanceTo(new THREE.Vector3(...(rod.userData.rodTo as [number, number, number]))) < 0.002, `an actuator leaves its bracket at ${gp.toFixed(2)}`);
      // clear of every wheel: no point of it inside a tyre
      for (const [j, { w, R }] of wheels.entries()) {
        const c = W(w, new THREE.Vector3()), ax = W(w, new THREE.Vector3(1, 0, 0)).sub(c).normalize();
        for (let s = 0; s <= 1; s += 0.05) {
          const p = a.clone().lerp(b, s).sub(c);
          const along = p.dot(ax), off = p.clone().addScaledVector(ax, -along).length();
          assert.ok(!(Math.abs(along) < 0.1 && off < R + 0.01), `actuator ${i} runs through wheel ${j} at ${gp.toFixed(2)}`);
        }
      }
      // shut, it lies inside the jet: above the door's skin
      if (gp < 0.01) assert.ok(Math.min(a.y, b.y) > -0.86 && Math.max(Math.abs(a.x), Math.abs(b.x)) < 0.66, 'a shut door\'s actuator pokes out');
    });
  }
  assert.ok(seen > 15, 'the doors were seen open');
});

test('F-16C: the engine face sits deep in the jet pipe, as in the F-15EX, with nothing else standing in the pipe', async () => {
  const { v, tris } = await build();
  const inner = v.nozzleMorphs[1].mesh, own = new Set<THREE.Object3D>(v.nozzleMorphs.map((n) => n.mesh));
  for (const f of v.flames) { own.add(f.glow); f.layers.forEach((l) => own.add(l.mesh)); }
  // from the exit (6.69 m back) to the flame holder's ring, 0.37 m out: over two metres in, a metre ahead of the petals' hinges
  const ring = tris((m) => m === inner).flat().filter((p) => { const r = Math.hypot(p.x, p.y - 0.01); return p.z < 5.4 && r > 0.34 && r < 0.38; });
  const back = Math.max(...ring.map((p) => p.z));
  assert.ok(back < 4.8 && back > 4.5, `the flame holder stands ${back.toFixed(2)} m back`);
  // the pipe is clear from there to the petals' tips
  const p = new THREE.Vector3();
  for (const [a, b, c] of tris((m) => !own.has(m))) {
    if (Math.max(a.z, b.z, c.z) < 4.45 || Math.min(a.z, b.z, c.z) > 6.6 || Math.min(a.y, b.y, c.y) > 0.52 || Math.max(a.y, b.y, c.y) < -0.5 || Math.min(a.x, b.x, c.x) > 0.5 || Math.max(a.x, b.x, c.x) < -0.5) continue;
    const n = Math.min(40, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / 0.02));
    for (let i = 0; i <= n; i++) for (let j = 0; i + j <= n; j++) {
      p.set(0, 0, 0).addScaledVector(a, i / n).addScaledVector(b, j / n).addScaledVector(c, 1 - (i + j) / n);
      assert.ok(p.z < 4.45 || p.z > 6.6 || Math.hypot(p.x, p.y - 0.01) > 0.5, `a part stands in the jet pipe at ${p.toArray().map((q) => q.toFixed(2)).join(', ')}`);
    }
  }
  // far off, where the pipe is not drawn, a dark closed sleeve still ends the view in, from the petals' hinges on
  const lining = tris((m) => !own.has(m) && (m.material as THREE.MeshStandardMaterial).side === THREE.DoubleSide && m.material !== v.paintMat && !m.userData.detail).flat().filter((q) => { const r = Math.hypot(q.x, q.y - 0.01); return q.z > 4.4 && q.z < 6 && r > 0.505 && r < 0.555; });
  assert.ok(Math.min(...lining.map((q) => q.z)) < 4.44 && Math.max(...lining.map((q) => q.z)) > 5.88, 'the engine bay\'s lining does not reach from the engine to the petals');
  const ray = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, 0, -1)), h = new THREE.Vector3();
  const rest = tris((m) => !own.has(m) && !m.userData.detail).filter((q) => Math.min(...q.map((s) => s.z)) > 4.3 && Math.max(...q.map((s) => s.z)) < 6);
  for (let a = 0.03; a < 6.28; a += 0.3) for (const r of [0.05, 0.3, 0.45, 0.53, 0.56]) {
    ray.origin.set(Math.cos(a) * r, 0.01 + Math.sin(a) * r, 8);
    assert.ok(rest.some(([q, s, u]) => ray.intersectTriangle(q, s, u, false, h)), `daylight through the engine bay at ${a.toFixed(1)} rad, ${r} m out`);
  }
});
