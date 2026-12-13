// Canvas HUD symbology. Everything is computed from true 3D directions
// projected through the live camera, so the HUD is conformal (collimated)
// in the cockpit at any FOV and remains correct while looking around.

import { GHOST_GAP, ladderAnchor, reach } from './ladder';
import { MISSILES, weaponCode, weaponShort, isBomb } from '../../weapons/weaponSpecs';
import * as THREE from 'three';
import { ROUND_LIFE } from '../../weapons/gun';
import type { Game } from '../../game/game';
import { BELOW_RIM, Blanking, Box, COMEBACK_PX, COMEBACK_RAD, Rim, SCREEN_GAP, belowRim, boxTouches, cockpitRim, textBox } from './helmet';
import type { Aircraft } from '../../aircraft/aircraft';
import { DEG, NM, FT, KT } from '../../core/constants';
import { clamp, dirFromHeadingPitch, wrap360, bearingXZ } from '../../core/math';
import { gunSolution, gunLine, gunTrackerShows, GUN_TRACKER_RANGE } from '../../weapons/gunnery';
import { AIRFIELDS, toRunwayLocal } from '../../world/islands';
import { ONSPEED_AOA, fmtTtg, missionObjective } from '../../avionics/nav';
import { hostile, RULES } from '../../game/rules';
import { nearestCarrier } from '../../world/carriers';
import { DropHold, HudColumn, HudLine, cueHeight, placeColumns } from './hudColumns';
import { sleighReadout } from './sleighHud';

const GREEN = '#6cff9a';
const GREEN_DIM = 'rgba(108,255,154,0.55)';
const RED = '#ff5a48';
const AMBER = '#ffc94a';
const WHITE = '#f0f6ff';

/** px at the glass's right edge, under the altitude box, kept for the launch zone scale while it shows */
const ZONE_GUTTER = 18;

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();

export interface ScreenPt {
  x: number;
  y: number;
  front: boolean;
  on: boolean;
}

export class HudPainter {
  w = 1;
  h = 1;
  private losCache = new Map<number, { t: number; ok: boolean }>();
  /** while the cockpit HUD is drawn: the jet's own axes on screen (turned round the nose), which project() answers in */
  private frame: { x: number; y: number; cos: number; sin: number } | null = null;
  /** the HUD lines left out for want of glass, left and right, kept steady */
  private drops = [new DropHold(), new DropHold()];

  constructor(
    readonly canvas: HTMLCanvasElement,
    readonly ctx: CanvasRenderingContext2D,
  ) {}

  resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth, h = window.innerHeight;
    if (this.canvas.width !== Math.floor(w * dpr) || this.canvas.height !== Math.floor(h * dpr)) {
      this.canvas.width = Math.floor(w * dpr);
      this.canvas.height = Math.floor(h * dpr);
    }
    this.w = w;
    this.h = h;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  project(cam: THREE.PerspectiveCamera, p: THREE.Vector3): ScreenPt {
    _v.copy(p).project(cam);
    // points behind the camera have z > 1 after projection
    _v2.copy(p).applyMatrix4(cam.matrixWorldInverse);
    const front = _v2.z < 0;
    const x = (_v.x * 0.5 + 0.5) * this.w;
    const y = (-_v.y * 0.5 + 0.5) * this.h;
    const on = front && x >= 0 && x <= this.w && y >= 0 && y <= this.h;
    const f = this.frame;
    if (f) return { x: f.x + (x - f.x) * f.cos + (y - f.y) * f.sin, y: f.y - (x - f.x) * f.sin + (y - f.y) * f.cos, front, on };
    return { x, y, front, on };
  }

  projectDir(cam: THREE.PerspectiveCamera, dir: THREE.Vector3): ScreenPt {
    const p = _v2.copy(cam.position).addScaledVector(dir, 10000);
    return this.project(cam, p.clone());
  }

  pxPerRad(cam: THREE.PerspectiveCamera): number {
    return this.h / 2 / Math.tan((cam.fov * DEG) / 2);
  }

  clear(): void {
    this.ctx.clearRect(0, 0, this.w, this.h);
  }

  // -------------------------------------------------------------------------
  // helpers
  // -------------------------------------------------------------------------

  private text(s: string, x: number, y: number, color = GREEN, size = 13, align: CanvasTextAlign = 'left', bold = false): void {
    const c = this.ctx;
    c.font = `${bold ? 'bold ' : ''}${size}px 'Share Tech Mono', Consolas, monospace`;
    c.textAlign = align;
    c.textBaseline = 'middle';
    c.fillStyle = color;
    c.fillText(s, x, y);
  }

  private line(x1: number, y1: number, x2: number, y2: number): void {
    const c = this.ctx;
    c.beginPath();
    c.moveTo(x1, y1);
    c.lineTo(x2, y2);
    c.stroke();
  }

  private circle(x: number, y: number, r: number): void {
    const c = this.ctx;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.stroke();
  }

  private fpm(x: number, y: number, r = 7): void {
    this.circle(x, y, r);
    this.line(x - r - 9, y, x - r, y);
    this.line(x + r, y, x + r + 9, y);
    this.line(x, y - r, x, y - r - 6);
  }

  private diamond(x: number, y: number, r: number): void {
    const c = this.ctx;
    c.beginPath();
    c.moveTo(x, y - r);
    c.lineTo(x + r, y);
    c.lineTo(x, y + r);
    c.lineTo(x - r, y);
    c.closePath();
    c.stroke();
  }

  /** Arrow at the screen edge pointing toward an off-screen point. */
  private edgeArrow(cx: number, cy: number, pt: ScreenPt, color: string, label: string, radius: number): void {
    let dx = pt.x - cx, dy = pt.y - cy;
    if (!pt.front) {
      dx = -dx;
      dy = -dy;
    }
    const a = Math.atan2(dy, dx);
    const x = cx + Math.cos(a) * radius, y = cy + Math.sin(a) * radius;
    const c = this.ctx;
    c.save();
    c.translate(x, y);
    c.rotate(a);
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(12, 0);
    c.lineTo(-6, -7);
    c.lineTo(-6, 7);
    c.closePath();
    c.fill();
    c.restore();
    if (label) this.text(label, x - Math.cos(a) * 22, y - Math.sin(a) * 16, color, 11, 'center');
  }

  // -------------------------------------------------------------------------
  // Where to go next
  // -------------------------------------------------------------------------

  /**
   * When the mission has an objective: off screen, a big arrow round the
   * middle points the way, with its name, distance and which way to turn;
   * once it is in view, a bobbing marker sits right on it.
   */
  objectiveGuide(g: Game, p: Aircraft, cam: THREE.PerspectiveCamera): void {
    const o = missionObjective();
    if (!o) return;
    const c = this.ctx;
    const fm = p.fm;
    const t = performance.now();
    const gy = o.y ?? Math.max(0, g.sim.grid.height(o.x, o.z)) + 30;
    const pt = this.project(cam, _v3.set(o.x, gy, o.z));
    const nm = Math.hypot(o.x - fm.pos.x, o.z - fm.pos.z) / NM;
    const rel = ((bearingXZ(fm.pos.x, fm.pos.z, o.x, o.z) - fm.heading + 540) % 360) - 180;
    const pulse = 0.75 + 0.25 * Math.sin(t / 220);
    const col = (a: number) => `rgba(79,216,255,${a.toFixed(2)})`;
    const label = `${o.name}  ${nm < 10 ? nm.toFixed(1) : Math.round(nm)} NM`;
    const cx = this.w / 2, cy = this.h / 2;
    const margin = 80;
    c.save();
    c.shadowColor = 'rgba(0,0,0,0.85)';
    c.shadowBlur = 4;
    c.strokeStyle = 'rgba(0,18,28,0.8)';
    c.lineWidth = 2;
    if (pt.front && pt.x > margin && pt.x < this.w - margin && pt.y > margin && pt.y < this.h - margin) {
      // in view: a ring on the spot and a pin bobbing above it
      c.strokeStyle = col(0.85);
      this.circle(pt.x, pt.y, 10);
      const y = pt.y - 26 + Math.sin(t / 300) * 4;
      c.fillStyle = col(0.9 * pulse);
      c.strokeStyle = 'rgba(0,18,28,0.8)';
      c.beginPath();
      c.moveTo(pt.x, y + 14);
      c.lineTo(pt.x - 12, y - 6);
      c.lineTo(pt.x + 12, y - 6);
      c.closePath();
      c.fill();
      c.stroke();
      this.text(label, pt.x, y - 20, col(1), 14, 'center', true);
      this.text(o.hint ?? 'GO HERE', pt.x, y - 37, col(0.75), 11, 'center', true);
      c.restore();
      return;
    }
    // not in view: a compass arrow round the middle, from the jet's heading
    // (up = straight ahead, right = turn right, down = behind you)
    const r = rel * DEG;
    // (kept clear of the side panels and the message lines up top)
    const rx = Math.min(this.w * 0.2, 260), ry = this.h * 0.24;
    const ey = cy + this.h * 0.08;
    const x = cx + Math.sin(r) * rx, y = ey - Math.cos(r) * ry;
    const a = Math.atan2(-Math.cos(r) * ry, Math.sin(r) * rx);
    c.save();
    c.translate(x, y);
    c.rotate(a);
    c.fillStyle = col(0.92 * pulse);
    c.beginPath();
    c.moveTo(32, 0);
    c.lineTo(2, -22);
    c.lineTo(2, -8);
    c.lineTo(-24, -8);
    c.lineTo(-24, 8);
    c.lineTo(2, 8);
    c.lineTo(2, 22);
    c.closePath();
    c.fill();
    c.stroke();
    c.restore();
    const lx = x - Math.cos(a) * 80, ly = y - Math.sin(a) * 46;
    this.text(label, lx, ly - 8, col(1), 14, 'center', true);
    this.text(Math.abs(rel) < 12 ? (pt.front && pt.y > this.h - margin ? 'BELOW YOU · KEEP GOING' : 'STRAIGHT AHEAD') : `TURN ${rel > 0 ? 'RIGHT' : 'LEFT'} ${Math.round(Math.abs(rel))}°`, lx, ly + 9, col(0.8), 12, 'center', true);
    c.restore();
  }

