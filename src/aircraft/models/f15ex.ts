// F-15EX Eagle II: 19.45 m long, 13.05 m span, 5.63 m tall.
// Two-seat cockpit under a big bubble canopy, raked rectangular intakes with
// the fuselage sides behind them carrying conformal fuel tanks, 45-degree
// cropped delta wing, twin fins on tail booms, dog-toothed stabilators and
// two F110 nozzles.

import * as THREE from 'three';
import { AirframeVisual } from './visual';
import { addPilot } from './pilot';
import { sectionAt, Section } from './builder';
import {
  P2, loftProfile, keyedProfile, stations, mergeStations, wing, WingStation, finMatrix, both, mirror, join, stamp, lathe, rrect, ring, mirrorHalf,
  strip, Livery, skinMaterial, barePaint, line, rivets, weather, prng, roundel, LINE, LINE_LIGHT, deform, sstep, curve, crSeg, offsetLoop, colorize, modelDensity,
} from './kit';
import { intake, partMaterials, blade, probe, formationStrip } from './parts';
import { nozzleF15EX } from './nozzles';
import { paintDetails, buildDetails, smallText } from './f15exDetails';
import { gearDoor, unitRod } from './gear';
import { buildFittings, gunPort, wallOf, LAMPS } from './f15exFittings';
import { buildCanopyFrames, buildCockpits, type CockpitPlace } from './f15exCockpit';
import { buildBays15, hangDoor, DOORS15, type BayDoors, type DoorDef } from './f15exBays';
import { buildLegs15 } from './f15exGear';
import type { GearLeg } from './visual';
import { buildCanopy, wingPanels, finPanels, sectionsFromProfile } from './common';
import { PLUMES } from './plume';

/**
 * Radome section: a superellipse, `hw` across, `up` above and `dn` below its
 * centre `yc`, flattening (n > 2) toward the base. 12 angles, from the bottom to the top.
 */
function oval(hw: number, yc: number, up: number, dn: number, nUp = 2, nDn = 2): P2[] {
  const ang = [-90, -72, -52, -34, -16, -4, 4, 16, 34, 52, 72, 90];
  return ang.map((a) => {
    const t = (a * Math.PI) / 180;
    const c = Math.cos(t), s = Math.sin(t);
    const n = s < 0 ? nDn : nUp;
    return [hw * Math.pow(c, 2 / n), yc + Math.sign(s) * Math.pow(Math.abs(s), 2 / n) * (s < 0 ? dn : up)] as P2;
  });
}

/** `pts` with points added on its section curve between control points i and i + 1, at the fractions `ts` */
function split(pts: P2[], i: number, ts: number[]): P2[] {
  const at = (k: number) => pts[Math.max(0, Math.min(pts.length - 1, k))];
  return [...pts.slice(0, i + 1), ...ts.map((t) => crSeg(at(i - 1), at(i), at(i + 1), at(i + 2), t, [0, 0])), ...pts.slice(i + 1)];
}

/** `pts` with what lies between control points i and j replaced by `n` points at even steps along the same curve */
function spread(pts: P2[], i: number, j: number, n: number): P2[] {
  const at = (k: number) => pts[Math.max(0, Math.min(pts.length - 1, k))];
  const fine: P2[] = [];
  for (let k = i; k < j; k++) for (let s = 0; s < 16; s++) fine.push(crSeg(at(k - 1), at(k), at(k + 1), at(k + 2), s / 16, [0, 0]));
  fine.push(pts[j]);
  const len = [0];
  for (let k = 1; k < fine.length; k++) len.push(len[k - 1] + Math.hypot(fine[k][0] - fine[k - 1][0], fine[k][1] - fine[k - 1][1]));
  const out: P2[] = [];
  for (let m = 1, k = 1; m <= n; m++) {
    const d = (len[len.length - 1] * m) / (n + 1);
    while (len[k] < d) k++;
    const f = (d - len[k - 1]) / Math.max(1e-9, len[k] - len[k - 1]);
    out.push([fine[k - 1][0] + (fine[k][0] - fine[k - 1][0]) * f, fine[k - 1][1] + (fine[k][1] - fine[k - 1][1]) * f]);
  }
  return [...pts.slice(0, i + 1), ...out, ...pts.slice(j)];
}

// intake trunk walls (body frame, at the true station z): inner and outer x, top and bottom y,
// corner radius. The intake's movable capsule, from the top lip back to its hinge over the cowl lip
// (z -2.3), is nearly a straight box: its side plates 0.8 m apart, the outer one flaring 4 cm, its top corners crisp. Behind
// it the fixed trunk's outer wall steps out toward the wing glove (the three-view's top view has it
// ~1.8 m out by z -1.5, where the conformal tank covers it), the inner wall closes onto the fuselage
// side (the boundary-layer gap ends just behind the cowl lip) and the bottom starts at the cowl lip.
const T_IN = curve([[-4.4, 0.69], [-2.3, 0.69], [-1.76, 0.64], [-1.3, 0.57], [-0.8, 0.55], [0.4, 0.62], [1.6, 0.66]]);
// (its top edge stays where the capsule's is, back to where the channel beside the spine closes: the 3D model)
const T_INT = curve([[-4.4, 0.69], [-2.3, 0.69], [-1.76, 0.685], [-1.2, 0.675], [-0.8, 0.668], [0.4, 0.665], [1.6, 0.665]]);
// (the trunk's outer wall runs straight back: the pointed shoulder fairing (gloveSection) and the conformal
// tank lie outside it, as on the jet)
const T_OUT = curve([[-4.4, 1.49], [-3.6, 1.51], [-3, 1.53], [-2.6, 1.53], [-2.25, 1.505], [-1.9, 1.5], [-0.9, 1.5], [0.4, 1.54], [1.6, 1.6]]);
// (level with the wing's root back to the wing: read off photos of the jet with the camera solved, the deck
// beside the spine is 0.58-0.64 m up from z -1.7 to 0.4)
const T_TOP = curve([[-4.4, 0.526], [-4.1, 0.541], [-3.5, 0.571], [-2.9, 0.601], [-2.4, 0.626], [-1.9, 0.64], [-0.9, 0.637], [0.4, 0.612], [1.6, 0.575]]);
const T_BOT = curve([[-2.32, -0.65], [-2.2, -0.677], [-2, -0.712], [-1.7, -0.748], [-1.4, -0.773], [-0.9, -0.79], [0.4, -0.812], [1.6, -0.8]]);
const T_R = curve([[-4.1, 0.12], [-2.75, 0.15], [-0.9, 0.2], [1.6, 0.22]]);
// the trunk's own corner radii: the top corner crisp along the intake capsule and, behind it, flush under the
// shoulder fairing; the mouth's rounded lower corners growing into the trunk's behind
const T_RT = curve([[-4.2, 0.03], [-2.7, 0.035], [1.6, 0.035]]);
const T_RB = curve([[-2.32, 0.11], [-1.5, 0.17], [-0.9, 0.2], [1.6, 0.22]]);

/** A rounded rectangle with its own corner radius on top and underneath (from the bottom-right corner, CCW). */
function rrect2(cx: number, cy: number, hw: number, hh: number, rTop: number, rBot: number, sub = 4): P2[] {
  const pts: P2[] = [];
  const corners: [number, number, number, number][] = [
    [cx + hw - rBot, cy - hh + rBot, -Math.PI / 2, rBot],
    [cx + hw - rTop, cy + hh - rTop, 0, rTop],
    [cx - hw + rTop, cy + hh - rTop, Math.PI / 2, rTop],
    [cx - hw + rBot, cy - hh + rBot, Math.PI, rBot],
  ];
  for (const [x, y, a0, r] of corners) {
    for (let k = 0; k <= sub; k++) {
      const a = a0 + (k / sub) * (Math.PI / 2);
      pts.push([x + Math.cos(a) * r, y + Math.sin(a) * r]);
    }
  }
  return pts;
}

/**
 * The trunk's outer loop for station `z` of the intake build (CCW from the outer end of the bottom
 * edge). The build shears each point forward by INTAKE_RAKE(y), fading out over INTAKE_FADE behind
 * the cowl lip, so a point at height y lies at the true station z + INTAKE_RAKE(y) * fade(z): each
 * part of the loop is taken from the walls there (at the mouth the top edge comes from the capsule's
 * front, the bottom from the cowl lip 2.2 m further aft). The points sit at fixed places round the
 * loop (so many per corner, wall and edge), so they keep their heights from station to station: the
 * shear turned the sliding of arc-length resampling into ripples along the walls.
 */
function trunkLoop(z: number): P2[] {
  const f = Math.max(0, 1 - (z - INTAKE_MOUTH) / INTAKE_FADE);
  const at = (y: number) => z + INTAKE_RAKE(y) * f;
  let yb = T_BOT(z), yt = T_TOP(z);
  for (let k = 0; k < 6; k++) {
    yb = T_BOT(at(yb));
    yt = T_TOP(at(yt));
  }
  const rb = T_RB(at(yb)), rt = T_RT(at(yt));
  const xo = (y: number) => T_OUT(at(y)), xi = (y: number) => T_IN(at(y)) + (T_INT(at(y)) - T_IN(at(y))) * sstep(0.1, 0.45, y);
  // point counts follow the model's mesh density (stations() scales its count by it)
  const cnt = (n: number) => stations(0, 1, n).length - 1;
  const C = cnt(8), WN = cnt(16), E = cnt(8);
  const pts: P2[] = [];
  // a quarter round (cx, cy) from angle a0 (its end left to the next part), x off the wall at each point's own height
  const corner = (outer: boolean, cy: number, r: number, a0: number) => {
    for (let k = 0; k < C; k++) {
      const a = a0 + (k / C) * (Math.PI / 2);
      const y = cy + Math.sin(a) * r;
      pts.push([(outer ? xo(y) - r : xi(y) + r) + Math.cos(a) * r, y]);
    }
  };
  const wall = (outer: boolean, y0: number, y1: number) => {
    for (let k = 0; k < WN; k++) {
      const y = y0 + ((y1 - y0) * k) / WN;
      pts.push([outer ? xo(y) : xi(y), y]);
    }
  };
  const edge = (y: number, x0: number, x1: number) => {
    for (let k = 0; k < E; k++) pts.push([x0 + ((x1 - x0) * k) / E, y]);
  };
  corner(true, yb + rb, rb, -Math.PI / 2);
  wall(true, yb + rb, yt - rt);
  corner(true, yt - rt, rt, 0);
  edge(yt, xo(yt) - rt, xi(yt) + rt);
  corner(false, yt - rt, rt, Math.PI / 2);
  wall(false, yt - rt, yb + rb);
  corner(false, yb + rb, rb, Math.PI);
  edge(yb, xi(yb) + rb, xo(yb) - rb);
  return pts;
}

/** the intake lips' thickness */
const INTAKE_LIP = 0.022;
/** the duct: its length from the cowl lip to the engine's fan, the fan (trunk frame), and how far down it keeps the mouth's shape */
const DUCT_DEPTH = 3.82;
const FAN = { cx: 0.95, cy: 0.0, r: 0.43 };
const DUCT_STRAIGHT = 0.4;

/**
 * The duct's section at depth u (0 at the lip, 1 at the fan) and build station zb: the mouth's inner loop,
 * kept inside the trunk's walls where they close in going back (the top drops, the inner wall closes on
 * the fuselage), rounding into the fan's circle over the back 60 %. Each point keeps its bearing from the
 * mouth's centre all the way, so the rings never fold (the duct used to be the trunk's own loop drawn in
 * further and further, which looped over itself at the corners and, behind the wing root where the trunk
 * no longer surrounded the fan, folded right across the fan's face). Until the body takes the trunks over
 * at z 0.4 the duct stays clear of the trunk's walls; after that the body is round it.
 */
function ductRing(u: number, zb: number, inner0: P2[]): P2[] {
  const fade = Math.max(0, 1 - (zb - INTAKE_MOUTH) / INTAKE_FADE);
  const v = Math.min(1, Math.max(0, (u - DUCT_STRAIGHT) / (1 - DUCT_STRAIGHT)));
  const m = v * v * (3 - 2 * v);
  // the walls: the lip at the mouth, 7 cm a little further in (the 3D model's plates are 8 cm thick)
  const w = INTAKE_LIP + 0.048 * Math.min(1, u / 0.16);
  // (each point keeps its bearing from the mouth's centre)
  const cx = (MW.x0 + MW.x1) / 2, cy = (MW.y0 + MW.y1) / 2;
  return inner0.map(([x0, y0]) => {
    const a = Math.atan2(y0 - cy, x0 - cx);
    let x = x0 + (FAN.cx + Math.cos(a) * FAN.r - x0) * m;
    let y = y0 + (FAN.cy + Math.sin(a) * FAN.r - y0) * m;
    if (u > 0) {
      const zt = zb + INTAKE_RAKE(y) * fade;
      // (the trunk's walls hold the duct in until the body wraps round it)
      const k = 1 - sstep(0.2, 0.75, zt);
      x = Math.min(x, T_OUT(zt) - w);
      y = Math.max(y, T_BOT(zt) + w);
      x += (Math.max(x, T_IN(zt) + w) - x) * k;
      y += (Math.min(y, T_TOP(zt) - w) - y) * k;
    }
    return [x, y] as P2;
  });
}

/** a trunk's skin (outer walls, lips), its duct and the engine's fan at the end of it, right side */
function trunkGeometry(): { skin: THREE.BufferGeometry; duct: THREE.BufferGeometry; fan: ReturnType<typeof fanGeometry> } {
  const t = intake({
    loop: trunkLoop,
    outer: stations(INTAKE_MOUTH, 1.6, 64, 0.3, 0),
    lip: INTAKE_LIP,
    depth: DUCT_DEPTH,
    n: 168,
    rake: (_x, y) => INTAKE_RAKE(y),
    rakeFade: INTAKE_FADE,
    exactLoop: true,
    ductRings: 40,
    // (light at the lips, the shade closing in deeper down; the lining's own grey is intakeDuctMaterial's)
    ductShade: { k0: 0.6, fall: 2.3, floor: 0.012 },
    ductShadeRaked: true,
    ductRing,
  });
  // (behind z 0.3 the body is round the trunk: what of its skin runs through the duct there is seen only from the mouth, standing in the way)
  const p = t.skin.getAttribute('position'), idx = t.skin.index ? Array.from(t.skin.index.array) : Array.from({ length: p.count }, (_, i) => i), kept: number[] = [];
  for (let i = 0; i < idx.length; i += 3) {
    const T = idx.slice(i, i + 3), within = (k: number) => { const loop = ductSectionAt(p.getY(k), p.getZ(k)); return !!loop && inLoop(Math.abs(p.getX(k)), p.getY(k), loop); };
    if (!(T.every((k) => p.getZ(k) > 0.3) && T.some(within))) kept.push(...T);
  }
  t.skin.setIndex(kept);
  return { ...t, fan: fanGeometry() };
}

/**
 * The intakes' fronts tilt: the whole mouth turns nose-down about a hinge low on its side, 10 degrees on the 3D
 * model, so the air meets it straight when the jet is slow or its nose is high. Here that is a morph target on
 * everything that belongs to the front of the trunk (its skin, duct and ramp, and the small parts standing on
 * it), fading out over the 35 cm round the hinge where the real one slides into the fixed part.
 */
const INLET = { y: -0.36, z: -2.29, deg: 10 };
function tiltIntakes(v: AirframeVisual, trunk: Set<THREE.Object3D>): void {
  const s = Math.sin((INLET.deg * Math.PI) / 180), c = Math.cos((INLET.deg * Math.PI) / 180);
  for (const o of [...v.body.children]) {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry || m.geometry.morphAttributes.position) continue;
    const own = trunk.has(m);
    // (the big painted skins beside it stay put: only the trunk's own parts and small details go along)
    if (!own && !m.userData.detail) continue;
    const p = m.geometry.getAttribute('position') as THREE.BufferAttribute, n = m.geometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
    const dp = new Float32Array(p.count * 3), dn = new Float32Array(p.count * 3);
    let any = false;
    for (let i = 0; i < p.count; i++) {
      const x = Math.abs(p.getX(i)), y = p.getY(i), z = p.getZ(i);
      const w = sstep(INLET.z + 0.15, INLET.z - 0.2, z);
      // (nor what stands on the nose: the probes there are as far out as the intakes)
      if (w <= 0 || (!own && (x < 0.68 || x > 1.56 || y < -0.75 || y > 0.7 || z < -5.6))) continue;
      any = true;
      const dy = y - INLET.y, dz = z - INLET.z;
      dp[i * 3 + 1] = w * (dy * c + dz * s - dy);
      dp[i * 3 + 2] = w * (dz * c - dy * s - dz);
      if (!n) continue;
      const ny = n.getY(i), nz = n.getZ(i);
      dn[i * 3 + 1] = w * (ny * c + nz * s - ny);
      dn[i * 3 + 2] = w * (nz * c - ny * s - nz);
    }
    if (!any) continue;
    m.geometry.morphAttributes.position = [new THREE.BufferAttribute(dp, 3)];
    if (n) m.geometry.morphAttributes.normal = [new THREE.BufferAttribute(dn, 3)];
    m.geometry.morphTargetsRelative = true;
    m.updateMorphTargets();
    v.inletMorphs.push(m);
  }
}

/**
 * The F110's fan face at the end of the duct: a pointed spinner and 20 wide-chord blades, twisted from a
 * steep root to a flatter tip, so close that head-on they overlap into a disc of metal (the way the fan
 * shows down an F-15's intake), the blades lighter toward their tips where the light reaches.
 */
function fanGeometry(): { nose: THREE.BufferGeometry; blades: THREE.BufferGeometry } {
  // (round its own middle, z at the duct's end)
  const z = 0, cx = 0, cy = 0, r = FAN.r;
  const hub = lathe([[0.001, z - 0.3], [r * 0.16, z - 0.17], [r * 0.29, z - 0.04], [r * 0.31, z + 0.02]], 28, cx, cy);
  const parts: THREE.BufferGeometry[] = [], nose = colorize(hub, (p, c) => {
    const k = 0.3 + 0.08 * Math.min(1, (p.z - z + 0.3) / 0.3);
    c.setRGB(k, k, k * 1.03);
  });
  const N = 20, R0 = r * 0.3, R1 = r * 0.985, CH = 0.2, TH = 0.007, S = 6;
  for (let b = 0; b < N; b++) {
    const a0 = (b / N) * Math.PI * 2;
    const pos: number[] = [], col: number[] = [], idx: number[] = [];
    // a twisted plate: along the span (root to tip) and the chord, both faces
    for (let i = 0; i <= S; i++) {
      const t = i / S, rr = R0 + (R1 - R0) * t;
      const pitch = 0.95 - 0.4 * t; // from the fan's axis toward the plane of rotation
      const ch = CH * (0.8 + 0.25 * t);
      const k = 0.24 + 0.2 * t;
      for (const side of [-1, 1]) {
        for (const e of [-0.5, 0.5]) {
          // a point on the chord line, rotated about the span by the pitch
          const along = e * ch, off = side * TH;
          const zz = z - 0.08 + along * Math.cos(pitch) - off * Math.sin(pitch);
          const tang = along * Math.sin(pitch) + off * Math.cos(pitch);
          const a = a0 + tang / rr;
          pos.push(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, zz);
          col.push(k, k, k * 1.03);
        }
      }
    }
    for (let i = 0; i < S; i++) {
      const q = i * 4, n = q + 4;
      // front face (side -1), back face (side +1), leading and trailing edges
      idx.push(q, n, q + 1, q + 1, n, n + 1);
      idx.push(q + 2, q + 3, n + 2, q + 3, n + 3, n + 2);
      idx.push(q, q + 2, n, q + 2, n + 2, n);
      idx.push(q + 1, n + 1, q + 3, q + 3, n + 1, n + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    parts.push(g);
  }
  return { nose, blades: join(parts) };
}

/** the inner and outer walls' x where a duct section crosses height y */
function ductWallsAt(loop: P2[], y: number): [number, number] {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
    const [xi, yi] = loop[i], [xj, yj] = loop[j];
    if (yi > y === yj > y) continue;
    const x = xi + ((xj - xi) * (y - yi)) / (yj - yi);
    lo = Math.min(lo, x);
    hi = Math.max(hi, x);
  }
  return [lo, hi];
}

/** the duct's section at build station `zb` of the trunk (as intake() builds it), cached by the centimetre */
const DUCT_LOOPS = new Map<number, P2[]>();
let MOUTH_INNER: P2[] | null = null;
function ductLoopAt(zb: number): P2[] {
  const key = Math.round(zb * 100);
  let loop = DUCT_LOOPS.get(key);
  if (loop) return loop;
  MOUTH_INNER ??= offsetLoop(trunkLoop(INTAKE_MOUTH), -INTAKE_LIP);
  const z = key / 100;
  loop = ductRing((z - INTAKE_MOUTH - 0.02) / DUCT_DEPTH, z, MOUTH_INNER);
  DUCT_LOOPS.set(key, loop);
  return loop;
}

/**
 * The duct's section through the point (x >= 0, body frame) as the build station of the duct ring passing
 * through it (the rings are sheared forward by the rake, fading out down the duct), or null outside the
 * duct's length (ahead of the cowl lip, or behind the fan).
 */
function ductSectionAt(y: number, z: number): P2[] | null {
  const R = INTAKE_RAKE(y);
  const zb = (z - R * (1 + INTAKE_MOUTH / INTAKE_FADE)) / (1 - R / INTAKE_FADE);
  if (zb < INTAKE_MOUTH + 0.02 || zb > INTAKE_MOUTH + DUCT_DEPTH) return null;
  return ductLoopAt(zb);
}

/** a loop's edges sorted by height into bands: a level line through a point can only cross those of its own band */
type Bands = { y0: number; y1: number; step: number; edges: number[][] };
const LOOP_BANDS = new WeakMap<P2[], Bands>();
const BANDS = 48;
function loopBands(loop: P2[]): Bands {
  let b = LOOP_BANDS.get(loop);
  if (b) return b;
  let y0 = Infinity, y1 = -Infinity;
  for (const p of loop) (y0 = Math.min(y0, p[1])), (y1 = Math.max(y1, p[1]));
  b = { y0, y1, step: (y1 - y0) / BANDS || 1, edges: Array.from({ length: BANDS + 1 }, () => []) };
  for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
    const lo = Math.min(loop[i][1], loop[j][1]), hi = Math.max(loop[i][1], loop[j][1]);
    for (let k = Math.floor((lo - y0) / b.step), e = Math.min(BANDS, Math.floor((hi - y0) / b.step)); k <= e; k++) b.edges[k].push(i);
  }
  LOOP_BANDS.set(loop, b);
  return b;
}

