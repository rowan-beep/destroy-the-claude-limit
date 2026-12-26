// The F-16C measured again on War Thunder's Block 50: the intake's floor over the folded nose leg, the way the legs fold, the
// weapons under the wing where it now is, the paint's darker back, the cockpit under the glass, and the pilot's own view.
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
  const { buildF16 } = await import('../../src/aircraft/models/f16');
  const { SPECS } = await import('../../src/aircraft/specs');
  const v = new AirframeVisual({ type: 'F16C', spec: SPECS.F16C, callsign: 'T', stations: [], team: 'blue' } as never);
  buildF16(v);
  v.root.updateMatrixWorld(true);
  return v;
}
type Jet = Awaited<ReturnType<typeof jet>>;
/** the triangles of the meshes `sel` takes, in the jet's own frame (only those that reach into `by`, if given) */
const tris = (v: Jet, sel: (m: THREE.Mesh) => boolean, by?: THREE.Box3): THREE.Vector3[][] => {
  const out: THREE.Vector3[][] = [], inv = v.body.matrixWorld.clone().invert();
  v.body.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !sel(m)) return;
    const M = inv.clone().multiply(m.matrixWorld), p = m.geometry.getAttribute('position'), ix = m.geometry.getIndex();
    const at = (i: number) => new THREE.Vector3().fromBufferAttribute(p, ix ? ix.getX(i) : i).applyMatrix4(M);
    const b = new THREE.Box3();
    if (by && !b.setFromBufferAttribute(p as THREE.BufferAttribute).applyMatrix4(M).intersectsBox(by)) return;
    for (let i = 0; i < (ix ? ix.count : p.count); i += 3) {
      const t = [at(i), at(i + 1), at(i + 2)];
      if (!by || b.setFromPoints(t).intersectsBox(by)) out.push(t);
    }
  });
  return out;
};
/** where a line up from y -2 first meets one of the triangles */
const floor = (T: THREE.Vector3[][], x: number, z: number): number => {
  const ray = new THREE.Ray(new THREE.Vector3(x, -2, z), new THREE.Vector3(0, 1, 0)), h = new THREE.Vector3();
  let y = 9;
  for (const [a, b, c] of T) if (ray.intersectTriangle(a, b, c, false, h)) y = Math.min(y, h.y);
  return y;
};
const pose = async (v: Jet, gearPos: number) => {
  const { updateGear, updateSkinDoors } = await import('../../src/aircraft/models/gear');
  for (let i = 0; i < 4; i++) updateGear(v.gear, { gearPos, onGround: false, gs: 0, yaw: 0, squat: 0, sp: 0, sr: 0, dt: 0.5, detail: true }, { roll: 0, rate: 0, steer: 0 });
  updateSkinDoors(v.gear, gearPos); // (as visual.ts does: a shut door is in sight again, as the skin)
  v.root.updateMatrixWorld(true);
};

test('F-16C: the intake\'s floor climbs to the fan as on the model, and the folded nose leg stays under it', async () => {
  const v = await jet();
  const { partMaterials } = await import('../../src/aircraft/models/parts');
  const duct = tris(v, (m) => m.material === partMaterials().duct);
  // (picked on the model: z, the floor's height in the middle)
  for (const [z, y] of [[-2.6, -0.74], [-2.2, -0.69], [-1.8, -0.63], [-1.4, -0.575], [-1.2, -0.54]]) near(floor(duct, 0.03, z), y, 0.025, `the intake's floor at z ${z}`);
  const nose = v.gear.find((g) => g.rig && g.rig.hinge.x === 0)!;
  for (const gp of [0.45, 0.35, 0.25, 0.19]) {
    await pose(v, gp);
    assert.ok(nose.pivot.visible, 'the leg is out of sight too soon');
    for (const p of tris(v, (m) => { let o: THREE.Object3D | null = m; for (; o; o = o.parent) if (!o.visible) return false; else if (o === nose.pivot) return true; return false; }).flat())
      if (p.y > -0.76) assert.ok(p.y < floor(duct, p.x, p.z) + 0.002, `the nose leg comes ${((p.y - floor(duct, p.x, p.z)) * 100).toFixed(1)} cm into the intake at ${gp}`);
  }
});

