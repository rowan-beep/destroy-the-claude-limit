// The cockpit HUD's horizon line and pitch ladder (src/ui/hud/ladder.ts, HudPainter.drawCockpit): centred on the jet's path
// through the air, they went off the glass in a hard turn. Here the real HUD is drawn in Node on a canvas that only writes
// down its lines, through the real camera and head motion, in level flight, turns, climbs and dives.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Aircraft } from '../../src/aircraft/aircraft';
import { AIRCRAFT_TYPES, type AircraftType } from '../../src/aircraft/specs';
import { COCKPIT_LAYOUTS } from '../../src/aircraft/models/cockpitLayouts';
import { CameraRig } from '../../src/render/cameraRig';
import { HudPainter } from '../../src/ui/hud/hudDraw';
import { RUNG_HALF, ladderAnchor, reach } from '../../src/ui/hud/ladder';
import { DEG, G0 } from '../../src/core/constants';

type Line = { a: number[]; b: number[]; dash: boolean };
type Group = { lines: Line[]; text: string };

/** a canvas that keeps the glass's outline and, for each rung (drawn in its own turned axes), its lines on screen */
function recorder() {
  const r = { clip: [] as number[], groups: [] as Group[] };
  let m = [1, 0, 0, 1, 0, 0];
  const stack: number[][] = [];
  let path: number[][] = [], dash = false, cur: Group | null = null, clipDepth = 0;
  const at = (x: number, y: number) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const own: Record<string, unknown> = {
    font: '',
    save: () => void stack.push(m.slice()),
    restore: () => ((m = stack.pop()!), stack.length <= clipDepth && (cur = null)),
    translate: (x: number, y: number) => void ([m[4], m[5]] = at(x, y)),
    rotate: (a: number) => {
      const c = Math.cos(a), s = Math.sin(a);
      m = [m[0] * c + m[2] * s, m[1] * c + m[3] * s, m[2] * c - m[0] * s, m[3] * c - m[1] * s, m[4], m[5]];
      if (r.clip.length && stack.length > clipDepth) r.groups.push((cur = { lines: [], text: '' }));
    },
    setLineDash: (d: number[]) => void (dash = d.length > 0),
    beginPath: () => void (path = []),
    moveTo: (x: number, y: number) => void path.push(at(x, y)),
    lineTo: (x: number, y: number) => void path.push(at(x, y)),
    clip: () => void ((r.clip = path.flat()), (clipDepth = stack.length)),
    stroke: () => void (cur && path.length === 2 && cur.lines.push({ a: path[0], b: path[1], dash })),
    fillText: (s: string) => void (cur && (cur.text = s)),
  };
  const ctx = new Proxy(own, { get: (t, k) => (k in t ? t[k as string] : () => undefined), set: (t, k, v) => ((t[k as string] = v), true) });
  return { r, ctx: ctx as unknown as CanvasRenderingContext2D };
}

const JETS = AIRCRAFT_TYPES.filter((t) => COCKPIT_LAYOUTS[t].hud.style !== 'none');