export function inLoop(x: number, y: number, loop: P2[]): boolean {
  const b = loopBands(loop);
  if (!(y >= b.y0 && y <= b.y1)) return false;
  let c = false;
  for (const i of b.edges[Math.min(BANDS, Math.floor((y - b.y0) / b.step))]) {
    const p = loop[i], q = loop[i ? i - 1 : loop.length - 1], yi = p[1], yj = q[1];
    if (yi > y !== yj > y && x < ((q[0] - p[0]) * (y - yi)) / (yj - yi) + p[0]) c = !c;
  }
  return c;
}

/**
 * Clear the intake ducts of everything else. Looking down an intake you see the duct and the engine's fan
 * at its end, but the body's lower side swings out through the ducts on its way round the trunks, the
 * wing's root runs on inside them and the deck's edge dips under the top lips: from outside all of it is
 * hidden in the trunks, from the mouth it blocked the view. Each point inside a duct moves out onto its
 * wall (a centimetre beyond it, still inside the trunk's wall), and what still spans the duct then goes.
 * Only the meshes in the body's frame are touched; `keep` are the duct's own parts.
 */
function clearDucts(body: THREE.Object3D, keep: Set<THREE.Object3D>): void {
  body.updateMatrixWorld(true);
  const inv = body.matrixWorld.clone().invert();
  const rel = new THREE.Matrix4();
  const I = new THREE.Matrix4();
  // (a quick box round both ducts first: most of the airframe is nowhere near them)
  const near = (x: number, y: number, z: number) => x > 0.45 && x < 1.8 && y > -0.75 && y < 0.8 && z > INTAKE_MOUTH - 2.4 && z < INTAKE_MOUTH + DUCT_DEPTH + 0.05;
  const inside = (x: number, y: number, z: number) => {
    const ax = Math.abs(x);
    if (!near(ax, y, z)) return false;
    const loop = ductSectionAt(y, z);
    return !!loop && inLoop(ax, y, loop);
  };
  body.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || keep.has(mesh) || !mesh.geometry) return;
    rel.multiplyMatrices(inv, mesh.matrixWorld);
    if (!rel.equals(I)) return;
    const g = mesh.geometry;
    if (g.groups.length > 1) return;
    const pos = g.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!pos) return;
    let moved = false;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      if (!inside(x, y, z)) continue;
      // out onto the nearest point of the duct's wall at this station, and a centimetre beyond it
      const loop = ductSectionAt(y, z)!;
      const ax = Math.abs(x);
      let best = Infinity, bx = ax, by = y;
      for (let a = 0, b = loop.length - 1; a < loop.length; b = a++) {
        const [x0, y0] = loop[b], [x1, y1] = loop[a];
        const dx = x1 - x0, dy = y1 - y0;
        const t = Math.min(1, Math.max(0, ((ax - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy || 1)));
        const px = x0 + dx * t, py = y0 + dy * t;
        const d = (px - ax) ** 2 + (py - y) ** 2;
        if (d < best) [best, bx, by] = [d, px, py];
      }
      const d = Math.sqrt(best) || 1;
      const nx = bx + ((bx - ax) / d) * 0.01, ny = by + ((by - y) / d) * 0.01;
      pos.setXY(i, Math.sign(x) * nx, ny);
      moved = true;
    }
    // triangles still spanning a duct (corners on opposite walls): their middle or an edge's middle inside
    const idx = g.getIndex();
    const nTri = idx ? idx.count / 3 : pos.count / 3;
    const vi = (k: number) => (idx ? idx.getX(k) : k);
    const kept: number[] = [];
    let dropped = 0;
    for (let t = 0; t < nTri; t++) {
      const a = vi(3 * t), b = vi(3 * t + 1), c = vi(3 * t + 2);
      const P = [a, b, c].map((k) => [pos.getX(k), pos.getY(k), pos.getZ(k)]);
      const mid = (p: number[], q: number[]) => inside((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2);
      const cen = inside((P[0][0] + P[1][0] + P[2][0]) / 3, (P[0][1] + P[1][1] + P[2][1]) / 3, (P[0][2] + P[1][2] + P[2][2]) / 3);
      if (cen || mid(P[0], P[1]) || mid(P[1], P[2]) || mid(P[2], P[0])) dropped++;
      else kept.push(a, b, c);
    }
    if (dropped) g.setIndex(kept);
    if (moved) pos.needsUpdate = true;
    if (moved || dropped) {
      g.computeBoundingBox();
      g.computeBoundingSphere();
    }
  });
}

/**
 * The compression ramp: a plate under the top lip angling down into the duct, the first ramp shallow,
 * the second steeper, down to the throat behind the cowl lip (it reads as the inlet's thick upper lip
 * from the front). Its edges follow the duct's side walls.
 */
function rampGeometry(): THREE.BufferGeometry {
  // the build station whose ring passes the true station Z at height y (inverse of trunkLoop's shear)
  const stationAt = (Z: number, y: number) => {
    const R = INTAKE_RAKE(y);
    return Math.min(Z, (Z - R * (1 + INTAKE_MOUTH / INTAKE_FADE)) / (1 - R / INTAKE_FADE));
  };
  const z0 = INTAKE_MOUTH + INTAKE_RAKE(MW.y1 - INTAKE_LIP) + 0.04;
  const ramp: number[] = [];
  const cols: number[] = [];
  const idx: number[] = [];
  const N = 10;
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const Z = z0 + u * 2.7;
    const y = MW.y1 - INTAKE_LIP - 0.012 - (u < 0.4 ? u * 0.34 : 0.136 + (u - 0.4) * 0.5);
    const [xi, xo] = ductWallsAt(ductLoopAt(stationAt(Z, y)), y);
    const k = 0.5 * Math.pow(1 - u, 1.7) + 0.02;
    for (const x of [xi + 0.006, xo - 0.006]) {
      ramp.push(x, y, Z);
      cols.push(k, k, k * 1.02);
    }
  }
  for (let i = 0; i < N; i++) {
    const a = i * 2;
    idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.Float32BufferAttribute(ramp, 3));
  rg.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  rg.setIndex(idx);
  rg.computeVertexNormals();
  return rg;
}

// The shoulder fairing ("glove") outside each trunk's top: a long pointed cone that starts beside the intake's
// hinge (its tip at z -2.87, 0.4 m up), swells back over the conformal tank and runs into the wing's leading
// edge. The gun's port opens in the right one's nose. (Photos of the F-15EX; a camera solved on one of them
// puts the tip at z -2.86 and the port at z -2.05, 0.44 up.)
const GLOVE_Z0 = -2.87, GLOVE_Z1 = 1.0;
const GLOVE_X = curve([[-2.87, 1.5], [-2.8, 1.55], [-2.6, 1.63], [-2.4, 1.69], [-2.1, 1.775], [-1.8, 1.83], [-1.5, 1.873], [-1.2, 1.908], [-0.9, 1.945], [-0.6, 1.975], [-0.3, 1.995], [0, 2.005], [0.5, 1.98], [1.0, 1.9]]);
/** where its top meets the trunk's side: 9 cm under the trunk's top edge at first, flush with it at the wing (the 3D model) */
const GLOVE_Y = curve([[-2.87, 0.42], [-2.7, 0.468], [-2.4, 0.512], [-2.1, 0.545], [-1.8, 0.562], [-1.5, 0.576], [-1.2, 0.588], [-0.9, 0.6], [-0.6, 0.61], [-0.3, 0.618], [0, 0.624], [0.45, 0.614], [1.0, 0.55]]);
/** its section at z (CCW): the underside (inside the tank's top), the rounded outer edge, the top in to the trunk */
function gloveSection(z: number): P2[] {
  const xo = GLOVE_X(z), xi = 1.42, yc = 0.385 - 0.015 * sstep(GLOVE_Z0, -2.0, z);
  const k = sstep(GLOVE_Z0 - 0.02, GLOVE_Z0 + 0.5, z);
  const yw = Math.max(yc + 0.01, GLOVE_Y(z));
  const top: P2[] = [0.04, 0.14, 0.32, 0.58, 0.85].map((f) => [xo - (xo - 1.47) * f, yc + (yw - yc) * Math.pow(1 - (1 - f) * (1 - f), 0.68)] as P2);
  return [[xi, yc - 0.15 * k - 0.005], [xo - 0.09, yc - 0.15 * k - 0.004], [xo - 0.025, yc - 0.09 * k - 0.002], [xo, yc], ...top, [1.47, yw], [xi, yw - 0.02]];
}
const GLOVE_SUB = [1, 2, 2, 2, 2, 2, 2, 2, 2, 1, 1];

// Conformal fuel tanks on each trunk's outer side, under the shoulder fairing and the wing: a wedge of a nose
// behind the intake capsule (tip z -2.87), full depth from z -1.4, the outer side leaning out to 2.1 m, and a
// long tail that runs on under the tail boom and closes in a point at z 7.1. (The old ones stopped at 5.5 and
// were 0.2 m shallower. On a photo with its camera solved the tail's point is at z 7.0, 0.27 m down, the nose
// at -2.86, the bottom 0.73 m down at z 5.)
const CFT_TIP = -2.87;
const CFT_END = 7.1;
const CFT_BOT = curve([[-2.87, 0.36], [-2.8, 0.22], [-2.6, -0.04], [-2.4, -0.26], [-2.2, -0.42], [-2.1, -0.485], [-2, -0.54], [-1.85, -0.607], [-1.7, -0.657], [-1.5, -0.705], [-1.2, -0.762], [-0.4, -0.808], [1.2, -0.825], [3, -0.81], [4, -0.782], [4.8, -0.729], [5.6, -0.657], [6.2, -0.574], [6.6, -0.466], [6.9, -0.348], [7.1, -0.28]]);
/** the tank's outer side (its widest, about halfway up) */
const CFT_X = curve([[-2.87, 1.49], [-2.8, 1.545], [-2.6, 1.625], [-2.4, 1.7], [-2.1, 1.79], [-1.8, 1.875], [-1.6, 1.925], [-1.2, 2.01], [-0.8, 2.045], [0, 2.08], [0.8, 2.1], [2, 2.1], [3.2, 2.08], [4.4, 2.05], [5.2, 2.003], [6, 1.945], [6.6, 1.9], [7.1, 1.78]]);
/** its top, tucked up inside the shoulder fairing (its nose used to stop 8 cm short of it: a gap like a mouth) and the wing, then along the boom's side */
const CFT_TOP = curve([[-2.87, 0.39], [-2.8, 0.372], [-2.65, 0.358], [-2.4, 0.322], [-2.1, 0.31], [0, 0.31], [1, 0.26], [3.4, 0.22], [4.1, 0.12], [4.5, -0.04], [5, -0.2], [5.5, -0.25], [7.1, -0.275]]);
/** inside the trunk and, aft, the nacelle */
const CFT_WALL = curve([[-2.87, 1.44], [-1.9, 1.43], [3.5, 1.42], [5.2, 1.22], [7.1, 1.2]]);
/** its lower corner: a big soft round at the front, tighter aft (the 3D model) */
const CFT_R = curve([[-2.87, 0.36], [-1.5, 0.32], [-0.8, 0.28], [1, 0.26], [4, 0.25], [5, 0.19], [5.7, 0.14], [7.1, 0.11]]);
const CFT_RV = curve([[-2.87, 1.4], [-2.2, 1.4], [-1.9, 1.32], [-1.5, 1.12], [-1.2, 1], [7.1, 1]]);
/** the tank's section at z (CCW): the flat bottom, the rounded lower corner, the side, the top back to the wall */
function cftSection(z: number): P2[] {
  const xw = CFT_WALL(z), xo = CFT_X(z), yb = CFT_BOT(z), yt = Math.max(CFT_TOP(z), yb + 0.01);
  const h = yt - yb, w = xo - xw;
  const r = Math.max(0.002, Math.min(CFT_R(z), w * 0.54, h * 0.45));
  const lean = 0.09 * Math.min(1, h);
  // (the nose's corner is taller than it is wide)
  const rv = r * CFT_RV(z);
  return [
    [xw, yb + 0.002], [xo - 1.8 * r, yb], [xo - 0.95 * r, yb + 0.08 * rv], [xo - 0.38 * r, yb + 0.42 * rv], [xo - 0.08 * r, yb + 1.05 * rv],
    [xo, yb + Math.max(0.5 * h, 1.15 * rv)], [xo - lean * 0.45, yb + 0.8 * h], [xo - lean, yt], [xw, yt - 0.001],
  ];
}
/** samples per segment of cftSection's loop */
const CFT_SUB = [2, 2, 3, 3, 2, 2, 2, 1, 2];

/** The pods' mounts, front and rear (m along the jet), the same on both sides. */
const MOUNT_Z0 = -2.17, MOUNT_Z1 = -0.51;

/**
 * The two pods under the intakes and what they hang from (hero detail), off photos of F-15EXs at Kadena in 2026: side-on,
 * from the front quarter and nearly head-on. Drawn round (cx, cy), nose at z0, `top` the trunk's flat bottom above.
 * The left one: a targeting pod, its head a chisel with a dark window above and below the edge. The right one: a plain tube
 * with a round nose, a pale joint near its rear and two pairs of yellow marks. Both hang from the same mount, mirrored: a
 * thick rail under a wide wedge that fills the gap to the trunk. It is the right one's on the real jet; the player asked for
 * the two to match (the real left one is a slim blade whose front edge leans forward going up: F-15EX 20-0004).
 * Pods and mounts wear the jet's own paint, so they change with the skin (the player's choice; the real ones are dark grey
 * and blue-grey). `trim` is what keeps its colour: the joint and the yellow marks.
 * GUESS: the mount's rear end and the rail's width (hidden or in shadow in every photo).
 */
function podGeometry(kind: 'target' | 'tube', cx: number, cy: number, z0: number, len: number, r: number, top: number): { body: THREE.BufferGeometry; trim: THREE.BufferGeometry | null; glass: THREE.BufferGeometry | null } {
  const tint = (g: THREE.BufferGeometry, c: [number, number, number]) => colorize(strip(g), (_p, o) => o.setRGB(...c));
  const yt = top + 0.04;
  // a plate hanging from the trunk: front and rear z at its top and its foot, half as thick as `w`, its ends rounded
  const blade = (y1: number, y0: number, f1: number, f0: number, b1: number, b0: number, w: number) => {
    const K = 16, at = (u: number, y: number) => {
      const h = (y - y0) / (y1 - y0);
      return THREE.MathUtils.lerp(THREE.MathUtils.lerp(f0, f1, h), THREE.MathUtils.lerp(b0, b1, h), u);
    };
    const pos: number[] = [], idx: number[] = [];
    const us = Array.from({ length: K + 1 }, (_, k) => 0.5 - 0.5 * Math.cos((k / K) * Math.PI));
    const ring = [...us.map((u) => [u, 1]), ...[...us].reverse().slice(1, -1).map((u) => [u, -1])];
    for (const y of [y0, y1])
      for (const [u, side] of ring) pos.push(cx + side * w * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u * 2 - 1), 7)), 0.5), y, at(u, y));
    const n = ring.length;
    for (let k = 0; k < n; k++) {
      const a = k, b = (k + 1) % n;
      idx.push(a, a + n, b, b, a + n, b + n);
    }
    // (both ends closed: the sky showed as a thin line through the rail's open top, round the narrower plate on it)
    for (let k = 1; k < n - 1; k++) idx.push(0, k, k + 1, n, n + k + 1, n + k);
    let g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g = g.toNonIndexed();
    g.computeVertexNormals();
    return strip(g);
  };
  // (the mount stands at the same place on both sides, whichever pod is on it)
  const yr = cy + r + 0.125;
  const mount = [blade(yr, cy + r * 0.8, MOUNT_Z0 + 0.04, MOUNT_Z0, MOUNT_Z1 - 0.02, MOUNT_Z1, 0.11), blade(yt, yr - 0.004, MOUNT_Z0 + 0.28, MOUNT_Z0 + 0.12, MOUNT_Z1 - 0.16, MOUNT_Z1 - 0.06, 0.095)];
  if (kind === 'target') {
    const tail = lathe([[r, z0 + 0.27], [r, z0 + 0.5], [r * 1.03, z0 + 0.53], [r * 1.03, z0 + len - 0.5], [r, z0 + len - 0.45], [r * 0.82, z0 + len - 0.2], [r * 0.45, z0 + len - 0.05], [0.001, z0 + len]], 20, cx, cy);
    // the head: square with its corners cut off, the top and the longer underside meeting in a level edge
    const head = (from: number, to: number, grow: number) => loftProfile({
      stations: stations(from, to, 6),
      profile: (z) => {
        const f = THREE.MathUtils.clamp((z - z0) / 0.2, 0, 1), e = 0.22 * r;
        const hi = THREE.MathUtils.lerp(e + 0.006, 0.9 * r, Math.min(1, f * 1.6)) + grow, lo = THREE.MathUtils.lerp(e - 0.006, -0.9 * r, f) - grow;
        return rrect2(cx, cy + (hi + lo) / 2, 0.86 * r + grow, (hi - lo) / 2, Math.min(0.4 * r, (hi - lo) * 0.4), Math.min(0.4 * r, (hi - lo) * 0.4), 2);
      },
      sub: 1, full: true, capStart: true, capEnd: true,
    });
    return {
      body: join([strip(tail), strip(head(z0, z0 + 0.3, 0)), ...mount]),
      trim: null,
      glass: strip(head(z0 - 0.003, z0 + 0.15, 0.003)),
    };
  }
  const tube = lathe([[0.001, z0], [r * 0.3, z0 + 0.008], [r * 0.57, z0 + 0.031], [r * 0.79, z0 + 0.067], [r * 0.93, z0 + 0.112], [r * 0.99, z0 + 0.16], [r, z0 + 0.2], [r, z0 + 0.22], [r, z0 + 0.6], [r, z0 + 1.1], [r, z0 + len - 0.12], [r, z0 + len - 0.1], [r * 0.93, z0 + len - 0.03], [r * 0.8, z0 + len], [0.001, z0 + len]], 28, cx, cy);
  const parts = [tint(lathe([[r - 0.001, z0 + 1.4], [r + 0.003, z0 + 1.403], [r + 0.003, z0 + 1.42], [r - 0.001, z0 + 1.423]], 28, cx, cy), [0.4, 0.41, 0.42])];
  for (const z of [0.52, 1.32])
    for (const y of [0.35, -0.3])
      for (const sd of [-1, 1]) {
        const a = Math.asin(y), m = new THREE.BoxGeometry(0.006, 0.035, 0.04);
        m.rotateZ(a).translate(Math.cos(a) * r, Math.sin(a) * r, 0);
        if (sd < 0) m.rotateY(Math.PI);
        parts.push(tint(m.translate(cx, cy, z0 + z), [0.62, 0.5, 0.06]));
      }
  return { body: join([strip(tube), ...mount]), trim: join(parts), glass: null };
}

/**
 * The intake ducts' lining: grey like the factory paint (the player's choice; it was white), a deep tunnel the sun hardly reaches (most
 * direct light cut, as in the nozzles), so it greys and darkens toward the fan. One per page, its own
 * shader key.
 */
let DUCT_MAT: THREE.MeshStandardMaterial | null = null;
function intakeDuctMaterial(): THREE.MeshStandardMaterial {
  if (DUCT_MAT) return DUCT_MAT;
  // (the shade at the lips is 0.6, so this makes them two thirds as light as the factory grey: open to the sky, the
  // full grey still read as white)
  const grey = new THREE.Color(F15_GREY).multiplyScalar(0.65 / 0.6);
  const m = new THREE.MeshStandardMaterial({ color: grey, vertexColors: true, roughness: 0.78, metalness: 0.08, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <lights_fragment_end>',
      '#include <lights_fragment_end>\n  reflectedLight.directDiffuse *= 0.35;\n  reflectedLight.directSpecular *= 0.2;',
    );
  };
  m.customProgramCacheKey = () => 'f15-intake-duct-v1';
  DUCT_MAT = m;
  return m;
}