test('F-16C: the legs fold as on the animated model', async () => {
  const v = await jet();
  const main = v.gear.find((g) => g.rig && g.rig.hinge.x > 0.01)!, nose = v.gear.find((g) => g.rig && g.rig.hinge.x === 0)!;
  const dirs = (g: typeof main) => ({ axle: new THREE.Vector3(1, 0, 0).transformDirection(g.rig!.wheels[0].matrixWorld) });
  const at = (g: typeof main) => v.body.worldToLocal(new THREE.Vector3().setFromMatrixPosition(g.rig!.wheels[0].matrixWorld));
  await pose(v, 1);
  const n0 = dirs(nose), down = at(nose), out = at(main);
  await pose(v, 0.19);
  const n1 = dirs(nose), D = 180 / Math.PI, up = at(nose), stowed = at(main);
  // measured on the model: the main leg swings 82 degrees about its slanted pin (ours 4 more, so the wheel clears the middle), forward
  // and in; the nose leg 110 aft, and its wheel turns 89 to lie flat
  near(Math.abs(main.retractDeg), 84, 2.5, 'the main leg\'s swing');
  assert.ok(stowed.z < out.z - 0.6 && stowed.x < out.x - 0.6 && stowed.y > -0.75, `the main wheel ends at ${stowed.toArray().map((x) => x.toFixed(2))}`);
  near(Math.abs(nose.retractDeg), 110, 1, 'the nose leg\'s swing');
  near(n0.axle.angleTo(n1.axle) * D, 89, 3, 'the nose wheel\'s turn');
  assert.ok(up.z > down.z + 0.9 && up.y > down.y + 0.6, 'the nose leg does not swing aft and up');
});

test('F-16C: every pylon and rail hangs under the wing as it now stands', async () => {
  const { SPECS } = await import('../../src/aircraft/specs');
  for (const s of SPECS.F16C.stations) {
    const [x, , z] = s.pos, ax = Math.abs(x);
    if (ax < 1) continue;
    // the wing's leading and trailing edges there (at its tip, the launcher's front end)
    const le = ax > 4.5 ? 0.71 : -0.673 + (ax - 1.42) * 0.8391, te = 3.1, mid = (le + te) / 2;
    assert.ok(z > le && z < te, `${s.label} at z ${z} is off the wing (${le.toFixed(2)} to ${te})`);
    assert.ok(Math.abs(z - mid) < 1.1, `${s.label} hangs ${(z - mid).toFixed(2)} m off the wing's middle`);
    assert.ok(SPECS.F16C.stations.some((o) => o.pos[0] === -x && o.pos[2] === z), `${s.label} has no twin`);
  }
});

test('F-16C: the pylons stay clear of the leading-edge flap, drooped all the way', async () => {
  const { SPECS } = await import('../../src/aircraft/specs');
  const { jetRacks, skinHeight } = await import('../../src/aircraft/models/racks');
  const spec = SPECS.F16C;
  for (const lo of spec.loadouts) {
    const loaded = spec.stations.flatMap((def) => (lo.stores[def.id] ? [{ def, store: lo.stores[def.id] }] : []));
    const p = jetRacks(spec, loaded as never).geo!.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const x = Math.abs(p.getX(i)), y = p.getY(i), z = p.getZ(i), le = -0.673 + (x - 1.42) * 0.8391, hinge = le + 0.8 - (x - 1.42) * 0.15;
      if (x < 1.5 || x > 4.6 || z < le || z > hinge - 0.03) continue;
      // the flap's underside with its 25 degrees of droop
      const st = spec.stations.find((s) => s.mount === 'pylon' && Math.abs(s.pos[0] - p.getX(i)) < 0.3);
      if (!st) continue;
      const under = skinHeight('F16C', st.pos[0], st.pos[2])! - (hinge - z) * Math.tan((25 * Math.PI) / 180);
      assert.ok(y < under + 0.03, `${lo.id}: ${st.label}'s pylon is ${((y - under) * 100).toFixed(1)} cm into the drooped flap at z ${z.toFixed(2)}`);
    }
  }
});

test('F-16C: one darker patch over the back, in the factory paint only', async () => {
  const v = await jet();
  const u = (m: THREE.Material) => {
    const s = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <map_fragment>' };
    m.onBeforeCompile(s as never, {} as never);
    return s.uniforms;
  };
  const f16 = u(v.paintMat);
  assert.equal(f16.camoSpine.value, 1);
  assert.equal((f16.camo.value as THREE.Vector4).w, 1);
  // another jet's mottled camouflage, or none, is as it was
  const { AirframeVisual } = await import('../../src/aircraft/models/visual');
  const { buildSu35 } = await import('../../src/aircraft/models/su35');
  const { SPECS } = await import('../../src/aircraft/specs');
  const su = new AirframeVisual({ type: 'SU35', spec: SPECS.SU35, callsign: 'T', stations: [], team: 'red' } as never);
  buildSu35(su);
  assert.equal(u(su.paintMat).camoSpine.value, 0);
});

