// The auto-land, flown for real: the flight model, the terrain, the wind and the ships, with no browser.
// Every start must end stopped on the runway (or the deck), without a go-around on a runway, and quickly.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import type { AircraftType } from '../../src/aircraft/specs';

const noop = (): unknown =>
  new Proxy(function () {}, { get: (_t, k) => (k === 'width' || k === 'height' ? 64 : k === 'data' ? new Uint8ClampedArray(64 * 64 * 4) : noop()), apply: () => noop() });
(globalThis as Record<string, unknown>).document ??= {
  createElement: () => ({ width: 64, height: 64, style: {}, getContext: () => noop(), toDataURL: () => '' }),
};
const NM = 1852, KT = 0.514444, FT = 0.3048, DT = 1 / 60;

interface Start {
  /** distance (NM) and bearing (deg off the runway heading) from the field, course (deg off the runway heading; null: at the field), height (ft), speed (kt) */
  d: number;
  b: number;
  h: number | null;
  ft: number;
  kt: number;
}
const LINED_UP: Start = { d: 4, b: 180, h: 0, ft: 1500, kt: 300 };
const ABEAM: Start = { d: 4, b: 90, h: null, ft: 2500, kt: 350 };
const AWAY: Start = { d: 4, b: 270, h: 270, ft: 2500, kt: 350 };
const HIGH: Start = { d: 4, b: 180, h: 0, ft: 6000, kt: 420 };
const OVERHEAD: Start = { d: 1, b: 60, h: 120, ft: 20000, kt: 480 };

async function land(map: string, field: string, type: string, st: Start, limit = 900) {
  const { applyMap } = await import('../../src/world/maps');
  const { AIRFIELDS } = await import('../../src/world/islands');
  const { terrainHeight } = await import('../../src/world/terrain');
  const { updateCarriers } = await import('../../src/world/carriers');
  const { wind } = await import('../../src/core/weather');
  const { Aircraft } = await import('../../src/aircraft/aircraft');
  const { AutoFly } = await import('../../src/game/autoFly');
  applyMap(map as never);
  Object.assign(wind, { fromDeg: 250, surfaceKts: 12, turbulence: 1 });
  const f = AIRFIELDS.find((a) => a.id === field)!;
  if (f.carrier) updateCarriers(0);
  const p = new Aircraft(type as AircraftType, 'blue', 'T');
  const b = ((f.heading + st.b) * Math.PI) / 180;
  const x = f.x + Math.sin(b) * st.d * NM, z = f.z - Math.cos(b) * st.d * NM;
  const course = f.heading + (st.h ?? st.b + 180);
  p.fm.setAirborne(new THREE.Vector3(x, Math.max(f.elev + st.ft * FT, terrainHeight(x, z) + 400), z), course % 360, st.kt * KT);
  const af = new AutoFly();
  const calls: string[] = [];
  af.onCall = (c) => calls.push(c);
  af.engage(p, { num: 1, id: f.id, name: f.name, short: f.name, kind: 'airfield', x: f.x, z: f.z, elev: f.elev, field: f, tacan: '', friendly: true } as never, 480, 20000, true, 'auto');
  let t = 0, far = 0, cum = 0, lo = 0, hi = 0, last = Math.atan2(p.fm.vel.x, -p.fm.vel.z);
  p.fm.step(DT, p.controls); // (its airspeed is known from the first step on)
  while (t < limit && af.phase !== 'stopped' && !p.fm.crashed && !p.fm.structuralFailure) {
    if (f.carrier) updateCarriers(t);
    af.control(p, DT);
    p.fm.step(DT, p.controls);
    t += DT;
    const now = Math.atan2(p.fm.vel.x, -p.fm.vel.z);
    if (!p.fm.onGround) cum += Math.atan2(Math.sin(now - last), Math.cos(now - last)) * (180 / Math.PI);
    last = now;
    lo = Math.min(lo, cum);
    hi = Math.max(hi, cum);
    far = Math.max(far, Math.hypot(p.fm.pos.x - f.x, p.fm.pos.z - f.z) / NM);
  }
  const what = `${type} at ${field} from ${JSON.stringify(st)}: ${af.phase} ${p.fm.crashCause} after ${t.toFixed(0)} s. ${calls.join(' / ')}`;
  assert.equal(af.phase, 'stopped', what);
  return { t, far, turned: hi - lo, arounds: calls.filter((c) => /GO AROUND/.test(c)).length, what };
}

