// The launchers and pylons of src/aircraft/models/launchers.ts as racks.ts hangs them: their sizes and places from the photographs,
// the same on both sides, closed, under the skin, and not too heavy to load.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { AIRCRAFT_TYPES, SPECS } from '../../src/aircraft/specs';
import type { StoreType } from '../../src/aircraft/specs';
import { jetRacks, skinHeight } from '../../src/aircraft/models/racks';
import { BEAM, akuRail, beamRack, euRail, fin, p72Rail, spar, usRail } from '../../src/aircraft/models/launchers';
import { hungOnRack, storeCenterX, storeCenterY, storeCenterZ, storeRadius } from '../../src/aircraft/models/stores';

const grey = new THREE.Color('#808080');
type Type = keyof typeof SPECS;
const station = (t: Type, id: number) => SPECS[t].stations.find((s) => s.id === id)!;
const points = (g: THREE.BufferGeometry) => { const p = g.getAttribute('position'); return Array.from({ length: p.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(p, i)); };
const racks = (t: Type, on: [number, StoreType][]) => points(jetRacks(SPECS[t], on.map(([id, store]) => ({ def: station(t, id), store }))).geo!);
const span = (v: THREE.Vector3[]) => new THREE.Box3().setFromPoints(v);
/** six times the volume a mesh closes in, the faces looking outward */
const volume = (g: THREE.BufferGeometry) => {
  const p = g.getAttribute('position'), ix = g.getIndex(), n = ix ? ix.count : p.count, at = (i: number) => new THREE.Vector3().fromBufferAttribute(p, ix ? ix.getX(i) : i);
  let v = 0;
  for (let i = 0; i < n; i += 3) v += at(i).dot(at(i + 1).cross(at(i + 2)));
  return v;
};

test('the launchers are as long as the real ones', () => {
  const len = (draw: (p: THREE.BufferGeometry[]) => void) => { const p: THREE.BufferGeometry[] = []; draw(p); const b = span(p.flatMap(points)); return b.max.z - b.min.z; };
  const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) < 0.1, `${what}: ${a.toFixed(2)} m, not ${b}`);
  near(len((p) => usRail(p, '127', 0.089, 0, grey)), 2.87, 'LAU-127');
  near(len((p) => usRail(p, '128', 0.089, 0, grey)), 2.61, 'LAU-128');
  near(len((p) => usRail(p, '129', 0.089, 0, grey)), 2.88, 'LAU-129');
  near(len((p) => akuRail(p, 0.1, 0, grey)), 1.99, 'AKU-170');
  near(len((p) => p72Rail(p, 0.085, 0, grey)), 2.53, 'P-72');
  near(len((p) => euRail(p, 0.08, 2.4, 0, grey)), 2.4, 'the European rail');
});

test('launcher bodies and pylon plates are closed and face outward', () => {
  assert.ok(volume(spar({ len: 2, top: [[0, 0.1], [2, 0.1]], bot: [[0, 0], [2, 0]], half: [[0, 0.05], [2, 0.05]], c: 0.01 })) !== 0);
  const g = fin(1, { foot: [0, 2], wing: [0.4, 2.2], half: 0.07, edge: [0.3, 0.2] }, () => -0.5, () => 0);
  // (length in the middle 1.9 less the ground edges, half a metre deep, 14 cm thick)
  assert.ok(volume(g) / 6 > 0.1 && volume(g) / 6 < 0.14, `${volume(g) / 6}`);
  const count = new Map<string, number>(), ix = g.getIndex()!, p = g.getAttribute('position'), key = (i: number) => [p.getX(ix.getX(i)), p.getY(ix.getX(i)), p.getZ(ix.getX(i))].map((q) => q.toFixed(4)).join();
  for (let i = 0; i < ix.count; i += 3) for (let k = 0; k < 3; k++) { const e = [key(i + k), key(i + ((k + 1) % 3))].sort().join('|'); count.set(e, (count.get(e) ?? 0) + 1); }
  for (const [e, n] of count) assert.ok(n % 2 === 0, `an open edge at ${e}`);
});