test('F-16C: the cockpit\'s parts are under the glass, clear of the pilot\'s head, and hidden in the pilot\'s own view', async () => {
  const v = await jet();
  const parts = v.hideInCockpit.filter((o): o is THREE.Mesh => (o as THREE.Mesh).isMesh && /^(cockpit|seat|hud)/.test(o.name));
  // everything else that stands over a point: the glass, its hoop and tail, or the body's skin
  const cover = tris(v, (o) => !parts.includes(o)), ray = new THREE.Ray(), h = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const inside = (p: THREE.Vector3) => (ray.set(p, up), cover.some(([a, b, c]) => Math.max(a.y, b.y, c.y) > p.y && Math.min(a.z, b.z, c.z) <= p.z && Math.max(a.z, b.z, c.z) >= p.z && ray.intersectTriangle(a, b, c, false, h)));
  assert.ok(parts.length >= 3, `only ${parts.map((o) => o.name).join(', ')}`);
  const head = v.cockpitEye.clone().add(new THREE.Vector3(0, 0.02, 0.07));
  for (const m of parts) for (const [i, p] of tris(v, (o) => o === m).flat().entries()) {
    if (i % 5) continue;
    assert.ok(Number.isFinite(p.x + p.y + p.z), `${m.name}: NaN`);
    assert.ok(inside(p), `${m.name}: through the glass at ${p.toArray().map((x) => x.toFixed(3))}`);
    assert.ok(p.distanceTo(head) > 0.13, `${m.name}: in the pilot's head at ${p.toArray().map((x) => x.toFixed(3))}`);
  }
});

test("F-16C: from the pilot's eye every key of the keypad shows, and the displays are clear of each other", async () => {
  const v = await jet();
  const c = v.getCockpit(), L = c.layout;
  assert.ok(L.viper);
  c.root.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  c.root.traverse((o) => { if ((o as THREE.Mesh).isMesh && !((o as THREE.Mesh).material as THREE.Material).transparent) meshes.push(o as THREE.Mesh); });
  // six keys in the top row and twelve under it, each a box of 12 triangles
  const keys = meshes.find((m) => !m.geometry.getIndex() && m.geometry.getAttribute('position').count === 18 * 36);
  assert.ok(keys, 'no keypad of 18 keys');
  const p = keys.geometry.getAttribute('position'), ix = keys.geometry.getIndex(), eye = c.root.localToWorld(c.eye.clone());
  for (let k = 0; k < 18; k++) {
    const at = new THREE.Vector3();
    for (let i = 24; i < 30; i++) at.add(new THREE.Vector3().fromBufferAttribute(p, ix ? ix.getX(k * 36 + i) : k * 36 + i));
    keys.localToWorld(at.divideScalar(6));
    const d = at.clone().sub(eye), len = d.length();
    const hit = new THREE.Raycaster(eye, d.normalize(), 0, len - 0.004).intersectObjects(meshes, false)[0];
    assert.ok(!hit, `key ${k + 1} is hidden, ${((len - (hit?.distance ?? 0)) * 100).toFixed(1)} cm behind something`);
  }
  const rect = L.displays.map((d) => {
    const m = d.bezel === 'osb' ? 0.018 : 0.004;
    return { id: d.def.id, x0: d.px - d.sw / 2 - m, x1: d.px + d.sw / 2 + m, y0: d.py - d.sh / 2 - m, y1: d.py + d.sh / 2 + m };
  });
  for (const a of rect) {
    assert.ok(a.x0 > -L.panelHalfWidth && a.x1 < L.panelHalfWidth && a.y1 < L.panelHeight, `${a.id}: off the panel`);
    for (const b of rect) assert.ok(a === b || a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0, `${a.id} overlaps ${b.id}`);
  }
  // the HUD's glass takes in the whole square its symbols are drawn in
  const { viperHud } = await import('../../src/aircraft/models/f16Panel');
  const h = L.hud, M = new THREE.MeshBasicMaterial(), g = viperHud(h.halfW, h.bottom, h.top + 0.014, -L.glareDrop, 0, { dark: M, metal: M, mirror: M }).glass.getPoints(12);
  near(Math.max(...g.map((q) => q.x)), h.halfW, 0.001, 'the glass\'s half width');
  const top = (h.bottom + h.top + 0.014) / 2 + Math.min(...g.filter((q) => q.y > 0).map((q) => q.y));
  assert.ok(top > h.top - 0.004, `the glass's corner is ${((h.top - top) * 1000).toFixed(0)} mm under the symbols' top`);
});