  // -------------------------------------------------------------------------
  // Air-to-ground: target markers and the release countdown
  // -------------------------------------------------------------------------

  /**
   * Ground targets (primaries as diamonds, the designated one boxed) and,
   * just below the middle of the screen, the bombing computer's countdown:
   * time to the release point, RELEASE, then time to impact. Small, see-
   * through text with no background so the view stays clear.
   */
  strikeCues(g: Game, p: Aircraft, cam: THREE.PerspectiveCamera): void {
    const sim = g.sim;
    if (!sim.ground.length) return;
    const c = this.ctx;
    const cue = g.bombComputer.cue;
    const des = p.groundTarget && p.groundTarget.alive ? p.groundTarget : null;
    c.lineWidth = 1.5;
    for (const u of sim.ground) {
      if (!u.alive && !u.primary) continue;
      const d = u.pos.distanceTo(p.fm.pos);
      if (d > 45 * NM) continue;
      if (u !== des && !u.primary && d > 8 * NM) continue;
      const sp = this.project(cam, u.aimPoint(_v));
      if (!sp.on) continue;
      if (!u.alive) {
        // destroyed primary: a dim cross
        c.strokeStyle = GREEN_DIM;
        this.line(sp.x - 5, sp.y - 5, sp.x + 5, sp.y + 5);
        this.line(sp.x - 5, sp.y + 5, sp.x + 5, sp.y - 5);
        continue;
      }
      if (u === des) {
        // target designator box
        const r = 11;
        c.strokeStyle = WHITE;
        c.lineWidth = 2;
        c.strokeRect(sp.x - r, sp.y - r, r * 2, r * 2);
        c.lineWidth = 1.5;
        this.line(sp.x, sp.y - r - 6, sp.x, sp.y - r);
        this.line(sp.x, sp.y + r, sp.x, sp.y + r + 6);
        this.line(sp.x - r - 6, sp.y, sp.x - r, sp.y);
        this.line(sp.x + r, sp.y, sp.x + r + 6, sp.y);
        this.text(`${u.label}  ${(d / NM).toFixed(1)}`, sp.x + r + 8, sp.y - r - 4, WHITE, 11);
      } else {
        c.strokeStyle = u.primary ? AMBER : GREEN_DIM;
        this.diamond(sp.x, sp.y, u.primary ? 6 : 4);
        if (u.primary && d < 20 * NM) this.text(u.def.name, sp.x + 9, sp.y - 8, 'rgba(255,201,74,0.7)', 10);
      }
    }
    const cx = this.w / 2, cy = this.h / 2;
    // designated target off screen: an arrow round the middle
    if (des && cue.state !== 'none') {
      const sp = this.project(cam, des.aimPoint(_v));
      if (!sp.on) this.edgeArrow(cx, cy, sp, 'rgba(240,246,255,0.75)', `TGT ${cue.rangeNm.toFixed(0)}`, Math.min(this.w, this.h) * 0.3);
    }

    // --- the countdown -----------------------------------------------------
    const y = cy + this.h * 0.2;
    const fall = cue.falling[0];
    const soft = (a: number) => `rgba(240,246,255,${a})`;
    const lines: [string, string, number, boolean][] = [];
    if (cue.state === 'wait') {
      lines.push([`RELEASE IN ${cue.trel < 10 ? cue.trel.toFixed(1) : Math.round(cue.trel)} S`, soft(0.82), 17, true]);
      lines.push([`${cue.rangeNm.toFixed(1)} NM · FALL ${Math.round(cue.tof)} S`, soft(0.55), 11, false]);
    } else if (cue.state === 'inRange') {
      const pulse = 0.65 + 0.35 * Math.abs(Math.sin(performance.now() / 180));
      lines.push(['RELEASE', `rgba(108,255,154,${pulse.toFixed(2)})`, 20, true]);
      lines.push([`IN RANGE · FALL ${Math.round(cue.tof)} S · [SPACE]`, 'rgba(108,255,154,0.6)', 11, false]);
    } else if (cue.state === 'turn') {
      const s = Math.round(cue.steer);
      lines.push([Math.abs(s) < 3 ? 'STEADY' : `TURN ${s > 0 ? 'RIGHT' : 'LEFT'} ${Math.abs(s)}°`, soft(0.7), 15, true]);
      lines.push([`TARGET ${cue.rangeNm.toFixed(1)} NM`, soft(0.5), 11, false]);
    } else if (cue.state === 'tooClose') {
      lines.push(['TOO CLOSE — GO AROUND', 'rgba(255,201,74,0.8)', 15, true]);
      lines.push(['CLIMB OR EXTEND, THEN COME BACK', 'rgba(255,201,74,0.5)', 11, false]);
    } else if (cue.state === 'noTarget') {
      lines.push(['NO TARGET · [R]', soft(0.5), 13, false]);
    }
    if (fall) {
      const n = cue.falling.length;
      lines.push([`${n > 1 ? `${n} BOMBS · ` : ''}IMPACT ${fall.t < 10 ? fall.t.toFixed(1) : Math.round(fall.t)} S`, 'rgba(255,201,74,0.85)', 15, true]);
    }
    let yy = y;
    for (const [t, col, size, bold] of lines) {
      this.text(t, cx, yy, col, size, 'center', bold);
      yy += size + 5;
    }
    // progress to the release point: a thin bar that fills as it counts down
    if (cue.state === 'wait' && cue.trelStart > 0) {
      const bw = 150;
      const f = clamp(1 - cue.trel / cue.trelStart, 0, 1);
      c.strokeStyle = soft(0.35);
      c.lineWidth = 1;
      c.strokeRect(cx - bw / 2, y - 18, bw, 4);
      c.fillStyle = soft(0.7);
      c.fillRect(cx - bw / 2, y - 18, bw * f, 4);
    }
  }

  // -------------------------------------------------------------------------
  // Cockpit HUD
  // -------------------------------------------------------------------------