test('the racks are the same on both sides', () => {
  for (const t of AIRCRAFT_TYPES) for (const d of SPECS[t].stations) {
    if (d.mount === 'internal' || d.pos[0] <= 0) continue;
    const twin = SPECS[t].stations.find((o) => Math.abs(o.pos[0] + d.pos[0]) < 1e-6 && Math.abs(o.pos[2] - d.pos[2]) < 1e-6 && Math.abs(o.pos[1] - d.pos[1]) < 1e-6);
    if (!twin) continue;
    for (const store of d.allowed) {
      // (the Typhoon's body missiles lie in their hollows, with no rack of their own)
      if (!twin.allowed.includes(store) || !jetRacks(SPECS[t], [{ def: d, store }]).geo) continue;
      const a = span(racks(t, [[d.id, store]])), b = span(racks(t, [[twin.id, store]]));
      for (const [p, q, w] of [[a.min.x, -b.max.x, 'inner'], [a.max.x, -b.min.x, 'outer'], [a.min.y, b.min.y, 'lower'], [a.max.y, b.max.y, 'upper'], [a.min.z, b.min.z, 'front'], [a.max.z, b.max.z, 'rear']] as [number, number, string][]) {
        assert.ok(Math.abs(p - q) < 0.012, `${t} ${d.label} with ${store}: its ${w} end is ${((p - q) * 100).toFixed(1)} cm off its twin's`);
      }
    }
  }
});

test('F-15EX: each launcher lies between the pylon and its missile, on a pylon or a beam between the two', () => {
  for (const [id, other] of [[10, 11], [12, 13]]) {
    const d = station('F15EX', id), x = d.rack!, cx = storeCenterX(d, 'AIM120D'), y = storeCenterY(d, 'AIM120D'), z = storeCenterZ(d, 'AIM120D'), r = storeRadius('AIM120D');
    const v = racks('F15EX', [[id, 'AIM120D'], [other, 'AIM120D']]);
    // nothing sits on the missile's back; the launcher stands at its side, toward the pylon
    assert.ok(!v.some((p) => Math.abs(p.x - cx) < 0.05 && p.y > y + r && p.y < y + r + 0.15 && Math.abs(p.z - z) < 1), `${d.label}: a launcher over the missile`);
    const side = v.filter((p) => p.x > cx + r && p.x < x - 0.08 && Math.abs(p.y - y) < 0.12 && p.z < z - 0.6);
    assert.ok(side.length > 20, `${d.label}: no launcher beside the missile`);
    // the missiles' noses level, 0.87 m ahead of the launchers' round caps
    const nose = z - 3.66 / 2, cap = Math.min(...side.map((p) => p.z));
    assert.ok(cap - nose > 0.78 && cap - nose < 0.96, `${d.label}: the launcher's cap ${(cap - nose).toFixed(2)} m behind the missile's nose`);
    // (the inner pylon reaches below the missiles, the outer one's beam not as far as their bellies)
    assert.ok(Math.min(...v.map((p) => p.y)) < y - (id === 10 ? r + 0.05 : 0.02), `${d.label}: the pylon ends above its missiles`);
  }
  // about the leading edge of the wing at the inner pylon (z 0.55), not two metres behind it
  assert.ok(Math.abs(storeCenterZ(station('F15EX', 10), 'AIM120D') - 0.55) < 0.2);
  // a tank stays where it was along the jet and hangs clear under the deeper keel
  const t = station('F15EX', 11), keel = Math.min(...racks('F15EX', [[11, 'AIM120D']]).filter((p) => p.z > 2.8).map((p) => p.y));
  assert.equal(storeCenterZ(t, 'TANK'), t.pos[2]);
  assert.ok(storeCenterY(t, 'TANK') + storeRadius('TANK') < keel + 0.02, 'the tank reaches into its pylon');
});

