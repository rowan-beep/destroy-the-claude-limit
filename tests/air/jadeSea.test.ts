// The Jade Archipelago's moving sea (seaWaves.ts): the waves the water shader draws are the
// waves the game feels. The shader's own GLSL text is run here on the CPU (a word-for-word
// translation) and must give the same displacement as the CPU functions the flight model,
// the splashes and the camera use. Every other map keeps its old water exactly as it was.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { applyMapData } from '../../src/world/islands';
import {
  SEA,
  SEA_N,
  SEA_IMPACTS,
  SEA_KERNEL_GLSL,
  addImpact,
  buildSea,
  impactHeight,
  impactShape,
  jadeSea,
  seaDisp,
  seaHeight,
  seaShoal,
  seaUniforms,
} from '../../src/world/seaWaves';
import { groundSurface } from '../../src/world/ground';
import { seaMoves, waveHeight, WAVE_TABLE } from '../../src/world/waves';
import { FlightModel, neutralControls } from '../../src/aircraft/flightModel';
import { SPECS } from '../../src/aircraft/specs';

interface V4 {
  x: number;
  y: number;
  z: number;
  w: number;
}
interface Kernel {
  seaDisp(px: number, pz: number, dist: number, shoal: number): { x: number; y: number; z: number };
  seaImpactH(px: number, pz: number): number;
  seaImpactShape(r: number, a: number, S: number): number;
  seaShoal(depth: number): number;
}

