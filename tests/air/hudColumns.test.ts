// The cockpit HUD's text (src/ui/hud/hudColumns.ts, HudPainter.drawCockpit): in a hard pull the head sinks, less of
// the glass shows below the nose, and the weapon lines used to slide up over the G, the angle of attack and the speed
// box. Here the real HUD is drawn in Node on a canvas that only writes down what it is asked to draw, through the
// real camera and head motion: every jet with a HUD, 1 to 9 G, three window sizes, with and without a target.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Aircraft } from '../../src/aircraft/aircraft';
import { AIRCRAFT_TYPES, type AircraftType } from '../../src/aircraft/specs';
import { COCKPIT_LAYOUTS } from '../../src/aircraft/models/cockpitLayouts';
import { CameraRig } from '../../src/render/cameraRig';
import { HudPainter } from '../../src/ui/hud/hudDraw';
import { COMEBACK, DropHold, cueHeight, placeColumns, type HudColumn } from '../../src/ui/hud/hudColumns';
import { DEG, G0 } from '../../src/core/constants';

interface Drawn { s: string; x0: number; x1: number; y0: number; y1: number; y: number }

/** a canvas context that keeps the texts, the boxes and the clip outline (all in the HUD's own axes) and the turn */
function recorder() {
  const r = { texts: [] as Drawn[], rects: [] as Drawn[], clip: [] as number[], turn: 0 };
  let path: number[] = [];
  let depth = 0;
  const own: Record<string, unknown> = {
    font: '', textAlign: 'left',
    save: () => void depth++,
    restore: () => void depth--,
    beginPath: () => void (path = []),
    moveTo: (x: number, y: number) => void path.push(x, y),
    lineTo: (x: number, y: number) => void path.push(x, y),
    clip: () => void (r.clip = path.slice()),
    rotate: (a: number) => void (depth === 1 && (r.turn = a)),
    strokeRect: (x: number, y: number, w: number, h: number) => void (h === 20 && r.rects.push({ s: 'box', x0: x, x1: x + w, y0: y, y1: y + h, y: y + h / 2 })),
    fillText: (s: string, x: number, y: number) => {
      if (depth !== 1) return; // (the pitch ladder's numbers are drawn in their own axes)
      const size = Number(/(\d+)px/.exec(String(own.font))![1]);
      const w = s.length * size * 0.54; // Share Tech Mono's advance
      const x0 = own.textAlign === 'right' ? x - w : own.textAlign === 'center' ? x - w / 2 : x;
      // capitals and figures: about 0.7 of the size high
      r.texts.push({ s, x0, x1: x0 + w, y0: y - size * 0.36, y1: y + size * 0.36, y });
    },
  };
  const ctx = new Proxy(own, { get: (t, k) => (k in t ? t[k as string] : () => undefined), set: (t, k, v) => ((t[k as string] = v), true) });
  return { r, ctx: ctx as unknown as CanvasRenderingContext2D };
}

const JETS = AIRCRAFT_TYPES.filter((t) => COCKPIT_LAYOUTS[t].hud.style !== 'none');