test('F-15EX: pylons as deep, and missiles as far out and as far under the wing, as in the photographs', () => {
  for (const [id, other, deep, out] of [[10, 11, 0.52, 0.4], [12, 13, 0.37, 0.3]]) {
    const d = station('F15EX', id), x = d.rack!, v = racks('F15EX', [[id, 'AIM120D'], [other, 'AIM120D']]).filter((p) => Math.abs(p.x - x) < 0.05), wing = skinHeight('F15EX', x, d.pos[2], d.pos[2])!;
    // (the outer one's depth with the beam under it; the brace arms under the bare inner one reach lower)
    const keel = Math.min(...v.filter((p) => p.z > storeCenterZ(d, 'AIM120D') + (id === 12 ? 0 : 2)).map((p) => p.y));
    assert.ok(Math.abs(wing - keel - deep) < 0.05, `${d.label}: ${(wing - keel).toFixed(2)} m deep, not ${deep}`);
    assert.ok(Math.abs(Math.abs(storeCenterX(d, 'AIM120D') - x) - out) < 0.01, d.label);
    assert.ok(Math.abs(wing - storeCenterY(d, 'AIM120D') - 0.31) < 0.04, `${d.label}: ${(wing - storeCenterY(d, 'AIM120D')).toFixed(2)} m under the wing`);
  }
});

test('F-15EX: the four-missile rack: a dark beam under the pylon, the lower pair close under the upper one and further in', () => {
  const four: [number, StoreType][] = [[10, 'AIM120D'], [11, 'AIM120D'], [16, 'AIM120D'], [17, 'AIM120D']], up = station('F15EX', 11), low = station('F15EX', 17), x = up.rack!;
  const at = (d: typeof up) => [Math.abs(storeCenterX(d, 'AIM120D') - x), storeCenterY(d, 'AIM120D'), storeCenterZ(d, 'AIM120D')];
  const [ux, uy, uz] = at(up), [lx, ly, lz] = at(low);
  assert.ok(uy - ly > 0.32 && uy - ly < 0.37, `the pairs ${(uy - ly).toFixed(2)} m apart`);
  assert.ok(ux - lx > 0.07 && ux - lx < 0.13 && lz - uz > 0.1 && lz - uz < 0.2);
  // the beam: only with the lower pair; between the two launchers, its foot under the missiles' middles
  const two = racks('F15EX', four.slice(0, 2)), v = racks('F15EX', four), under = (p: THREE.Vector3[]) => p.filter((q) => Math.abs(q.x - x) < 0.045 && q.y < -0.34);
  assert.equal(under(two).length, 0);
  const b = span(under(v));
  assert.ok(b.min.y > ly - 0.07 && b.min.y < ly - 0.01, `the beam's foot at ${b.min.y.toFixed(2)}, the missiles at ${ly.toFixed(2)}`);
  assert.ok(b.max.z - b.min.z > 1.25 && b.max.z - b.min.z < 1.5);
  const p: THREE.BufferGeometry[] = [];
  beamRack(p, 0, 0, 0, grey, 0.14);
  assert.ok(volume(p[0]) / 6 > 0.8 * 2 * BEAM.half * BEAM.deep * BEAM.len * 0.8);
  // each lower launcher touches the beam; nothing of the rack is inside a missile
  for (const [id, store] of four) {
    const d = station('F15EX', id), cx = storeCenterX(d, store), cy = storeCenterY(d, store), cz = storeCenterZ(d, store), r = storeRadius(store);
    for (const q of v) if (Math.abs(q.z - cz) < 1.1) assert.ok(Math.hypot(q.x - cx, q.y - cy) > r - 0.012, `a part of the rack ${((r - Math.hypot(q.x - cx, q.y - cy)) * 100).toFixed(1)} cm inside missile ${id}`);
    if (!d.rackLow) continue;
    const s = Math.sign(x - cx), reach = Math.max(...v.filter((q) => (q.x - cx) * s > r && (q.x - cx) * s < 0.28 && Math.abs(q.y - cy) < 0.1 && q.z < cz - 0.5).map((q) => (q.x - cx) * s));
    assert.ok(reach > Math.abs(x - cx) - BEAM.half, `launcher ${id} ends ${((Math.abs(x - cx) - BEAM.half - reach) * 100).toFixed(1)} cm short of the beam`);
  }
});