  drawCockpit(g: Game): void {
    // a jet without a head-up display (the X-15) flies on its panel instruments
    if (g.cockpitView.active?.layout.hud.style === 'none') return;
    this.frame = null;
    const p = g.player!;
    const cam = g.renderer.camera;
    const c = this.ctx;
    const fm = p.fm;
    const pxr = this.pxPerRad(cam);
    const bore = this.projectDir(cam, fm.fwd);
    if (!bore.front) return;
    // the glass as it shows on screen (for the carrier's ball, beside it)
    const onScreen = this.glassOutline(g, cam);
    // the head tilts against the jet in a turn, and the glass with it: the HUD is drawn in the jet's own axes,
    // turned round the nose, so its text and boxes lean with the glass (the conformal symbols land where they did)
    const side = this.projectDir(cam, _v3.copy(fm.fwd).addScaledVector(fm.right, 0.02).normalize());
    const tilt = Math.atan2(side.y - bore.y, side.x - bore.x);
    this.frame = { x: bore.x, y: bore.y, cos: Math.cos(tilt), sin: Math.sin(tilt) };
    let halfW = pxr * Math.tan(11.5 * DEG);
    let top = bore.y - pxr * Math.tan(6.5 * DEG);
    let bot = bore.y + pxr * Math.tan(14 * DEG);
    let left = bore.x - halfW, right = bore.x + halfW;
    const glass = this.glassOutline(g, cam);
    if (glass) {
      // the symbology fits inside the jet's own combiner glass (a slim or round HUD is narrower than the standard
      // one): the speed and altitude boxes, the tapes and the text stay on the glass, never past its edges
      const inner = this.glassInner(glass);
      left = Math.max(left, inner.l + 4);
      right = Math.min(right, inner.r - 4);
      top = Math.max(top, inner.t + 26);
      bot = Math.min(bot, inner.b - 6);
      halfW = Math.max(20, Math.min(halfW, bore.x - left, right - bore.x));
    }
    c.save();
    c.translate(bore.x, bore.y);
    c.rotate(tilt);
    c.translate(-bore.x, -bore.y);
    c.strokeStyle = GREEN;
    c.fillStyle = GREEN;
    c.lineWidth = 1.5;
    c.shadowColor = 'rgba(80,255,140,0.7)';
    c.shadowBlur = 4;
    // combiner glass hint
    // clip to the combiner glass of the 3D cockpit (projected corners), so the
    // symbology lives exactly on the glass whatever the head position
    c.beginPath();
    if (glass) {
      c.moveTo(glass[0], glass[1]);
      for (let i = 2; i < glass.length; i += 2) c.lineTo(glass[i], glass[i + 1]);
      c.closePath();
    } else c.rect(left - 10, top - 26, right - left + 20, bot - top + 36);
    c.clip();

    // waterline (boresight "W")
    const bx = bore.x, by = bore.y;
    c.beginPath();
    c.moveTo(bx - 18, by);
    c.lineTo(bx - 9, by);
    c.lineTo(bx - 4.5, by + 6);
    c.lineTo(bx, by);
    c.lineTo(bx + 4.5, by + 6);
    c.lineTo(bx + 9, by);
    c.lineTo(bx + 18, by);
    c.stroke();

    // flight path marker
    const V = fm.vel.length();
    const vdir = V > 5 ? fm.vel.clone().divideScalar(V) : fm.fwd.clone();
    const fp = this.projectDir(cam, vdir);
    const fpx = clamp(fp.x, left, right), fpy = clamp(fp.y, top, bot);
    this.fpm(fpx, fpy);

    // pitch ladder: slid along the horizon to stay on the glass in a hard turn (ladder.ts)
    const lad = this.ladderLine(cam, fm, bore, fpx, fpy, glass ?? [left, top, right, top, right, bot, left, bot]);
    const vHdg = lad.hdg;
    const pitchNow = fm.pitchAngle;
    const k0 = Math.ceil((pitchNow - 30) / 5) * 5;
    for (let k = k0; k <= pitchNow + 30 && k <= 90; k += 5) {
      if (k < -90) continue;
      const d = dirFromHeadingPitch(vHdg, k);
      const pt = this.projectDir(cam, d);
      if (!pt.front) continue;
      const pa = this.projectDir(cam, dirFromHeadingPitch(vHdg - 2, k));
      const pb = this.projectDir(cam, dirFromHeadingPitch(vHdg + 2, k));
      const ang = Math.atan2(pb.y - pa.y, pb.x - pa.x);
      c.save();
      c.translate(pt.x, pt.y);
      c.rotate(ang);
      if (k === 0) {
        c.setLineDash([]);
        this.line(-halfW * 1.2, 0, -26, 0);
        this.line(26, 0, halfW * 1.2, 0);
      } else {
        const len = 44, gap = 22;
        c.setLineDash(k < 0 ? [6, 4] : []);
        const tick = k > 0 ? 7 : -7;
        this.line(-gap - len, 0, -gap, 0);
        this.line(gap, 0, gap + len, 0);
        c.setLineDash([]);
        this.line(-gap - len, 0, -gap - len, tick);
        this.line(gap + len, 0, gap + len, tick);
        this.text(String(Math.abs(k)), -gap - len - 16, 0, GREEN, 11, 'center');
        this.text(String(Math.abs(k)), gap + len + 16, 0, GREEN, 11, 'center');
      }
      c.restore();
    }
    c.setLineDash([]);
    if (glass) this.ghostHorizon(cam, lad, fm.pitchAngle, glass);

    // heading tape
    const hdg = fm.heading;
    const tapeY = top - 12;
    const span = 30;
    for (let d = Math.floor((hdg - span) / 5) * 5; d <= hdg + span; d += 5) {
      const x = bx + ((d - hdg) / span) * halfW;
      const h5 = wrap360(d);
      const major = Math.round(h5) % 10 === 0;
      this.line(x, tapeY, x, tapeY + (major ? 7 : 4));
      if (major) this.text(String(Math.round(h5 / 10) % 36).padStart(2, '0'), x, tapeY - 8, GREEN, 11, 'center');
    }
    this.line(bx, tapeY + 9, bx - 4, tapeY + 15);
    this.line(bx, tapeY + 9, bx + 4, tapeY + 15);
    // steerpoint bearing caret on the tape
    const nav = g.avionics?.nav;
    if (nav) {
      let d = nav.bearingTo(fm.pos.x, fm.pos.z) - hdg;
      d = ((d + 540) % 360) - 180;
      const x = bx + (clamp(d, -span, span) / span) * halfW;
      c.beginPath();
      c.moveTo(x, tapeY - 1);
      c.lineTo(x - 4, tapeY - 7);
      c.lineTo(x + 4, tapeY - 7);
      c.closePath();
      if (Math.abs(d) <= span) c.fill();
      else c.stroke();
    }

    // speed & altitude boxes, and the two columns of text: moved up and thinned out when the glass runs short
    // below the nose (a hard pull), never over each other (hudColumns.ts)
    const alt = Math.round(fm.pos.y / FT);
    const altS = alt >= 1000 ? `${Math.floor(alt / 1000)},${String(alt % 1000).padStart(3, '0')}` : String(alt);
    const lines = this.weaponLines(p);
    const lcol: HudColumn = {
      upper: [
        { s: `M ${fm.mach.toFixed(2)}`, color: GREEN, size: 12, dy: 22, keep: 3 },
        { s: `G ${fm.nz.toFixed(1)}`, color: fm.nz > p.spec.gLimit - 0.3 ? AMBER : GREEN, size: 12, dy: 38, keep: 7 },
        { s: `α ${(fm.alpha / DEG).toFixed(1)}`, color: GREEN, size: 12, dy: 54, keep: 4 },
      ],
      lower: lines.left,
    };
    if (g.gOverride) lcol.upper.push({ s: p.spec.tvcDeg > 0 ? 'SMV · TVC' : 'G LIM OVRD', color: AMBER, size: 11, dy: 70, keep: 6 });
    const rcol: HudColumn = { upper: [], lower: lines.right };
    if (fm.agl < 5000 * FT) rcol.upper.push({ s: `R ${Math.round(fm.agl / FT)}`, color: fm.agl < 150 ? AMBER : GREEN, size: 12, dy: 22, keep: 7 });
    rcol.upper.push({ s: `${Math.round(fm.vs / FT * 60 / 100) * 100}`, color: GREEN_DIM, size: 11, dy: 38, keep: 4 });
    if (nav) {
      const sp = nav.current;
      rcol.upper.push({ s: `${sp.num} ${sp.short}`, color: GREEN, size: 11, dy: 58, keep: 2 });
      rcol.upper.push({ s: `${(nav.rangeTo(fm.pos.x, fm.pos.z) / NM).toFixed(1)} ${fmtTtg(nav.fuelPlan(p).ttgSec)}`, color: GREEN, size: 11, dy: 72, keep: 3 });
    }
    // (under the heading tape's caret, with the box's own half height)
    const now = performance.now();
    const placed = placeColumns(by + 10, top + 18, bot, lcol, rcol, (side, k) => this.drops[side].step(k, now));
    const midY = placed.boxY;
    c.strokeRect(left - 2, midY - 10, 52, 20);
    this.text(String(Math.round(fm.cas / KT)), left + 46, midY, GREEN, 15, 'right', true);
    c.strokeRect(right - 62, midY - 10, 64, 20);
    this.text(altS, right, midY, GREEN, 15, 'right', true);
    for (const l of placed.left) this.text(l.line.s, left, l.y, l.line.color, l.line.size);
    // (the launch zone scale has the right edge to itself: it used to run through this column)
    const zone = this.hudTarget(p) !== null && p.selectedWeapon !== 'GUN';
    for (const l of placed.right) this.text(l.line.s, zone ? right - ZONE_GUTTER : right, l.y, l.line.color, l.line.size, 'right');

    // target, launch zone, seeker and gun symbols
    this.weaponSymbols(p, right, bx, by, midY + 16, bot, cam);

    // ground collision "break X"
    const tti = fm.vel.y < -5 ? fm.agl / -fm.vel.y : Infinity;
    if (!fm.onGround && fm.gearPos < 0.5 && tti < 4.5 && fm.agl < 1200) {
      c.lineWidth = 3;
      c.strokeStyle = GREEN;
      this.line(bx - 60, by - 60, bx + 60, by + 60);
      this.line(bx + 60, by - 60, bx - 60, by + 60);
      c.lineWidth = 1.5;
    }

    // steerpoint: conformal diamond (its name, distance and time-to-go are in the right column)
    if (nav) {
      const sp = nav.current;
      _v2.set(sp.x, sp.elev, sp.z);
      const spt = this.project(cam, _v2.clone());
      if (spt.front) this.diamond(spt.x, spt.y, 7);
      if (nav.fuelPlan(p).belowBingo) this.text('BINGO', bx, top + 18, Math.floor(performance.now() / 400) % 2 ? AMBER : GREEN, 14, 'center', true);
    }

    // landing aids: ILS needles and the AoA bracket
    if (fm.gearPos > 0.5 && !fm.onGround) this.approachCues(g, p, bx, by, fpx, fpy, halfW, top);
    c.restore();
    this.frame = null;
    // carrier: the meatball and line-up, as a repeater just left of the glass, so it never
    // sits on top of the HUD's own speed / G / weapon text
    let gx = left;
    if (onScreen) for (let i = 0; i < onScreen.length; i += 2) gx = Math.min(gx, onScreen[i]);
    this.carrierBall(p, Math.max(46, gx - 44), by + 10);
  }

