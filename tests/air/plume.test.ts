import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { PLUMES, drivePlume, plumeCurve, plumeMesh, type PlumeState } from '../../src/aircraft/models/plume';
import { Aircraft } from '../../src/aircraft/aircraft';
import { createAirframe } from '../../src/aircraft/models';
import { JET_TYPES } from '../../src/aircraft/specs';

const noop = (): unknown =>
  new Proxy(function () {}, { get: (_t, k) => (k === 'width' || k === 'height' ? 64 : k === 'data' ? new Uint8ClampedArray(64 * 64 * 4) : noop()), apply: () => noop() });
(globalThis as Record<string, unknown>).document ??= {
  createElement: () => ({ width: 64, height: 64, style: {}, getContext: () => noop(), toDataURL: () => '' }),
};

const S: PlumeState = { ab: 1, kick: 0, radius: 0.5, aspect: 1, thin: 0, rocket: false, time: 0, dark: 0, near: true };
const drive = (s: Partial<PlumeState>, look = PLUMES.f110) => {
  const m = plumeMesh(look);
  drivePlume(m, look, { ...S, ...s });
  const u = m.material.uniforms;
  return { m, len: u.len.value * m.scale.z as number, cell: u.cellLen.value as number, gain: u.gain.value as number, steps: u.steps.value as number };
};

test('afterburner: every jet burns with the flame of its own engine, one to a nozzle', () => {
  const look = new Map<string, unknown>();
  for (const type of JET_TYPES) {
    const v = createAirframe(new Aircraft(type, 'blue', 'T'));
    look.set(type, v.plume);
    const plumes: THREE.Mesh[] = [];
    v.root.traverse((o) => o.name === 'plume' && plumes.push(o as THREE.Mesh));
    assert.equal(plumes.length, v.nozzles.length, type);
    // each its own material, all of them one shader program
    assert.equal(new Set(plumes.map((p) => p.material)).size, plumes.length);
    for (const p of plumes) {
      const u = (p.material as THREE.ShaderMaterial).uniforms, f = v.plume.flame, c = u.cFlame.value as THREE.Vector3;
      assert.ok(Math.abs(c.y / c.x - f[1] / f[0]) < 1e-6 && u.cellLen.value === v.plume.cellLen, `${type}: its colours`);
      assert.equal((p.material as THREE.ShaderMaterial).fragmentShader, plumeMesh(PLUMES.f110).material.fragmentShader);
    }
    // the inside of the nozzle glows in the same colours
    let lit = 0;
    v.root.traverse((o) => {
      const b = ((o as THREE.Mesh).material as THREE.Material | undefined)?.userData?.burner;
      if (!b) return;
      lit++;
      assert.deepEqual(b.cPipe.value.toArray(), [...v.plume.pipe], type);
    });
    assert.ok(lit > 0, type);
    assert.equal(v.bluePlume, type === 'SU35' || type === 'SU57', type);
  }
  assert.equal(look.get('F15EX'), look.get('F16C'));
  assert.equal(look.get('FA18EF'), look.get('GRIPEN'));
  assert.equal(new Set(look.values()).size, 11);
});

test('afterburner: no flame without it, a longer one with more of it', () => {
  assert.equal(drive({ ab: 0 }).m.visible, false);
  const a = drive({ ab: 0.1 }), b = drive({ ab: 0.5 }), c = drive({ ab: 1 });
  assert.ok(a.m.visible && a.len < b.len && b.len < c.len);
  assert.ok(Math.abs(c.len - PLUMES.f110.len) < 1e-6);
});

test('afterburner: thin air stretches the jet and draws the shocks apart; a rocket balloons', () => {
  const low = drive({}), high = drive({ thin: 1 }), rocket = drive({ thin: 1, rocket: true }, PLUMES.xlr99);
  assert.ok(high.cell > low.cell * 1.5 && high.len > low.len);
  assert.ok(high.len / high.cell < low.len / low.cell, 'fewer of them');
  assert.ok(high.m.scale.x < low.m.scale.x * 1.2 && rocket.m.scale.x > low.m.scale.x * 2);
});

test('afterburner: faint against the noon sky, bright in the dark; a flat nozzle, a flat flame; less work far off', () => {
  assert.ok(drive({ dark: 1 }).gain > drive({ dark: 0.7 }).gain && drive({ dark: 0.7 }).gain > 1.8 * drive({}).gain);
  const flat = drive({ aspect: 1.6 }).m.scale;
  assert.ok(Math.abs(flat.x / flat.y - 1.6 * 1.6) < 1e-6 && Math.abs(flat.x * flat.y - 0.25) < 1e-6);
  assert.ok(drive({ near: false }).steps * 3 < drive({}).steps);
});

test('afterburner: it lights with a flash that is gone in a quarter of a second', () => {
  const ac = new Aircraft('F16C', 'blue', 'T'), v = createAirframe(ac);
  const kick = () => ((v.root.getObjectByName('plume') as THREE.Mesh).material as THREE.ShaderMaterial).uniforms.kick.value as number;
  const run = (ab: number, n: number) => {
    for (let i = 0; i < n; i++) {
      ac.fm.rpm.fill(1);
      ac.fm.ab.fill(ab);
      v.update(1 / 60);
    }
  };
  run(0, 5);
  run(0.05, 1);
  assert.ok(kick() > 0.9);
  run(0.6, 16);
  assert.equal(kick(), 0);
  // (and does not flash again while it burns)
  run(1, 1);
  assert.equal(kick(), 0);
});

