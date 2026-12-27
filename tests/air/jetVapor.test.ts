// Every jet's own vapour (src/render/vaporProfiles.ts, vaporMap.ts, vaporCloud.ts): the cloud lies on the metal, none
// hangs in the air ahead of it, each jet's is its own, it comes with the load and goes with it, and the threads
// behind the jet join on and die away.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

const noop = (): unknown =>
  new Proxy(function () {}, { get: (_t, k) => (k === 'width' || k === 'height' ? 64 : k === 'data' ? new Uint8ClampedArray(64 * 64 * 4) : noop()), apply: () => noop() });
(globalThis as Record<string, unknown>).document ??= {
  createElement: () => ({ width: 64, height: 64, style: {}, getContext: () => noop(), toDataURL: () => '' }),
};

const load = async () => ({
  models: await import('../../src/aircraft/models'),
  specs: await import('../../src/aircraft/specs'),
  vapor: await import('../../src/render/vapor'),
  ...(await import('../../src/render/vaporMap')),
  ...(await import('../../src/render/vaporProfiles')),
  ...(await import('../../src/render/vaporRopes')),
  ...(await import('../../src/render/vaporLight')),
});
const fmOf = (nz: number, alpha = 0.1, y = 1500, mach = 0.7) => ({
  mach, nz, alpha, tas: 220, onGround: false, pos: new THREE.Vector3(0, y, 0), quat: new THREE.Quaternion(), vel: new THREE.Vector3(0, 0, -220),
});

test('every jet: the cloud lies on the skin, never ahead of the metal, and each jet has its own', async () => {
  const { models, specs, vapor, drawVaporMap, VAPOR_PROFILES } = await load();
  const amount: Record<string, number> = {}, seen = new Set<string>();
  for (const type of specs.JET_TYPES) {
    const ac = { type, spec: specs.SPECS[type], callsign: 'T', stations: [], team: 'blue', alive: true, fm: fmOf(1) } as never;
    const v = models.createAirframe(ac), probe = vapor.probeFromParts(v.farLod!.parts), p = VAPOR_PROFILES[type];
    const m = drawVaporMap(p, vapor.wingFit(ac, v)![1], probe, specs.SPECS[type].span / 2);
    let sum = 0;
    for (let i = 0; i < m.nx; i++) {
      let metal = false;
      const x = m.x0 + i * m.cell;
      for (let j = 0; j < m.nz; j++) {
        const [y, h, onset, tear] = m.data.subarray((j * m.nx + i) * 4, (j * m.nx + i) * 4 + 4), skin = probe(x, m.z0 + j * m.cell);
        assert.ok([y, h, onset, tear].every(Number.isFinite), `${type}: a hole in the map`);
        metal ||= skin !== null;
        if (!metal) assert.ok(h < 0.05, `${type}: cloud ahead of the metal at x ${x.toFixed(1)}`);
          // (it bridges the steps under the fins, no more: it never floats over bare skin)
        if (h > 0.1 && skin !== null) assert.ok(y < skin + 0.7, `${type}: the cloud floats ${(y - skin).toFixed(2)} m over the skin`);
        sum += h * m.cell * m.cell;
      }
    }
    amount[type] = sum;
    seen.add([m.most, sum].map((n) => n.toFixed(3)).join());
    assert.ok(m.most < 4, `${type}: a cloud ${m.most.toFixed(1)} m high`);
    models.releaseAirframe(v);
  }
  assert.equal(seen.size, specs.JET_TYPES.length, 'two jets share a cloud');
  // the Su-57's is the biggest, the X-15 and SR-71 have next to none
  for (const t of specs.JET_TYPES) if (t !== 'SU57') assert.ok(amount[t] < amount.SU57, `${t} has more than the Su-57`);
  for (const t of ['X15', 'SR71', 'MIG31'] as const) assert.ok(amount[t] < amount.F15EX / 2, `${t} has too much`);
});

test('it comes with the load and goes with it: none in level flight or on the ground, less up high', async () => {
  const { models, specs, vapor, newVaporLight } = await load();
  const light = newVaporLight();
  const at = (type: 'F15EX' | 'SR71', fm: object) => {
    const ac = { type, spec: specs.SPECS[type], callsign: 'T', stations: [], team: 'blue', alive: true, fm } as never;
    const v = models.createAirframe(ac), vf = new vapor.VaporFx(ac, v, null);
    for (let i = 0; i < 120; i++) vf.update(1 / 60, light, i / 60);
    const k = vf.loadK;
    vf.dispose();
    models.releaseAirframe(v);
    return k;
  };
  assert.ok(at('F15EX', fmOf(1)) < 0.01);
  assert.ok(at('F15EX', { ...fmOf(8), onGround: true }) < 0.01);
  const g5 = at('F15EX', fmOf(5)), g8 = at('F15EX', fmOf(8));
  assert.ok(g5 > 0.2 && g8 > g5 + 0.2, `${g5} at 5 G, ${g8} at 8 G`);
  assert.ok(at('F15EX', fmOf(8, 0.1, 9000)) < g8 * 0.5);
  // (the SR-71 is a gentle flyer: its limit is about 3 G)
  assert.ok(at('SR71', fmOf(3)) > 0.3);
});

