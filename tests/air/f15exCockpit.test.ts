// The F-15EX's canopy and cockpits: frames in the jet's paint outside and dark inside, the cockpits' parts under the
// glass and clear of the crew, the nose and side markings, and the pilot's own view of the HUD, controller and displays.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

// a stand-in canvas that writes down the text drawn on it and the colours used
const texts: { t: string; fill: string }[] = [];
const fills = new Set<string>();
const noop = (): unknown =>
  new Proxy(function () {}, { get: (_t, k) => (k === 'width' || k === 'height' ? 64 : k === 'data' ? new Uint8ClampedArray(64 * 64 * 4) : noop()), apply: () => noop() });
// (a gradient or a pattern is not a plain colour)
const paint = (f: unknown) => (typeof f === 'string' ? f : '');
const context = () => {
  const s: Record<string | symbol, unknown> = {};
  return new Proxy({}, {
    get: (_t, k) => (k in s ? s[k] : k === 'fillText' ? (t: string) => void texts.push({ t, fill: paint(s.fillStyle) }) : k === 'fill' ? () => void fills.add(paint(s.fillStyle)) : noop()),
    set: (_t, k, v) => ((s[k] = v), true),
  });
};
(globalThis as Record<string, unknown>).document ??= {
  createElement: () => ({ width: 64, height: 64, style: {}, getContext: () => context(), toDataURL: () => '' }),
};