/** the HUD as drawn after two seconds at `nz` G in a 75 degree bank (at 9 G with the G limiter off: one more line) */
function fly(type: AircraftType, nz: number, w: number, h: number, locked: boolean) {
  const p = new Aircraft(type, 'blue', 'TEST');
  const t = new Aircraft('SU35', 'red', 'BANDIT');
  const fm = p.fm;
  const bank = nz > 1.01 ? 75 : 0;
  fm.pos.set(0, 1200, 0);
  fm.quat.setFromEuler(new THREE.Euler(0, 0, -bank * DEG));
  fm.fwd.set(0, 0, -1).applyQuaternion(fm.quat);
  fm.right.set(1, 0, 0).applyQuaternion(fm.quat);
  fm.up.set(0, 1, 0).applyQuaternion(fm.quat);
  Object.assign(fm, { bank, nz, agl: 900, onGround: false, alpha: nz * 2 * DEG, mach: 0.85, cas: 230 });
  fm.vel.copy(fm.fwd).multiplyScalar(260);
  fm.accel.copy(fm.up).multiplyScalar(nz * G0);
  fm.accel.y -= G0;
  t.fm.pos.set(0, 1200, -9000);
  if (locked) Object.defineProperty(p, 'lockedTarget', { value: t });
  const cam = new THREE.PerspectiveCamera(70, w / h, 0.5, 1e5);
  const rig = new CameraRig(cam);
  rig.setMode('cockpit');
  const eye = fm.pos.clone().addScaledVector(fm.up, 1.2).addScaledVector(fm.fwd, 4);
  for (let i = 0; i < 240; i++) rig.update(1 / 120, p, eye);
  cam.updateMatrixWorld();
  const { r, ctx } = recorder();
  const hud = new HudPainter({} as HTMLCanvasElement, ctx);
  hud.w = w;
  hud.h = h;
  const nav = { current: { num: 1, short: 'NTTA', x: 3000, z: -9000, elev: 0 }, bearingTo: () => 20, rangeTo: () => 15000, fuelPlan: () => ({ ttgSec: 70, belowBingo: false }), ils: () => null };
  const g = { player: p, renderer: { camera: cam }, cockpitView: { active: { layout: COCKPIT_LAYOUTS[type] } }, eyeWorld: () => eye.clone(), avionics: { nav }, gOverride: nz >= 9, sim: {} };
  hud.drawCockpit(g as never);
  return { r, cam, fm, hud };
}

const hit = (a: Drawn, b: Drawn) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
/** the column text: everything but the heading tape's figures and the target's bearing */
const columns = (r: ReturnType<typeof recorder>['r']) => r.texts.filter((t) => !/^\d\d$/.test(t.s) && !/°$/.test(t.s) && !/^(SHOOT|MIN RNG|IN RNG)$/.test(t.s));

test('every jet, 1 to 9 G, three windows, with and without a target: no HUD text over other text or the boxes', () => {
  for (const type of JETS)
    for (const [w, h] of [[1920, 1080], [1440, 900], [1280, 720]])
      for (const locked of [false, true])
        for (let nz = 1; nz <= 9; nz++) {
          const { r } = fly(type, nz, w, h, locked);
          const at = `${type} ${w}x${h} ${nz} G${locked ? ' locked' : ''}`;
          const col = columns(r);
          assert.equal(r.rects.length, 2, `${at}: the speed and altitude boxes`);
          for (let i = 0; i < col.length; i++) {
            for (let j = i + 1; j < col.length; j++) assert.ok(!hit(col[i], col[j]), `${at}: "${col[i].s}" over "${col[j].s}"`);
            // (the figures of the two boxes are inside them)
            if (col[i].y !== r.rects[0].y) for (const b of r.rects) assert.ok(!hit(col[i], b), `${at}: "${col[i].s}" over a box`);
            // the launch zone scale (its ticks start 14 px in from the altitude box's figures) has the edge to itself
            if (locked && col[i].y !== r.rects[0].y) assert.ok(col[i].x1 < r.rects[1].x1 - 2 - 14, `${at}: "${col[i].s}" over the launch zone scale`);
          }
        }
});

test('speed, altitude and G are always there, and on the glass from top to bottom', () => {
  for (const type of JETS)
    for (const [w, h] of [[1920, 1080], [1440, 900], [1280, 720]])
      for (let nz = 1; nz <= 9; nz++) {
        const { r } = fly(type, nz, w, h, true);
        const at = `${type} ${w}x${h} ${nz} G`;
        const ys = r.clip.filter((_, i) => i % 2 === 1);
        const top = Math.min(...ys), bot = Math.max(...ys);
        const g = r.texts.find((t) => t.s === `G ${nz.toFixed(1)}`);
        assert.ok(g, `${at}: no G`);
        for (const t of [...columns(r), ...r.rects]) assert.ok(t.y0 >= top && t.y1 <= bot, `${at}: "${t.s}" off the glass (${t.y0.toFixed(0)}..${t.y1.toFixed(0)}, glass ${top.toFixed(0)}..${bot.toFixed(0)})`);
      }
});

test('level flight: every line is there, where it always was', () => {
  const { r } = fly('F15EX', 1, 1440, 900, false);
  const s = r.texts.map((t) => t.s);
  for (const want of ['M 0.85', 'G 1.0', 'α 2.0', 'TWS', 'ARM', '1 NTTA']) assert.ok(s.includes(want), `${want} missing from ${s.join(' | ')}`);
  const y = (k: string) => r.texts.find((t) => t.s === k)!.y;
  assert.ok(Math.abs(y('G 1.0') - y('M 0.85') - 16) < 1e-6 && Math.abs(y('α 2.0') - y('G 1.0') - 16) < 1e-6);
});