// Main body, right half: 18 control points from the belly centre round to the top centre, read off close scans
// of the player's 3D model (War Thunder's F-15EX), nose tip at z -9.86. A photo of a real F-15EX from the side
// (Kadena, 2026) with its camera solved agrees with it: the nose droops 12 cm more than on our earlier one, and
// the radome's joint is at z -7.59.
//   0-2 the flat belly and its corner, 3 the lower crease (the panel break along the lower side), 4-6 the lower
//   side wall, 7-14 the side up to the shoulder, 15 the canopy rail, 16-17 the cockpit well's floor under the
//   glass (the closed top ahead of the windscreen and on the spine behind the canopy).
// Beside the intakes 7-10 come out of the wall as the floor of the channel between the body and the trunk, which
// climbs from under the intake to the deck and closes on it at z -0.9; 11 is the foot of the wall over it, 12-14
// the wall, which carries on back as the spine's steep side.
// From the wing back 7-10 run in over the trunk from its side to the deck (under the shoulder fairing and the
// wing's root), 11-14 over the spine's foot and, further aft, over the engine, 15-17 down to the centre line.
// The radome is long and drooped: flatter and wider than tall toward the tip.
const fwd = (pts: P2[]) => spread(pts, 6, 9, 8);
// (a section given in 15 points, aft, where the deck needs no more)
const aft = (pts: P2[]) => split(split(pts, 8, [0.33, 0.67]), 7, [0.5]);
const BODY = keyedProfile([
  // (the tip: small and round, and from there the outline only ever bends inward toward it, as on the 3D model. With one
  // section between the tip and z -9.36 the top sagged, and the nose looked pinched just behind its point)
  { z: -9.86, pts: fwd(oval(0.006, -0.255, 0.006, 0.006)) },
  { z: -9.852, pts: fwd(oval(0.017, -0.255, 0.0165, 0.014)) },
  { z: -9.84, pts: fwd(oval(0.0265, -0.2545, 0.025, 0.022)) },
  { z: -9.82, pts: fwd(oval(0.038, -0.254, 0.0365, 0.0325)) },
  { z: -9.76, pts: fwd(oval(0.068, -0.252, 0.067, 0.061)) },
  { z: -9.66, pts: fwd(oval(0.114, -0.247, 0.1125, 0.1045)) },
  { z: -9.5, pts: fwd(oval(0.175, -0.227, 0.1685, 0.164)) },
  { z: -9.36, pts: fwd(oval(0.218, -0.205, 0.206, 0.212)) },
  { z: -8.86, pts: fwd(oval(0.36, -0.157, 0.347, 0.348)) },
  { z: -8.36, pts: fwd(oval(0.462, -0.103, 0.464, 0.461)) },
  { z: -7.86, pts: fwd(oval(0.531, -0.043, 0.554, 0.559)) },
  { z: -7.4, pts: fwd(oval(0.58, 0.038, 0.592, 0.655)) },
  // the forebody: an egg, widest a little above the middle, its top a straight slope from the radome's joint to
  // the windscreen
  { z: -7.1, pts: fwd([[0, -0.62], [0.187, -0.585], [0.375, -0.468], [0.497, -0.3], [0.572, -0.11], [0.596, 0.08], [0.588, 0.21], [0.545, 0.35], [0.455, 0.48], [0.335, 0.593], [0.185, 0.673], [0, 0.707]]) },
  { z: -6.8, pts: fwd([[0, -0.617], [0.19, -0.583], [0.38, -0.466], [0.505, -0.297], [0.585, -0.08], [0.616, 0.12], [0.608, 0.25], [0.56, 0.395], [0.475, 0.53], [0.345, 0.655], [0.19, 0.745], [0, 0.78]]) },
  { z: -6.5, pts: fwd([[0, -0.612], [0.19, -0.582], [0.382, -0.466], [0.512, -0.292], [0.597, -0.05], [0.631, 0.15], [0.622, 0.29], [0.575, 0.44], [0.48, 0.595], [0.36, 0.735], [0.235, 0.812], [0, 0.848]]) },
  // the coaming under the windscreen (closed: the glareshield sits on it), then the front cockpit's well opens
  // under the glass
  { z: -6.2, pts: fwd([[0, -0.605], [0.19, -0.58], [0.385, -0.464], [0.52, -0.288], [0.61, -0.05], [0.644, 0.18], [0.636, 0.325], [0.589, 0.475], [0.492, 0.635], [0.392, 0.785], [0.3, 0.822], [0, 0.842]]) },
  // the canopy rail, following the glass edge as it widens
  { z: -5.75, pts: fwd([[0, -0.6], [0.19, -0.577], [0.386, -0.458], [0.513, -0.294], [0.609, -0.06], [0.652, 0.2], [0.647, 0.36], [0.601, 0.53], [0.512, 0.678], [0.44, 0.807], [0.33, 0.74], [0, 0.66]]) },
  { z: -5.0, pts: fwd([[0, -0.592], [0.195, -0.565], [0.39, -0.443], [0.511, -0.286], [0.612, -0.045], [0.653, 0.21], [0.654, 0.4], [0.617, 0.585], [0.539, 0.74], [0.491, 0.912], [0.375, 0.54], [0, 0.4]]) },
  { z: -4.35, pts: fwd([[0, -0.583], [0.195, -0.557], [0.39, -0.437], [0.51, -0.28], [0.606, -0.045], [0.648, 0.21], [0.653, 0.4], [0.627, 0.59], [0.557, 0.765], [0.491, 0.98], [0.38, 0.56], [0, 0.42]]) },
  { z: -3.9, pts: fwd([[0, -0.582], [0.2, -0.555], [0.4, -0.43], [0.508, -0.275], [0.6, -0.04], [0.637, 0.2], [0.642, 0.4], [0.62, 0.6], [0.552, 0.79], [0.479, 1.033], [0.392, 0.62], [0, 0.45]]) },
  // (from here back the points slide down the wall to where the channel's floor will start)
  { z: -3.75, pts: [[0, -0.583], [0.2, -0.556], [0.4, -0.43], [0.508, -0.273], [0.598, -0.037], [0.631, 0.167], [0.636, 0.32], [0.635, 0.384], [0.633, 0.444], [0.629, 0.506], [0.622, 0.57], [0.605, 0.647], [0.571, 0.749], [0.536, 0.84], [0.503, 0.933], [0.472, 1.052], [0.388, 0.62], [0, 0.45]] },
  { z: -3.6, pts: [[0, -0.584], [0.2, -0.556], [0.4, -0.43], [0.508, -0.272], [0.596, -0.033], [0.626, 0.133], [0.629, 0.24], [0.629, 0.292], [0.629, 0.342], [0.628, 0.393], [0.626, 0.45], [0.62, 0.539], [0.597, 0.669], [0.56, 0.785], [0.514, 0.904], [0.466, 1.062], [0.384, 0.63], [0, 0.45]] },
  { z: -3.45, pts: [[0, -0.585], [0.2, -0.557], [0.4, -0.43], [0.508, -0.27], [0.594, -0.03], [0.622, 0.1], [0.624, 0.16], [0.624, 0.2], [0.624, 0.24], [0.623, 0.28], [0.622, 0.33], [0.62, 0.43], [0.61, 0.59], [0.581, 0.73], [0.527, 0.875], [0.457, 1.08], [0.378, 0.65], [0, 0.46]] },
  { z: -3.0, pts: [[0, -0.591], [0.2, -0.565], [0.403, -0.435], [0.517, -0.24], [0.59, -0.02], [0.606, 0.04], [0.609, 0.08], [0.612, 0.105], [0.613, 0.125], [0.612, 0.145], [0.611, 0.165], [0.609, 0.25], [0.599, 0.56], [0.566, 0.74], [0.505, 0.89], [0.407, 1.125], [0.338, 0.75], [0, 0.54]] },
  // the channel's floor: a wedge that comes out between the body and the intake at z -3 and climbs aft
  { z: -2.8, pts: [[0, -0.594], [0.2, -0.566], [0.407, -0.435], [0.518, -0.235], [0.588, -0.02], [0.6, 0.06], [0.606, 0.11], [0.715, 0.2], [0.713, 0.247], [0.69, 0.264], [0.622, 0.268], [0.604, 0.29], [0.584, 0.59], [0.548, 0.755], [0.484, 0.905], [0.362, 1.169], [0.29, 0.97], [0, 0.8]] },
  // (the rim turns up here to the glass's end)
  { z: -2.67, pts: [[0, -0.596], [0.2, -0.565], [0.412, -0.425], [0.519, -0.225], [0.583, -0.007], [0.595, 0.086], [0.602, 0.149], [0.714, 0.265], [0.712, 0.313], [0.69, 0.328], [0.61, 0.331], [0.595, 0.348], [0.573, 0.61], [0.534, 0.768], [0.467, 0.918], [0.322, 1.211], [0.25, 1.06], [0, 0.95]] },
  { z: -2.6, pts: [[0, -0.597], [0.2, -0.564], [0.415, -0.42], [0.52, -0.22], [0.58, 0], [0.592, 0.1], [0.6, 0.17], [0.714, 0.3], [0.712, 0.348], [0.69, 0.362], [0.603, 0.365], [0.59, 0.379], [0.567, 0.62], [0.527, 0.775], [0.458, 0.925], [0.292, 1.254], [0.215, 1.15], [0, 1.07]] },
  { z: -2.53, pts: [[0, -0.597], [0.2, -0.564], [0.418, -0.415], [0.521, -0.215], [0.579, 0.005], [0.591, 0.11], [0.6, 0.185], [0.712, 0.32], [0.71, 0.366], [0.69, 0.38], [0.601, 0.383], [0.587, 0.396], [0.562, 0.63], [0.52, 0.782], [0.425, 0.982], [0.235, 1.298], [0.16, 1.25], [0, 1.21]] },
  // the glass ends here: the turtle deck meets its top and falls away behind it in the louvred panel
  { z: -2.46, pts: [[0, -0.598], [0.2, -0.564], [0.422, -0.41], [0.522, -0.21], [0.577, 0.01], [0.589, 0.12], [0.6, 0.2], [0.71, 0.34], [0.708, 0.384], [0.69, 0.397], [0.598, 0.4], [0.585, 0.413], [0.557, 0.64], [0.5, 0.815], [0.335, 1.105], [0.12, 1.328], [0.055, 1.337], [0, 1.34]] },
  { z: -2.34, pts: [[0, -0.599], [0.2, -0.563], [0.428, -0.4], [0.525, -0.2], [0.575, 0.02], [0.587, 0.13], [0.598, 0.22], [0.708, 0.355], [0.706, 0.399], [0.689, 0.412], [0.594, 0.415], [0.581, 0.428], [0.551, 0.65], [0.475, 0.855], [0.335, 1.06], [0.17, 1.243], [0.08, 1.286], [0, 1.3]] },
  { z: -2.0, pts: [[0, -0.601], [0.2, -0.568], [0.42, -0.43], [0.54, -0.26], [0.582, 0.0], [0.59, 0.16], [0.597, 0.28], [0.7, 0.415], [0.698, 0.459], [0.68, 0.471], [0.579, 0.474], [0.566, 0.487], [0.539, 0.645], [0.493, 0.785], [0.42, 0.907], [0.3, 1.03], [0.16, 1.096], [0, 1.12]] },
  { z: -1.6, pts: [[0, -0.6], [0.2, -0.572], [0.36, -0.505], [0.55, -0.385], [0.59, -0.12], [0.592, 0.2], [0.59, 0.36], [0.697, 0.485], [0.695, 0.529], [0.675, 0.54], [0.561, 0.543], [0.548, 0.554], [0.523, 0.638], [0.481, 0.757], [0.401, 0.882], [0.285, 0.987], [0.15, 1.046], [0, 1.068]] },
  { z: -1.2, pts: [[0, -0.598], [0.2, -0.574], [0.4, -0.528], [0.6, -0.46], [0.63, -0.12], [0.595, 0.2], [0.6, 0.42], [0.692, 0.54], [0.69, 0.585], [0.67, 0.596], [0.546, 0.6], [0.53, 0.608], [0.496, 0.659], [0.455, 0.747], [0.384, 0.847], [0.28, 0.931], [0.15, 0.985], [0, 1.007]] },
  // (the channel closes on the deck)
  { z: -0.9, pts: [[0, -0.596], [0.2, -0.575], [0.42, -0.542], [0.62, -0.52], [0.66, -0.12], [0.6, 0.2], [0.62, 0.46], [0.74, 0.6], [0.735, 0.621], [0.705, 0.632], [0.552, 0.634], [0.514, 0.64], [0.475, 0.668], [0.44, 0.732], [0.374, 0.817], [0.275, 0.893], [0.15, 0.942], [0, 0.963]] },
  { z: -0.62, pts: [[0, -0.593], [0.24, -0.578], [0.48, -0.63], [0.78, -0.62], [0.87, -0.26], [0.85, 0.05], [0.87, 0.34], [0.86, 0.605], [0.84, 0.625], [0.77, 0.635], [0.61, 0.641], [0.54, 0.65], [0.476, 0.674], [0.427, 0.718], [0.355, 0.79], [0.26, 0.858], [0.14, 0.902], [0, 0.919]] },
  // (the lower points are inside the trunk, on their way out to the nacelle; underneath, a flat channel 0.4 m wide
  // runs back between the engine trunks, its sides stepping down 0.2 m to them)
  { z: -0.3, pts: [[0, -0.589], [0.3, -0.586], [0.56, -0.745], [1.003, -0.74], [1.18, -0.405], [1.221, -0.094], [1.223, 0.202], [1.16, 0.59], [1.1, 0.615], [0.96, 0.631], [0.64, 0.641], [0.545, 0.653], [0.477, 0.677], [0.42, 0.711], [0.345, 0.773], [0.25, 0.833], [0.14, 0.87], [0, 0.885]] },
  // the body takes over the intake trunks (wrapping their top corner clear of it); the deck runs on to the engine
  // bays and the spine falls away to the tail
  { z: 0.4, pts: [[0, -0.587], [0.27, -0.592], [0.5, -0.808], [1.32, -0.814], [1.86, -0.74], [1.95, -0.44], [1.93, -0.1], [1.95, 0.36], [1.87, 0.5], [1.6, 0.59], [1.12, 0.615], [0.7, 0.62], [0.545, 0.637], [0.455, 0.656], [0.36, 0.693], [0.255, 0.74], [0.14, 0.783], [0, 0.8]] },
  // (the bay doors bulge a little for the wheels behind them)
  { z: 0.85, pts: [[0, -0.587], [0.235, -0.594], [0.425, -0.83], [1.2, -0.842], [1.855, -0.73], [1.945, -0.437], [1.93, -0.103], [1.95, 0.356], [1.878, 0.502], [1.6, 0.581], [1.12, 0.599], [0.7, 0.604], [0.543, 0.617], [0.449, 0.632], [0.348, 0.66], [0.241, 0.698], [0.128, 0.734], [0, 0.752]] },
  { z: 1.5, pts: [[0, -0.586], [0.175, -0.595], [0.385, -0.786], [1.46, -0.782], [1.849, -0.717], [1.939, -0.432], [1.93, -0.108], [1.95, 0.35], [1.89, 0.505], [1.6, 0.568], [1.12, 0.577], [0.7, 0.58], [0.54, 0.588], [0.44, 0.598], [0.33, 0.613], [0.22, 0.638], [0.11, 0.664], [0, 0.684]] },
  // the engine humps start as points at z ~2.2 and widen aft, each with a crisp foot on both sides; between them a
  // flat valley with a low ridge down its middle that dies out at z 3.4
  { z: 2.15, pts: [[0, -0.586], [0.15, -0.592], [0.363, -0.786], [1.46, -0.78], [1.843, -0.703], [1.932, -0.429], [1.943, -0.112], [1.946, 0.322], [1.883, 0.487], [1.55, 0.546], [1.12, 0.547], [0.92, 0.549], [0.74, 0.552], [0.58, 0.551], [0.4, 0.557], [0.23, 0.578], [0.1, 0.607], [0, 0.621]] },
  { z: 2.5, pts: [[0, -0.586], [0.14, -0.592], [0.35, -0.785], [1.46, -0.773], [1.839, -0.695], [1.928, -0.427], [1.947, -0.115], [1.943, 0.303], [1.877, 0.473], [1.5, 0.524], [1.04, 0.525], [0.97, 0.533], [0.86, 0.565], [0.7, 0.579], [0.55, 0.558], [0.42, 0.533], [0.2, 0.548], [0, 0.588]] },
  { z: 2.8, pts: [[0, -0.585], [0.135, -0.592], [0.345, -0.782], [1.46, -0.768], [1.836, -0.691], [1.926, -0.425], [1.945, -0.117], [1.938, 0.284], [1.87, 0.455], [1.5, 0.508], [1.11, 0.511], [1.03, 0.53], [0.9, 0.577], [0.7, 0.602], [0.52, 0.574], [0.385, 0.522], [0.2, 0.52], [0, 0.545]] },
  { z: 3.3, pts: [[0, -0.582], [0.13, -0.59], [0.34, -0.774], [1.46, -0.757], [1.83, -0.68], [1.92, -0.42], [1.94, -0.12], [1.93, 0.25], [1.86, 0.43], [1.5, 0.483], [1.185, 0.487], [1.1, 0.52], [0.95, 0.587], [0.7, 0.624], [0.465, 0.573], [0.325, 0.505], [0.25, 0.488], [0, 0.493]] },
  // the engine bays: two nacelles (round, on the nozzle axes), their outer sides inside the tail booms,
  // the conformal tanks' tails on them till 4.9, a shallow valley between them on top and a keel
  // between them underneath; they end round the nozzles' roots. The valley's floor is flat, above and below, 0.4 m
  // wide over the wing narrowing to 0.15 on top and widening to 0.3 underneath (close scans of the 3D model)
  { z: 3.85, pts: [[0, -0.57], [0.12, -0.584], [0.33, -0.76], [1.1, -0.787], [1.57, -0.71], [1.81, -0.46], [1.87, -0.13], [1.83, 0.18], [1.64, 0.41], [1.4, 0.444], [1.245, 0.451], [1.15, 0.503], [0.97, 0.6], [0.71, 0.649], [0.44, 0.588], [0.277, 0.487], [0.213, 0.447], [0, 0.445]] },
  { z: 4.4, pts: [[0, -0.546], [0.1, -0.559], [0.26, -0.727], [0.72, -0.779], [1.3, -0.735], [1.7, -0.5], [1.8, -0.14], [1.72, 0.1], [1.47, 0.408], [1.335, 0.408], [1.225, 0.447], [1.12, 0.529], [0.95, 0.615], [0.72, 0.662], [0.46, 0.609], [0.265, 0.487], [0.165, 0.412], [0, 0.41]] },
  // (the deck beside each hump stays level out to the wing's root, as on the 3D model: it fell away 5 cm short of it, and
  // left a dark slit along the wing)
  { z: 4.95, pts: [[0, -0.516], [0.095, -0.528], [0.26, -0.696], [0.72, -0.754], [1.238, -0.716], [1.641, -0.357], [1.704, -0.034], [1.6, 0.19], [1.47, 0.363], [1.345, 0.363], [1.25, 0.418], [1.095, 0.55], [0.95, 0.625], [0.707, 0.673], [0.394, 0.587], [0.232, 0.464], [0.121, 0.367], [0, 0.363]] },
  { z: 5.3, pts: aft([[0, -0.491], [0.095, -0.501], [0.26, -0.669], [0.72, -0.734], [1.22, -0.69], [1.6, -0.28], [1.64, 0.02], [1.45, 0.2], [1.26, 0.405], [0.95, 0.627], [0.7, 0.676], [0.36, 0.568], [0.21, 0.437], [0.1, 0.334], [0, 0.329]]) },
  { z: 6.3, pts: aft([[0, -0.381], [0.11, -0.383], [0.25, -0.54], [0.72, -0.662], [1.09, -0.567], [1.4, -0.27], [1.47, -0.02], [1.34, 0.17], [1.15, 0.447], [0.92, 0.587], [0.7, 0.632], [0.36, 0.536], [0.16, 0.338], [0.085, 0.218], [0, 0.216]]) },
  { z: 6.9, pts: aft([[0, -0.301], [0.15, -0.307], [0.27, -0.447], [0.72, -0.612], [1.06, -0.492], [1.28, -0.2], [1.32, -0.01], [1.27, 0.14], [1.09, 0.442], [0.88, 0.564], [0.7, 0.593], [0.36, 0.498], [0.16, 0.286], [0.075, 0.142], [0, 0.137]]) },
  // (z = AFT_END)
  { z: 7.05, pts: aft([[0, -0.285], [0.16, -0.288], [0.27, -0.43], [0.72, -0.606], [1.05, -0.472], [1.26, -0.2], [1.305, 0], [1.25, 0.15], [1.07, 0.44], [0.875, 0.556], [0.7, 0.585], [0.36, 0.486], [0.16, 0.262], [0.075, 0.121], [0, 0.116]]) },
]);
// (smooth all round: a single-sample crease on the shoulder ledge also ran a
// straight facet down the round radome, where the same two points sit)
const BODY_SUB = [4, 3, 3, 3, 2, 3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 4];