  /**
   * The upright line the ladder's rungs stand on: the flight path marker's, moved in far enough for a rung to fit.
   * `x`, `y`: its middle on screen; `ang`: how the horizon leans there; `hdg`: the heading it stands at.
   */
  private ladderLine(cam: THREE.PerspectiveCamera, fm: Aircraft['fm'], bore: ScreenPt, fpx: number, fpy: number, glass: number[]): { x: number; y: number; ang: number; hdg: number } {
    const hdg = Math.atan2(fm.fwd.x, -fm.fwd.z) / DEG;
    const pitch = Math.asin(clamp(fm.fwd.y, -1, 1)) / DEG;
    const a = this.projectDir(cam, dirFromHeadingPitch(hdg - 2, pitch)), b = this.projectDir(cam, dirFromHeadingPitch(hdg + 2, pitch));
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    const at = ladderAnchor(fpx, fpy, ang, glass);
    // the direction seen at that point, from how the jet's own axes lie on screen
    const e = 0.05;
    const r = this.projectDir(cam, _v3.copy(fm.fwd).addScaledVector(fm.right, e)), u = this.projectDir(cam, _v3.copy(fm.fwd).addScaledVector(fm.up, e));
    const rx = r.x - bore.x, ry = r.y - bore.y, ux = u.x - bore.x, uy = u.y - bore.y;
    const det = rx * uy - ry * ux;
    const dx = at.x - bore.x, dy = at.y - bore.y;
    const d = _v3.copy(fm.fwd).addScaledVector(fm.right, (e * (dx * uy - dy * ux)) / det).addScaledVector(fm.up, (e * (rx * dy - ry * dx)) / det);
    return { x: at.x, y: at.y, ang, hdg: Math.atan2(d.x, -d.z) / DEG };
  }

  /** With the horizon off the glass: a short dashed line at the edge it is beyond, level with it. */
  private ghostHorizon(cam: THREE.PerspectiveCamera, lad: { x: number; y: number; ang: number; hdg: number }, pitch: number, glass: number[]): void {
    const c = this.ctx;
    // towards the horizon: down the ladder when the nose is above it
    const s = pitch >= 0 ? 1 : -1;
    const nx = -Math.sin(lad.ang) * s, ny = Math.cos(lad.ang) * s;
    const room = reach(lad.x, lad.y, nx, ny, glass) - GHOST_GAP;
    const h = this.projectDir(cam, dirFromHeadingPitch(lad.hdg, 0));
    if (!Number.isFinite(room) || (h.front && (h.x - lad.x) * nx + (h.y - lad.y) * ny <= room)) return;
    c.save();
    c.translate(lad.x + nx * room, lad.y + ny * room);
    c.rotate(lad.ang);
    c.setLineDash([6, 4]);
    this.line(-70, 0, -26, 0);
    this.line(26, 0, 70, 0);
    c.restore();
  }

  /**
   * Behind a friendly carrier with the gear down: a copy of the Fresnel lens (amber ball
   * against the green datum bars; red when dangerously low) and a line-up caret, so a
   * trap can be flown by hand from the HUD as well as from the lens on the deck.
   */
  carrierBall(p: Aircraft, x: number, y: number): void {
    const fm = p.fm;
    if (fm.gearPos < 0.5 || fm.onGround) return;
    const n = nearestCarrier(fm.pos.x, fm.pos.z);
    if (!n || n.d > 6500 || n.c.f.team !== p.team) return;
    const gp = n.c.glidePath(fm.pos.x, fm.pos.y + 1, fm.pos.z);
    if (!gp.inSector) return;
    const c = this.ctx;
    const h = 64;
    c.save();
    c.strokeStyle = GREEN;
    c.lineWidth = 1.5;
    c.strokeRect(x - 7, y - h / 2, 14, h);
    // datum bars
    c.fillStyle = '#3dff6a';
    c.fillRect(x - 26, y - 2, 15, 4);
    c.fillRect(x + 11, y - 2, 15, 4);
    // the ball: 0.75 deg off the path is the top / bottom of the lens
    const off = clamp(gp.dev / 0.75, -1.15, 1.15);
    const low = gp.dev < -0.6;
    c.fillStyle = low ? RED : AMBER;
    c.beginPath();
    c.arc(x, y - off * (h / 2 - 6), 5, 0, Math.PI * 2);
    c.fill();
    c.restore();
    this.text('BALL', x, y - h / 2 - 8, GREEN, 10, 'center');
    // line-up: where the landing centreline is (a caret pointing toward it)
    const lu = clamp(-gp.lat / 15, -3, 3);
    const lux = x + lu * 9;
    c.save();
    c.strokeStyle = Math.abs(gp.lat) < 6 ? GREEN : AMBER;
    c.lineWidth = 2;
    this.line(x - 28, y + h / 2 + 14, x + 28, y + h / 2 + 14);
    this.line(lux, y + h / 2 + 8, lux, y + h / 2 + 20);
    c.restore();
    const call = gp.dev > 0.45 ? 'HIGH' : gp.dev < -0.45 ? 'LOW' : Math.abs(gp.lat) > 8 ? (gp.lat > 0 ? 'COME LEFT' : 'COME RIGHT') : 'ON';
    this.text(`${call} · ${(gp.range / NM).toFixed(1)}`, x, y + h / 2 + 34, call === 'ON' ? GREEN : AMBER, 10, 'center');
    if (!fm.hookDown) this.text('HOOK UP', x, y + h / 2 + 48, Math.floor(performance.now() / 400) % 2 ? AMBER : GREEN, 10, 'center', true);
  }

  private approachCues(g: Game, p: Aircraft, bx: number, by: number, fpx: number, fpy: number, halfW: number, top: number): void {
    const c = this.ctx;
    const nav = g.avionics?.nav;
    const ils = nav ? nav.ils(p) : null;
    if (ils) {
      const r = halfW * 0.45;
      const dot = r / 2;
      c.save();
      c.strokeStyle = GREEN;
      // scales
      for (const k of [-2, -1, 1, 2]) {
        this.circle(bx + k * dot, by + r + 10, 2.5);
        this.circle(bx + r + 10, by + k * dot, 2.5);
      }
      // localizer needle: + dots = runway to the right
      c.lineWidth = 2;
      c.setLineDash([7, 4]);
      const lx = bx + clamp(ils.locDots, -2.2, 2.2) * dot;
      this.line(lx, by - r, lx, by + r);
      // glideslope needle: above the slope -> needle below centre
      const gy = by + clamp(ils.gsDots, -2.2, 2.2) * dot;
      this.line(bx - r, gy, bx + r, gy);
      c.setLineDash([]);
      c.restore();
      this.text(`ILS ${ils.field.icao} ${ils.runway}  ${(ils.distThr / NM).toFixed(1)}`, bx, top + 34, ils.captured ? GREEN : GREEN_DIM, 11, 'center');
    }
    // AoA bracket beside the flight path marker: centred on the FPM when on speed
    const on = ONSPEED_AOA[p.type] ?? 8.5;
    const alpha = p.fm.alpha / DEG;
    const dev = clamp(alpha - on, -4, 4);
    const k = 7;
    const ex = fpx - 26;
    const ey = fpy + dev * k;
    c.save();
    c.strokeStyle = GREEN;
    c.lineWidth = 2;
    this.line(ex, ey - 14, ex, ey + 14);
    this.line(ex, ey - 14, ex + 6, ey - 14);
    this.line(ex, ey + 14, ex + 6, ey + 14);
    this.line(ex, ey, ex + 5, ey);
    c.restore();
    const state = dev > 1.2 ? 'SLOW' : dev < -1.2 ? 'FAST' : 'ON SPEED';
    this.text(state, ex - 6, ey - 20, state === 'ON SPEED' ? GREEN : AMBER, 10, 'right');
  }

  /** the helmet display's symbols fading out where they may not be, and the rim of the cockpit it was last drawn in */
  private blanking = new Blanking();
  private rim: Rim | null = null;
  private rimOf: object | null = null;