/** how far out a line in from the side (sx: which) at height y first meets the jet */
const outer = (T: THREE.Vector3[][], sx: number, y: number, z: number): number => {
  const ray = new THREE.Ray(new THREE.Vector3(sx * 4, y, z), new THREE.Vector3(-sx, 0, 0)), h = new THREE.Vector3();
  let x = -9;
  for (const [a, b, c] of T) if (ray.intersectTriangle(a, b, c, false, h)) x = Math.max(x, h.x * sx);
  return x;
};

test("F-16C: the nose's antennas and probe and the trunk's scoops stand where the model has them", async () => {
  const v = await jet(), skin = tris(v, (m) => m.material === v.paintMat), all = tris(v, () => true);
  for (const sx of [-1, 1]) {
    // the cheek antennas: thickest near the front, running out to nothing aft, and never sunk into the skin on the way
    const bump = (z: number) => outer(skin, sx, 0.165, z) - (outer(skin, sx, 0.25, z) + outer(skin, sx, 0.08, z)) / 2;
    const zs = Array.from({ length: 24 }, (_, i) => -5.53 + i * 0.02), most = zs.reduce((a, b) => (bump(b) > bump(a) ? b : a));
    assert.ok(most < -5.36, `the cheek antenna is thickest at z ${most.toFixed(2)}`);
    assert.ok(bump(most) > 0.05 && bump(-5.16) > 0.03 && bump(-5.06) < 0.035, 'its outline');
    // the air scoops behind the main gear: open ahead, 5 cm deep, sinking into the skin aft
    const lip = outer(skin, sx, -0.27, 1.53) - outer(skin, sx, -0.27, 1.51), back = outer(skin, sx, -0.27, 1.77) - outer(skin, sx, -0.27, 1.79);
    near(lip, 0.048, 0.008, "the scoop's mouth");
    assert.ok(Math.abs(back) < 0.006, "the scoop's back end");
  }
  // the air data probe's tube, on the right side only
  const tube = (sx: number) => all.flat().filter((p) => p.z < -5.68 && p.z > -5.82 && p.y > -0.23 && p.y < -0.18 && p.x * sx > 0.52 && p.x * sx < 0.57).length;
  assert.ok(tube(1) > 10 && tube(-1) === 0, `the probe: ${tube(1)} right, ${tube(-1)} left`);
});

test("F-16C: with the gear up nothing of the nose door's hinges shows below the belly", async () => {
  const v = await jet();
  const door = v.gear.find((g) => !g.rig && Math.abs(g.pivot.position.x) < 0.4)!;
  const shown = (o: THREE.Object3D | null) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
  const own = (m: THREE.Mesh) => { let o: THREE.Object3D | null = m; for (; o; o = o.parent) if (o === door.pivot) return m.material !== v.paintMat && shown(m) && !(m.material as THREE.Material).transparent; return false; };
  await pose(v, 0);
  // (the belly round the door only: the whole skin would take minutes)
  const skin = tris(v, (m) => m.material === v.paintMat && shown(m)).filter((T) => T.some((p) => p.y < -0.5) && T.some((p) => p.z > -2.7) && T.some((p) => p.z < -0.7) && T.some((p) => Math.abs(p.x) < 0.5));
  assert.ok(shown(door.pivot), 'the shut door is part of the skin');
  for (const p of tris(v, own).flat()) assert.ok(p.y > floor(skin, p.x, p.z) - 0.002, `something ${((floor(skin, p.x, p.z) - p.y) * 100).toFixed(1)} cm under the shut nose door at z ${p.z.toFixed(2)}`);
  await pose(v, 1);
  assert.ok(door.hideWhenUp.length >= 3 && door.hideWhenUp.every((o) => shown(o)), 'and with the door open they are there');
});