/** two seconds at this bank, pitch, G and angle of attack (degrees), then the HUD's lines */
function fly(type: AircraftType, bank: number, pitch: number, nz: number, alpha: number, w = 1440, h = 900) {
  const p = new Aircraft(type, 'blue', 'TEST');
  const fm = p.fm;
  fm.pos.set(0, 3000, 0);
  fm.quat.setFromEuler(new THREE.Euler(pitch * DEG, 0.5, -bank * DEG, 'YXZ'));
  fm.fwd.set(0, 0, -1).applyQuaternion(fm.quat);
  fm.right.set(1, 0, 0).applyQuaternion(fm.quat);
  fm.up.set(0, 1, 0).applyQuaternion(fm.quat);
  Object.assign(fm, { bank, pitchAngle: pitch, nz, agl: 2500, onGround: false, alpha: alpha * DEG, mach: 0.8, cas: 220 });
  fm.vel.copy(fm.fwd).multiplyScalar(Math.cos(alpha * DEG)).addScaledVector(fm.up, -Math.sin(alpha * DEG)).multiplyScalar(250);
  fm.accel.copy(fm.up).multiplyScalar(nz * G0);
  fm.accel.y -= G0;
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
  hud.drawCockpit({ player: p, renderer: { camera: cam }, cockpitView: { active: { layout: COCKPIT_LAYOUTS[type] } }, eyeWorld: () => eye.clone(), avionics: null, gOverride: false, sim: {} } as never);
  /** the angle above the horizon of a point on screen (degrees) */
  const pitchAt = ([x, y]: number[]) => Math.asin(new THREE.Vector3((x / w) * 2 - 1, 1 - (y / h) * 2, 0.5).unproject(cam).sub(cam.position).normalize().y) / DEG;
  // (the recorder keeps every turned group: the rungs have their figure, the horizon and the ghost have none)
  const rungs = r.groups.filter((g) => /^\d+$/.test(g.text) && g.lines.length === 4);
  const level = r.groups.filter((g) => !g.text && g.lines.length === 2);
  return { clip: r.clip, rungs, horizon: level.find((g) => !g.lines[0].dash), ghost: level.find((g) => g.lines[0].dash), pitchAt };
}

/** px of a line inside the (convex) glass */
function inside(l: Line, q: number[]): number {
  let t0 = 0, t1 = 1;
  const n = q.length / 2;
  let area = 0;
  for (let i = 0; i < n; i++) area += q[i * 2] * q[((i + 1) % n) * 2 + 1] - q[((i + 1) % n) * 2] * q[i * 2 + 1];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, ex = q[j * 2] - q[i * 2], ey = q[j * 2 + 1] - q[i * 2 + 1];
    const side = (p: number[]) => (ex * (p[1] - q[i * 2 + 1]) - ey * (p[0] - q[i * 2])) * Math.sign(area);
    const a = side(l.a), b = side(l.b);
    if (a < 0 && b < 0) return 0;
    if (a < 0) t0 = Math.max(t0, a / (a - b));
    else if (b < 0) t1 = Math.min(t1, a / (a - b));
  }
  return Math.max(0, t1 - t0) * Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1]);
}
const shown = (g: Group | undefined, q: number[]) => (g ? g.lines.reduce((s, l) => s + inside(l, q), 0) : 0);

// bank, pitch, G, angle of attack: level, and turns from gentle to as hard as the jets go
const TURNS = [[0, 0, 1, 3], [30, 2, 1.2, 3.5], [45, 0, 1.4, 4], [60, 2, 2, 5], [70, 0, 3, 7], [75, 2, 4, 9], [80, 0, 6, 13], [80, 3, 8, 17], [85, -3, 9, 20]];

test('in every turn, left and right, the horizon line and the ladder are on the glass', () => {
  for (const type of JETS)
    for (const [w, h] of [[1920, 1080], [1440, 900], [1280, 720]])
      for (const [b, pitch, nz, al] of TURNS)
        for (const bank of [b, -b]) {
          const { clip, rungs, horizon, ghost } = fly(type, bank, pitch, nz, al, w, h);
          const at = `${type} ${w}x${h} bank ${bank} ${nz} G`;
          assert.ok(shown(horizon, clip) > 40 || shown(ghost, clip) > 40, `${at}: horizon ${shown(horizon, clip).toFixed(0)} px, ghost ${shown(ghost, clip).toFixed(0)} px`);
          // at least one rung with most of both its halves showing
          const best = Math.max(...rungs.map((g) => Math.min(inside(g.lines[0], clip), inside(g.lines[1], clip))));
          assert.ok(best > 22, `${at}: the best rung shows ${best.toFixed(0)} px of a half`);
        }
});