  /**
   * Helmet-mounted display (JHMCS / Striker II): symbology fixed to the
   * pilot's view while looking off-boresight. Blanked over the HUD, and
   * while the pilot looks down into the cockpit; never over a screen (helmet.ts).
   */
  drawHmd(g: Game): void {
    const p = g.player;
    if (!p || !p.headLos) return;
    // (the SR-71's pressure-suited pilot and the X-15's had no helmet display)
    if (p.type === 'SR71' || p.type === 'X15') return;
    const cam = g.renderer.camera;
    const offDeg = Math.acos(clamp(p.headLos.dot(p.fm.fwd), -1, 1)) / DEG;
    if (offDeg < 12) return;
    const c = this.ctx;
    const cx = this.w / 2, cy = this.h / 2;
    const fm = p.fm;
    const col = '#7dff9a';
    c.save();
    c.strokeStyle = col;
    c.fillStyle = col;
    c.lineWidth = 1.5;
    c.shadowColor = 'rgba(80,255,140,0.6)';
    c.shadowBlur = 3;
    // what it must keep clear of: the screens, and everything below the cockpit's rim
    const now = performance.now();
    const screens = this.screenOutlines(g, cam);
    const onScreen = (b: Box, gap: number) => screens.some((q) => boxTouches(b, q, gap));
    const inside = this.belowRim(g, cam, p.headLos);
    const ret: Box = { x0: cx - 28, y0: cy - 28, x1: cx + 28, y1: cy + 28 };
    const all = this.blanking.step('all', inside > BELOW_RIM || onScreen(ret, 0), inside < BELOW_RIM - COMEBACK_RAD && !onScreen(ret, COMEBACK_PX), now);
    // lines stop at a screen's edge; a text that would lie on one is left out whole
    for (const q of screens) {
      c.beginPath();
      c.rect(0, 0, this.w, this.h);
      c.moveTo(q[0], q[1]);
      for (let k = 2; k < q.length; k += 2) c.lineTo(q[k], q[k + 1]);
      c.closePath();
      c.clip('evenodd');
    }
    const put = (key: string, s: string, x: number, y: number, color: string, size: number, align: 'left' | 'right' | 'center', bold = false) => {
      const b = textBox(s, x, y, size, align);
      const a = all * this.blanking.step(key, onScreen(b, SCREEN_GAP), !onScreen(b, SCREEN_GAP + COMEBACK_PX), now);
      if (a <= 0.01) return;
      c.globalAlpha = a;
      this.text(s, x, y, color, size, align, bold);
      c.globalAlpha = all;
    };
    c.globalAlpha = all;
    // aiming reticle
    this.circle(cx, cy, 16);
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) this.line(cx + dx * 20, cy + dy * 20, cx + dx * 28, cy + dy * 28);
    // AIM-9X seeker field around the line of sight
    if (p.selectedWeapon === p.irMissile) {
      const r9 = this.pxPerRad(cam) * Math.tan(9 * DEG);
      c.setLineDash([6, 6]);
      this.circle(cx, cy, r9);
      c.setLineDash([]);
      put('seeker', p.seekerTarget ? 'SEEKER LOCK' : 'SEEKER SEARCH', cx, cy + r9 + 14, p.seekerTarget ? col : GREEN_DIM, 12, 'center', true);
    }
    // data around the reticle
    const hdgLos = (Math.atan2(p.headLos.x, -p.headLos.z) / DEG + 360) % 360;
    const elLos = Math.asin(clamp(p.headLos.y, -1, 1)) / DEG;
    put('hdg', String(Math.round(hdgLos) % 360).padStart(3, '0'), cx, cy + 118, col, 15, 'center', true);
    put('el', `${elLos >= 0 ? '+' : ''}${elLos.toFixed(0)}°`, cx, cy + 136, GREEN_DIM, 12, 'center');
    put('cas', String(Math.round(fm.cas / KT)), cx - 120, cy, col, 15, 'right', true);
    put('alt', `${Math.round(fm.pos.y / FT / 100) * 100}`, cx + 120, cy, col, 15, 'left', true);
    put('g', `${fm.nz.toFixed(1)}G`, cx - 120, cy + 20, fm.nz > p.spec.gLimit - 0.3 ? AMBER : GREEN_DIM, 12, 'right');
    const w = p.selectedWeapon;
    put('wpn', w === 'GUN' ? `GUN ${p.gunAmmo}` : `${weaponCode(w)} ${p.countOf(w)}`, cx + 120, cy + 20, GREEN_DIM, 12, 'left');
    const name = p.type === 'TYPHOON' ? 'STRIKER II' : p.type === 'F15EX' ? 'JHMCS II' : p.type === 'SU35' || p.type === 'MIG31' || p.type === 'SU57' ? 'NSTs-T' : p.type === 'RAFALE' ? 'SCORPION' : p.type === 'GRIPEN' ? 'TARGO II' : p.type === 'J20' ? 'HMD' : p.type === 'F35A' ? 'HMDS' : 'JHMCS';
    put('name', name, cx, cy - 118, GREEN_DIM, 11, 'center');
    // nose cue: where the jet is pointing
    const nose = this.projectDir(cam, fm.fwd);
    let ax = nose.x - cx, ay = nose.y - cy;
    if (!nose.front) {
      ax = -ax;
      ay = -ay;
    }
    const a = Math.atan2(ay, ax);
    const rr = 78;
    c.save();
    c.translate(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    c.rotate(a);
    c.beginPath();
    c.moveTo(10, 0);
    c.lineTo(-4, -6);
    c.lineTo(-4, 6);
    c.closePath();
    c.stroke();
    c.restore();
    put('nose', `NOSE ${Math.round(offDeg)}°`, cx + Math.cos(a) * rr, cy + Math.sin(a) * rr - 14, GREEN_DIM, 11, 'center');
    c.globalAlpha = 1;
    // helmet cue: the target look-and-lock would take (also while the rest is blanked, if the target itself is in view)
    if (!p.lockedTarget) {
      const t = p.helmetTarget(g.sim, p.headLos);
      if (t) {
        const tp = this.project(cam, t.fm.pos);
        const cue: Box = { x0: tp.x - 20, y0: tp.y - 12, x1: tp.x + 20, y1: tp.y + 30 };
        if (tp.front && !onScreen(cue, 0) && this.belowRim(g, cam, _v3.subVectors(t.fm.pos, cam.position).normalize()) < BELOW_RIM) {
          c.setLineDash([3, 3]);
          c.strokeRect(tp.x - 12, tp.y - 12, 24, 24);
          c.setLineDash([]);
          this.text('R: LOCK', tp.x, tp.y + 24, GREEN_DIM, 11, 'center');
        }
      }
    }
    c.restore();
  }

  /** How far (rad) below the cockpit's rim a world direction from the pilot's eyes points (outside the cockpit: never). */
  private belowRim(g: Game, cam: THREE.PerspectiveCamera, dir: THREE.Vector3): number {
    const ck = g.cockpitView.active;
    const p = g.player;
    if (!ck || !p) return -Infinity;
    if (this.rimOf !== ck) {
      this.rimOf = ck;
      this.rim = cockpitRim(ck.layout, ck.eye, ck.v.canopySections);
    }
    const inv = p.fm.quat.clone().invert();
    const at = cam.position.clone().sub(p.fm.pos).applyQuaternion(inv).sub(ck.eye);
    return belowRim(this.rim!, at, dir.clone().applyQuaternion(inv));
  }

  /** The cockpit's screens as outlines on the window, those in view. */
  private screenOutlines(g: Game, cam: THREE.PerspectiveCamera): number[][] {
    const ck = g.cockpitView.active;
    const p = g.player;
    const out: number[][] = [];
    if (!ck || !p) return out;
    const win: Box = { x0: 0, y0: 0, x1: this.w, y1: this.h };
    for (const { mount, screen } of ck.slots) {
      const q: number[] = [];
      for (const [sx, sy] of [[-0.5, 0.5], [0.5, 0.5], [0.5, -0.5], [-0.5, -0.5]]) {
        _v3.set(sx * mount.sw, sy * mount.sh, 0).applyQuaternion(screen.quaternion).add(screen.position).applyQuaternion(p.fm.quat).add(p.fm.pos);
        const sp = this.project(cam, _v3);
        if (!sp.front) break;
        q.push(sp.x, sp.y);
      }
      if (q.length === 8 && boxTouches(win, q)) out.push(q);
    }
    return out;
  }