// The two-seat bubble off the three-view: the windscreen rises from the
// coaming 3.3 m behind the nose tip, the crown is 1.8 m above the tip over
// the bow between the cockpits, and the glass ends a metre and a half behind
// the rear seat where the turtle deck rises under it, closing in plan to a
// rounded point that tucks into the deck (as in photos from above; a long thin
// tail lying on the spine behind that read as a strange sliver).
// The rail runs level beside the windscreen, then climbs all the way back, faster beside the rear seat.
// (the crown and the glass's end are off a side photo of an F-15EX with its camera solved, the 3D model within
// 5 cm of it: the crown peaks at 1.66 m over the front seat's back. The rail is the mean of a photo (Kadena, 2026) and
// the 3D model, 2-4 cm apart. Its tail is off two more side photos of F-15EXs, right and left, and the 3D model: the sill
// runs on low to z -2.67, turns up there and climbs straight to the glass's end at z -2.46. Head-on the glass follows a
// photo of the real jet within 1 cm.)
const CROWN = curve([[-6.56, 0.835], [-6.36, 0.965], [-5.86, 1.245], [-5.36, 1.475], [-4.86, 1.612], [-4.36, 1.662], [-3.86, 1.65], [-3.36, 1.585], [-2.86, 1.468], [-2.6, 1.388], [-2.48, 1.343], [-2.4, 1.312]]);
const RAIL = curve([[-6.56, 0.785], [-6.3, 0.772], [-5.8, 0.768], [-5.55, 0.785], [-5.3, 0.832], [-5, 0.876], [-4.5, 0.93], [-4.05, 0.972], [-3.4, 1.05], [-3.2, 1.069], [-3.0, 1.089], [-2.9, 1.108], [-2.8, 1.133], [-2.71, 1.159], [-2.67, 1.175], [-2.63, 1.199], [-2.6, 1.218], [-2.53, 1.262], [-2.46, 1.303]]);
// (the windscreen rounded in plan at the front, as on the jet)
const CANOPY_W = curve([[-6.56, 0.19], [-6.42, 0.285], [-6.2, 0.368], [-5.85, 0.428], [-5.5, 0.463], [-5.15, 0.487], [-4.6, 0.493], [-4.2, 0.487], [-3.9, 0.478], [-3.6, 0.464], [-3.3, 0.445], [-3, 0.405], [-2.8, 0.36], [-2.67, 0.32], [-2.6, 0.29], [-2.55, 0.247], [-2.5, 0.18], [-2.47, 0.11], [-2.46, 0.07]]);
// the glass's section: an arch, not a box -- head-on the windscreen's sides lean in from the sill
// and curve over into a rounded top, the bubble behind it a little fuller, rounder still at the tail
const CANOPY_N = curve([[-6.56, 1.8], [-6.05, 1.8], [-5.75, 1.88], [-5.4, 2.05], [-5, 2.25], [-4.6, 2.34], [-4.2, 2.36], [-3.9, 2.28], [-3.3, 2.02], [-3, 1.88], [-2.65, 1.75], [-2.4, 1.75]]);
/**
 * The windscreen's rear frame and the bow between the cockpits: the mean of two side photos of real F-15EXs with their
 * cameras solved and the 3D model, which lie within 5 cm of it. Both lean: the foot is at ARCH_Z or BOW_Z, and the frame
 * goes ARCH_LEAN or BOW_LEAN m forward per metre up.
 */
const ARCH_Z = -5.54;
const ARCH_LEAN = 0.2;
const BOW_Z = -4.03;
const BOW_LEAN = 0.1;
const CANOPY: Section[] = [-6.56, -6.45, -6.3, -6.05, -5.75, ARCH_Z, -5.25, -5.0, -4.6, -4.3, BOW_Z, -3.6, -3.3, -3.0, -2.8, -2.71, -2.67, -2.63, -2.58, -2.53, -2.5, -2.48, -2.468, -2.46].map((z, i, all) => {
  const y = RAIL(z) + 0.03;
  const last = i === all.length - 1;
  return { z, w: CANOPY_W(z), top: Math.max(0.01, CROWN(z) - y), bot: last ? 0.01 : 0.03, y, n: CANOPY_N(z) };
});
// (where the seats and helmets are on that photo and the 3D model, both seats at the same height)
const EYE_FRONT = new THREE.Vector3(0, 1.24, -4.96);
const EYE_REAR = new THREE.Vector3(0, 1.28, -3.38);

// Planforms (body frame x, z)
// The wing, laid over the published three-view in true scale (right wing): a
// 45-degree leading edge that meets the trunk's outer wall half a metre behind
// the canopy and fairs forward into it, the flaps' trailing edge straight
// across, the ailerons' sweeping back 15.6 degrees from the kink, and the
// clipped tip cap, raked 30 degrees. 57.7 m2 to the centre line (the jet's
// reference area is 56.5), 13.05 m span. The root runs on inside the trunk,
// the body and the boom (from z -1.15 to 5.17 at x 1.45, at the same height as
// before), so the junction never opens.
// (both edges between the three-view, which has them at -2.4 and 5.17, and the 3D model: -2.48 and 5.22)
const WING_LE0 = -2.45; // the leading edge: z = x + WING_LE0
const WING_TE = 5.19; // the flaps' trailing edge
const WING_KINK = 4.05; // the trailing-edge kink between flap and aileron
const WING_TE_SWEEP = 0.279; // the ailerons' trailing edge: dz per metre of span
const WING_CAP = 5.78; // the tip cap's joint
// the tip: its short streamwise edge at x from le to rake, then the raked edge in to the trailing corner at cornerX
const WING_TIP = { x: 6.475, le: 4.025, rake: 4.577, cornerX: 5.84 }; // (its rounded edge adds 5 cm: 13.05 m across)
/** the trailing edge's z at span x (on the tip cap, the line the raked edge cuts off) */
const wingTE = (x: number) => WING_TE + Math.max(0, x - WING_KINK) * WING_TE_SWEEP;
/**
 * thickness / chord as the section builder takes it: 5.9% at the root (NACA 64A(.055)5.9; other lists say
 * 64A006.6, and the 3D model is thinner still, 5.1%) thinning to 64A203 at the tip (the builder makes a section half as thick as its t, so these are twice the real ratios)
 */
const wingT = (x: number) => 2 * (0.059 - 0.029 * Math.min(1, Math.max(0, (x - 1.9) / (WING_TIP.x - 1.9))));
/**
 * Inboard of x 2.06 the wing keeps its crest level with the deck behind the trunks instead of thickening
 * on with its chord, and sinks just under the deck at x 1.6: wing and deck make one surface there, as on
 * the jet (a root thinned to meet the trunk's side wall read far too thin head-on; at full thickness the
 * root rose through the deck as a plate).
 */
const WING_CREST = (x: number) => wingY(2.06) + (wingT(2.06) * (wingTE(2.06) - 2.06 - WING_LE0)) / 4 - (2.06 - x) * 0.012;
/**
 * the chord plane: level with the fuselage's top, as on the jet, with 0.9 degrees of anhedral. (It sat 15 cm
 * lower. The leading edge is 0.40 m up at the root and 0.32 at half span on the photo with its camera solved,
 * 0.37 on one from straight ahead, 0.39 on the player's 3D model.)
 */
const wingY = (x: number) => (x < 2 ? 0.4 - (x - 1.45) * 0.0182 : 0.39 - (x - 2) * 0.0155);
const wingSt = (x: number, le = x + WING_LE0, te = wingTE(x)): WingStation => ({ x, le, te, y: wingY(x), t: x < 2.06 ? (4 * (WING_CREST(x) - wingY(x))) / (te - le) : wingT(x) });
/**
 * The tip cap's raked edge in plan, [x, z] from its outer end (the aft end of the tip's short streamwise
 * edge) to the trailing corner: a straight cut, its edge rounded over the wing's half thickness there
 * (1-2 cm, so a marking drawn along this line sits on the rounded edge's top).
 */
const WING_RAKE: [P2, P2] = [[WING_TIP.x, WING_TIP.rake], [WING_TIP.cornerX, wingTE(WING_TIP.cornerX)]];
/** the raked edge of the tip cap (z of the cut at span x; behind the trailing edge inboard of the corner) */
const wingRake = (x: number) => {
  const [[x1, z1], [x0, z0]] = WING_RAKE;
  return x <= x0 ? wingTE(x) + 0.05 : z0 + ((x - x0) / (x1 - x0)) * (z1 - z0);
};
/** conical camber: the leading edge droops more and more toward the tip */
const wingDroop = (x: number) => 0.02 * (wingTE(x) - x - WING_LE0) * Math.min(1, Math.max(0, (x - 2.1) / (WING_TIP.x - 2.1)));
/** the wing's twist: its trailing edge hangs 5 cm low at the root, fading out 4.7 m out (the 3D model) */
const wingWash = (x: number) => Math.max(0, 4.7 - Math.max(2, x)) * 0.0205;
/**
 * The wing's blunt, drooped front edge, as the 3D model has it (within 0.5 cm of close scans of it from x 2.2 to 6.3): d m
 * behind the straight 45-degree line it is this much [further forward, lower, thicker from the middle], all of it gone by half chord.
 */
const EDGE_THICK = curve([[2.2, 0.0235], [3, 0.0205], [3.5, 0.018], [4.5, 0.0155], [5.5, 0.0125], [6, 0.011], [6.5, 0.01]]);
const EDGE_DROP = curve([[2.2, 0.047], [2.6, 0.0385], [3, 0.033], [3.5, 0.0295], [4, 0.0255], [4.5, 0.023], [5, 0.0235], [5.5, 0.0255], [6, 0.0295], [6.5, 0.033]]);
const EDGE_RUN = curve([[2.2, 0.42], [3.5, 0.42], [4, 0.46], [4.5, 0.55], [5, 0.85], [5.5, 1.05], [6.5, 1.2]]);
const EDGE_FWD = 0.035;
const wingEdge = (x: number, d: number, chord: number): readonly [number, number, number] => {
  const fade = 1 - sstep(0.2 * chord, 0.5 * chord, d), near = 1 - Math.min(1, d / 0.15);
  return [EDGE_FWD * near * near, EDGE_DROP(x) * Math.exp(-d / EDGE_RUN(x)) * fade, EDGE_THICK(x) * Math.exp(-d / 0.35) * Math.min(1, Math.pow(d / 0.05, 0.6)) * fade];
};
const WING_OPT = { chordPts: 34, thickPos: 0.4, droop: wingDroop, washDrop: wingWash, edge: wingEdge };
// the leading edge's fillet into the trunk's outer wall: a quadratic from inside the trunk round the corner
// where the straight edge would meet the wall, out onto the straight edge; it crosses the wall at z -0.59
// at 33 degrees instead of 45 (a fillet tangent to the wall ran forward along it as a thin blade)
const WING_FILLET: WingStation[] = [0, 0.3, 0.42, 0.5, 0.58, 0.7, 0.85, 1].map((u) => {
  const p0: P2 = [1.7, -0.9], c: P2 = [1.86, 1.86 + WING_LE0], p2: P2 = [2.06, 2.06 + WING_LE0];
  const a = (1 - u) * (1 - u), b = 2 * u * (1 - u), d = u * u;
  return wingSt(a * p0[0] + b * c[0] + d * p2[0], a * p0[1] + b * c[1] + d * p2[1]);
});
const WING: WingStation[] = [
  // (inside the trunk and the body)
  wingSt(1.45, -1.15),
  ...WING_FILLET,
  wingSt(WING_KINK),
  wingSt(WING_TIP.cornerX),
  wingSt(WING_TIP.x, WING_TIP.le, WING_TIP.rake),
];
// (the flap starts at the boom's outer wall, x 2.05, which runs straight from z 3.4 to the stab)
const FLAP = { x0: 2.05, x1: WING_KINK, hinge: (_x: number) => 4.555 };
const AIL = { x0: WING_KINK, x1: WING_CAP, hinge: (x: number) => 4.555 + (x - WING_KINK) * 0.38 };
const STAB_Y = -0.09;
const STAB: WingStation[] = [
  // the inboard leading edge at 49 deg from the boom to the dogtooth 2.7 m out, where a notch steps forward
  // 0.3 m to the outboard leading edge running out to the tip's corner 4.3 m out (28 ft 3 in across, the
  // published figure); the tip raked back inboard to the trailing edge, which sweeps back 13 deg to it and
  // ends the jet: 19.45 m (63.8 ft) behind the nose. Root inside the boom's side wall. No dihedral.
  // 12 cm thick at the root and 8 cm 3.8 m out (the 3D model; they were half that).
  { x: 1.74, le: 5.91, te: 9.12, y: STAB_Y, t: 0.077 },
  { x: 2.7, le: 7.02, te: 9.335, y: STAB_Y, t: 0.093 },
  { x: 2.81, le: 6.74, te: 9.36, y: STAB_Y, t: 0.081 },
  { x: 3.74, le: 7.86, te: 9.575, y: STAB_Y, t: 0.097 },
  { x: 3.86, le: 8.01, te: 9.585, y: STAB_Y, t: 0.101 },
  { x: 3.98, le: 8.15, te: 9.49, y: STAB_Y, t: 0.112 },
  { x: 4.15, le: 8.37, te: 9.2, y: STAB_Y, t: 0.135 },
  { x: 4.25, le: 8.52, te: 9.02, y: STAB_Y, t: 0.12 },
  { x: 4.305, le: 8.62, te: 8.86, y: STAB_Y, t: 0.06 },
];
const STAB_PIVOT_Z = 7.62;
// fin in its own frame: x = height above FIN_ROOT.y, (le, te) in body z. Off photos of the F-15EX's tail, the
// camera solved (leading edge at the boom z 5.20, trailing edge 8.13; at the tip 7.5 and 8.3), and two scans of the 3D
// model the player chose: the leading edge sweeps back 36.7 deg, the trailing edge leans back 3.5. Its area
// comes out at 6.0 m2 (62.6 sq ft, 5.8 m2, published). The three-view this used to follow has it 0.6 m
// further aft and swept 40 deg; the photos rule that out.
const FIN: WingStation[] = [
  // (14 cm thick at the root, 4 cm at the tip: the 3D model)
  { x: 0, le: 5.08, te: 8.145, t: 0.096 },
  { x: 3.23, le: 7.515, te: 8.37, t: 0.098 },
];
// (toe: each fin's front edge stands 6 cm further out than its rear edge at the root, as on the 3D model)
const FIN_ROOT = { x: 1.745, y: 0.25, cant: 0, toe: 1.25, toeZ: 8.15 };
// The intake mouth, outside: 0.8 m wide and 1.36 m tall (off a head-on photo, perspective taken out),
// its inner wall in line with the radome's edge, its top level with the shoulder beside the cockpit,
// the top corners nearly square, the bottom ones rounded. The top lip (the first ramp's leading edge)
// is the front of the mouth; the side plates' leading edges sweep back from it ~64 degrees (3D model,
// user1/user2 and side photos) to the cowl lip 2.1 m further aft, whose bottom 0.15 m stands upright (close scan), so from the side and the front
// quarter the mouth is a deep raked scoop under the ramp. The mouth at height y lies at
// z = INTAKE_MOUTH + INTAKE_RAKE(y) (INTAKE_MOUTH: the cowl lip, at the mouth's bottom MW.y0).
// (The capsule in front of the hinge nods down in flight: it is drawn 3 degrees down, the top lip 0.53 m up at
// z -4.4, as on the 3D model the player chose. On a photo of the jet in flight with its camera solved it is
// nodded further: 0.34 m up at z -4.2.)
const MW = { x0: 0.69, x1: 1.49, y0: -0.65, y1: 0.53 };
const INTAKE_SWEEP = 2.05;
const INTAKE_MOUTH = -2.32;
/** the cowl lip stands upright up to here (the rake starts at this height, rounded over 12 cm) */
const INTAKE_LIP_TOP = -0.47;
const INTAKE_RAKE = (y: number) => {
  const d = y - INTAKE_LIP_TOP;
  return -INTAKE_SWEEP * (d < -0.06 ? 0 : d > 0.06 ? d : ((d + 0.06) * (d + 0.06)) / 0.24);
};
/** how far behind the cowl lip the rake has faded out of the trunk's skin and duct (longer than the rake itself) */
const INTAKE_FADE = 3.4;
// the rudder: the lower half of the trailing edge, its hinge leaning back more than the edge (both photos)
const RUDDER = { h0: 0.3, h1: 1.76, hinge: (h: number) => 7.37 + (h - 0.3) * 0.247 };
// the engines: the nozzle axes and the bare nozzles (from the sync ring to the exit); the body ends
// round the nozzle roots, just inside them
// (the axis, the 1.14 m ring and the exit at z 7.96 are off the close scan of the player's 3D model; its photos agree)
const NOZ = { x: 0.72, y: -0.01, z0: 6.98, z1: 7.96, r0: 0.583, r1: 0.48, floor: 5.68 };
const AFT_END = 7.05; // (the BODY's last key)
/** as far from an engine's axis the body's end still is that engine's round cowl (m); beyond it the shelf and the booms start */
const PLATE_R = 0.7;
// Tail booms outboard of the engines (right side): they start inside the body at the trunk's end (z 2.4), their
// top runs back level with the wing's root and falls gently to 0.25 m up beside the fin; the outer wall stands
// at the flap's root end (x 2.05) and comes in behind it to 1.78 at the stabilator's root. Behind the fin the
// F-15EX carries the EPAWSS fairing: a deep box, its end cut off square at z 9.0 (see EPAWSS below), where the
// older jets have a pointed stinger. Inner and outer wall x, top and bottom y, and how round the corners are
// (0 square .. 1 a full radius).
// The section behind the wing is a wedge, not a box: from a narrow top beside the fin the inner face slopes down and
// in to a nose low against the nozzle, and only over the last half metre does it fill out to the square end (the
// close scan of the player's 3D model, and photos of the jet landing at Kadena). Its inner side: the nose (x, y), the middle
// of the slope (x, y), and the x of the top's inner edge.
const BOOM_XI = curve([[2.4, 1.6], [3.0, 1.52], [3.6, 1.48], [4.4, 1.43], [5.0, 1.35], [5.9, 1.32], [6.3, 1.33], [6.6, 1.335], [6.9, 1.32], [7.2, 1.28], [7.8, 1.27], [8.2, 1.37], [8.6, 1.5], [8.8, 1.57], [8.93, 1.597], [9.0, 1.6]]);
const BOOM_YI = curve([[2.4, 0.2], [3.0, 0.28], [4.0, 0.33], [5.0, 0.335], [5.9, 0.25], [6.3, 0.2], [6.6, 0.16], [6.9, 0.11], [7.2, 0.03], [7.4, -0.03], [7.8, -0.09], [8.2, -0.08], [8.6, -0.03], [8.8, 0.02], [9.0, 0.06]]);
const BOOM_XM = curve([[2.4, 1.65], [3.0, 1.6], [4.4, 1.53], [5.0, 1.46], [5.7, 1.61], [6, 1.57], [6.3, 1.51], [6.6, 1.5], [7.8, 1.5], [8.2, 1.5], [8.6, 1.555], [8.8, 1.585], [9.0, 1.603]]);
const BOOM_YM = curve([[2.4, 0.28], [3.0, 0.35], [4.0, 0.41], [5.0, 0.355], [5.7, 0.291], [6, 0.262], [6.3, 0.227], [6.6, 0.2], [6.9, 0.17], [7.2, 0.132], [7.5, 0.088], [7.8, 0.044], [8.1, 0.016], [8.4, 0.02], [8.6, 0.055], [8.8, 0.13], [9.0, 0.17]]);
const BOOM_XT = curve([[2.4, 1.7], [3.0, 1.68], [4.4, 1.63], [5.0, 1.64], [5.7, 1.69], [7.2, 1.69], [7.8, 1.69], [8.2, 1.7], [8.6, 1.67], [8.8, 1.645], [9.0, 1.635]]);
const BOOM_XO = curve([[2.4, 1.8], [3.0, 1.86], [3.4, 2.04], [5.12, 2.05], [5.6, 2.05], [6.0, 2.03], [6.4, 1.98], [6.8, 1.91], [7.2, 1.84], [7.6, 1.805], [8.0, 1.785], [9.0, 1.78]]);
const BOOM_T = curve([[2.4, 0.3], [2.9, 0.38], [3.4, 0.42], [3.9, 0.43], [4.4, 0.405], [5.0, 0.356], [5.4, 0.32], [5.7, 0.315], [6, 0.336], [6.3, 0.348], [7.2, 0.348], [7.5, 0.312], [7.8, 0.264], [8.1, 0.228], [8.4, 0.256], [8.7, 0.284], [9.0, 0.28]]);
/** the flat top outboard of the fin; inboard of it the top climbs to BOOM_T in a slanted fillet along the fin's foot (close scan) */
const BOOM_TO = curve([[2.4, 0.3], [2.9, 0.38], [3.4, 0.42], [3.9, 0.43], [4.4, 0.405], [5.0, 0.355], [5.6, 0.302], [6, 0.268], [6.3, 0.23], [6.6, 0.204], [6.9, 0.172], [7.2, 0.16], [7.8, 0.175], [8.2, 0.205], [8.6, 0.255], [9.0, 0.28]]);
const BOOM_B = curve([[2.4, 0.0], [3.0, -0.1], [3.6, -0.25], [4.4, -0.4], [5.0, -0.42], [5.9, -0.36], [6.4, -0.29], [6.9, -0.252], [7.4, -0.242], [7.8, -0.23], [8.2, -0.205], [8.5, -0.18], [8.8, -0.152], [9.0, -0.13]]);
const BOOM_R = curve([[2.4, 0.9], [3.2, 0.6], [4.0, 0.35], [4.6, 0.18], [5.1, 0.1], [6.3, 0.14], [7.4, 0.3], [8.6, 0.4], [9.0, 0.42]]);
const BOOM_Z0 = 2.4, BOOM_Z1 = 9.0;
/** the boom's section at z: a rounded rectangle, CCW from the middle of its underside (seen from behind) */
function boomSection(z: number): P2[] {
  const xi = BOOM_XI(z), yi = BOOM_YI(z), xm = BOOM_XM(z), ym = BOOM_YM(z), xt = BOOM_XT(z);
  const xo = BOOM_XO(z), yt = BOOM_T(z), yo = BOOM_TO(z), yb = BOOM_B(z);
  const r = Math.min(xo - xi, yt - yb) * 0.5 * Math.min(0.92, BOOM_R(z)), ro = Math.min(r, (xo - xt) * 0.55), d = ro * 0.293;
  // (the nose's underside: a short chamfer down to the flat bottom)
  const yn = yi - Math.min(0.12, (yi - yb) * 0.45), xc = xi + Math.min(0.1, (xo - xi) * 0.22);
  return [
    [(xc + xo) / 2, yb], [xo - ro, yb], [xo - d, yb + d], [xo, yb + ro], [xo, yo - ro], [xo - d, yo - d], [xo - ro, yo],
    [(xo - ro + xt) / 2, (yo + yt) / 2], [xt, yt], [(xt + xm) / 2, (yt + ym) / 2 + 0.004], [xm, ym], [(xm + xi) / 2, (ym + yi) / 2], [xi, yi], [xi + 0.008, yn], [xc, yb + 0.008],
  ];
}