test('wherever it slides, the ladder tells the truth: the horizon on the horizon, each rung on its own angle', () => {
  for (const type of JETS)
    for (const [b, pitch, nz, al] of [...TURNS, [20, 40, 2, 5], [-60, -35, 3, 8]])
      for (const bank of [b, -b]) {
        const { clip, rungs, horizon, pitchAt } = fly(type, bank, pitch, nz, al);
        const mid = (g: Group) => [(g.lines[0].b[0] + g.lines[1].a[0]) / 2, (g.lines[0].b[1] + g.lines[1].a[1]) / 2];
        // (drawn up to 30 degrees away from the nose)
        if (Math.abs(pitch) <= 30) assert.ok(horizon, `${type} bank ${bank} pitch ${pitch}`);
        if (horizon) assert.ok(Math.abs(pitchAt(mid(horizon))) < 0.05, `${type} bank ${bank}: the horizon at ${pitchAt(mid(horizon)).toFixed(2)}`);
        for (const g of rungs) if (shown(g, clip) > 0) assert.ok(Math.abs(Math.abs(pitchAt(mid(g))) - Number(g.text)) < 0.05, `${type} bank ${bank}: ${g.text} at ${pitchAt(mid(g)).toFixed(2)}`);
      }
});

test('the ghost horizon: only with the horizon off the glass, at the edge it is beyond', () => {
  for (const type of JETS)
    for (const pitch of [-60, -30, -20, -2, 0, 2, 20, 30, 60, 80]) {
      const { clip, horizon, ghost, pitchAt } = fly(type, 0, pitch, 1, 3);
      const at = `${type} pitch ${pitch}`;
      if (Math.abs(pitch) >= 30) assert.ok(ghost, `${at}: none`);
      if (Math.abs(pitch) <= 2) assert.ok(!ghost && shown(horizon, clip) > 40, `${at}: the line itself`);
      if (ghost) {
        assert.equal(shown(horizon, clip), 0, `${at}: both`);
        // nose up: at the foot of the glass, between the nose and the horizon
        const g = pitchAt(ghost.lines[0].b);
        assert.ok(pitch > 0 ? g > 0 && g < pitch : g < 0 && g > pitch, `${at}: at ${g.toFixed(1)}`);
      }
    }
});

test('where the ladder stands on the glass', () => {
  const box = [0, 0, 240, 0, 240, 200, 0, 200];
  // level, the marker near the middle: on it, as it was
  assert.equal(ladderAnchor(130, 150, 0, box).x, 130);
  // a steep bank: a rung stands upright and needs its length up and down
  assert.ok(Math.abs(ladderAnchor(120, 260, Math.PI / 2, box).y - (200 - RUNG_HALF)) < 1e-9);
  assert.ok(Math.abs(ladderAnchor(120, -60, Math.PI / 2, box).y - RUNG_HALF) < 1e-9);
  // too small a glass: the middle
  assert.ok(Math.abs(ladderAnchor(5, 90, 0, [0, 0, 100, 0, 100, 200, 0, 200]).x - 50) < 1e-9);
  const sq = [0, 0, 100, 0, 100, 100, 0, 100];
  assert.equal(reach(50, 50, 0, 1, sq), 50);
  assert.ok(Math.abs(reach(50, 50, Math.SQRT1_2, Math.SQRT1_2, sq) - 50 * Math.SQRT2) < 1e-9);
});

test('rolling into and out of a turn, the ladder never jumps', () => {
  // the bank, G and angle of attack of a roll from level to 85 degrees at 9 G in small steps
  let last: number[] | null = null;
  for (let k = 0; k <= 170; k++) {
    const f = k / 170;
    const { horizon } = fly('F15EX', 85 * f, 1, 1 + 8 * f, 3 + 17 * f);
    const m = [(horizon!.lines[0].b[0] + horizon!.lines[1].a[0]) / 2, (horizon!.lines[0].b[1] + horizon!.lines[1].a[1]) / 2];
    if (last) assert.ok(Math.hypot(m[0] - last[0], m[1] - last[1]) < 6, `at ${(85 * f).toFixed(1)} degrees: ${Math.hypot(m[0] - last[0], m[1] - last[1]).toFixed(1)} px`);
    last = m;
  }
});