  /** Screen outline of the HUD combiner glass, or null outside the cockpit (the shape of the jet's own combiner). */
  private glassOutline(g: Game, cam: THREE.PerspectiveCamera): number[] | null {
    const ck = g.cockpitView.active;
    const p = g.player;
    const eye = g.eyeWorld();
    if (!ck || !p || !eye) return null;
    const h = ck.layout.hud;
    const look = ck.layout.hudLook;
    const corners: [number, number][] = [];
    if (look === 'lphud') {
      // the low-profile combiner: wide at the foot, narrower at the top where the posts lean in (cockpit.ts)
      const hw = h.halfW;
      corners.push([-hw * 0.86, h.bottom], [hw * 0.86, h.bottom], [hw * 0.7, h.top - 0.02], [0, h.top + 0.004], [-hw * 0.7, h.top - 0.02]);
    } else if (look === 'round') {
      // the Typhoon's round combiner
      const r = (h.top - h.bottom) / 2, yc = h.bottom + r;
      for (let i = 0; i < 24; i++) corners.push([Math.cos((i / 24) * Math.PI * 2) * r * 0.97, yc + Math.sin((i / 24) * Math.PI * 2) * r * 0.97]);
    } else corners.push([-h.halfW, h.top], [h.halfW, h.top], [h.halfW, h.bottom + 0.035], [-h.halfW, h.bottom + 0.035]);
    // what stands in front of the combiner's foot hides it: the glare shield, and the up-front controller's box
    // where one stands under the HUD (the HUD is drawn over everything, so it must stop where the glass does)
    // (measured as cockpit.ts builds them: the glare frame, and the UFC's box on it, nearer the eye than the
    // glass, so its top is projected out onto the glass's distance)
    const L = ck.layout;
    const ufc = L.displays.find((d) => d.onGlare && d.def.kind === 'ufc' && d.px === 0);
    const zGlare = Math.max(0.2, L.panelDist - L.glareLip + 0.02);
    let edge = -L.glareDrop + 0.012;
    if (ufc) {
      const margin = ufc.bezel === 'osb' ? 0.03 : ufc.bezel === 'touch' ? 0.014 : ufc.bezel === 'hood' ? 0.016 : 0.008;
      const bh = ufc.sh + 2 * margin;
      edge = -L.glareDrop + 0.07 + (-0.03 + (bh + 0.08) / 2) * Math.cos(0.22);
    }
    // (seen from where the eyes are: G sinks the head, and the box in front then hides more of the glass)
    const sink = _v.copy(cam.position).sub(eye).dot(p.fm.up);
    const floor = sink + ((edge - sink) * h.dist) / zGlare + 0.006;
    for (const c of corners) c[1] = Math.max(c[1], floor);
    const pts: number[] = [];
    for (const [x, y] of corners) {
      _v.set(x, y, -h.dist).applyQuaternion(p.fm.quat).add(eye);
      const sp = this.project(cam, _v.clone());
      if (!sp.front) return null;
      pts.push(sp.x, sp.y);
    }
    return pts;
  }

  /**
   * The rectangle well inside the glass outline where text and boxes can go: between the innermost left and right
   * edges (at the height of the HUD's middle) and the top and bottom.
   */
  private glassInner(glass: number[]): { l: number; r: number; t: number; b: number } {
    let t = Infinity, b = -Infinity;
    for (let i = 1; i < glass.length; i += 2) (t = Math.min(t, glass[i])), (b = Math.max(b, glass[i]));
    // the outline's width along a few rows through its upper middle (where the speed / altitude boxes sit)
    let l = -Infinity, r = Infinity;
    for (const f of [0.3, 0.45, 0.6]) {
      const y = t + (b - t) * f;
      const xs: number[] = [];
      const n = glass.length / 2;
      for (let i = 0; i < n; i++) {
        const ax = glass[i * 2], ay = glass[i * 2 + 1], bx = glass[((i + 1) % n) * 2], by = glass[((i + 1) % n) * 2 + 1];
        if ((ay - y) * (by - y) <= 0 && ay !== by) xs.push(ax + ((y - ay) / (by - ay)) * (bx - ax));
      }
      if (xs.length >= 2) (l = Math.max(l, Math.min(...xs))), (r = Math.min(r, Math.max(...xs)));
    }
    if (!Number.isFinite(l) || !Number.isFinite(r)) {
      l = Infinity; r = -Infinity;
      for (let i = 0; i < glass.length; i += 2) (l = Math.min(l, glass[i])), (r = Math.max(r, glass[i]));
    }
    return { l, r, t, b };
  }

  /** the HUD's target: the locked one, or what the IR seeker sees */
  private hudTarget(p: Aircraft): Aircraft | null {
    return p.lockedTarget ?? (p.selectedWeapon === p.irMissile ? p.seekerTarget : null) ?? null;
  }

  /** The lines at the foot of the HUD: the weapon and radar on the left, the target on the right. */
  private weaponLines(p: Aircraft): { left: HudLine[]; right: HudLine[] } {
    const w = p.selectedWeapon;
    const count = w === 'GUN' ? p.gunAmmo : p.countOf(w);
    const wname = w === 'GUN' ? `GUN ${p.spec.gun.caliberMm}` : weaponShort(w);
    const left: HudLine[] = [
      { s: `${wname} ${count}`, color: GREEN, size: 12, keep: 5 },
      { s: `${p.radar.mode}${p.radar.lock ? ' STT' : ''}${p.irst?.lock ? ' IRST' : ''}`, color: GREEN, size: 11, keep: 2 },
      { s: 'ARM', color: GREEN, size: 11, keep: 1 },
    ];
    const t = this.hudTarget(p);
    if (!t) return { left, right: [] };
    const closure = -t.fm.vel.clone().sub(p.fm.vel).dot(t.fm.pos.clone().sub(p.fm.pos).normalize());
    const right: HudLine[] = [
      { s: `${(p.distanceTo(t) / NM).toFixed(1)} NM`, color: GREEN, size: 12, keep: 6 },
      { s: `${Math.round(closure / KT)}C`, color: GREEN, size: 11, keep: 5 },
      { s: t.spec.shortName.toUpperCase(), color: GREEN, size: 11, keep: 1 },
    ];
    return { left, right };
  }