test('F-16C: no cap is painted over the wing star, and the fin is not shaded dark along its foot', async () => {
  const { DETAILS16 } = await import('../../src/aircraft/models/f16Details');
  for (const [cv, , kind, p, ex = []] of DETAILS16) if (cv !== 'S' && kind === 'C') assert.ok(Math.hypot(p[0] - 3.1, p[1] - 1.66) > 0.3 + ex[0], `a cap at x ${p[0]} z ${p[1]} on the star`);
  const v = await jet();
  let n = 0;
  v.body.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.material !== v.paintMat || m.parent !== v.body) return;
    const p = m.geometry.getAttribute('position'), q = m.geometry.getAttribute('normal');
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 1.215 && p.getY(i) < 1.28 && p.getZ(i) > 3.9 && p.getZ(i) < 5.2 && Math.abs(q.getX(i)) > 0.3) {
      n++;
      assert.ok(q.getY(i) > -0.1, `the fin's side faces down at z ${p.getZ(i).toFixed(2)}`);
    }
  });
  assert.ok(n > 10, 'the fin has sides there');
});

test("F-16C: the intake's underside lies where side-on photographs put it", async () => {
  const v = await jet(), skin = tris(v, (m) => m.material === v.paintMat && m.visible, new THREE.Box3(new THREE.Vector3(0, -2, -3.3), new THREE.Vector3(0.1, -0.5, -0.8)));
  // (the mean of four photographs: 92-0893, 91-0395 twice and 96-0080, Wikimedia Commons)
  for (const [z, y] of [[-3.1, -0.849], [-2.8, -0.871], [-2.5, -0.887], [-2, -0.9], [-1.5, -0.896], [-0.95, -0.889]]) near(floor(skin, 0.03, z), y, 0.012, `the underside at z ${z}`);
});

test('F-16C: from the mouth the whole fan shows at the end of a smooth duct, and nothing else stands in it', async () => {
  const v = await jet();
  const { partMaterials } = await import('../../src/aircraft/models/parts');
  const seen = (m: THREE.Mesh) => { for (let o: THREE.Object3D | null = m; o; o = o.parent) if (!o.visible) return false; return true; };
  await pose(v, 1);
  const D = partMaterials().duct, around = new THREE.Box3(new THREE.Vector3(-0.8, -1, -4), new THREE.Vector3(0.8, 0.3, 0.2));
  const duct = tris(v, (m) => m.material === D), down = tris(v, (m) => m.material !== D && seen(m), around);
  await pose(v, 0);
  const all = down.concat(tris(v, (m) => m.material !== D && m.material !== v.paintMat && seen(m), around));
  const ray = new THREE.Ray(), h = new THREE.Vector3(), from = new THREE.Vector3(0, -0.62, -4.6);
  const first = (T: THREE.Vector3[][]): number => {
    let d = 99;
    for (const [a, b, c] of T) if (ray.intersectTriangle(a, b, c, false, h)) d = Math.min(d, h.distanceTo(from));
    return d;
  };
  // round the fan's rim, all but its top, which the roof's edge covers on the model too (the strut stands across its middle, so beside that)
  for (const deg of [-90, -60, -30, 0, 30, 150, 180, 210, 240]) {
    const a = (deg * Math.PI) / 180, x = 0.25 * Math.cos(a) + (deg === -90 ? 0.05 : 0), y = -0.235 + 0.25 * Math.sin(a);
    ray.set(from, new THREE.Vector3(x, y, -0.33).sub(from).normalize());
    const d = first(duct), far = from.distanceTo(new THREE.Vector3(x, y, -0.33));
    assert.ok(d > far - 0.2, `the duct hides the fan at ${deg} degrees, ${(far - d).toFixed(2)} m ahead of it`);
    assert.ok(first(all) > d, `something stands in the duct at ${deg} degrees`);
  }
  // its walls run on without a fold: on both sides the slope changes by little from one step to the next
  for (const sx of [1, -1]) for (const y of [-0.5, -0.6]) {
    const w: number[] = [];
    for (let z = -2.9; z < -0.8; z += 0.1) {
      ray.set(new THREE.Vector3(0.05 * sx, y, z), new THREE.Vector3(sx, 0, 0));
      let x = 9;
      for (const [a, b, c] of duct) if (ray.intersectTriangle(a, b, c, false, h)) x = Math.min(x, Math.abs(h.x));
      if (x < 9) w.push(x);
    }
    assert.ok(w.length > 8, 'no wall beside the duct');
    for (let i = 2; i < w.length - 1; i++) assert.ok(Math.abs(w[i] - 2 * w[i - 1] + w[i - 2]) < 0.02, `a fold in the duct's wall at y ${y}, step ${i}`);
  }
});