/** the radome's joint (z) and tip: the skin shader's radome finish and the markings both use it */
const RADOME_Z = -7.59;

/** A WingStation list interpolated at span (a fin: height) x, as wing() does. */
function stationAt(st: WingStation[], x: number): { le: number; te: number; y: number } {
  const at = (s: WingStation) => ({ le: s.le, te: s.te, y: s.y ?? 0 });
  if (x <= st[0].x) return at(st[0]);
  for (let i = 0; i < st.length - 1; i++) {
    const a = st[i], b = st[i + 1];
    if (x <= b.x) {
      const f = (x - a.x) / Math.max(1e-9, b.x - a.x);
      return { le: a.le + (b.le - a.le) * f, te: a.te + (b.te - a.te) * f, y: (a.y ?? 0) + ((b.y ?? 0) - (a.y ?? 0)) * f };
    }
  }
  return at(st[st.length - 1]);
}

/**
 * The factory finish's markings, projected onto the airframe from above, below and
 * the sides. The paint itself (the factory grey) is the
 * material's colour: the canvases carry the seams (dark strokes the shader engraves),
 * the stencils (dark grey), the codes (flat black) and the weathering. Everything on
 * the wings, fins, stabilators, intakes and canopy is placed from those parts'
 * geometry constants, so it stays on them when their shapes change.
 * `withCamo`: the factory scheme's barely visible patchwork of touched-up panels
 * (off under a custom paint job, which keeps only the markings).
 */
function livery(team: string, withCamo = true): Livery {
  const L = new Livery({ half: 10.5, z0: -10.6, len: 21, y0: -2.4, height: 6.4 }, 3072, 2048, 3072); // (fine enough for the rivets and stencils)
  const { gt, gb, gs } = L;
  const rnd = prng(15);
  const T = (x: number, z: number) => L.T(x, z);
  const B = (x: number, z: number) => L.B(x, z);
  const S = (z: number, y: number) => L.S(z, y);
  const pt = L.pt, pb = L.pb, ps = L.ps;
  // seams: darker than the paint (the shader engraves them and they catch the light)
  const SEAM = 'rgba(6,7,9,0.6)';
  const SEAM_L = 'rgba(6,7,9,0.38)';
  // stencils: dark grey on the light paint; codes: flat black
  // (a warm grey: the paint shader keeps such marks flat, see seamDepth in kit.ts. In a blue grey they were cut in as grooves)
  const STEN = 'rgba(54,50,44,0.85)';
  const BLACK = 'rgba(12,13,15,0.97)';
  const red = 'rgba(176,44,36,0.92)';
  /** a line of small lettering, the right way round on both sides */
  const small = (s: string, z: number, y: number, px: number, col: string, angle = 0) => L.sideDraw(z, y, (g, x, yy) => smallText(g, s, x, yy, px, col, angle));
  const fill = (g: CanvasRenderingContext2D, pts: P2[], col: string | CanvasGradient) => {
    g.fillStyle = col;
    g.beginPath();
    pts.forEach((p, i) => (i === 0 ? g.moveTo(p[0], p[1]) : g.lineTo(p[0], p[1])));
    g.closePath();
    g.fill();
  };
  const rect = (g: CanvasRenderingContext2D, a: P2, b: P2, w = 1.2, col = SEAM) => line(g, [a, [b[0], a[1]], b, [a[0], b[1]]], w, col, true);
  /** a row of screw heads round a door (canvas points) */
  const screws = (g: CanvasRenderingContext2D, a: P2, b: P2, step: number) => {
    for (const [p, q] of [[a, [b[0], a[1]]], [[b[0], a[1]], b], [b, [a[0], b[1]]], [[a[0], b[1]], a]] as [P2, P2][]) rivets(g, p, q, step, 0.75, 'rgba(9,7,5,0.45)');
  };
  /** small stencil text: a few lines of dark grey "writing" (legible only up close, as on the jet) */
  const stencilBlock = (g: CanvasRenderingContext2D, x: number, y: number, w: number, lines: number, px: number, col = STEN) => {
    g.fillStyle = col;
    for (let i = 0; i < lines; i++) {
      const lw = w * (i === 0 ? 0.55 : 0.75 + rnd() * 0.25);
      g.fillRect(x - w / 2, y + i * px * 1.6, lw, Math.max(1, px * 0.55));
    }
  };

  // geometry (body frame) of the parts the markings sit on
  const wingAt = (x: number) => stationAt(WING, x);
  const stabAt = (x: number) => stationAt(STAB, x);
  const finAt = (h: number) => stationAt(FIN, h);
  const cant = (FIN_ROOT.cant * Math.PI) / 180;
  const finY = (h: number) => FIN_ROOT.y + h * Math.cos(cant);
  const FIN_H = FIN[FIN.length - 1].x;
  // the wing from where it leaves the trunk (its first stations lie inside it) to the tip
  const WROOT = 2.04, WTIP = WING[WING.length - 1].x;
  /** where the wing's leading edge leaves the shoulder fairing */
  const junction = { x: 2.0, z: 2.0 + WING_LE0 };
  const SROOT = STAB[0].x, STIP = STAB[STAB.length - 1].x;
  const windscreen = CANOPY[0].z, canopyTail = CANOPY[CANOPY.length - 1].z;
  const lip = (y: number) => INTAKE_MOUTH + INTAKE_RAKE(y);
  /** the intake's top lip (the front of the trunk tops) */
  const topLip = lip(T_TOP(INTAKE_MOUTH));

  // --- the factory finish: a patchwork of touched-up panels, a shade or two off ---
  if (withCamo) {
    const patch = (g: CanvasRenderingContext2D, pts: P2[], lighter: boolean, a: number) => fill(g, pts, lighter ? `rgba(120,126,132,${a})` : `rgba(10,11,13,${a})`);
    for (const sx of [-1, 1]) {
      // wing: the panels between the spars, inboard and outboard, and the flap
      const w0 = wingAt(WROOT + 0.6), w1 = wingAt(WROOT + 1.9), w2 = wingAt(WTIP - 0.9);
      patch(gt, [T(sx * (WROOT + 0.6), w0.le + 0.22 * (w0.te - w0.le)), T(sx * (WROOT + 1.9), w1.le + 0.22 * (w1.te - w1.le)), T(sx * (WROOT + 1.9), w1.le + 0.6 * (w1.te - w1.le)), T(sx * (WROOT + 0.6), w0.le + 0.6 * (w0.te - w0.le))], sx > 0, 0.07);
      patch(gt, [T(sx * (WROOT + 2.4), wingAt(WROOT + 2.4).le + 0.3), T(sx * (WTIP - 0.9), w2.le + 0.25), T(sx * (WTIP - 0.9), w2.le + 0.55 * (w2.te - w2.le)), T(sx * (WROOT + 2.4), wingAt(WROOT + 2.4).le + 0.5 * (wingAt(WROOT + 2.4).te - wingAt(WROOT + 2.4).le))], sx < 0, 0.06);
      patch(gt, [T(sx * FLAP.x0, FLAP.hinge(FLAP.x0) + 0.04), T(sx * FLAP.x1, FLAP.hinge(FLAP.x1) + 0.04), T(sx * FLAP.x1, wingAt(FLAP.x1).te), T(sx * FLAP.x0, wingAt(FLAP.x0).te)], sx > 0, 0.08);
      // spine and engine-bay doors
      patch(gt, [T(sx * 0.12, 3.0), T(sx * 1.05, 3.0), T(sx * 1.05, 5.5), T(sx * 0.12, 5.5)], sx < 0, 0.07);
      patch(gt, [T(sx * 0.2, 5.6), T(sx * 0.95, 5.6), T(sx * 0.95, 7.8), T(sx * 0.2, 7.8)], sx > 0, 0.06);
      // stabilator
      const s0 = stabAt(SROOT + 0.8), s1 = stabAt(STIP - 0.4);
      patch(gt, [T(sx * (SROOT + 0.8), s0.le + 0.3), T(sx * (STIP - 0.4), s1.le + 0.15), T(sx * (STIP - 0.4), s1.te - 0.15), T(sx * (SROOT + 0.8), s0.te - 0.2)], sx < 0, 0.06);
    }
    // the intake ramps' top panels: lighter, weathered (user3)
    for (const sx of [-1, 1]) {
      const z0 = topLip + 0.12, z1 = z0 + 1.25;
      fill(gt, [T(sx * (T_IN(z0) + 0.05), z0), T(sx * (T_OUT(z0) - 0.06), z0), T(sx * (T_OUT(z1) - 0.08), z1), T(sx * (T_IN(z1) + 0.05), z1)], 'rgba(170,177,183,0.3)');
    }
    // the fins: the tip caps and a panel low on the fin
    for (const g of [gs]) {
      const a = finAt(FIN_H - 0.3), b = finAt(FIN_H);
      fill(g, [S(a.le, finY(FIN_H - 0.3)), S(a.te, finY(FIN_H - 0.3)), S(b.te, finY(FIN_H)), S(b.le, finY(FIN_H))], 'rgba(10,11,13,0.1)');
    }
  }

  // --- the nose and the cockpit well --------------------------------------------
  // (no anti-glare panel: the F-15EXs in the photos are painted plain to the windscreen, with only a small dark hatch there)
  // cockpit well (seen through the canopy), following the glass in plan
  {
    const wellZ: number[] = [], wellW = (z: number) => CANOPY_W(z) - 0.03 + 0.012 * sstep(-6.45, -6.2, z);
    // (from the windscreen's very foot: the glareshield's cover runs up to it)
    for (let z = windscreen + 0.05; z < canopyTail - 0.25; z += 0.1) wellZ.push(z);
    const pts: P2[] = [...wellZ.map((z) => T(wellW(z), z)), ...[...wellZ].reverse().map((z) => T(-wellW(z), z))];
    fill(gt, pts, 'rgba(26,28,31,1)');
  }

  // --- panel lines: fuselage ------------------------------------------------------
  // (the fuselage's, the wings' and the belly's own seams, doors and rivets: f15exDetails.ts)
  line(gt, [T(0, 3.0), T(0, 6.4)], 0.9, SEAM_L);
  // --- panel lines: wings ----------------------------------------------------------
  for (const sx of [-1, 1]) {
    const W = (x: number, z: number) => T(x * sx, z);
    const Wb = (x: number, z: number) => B(x * sx, z);
    for (const [g, M] of [[gt, W], [gb, Wb]] as const) {
      // the tip cap's joint, at the aileron's outboard end
      const tc = wingAt(AIL.x1);
      line(g, [M(AIL.x1, tc.le + 0.02), M(AIL.x1, tc.te - 0.02)], 1.1, SEAM);
      // flap and aileron hinge lines
      line(g, [M(FLAP.x0, FLAP.hinge(FLAP.x0)), M(FLAP.x1, FLAP.hinge(FLAP.x1))], 1.4, SEAM);
      line(g, [M(AIL.x0, AIL.hinge(AIL.x0)), M(AIL.x1, AIL.hinge(AIL.x1))], 1.4, SEAM);
    }
    // a light outlined box along the leading edge on the outer wing (user3)
    {
      const x0 = WROOT + 0.55 * (WTIP - WROOT), x1 = x0 + 0.7;
      const a = wingAt(x0), b = wingAt(x1);
      line(gt, [W(x0, a.le + 0.1 * (a.te - a.le)), W(x1, b.le + 0.1 * (b.te - b.le)), W(x1, b.le + 0.16 * (b.te - b.le)), W(x0, a.le + 0.16 * (a.te - a.le))], 0.015 * pt, 'rgba(176,180,182,0.75)', true);
    }
  }

  // --- small marks (the vents are in the details table; the louvre behind the glass is a part of its own) ------
  {
    // (four small light marks beside the turtle deck: the photo and the 3D model. It used to be a black disc.)
    const [gx, gy] = S(-2.55, 0.9);
    gs.fillStyle = 'rgba(206,214,218,0.6)';
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
      gs.beginPath();
      gs.arc(gx + dx * 0.04 * ps, gy + dy * 0.04 * ps, 0.016 * ps, 0, Math.PI * 2);
      gs.fill();
    }
    // black and yellow dashes along the wingtips' raked edge
    const [[x1, z1], [x0, z0]] = WING_RAKE;
    for (const sx of [-1, 1]) {
      for (let k = 0; k < 8; k++) {
        const at = (u: number, inset: number): P2 => T(sx * (x1 + (x0 - x1) * u - inset), z1 + (z0 - z1) * u - inset * 0.6);
        const a = 0.08 + k * 0.105, b = a + 0.105;
        fill(gt, [at(a, 0), at(b, 0), at(b, 0.07), at(a, 0.07)], k % 2 ? 'rgba(206,176,60,0.95)' : 'rgba(16,17,19,0.95)');
      }
    }
  }

  // --- the nose, close up: doors, static ports, latches -------------
  {
    const plate = (z: number, y: number, r: number, fillCol: string) => {
      gs.fillStyle = fillCol;
      gs.beginPath();
      gs.arc(...S(z, y), r * ps, 0, Math.PI * 2);
      gs.fill();
      gs.strokeStyle = 'rgba(6,7,9,0.6)';
      gs.lineWidth = 1;
      gs.stroke();
    };
    plate(-6.62, 0.14, 0.016, 'rgba(150,155,158,0.8)'); // static ports
    plate(-6.62, 0.07, 0.016, 'rgba(150,155,158,0.8)');
    // the dark hatch on top of the nose behind the radome's joint, the panel it stands in, and the thin lightning strips
    // that run forward from the joint (head-on and close-up photos of real F-15EXs)
    // GUESS: the hatch's place and size to about 4 cm; the pair of strips under the radome is judged from one photo
    line(gt, [T(-0.19, -6.8), T(-0.19, -7.4), T(0.19, -7.4), T(0.19, -6.8)], 1.1, SEAM);
    fill(gt, [T(-0.15, -7.36), T(0.15, -7.36), T(0.15, -7.06), T(-0.15, -7.06)], 'rgb(35,38,42)');
    rect(gt, T(-0.15, -7.36), T(0.15, -7.06), 1, 'rgba(178,184,188,0.8)');
    const strike = 'rgba(58,55,50,0.9)';
    for (const sx of [-1, 1]) {
      line(gt, [T(sx * 0.27, RADOME_Z - 0.01), T(sx * 0.215, RADOME_Z - 0.65)], 0.011 * pt, strike);
      line(gb, [B(sx * 0.24, RADOME_Z - 0.01), B(sx * 0.19, RADOME_Z - 0.6)], 0.011 * pb, strike);
    }
    line(gs, [S(RADOME_Z - 0.01, -0.03), S(RADOME_Z - 0.62, -0.075)], 0.011 * ps, strike);
  }

  // --- weathering --------------------------------------------------------------------
  // (dust and faded paint faint, the dark grime a little stronger)
  const grime = (g: CanvasRenderingContext2D, w: number, h: number, amount: number, dir: P2) => {
    for (let i = 0; i < 600 * amount; i++) {
      const x = rnd() * w, y = rnd() * h, r = 8 + rnd() * 70;
      const light = rnd() < 0.42;
      const a = light ? 0.008 + rnd() * 0.018 : 0.02 + rnd() * 0.045;
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, light ? `rgba(150,152,150,${a.toFixed(3)})` : `rgba(6,6,6,${a.toFixed(3)})`);
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    g.lineCap = 'round';
    for (let i = 0; i < 150 * amount; i++) {
      const x = rnd() * w, y = rnd() * h, len = 20 + rnd() * 160;
      g.strokeStyle = rnd() < 0.3 ? `rgba(140,138,132,${(0.008 + rnd() * 0.016).toFixed(3)})` : `rgba(8,7,6,${(0.03 + rnd() * 0.05).toFixed(3)})`;
      g.lineWidth = 1 + rnd() * 5;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + dir[0] * len, y + dir[1] * len);
      g.stroke();
    }
  };
  // (a new jet, kept clean: a light film of grime, not a blotchy one)
  grime(gt, L.top.width, L.top.height, 0.3, [0, 1]);
  grime(gb, L.bot.width, L.bot.height, 0.35, [0, 1]);
  grime(gs, L.side.width, L.side.height, 0.3, [1, 0.1]);
  // fluid and grime streaks blown aft from the radome joint and the doors under the nose
  {
    const rs = prng(77);
    for (let i = 0; i < 9; i++) {
      const y = -0.42 + rs() * 0.4, z = RADOME_Z + 0.04 + rs() * 0.5, len = 0.4 + rs() * 0.9;
      const [x0, y0] = S(z, y), [x1] = S(z + len, y);
      const grd = gs.createLinearGradient(x0, y0, x1, y0);
      grd.addColorStop(0, `rgba(30,28,25,${(0.12 + rs() * 0.12).toFixed(2)})`);
      grd.addColorStop(1, 'rgba(30,28,25,0)');
      gs.fillStyle = grd;
      gs.fillRect(x0, y0 - 0.006 * ps, x1 - x0, (0.012 + rs() * 0.02) * ps);
    }
    for (let i = 0; i < 14; i++) {
      const x = -0.9 + rs() * 1.8, z = RADOME_Z + 0.1 + rs() * 7.5, len = 0.5 + rs() * 1.4;
      const [x0, y0] = B(x, z), [, y1] = B(x, z + len);
      const grd = gb.createLinearGradient(x0, y0, x0, y1);
      grd.addColorStop(0, `rgba(28,26,23,${(0.14 + rs() * 0.14).toFixed(2)})`);
      grd.addColorStop(1, 'rgba(28,26,23,0)');
      gb.fillStyle = grd;
      gb.fillRect(x0 - 0.008 * pb, y0, (0.016 + rs() * 0.025) * pb, y1 - y0);
    }
  }
  // heat: under the nacelles, from the engine bays' front frame to the nozzles, the doors
  // are bare heat-faded titanium, much lighter than the paint and browner aft (underside
  // and approach photos); soot round the nozzles
  for (const sx of [-1, 1]) {
    const z0 = 4.4, z1 = 8.58;
    const [xa, ya] = B(sx * 0.62, z0), [, yb] = B(sx * 0.62, z1);
    const grd = gb.createLinearGradient(xa, ya, xa, yb);
    grd.addColorStop(0, 'rgba(122,123,120,0.5)');
    grd.addColorStop(0.6, 'rgba(124,121,113,0.56)');
    grd.addColorStop(1, 'rgba(116,104,88,0.62)');
    fill(gb, [B(sx * 0.12, z0), B(sx * 1.12, z0), B(sx * 1.08, z1), B(sx * 0.16, z1)], grd);
    const rs = prng(sx > 0 ? 31 : 37);
    for (let i = 0; i < 18; i++) {
      const x = sx * (0.2 + rs() * 0.85), z = z0 + rs() * (z1 - z0 - 0.4), len = 0.3 + rs() * 0.9;
      const [x0, y0] = B(x, z), [, y1] = B(x, Math.min(z1, z + len));
      const sg = gb.createLinearGradient(x0, y0, x0, y1);
      sg.addColorStop(0, `rgba(40,34,26,${(0.15 + rs() * 0.2).toFixed(2)})`);
      sg.addColorStop(1, 'rgba(40,34,26,0)');
      gb.fillStyle = sg;
      gb.fillRect(x0 - 0.02 * pb, y0, (0.03 + rs() * 0.05) * pb, y1 - y0);
    }
    for (const [g, M, s] of [[gt, T, pt], [gb, B, pb]] as const) {
      const [x, y] = M(NOZ.x * sx, AFT_END); // soot on the aft body ahead of each nozzle root
      const sg = g.createLinearGradient(x, y - 1.6 * s, x, y);
      sg.addColorStop(0, 'rgba(24,20,16,0)');
      sg.addColorStop(1, 'rgba(24,20,16,0.45)');
      g.fillStyle = sg;
      g.fillRect(x - 0.62 * s, y - 1.6 * s, 1.24 * s, 1.6 * s);
    }
  }
  // fuel and hydraulic staining on the inboard wing tops between the spars (user3: a big brownish
  // smudge on the left wing's root), soft-edged and blotchy, heavier on the left wing
  for (const sx of [-1, 1]) {
    const rs = prng(sx < 0 ? 91 : 97);
    const n = sx < 0 ? 26 : 14;
    for (let i = 0; i < n; i++) {
      const x = WROOT + 0.15 + rs() * 1.6, w = wingAt(x);
      const z = w.le + (0.3 + rs() * 0.4) * (w.te - w.le);
      const r = (0.18 + rs() * 0.35) * pt;
      const [cx, cy] = T(sx * x, z);
      const grd = gt.createRadialGradient(cx, cy, 0, cx, cy, r);
      const a = (sx < 0 ? 0.07 : 0.045) + rs() * 0.05;
      grd.addColorStop(0, `rgba(44,38,26,${a.toFixed(3)})`);
      grd.addColorStop(1, 'rgba(44,38,26,0)');
      gt.fillStyle = grd;
      gt.fillRect(cx - r, cy - r, 2 * r, 2 * r);
    }
  }
  // gun gas: a faint film of soot blown back from the M61's port over the right shoulder fairing (soft-edged: with
  // straight sides it read as stripes painted behind the gun)
  const zGun = -1.93;
  const soot = (g: CanvasRenderingContext2D, x: number, y: number, along: P2, s: number) => {
    for (const [d, r, a] of [[0.1, 0.1, 0.2], [0.24, 0.13, 0.16], [0.42, 0.16, 0.11], [0.66, 0.2, 0.07], [0.95, 0.24, 0.04]] as const) {
      const cx = x + along[0] * d * s, cy = y + along[1] * d * s, grd = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      grd.addColorStop(0, `rgba(18,16,13,${a})`);
      grd.addColorStop(0.45, `rgba(18,16,13,${a * 0.55})`);
      grd.addColorStop(1, 'rgba(18,16,13,0)');
      g.save();
      g.translate(cx, cy);
      g.scale((along[0] ? 1.9 : 0.8) * r * s, (along[0] ? 0.8 : 1.9) * r * s);
      g.fillStyle = grd;
      g.fillRect(-1, -1, 2, 2);
      g.restore();
    }
  };
  soot(gt, ...T(1.76, zGun), [0, 1], pt);

  paintDetails(L);
  // --- markings on the sides (both canvases) ---------------------------------
  L.copySides();
  soot(L.gr, ...S(zGun, 0.39), [1, 0], ps);
  const blue = team === 'blue';
  // fin: the tip band (ET: white with maroon diamonds; LN: red), tail code, serial,
  // the insignia above the code
  {
    const hb0 = FIN_H - 0.5, hb1 = FIN_H - 0.3;
    const a = finAt(hb0), b = finAt(hb1);
    const band: P2[] = [S(a.le, finY(hb0)), S(a.te, finY(hb0)), S(b.te, finY(hb1)), S(b.le, finY(hb1))];
    for (const g of [L.gs, L.gr]) {
      fill(g, band, blue ? 'rgba(222,224,222,0.95)' : 'rgba(150,34,30,0.95)');
      if (blue) {
        for (let k = 0; k < 5; k++) {
          const f = 0.2 + k * 0.15, h = (hb0 + hb1) / 2, s = finAt(h);
          const [cx, cy] = S(s.le + f * (s.te - s.le), finY(h));
          const r = 0.075 * ps;
          fill(g, [[cx, cy - r], [cx + r * 0.7, cy], [cx, cy + r], [cx - r * 0.7, cy]], 'rgba(96,24,30,0.95)');
        }
      } else {
        line(g, [S(a.le, finY(hb0)), S(a.te, finY(hb0))], 0.02 * ps, 'rgba(12,13,15,0.9)');
        line(g, [S(b.le, finY(hb1)), S(b.te, finY(hb1))], 0.02 * ps, 'rgba(12,13,15,0.9)');
      }
    }
    // the wing's code, the squadron and the serial ("AF" over the year beside its last three digits), black
    // with a white shadow below and behind, the same way round on both sides
    const word = (t: string, z: number, y: number, cap: number, width: number) =>
      L.sideDraw(z, y, (g, x, yy) => {
        g.save();
        g.translate(x, yy);
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.font = `bold ${((cap / 0.72) * ps).toFixed(1)}px "Arial Narrow", Arial, sans-serif`;
        g.scale((width * ps) / Math.max(1, g.measureText(t).width || 1), 1);
        const o = cap * 0.075 * ps;
        g.fillStyle = 'rgba(214,218,218,0.95)';
        g.fillText(t, o, o);
        g.fillText(t, o * 0.5, o * 0.5);
        g.fillStyle = BLACK;
        g.fillText(t, 0, 0);
        g.restore();
      });
    word(blue ? 'ET' : 'LN', 7.02, 1.74, 0.58, 0.98);
    word(blue ? '40FTS' : '493FS', 6.7, 1.2, 0.34, 1.42);
    word('AF', 6.2, 0.885, 0.15, 0.22);
    word(blue ? '20' : '22', 6.2, 0.665, 0.15, 0.22);
    word(blue ? '001' : '315', 6.76, 0.765, 0.36, 0.74);
  }
  // the coalition insignia, low-visibility: on the body's sides, and on the left wing
  // on top and the right one underneath (USAF practice)
  const lowVis = (g: CanvasRenderingContext2D, x: number, y: number, r: number) => {
    g.save();
    g.translate(x, y);
    g.strokeStyle = 'rgba(70,68,64,0.9)';
    g.lineWidth = Math.max(1, r * 0.07);
    g.beginPath();
    g.arc(0, 0, r * 0.94, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    if (blue) {
      for (let i = 0; i < 8; i++) {
        const an = (i / 8) * Math.PI * 2 - Math.PI / 2;
        const rr = i % 2 === 0 ? r * 0.78 : r * 0.27;
        if (i === 0) g.moveTo(Math.cos(an) * rr, Math.sin(an) * rr);
        else g.lineTo(Math.cos(an) * rr, Math.sin(an) * rr);
      }
    } else {
      g.moveTo(0, -r * 0.7);
      g.lineTo(r * 0.64, r * 0.45);
      g.lineTo(-r * 0.64, r * 0.45);
    }
    g.closePath();
    g.fillStyle = blue ? 'rgba(70,68,64,0.9)' : 'rgba(140,46,40,0.95)';
    g.fill();
    g.lineWidth = Math.max(1, r * 0.05);
    g.stroke();
    g.restore();
  };
  {
    // (on the body under the rear cockpit, just ahead of the intake: where the 3D model and every photo have it)
    L.sideDraw(-3.92, -0.03, (g, x, y) => lowVis(g, x, y, 0.21 * ps));
    // on the fin, above the tail code (the player asked for it in place of the unit's shield)
    L.sideDraw(7.53, 2.48, (g, x, y) => lowVis(g, x, y, 0.23 * ps));
    const xw = WROOT + 0.62 * (WTIP - WROOT), w = wingAt(xw);
    lowVis(gt, ...T(-xw, w.le + 0.5 * (w.te - w.le)), 0.42 * pt);
    lowVis(gb, ...B(xw, w.le + 0.5 * (w.te - w.le)), 0.42 * pb);
  }
  // the jet's data block on each intake's side, and the rescue arrow beside the canopy's external handle, both in the
  // low-visibility grey the photos show (they were hatched blocks and red words that are on no F-15EX)
  const LOW = 'rgba(90,88,83,0.85)';
  ['US AIR FORCE F-15EX-88-MC', blue ? 'SERIAL NO. 20-0001A' : 'SERIAL NO. 22-0315A', 'SERVICE THIS AIRCRAFT WITH GRADE', 'JP-8 FUEL. REF T.O. 42B1-1-14'].forEach((s, i) => {
    small(s, -3.2, 0.35 - i * 0.05, (i < 2 ? 0.052 : 0.034) * ps, i < 2 ? 'rgba(90,88,83,0.75)' : 'rgba(90,88,83,0.6)');
  });
  L.sideDraw(-4.39, 0.085, (g, x, y) => {
    g.save();
    g.translate(x, y);
    g.rotate(-0.6);
    const u = 0.01 * ps;
    g.strokeStyle = LOW;
    g.lineWidth = Math.max(1, 0.006 * ps);
    g.beginPath();
    ([[-19, 0], [-12, -6], [-12, -3.6], [17, -3.6], [17, 3.6], [-12, 3.6], [-12, 6]] as P2[]).forEach(([a, b], i) => (i ? g.lineTo(a * u, b * u) : g.moveTo(a * u, b * u)));
    g.closePath();
    g.stroke();
    g.restore();
  });
  small('RESCUE', -4.375, 0.095, 0.062 * ps, LOW, -0.6);
  // the canopy's own lower edge: from the windscreen's frame back under the sill, and up behind the glass's end (two side
  // photos of F-15EXs)
  for (const g of [L.gs, L.gr]) {
    const j: P2[] = [S(ARCH_Z + 0.02, RAIL(ARCH_Z) + 0.01)];
    for (let z = ARCH_Z + 0.02; z <= -2.95; z += 0.1) j.push(S(z, RAIL(z) - 0.035 - 0.037 * sstep(-4.3, -3.2, z)));
    j.push(S(-2.8, 1.036), S(-2.63, 1.048), S(-2.57, 1.066), S(-2.44, 1.2), S(-2.4, 1.246));
    line(g, j, 1.2, SEAM);
  }
  // probe stencils, legible only up close (as on the jet)
  small('PITOT HEAT', -6.54, -0.33, 0.04 * ps, STEN);
  small('AOA', -6.27, 0.055, 0.04 * ps, STEN);
  // the refuelling receptacle's door in the left shoulder fairing, ahead of the wing's root: a black outline, square in
  // front and rounded behind, over the plain paint, and a second bar ahead of it with a line between (a photo of a real
  // F-15EX; the outline runs round the 3D model's two panels). The boom operator's numbers on both intake tops, a
  // strip of light bars
  {
    const WHITE = 'rgba(22,24,27,0.95)'; // (black, on the light paint)
    const xo = -1.93, xi = -1.585, zf = -1.07, za = -0.24, rc = 0.13;
    const door: P2[] = [T(xi, zf)];
    for (const [cx, a0] of [[xi - rc, 0], [xo + rc, Math.PI / 2]] as const) {
      for (let k = 0; k <= 6; k++) {
        const an = a0 + (k / 6) * (Math.PI / 2);
        door.push(T(cx + Math.cos(an) * rc, za - rc + Math.sin(an) * rc));
      }
    }
    door.push(T(xo, zf));
    line(gt, door, 0.026 * pt, WHITE, true);
    for (const z of [zf, zf - 0.35]) line(gt, [T(xo - 0.01, z), T(xi + 0.01, z)], 0.042 * pt, WHITE);
    line(gt, [T(xi - 0.05, zf), T(xi - 0.05, zf - 0.35)], 0.016 * pt, WHITE);
    for (const sx of [-1, 1]) {
      const zn = -1.67, xn = sx * ((T_IN(zn) + T_OUT(zn)) / 2 + 0.05);
      gt.save();
      gt.translate(...T(xn, zn));
      gt.rotate((-Math.PI / 2) * sx);
      gt.fillStyle = 'rgba(30,27,24,0.92)';
      gt.font = `bold ${Math.max(5, 0.1 * pt)}px Arial`;
      gt.textAlign = 'center';
      gt.textBaseline = 'middle';
      gt.fillText(blue ? '20001' : '22315', 0, 0);
      gt.restore();
      for (let k = 0; k < 6; k++) fill(gt, [T(xn - sx * 0.2, zn + 0.3 + k * 0.07), T(xn - sx * 0.27, zn + 0.3 + k * 0.07), T(xn - sx * 0.27, zn + 0.34 + k * 0.07), T(xn - sx * 0.2, zn + 0.34 + k * 0.07)], STEN);
    }
  }
  return L;
}