  /** The target box or locator line, the launch zone, the IR seeker and the gun sight (the HUD's text is weaponLines). */
  private weaponSymbols(p: Aircraft, rx: number, bx: number, by: number, zoneTop: number, bot: number, cam: THREE.PerspectiveCamera): void {
    const w = p.selectedWeapon;
    const c = this.ctx;
    const t = this.hudTarget(p);
    if (t) {
      const range = p.distanceTo(t);
      const tp = this.project(cam, t.fm.pos);
      if (tp.front && Math.abs(tp.x - bx) < 400 && Math.abs(tp.y - by) < 300) {
        // target designator box
        c.strokeRect(tp.x - 11, tp.y - 11, 22, 22);
      } else {
        // locator line from the boresight
        const a = Math.atan2(tp.y - by, tp.x - bx) + (tp.front ? 0 : Math.PI);
        this.line(bx, by, bx + Math.cos(a) * 60, by + Math.sin(a) * 60);
        const off = Math.round(Math.acos(clamp(t.fm.pos.clone().sub(p.fm.pos).normalize().dot(p.fm.fwd), -1, 1)) / DEG);
        this.text(`${off}°`, bx + Math.cos(a) * 74, by + Math.sin(a) * 74, GREEN, 11, 'center');
      }
      // launch zone scale
      if (w !== 'GUN') {
        const lz = p.launchZoneFor(w, t);
        // (from under the altitude box to the foot of the glass, at most 130 px as before)
        const sx = rx - 8, sTop = zoneTop, sBot = Math.min(bot, zoneTop + 130);
        const maxR = lz.rmax * 1.3;
        const yOf = (r: number) => sBot - (clamp(r, 0, maxR) / maxR) * (sBot - sTop);
        this.line(sx, yOf(lz.rmax), sx, yOf(lz.rmin));
        this.line(sx - 6, yOf(lz.rmax), sx, yOf(lz.rmax));
        this.line(sx - 6, yOf(lz.rne), sx, yOf(lz.rne));
        this.line(sx - 6, yOf(lz.rmin), sx, yOf(lz.rmin));
        const ry2 = yOf(range);
        c.beginPath();
        c.moveTo(sx + 2, ry2);
        c.lineTo(sx + 9, ry2 - 5);
        c.lineTo(sx + 9, ry2 + 5);
        c.closePath();
        c.stroke();
        const inRange = range < lz.rmax && range > lz.rmin && (w !== p.irMissile || p.seekerTarget === t);
        if (inRange && Math.floor(performance.now() / 300) % 2 === 0) this.text('SHOOT', bx, cueHeight(by, 70, bot), GREEN, 15, 'center', true);
        else if (range < lz.rmin) this.text('MIN RNG', bx, cueHeight(by, 70, bot), AMBER, 13, 'center');
      }
    }

    // AIM-9X seeker
    if (w === p.irMissile) {
      if (p.seekerTarget) {
        const sp = this.project(cam, p.seekerTarget.fm.pos);
        if (sp.front) this.circle(sp.x, sp.y, 14);
      } else {
        c.setLineDash([3, 3]);
        this.circle(bx, by, 16);
        c.setLineDash([]);
      }
    }

    // gun: lead-computing sight
    if (w === 'GUN') {
      const gl = this.projectDir(cam, gunLine(p));
      this.line(gl.x - 8, gl.y, gl.x + 8, gl.y);
      this.line(gl.x, gl.y - 8, gl.x, gl.y + 8);
      // (only for the locked target inside 2 NM, like the lead circle: gunTrackerShows)
      const gt = p.lockedTarget;
      if (gt) {
        const aim = new THREE.Vector3();
        const sol = gunSolution(p, gt, aim);
        // pipper = where the gun line must point; show it relative to the gun cross
        const ap = this.project(cam, aim);
        const tp = this.project(cam, gt.fm.pos);
        if (ap.front && tp.front && gunTrackerShows(p.distanceTo(gt), true)) {
          const px = gl.x + (tp.x - ap.x), py = gl.y + (tp.y - ap.y);
          this.circle(px, py, 18);
          const frac = clamp(1 - sol.range / 2400, 0, 1);
          c.beginPath();
          c.arc(px, py, 22, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
          c.stroke();
          this.text('•', px, py, GREEN, 10, 'center');
          if (sol.range < 1300) this.text('IN RNG', bx, cueHeight(by, 88, bot), GREEN, 12, 'center', true);
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // External-view overlay
  // -------------------------------------------------------------------------

  /** Santa's sleigh: speed, altitude, heading, throttle, HOVER / FLIGHT, boost and warp, low in the view */
  drawSleigh(g: Game): void {
    const p = g.player!;
    const fm = p.fm;
    const r = sleighReadout({
      tas: fm.tas,
      alt: fm.pos.y,
      heading: fm.heading,
      throttle: g.throttleCmd,
      mode: fm.magicMode,
      boost: fm.magicBoost,
      onGround: fm.onGround,
      warp: g.config.mode === 'free' ? g.sleighWarp.label : '',
      units: g.settings.gameplay.units,
    });
    const c = this.ctx;
    const W = this.ctx.canvas.clientWidth || this.w;
    const H = this.ctx.canvas.clientHeight || this.h;
    const cx = W / 2;
    const y0 = H - 118;
    const GOLD = '#ffd66b';
    const ICE = '#d8f0ff';
    c.save();
    c.shadowColor = 'rgba(0,0,0,0.85)';
    c.shadowBlur = 4;
    this.text(r.speed, cx - 150, y0, ICE, 15, 'right', true);
    this.text(r.heading, cx, y0, ICE, 15, 'center', true);
    this.text(r.alt, cx + 150, y0, ICE, 15, 'left', true);
    this.text(r.mode, cx - 150, y0 + 24, r.mode === 'HOVER' ? GOLD : ICE, 13, 'right', true);
    this.text(r.boost, cx + 150, y0 + 24, r.boost === 'BOOST READY' ? ICE : '#ff7a5c', 13, 'left', true);
    if (r.warp) this.text(r.warp, cx, y0 + 48, r.warp === 'WARP READY' ? GOLD : r.warp === 'WARP COOLDOWN' ? 'rgba(216,240,255,0.6)' : '#9fe8ff', 13, 'center', true);
    // the throttle bar (the boost detent marked at 100 %)
    const bw = 180, bx = cx - bw / 2, by = y0 + 22;
    c.strokeStyle = 'rgba(216,240,255,0.8)';
    c.lineWidth = 1;
    c.strokeRect(bx, by - 5, bw, 10);
    c.fillStyle = r.throttleBar > 0.91 ? '#ff7a5c' : GOLD;
    c.fillRect(bx + 1, by - 4, (bw - 2) * r.throttleBar, 8);
    this.line(bx + bw / 1.1, by - 7, bx + bw / 1.1, by + 7);
    this.text(r.throttle, cx, by + 15, ICE, 11, 'center');
    c.restore();
  }

  drawExternal(g: Game): void {
    const p = g.player!;
    const cam = g.renderer.camera;
    const c = this.ctx;
    const fm = p.fm;
    // carrier approach: the ball and line-up, left of centre (outside the jet the HUD is gone)
    this.carrierBall(p, this.ctx.canvas.clientWidth / 2 - 170, this.ctx.canvas.clientHeight / 2 + 40);
    c.save();
    c.lineWidth = 1.5;
    c.shadowColor = 'rgba(0,0,0,0.8)';
    c.shadowBlur = 3;
    c.strokeStyle = 'rgba(235,245,255,0.85)';
    // gun cross & flight path marker far ahead
    const gl = this.projectDir(cam, gunLine(p));
    if (gl.front) {
      this.circle(gl.x, gl.y, 9);
      this.line(gl.x - 3, gl.y, gl.x + 3, gl.y);
    }
    const V = fm.vel.length();
    if (V > 20) {
      const fp = this.projectDir(cam, fm.vel.clone().divideScalar(V));
      if (fp.front) {
        c.strokeStyle = GREEN;
        this.fpm(fp.x, fp.y, 5);
      }
    }
    this.contactMarkers(g, p, cam);
    // steerpoint marker
    const nav = g.avionics?.nav;
    if (nav) {
      const sp = nav.current;
      const spt = this.project(cam, new THREE.Vector3(sp.x, sp.elev, sp.z));
      const dist = nav.rangeTo(fm.pos.x, fm.pos.z) / NM;
      c.strokeStyle = 'rgba(230,240,255,0.8)';
      if (spt.on) {
        this.diamond(spt.x, spt.y, 7);
        this.text(`${sp.short} ${dist.toFixed(1)}`, spt.x, spt.y + 16, 'rgba(230,240,255,0.85)', 11, 'center');
      }
    }
    // gun pipper
    if (p.selectedWeapon === 'GUN') {
      // (only for the locked target inside 2 NM, like the lead circle: gunTrackerShows)
      const gt = p.lockedTarget;
      if (gt && gl.front) {
        const aim = new THREE.Vector3();
        const sol = gunSolution(p, gt, aim);
        const ap = this.project(cam, aim);
        const tp = this.project(cam, gt.fm.pos);
        if (ap.front && tp.front && gunTrackerShows(p.distanceTo(gt), true)) {
          c.strokeStyle = GREEN;
          const px = gl.x + (tp.x - ap.x), py = gl.y + (tp.y - ap.y);
          this.circle(px, py, 14);
          if (sol.range < 1300) this.text('IN RNG', px, py + 26, GREEN, 11, 'center', true);
        }
      }
    }
    c.restore();
  }

  /**
   * Lead marker (War Thunder style): a small circle ahead of the enemy you are
   * lining up on. Put the gun cross on it and the rounds meet the target.
   * Shown only for the target you have locked, inside 2 NM (gunTrackerShows),
   * whatever weapon is selected.
   */
  private leadLos = new Map<number, { t: number; v: boolean }>();

  leadMarker(g: Game, p: Aircraft, cam: THREE.PerspectiveCamera, drawGunCross: boolean): void {
    if (this.leadLos.size > 64) this.leadLos.clear();
    // only for a locked target inside 2 NM; bright only where the rounds can
    // actually get there before they run out of time
    const MAX = GUN_TRACKER_RANGE;
    const gdir = gunLine(p, new THREE.Vector3());
    // never through a mountain: the target has to be in sight
    const grid = g.sim.grid;
    // terrain line of sight, cached for a moment per target (a ray march per jet per frame adds up)
    const now = g.sim.time;
    const seen = (a: Aircraft) => {
      const c = this.leadLos.get(a.id);
      if (c && now >= c.t && now - c.t < 0.15) return c.v;
      const v = grid.lineOfSight(p.fm.pos.x, p.fm.pos.y, p.fm.pos.z, a.fm.pos.x, a.fm.pos.y, a.fm.pos.z, 2);
      this.leadLos.set(a.id, { t: now, v });
      return v;
    };
    const t = p.lockedTarget;
    if (!t || !t.alive || !hostile(p, t) || !gunTrackerShows(p.distanceTo(t), true) || !seen(t)) return;
    const aim = new THREE.Vector3();
    const sol = gunSolution(p, t, aim);
    const dir = aim.sub(p.fm.pos).normalize();
    const m = this.projectDir(cam, dir);
    const tp = this.project(cam, t.fm.pos);
    if (!m.on || !tp.front) return;
    const gl = this.projectDir(cam, gdir);
    const c = this.ctx;
    c.save();
    const reach = sol.tof < ROUND_LIFE * 0.92;
    // fade in over the last 300 m to the 2 NM display range; dimmer while out of the rounds' reach
    c.globalAlpha = clamp((MAX - sol.range) / 300, 0, 1) * (reach ? 0.95 : 0.5);
    // on target when the gun cross sits on the marker (within the target's size)
    const size = Math.max(7, (12 / Math.max(sol.range, 1)) * this.pxPerRad(cam));
    const onTgt = reach && gl.front && Math.hypot(gl.x - m.x, gl.y - m.y) < size;
    const col = onTgt ? RED : WHITE;
    c.shadowColor = 'rgba(0,0,0,0.85)';
    c.shadowBlur = 3;
    c.strokeStyle = col;
    c.fillStyle = col;
    c.lineWidth = 1.5;
    // thin line from the enemy to where to shoot
    const dx = m.x - tp.x, dy = m.y - tp.y;
    const d = Math.hypot(dx, dy);
    if (d > 12) {
      c.setLineDash([3, 4]);
      c.beginPath();
      c.moveTo(tp.x + (dx / d) * 6, tp.y + (dy / d) * 6);
      c.lineTo(m.x - (dx / d) * 8, m.y - (dy / d) * 8);
      c.stroke();
      c.setLineDash([]);
    }
    c.beginPath();
    c.arc(m.x, m.y, 7, 0, Math.PI * 2);
    c.stroke();
    c.beginPath();
    c.arc(m.x, m.y, 1.8, 0, Math.PI * 2);
    c.fill();
    if (onTgt) {
      c.beginPath();
      c.arc(m.x, m.y, 11, 0, Math.PI * 2);
      c.stroke();
    }
    // range to the target beyond a mile: in NM, and flagged while the rounds can't reach
    if (sol.range > NM) {
      const nm = sol.range / NM;
      this.text(`${nm < 9.95 ? nm.toFixed(1) : Math.round(nm)} NM${reach ? '' : ' · OUT OF GUN RANGE'}`, m.x, m.y + 20, col, 10, 'center', true);
    }
    // a gun cross to aim with when the HUD isn't showing one
    if (drawGunCross && gl.front) {
      c.strokeStyle = GREEN;
      this.line(gl.x - 7, gl.y, gl.x - 2, gl.y);
      this.line(gl.x + 2, gl.y, gl.x + 7, gl.y);
      this.line(gl.x, gl.y - 7, gl.x, gl.y - 2);
      this.line(gl.x, gl.y + 2, gl.x, gl.y + 7);
    }
    c.restore();
  }

  /** Radar / IRST / visual contact boxes, lock diamond and seeker circle. */
  contactMarkers(g: Game, p: Aircraft, cam: THREE.PerspectiveCamera): void {
    const c = this.ctx;
    const now = g.sim.time;
    const lock = p.lockedTarget;
    const drawn = new Set<number>();
    const cx = this.w / 2, cy = this.h / 2;
    const contacts = [...p.radar.contacts.values(), ...(p.irst ? [...p.irst.contacts.values()] : [])];
    for (const ct of contacts) {
      if (drawn.has(ct.target.id) || !ct.target.alive || now - ct.lastSeen > 6) continue;
      drawn.add(ct.target.id);
      const sp = this.project(cam, ct.pos);
      const col = ct.hostile ? RED : GREEN;
      c.strokeStyle = col;
      if (ct.target === lock) continue;
      if (!sp.on) continue;
      const stale = now - ct.lastSeen > 2;
      c.globalAlpha = stale ? 0.45 : 0.9;
      c.strokeRect(sp.x - 7, sp.y - 7, 14, 14);
      c.globalAlpha = 1;
    }
    if (lock) {
      const sp = this.project(cam, lock.fm.pos);
      const range = p.distanceTo(lock);
      if (sp.on) {
        c.strokeStyle = RED;
        c.lineWidth = 2;
        this.diamond(sp.x, sp.y, 13);
        c.strokeRect(sp.x - 18, sp.y - 18, 36, 36);
        c.lineWidth = 1.5;
        this.text(`${(range / NM).toFixed(1)} NM`, sp.x, sp.y + 30, RED, 12, 'center', true);
        this.text(lock.spec.shortName.toUpperCase(), sp.x, sp.y - 30, RED, 11, 'center');
      } else {
        this.edgeArrow(cx, cy, sp, RED, `${(range / NM).toFixed(1)}`, Math.min(this.w, this.h) * 0.38);
      }
    }
    if (p.selectedWeapon === p.irMissile) {
      c.strokeStyle = p.seekerTarget ? AMBER : 'rgba(255,201,74,0.5)';
      if (p.seekerTarget) {
        const sp = this.project(cam, p.seekerTarget.fm.pos);
        if (sp.front) this.circle(sp.x, sp.y, 20);
      } else {
        const b = this.projectDir(cam, p.fm.fwd);
        c.setLineDash([4, 4]);
        if (b.front) this.circle(b.x, b.y, 26);
        c.setLineDash([]);
      }
    }
    // incoming missiles: arrows around the centre
    for (const mw of p.rwr.missiles) {
      const mp = this.project(cam, mw.missile.pos);
      if (mp.on) {
        c.strokeStyle = RED;
        this.circle(mp.x, mp.y, 10);
        this.text('M', mp.x, mp.y, RED, 11, 'center', true);
      } else this.edgeArrow(cx, cy, mp, RED, `M ${mw.tti.toFixed(0)}s`, Math.min(this.w, this.h) * 0.3);
    }
  }

  /** Labels (type and range) next to other aircraft, when the setting is FULL. (No spotting dots.) */
  drawLabels(g: Game): void {
    const mode = g.settings.gameplay.labels;
    // (the free-for-all bounty holder shows with the labels off too, as it did with the old default, DOTS)
    if (mode !== 'full') {
      this.drawBounty(g);
      return;
    }
    const p = g.player;
    if (!p) return;
    const cam = g.renderer.camera;
    const c = this.ctx;
    const now = g.sim.time;
    // ids are never reused, so drop entries from earlier sorties before the map grows
    if (this.losCache.size > 128) this.losCache.clear();
    for (const a of g.sim.aircraft) {
      if (a === p || a.fm.crashed) continue;
      const d = a.fm.pos.distanceTo(cam.position);
      if (d < 400 || d > 40000) continue;
      const lc = this.losCache.get(a.id);
      let ok: boolean;
      if (lc && now >= lc.t && now - lc.t < 0.6) ok = lc.ok;
      else {
        ok = g.sim.lineOfSight(cam.position, a.fm.pos);
        this.losCache.set(a.id, { t: now, ok });
      }
      if (!ok) continue;
      const sp = this.project(cam, a.fm.pos);
      if (!sp.on) continue;
      const col = !hostile(a, p) ? '#7dffb0' : '#ff8a7a';
      this.text(`${a.spec.shortName.toUpperCase()} ${(d / NM).toFixed(1)}`, sp.x + 8, sp.y - 10, col, 11);
      if (!a.alive) this.text('DEAD', sp.x + 8, sp.y + 2, '#999', 10);
    }
    this.drawBounty(g);
  }

  /** Free-for-all: the bounty holder is revealed to everyone, at any range. */
  private drawBounty(g: Game): void {
    const p = g.player;
    if (!RULES.ffa || RULES.bountyId < 0 || !p) return;
    const b = g.sim.aircraft.find((a) => a.id === RULES.bountyId);
    if (!b || !b.alive || b === p) return;
    const cam = g.renderer.camera;
    const sp = this.project(cam, b.fm.pos);
    if (!sp.on) return;
    const c = this.ctx;
    const pulse = 0.75 + 0.25 * Math.sin(performance.now() / 180);
    c.save();
    c.strokeStyle = `rgba(255,211,90,${pulse})`;
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(sp.x, sp.y - 14);
    c.lineTo(sp.x + 14, sp.y);
    c.lineTo(sp.x, sp.y + 14);
    c.lineTo(sp.x - 14, sp.y);
    c.closePath();
    c.stroke();
    c.restore();
    const d = b.fm.pos.distanceTo(cam.position);
    this.text(`★ BOUNTY ${b.callsign} ${(d / NM).toFixed(1)} NM`, sp.x + 18, sp.y - 16, '#ffd35a', 12);
  }

  drawMouseAim(g: Game): void {
    const p = g.player;
    if (!p || !p.alive) return;
    const cam = g.renderer.camera;
    const c = this.ctx;
    const aim = this.projectDir(cam, g.aimDir);
    const nose = this.projectDir(cam, p.fm.fwd);
    c.save();
    c.shadowColor = 'rgba(0,0,0,0.8)';
    c.shadowBlur = 3;
    c.strokeStyle = WHITE;
    c.lineWidth = 1.5;
    if (aim.front) {
      this.circle(aim.x, aim.y, 12);
      this.line(aim.x - 20, aim.y, aim.x - 14, aim.y);
      this.line(aim.x + 14, aim.y, aim.x + 20, aim.y);
    }
    if (nose.front) {
      c.strokeStyle = 'rgba(255,255,255,0.6)';
      this.line(nose.x - 7, nose.y, nose.x + 7, nose.y);
      this.line(nose.x, nose.y - 7, nose.x, nose.y + 7);
    }
    c.restore();
  }

  /** Bearing to the nearest friendly airfield (nav cue). */
  navCue(g: Game): { name: string; bearing: number; dist: number } | null {
    const p = g.player;
    if (!p) return null;
    let best = null as null | { name: string; bearing: number; dist: number };
    for (const f of AIRFIELDS) {
      if (f.team !== p.team) continue;
      const d = Math.hypot(f.x - p.fm.pos.x, f.z - p.fm.pos.z);
      if (!best || d < best.dist) best = { name: f.name, bearing: bearingXZ(p.fm.pos.x, p.fm.pos.z, f.x, f.z), dist: d };
    }
    return best;
  }
}