test('afterburner: the flame curves with the air from the side: more with its speed, less with the thrust', () => {
  const at = (x: number, y: number, look = PLUMES.f110, s: Partial<PlumeState> = {}) => {
    const m = plumeMesh(look);
    drivePlume(m, look, { ...S, ...s, curveX: x, curveY: y });
    const u = m.material.uniforms, b = u.bend.value as THREE.Vector2;
    // in metres at the tip
    return { x: b.x * m.scale.x, y: b.y * m.scale.y, len: (u.len.value as number) * m.scale.z };
  };
  const none = drive({}).m.material.uniforms.bend.value as THREE.Vector2;
  assert.equal(none.length(), 0);
  const up = at(0, 0.01);
  assert.ok(up.x === 0 && Math.abs(up.y - 0.005 * up.len ** 2) < 1e-6);
  assert.ok(at(0.01, 0).x > 0 && at(-0.01, 0).x < 0 && at(0, -0.01).y < 0);
  const c = plumeCurve(50, 1.2, 0.45, 130000);
  assert.ok(Math.abs(plumeCurve(100, 1.2, 0.45, 130000) / c - 4) < 1e-9 && Math.abs(plumeCurve(50, 1.2, 0.45, 65000) / c - 2) < 1e-9);
  // a flat nozzle's flame goes over as far
  assert.ok(Math.abs(at(0, 0.01, PLUMES.f110, { aspect: 1.6 }).y - up.y) < 1e-6);
  // (tail-slides and the like do not tie it in a knot)
  assert.ok(at(0, 50).y < 0.21 * up.len);
});

test('afterburner: in a hard turn the flames of a jet rise over its tail, and come back; on the ground they stay straight', () => {
  const ac = new Aircraft('F15EX', 'blue', 'T'), v = createAirframe(ac);
  const bends = () => {
    const out: THREE.Vector2[] = [];
    v.root.traverse((o) => o.name === 'plume' && out.push(((o as THREE.Mesh).material as THREE.ShaderMaterial).uniforms.bend.value.clone()));
    return out;
  };
  const fly = (alpha: number, speed: number, n: number) => {
    for (let i = 0; i < n; i++) {
      ac.fm.rpm.fill(1);
      ac.fm.ab.fill(1);
      // (whichever way the jet is rolled)
      ac.fm.quat.setFromEuler(new THREE.Euler(0.2, 1, 1.4, 'YXZ'));
      ac.fm.vel.set(0, -Math.sin(alpha) * speed, -Math.cos(alpha) * speed).applyQuaternion(ac.fm.quat);
      v.update(1 / 60);
    }
    return bends();
  };
  assert.ok(fly(0, 250, 60).every((b) => b.length() < 1e-3));
  const one = fly(0.3, 250, 1)[0].y, all = fly(0.3, 250, 60);
  assert.equal(all.length, 2);
  assert.ok(one > 0 && one < 0.4 * all[0].y, 'it swings over, it does not jump');
  assert.ok(all.every((b) => b.y > 0.1 && b.y < 2 && Math.abs(b.x) < 1e-3), 'to be seen, but not by much');
  assert.ok(fly(0, 250, 60).every((b) => b.length() < 0.02));
  assert.ok(fly(0.3, 10, 90).every((b) => b.length() < 0.02));
});

test('afterburner: the fire in the nozzle burns at the end of the tube, and the metal cools after it', () => {
  for (const type of JET_TYPES) {
    const v = createAirframe(new Aircraft(type, 'blue', 'T'));
    const seen = new Set<number>();
    v.body.traverse((o) => {
      const m = o as THREE.Mesh, b = (m.material as THREE.Material | undefined)?.userData?.burner;
      if (!b || m.position.lengthSq() > 0) return;
      const deep = (b.zExit.value as number) - (b.zDeep.value as number);
      assert.ok(deep > 0.3 && deep < 3, `${type}: ${deep}`);
      m.geometry.computeBoundingBox();
      if (Math.abs(m.geometry.boundingBox!.min.z - (b.zDeep.value as number)) < 1e-6) seen.add(b.axisR.value.x as number);
    });
    assert.ok(seen.size >= 1, `${type}: no tube ends where its fire starts`);
  }
  const ac = new Aircraft('F16C', 'blue', 'T'), v = createAirframe(ac);
  let u!: Record<string, THREE.IUniform>;
  v.root.traverse((o) => (u = ((o as THREE.Mesh).material as THREE.Material | undefined)?.userData?.burner ?? u));
  const run = (ab: number, n: number) => {
    for (let i = 0; i < n; i++) {
      ac.fm.rpm.fill(1);
      ac.fm.ab.fill(ab);
      v.update(1 / 60);
    }
  };
  run(1, 120);
  assert.ok(u.heat.value > 0.95 && u.burn.value >= 1);
  run(0, 6);
  assert.ok(u.burn.value === 0 && u.heat.value > 0.6);
  run(0, 180);
  assert.ok(u.heat.value < 0.01);
});