test('F/A-18E: short raked pylons with the long LAU-127 under them, its nose well ahead', () => {
  for (const [id, le] of [[8, 0.15], [9, 0.8], [10, 1.3]] as [number, number][]) {
    const d = station('FA18EF', id), y = storeCenterY(d, 'AIM120D'), v = racks('FA18EF', [[id, 'AIM120D']]);
    const pylon = span(v.filter((p) => p.y > y + 0.3)), rail = span(v.filter((p) => p.y < y + 0.25));
    assert.ok(pylon.max.z - pylon.min.z < 2.6, `${d.label}: a pylon ${(pylon.max.z - pylon.min.z).toFixed(2)} m long`);
    assert.ok(pylon.min.z > le - 0.35, `${d.label}: its pylon stands ${(le - pylon.min.z).toFixed(2)} m ahead of the wing`);
    assert.ok(pylon.min.z - rail.min.z > 0.6, `${d.label}: the rail's nose ${(pylon.min.z - rail.min.z).toFixed(2)} m ahead of the pylon`);
  }
});

test('Su-35S: the R-77 hangs on a short ejector, not on a rail as long as itself', () => {
  for (const id of [8, 9, 10, 11]) {
    const d = station('SU35', id), y = storeCenterY(d, 'R77M'), b = span(racks('SU35', [[id, 'R77M']]).filter((p) => p.y < y + 0.29));
    assert.ok(b.max.z - b.min.z < 2.1, `${d.label}: ${(b.max.z - b.min.z).toFixed(2)} m`);
  }
});

test('no pylon or launcher comes out through the top of its wing', () => {
  for (const t of AIRCRAFT_TYPES) for (const d of SPECS[t].stations) {
    if (d.mount !== 'pylon' || d.footX !== undefined || Math.abs(d.pos[0]) < 1.5) continue;
    for (const store of d.allowed) for (const p of racks(t, [[d.id, store]])) {
      const s = skinHeight(t, d.rack ?? d.pos[0], d.pos[2], p.z);
      if (s !== null) assert.ok(p.y < s + 0.06, `${t} ${d.label} with ${store}: ${((p.y - s) * 100).toFixed(1)} cm into the wing at z ${p.z.toFixed(2)}`);
    }
  }
});

test('missiles on a pylon with its own launcher place start there; tanks and bombs stay at the station', () => {
  for (const t of AIRCRAFT_TYPES) for (const d of SPECS[t].stations) for (const store of d.allowed) {
    assert.equal(storeCenterZ(d, store), d.attachZ !== undefined && !hungOnRack(store) ? d.attachZ : d.pos[2]);
    assert.ok(Number.isFinite(storeCenterX(d, store)));
  }
  for (const [t, n] of [['F15EX', 12], ['FA18EF', 6], ['RAFALE', 4], ['F16C', 2]] as [Type, number][]) assert.equal(SPECS[t].stations.filter((s) => s.attachZ !== undefined).length, n, t);
});

test('racks and stores get the light from the ground that the jet over them gets', async () => {
  const { shinyStores } = await import('../../src/aircraft/models/missiles'), { AIR_LIGHT } = await import('../../src/render/airLight');
  const m = shinyStores(new THREE.MeshStandardMaterial()), sh = { uniforms: {} as Record<string, unknown>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  m.onBeforeCompile(sh as never, {} as never);
  assert.equal(sh.uniforms.airBounce, AIR_LIGHT.airBounce);
  assert.ok(sh.fragmentShader.includes('uniform vec3 airBounce;') && sh.fragmentShader.includes('indirectDiffuse += airBounce'));
});

test('a full set of racks stays light enough to load fast', () => {
  for (const t of AIRCRAFT_TYPES) for (const lo of SPECS[t].loadouts) {
    const g = jetRacks(SPECS[t], SPECS[t].stations.flatMap((def) => (lo.stores[def.id] ? [{ def, store: lo.stores[def.id] }] : []))).geo;
    if (g) assert.ok(g.getAttribute('position').count < 80000, `${t} ${lo.id}: ${g.getAttribute('position').count} corners`);
  }
});