test('four miles out and lined up: straight in, down and stopped in under a minute and a half', async () => {
  for (const type of ['F15EX', 'F16C', 'F35A', 'MIG31', 'SLEIGH']) {
    const r = await land('jade', 'tamaru', type, LINED_UP);
    assert.equal(r.arounds, 0, r.what);
    assert.ok(r.t < 90, r.what);
    assert.ok(r.far < 5, `it flew away from the field: ${r.what}`);
  }
});

test('four miles out, pointing anywhere: one turn and a landing, never a go-around', async () => {
  for (const [type, st] of [['F15EX', ABEAM], ['F22', AWAY], ['SU57', ABEAM], ['RAFALE', HIGH], ['GRIPEN', AWAY], ['SR71', ABEAM]] as [string, Start][]) {
    const r = await land('jade', 'kahiki', type, st);
    assert.equal(r.arounds, 0, r.what);
    assert.ok(r.t < 230, r.what);
    assert.ok(r.far < 8, `it flew away from the field: ${r.what}`);
  }
});

test('fields with hills on the approach: no going round and round (Broadford used to)', async () => {
  for (const [map, field, type, st] of [['triad', 'broadford', 'F15EX', LINED_UP], ['triad', 'broadford', 'FA18EF', HIGH], ['dune', 'zemla', 'TYPHOON', OVERHEAD], ['frost', 'nordhavn', 'J20', AWAY]] as [string, string, string, Start][]) {
    const r = await land(map, field, type, st);
    assert.equal(r.arounds, 0, r.what);
    assert.ok(r.t < 260, r.what);
  }
});

test('the carrier: behind the ship and into the wires', async () => {
  for (const [field, type, st] of [['nimitz', 'FA18EF', LINED_UP], ['ford', 'RAFALE', ABEAM], ['lincoln', 'F16C', AWAY]] as [string, string, Start][]) {
    const r = await land('ocean', field, type, st);
    assert.ok(r.t < 500, r.what);
  }
});

test('no circles: it turns to the runway and lands, and dives to get there', async () => {
  // where free flight starts in the air: 6.5 NM out, lined up, nearly 10,000 ft up
  const start: Start = { d: 6.48, b: 180, h: 0, ft: 9843, kt: 380 };
  for (const type of ['TYPHOON', 'F15EX', 'F22', 'RAFALE', 'SU57']) {
    const r = await land('jade', 'tamaru', type, start);
    assert.equal(r.arounds, 0, r.what);
    assert.ok(r.t < 160, r.what);
    assert.ok(r.turned < 200, `turned through ${r.turned.toFixed(0)} deg: ${r.what}`);
  }
  for (const [type, st] of [['TYPHOON', ABEAM], ['TYPHOON', AWAY], ['TYPHOON', OVERHEAD], ['TYPHOON', { d: 23, b: 200, h: null, ft: 2000, kt: 500 }], ['F16C', { d: 8, b: 330, h: 330, ft: 15000, kt: 300 }]] as [string, Start][]) {
    const r = await land('jade', 'kahiki', type, st);
    assert.equal(r.arounds, 0, r.what);
    assert.ok(r.t < 230, r.what);
    assert.ok(r.turned < 290, `turned through ${r.turned.toFixed(0)} deg: ${r.what}`);
  }
});

test('the route planner: the pieces join up, and it starts at the jet and ends at the touchdown point', async () => {
  const { applyMap } = await import('../../src/world/maps');
  const { AIRFIELDS } = await import('../../src/world/islands');
  const { Descent, planArrival, runwayEnds, RUNWAY_FINAL } = await import('../../src/game/arrival');
  applyMap('triad' as never);
  const way = new Descent(3, 95, RUNWAY_FINAL);
  for (const f of AIRFIELDS)
    for (let k = 0; k < 24; k++) {
      const b = k * 1.7, d = NM * (1 + (k % 12) * 2), h = k * 2.3, v = 100 + (k % 5) * 40;
      const x = f.x + Math.sin(b) * d, z = f.z - Math.cos(b) * d;
      const a = planArrival({ x, z, y: f.elev + 500 + (k % 9) * 600, vx: Math.sin(h) * v, vz: -Math.cos(h) * v, cas: v, way, steep: 1.5, radius: () => 900, radiusNow: 1100 }, runwayEnds(f));
      const n = a.x.length - 1;
      assert.ok(Math.hypot(a.x[0] - x, a.z[0] - z) < 1);
      assert.ok(Math.hypot(a.x[n] - a.rwy.aim.x, a.z[n] - a.rwy.aim.z) < 1);
      for (let i = 1; i <= n; i++) assert.ok(Math.hypot(a.x[i] - a.x[i - 1], a.z[i] - a.z[i - 1]) < a.step + 45, `a gap in the route at ${f.id}`);
    }
});