test("F-16C: the position light's panel lies on the intake's skin all the way round", async () => {
  const v = await jet(), side = (T: THREE.Vector3[][], sx: number, y: number, z: number): number => {
    const ray = new THREE.Ray(new THREE.Vector3(2 * sx, y, z), new THREE.Vector3(-sx, 0, 0)), h = new THREE.Vector3();
    let x = 0;
    for (const [a, b, c] of T) if (ray.intersectTriangle(a, b, c, false, h)) x = Math.max(x, h.x * sx);
    return x;
  };
  const by = new THREE.Box3(new THREE.Vector3(-2, -0.56, -3.2), new THREE.Vector3(2, -0.28, -2.3));
  const { LIGHT_Z, LIGHT_Y } = await import('../../src/aircraft/models/f16Details');
  // (its dark joint: the only narrow band round the light that is not the jet's paint)
  const bands: THREE.Mesh[] = [];
  v.body.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.material === v.paintMat) return;
    const b = new THREE.Box3().setFromObject(m);
    if (b.min.z > -3.2 && b.max.z < -2.3 && b.min.y > -1 && b.max.x - b.min.x > 1.3 && b.max.z - b.min.z > 0.5) bands.push(m);
  });
  assert.equal(bands.length, 1, 'no joint round the panel');
  const joint = tris(v, (m) => m === bands[0]).flat(), skin = tris(v, (m) => m.material === v.paintMat && m.visible, by).filter((t) => t.every((p) => p.y > -0.56 && p.y < -0.28 && Math.abs(p.x) > 0.6));
  for (const sx of [1, -1]) {
    const own = joint.filter((p) => p.x * sx > 0);
    const q = (f: (p: THREE.Vector3) => number) => [Math.min(...own.map(f)), Math.max(...own.map(f))];
    const [z0, z1] = q((p) => p.z), [y0, y1] = q((p) => p.y);
    assert.ok(z0 < LIGHT_Z - 0.3 && z1 > LIGHT_Z + 0.2 && y0 < LIGHT_Y - 0.06 && y1 > LIGHT_Y + 0.06, 'the panel is not round the light');
    for (let i = 0; i < own.length; i += 5) {
      const p = own[i], up = p.x * sx - side(skin, sx, p.y, p.z);
      assert.ok(up > -0.0045 && up < 0.006, `the joint is ${(up * 1000).toFixed(1)} mm off the skin at z ${p.z.toFixed(2)}, y ${p.y.toFixed(2)}`);
    }
  }
});

test('F-16C: seams are shallow and lettering is flat paint, and the scoop under the canopy is open and matt', async () => {
  // (the livery's inks, as they are set while it is drawn; red's own, so that it is not already drawn)
  const inks = new Set<string>(), real = document.createElement.bind(document);
  const g = new Proxy({} as Record<string, unknown>, {
    get: (t, k) => (k === 'fillText' ? () => inks.add(String(t.fillStyle)) : k in t ? t[k as string] : noop()),
    set: (t, k, x) => { t[k as string] = x; return true; },
  });
  (document as unknown as Record<string, unknown>).createElement = () => ({ width: 64, height: 64, style: {}, getContext: () => g, toDataURL: () => '' });
  const { AirframeVisual } = await import('../../src/aircraft/models/visual');
  const { buildF16 } = await import('../../src/aircraft/models/f16');
  const { SPECS } = await import('../../src/aircraft/specs');
  const v = new AirframeVisual({ type: 'F16C', spec: SPECS.F16C, callsign: 'T', stations: [], team: 'red' } as never);
  try {
    buildF16(v);
  } finally {
    (document as unknown as Record<string, unknown>).createElement = real;
  }
  v.root.updateMatrixWorld(true);
  const deep = v.paintMat!.userData.skinUniforms.seamDepth.value as number;
  assert.ok(deep > 0 && deep < 0.003, `the seams are ${deep * 1000} mm deep`);
  inks.delete('rgba(48,54,60,0.95)'); // (the nose door's number: a picture of its own, not in the livery)
  const dark = [...inks].map((s) => (s.match(/[\d.]+/g) ?? []).map(Number)).filter((c) => c.length >= 3 && c[0] < 100 && c[0] + c[1] + c[2] > 60);
  assert.ok(dark.length >= 3, 'no dark lettering seen');
  for (const [r, , b] of dark) assert.ok(r > b * 1.08, `lettering in rgb ${r}, .., ${b} would be cut into the skin as a groove`);
  // the scoop: nothing there shines like bare metal
  const shiny: string[] = [];
  v.body.traverse((o) => {
    const m = o as THREE.Mesh, mat = m.material as THREE.MeshStandardMaterial;
    if (!m.isMesh || !(mat.metalness > 0.6)) return;
    for (const t of tris(v, (q) => q === m, new THREE.Box3(new THREE.Vector3(0.4, 0.12, -2.83), new THREE.Vector3(1.2, 0.2, -2.68)))) if (t) shiny.push(mat.uuid);
  });
  assert.equal(shiny.length, 0, 'shiny metal where the scoop is');
});