test('the vortex threads join the jet, spread, and are gone when their life is over', async () => {
  const { VortexRopes } = await load();
  const ropes = new VortexRopes(400), r = ropes.create({ w0: 0.2, w1: 1.2, life: 2, alpha: 0.7, wander: 1 }), eye = new THREE.Vector3();
  for (let i = 0; i < 60; i++) r.add(new THREE.Vector3(0, 0, i * 4), i / 60, 1, 2);
  r.head = [new THREE.Vector3(0, 0, 238), new THREE.Vector3(0, 0, 242)];
  r.headStrength = 1;
  ropes.update(1, eye);
  const g = ropes.mesh.geometry as THREE.InstancedBufferGeometry, A = g.getAttribute('iA'), B = g.getAttribute('iB'), n = g.instanceCount;
  assert.ok(n > 20 && n <= 400);
  for (let i = 0; i + 1 < n; i++) for (let k = 0; k < 4; k++) assert.equal(B.getComponent(i, k), A.getComponent(i + 1, k), `a gap after piece ${i}`);
  assert.ok(A.getW(0) > B.getW(n - 1), 'the old end is wider');
  r.head = [];
  r.emitting = false;
  ropes.update(10, eye);
  assert.equal(g.instanceCount, 0);
});

test('a dry day shows much less than a wet one, and the cloud flickers without ever running away', async () => {
  const { vapor, humidityOf } = await load();
  const clear = vapor.wetness(1500, humidityOf('clear')), cloudy = vapor.wetness(1500, humidityOf('cloudy')), rain = vapor.wetness(1500, humidityOf('rain'));
  assert.ok(clear > 0.2 && clear < cloudy * 0.6, `clear ${clear}, cloudy ${cloudy}`);
  assert.ok(rain > cloudy * 1.2, `rain ${rain}`);
  assert.ok(vapor.wetness(12000, 1.3) < 0.01, 'none high up');
  let most = -1, least = 1, turns = 0, last = 0, dir = 0, apart = 0;
  for (let i = 0; i < 600; i++) {
    const f = vapor.flicker(i / 60, 0);
    assert.ok(Math.abs(f) <= 1);
    most = Math.max(most, f), least = Math.min(least, f);
    apart = Math.max(apart, Math.abs(f - vapor.flicker(i / 60, 37.7)));
    const d = Math.sign(f - last);
    if (d && d !== dir) turns++, dir = d;
    last = f;
  }
  assert.ok(most > 0.5 && least < -0.5 && turns > 30, `${least}..${most}, ${turns} turns in 10 s`);
  assert.ok(apart > 0.5, 'left and right flicker by themselves');
});

test('from below no cloud shows on the wing: a ray going up meets it only clear of the skin', async () => {
  const { VaporCloud } = await import('../../src/render/vaporCloud');
  const map = { data: new Float32Array(16).fill(0.4), nx: 2, nz: 2, x0: 0, z0: 0, cell: 0.5, mirror: false, y0: 0, y1: 0.4, most: 0.4 };
  const { mapTexture } = await import('../../src/render/vaporCloud');
  const frag = (new VaporCloud(map, mapTexture(map), 0.3, 18).mesh.material as THREE.ShaderMaterial).fragmentShader;
  // (the shader cannot run here: read where it lets the cloud begin, for a ray that goes down and one that goes up)
  const m = /float sill = mix\( (-?[\d.]+), (-?[\d.]+), smoothstep\( (-?[\d.]+), (-?[\d.]+), dir\.y \) \);/.exec(frag);
  assert.ok(m, 'the cloud has a sill');
  assert.ok(Number(m[1]) <= -0.2, 'from above it reaches into the skin, so no gap shows');
  assert.ok(Number(m[2]) >= 0.05, 'from below it starts above the skin');
  assert.ok(Number(m[4]) <= 0.05, 'and that holds for every ray that climbs');
  assert.ok(/h < sill \?/.test(frag));
});