test('the HUD leans with its glass when the head tilts, and conformal symbols stay on the world', () => {
  const { r, cam, fm, hud } = fly('F15EX', 6, 1440, 900, false);
  assert.ok(Math.abs(r.turn) > 5 * DEG, `the head tilts in a 75 degree bank (${(r.turn / DEG).toFixed(1)})`);
  // the glass's foot is level in the HUD's axes
  const c = r.clip;
  assert.ok(Math.abs(c[1] - c[3]) < 1.5, `the foot of the glass: ${c[1].toFixed(1)} and ${c[3].toFixed(1)}`);
  // a point projected in the HUD's axes, turned back by the canvas, is the point on screen
  const dir = fm.fwd.clone().addScaledVector(fm.up, -0.05).addScaledVector(fm.right, 0.08).normalize();
  const bore = hud.projectDir(cam, fm.fwd), on = hud.projectDir(cam, dir);
  const h = hud as unknown as { frame: unknown };
  assert.equal(h.frame, null, 'the HUD axes are put away after drawing');
  h.frame = { x: bore.x, y: bore.y, cos: Math.cos(r.turn), sin: Math.sin(r.turn) };
  const q = hud.projectDir(cam, dir);
  h.frame = null;
  const x = bore.x + (q.x - bore.x) * Math.cos(r.turn) - (q.y - bore.y) * Math.sin(r.turn);
  const y = bore.y + (q.x - bore.x) * Math.sin(r.turn) + (q.y - bore.y) * Math.cos(r.turn);
  assert.ok(Math.hypot(x - on.x, y - on.y) < 1e-6);
});

test('placeColumns: moves up first, then leaves out the least needed, and does not flicker', () => {
  const L = (s: string, keep: number) => ({ s, color: '', size: 12, keep });
  const left: HudColumn = { upper: [{ ...L('M', 3), dy: 22 }, { ...L('G', 7), dy: 38 }, { ...L('A', 4), dy: 54 }], lower: [L('WPN', 5), L('TWS', 2), L('ARM', 1)] };
  const right: HudColumn = { upper: [], lower: [] };
  const names = (p: ReturnType<typeof placeColumns>) => p.left.map((l) => l.line.s).join(' ');
  const roomy = placeColumns(100, 20, 300, left, right);
  assert.equal(roomy.boxY, 100);
  assert.deepEqual(roomy.left.map((l) => l.y), [122, 138, 154, 266, 281, 296]);
  const tight = placeColumns(100, 20, 170, left, right);
  assert.ok(tight.boxY < 100 && tight.boxY >= 20);
  assert.equal(names(tight), 'M G A WPN TWS ARM');
  assert.equal(names(placeColumns(100, 60, 130, left, right)), 'G A WPN');
  assert.equal(names(placeColumns(100, 60, 102, left, right)), 'G WPN');
  assert.equal(names(placeColumns(100, 60, 95, left, right)), 'G');
  // exactly enough room for everything, and one px less
  const need = 54 + 14 + 30 + 4;
  assert.equal(placeColumns(100, 100, 100 + need, left, right).dropped[0], 0);
  assert.equal(placeColumns(100, 100, 99 + need, left, right).dropped[0], 1);
  // buffet: the room comes and goes five times a second for 4 s; the line goes once, and comes back once it is over
  const hold = new DropHold();
  let changes = 0, last = 0;
  for (let t = 0; t < 6000; t += 5) {
    const k = hold.step(t < 4000 && Math.sin((t / 1000) * 2 * Math.PI * 5) > 0 ? 1 : 0, t);
    if (k !== last) changes++;
    last = k;
  }
  assert.equal(changes, 2);
  assert.equal(last, 0);
  assert.ok(COMEBACK > 200);
});

test('SHOOT and the range cues stay on the glass: under the nose, or above it when the glass ends', () => {
  assert.equal(cueHeight(400, 70, 600), 470);
  assert.equal(cueHeight(400, 70, 450), 440);
  assert.equal(cueHeight(400, 70, 420), 366);
});