const liveries = new Map<string, Livery>();
const plain = new Map<string, Livery>();

/** Markings without the factory paint's touched-up panels (under a custom paint job). */
export function f15PlainLivery(team: string): Livery {
  let L = plain.get(team);
  if (!L) {
    L = livery(team, false);
    plain.set(team, L);
  }
  return L;
}

/** the factory grey, and the grey inside the intakes */
const F15_GREY = '#868b8f';

export function buildF15EX(v: AirframeVisual): void {
  const pm = partMaterials();
  const team = v.ac.team;
  let L = liveries.get(team);
  if (!L) {
    L = livery(team);
    liveries.set(team, L);
  }
  // the factory finish: one plain grey all over (the player's choice; GUESS: the shade). The real jet's two
  // blue-greys are a skin of their own in the paint shop, EAGLE CAMO, for this jet only (see WRAPS). Until
  // 7.15.32 it was the F-15E's near-black gunship grey: solid #434548, satin, in the paint shop brings that
  // back. The radome is plain satin paint a shade darker.
  const paint = skinMaterial({
    top: new THREE.Color(F15_GREY), bottom: new THREE.Color(F15_GREY), livery: L, roughness: 0.6, metalness: 0.12,
    radomeZ: RADOME_Z, radomeTint: [0.74, 0.76, 0.78],
    seamRel: 1.1, markPaint: 1, seamDepth: 0.0009,
  });
  v.paintMat = paint;
  const skin = (g: THREE.BufferGeometry) => v.addMesh(stamp(g), paint);

  // --- fuselage ---------------------------------------------------------------
  // (dense where the deck spreads across the trunk tops: those rings stand alone there. Mixed with the other two runs, some
  // were millimetres apart, and the slivers of skin between them shaded in hard-edged bands behind the canopy)
  const zs = mergeStations([-9.8555, -9.851, -9.845, -9.838, -9.83, -9.82, -9.806], stations(-9.86, -7.4, 34, 0.55, 0), stations(-7.4, -2.5, 60).filter((z) => z < -2.61), stations(-2.6, -1.9, 14),
    stations(-2.5, AFT_END, 80).filter((z) => z > -1.89));
  // (the tip closed: an open 2 cm ring there showed as a hole)
  const body = loftProfile({ stations: zs, profile: BODY, sub: BODY_SUB, capStart: true });
  skin(body);
  v.fuselageSections = sectionsFromProfile(BODY, -9.5, 8.5, 40);

  // intake trunks: big rectangular mouths beside the rear cockpit, tucked in under the shoulders with a
  // boundary-layer gap to the fuselage. The mouth is raked hard (see MW and trunkLoop): the top lip, the
  // first ramp's sharp leading edge, juts out ahead and the thin side plates sweep back from it to the
  // cowl lip. The duct is long and goes dark toward the fan, which is only just made out.
  const trunk = trunkGeometry();
  const ductParts = new Set<THREE.Object3D>();
  const trunkSide = wallOf(trunk.skin);
  ductParts.add(skin(both(trunk.skin)));
  const ductMat = intakeDuctMaterial();
  for (const g of [trunk.duct, rampGeometry()]) {
    const m = v.addMesh(both(g), ductMat);
    m.userData.detail = true;
    ductParts.add(m);
  }
  // the engine's fan at the end of the duct: bare metal, its blades catching what light gets down there
  const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.7 }), fanZ = INTAKE_MOUTH + DUCT_DEPTH;
  const nose = v.addMesh(both(trunk.fan.nose.translate(FAN.cx, FAN.cy, fanZ)), metal);
  nose.userData.detail = true;
  ductParts.add(nose);
  // (duller than the nose: polished, each blade would flash in the sun as it comes round)
  const satin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.55 });
  for (const sx of [-1, 1]) ductParts.add(v.addFan(trunk.fan.blades, satin, FAN.cx * sx, FAN.cy, fanZ, 20));

  // conformal fuel tanks on the outside of each trunk (see cftSection)
  const cft = loftProfile({ stations: stations(CFT_TIP, CFT_END, 110, 0.3, 0.2), profile: cftSection, sub: CFT_SUB, full: true, capStart: true, capEnd: true });
  skin(both(cft));
  // the shoulder fairings above them, running into the wings' leading edges (see gloveSection)
  const glove = loftProfile({ stations: stations(GLOVE_Z0, GLOVE_Z1, 56, 0.35, 0), profile: gloveSection, sub: GLOVE_SUB, full: true, capStart: true, capEnd: true });
  const gloveL = mirror(glove);
  if (modelDensity() >= 1) {
    // the M61's port, cut in the right one's side (not on the light far model)
    const gun = gunPort(glove);
    skin(gun.lip);
    for (const [g, m] of [
      [gun.inside, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.25 })],
      [gun.barrels, new THREE.MeshStandardMaterial({ color: 0x3a3d41, roughness: 0.4, metalness: 0.7 })],
      [gun.bores, new THREE.MeshBasicMaterial({ color: 0x050506 })],
    ] as const) v.addMesh(g, m, v.body, false).userData.detail = true;
  }
  skin(join([glove, gloveL]));

  // pods under the intakes (hero detail; see podGeometry): a targeting pod on the left trunk and the tube-shaped one on the
  // right. Where they hang is read off photos of F-15EXs with the camera solved (Kadena and Tyndall, 2026; they agree
  // within 5 cm, 10 cm for the one on the ground): the right one's nose 8 cm ahead of the left one's, both 1.2 m down, and
  // 1.21 m out, the middle of what a nearly head-on photo gives for the two (1.24 and 1.18, within 6 cm)
  {
    const podGlass = new THREE.MeshStandardMaterial({ color: 0x14171b, roughness: 0.12, metalness: 0.65 });
    const podMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.15 });
    const cx = 1.21, top = Math.max(T_BOT(MOUNT_Z0), T_BOT(MOUNT_Z1));
    for (const [sx, kind, z0, len, r] of [[-1, 'target', -2.28, 2.39, 0.15], [1, 'tube', -2.36, 1.99, 0.15]] as const) {
      const cy = T_BOT(-1.72) - 0.3 - r;
      const p = podGeometry(kind, cx, cy, z0, len, r, top);
      for (const [g, m] of [[p.body, paint], [p.trim, podMat], [p.glass, podGlass]] as const) {
        if (!g) continue;
        const side = sx < 0 ? mirror(g) : g;
        // (bare paint: the belly's doors and panel lines above them would be printed on them too)
        const mesh = v.addMesh(m === paint ? stamp(side) : side, m === paint ? barePaint(paint) : m);
        mesh.userData.detail = true;
        mesh.name = 'pod';
      }
    }
  }

  const bodySub: number[] = [];
  for (const n of BODY_SUB) bodySub.push(n);
  const bodyRingSub = [...bodySub, ...[...bodySub].reverse()];
  // tail booms outboard of the nacelles (fins and stabilators hang off them)
  const boom = loftProfile({
    // (see boomSection; denser where the wall fairs out behind the flap, steps in at the stabilator and closes behind the fin)
    stations: mergeStations(stations(BOOM_Z0, BOOM_Z1, 64, 0.1, 0.2), stations(5.0, 5.45, 5), stations(6.4, 7.4, 8), stations(8.3, 9.0, 6)),
    profile: boomSection,
    sub: 3,
    full: true,
    capStart: true,
    capEnd: true,
  });
  const boomSide = wallOf(boom);
  skin(both(boom));
  // EPAWSS: the fairing's square end carries two round antennas, one above the other and nearly the same size: the
  // upper a dark grey dome standing 0.2 m out of a painted collar, the lower shorter and painted (photos of the jets
  // at Portland and Kadena)
  {
    const x = 1.69, z = BOOM_Z1;
    skin(both(join([
      lathe([[0.084, z - 0.05], [0.084, z + 0.07], [0.078, z + 0.072]], 22, x, 0.185),
      lathe([[0.076, z - 0.05], [0.076, z + 0.1], [0.071, z + 0.125], [0.056, z + 0.147], [0.03, z + 0.158], [0.003, z + 0.161]], 20, x, 0.012),
    ])));
    const dome = lathe([[0.08, z + 0.06], [0.081, z + 0.13], [0.074, z + 0.165], [0.056, z + 0.192], [0.03, z + 0.206], [0.003, z + 0.21]], 22, x, 0.185);
    v.addMesh(both(dome), new THREE.MeshStandardMaterial({ color: 0x4a5057, roughness: 0.6, metalness: 0.05 })).userData.detail = true;
  }
  // round each engine, just ahead of the nozzle's ribbed ring, one row of slim metal plates with dark gaps between them, 48 to
  // the full turn (the player's choice: like the 3D model, with the paint running right up to them. Photos of the jets at Kadena and
  // Portland show a longer unpainted sleeve with a toothed front edge there)
  {
    const Z0 = 6.948, Z1 = AFT_END - 0.004, N = 960, OFF = 0.004;
    const loop = (z: number): P2[] => {
      const pts = ring(mirrorHalf(BODY(z)), bodyRingSub);
      // (the body's outline at even steps round, 4 mm out)
      const at = [0];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        at.push(at[i] + Math.hypot(b[0] - a[0], b[1] - a[1]));
      }
      const out: P2[] = [];
      for (let k = 0, i = 0; k < N; k++) {
        const t = (k / N) * at[pts.length];
        while (at[i + 1] < t) i++;
        const a = pts[i], b = pts[(i + 1) % pts.length], l = Math.max(1e-6, at[i + 1] - at[i]), f = (t - at[i]) / l;
        // (the outline runs counter-clockwise seen from behind: outward is to the right of the way round)
        out.push([a[0] + (b[0] - a[0]) * f + ((b[1] - a[1]) / l) * OFF, a[1] + (b[1] - a[1]) * f - ((b[0] - a[0]) / l) * OFF]);
      }
      return out;
    };
    // (the last row rolls in over the body's end and meets the nozzle's ribbed ring)
    const END = Z1 + 0.018, R_END = 0.577, rows = [Z0, Z0 + 0.006, Z0 + 0.01, Z1 - 0.012, Z1, Z1 + 0.008, END];
    const pos: number[] = [], col: number[] = [], idx: number[] = [];
    // which plate a point is on, and how far it is from the gap beside it (m); none on the shelf between the engines
    const plate = ([x, y]: P2) => {
      const dx = Math.abs(x) - NOZ.x, dy = y - NOZ.y, t = (Math.atan2(dy, dx) / (Math.PI * 2)) * 48, n = Math.floor(t), r = Math.hypot(dx, dy);
      return { on: r < PLATE_R, n, edge: (Math.min(t - n, n + 1 - t) / 48) * Math.PI * 2 * r };
    };
    rows.forEach((z, q) =>
      loop(Math.min(z, Z1)).forEach((p) => {
        const cx = NOZ.x * Math.sign(p[0] || 1), in1 = z > Z1 ? (z === END ? 1 : 0.35) : 0, k1 = 1 + (R_END / Math.hypot(p[0] - cx, p[1] - NOZ.y) - 1) * in1;
        pos.push(cx + (p[0] - cx) * k1, NOZ.y + (p[1] - NOZ.y) * k1, z);
        const { n, edge } = plate(p), tone = 0.9 + 0.2 * Math.abs(Math.sin(n * 12.9898 + (p[0] < 0 ? 7 : 0)) * 43758.5453 % 1);
        // a pale greenish grey, dark in the gaps and along the front edge
        const k = (q === 0 || edge < 0.004 ? 0.14 : 1) * (z === END ? 0.55 : 1) * tone * (1 - 0.35 * sstep(0.1, -0.5, p[1]));
        col.push(0.235 * k, 0.24 * k, 0.215 * k);
      }),
    );
    const on = loop(Z1).map((p) => plate(p).on);
    for (let q = 0; q < rows.length - 1; q++)
      for (let k = 0; k < N; k++) {
        const b1 = (k + 1) % N;
        if (!on[k] || !on[b1]) continue;
        const a = q * N + k, b = q * N + b1;
        idx.push(a, b, a + N, b, b + N, a + N);
      }
    // (and the body's end behind the black rings: dark, not painted)
    const last = rows.indexOf(Z1) * N, inner = (rows.length - 1) * N, c0 = pos.length / 3;
    for (let k = 0; k < N; k++) {
      // (under the plates it ends at their inner edge, so it doesn't cut through them)
      const j = (on[k] ? inner : last) + k;
      pos.push(pos[j * 3], pos[j * 3 + 1], AFT_END + 0.003);
      col.push(0.04, 0.038, 0.036);
    }
    // (with a round hole for each engine's pipe, just inside its black ring)
    const HOLE = 48, rim = Array.from({ length: N }, (_, k) => new THREE.Vector2(pos[(c0 + k) * 3], pos[(c0 + k) * 3 + 1]));
    const holes = [-1, 1].map((sx) => Array.from({ length: HOLE }, (_, k) => new THREE.Vector2(sx * NOZ.x + Math.cos((-k / HOLE) * Math.PI * 2) * 0.565, NOZ.y + Math.sin((-k / HOLE) * Math.PI * 2) * 0.565)));
    for (const h of holes)
      for (const p of h) {
        pos.push(p.x, p.y, AFT_END + 0.003);
        col.push(0.04, 0.038, 0.036);
      }
    for (const f of THREE.ShapeUtils.triangulateShape(rim, holes)) idx.push(c0 + f[0], c0 + f[1], c0 + f[2]);
    const bare = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.46, metalness: 0.5 });
    const mesh = (p: number[], c: number[], ix: number[]) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
      g.setIndex(ix);
      g.computeVertexNormals();
      return g;
    };
    v.addMesh(mesh(pos, col, idx), bare);
    // the boom's inner slope: from the top's edge down to the nose, its aft edge slanting forward as it goes down
    const K = 10, M = 10, pp: number[] = [], pc: number[] = [], pi: number[] = [];
    for (let j = 0; j <= K; j++)
      for (let i = 0; i <= M; i++) {
        const f = i / M, z = 7.12 + (j / K) * (8.0 - 0.3 * f - 7.12);
        const t: P2 = [BOOM_XT(z), BOOM_T(z)], m: P2 = [BOOM_XM(z), BOOM_YM(z)], n: P2 = [BOOM_XI(z), BOOM_YI(z)];
        const [a, b, h] = f < 0.5 ? [t, m, f * 2] : [m, n, f * 2 - 1];
        const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
        pp.push(a[0] + dx * h + (dy / l) * 0.012, a[1] + dy * h - (dx / l) * 0.012, z);
        const k = (f > 0.72 ? 0.4 : 1) * (f > 0.7 && f < 0.74 ? 0.6 : 1);
        pc.push(0.29 * k, 0.3 * k, 0.31 * k);
      }
    for (let j = 0; j < K; j++)
      for (let i = 0; i < M; i++) {
        const a = j * (M + 1) + i;
        pi.push(a, a + 1, a + M + 1, a + 1, a + M + 2, a + M + 1);
      }
    v.addMesh(both(mesh(pp, pc, pi)), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.15 }));
  }

  // dorsal spine / speedbrake: the spine is part of the body; the big speedbrake behind the canopy
  // lies flush on it (a shell 6 mm proud, its edges sunk into the skin so it reads as a panel line,
  // not a raised lid), built on the body's own lofted surface so it follows the spine wherever it goes
  /** the body's top surface height at x (as lofted) at station z */
  const skinTop = (z: number, x: number): number => {
    const pts = ring(mirrorHalf(BODY(z)), bodyRingSub);
    let best = -9;
    for (let i = 0; i < pts.length; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % pts.length];
      if ((x0 - x) * (x1 - x) <= 0 && x0 !== x1) best = Math.max(best, y0 + ((x - x0) / (x1 - x0)) * (y1 - y0));
    }
    return best;
  };
  /** the body's half-width at height y (as lofted) at station z */
  const skinSide = (z: number, y: number): number => {
    const pts = ring(mirrorHalf(BODY(z)), bodyRingSub);
    let best = 0;
    for (let i = 0; i < pts.length; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % pts.length];
      if ((y0 - y) * (y1 - y) <= 0 && y0 !== y1) best = Math.max(best, x0 + ((y - y0) / (y1 - y0)) * (x1 - x0));
    }
    return best;
  };
  // (its front edge clear of the glass's tail, and sinking into the skin over 12 cm, not 4: a crisp
  // edge right behind the glass read as a step across the spine)
  // Seen from above it widens from its hinge to a corner and then tapers all the way aft (the 3D model: 2.75 m2; the
  // jet's is 31.5 sq ft, 2.9 m2)
  const SB_Z0 = -0.57, SB_Z1 = 2.32, SB_ZC = 0.15;
  const SB_W = (z: number) => (z < SB_ZC ? 0.43 + (0.115 * (z - SB_Z0)) / (SB_ZC - SB_Z0) : 0.545 - (0.145 * (z - SB_ZC)) / (SB_Z1 - SB_ZC));
  const sbFs = [0, 0.16, 0.32, 0.48, 0.62, 0.75, 0.86, 0.94, 0.985];
  const sbProfile = (z: number): P2[] => {
    // (the ends sink into the skin like the sides)
    const endK = Math.min(1, (z - SB_Z0) / 0.06, (SB_Z1 - z) / 0.02);
    const w = SB_W(z), sbXs = sbFs.map((f) => f * w);
    const lift = (x: number) => -0.002 + 0.01 * endK * Math.min(1, (w - x) / 0.012);
    const under = sbXs.map((x) => [x, skinTop(z, x) - 0.014] as P2);
    const over = sbXs.map((x) => [x, skinTop(z, x) + lift(x)] as P2).reverse();
    return [...under, [w, skinTop(z, w) - 0.006], ...over];
  };
  const sbGeo = stamp(loftProfile({ stations: mergeStations(stations(SB_Z0, SB_ZC, 14), stations(SB_ZC, SB_Z1, 34)), profile: sbProfile, sub: 1, capStart: true, capEnd: true }));
  const sb = v.addSurface(sbGeo, paint, new THREE.Vector3(0, skinTop(SB_Z0, 0) + 0.004, SB_Z0), new THREE.Vector3(1, 0, 0), 'rudder', 0, 0);
  v.surfaces.splice(v.surfaces.indexOf(sb), 1);
  v.speedbrake = { pivot: sb.pivot, axis: new THREE.Vector3(-1, 0, 0), maxDeg: 45 };
  // under it, seen only with the brake open: the shallow white well it lies in, with the dark slot the jack
  // comes out of, the jack itself (barrel and bright rod), and the dark ribs on the brake's underside
  {
    const sheet = (wAt: (z: number) => number, z0: number, z1: number, up: number, nz: number) => {
      const pos: number[] = [], idx: number[] = [], N = 14;
      for (let j = 0; j <= nz; j++)
        for (let i = 0; i <= N; i++) {
          const z = z0 + ((z1 - z0) * j) / nz, w = wAt(z), x = -w + (2 * w * i) / N;
          pos.push(x, skinTop(z, Math.abs(x)) + up, z);
        }
      for (let j = 0; j < nz; j++)
        for (let i = 0; i < N; i++) {
          const a = j * (N + 1) + i, b = a + N + 1;
          idx.push(a, b, a + 1, a + 1, b, b + 1);
        }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      return g;
    };
    const JACK = { z: 1.31, at: 0.95 }; // (the 3D model's jack: foot and eye)
    const wellMesh = v.addMesh(sheet((z) => SB_W(z) - 0.025, SB_Z0 + 0.05, SB_Z1 - 0.04, 0.003, 30), new THREE.MeshStandardMaterial({ color: 0xc6c8c5, roughness: 0.7, metalness: 0.05 }));
    const slot = v.addMesh(sheet(() => 0.1, JACK.z - 0.42, JACK.z + 0.12, 0.007, 8), pm.darkMetal);
    const jackPaint = new THREE.MeshStandardMaterial({ color: 0xd5d7d4, roughness: 0.5, metalness: 0.2 });
    const barrel = v.addMesh(unitRod(0.042, 14), jackPaint);
    const rod = v.addMesh(unitRod(0.024, 12), new THREE.MeshStandardMaterial({ color: 0xe9edf0, roughness: 0.12, metalness: 1 }));
    for (const m of [wellMesh, slot, barrel, rod]) m.visible = false;
    const piv = sb.pivot.position;
    v.speedbrake.show = [wellMesh, slot];
    v.speedbrake.strut = {
      base: new THREE.Vector3(0, skinTop(JACK.z, 0) - 0.12, JACK.z),
      at: new THREE.Vector3(0, skinTop(JACK.at, 0) - 0.03 - piv.y, JACK.at - piv.z),
      barrel,
      rod,
      len: 0.78,
    };
    // (hung just under the plate, so shut they lie inside the skin)
    const ribs: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 8; k++) {
      const z = SB_Z0 + 0.3 + k * 0.33;
      for (const sx of [-1, 1]) {
        const y0 = skinTop(z, 0.02) - 0.028, y1 = skinTop(z, 0.36) - 0.028;
        ribs.push(strip(new THREE.BoxGeometry(Math.hypot(0.34, y1 - y0), 0.026, 0.022).rotateZ(Math.atan2(y1 - y0, 0.34)).scale(sx, 1, 1).translate(sx * 0.19, (y0 + y1) / 2, z)));
      }
    }
    for (const x of [-0.2, 0.2]) for (let k = 0; k < 8; k++) {
      const z = SB_Z0 + 0.16 + k * 0.33;
      // (under the lowest the plate gets over the rib's length: hung from its middle, two of them came up through it)
      const low = Math.min(...[-0.17, 0, 0.17].map((d) => skinTop(Math.min(SB_Z1, z + d), 0.212)));
      ribs.push(strip(new THREE.BoxGeometry(0.022, 0.026, 0.34).translate(x, low - 0.034, z)));
    }
    const rg = join(ribs);
    rg.translate(-piv.x, -piv.y, -piv.z);
    const rm = v.addMesh(rg, new THREE.MeshStandardMaterial({ color: 0x8d9296, roughness: 0.6, metalness: 0.2, side: THREE.DoubleSide }), sb.pivot);
    rm.userData.detail = true;
  }

  // --- canopy, seats, pilots -------------------------------------------------------
  v.cockpitEye.copy(EYE_FRONT);
  const painted = (g: THREE.BufferGeometry) => v.addMesh(stamp(g), barePaint(paint));
  // (the windscreen's frame leans, so it is one of the bands in f15exCockpit.ts, not the builder's upright hoop)
  buildCanopy(v, CANOPY, ARCH_Z, [BOW_Z], pm.frame, 0, undefined, false, false);
  {
    // (the builder's hoop at the bow stands upright: lean it like the bow's band, which covers it)
    const hoop = (v.hideInCockpit[v.hideInCockpit.length - 1] as THREE.Mesh).geometry, p = hoop.getAttribute('position');
    for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) - BOW_LEAN * (p.getY(i) - RAIL(BOW_Z) - 0.03));
  }
  // the strip along the glass's foot, one run: up the left sill, round the windscreen's front, back along the right one
  // and up to the glass's end. It is slim and lies in the body's rim: twice as thick it stood 4 cm up the glass, and the
  // sill looked that much too high beside the photos
  {
    const low = (z: number) => RAIL(z) + 0.022 + 0.023 * (1 - sstep(-6.45, -6, z));
    const thick = (z: number) => 0.012 - 0.005 * sstep(-3.2, -2.8, z) - 0.006 * sstep(-2.52, -2.475, z);
    const half: THREE.Vector3[] = [new THREE.Vector3(0, RAIL(-6.56) + 0.05, -6.578), new THREE.Vector3(0.1, RAIL(-6.56) + 0.047, -6.574), new THREE.Vector3(0.182, RAIL(-6.56) + 0.044, -6.553)];
    for (const z of [...stations(-6.45, -2.85, 25), -2.76, -2.71, -2.67, -2.63, -2.58, -2.53, -2.5, -2.475]) half.push(new THREE.Vector3(CANOPY_W(z) * 0.99, low(z), z));
    const path = new THREE.CatmullRomCurve3([...half.slice(1).reverse().map((q) => new THREE.Vector3(-q.x, q.y, q.z)), ...half], false, 'centripetal');
    const N = 160, R = 8, g = new THREE.TubeGeometry(path, N, 1, R, false), at = g.getAttribute('position'), mid = new THREE.Vector3();
    for (let i = 0; i <= N; i++) {
      path.getPointAt(i / N, mid);
      const r = thick(mid.z);
      for (let j = 0; j <= R; j++) {
        const k = i * (R + 1) + j;
        at.setXYZ(k, mid.x + (at.getX(k) - mid.x) * r, mid.y + (at.getY(k) - mid.y) * r, mid.z + (at.getZ(k) - mid.z) * r);
      }
    }
    g.computeVertexNormals();
    // (painted like the jet, as the canopy's sill is on every photo, with the dark seal a thin line between it and the glass)
    painted(strip(g)).name = 'seal';
    const foot = new THREE.CatmullRomCurve3(half.slice(1, -3).map((q) => new THREE.Vector3(q.x + (q.z < -6.5 ? 0 : 0.003), q.y + thick(q.z), q.z)), false, 'centripetal');
    const line = new THREE.TubeGeometry(foot, 120, 0.0055, 5, false);
    v.addMesh(join([strip(line), mirror(strip(line.clone()))]), pm.rubber).name = 'glass-seal';
  }
  {
    // (the builder's glass is a closed shell with a flat floor at the sill. The sill climbs to the rear here, so that floor
    // hung in front of the rear crew's chest like a second pane: this jet's glass is open underneath)
    const g = v.canopy!.geometry, p = g.getAttribute('position'), ix = g.index!;
    // (the sill's height once per ring of the glass: asked for every corner of every triangle it took 5 s)
    const sill = new Map<number, number>();
    const low = Array.from({ length: p.count }, (_, i) => {
      const z = p.getZ(i);
      if (!sill.has(z)) sill.set(z, (sectionAt(CANOPY, z).y ?? 0) + 0.002);
      return p.getY(i) < sill.get(z)!;
    });
    const kept: number[] = [];
    for (let i = 0; i < ix.count; i += 3) {
      const [a, b, c] = [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)];
      if (!(low[a] && low[b] && low[c])) kept.push(a, b, c);
    }
    g.setIndex(kept);
  }
  // the windscreen's thick rear frame and the thin bow between the cockpits, as bands hugging the
  // glass (the canopy builder's round tubes alone read as wire hoops beside the photos' frames)
  const glassSec = (z: number) => {
    const y = RAIL(z) + 0.03;
    return { w: CANOPY_W(z), y, top: Math.max(0.01, CROWN(z) - y), n: CANOPY_N(z) };
  };
  const frameBand = (zc: number, width: number, proud: number, inner: number, lean = 0): THREE.BufferGeometry => {
    const N = 48;
    const pos: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= N; i++) {
      const th = 0.015 + ((Math.PI - 0.03) * i) / N;
      const c = Math.cos(th), sn = Math.sin(th);
      for (const dz of [-width / 2, width / 2]) {
        // (a leaning band: the glass where the frame crosses it at this height)
        let z = zc + dz, g = glassSec(z), y = 0;
        for (let k = 0; k < (lean ? 8 : 1); k++) {
          g = glassSec(z);
          y = g.y + g.top * Math.pow(sn, 2 / g.n);
          if (lean) z = zc + dz - lean * (y - glassSec(zc).y);
        }
        const ex = 2 / g.n;
        const x = g.w * Math.sign(c) * Math.pow(Math.abs(c), ex);
        // the superellipse's outward normal
        const nx = (Math.sign(x) * Math.pow(Math.abs(x / g.w), g.n - 1)) / g.w;
        const ny = Math.pow(Math.max(0, (y - g.y) / g.top), g.n - 1) / g.top;
        const l = Math.hypot(nx, ny) || 1;
        pos.push(x - (nx / l) * inner, y - (ny / l) * inner, z, x + (nx / l) * proud, y + (ny / l) * proud, z);
      }
    }
    // four vertices a sample: front inner, front outer, back inner, back outer
    const q = (a: number, b: number, c: number, d: number) => idx.push(a, b, c, a, c, d);
    for (let i = 0; i < N; i++) {
      const a = i * 4, b = a + 4;
      q(a + 1, b + 1, b + 3, a + 3); // outside
      q(a, b, b + 1, a + 1); // front
      q(a + 2, a + 3, b + 3, b + 2); // back
      q(a, a + 2, b + 2, b); // inside
    }
    q(0, 1, 3, 2);
    q(N * 4, N * 4 + 2, N * 4 + 3, N * 4 + 1);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };
  const cockpits: CockpitPlace = { front: EYE_FRONT, rear: EYE_REAR, glass: glassSec, band: frameBand, archZ: ARCH_Z, archLean: ARCH_LEAN, bowZ: BOW_Z, bowLean: BOW_LEAN, paint: painted };
  buildCanopyFrames(v, cockpits);
  // the cockpits seen through the glass: a dark lining just inside the body's well under the canopy
  // (the well's walls otherwise take the fuselage's side paint and read light grey)
  {
    const zs = stations(-5.9, -2.54, 34);
    const rings: P2[][] = [];
    for (const z of zs) {
      const p = BODY(z), e = p.length - 1; // (the rail, the well's floor beside it, its middle)
      const half: P2[] = [];
      const mir: P2 = [-p[e - 1][0], p[e - 1][1]];
      for (let k = 0; k < 8; k++) half.push(crSeg(p[e - 3], p[e - 2], p[e - 1], p[e], k / 8, [0, 0]));
      for (let k = 0; k < 8; k++) half.push(crSeg(p[e - 2], p[e - 1], p[e], mir, k / 8, [0, 0]));
      half.push([0, p[e][1]]);
      // 2 cm in from the skin, along the inward normal
      const ins = half.map((pt, k) => {
        const a = half[Math.max(0, k - 1)], b = half[Math.min(half.length - 1, k + 1)];
        const tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1;
        return [pt[0] + (ty / l) * 0.02, pt[1] - (tx / l) * 0.02] as P2;
      });
      // (its edge inside the glass's, up in the rail, so nothing light shows between the two; at the tail, where the rim
      // closes in, further inside it)
      const tail = sstep(-2.78, -2.62, z), xIn = half[0][0] - 0.014 - 0.022 * tail;
      for (const q of ins) q[0] = Math.min(q[0], xIn);
      ins[0] = [xIn, half[0][1] - 0.008 - 0.016 * tail];
      rings.push([...ins, ...ins.slice(0, -1).reverse().map(([x, y]) => [-x, y] as P2)]);
    }
    const pos: number[] = [];
    const idx: number[] = [];
    const n = rings[0].length;
    rings.forEach((r, i) => r.forEach(([x, y]) => pos.push(x, y, zs[i])));
    for (let i = 0; i < rings.length - 1; i++) {
      for (let j = 0; j < n - 1; j++) {
        const a = i * n + j, b = a + n;
        idx.push(a, a + 1, b + 1, a, b + 1, b);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const lining = v.addMesh(g, new THREE.MeshStandardMaterial({ color: 0x26292c, roughness: 0.85, metalness: 0.1, side: THREE.DoubleSide }));
    v.hideInCockpit.push(lining);
  }
  for (const eye of [EYE_FRONT, EYE_REAR]) {
    addPilot(v, eye.clone(), 0.2, { style: 'us', stick: 'center', martinBaker: false });
  }
  buildCockpits(v, cockpits);

  // --- wings --------------------------------------------------------------------------
  // the wing with its flaps and ailerons out to the tip cap's joint, then the cap: the wing carried on
  // to the tip and cut off by the raked edge, which is rounded
  const panels = wingPanels([...WING.filter((s) => s.x < WING_CAP), wingSt(WING_CAP)], [
    { x0: FLAP.x0, x1: FLAP.x1, hinge: FLAP.hinge, kind: 'flap', maxDeg: 30 },
    { x0: AIL.x0, x1: AIL.x1, hinge: AIL.hinge, kind: 'aileron', maxDeg: 20 },
  ], { ...WING_OPT, tip: 'flat' });
  // ahead of the hinges the wing is one unbroken skin from root to cap: built in one piece, not from the panels
  // (their end caps met at the flap's root and at the kink and drew a dark line from the leading edge back).
  // Behind the hinge line only what doesn't move: beside the boom. (Flap and aileron meet at the kink: a sliver of wing left between
  // them would stand out like a spike when they part)
  const hingeZ = (x: number) => (x < WING_KINK ? FLAP.hinge(x) : AIL.hinge(x));
  const fixedAft = (sections: WingStation[]) => wing({ ...WING_OPT, sections, front: hingeZ, root: 'flat', tip: 'flat' });
  const wingSkin = join([
    wing({ ...WING_OPT, sections: [...WING.filter((s) => s.x < WING_CAP), wingSt(WING_CAP)], back: hingeZ, root: 'flat', tip: 'flat' }),
    fixedAft([...WING.filter((s) => s.x < FLAP.x0), wingSt(FLAP.x0, stationAt(WING, FLAP.x0).le)]),
  ]);
  skin(both(wingSkin));
  const tipCap = wing({ ...WING_OPT, sections: [wingSt(WING_CAP), wingSt(WING_TIP.cornerX), wingSt(WING_TIP.x)], back: wingRake, backRound: true, tip: 'round', root: 'flat', spanSub: 10 });
  skin(both(tipCap));
  // on the tip's leading corner a small white antenna fairing pointing forward, and the position light's
  // lens just behind it on the tip's outer edge (red on the left, green on the right: the game's
  // position light itself, so it glows at night, shaped to the lens)
  {
    const yLe = wingY(WING_TIP.x) - wingDroop(WING_TIP.x) - EDGE_DROP(WING_TIP.x);
    const z0 = WING_TIP.le - EDGE_FWD;
    const ant = lathe([[0.003, z0 - 0.13], [0.022, z0 - 0.115], [0.035, z0 - 0.075], [0.04, z0 - 0.01], [0.039, z0 + 0.1], [0.03, z0 + 0.17], [0.003, z0 + 0.2]], 16, WING_TIP.x - 0.012, yLe - 0.012);
    v.addMesh(both(ant), new THREE.MeshStandardMaterial({ color: 0xd9d8d0, roughness: 0.5, metalness: 0 }));
    for (const side of [1, -1]) {
      v.addNavLight(new THREE.Vector3(side * (WING_TIP.x + 0.012), yLe + 0.004, z0 + 0.25), side > 0 ? 'green' : 'red');
      // (the light's mesh is a 0.08 m sphere: down to a 3 cm lens, long fore and aft)
      v.body.children[v.body.children.length - 1].scale.set(0.17, 0.22, 0.56);
    }
  }
  for (const cs of panels.moving) {
    for (const side of [1, -1] as const) {
      const g = stamp(side > 0 ? cs.geo.clone() : mirror(cs.geo));
      const a = cs.axis.clone();
      if (side < 0) a.x = -a.x;
      v.addSurface(g, paint, new THREE.Vector3(cs.hinge.x * side, cs.hinge.y, cs.hinge.z), side > 0 ? a : a.negate(), cs.kind, side, cs.maxDeg);
    }
  }

  // stabilators (all-moving, pivot on the booms)
  const stab = wing({ sections: STAB, chordPts: 26, spanSub: 7, tip: 'round', thickPos: 0.42 });
  for (const side of [1, -1] as const) {
    const g = stamp(side > 0 ? stab.clone() : mirror(stab));
    v.addSurface(g, paint, new THREE.Vector3(1.8 * side, STAB_Y, STAB_PIVOT_Z), new THREE.Vector3(1, 0, 0), 'stab', side, 22);
  }

  // fins with rudders. The root thickens into the boom (the fins' thick root fairings, 0.4 m up where
  // the boom's top is): stations on the fin's own leading and trailing edges.
  const finAt = (h: number, t: number): WingStation => {
    const [a, b] = FIN, u = (h - a.x) / (b.x - a.x);
    return { x: h, le: a.le + (b.le - a.le) * u, te: a.te + (b.te - a.te) * u, t };
  };
  const finSecs = [finAt(-0.1, 0.098), finAt(0.4, 0.098), finAt(1.0, 0.098), FIN[1]];
  const tipH = FIN[1].x, tipLE = FIN[1].le, tipTE = FIN[1].te;
  for (const side of [1, -1] as const) {
    const m = finMatrix(FIN_ROOT.x * side, FIN_ROOT.y, FIN_ROOT.cant, side);
    m.premultiply(new THREE.Matrix4().makeTranslation(-FIN_ROOT.x * side, 0, -FIN_ROOT.toeZ));
    m.premultiply(new THREE.Matrix4().makeRotationY((-side * FIN_ROOT.toe * Math.PI) / 180));
    m.premultiply(new THREE.Matrix4().makeTranslation(FIN_ROOT.x * side, 0, FIN_ROOT.toeZ));
    const f = finPanels(finSecs, RUDDER, m, { chordPts: 28, sink: 0.2 });
    skin(f.fixed);
    v.addSurface(stamp(f.rudder.geo), paint, f.rudder.hinge, f.rudder.axis, 'rudder', side, 25);
    // tip fairings (F-15EX): a long antenna pod along the tip, its round nose well ahead of the
    // leading edge and its end just past the trailing edge, with two aft-facing antenna stubs under
    // it on the trailing edge. The left pod is the longer, fatter one (as on the F-15E).
    const top = new THREE.Vector3(tipH, 0, (tipLE + tipTE) / 2).applyMatrix4(m);
    const R = side < 0 ? 0.072 : 0.064;
    const zN = tipLE - (side < 0 ? 0.64 : 0.6), zA = tipTE + 0.05;
    const py = top.y + 0.03;
    const pod = lathe(
      [
        [0.004, zN],
        [R * 0.34, zN + 0.025],
        [R * 0.64, zN + 0.08],
        [R * 0.87, zN + 0.17],
        [R * 0.98, zN + 0.3],
        [R, zN + 0.45],
        [R, zA - 0.12],
        [R * 0.92, zA - 0.05],
        [R * 0.62, zA - 0.012],
        [0.004, zA],
      ],
      16,
      top.x,
      py,
    );
    skin(pod);
    // the stubs: short cylinders out of the trailing edge, dark antenna caps on their ends
    const caps: THREE.BufferGeometry[] = [];
    for (const dh of [0.15, 0.31]) {
      const h = tipH - dh, y = FIN_ROOT.y + h;
      const zt = FIN[0].te + (tipTE - FIN[0].te) * (h / tipH);
      const r = 0.031, z0 = zt - 0.2, z1 = zt + 0.11;
      skin(lathe([[0.004, z0], [r, z0 + 0.03], [r, z1 - 0.025], [r * 0.9, z1 - 0.012]], 12, top.x, y));
      caps.push(lathe([[r * 0.9, z1 - 0.014], [r * 0.7, z1 - 0.002], [0.004, z1 + 0.004]], 12, top.x, y));
    }
    v.addMesh(join(caps), pm.antenna);
    v.addNavLight(new THREE.Vector3(top.x, py, zA - 0.025), 'formation');
  }

  // --- engines -----------------------------------------------------------------------
  // Two F110-GE-129 nozzles between the booms, a metre ahead of the boom tails and the stabilators' roots: the
  // stabilators reach a good metre past the exits. (nozzles.ts: built and moved like the animated 3D model's.)
  // The pipe runs 1.3 m on into the body, to the flame holder. The petals take two seconds end to end, as there.
  for (const sx of [-1, 1]) {
    const nz = nozzleF15EX({ cx: NOZ.x * sx, cy: NOZ.y, z0: NOZ.z0, z1: NOZ.z1, r0: NOZ.r0, r1: NOZ.r1, floor: NOZ.floor });
    const nzOut = v.addMesh(nz.outer, nz.mat);
    const nzIn = v.addMesh(nz.inner, pm.nozzleIn);
    nzIn.userData.detail = true;
    v.morphNozzle(nzOut, nzIn);
    v.nozzles.push({ pos: new THREE.Vector3(NOZ.x * sx, NOZ.y, NOZ.z1 - 0.1), radius: 0.4, depth: NOZ.z1 - 0.1 - NOZ.floor, area: nz.area, swing: 0.5 });
  }
  v.buildFlames(PLUMES.f110);

  // Between the nozzles there is next to nothing (photos of the jet from behind, and the 3D model): the painted body
  // stops level with the black rings, closed by a slim dark plate, and only the arresting hook runs on behind
  // it -- a thin shank on the jet's middle and a small bright hook point, stowed clear of both nozzles.
  const web = loftProfile({
    stations: [AFT_END - 0.06, AFT_END + 0.08, AFT_END + 0.13],
    profile: (z) => rrect2(0, -0.085, z > AFT_END + 0.1 ? 0.035 : 0.062, z > AFT_END + 0.1 ? 0.15 : 0.185, 0.02, 0.02, 2),
    sub: 1,
    full: true,
    capStart: true,
    capEnd: true,
  });
  v.addMesh(web, pm.darkMetal).userData.detail = true;
  // The hook: a long shank on a hinge up between the engines, its point just behind the closing plate. H drops
  // it: 57 deg down, the point coming to the height of the wheels. Its hinge, length and angle are the 3D model's;
  // stowed, only the last half metre shows, where it always did.
  {
    const HOOK = new THREE.Vector3(0, -0.368, 5.255), TIP = new THREE.Vector3(0, -0.1, 7.62);
    const pivot = new THREE.Group();
    pivot.position.copy(HOOK);
    v.body.add(pivot);
    const len = HOOK.distanceTo(TIP);
    // drawn along +z from the hinge, then laid on the stowed line
    const lie = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), TIP.clone().sub(HOOK).normalize());
    const tubeZ = (r0: number, r1: number, z0: number, z1: number) => strip(new THREE.CylinderGeometry(r1, r0, z1 - z0, 14).rotateX(Math.PI / 2).translate(0, 0, (z0 + z1) / 2));
    const put = (g: THREE.BufferGeometry, m: THREE.Material) => {
      const mesh = v.addMesh(g.applyQuaternion(lie), m, pivot);
      mesh.userData.detail = true;
      return mesh;
    };
    put(join([tubeZ(0.05, 0.045, 0, 0.9), tubeZ(0.052, 0.052, 0.86, 0.94), tubeZ(0.036, 0.034, 0.9, len - 0.1)]), new THREE.MeshStandardMaterial({ color: 0xb4b6b4, roughness: 0.45, metalness: 0.45 }));
    // black bands toward the point
    put(join([1.55, 1.7, 1.85, 2.0].map((z) => tubeZ(0.038, 0.038, z, z + 0.07))), pm.rubber);
    // the point: a curved shoe turned down to take the wire
    const shoe = new THREE.Shape();
    shoe.moveTo(-0.16, 0.035);
    shoe.lineTo(0.02, 0.05);
    shoe.quadraticCurveTo(0.09, 0.02, 0.085, -0.08);
    shoe.lineTo(0.045, -0.085);
    shoe.quadraticCurveTo(0.035, -0.02, -0.02, -0.03);
    shoe.lineTo(-0.16, -0.035);
    shoe.closePath();
    const sg = new THREE.ExtrudeGeometry(shoe, { depth: 0.07, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2 });
    put(strip(sg.translate(0, 0, -0.035).rotateY(-Math.PI / 2).translate(0, 0, len)), new THREE.MeshStandardMaterial({ color: 0xa9aaa6, roughness: 0.4, metalness: 0.6 }));
    // the bay it swings out of, and the bay's small door hanging at its front edge: seen only with the hook out
    const bz0 = 5.2, bz1 = 5.75, bw = 0.085;
    const under = (z: number) => BODY(z)[0][1] - 0.006;
    const bay = new THREE.BufferGeometry();
    bay.setAttribute('position', new THREE.Float32BufferAttribute([-bw, under(bz0), bz0, bw, under(bz0), bz0, bw, under(bz1), bz1, -bw, under(bz1), bz1], 3));
    bay.setIndex([0, 1, 2, 0, 2, 3]);
    bay.computeVertexNormals();
    const bayMesh = v.addMesh(bay, new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.9, metalness: 0.1, side: THREE.DoubleSide }));
    const hatch = v.addMesh(strip(new THREE.BoxGeometry(bw * 2, 0.42, 0.014).translate(0, -0.21, 0).rotateX(0.23).translate(0, under(bz0), bz0)), pm.darkMetal);
    bayMesh.visible = hatch.visible = false;
    v.movers.push({ pivot, axis: new THREE.Vector3(1, 0, 0), maxDeg: 57.5, drive: 'hook', secs: 1.2, k: 0, show: [bayMesh, hatch], tip: TIP });
  }

  // --- probes, vents, antennas, lights ---------------------------------------------------
  buildFittings(v, {
    skin, skinSide, skinTop, boomSide, trunkSide,
    wingEdge: (x) => new THREE.Vector3(x, wingY(x) - wingDroop(x) - EDGE_DROP(x), x + WING_LE0 - EDGE_FWD),
  });
  // the missile warning system's sensors, new on the F-15EX (The Aviationist, October 2026): two wedge fairings
  // beside the rear cockpit under the canopy's sill, one on each tail fairing, one on top between the engines
  // behind the speedbrake and one underneath. The wedges are where the side photo has them.
  // GUESS: the size of the small ones, and where exactly the one underneath sits.
  {
    // (thick at the front and tapering aft: a flat top that starts at the front on the wall and is widest at z -4.14, a
    // front face raked back from it, an upright outer face 10 cm deep there, a slanted underside. Each corner is the mean of
    // three photos of real F-15EXs, from the front, right and left, and the 3D model, most within 4 cm of it.)
    const at = (z: number, y: number, out: number) => new THREE.Vector3(skinSide(z, y) + out, y, z);
    const A = at(-4.37, 0.873, -0.03), B = new THREE.Vector3(0.743, 0.905, -4.14), C = at(-3.345, 0.955, -0.03), D = at(-4.27, 0.715, -0.03), E = new THREE.Vector3(0.74, 0.8, -4.125), F = at(-3.36, 0.915, -0.03);
    const tri = (...p: THREE.Vector3[]) => p.flatMap((q) => [q.x, q.y, q.z]);
    const wedge = new THREE.BufferGeometry();
    wedge.setAttribute('position', new THREE.Float32BufferAttribute([...tri(A, C, B), ...tri(A, B, E), ...tri(A, E, D), ...tri(B, C, F), ...tri(B, F, E), ...tri(D, E, F)], 3));
    // (indexed: mirror() turns only an indexed part's faces round, so without it the left one was inside out)
    wedge.setIndex(Array.from({ length: 18 }, (_, i) => i));
    wedge.computeVertexNormals();
    skin(both(wedge));
    const win = new THREE.SphereGeometry(1, 16, 10);
    const eyes: THREE.BufferGeometry[] = [], domes: THREE.BufferGeometry[] = [];
    const ball = (x: number, y: number, z: number, rx: number, ry: number, rz: number) => {
      const g = win.clone();
      g.scale(rx, ry, rz);
      g.translate(x, y, z);
      return g;
    };
    for (const sx of [-1, 1]) {
      domes.push(ball(sx * BOOM_XO(8.6), 0.1, 8.6, 0.045, 0.06, 0.12));
      eyes.push(ball(sx * (BOOM_XO(8.6) + 0.036), 0.1, 8.6, 0.015, 0.03, 0.04));
    }
    // (the one on top: a low round dome in the valley between the engines, at the end of the ridge)
    const DOME_Z = 3.55, yt = skinTop(DOME_Z, 0), yu = BODY(2.6)[0][1];
    domes.push(ball(0, yt, DOME_Z, 0.11, 0.055, 0.11), ball(0, yu, 2.6, 0.07, 0.07, 0.15));
    eyes.push(ball(0, yt + 0.044, DOME_Z, 0.04, 0.016, 0.04), ball(0, yu - 0.058, 2.6, 0.035, 0.018, 0.045));
    skin(join(domes));
    v.addMesh(join(eyes), pm.antenna).userData.detail = true;
  }
  // blade antennas (painted like the jet), standing on the body's top and belly centre lines
  const topY = (z: number) => { const p = BODY(z); return p[p.length - 1][1]; };
  const belly = (z: number) => BODY(z)[0][1];
  /** a blade antenna swept back, 0.31 m tall, its base at height y from z aft; up (1) or down (-1) */
  const swept = (y: number, z: number, up: number) => {
    const s = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(0.15, 0), new THREE.Vector2(0.27, 0.31), new THREE.Vector2(0.16, 0.31)]);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: true, bevelSize: 0.005, bevelThickness: 0.007, bevelSegments: 2 });
    g.translate(0, 0, -0.006).rotateY(-Math.PI / 2);
    if (up < 0) g.rotateZ(Math.PI);
    return strip(g.translate(0, y, z));
  };
  const ant = join([
    // (one tall blade behind the canopy, and two under the nose: the side photo)
    blade(new THREE.Vector3(0, belly(1.8) + 0.01, 1.8), 0.22, 0.3, new THREE.Vector3(0, -1, 0)),
    swept(belly(-5.7) + 0.01, -5.77, -1),
    swept(belly(-6.75) + 0.01, -6.85, -1),
  ]);
  skin(ant);
  v.addMesh(swept(topY(-1.2) - 0.015, -1.31, 1), new THREE.MeshStandardMaterial({ color: 0x6d747a, roughness: 0.55, metalness: 0.05 }));
  buildDetails(v, {
    skin, skinTop, belly, eyes: [EYE_FRONT, EYE_REAR], canopyW: CANOPY_W, rail: RAIL, boomBottom: BOOM_B, tankX: CFT_X, finX: FIN_ROOT.x,
  });
  // (the wingtip position lights are the tip lenses, added with the wing); the strobes, small
  // (the light's mesh is scaled down after it is added)
  const navLight = (p: THREE.Vector3, kind: 'red' | 'green' | 'strobe', scale: number) => {
    v.addNavLight(p, kind);
    v.body.children[v.body.children.length - 1].scale.setScalar(scale);
  };
  navLight(new THREE.Vector3(0, topY(4.8) + 0.04, 4.8), 'strobe', 0.6);
  navLight(new THREE.Vector3(0, belly(1.0) - 0.04, 1.0), 'strobe', 0.6);

  // --- landing gear ----------------------------------------------------------------------
  // the gear doors are white inside; the nose gear's door carries the jet's last four digits in black
  // (the ground photos)
  const c = document.createElement('canvas');
  c.width = 180;
  c.height = 400;
  const g = c.getContext('2d')!;
  g.fillStyle = '#e4e5e2';
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#17181b';
  g.font = 'bold 78px "Arial Narrow", Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(team === 'blue' ? '0001' : '2315', c.width / 2, c.height * 0.4);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const white = new THREE.MeshStandardMaterial({ color: 0xdfe0dd, roughness: 0.6, metalness: 0.05 });
  // (the legs, wheels and braces, and how they fold: see f15exGear.ts)
  buildLegs15(v, v.ac.spec.gear.height, new THREE.MeshStandardMaterial({ color: 0xcdcfcb, roughness: 0.55, metalness: 0.08 }));
  // Its doors. The big ones ahead of each leg open for the wheel to pass and shut again behind it, so a jet on the
  // ground or on approach shows only two kinds: the one behind the nose leg, leaning back, and the one hanging
  // inboard of each main leg, ribbed white toward the wheel, its lower edge cut to a point (photos at Guam and
  // Portland; hinges and angles off the 3D model).
  let bayDoors: BayDoors | null = null;
  {
    const doorMat = new THREE.MeshStandardMaterial({ color: '#7e8b96', roughness: 0.6, metalness: 0.2 });
    const digits = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.62, metalness: 0.05 });
    const ribMat = new THREE.MeshStandardMaterial({ color: 0xb9bcba, roughness: 0.6, metalness: 0.1 });
    const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    const rect = (l: number, h: number): P2[] => [[-l / 2, 0], [-l / 2, h], [l / 2, h], [l / 2, 0]];
    // plates for the far model; up close buildBays15 makes each of them out of the belly's own skin. All of them hang on the
    // 3D model's hinge lines and open by its angles (DOORS15).
    const hung = (d: DoorDef, s: 1 | -1, plate: Omit<Parameters<typeof gearDoor>[1], 'hinge' | 'shut' | 'mat'>) => {
      gearDoor(v, { ...plate, hinge: at(0, 0, 0), shut: 0, mat: doorMat });
      const leg = v.gear[v.gear.length - 1];
      hangDoor(leg, d, s);
      return leg;
    };
    const noseLeg = hung(DOORS15.noseLeg, 1, { along: 'x', outline: rect(0.344, 0.9), tip: -15, motion: 'leg', inner: { mat: white, facing: -1 } });
    const noseBay = hung(DOORS15.noseBay, 1, { along: 'z', outline: rect(1.4, 0.39), tip: 13, motion: 'cycle', inner: { mat: white, facing: 1 } });
    const mainLeg: GearLeg[] = [], mainBay: GearLeg[] = [], mainInner: GearLeg[] = [];
    for (const sx of [-1, 1] as const) {
      mainLeg.push(hung(DOORS15.leg, sx, { along: 'z', outline: [[-0.48, 0], [-0.46, 0.33], [0.04, 0.55], [0.46, 0.45], [0.45, 0]], motion: 'last', inner: { mat: white, facing: sx }, ribs: ribMat }));
      mainBay.push(hung(DOORS15.outer, sx, { along: 'z', outline: [[-0.55, 0], [-0.55, 0.61], [0.55, 0.61], [0.53, 0.26], [0.17, 0]], tip: 8 * sx, motion: 'cycle', inner: { mat: white, facing: -sx } }));
      mainInner.push(hung(DOORS15.inner, sx, { along: 'z', outline: rect(1.1, 0.45), tip: 9 * sx, motion: 'cycle', inner: { mat: white, facing: sx } }));
    }
    bayDoors = { noseLeg, noseBay, mainLeg: [mainLeg[0], mainLeg[1]], mainBay: [mainBay[0], mainBay[1]], mainInner: [mainInner[0], mainInner[1]], digits };
  }

  // nothing but the duct between an intake's mouth and its fan
  clearDucts(v.body, ductParts);
  tiltIntakes(v, ductParts);
  // the bays behind the gear doors, and the openings cut in the skin under them (see f15exBays.ts; after the ducts are
  // cleared, which would take the bays' roofs, just under the ducts, for something in them)
  if (bayDoors) buildBays15(v, bayDoors);
}