test('F-16C: nothing is open beside the block over the intake: from ahead, below and the side no line ends on the inside of a surface', async () => {
  const v = await jet();
  v.root.updateMatrixWorld(true);
  const box = new THREE.Box3(new THREE.Vector3(-1.4, -0.7, -2.6), new THREE.Vector3(1.4, 0.3, -0.6)), near: THREE.Mesh[] = [];
  v.body.traverse((o) => {
    const m = o as THREE.Mesh, mat = m.material as THREE.Material;
    if (!m.isMesh || !m.visible || mat.side !== THREE.FrontSide || mat.transparent) return;
    if (!new THREE.Box3().setFromObject(m).intersectsBox(box)) return;
    near.push(new THREE.Mesh(m.geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })));
    near[near.length - 1].matrixWorld.copy(m.matrixWorld);
  });
  const ray = new THREE.Raycaster(), n = new THREE.Vector3();
  let seen = 0, open = 0, worst = '';
  for (const s of [-1, 1]) for (const e of [[2.4, -0.12, -4.4], [1.6, -0.2, -5.5], [3, -0.9, -3.2], [3, -0.17, -2.2]]) {
    const eye = new THREE.Vector3(s * e[0], e[1], e[2]);
    for (let z = -1.85; z < -1.3; z += 0.04) for (let y = -0.34; y < 0; y += 0.02) {
      ray.set(eye, new THREE.Vector3(s * 0.61, y, z).sub(eye).normalize());
      const h = ray.intersectObjects(near, false)[0];
      if (!h) continue;
      seen++;
      n.copy(h.face!.normal).transformDirection(h.object.matrixWorld);
      if (n.dot(ray.ray.direction) > 0.001) open++, (worst = h.point.toArray().map((q) => q.toFixed(2)).join(', '));
    }
  }
  assert.ok(seen > 1500, `only ${seen} lines met the jet`);
  assert.equal(open, 0, `${open} of ${seen} lines look into the jet, e.g. at ${worst}`);
});

test('F-16C: the quick look-up of a door skin gives the same height as trying every triangle', async () => {
  const { skinAbove } = await import('../../src/aircraft/models/f16Gear');
  // a bent sheet, folded under itself at one side, once with shared corners and once with each triangle its own
  const sheet = new THREE.PlaneGeometry(1.2, 2, 30, 40).rotateX(-Math.PI / 2), p = sheet.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    p.setXYZ(i, x > 0.4 ? 0.8 - x : x, -0.5 + 0.2 * x * x + 0.1 * Math.sin(3 * z) - (x > 0.4 ? 0.1 : 0), z);
  }
  for (const g of [sheet, sheet.toNonIndexed()]) {
    g.computeBoundingSphere();
    const look = skinAbove(g), m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })), ray = new THREE.Raycaster();
    let on = 0, off = 0;
    for (let i = 0; i <= 40; i++) for (let k = 0; k <= 40; k++) {
      // (some points fall on the triangles' edges and corners, some beside the sheet)
      const x = -0.7 + i * 0.03, z = -1.1 + k * 0.055;
      ray.set(new THREE.Vector3(x, 1.5, z), new THREE.Vector3(0, -1, 0));
      const want = ray.intersectObject(m)[0]?.point.y ?? null;
      assert.equal(look(x, z), want, `at ${x.toFixed(3)}, ${z.toFixed(3)}`);
      if (want === null) off++;
      else on++;
    }
    assert.ok(on > 800 && off > 100, `${on} on the sheet, ${off} beside it`);
  }
});