/** the shader's kernel, its GLSL text translated statement for statement into JavaScript */
function shaderKernel(A: Float32Array, B: Float32Array, I: Float32Array): Kernel {
  const js = SEA_KERNEL_GLSL
    // function headers: `vec3 seaDisp( float px, ... ) {` -> `function seaDisp(px, ...) {`
    .replace(/^\s*(?:float|vec2|vec3|vec4)\s+(\w+)\s*\(([^)]*)\)\s*\{/gm, (_m, name: string, params: string) => `function ${name}(${params.split(',').map((p) => p.trim().split(/\s+/).pop()).join(', ')}) {`)
    .replace(/\bfor\s*\(\s*int\s+/g, 'for (let ')
    .replace(/\b(?:float|int|vec2|vec3|vec4)\s+(\w+)\s*=/g, 'let $1 =');
  const v4 = (a: Float32Array): V4[] => Array.from({ length: a.length / 4 }, (_, i) => ({ x: a[i * 4], y: a[i * 4 + 1], z: a[i * 4 + 2], w: a[i * 4 + 3] }));
  const smoothstep = (e0: number, e1: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };
  const step = (e: number, x: number) => (x < e ? 0 : 1);
  const vec3 = (x: number, y: number, z: number) => ({ x, y, z });
  const f = new Function('seaA', 'seaB', 'seaImp', 'SEA_N', 'SEA_IMPACTS', 'smoothstep', 'step', 'sin', 'cos', 'exp', 'sqrt', 'vec3', `${js}\nreturn { seaDisp, seaImpactH, seaImpactShape, seaShoal };`);
  return f(v4(A), v4(B), v4(I), SEA_N, SEA_IMPACTS, smoothstep, step, Math.sin, Math.cos, Math.exp, Math.sqrt, vec3) as Kernel;
}

/** a reproducible random sequence */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

test('jade sea: the CPU wave displacement matches the shader formula, wave for wave', () => {
  applyMapData('jade');
  const r = rng(7);
  for (const [U, dir] of [[4, 70], [9, 200], [16, 320]]) {
    buildSea(U, dir);
    assert.equal(SEA.waves.length, SEA_N);
    for (let n = 0; n < 40; n++) {
      const t = r() * 5000;
      // anywhere on the map, the phases folded round an origin near the camera as the renderer does
      const cx = (r() - 0.5) * 140000, cz = (r() - 0.5) * 140000;
      const ox = Math.round(cx / 16) * 16, oz = Math.round(cz / 16) * 16;
      const A = new Float32Array(SEA_N * 4), B = new Float32Array(SEA_N * 4), I = new Float32Array(SEA_IMPACTS * 4);
      seaUniforms(t, ox, oz, A, B, I);
      const k = shaderKernel(A, B, I);
      const x = cx + (r() - 0.5) * 3000, z = cz + (r() - 0.5) * 3000;
      const dist = r() * 2500, shoal = seaShoal(r() * 60);
      assert.ok(Math.abs(k.seaShoal(17) - seaShoal(17)) < 1e-12);
      const g = k.seaDisp(x - ox, z - oz, dist, shoal);
      const c = seaDisp(x, z, t, dist, shoal);
      // (the uniforms are 32-bit, as on the GPU)
      assert.ok(Math.abs(g.x - c.x) < 2e-3 && Math.abs(g.y - c.y) < 2e-3 && Math.abs(g.z - c.z) < 2e-3, `U ${U} at ${x.toFixed(0)},${z.toFixed(0)}: shader ${JSON.stringify(g)} cpu ${JSON.stringify(c)}`);
    }
  }
  // the waves really move: a storm sea is metres high, a calm one well under
  buildSea(16, 0);
  let hi = 0;
  for (let i = 0; i < 400; i++) hi = Math.max(hi, Math.abs(seaDisp(i * 13.7, i * 7.1, i * 0.37).y));
  assert.ok(hi > 1.5, `storm crests ${hi.toFixed(2)} m`);
  buildSea(3, 0);
  let lo = 0;
  for (let i = 0; i < 400; i++) lo = Math.max(lo, Math.abs(seaDisp(i * 13.7, i * 7.1, i * 0.37).y));
  assert.ok(lo < hi * 0.6 && lo > 0.2, `calm swell ${lo.toFixed(2)} m`);
  // and they shrink over the shallows
  assert.ok(seaShoal(0) < 0.3 && seaShoal(400) === 1);
});

test('jade sea: the height the CPU finds at a world point is the surface the shader draws there', () => {
  applyMapData('jade');
  buildSea(11, 140);
  SEA.impacts.length = 0;
  const r = rng(11);
  let worst = 0;
  for (let n = 0; n < 300; n++) {
    const t = 100 + r() * 500;
    const ox = 4000, oz = -9000;
    const A = new Float32Array(SEA_N * 4), B = new Float32Array(SEA_N * 4), I = new Float32Array(SEA_IMPACTS * 4);
    seaUniforms(t, ox, oz, A, B, I);
    const k = shaderKernel(A, B, I);
    // a vertex of the water mesh at rest at (px, pz): the shader moves it to (px + dx, pz + dz) at height dy
    const px = ox + (r() - 0.5) * 800, pz = oz + (r() - 0.5) * 800;
    const d = k.seaDisp(px - ox, pz - oz, 0, 1);
    const h = seaHeight(px + d.x, pz + d.z, 400, 0, t);
    worst = Math.max(worst, Math.abs(h - d.y));
  }
  assert.ok(worst < 0.05, `worst ${worst.toFixed(3)} m`);
});

test('jade sea: an impact punches a crater, throws up a ring, and the shader draws the same shape', () => {
  applyMapData('jade');
  buildSea(6, 90);
  SEA.impacts.length = 0;
  addImpact(1000, 2000, 1, 50);
  const A = new Float32Array(SEA_N * 4), B = new Float32Array(SEA_N * 4), I = new Float32Array(SEA_IMPACTS * 4);
  for (const t of [50.05, 50.3, 50.8, 51.2, 52.5, 55, 60]) {
    seaUniforms(t, 960, 2032, A, B, I);
    const k = shaderKernel(A, B, I);
    for (const [dx, dz] of [[0, 0], [5, 3], [-12, 8], [20, -25], [60, 10]]) {
      const c = impactHeight(1000 + dx, 2000 + dz, t);
      const g = k.seaImpactH(1000 + dx - 960, 2000 + dz - 2032);
      assert.ok(Math.abs(c - g) < 1e-3, `t ${t} at ${dx},${dz}: ${c} vs ${g}`);
    }
  }
  // a hole in the water where it went in, a raised ring running out round it, gone after a while
  assert.ok(impactShape(0, 0.3, 1) < -4, 'crater');
  const rr = 0.85 * 14 + (20 * 1.5) / (1 + 0.18);
  assert.ok(impactShape(rr, 1.5, 1) > 0.5, 'crown ring');
  assert.ok(impactShape(0, 1.3, 1) > 1, 'the column rebounding out of the crater');
  assert.equal(impactShape(10, 20, 1), 0);
  // at most SEA_IMPACTS at once, the oldest makes way
  for (let i = 0; i < 6; i++) addImpact(i * 500, 0, 0.5, 60 + i);
  assert.equal(SEA.impacts.length, SEA_IMPACTS);
  assert.equal(SEA.impacts[SEA.impacts.length - 1].t0, 65);
  SEA.impacts.length = 0;
});

test('jade sea: the wheels, the runners and a crash meet the moving water', () => {
  applyMapData('jade');
  assert.ok(jadeSea());
  buildSea(10, 45);
  SEA.impacts.length = 0;
  // off the map's edge the sea is deep
  let moved = 0;
  for (let i = 0; i < 20; i++) {
    SEA.t = i * 0.7;
    const s = groundSurface(1e6, 1e6);
    assert.equal(s.kind, 'water');
    assert.ok(Math.abs(s.h - seaHeight(1e6, 1e6)) < 1e-9);
    moved = Math.max(moved, Math.abs(s.h));
  }
  assert.ok(moved > 0.2, `the surface rises and falls (${moved.toFixed(2)} m)`);
  SEA.t = 0;
});

test('every other map keeps its old water: flat (or the open ocean\'s own swell), and the old crash', () => {
  for (const id of ['triad', 'frost', 'ocean'] as const) {
    applyMapData(id);
    assert.ok(!jadeSea(), id);
    SEA.t = 12.3;
    buildSea(14, 10);
    // the Jade waves never reach another map's sea
    assert.equal(seaHeight(1e6, 1e6), 0, id);
    const s = groundSurface(1e6, 1e6);
    assert.equal(s.kind, 'water', id);
    assert.equal(s.h, 0, `${id}: the sea is flat at 0 for the wheels`);
    // the open ocean keeps its own four-wave swell, nobody else has one
    assert.equal(seaMoves(), id === 'ocean', id);
    // the jet still goes into the sea the old way: crashed on the spot, no sinking, nothing moves after
    const f = new FlightModel(SPECS.F15EX);
    f.setAirborne(new THREE.Vector3(1e6, 120, 1e6), 90, 200, -30);
    for (let i = 0; i < 600 && !f.crashed; i++) f.step(1 / 120, neutralControls());
    assert.ok(f.crashed, id);
    assert.equal(f.crashCause, 'IMPACTED THE SEA', id);
    assert.equal(f.water, null, `${id}: no water impact`);
    const at = f.pos.clone();
    for (let i = 0; i < 240; i++) f.step(1 / 120, neutralControls());
    assert.ok(f.pos.equals(at), `${id}: the wreck stays where it hit`);
  }
  // (the open ocean's swell itself is untouched)
  assert.equal(WAVE_TABLE.length, 4);
  applyMapData('ocean');
  assert.ok(Math.abs(waveHeight(0, 0, 0) - WAVE_TABLE.reduce((h, s) => h + s.amp * Math.sin(s.ph), 0)) < 1e-9);
  SEA.t = 0;
  applyMapData('jade');
});