async function jet() {
  const { AirframeVisual } = await import('../../src/aircraft/models/visual');
  const { buildF15EX } = await import('../../src/aircraft/models/f15ex');
  const { SPECS } = await import('../../src/aircraft/specs');
  const v = new AirframeVisual({ type: 'F15EX', spec: SPECS.F15EX, callsign: 'T', stations: [], team: 'blue' } as never);
  buildF15EX(v);
  v.root.updateMatrixWorld(true);
  return v;
}
const made = jet();
/** a mesh's points in the jet's own frame */
const points = (m: THREE.Mesh, body: THREE.Object3D): THREE.Vector3[] => {
  const M = body.matrixWorld.clone().invert().multiply(m.matrixWorld), p = m.geometry.getAttribute('position');
  return Array.from({ length: p.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(M));
};
const byName = (body: THREE.Object3D, name: string) => {
  const m = body.getObjectByName(name) as THREE.Mesh | undefined;
  assert.ok(m?.isMesh, `no ${name}`);
  return m;
};

test('F-15EX: the canopy frames are painted like the jet outside and dark inside', async () => {
  const v = await made;
  const outer = byName(v.body, 'canopy-frame');
  assert.equal((outer.material as THREE.MeshStandardMaterial).color.getHex(), (v.paintMat as THREE.MeshStandardMaterial).color.getHex(), 'the frame is not in the paint colour');
  const solid = v.body.children.filter((o): o is THREE.Mesh => (o as THREE.Mesh).isMesh && !((o as THREE.Mesh).material as THREE.Material).transparent);
  const first = (from: THREE.Vector3, dir: THREE.Vector3) =>
    new THREE.Raycaster(v.body.localToWorld(from.clone()), dir.clone().transformDirection(v.body.matrixWorld), 0, 3).intersectObjects(solid, false)[0]?.object;
  // (the windscreen's frame leans, so each is looked for a little ahead of its foot and behind)
  for (const [z0, z1, what] of [[v.canopyBows[0] - 0.1, v.canopyBows[0] + 0.1, 'bow'], [v.windscreenArchZ - 0.4, v.windscreenArchZ + 0.1, 'windscreen frame']] as const)
    for (const a of [35, 60, 90, 120, 145]) {
      const d = new THREE.Vector3(Math.cos((a * Math.PI) / 180), Math.sin((a * Math.PI) / 180), 0);
      let painted = 0, dark = 0;
      for (let z = z0; z <= z1; z += 0.01) {
        const mid = new THREE.Vector3(0, 0.95, z);
        if (first(mid.clone().addScaledVector(d, 2), d.clone().negate()) !== outer) continue;
        painted++;
        if (first(mid, d) !== outer) dark++;
      }
      assert.ok(painted >= 5, `${what} at ${a} deg: only ${painted} cm painted outside`);
      assert.ok(dark >= painted - 2, `${what} at ${a} deg: ${painted - dark} of ${painted} cm painted inside`);
    }
});

test('F-15EX: the canopy frames lean and its tail turns up as on the real jet', async () => {
  const v = await made;
  // each frame's middle, at its foot and at the top, against two side photos of F-15EXs and the 3D model
  const outer = points(byName(v.body, 'canopy-frame'), v.body);
  const mid = (near: (p: THREE.Vector3) => boolean) => {
    const z = outer.filter(near).map((p) => p.z);
    assert.ok(z.length > 4, 'no frame there');
    return (Math.min(...z) + Math.max(...z)) / 2;
  };
  const bow = (p: THREE.Vector3) => p.z > -4.3 && p.z < -3.8, screen = (p: THREE.Vector3) => p.z > -5.9 && p.z < -5.3;
  const bowTop = mid((p) => bow(p) && Math.abs(p.x) < 0.08 && p.y > 1.5), bowFoot = mid((p) => bow(p) && p.y < 1.05);
  assert.ok(Math.abs(bowTop + 4.095) < 0.03, `the bow's top is at z ${bowTop.toFixed(3)}`);
  assert.ok(Math.abs(bowFoot + 4.03) < 0.03, `the bow's foot is at z ${bowFoot.toFixed(3)}`);
  const top = mid((p) => screen(p) && Math.abs(p.x) < 0.08 && p.y > 1.3);
  assert.ok(Math.abs(top + 5.64) < 0.05, `the windscreen frame's top is at z ${top.toFixed(3)}`);
  assert.ok(Math.abs(v.windscreenArchZ - -5.54) < 0.03, 'the windscreen frame\'s foot');
  // the glass's edge: low to z -2.7, then up steeply to its end at z -2.46
  const c = v.canopySections!, edge = (z: number) => {
    const i = c.findIndex((s) => s.z >= z), a = c[Math.max(0, i - 1)], b = c[i];
    return (a.y ?? 0) + ((b.y ?? 0) - (a.y ?? 0)) * (b.z === a.z ? 0 : (z - a.z) / (b.z - a.z));
  };
  assert.ok(Math.abs(c[c.length - 1].z + 2.46) < 0.02, 'the glass ends somewhere else');
  const run = (edge(-2.7) - edge(-3.2)) / 0.5, turn = (edge(-2.5) - edge(-2.65)) / 0.15;
  assert.ok(run < 0.24 && turn > 0.5, `the sill climbs ${run.toFixed(2)} and then ${turn.toFixed(2)} m per metre`);
});

test('F-15EX: the hoods, HUD and seat tops are under the glass and clear of the crew', async () => {
  const v = await made;
  const S = v.canopySections;
  const inside = (p: THREE.Vector3) => {
    const i = Math.max(0, Math.min(S.length - 2, S.findIndex((s) => s.z > p.z) - 1)), a = S[i], b = S[i + 1], k = (p.z - a.z) / (b.z - a.z);
    const mix = (f: (s: (typeof S)[number]) => number) => f(a) + (f(b) - f(a)) * k;
    const y = mix((s) => s.y ?? 0), w = mix((s) => s.w), top = mix((s) => s.top), n = mix((s) => s.n ?? 2);
    return p.y < y || Math.pow(Math.abs(p.x) / w, n) + Math.pow((p.y - y) / top, n) < 1;
  };
  const front = v.cockpitEye.clone(), rear = front.clone();
  rear.set(0, front.y + 0.17, front.z + 1.75);
  for (const name of ['cockpit-hoods', 'seat-tops', 'seat-metal', 'cockpit-black', 'hud-lens']) {
    const m = byName(v.body, name), pts = points(m, v.body);
    assert.ok(v.hideInCockpit.includes(m), `${name} shows in the pilot's own view`);
    assert.ok(pts.every((p) => Number.isFinite(p.x + p.y + p.z)), `${name}: NaN`);
    const out = pts.filter((p) => !inside(p));
    assert.equal(out.length, 0, `${name}: ${out.length} points through the glass, first ${out[0]?.toArray().map((x) => x.toFixed(3))}`);
    // (the helmet: 15 cm round the head's middle, a little behind the eyes)
    const head = front.clone().add(new THREE.Vector3(0, 0.02, 0.07));
    for (const p of pts) assert.ok(p.distanceTo(head) > 0.15, `${name}: in the pilot's head at ${p.toArray().map((x) => x.toFixed(3))}`);
  }
  // the headboxes stand above both helmets, as in the photos
  const tops = points(byName(v.body, 'seat-metal'), v.body);
  const high = (z0: number, z1: number) => Math.max(...tops.filter((p) => p.z > z0 && p.z < z1).map((p) => p.y));
  assert.ok(high(front.z + 0.15, front.z + 0.6) > front.y + 0.17, 'front seat too low');
});

test('F-15EX: low-visibility markings: no red or black blocks on the nose, a data block on the intakes', async () => {
  await made;
  assert.ok(texts.length > 5, 'nothing was written on the jet');
  assert.ok(!texts.some(({ t }) => t === 'DANGER'), 'the red DANGER is back');
  const red = /^rgba?\((1[4-9]\d|2\d\d), ?([0-5]?\d), ?([0-5]?\d)/;
  for (const { t, fill } of texts.filter((x) => x.t === 'RESCUE')) assert.ok(!red.test(fill), `${t} in red: ${fill}`);
  assert.ok(texts.some(({ t }) => /^SERIAL NO/.test(t)), 'no data block');
  assert.ok(!fills.has('rgb(40,43,46)'), 'the black anti-glare panel is back');
});

test("F-15EX: from the pilot's eye every key of the up-front controller shows, and the displays are clear of each other", async () => {
  const v = await made;
  const c = v.getCockpit(), L = c.layout;
  c.root.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  c.root.traverse((o) => { if ((o as THREE.Mesh).isMesh && !((o as THREE.Mesh).material as THREE.Material).transparent) meshes.push(o as THREE.Mesh); });
  const keys = meshes.find((m) => m.geometry.getAttribute('position').count === 20 * 36);
  assert.ok(keys, 'no keypad of 20 keys');
  const p = keys.geometry.getAttribute('position'), eye = c.root.localToWorld(c.eye.clone());
  for (let k = 0; k < 20; k++) {
    // (a box's fifth side, the one toward the pilot: triangles 8 and 9)
    const at = new THREE.Vector3();
    for (let i = 24; i < 30; i++) at.add(new THREE.Vector3().fromBufferAttribute(p, k * 36 + i));
    keys.localToWorld(at.divideScalar(6));
    const d = at.clone().sub(eye), len = d.length();
    const hit = new THREE.Raycaster(eye, d.normalize(), 0, len - 0.004).intersectObjects(meshes, false)[0];
    assert.ok(!hit, `key ${k + 1} is hidden, ${((len - (hit?.distance ?? 0)) * 100).toFixed(1)} cm behind something`);
  }
  // the panel's displays (with their bezels, and the keys beside the big one) do not overlap and are on the panel
  const rect = L.displays.filter((d) => !d.onGlare).map((d) => {
    const m = d.bezel === 'touch' ? 0.014 + 0.012 : 0.008;
    return { id: d.def.id, x0: d.px - d.sw / 2 - m, x1: d.px + d.sw / 2 + m, y0: d.py - d.sh / 2 - 0.008, y1: d.py + d.sh / 2 + 0.008 };
  });
  for (const a of rect) {
    assert.ok(a.x0 > -L.panelHalfWidth && a.x1 < L.panelHalfWidth && a.y1 < L.panelHeight, `${a.id}: off the panel`);
    for (const b of rect) assert.ok(a === b || a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0, `${a.id} overlaps ${b.id}`);
  }
  // the HUD's frame stays outside its glass (the symbols are drawn right up to the glass's edge)
  const { eagleHudFrame } = await import('../../src/aircraft/models/f15exPanel');
  const h = L.hud, ph = h.top - h.bottom;
  for (const g of eagleHudFrame(h.halfW, 0, ph, -ph / 2 - 0.04, 0)) {
    g.rotateX(0.12);
    const q = g.getAttribute('position');
    for (let i = 0; i < q.count; i++) {
      const x = Math.abs(q.getX(i)), y = q.getY(i), u = Math.max(0, Math.min(1, (y + ph / 2) / (ph - 0.02)));
      assert.ok(y > ph / 2 - 0.02 || x >= h.halfW * (0.88 - 0.16 * u) - 0.001, `the frame covers the glass at x ${x.toFixed(3)}, y ${y.toFixed(3)}`);
    }
  }
});

test('F-15EX: lettering and insignia are flat paint and the seams are shallow', async () => {
  const v = await made;
  const u = v.paintMat!.userData.skinUniforms;
  assert.ok(u.seamDepth.value > 0 && u.seamDepth.value < 0.003, `the seams are ${u.seamDepth.value * 1000} mm deep`);
  // (the paint shader keeps near-black codes and marks in a warm grey flat; a mark in a blue or a neutral grey is cut in as a groove)
  const inks = new Map<string, string>();
  for (const { t, fill } of texts) if (/^(US AIR FORCE|SERIAL|SERVICE|JP-8|RESCUE|PITOT HEAT|AOA|NO STEP|WARNING)/.test(t)) inks.set(t, fill);
  assert.ok(inks.size >= 8, `only ${[...inks.keys()].join(', ')} seen`);
  for (const [t, fill] of inks) {
    const [r, , b] = (fill.match(/[\d.]+/g) ?? []).map((c) => (Number(c) / 255) ** 2.2);
    assert.ok((r - b) / r > 0.12, `${t} in ${fill} would be cut into the skin`);
  }
});
