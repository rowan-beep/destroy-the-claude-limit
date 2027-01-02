// F/A-18E Super Hornet (Block II, single seat): 18.31 m long, 12.76 m across the wings, 4.88 m tall. Big leading-edge extensions run
// from beside the windscreen back to the wing; under them the two raked intakes, cut off along one slanted plane; a wing with a
// dog-tooth where its outer panel folds, full-span leading-edge flaps, big flaps and drooping ailerons; two broad fins canted
// outward ahead of the tailplanes; two F414s side by side; twin nose wheels with a launch bar, and trailing-arm main legs.

import * as THREE from 'three';
import { AirframeVisual } from './visual';
import { addPilot } from './pilot';
import { P2, P3, WingStation, loftProfile, stations, mergeStations, wing, mirror, join, stamp, lathe, ring, Livery, skinMaterial, curve, colorize, finMatrix, strip, skinRings } from './kit';
import { partMaterials, acrylic } from './parts';
import { nozzleFA18 } from './nozzles';
import { buildCanopy, buildGearSet, wingPanels, finPanels, sectionsFromProfile } from './common';
import { SPECS } from '../specs';
import { buildGear18, PINS } from './fa18Gear';
import { buildCockpit18 } from './fa18Cockpit';
import { buildBrakes18, buildDetails18, flapBrackets, Fin18 } from './fa18Details';
import { livery18 } from './fa18Paint';
import { LOFTS, BODY, bodyRing, NOSE_Z, SCREEN_Z, TAIL_Z, JOIN_Z, LEX_END, RIDGE_Z, RIDGE_END, TAIL_Z0, END_Z, nacelle, behindLip, wedge, FAN, DUCT_SEAM, CANOPY, BOW_Z, GLASS_END, GLASS_TIP, glassSheet, railSheet, creased } from './fa18Shape';
import { PLUMES } from './plume';

// The wing, the tailplanes and the fins: outlines, thickness and place measured on War Thunder's model like the body (fa18Shape.ts).
// (t: kit.ts's wing() builds half the thickness its `t` says, so every t here is twice the real one)
/** the wing folds here; the outer panel's leading edge stands 15 cm further forward, the dog-tooth */
const FOLD = 4.625;
const wle = (x: number) => (x < FOLD ? -0.1 + (x - 1.9) * 0.565 : 1.265 + (x - FOLD) * 0.5615);
const wte = curve([[1.08, 4.36], [1.3, 4.345], [1.9, 4.306], [2.5, 4.29], [3, 4.266], [3.5, 4.24], [4, 4.215], [4.62, 4.185], [4.9, 4.185], [5.4, 4.155], [5.9, 4.125], [6.36, 4.108]]);
const wt = curve([[1.08, 0.15], [1.3, 0.149], [1.5, 0.14], [1.7, 0.134], [1.95, 0.131], [2.5, 0.128], [3, 0.126], [3.5, 0.12], [4, 0.116], [4.4, 0.111], [4.62, 0.108], [4.9, 0.102], [5.4, 0.099], [5.9, 0.096], [6.36, 0.094]]);
const wy = curve([[1.08, 0.405], [1.3, 0.399], [1.7, 0.379], [1.95, 0.369], [2.5, 0.349], [3, 0.331], [3.5, 0.312], [4, 0.298], [4.4, 0.287], [4.62, 0.28], [4.9, 0.271], [5.4, 0.257], [5.9, 0.243], [6.36, 0.234]]);
const WING: WingStation[] = [1.08, 1.27, 1.5, 1.7, 1.9, 2.5, 3, 3.5, 4, 4.4, FOLD - 0.001, FOLD + 0.001, 4.9, 5.4, 5.9, 6.355].map((x) => ({ x, le: wle(x), te: wte(x), y: wy(x), t: wt(x) }));
/** how far the trailing edge stands above the chord's front part, and how far the leading edge hangs below it */
const RISE = curve([[1.3, 0.042], [1.95, 0.032], [2.5, 0.037], [3.5, 0.044], [4.4, 0.04], [5.4, 0.037], [6.36, 0.033]]);
const DROOP = curve([[1.9, 0.04], [2.5, 0.035], [3.5, 0.031], [4.4, 0.04], [4.7, 0.052], [5.4, 0.043], [5.9, 0.03], [6.36, 0.025]]);
const lefHinge = curve([[1.89, 0.77], [2.5, 0.93], [3, 1.13], [3.5, 1.31], [4, 1.51], [4.4, 1.67], [4.624, 1.752], [4.626, 1.74], [4.9, 1.88], [5.4, 2.06], [5.9, 2.26], [6.36, 2.44]]);
const flapHinge = (x: number) => 2.95 + (x - 1.3) * 0.133;
const STAB: WingStation[] = [
  // (inboard its leading edge runs along the nacelle's side, which draws in toward the nozzle)
  { x: 0.96, le: 7.44, te: 7.88, y: 0.045, t: 0.16 },
  { x: 1.1, le: 6.14, te: 7.96, y: 0.045, t: 0.145 },
  { x: 1.17, le: 5.2, te: 7.997, y: 0.045, t: 0.111 },
  { x: 2, le: 6.045, te: 8.452, y: 0.03, t: 0.094 },
  { x: 2.8, le: 6.892, te: 8.888, y: 0.016, t: 0.071 },
  { x: 3.1, le: 7.225, te: 9.033, y: 0.01, t: 0.062 },
  { x: 3.5, le: 7.666, te: 8.844, y: 0.004, t: 0.05 },
  { x: 3.575, le: 7.75, te: 8.8, y: 0.003, t: 0.046 },
];
const STAB_RISE = curve([[1, 0.083], [2, 0.061], [3.1, 0.028], [3.6, 0.022]]), STAB_DROOP = curve([[1, 0.026], [2, 0.018], [3.1, 0.011], [3.6, 0.008]]);
const STAB_PIVOT = new THREE.Vector3(1.204, 0.075, 6.693);
// the fins, canted 18.5 degrees outward: heights along the fin itself, from a foot 0.6 m up
const FIN_ROOT = { x: 1.038, y: 0.6, cant: 18.5 }, UP = Math.cos((18.5 * Math.PI) / 180);
/** a height above the jet's middle as a height along the fin */
const fh = (y: number) => (y - FIN_ROOT.y) / UP;
const FIN: WingStation[] = [
  // (below the rudder only its front part goes down into the body)
  { x: -0.165, le: 3.27, te: 5.64, t: 0.18 },
  { x: -0.16, le: 3.275, te: 6.48, t: 0.14 },
  { x: fh(0.8), le: 3.613, te: 6.524, t: 0.137 },
  { x: fh(1), le: 3.803, te: 6.557, t: 0.1285 },
  { x: fh(1.4), le: 4.178, te: 6.626, t: 0.125 },
  { x: fh(1.8), le: 4.55, te: 6.69, t: 0.122 },
  { x: fh(2.2), le: 4.931, te: 6.757, t: 0.12 },
  { x: fh(2.5), le: 5.221, te: 6.816, t: 0.1166 },
  { x: fh(2.8), le: 5.49, te: 6.868, t: 0.098 },
  { x: fh(2.975), le: 5.655, te: 6.895, t: 0.085 },
];
const RUDDER = { h0: -0.16, h1: fh(2.38), hinge: (h: number) => 5.7 + h * 0.345 };
/** the engines' middles */
const NOZ = { x: 0.4765, y: 0.0995 };

const liveries = new Map<string, Livery>();

export function buildFA18(v: AirframeVisual): void {
  const pm = partMaterials();
  const team = v.ac.team;
  let L = liveries.get(team);
  if (!L) {
    L = livery18(team);
    liveries.set(team, L);
  }
  const paint = skinMaterial({ top: new THREE.Color('#858c92'), bottom: new THREE.Color('#a9afb3'), livery: L, roughness: 0.6, metalness: 0.04, seamDepth: 0.0016, openSide: [2.2, 5.9, 0.42, 0.96] });
  v.paintMat = paint;
  const skin = (g: THREE.BufferGeometry) => v.addMesh(stamp(g), paint);

  // --- the body: the nose, the cockpit with the start of the extensions, the extensions back to the wing, and the engines' housing
  const span = (a: number, b: number, step: number) => stations(a, b, Math.max(2, Math.round((b - a) / step)));
  const hull = skin(creased(join([
    loftProfile({ stations: mergeStations(stations(NOSE_Z, -8.6, 14, 0.5, 0), span(-8.6, SCREEN_Z, 0.09)), ...LOFTS.nose, capStart: true }),
    loftProfile({ stations: mergeStations(span(SCREEN_Z, TAIL_Z, 0.07), [-4.88, -4.83, -2.64, TAIL_Z + 0.01]), ...LOFTS.cockpit }),
    loftProfile({ stations: span(TAIL_Z, LEX_END, 0.08), ...LOFTS.back }),
    loftProfile({ stations: span(JOIN_Z, RIDGE_Z, 0.09), ...LOFTS.aft }),
    loftProfile({ stations: mergeStations([TAIL_Z0], span(RIDGE_Z, END_Z, 0.09)), ...LOFTS.tail }), stern(),
    loftProfile({ stations: span(RIDGE_Z, RIDGE_END, 0.09), ...LOFTS.ridge }),
  ])));
  // (the extensions end in a flat face against the wing's root; it stops above the intakes, whose ducts run on through here)
  {
    const s = new THREE.Shape();
    bodyRing(LEX_END).map(([x, y]): P2 => [x, Math.max(y, 0.28)]).forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
    skin(strip(new THREE.ShapeGeometry(s).translate(0, 0, LEX_END)));
  }
  // (the body behind the intakes starts lower and wider than the one ahead of it: its open front, between the body, the intake's wall and
  // the wedge, is walled up, or the sky shows through it from ahead)
  {
    const low = bodyRing(JOIN_Z).filter(([x, y]) => x >= 0 && x < 0.365 && y < -0.45).sort((a, b) => a[0] - b[0] || b[1] - a[1]);
    const s = new THREE.Shape([...low, [0.4, -0.72], [0.44, -0.42], [0, -0.42]].map(([x, y]) => new THREE.Vector2(x, y)));
    const wall = strip(new THREE.ShapeGeometry(s).rotateY(Math.PI).translate(0, 0, JOIN_Z + 0.002));
    // (and a flange 3 cm deep behind the joint with the intake's skin, whose outline differs by a few millimetres)
    const seam = bodyRing(JOIN_Z).filter(([x, y]) => (x > 0.33 && y < -0.5) || (x > 1.03 && y < 0.21)).map(([x, y]): P2 => [x, y]), pos: number[] = [];
    seam.sort((a, b) => Math.atan2(a[1] + 0.25, a[0] - 0.72) - Math.atan2(b[1] + 0.25, b[0] - 0.72));
    const inner = seam.map(([x, y]): P2 => { const l = Math.hypot(x - 0.72, y + 0.25); return [x - ((x - 0.72) / l) * 0.03, y - ((y + 0.25) / l) * 0.03]; });
    const z = JOIN_Z + 0.001;
    for (let i = 0; i + 1 < seam.length; i++) for (const [x, y] of [seam[i], inner[i], seam[i + 1], seam[i + 1], inner[i], inner[i + 1]]) pos.push(x, y, z);
    const flange = strip(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)));
    flange.computeVertexNormals();
    skin(join([wall, mirror(wall), flange, mirror(flange)]));
  }
  v.fuselageSections = sectionsFromProfile(BODY, -9.0, 7.4, 40);

  // --- the intakes, and the wedge between each of them, the body and the extension above
  const { skin: trunk, rim, duct } = nacelle();
  const lipPaint = new THREE.MeshStandardMaterial({ color: 0x8e9599, roughness: 0.62, metalness: 0.02 });
  // (off-white inside, in shadow within a metre)
  const lit = colorize(duct, (p, c) => {
    const d = Math.max(0, behindLip(Math.abs(p.x), p.y, p.z)), k = (0.3 * Math.exp(-d / 0.5) + 0.004) * (Math.abs(d - DUCT_SEAM) < 0.0055 ? 0.3 : 1);
    c.setRGB(k, k * 0.985, k * 0.95);
  });
  const face = engineFace();
  const still = face.still.translate(FAN.cx, FAN.cy, FAN.z);
  for (const sx of [-1, 1]) v.addFan(face.blades, pm.duct, FAN.cx * sx, FAN.cy, FAN.z, 28, -1);
  for (const m of [(g: THREE.BufferGeometry) => g, mirror]) {
    skin(m(creased(trunk)));
    v.addMesh(m(creased(rim)), lipPaint);
    {
      // (seen from the side it lies behind the intake: it takes the plain field over the nose, not the lines and shades drawn there)
      const g = stamp(m(creased(wedgeMesh()))), at = (g.attributes.position as THREE.BufferAttribute).clone();
      for (let i = 0; i < at.count; i++) at.setXYZ(i, at.getX(i), at.getY(i) + 2.8, at.getZ(i) - 8.8);
      skin(g.setAttribute('skin', at));
    }
    v.addMesh(join([m(lit), m(still)]), pm.duct);
  }

  // --- canopy: a windscreen and one clear bubble behind it, its tail painted; both stand on a painted rail
  v.cockpitEye.set(0, 1.2, -4.41);
  buildCanopy(v, CANOPY, BOW_Z, []);
  {
    const glass = v.canopy!, far = glass.children[0] as THREE.Mesh;
    glass.geometry = glassSheet(mergeStations(stations(CANOPY[0].z - 0.012, GLASS_END, 56, 0.4, 0), [BOW_Z]));
    far.geometry = glass.geometry;
    const o = { absorb: 0.8, haze: 0.012, smudge: 0.4 }, p = { color: '#77797a', roughness: 0.05, metalness: 0.35, envMapIntensity: 1.35 };
    glass.material = acrylic(new THREE.MeshStandardMaterial(p), o);
    far.material = acrylic(new THREE.MeshStandardMaterial({ ...p, side: THREE.BackSide }), o);
    // the rails, the bow and the tail in the jet's paint
    const railZ = mergeStations(stations(-5.24, TAIL_Z, 48), [TAIL_Z + 0.012]); // (a finger's breadth over the joint: no hairline gap)
    skin(join([railSheet(1, railZ), railSheet(-1, railZ), glassSheet(stations(GLASS_END, GLASS_TIP, 18), 0.0005)]));
    const band = (a: number, b: number, h: number) => strip(glassSheet([a, a + 0.004, b - 0.004, b].map((d) => BOW_Z + d), [0.001, h, h, 0.001]));
    skin(band(-0.035, 0.035, 0.009));
    const frame = v.hideInCockpit[v.hideInCockpit.length - 1] as THREE.Mesh;
    frame.geometry.dispose();
    frame.geometry = join([band(-0.05, -0.034, 0.005), band(0.034, 0.05, 0.005)]);
  }
  addPilot(v, new THREE.Vector3(0, 1.2, -4.41), 0.3, { style: 'us', stick: 'center', martinBaker: true, own: true });
  buildCockpit18(v);

  // --- the wing: leading-edge flaps on both sides of the dog-tooth, flaps, and ailerons on the panels that fold
  const panels = wingPanels(
    WING,
    [
      { x0: 1.08, x1: 1.89, hinge: () => JOIN_Z + 0.02, kind: 'lef', maxDeg: 0, leading: true }, // (the root's front lies inside the extension: left out below)
      { x0: 1.89, x1: FOLD - 0.012, hinge: lefHinge, kind: 'lef', maxDeg: 20, leading: true },
      { x0: FOLD + 0.012, x1: 6.17, hinge: lefHinge, kind: 'lef', maxDeg: 20, leading: true },
      { x0: 1.27, x1: 4.385, hinge: flapHinge, kind: 'flap', maxDeg: 30 },
      { x0: 4.4, x1: 6.33, hinge: flapHinge, kind: 'aileron', maxDeg: 25 },
    ],
    { chordPts: 34, thickPos: 0.36, droop: DROOP, droopChord: 0.15, washDrop: (x) => -RISE(x), tip: 'flat' },
  );
  const fixed = uncapped(panels.fixed);
  skin(fixed);
  skin(mirror(fixed));
  for (const kind of ['lef', 'flap', 'aileron'] as const) {
    // (wingPanels cuts a surface wherever another one begins: put it together again)
    const all = panels.moving.filter((m) => m.kind === kind && m.maxDeg > 0);
    for (const run of kind === 'lef' ? [all.filter((m) => m.hinge.x < FOLD), all.filter((m) => m.hinge.x >= FOLD)] : [all]) {
      const geo = join([creased(join(run.map((m) => m.geo))), ...(kind === 'lef' ? [] : flapBrackets(kind))].map((g) => strip(g))), h = run[0].hinge, a0 = run[0].axis;
      for (const side of [1, -1] as const) {
        const g = stamp(side > 0 ? geo.clone() : mirror(geo)), a = a0.clone();
        if (side < 0) a.x = -a.x;
        if (kind === 'lef') a.negate(); // (the leading-edge flaps droop; about the shared axis they would swing up)
        v.addSurface(g, paint, new THREE.Vector3(h.x * side, h.y, h.z), side > 0 ? a : a.negate(), kind, side, run[0].maxDeg);
      }
    }
  }

  // --- the tailplanes, all-moving
  const stab = wing({ sections: STAB, chordPts: 28, spanSub: 7, tip: 'round', thickPos: 0.42, droop: STAB_DROOP, droopChord: 0.3, washDrop: (x) => -STAB_RISE(x) });
  for (const side of [1, -1] as const) v.addSurface(stamp(side > 0 ? stab.clone() : mirror(stab)), paint, new THREE.Vector3(STAB_PIVOT.x * side, STAB_PIVOT.y, STAB_PIVOT.z), new THREE.Vector3(1, 0, 0), 'stab', side, 24);

  // --- the fins
  const fins: Fin18[] = [];
  for (const side of [1, -1] as const) {
    const m = finMatrix(FIN_ROOT.x * side, FIN_ROOT.y, FIN_ROOT.cant, side), f = finPanels(FIN, RUDDER, m, { chordPts: 30, thickPos: 0.42, sink: 0.35 });
    skin(f.fixed);
    fins.push({ g: f.fixed, m, side, h: fh });
    v.addSurface(stamp(f.rudder.geo), paint, f.rudder.hinge, f.rudder.axis, 'rudder', side, 30);
  }

  // --- engines
  for (const sx of [-1, 1]) {
    // (z0: the petals' hinges; the engines point a little inward, so the exits stand 2 cm closer together)
    const nz = nozzleFA18({ cx: NOZ.x * sx, cy: NOZ.y, z0: 7.5755, z1: 8.2095, r0: 0.4435, r1: 0.321 });
    const nzOut = v.addMesh(nz.outer, nz.mat);
    const nzIn = v.addMesh(nz.inner, pm.nozzleIn);
    nzIn.userData.detail = true;
    v.morphNozzle(nzOut, nzIn);
    v.nozzles.push({ pos: new THREE.Vector3((NOZ.x - 0.021) * sx, NOZ.y, 8.17), radius: 0.29, depth: 2.04, area: nz.area, swing: 0.5, servo: 2, softRoot: true });
  }
  v.buildFlames(PLUMES.f414);

  // --- landing gear
  const { gear } = SPECS.FA18EF, pin = (p: readonly [number, number, number]) => new THREE.Vector3(...p);
  buildGearSet(v, {
    nose: { top: pin(PINS.nose), axle: new THREE.Vector3(0, -gear.height + 0.28, gear.nose), r: 0.28, w: 0.17, twin: true, retract: 'forward', doors: false },
    mains: { top: pin(PINS.main), axle: new THREE.Vector3(gear.track, -gear.height + 0.38, gear.main), r: 0.38, w: 0.305, retract: 'aft', outboard: 0, trailing: true, doors: false },
    doorColor: '#a9afb3',
  });
  buildGear18(v, paint);

  // --- the speedbrakes in the extensions, and all the small parts
  buildBrakes18(v, hull, paint);
  buildDetails18(v, skin, fins, duct);
}

/** the body's end wall round the two nozzles: the engines' long tubes show through it */
function stern(): THREE.BufferGeometry {
  const s = new THREE.Shape(bodyRing(END_Z).map(([x, y]) => new THREE.Vector2(x, y)));
  for (const k of [-1, 1]) s.holes.push(new THREE.Path().absarc(NOZ.x * k, NOZ.y, 0.41, 0, Math.PI * 2, true) as THREE.Path);
  return new THREE.ShapeGeometry(s, 24).translate(0, 0, END_Z);
}

/** the wing without the end walls inside it: wingPanels closes every stretch of it, and where two of them meet the hidden walls bend the light along the joint */
function uncapped(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const src = g.index ? g.toNonIndexed() : g, p = src.getAttribute('position'), pos: number[] = [], same = (a: number, b: number) => Math.abs(a - b) < 1e-5;
  for (let i = 0; i < p.count; i += 3) {
    const x = p.getX(i), z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
    if (same(x, p.getX(i + 1)) && same(x, p.getX(i + 2)) && x > 1.1 && x < 6.35 && z > Math.max(JOIN_Z, x > 1.8 ? lefHinge(x) : 0) - 0.05 && z < flapHinge(x) + 0.02) continue;
    for (let j = i; j < i + 3; j++) pos.push(p.getX(j), p.getY(j), p.getZ(j));
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setIndex(Array.from({ length: pos.length / 3 }, (_, i) => i));
  return creased(out);
}

/** the gap-filler between the body, the extension and the right intake: rings of its closed outline, straight from corner to corner */
function wedgeMesh(): THREE.BufferGeometry {
  const zs = [wedge.z0, -0.84, -0.81, -0.76, -0.71, -0.61, -0.51, -0.41, -0.31, -0.21, -0.11, -0.01, 0.09, 0.19, 0.29, 0.39, 0.49, wedge.z1];
  return skinRings(zs.map((z) => ring(wedge.at(z), [2, 3, 1, 2, 2, 4]).map(([x, y]): P3 => [x, y, z])), true, true, false);
}

/** the engine's face at the end of the duct: a round nose, the fixed vanes that stand out from it to the duct, and the fan's own blades dark behind them */
function engineFace(): { still: THREE.BufferGeometry; blades: THREE.BufferGeometry } {
  const r = FAN.r, paint = (g: THREE.BufferGeometry, k: number) => colorize(strip(g), (_p, c) => c.setRGB(k, k, k * 1.03));
  const g = [
    paint(lathe([[0.001, -0.2], [0.03, -0.192], [0.058, -0.165], [0.077, -0.12], [0.085, -0.06], [0.085, 0]], 24), 0.12),
    paint(new THREE.RingGeometry(0.08, r + 0.01, 40).rotateY(Math.PI).translate(0, 0, -0.004), 0.004),
  ];
  const turning: THREE.BufferGeometry[] = [];
  for (const [n, thick, deep, turn, at, k] of [[28, 0.004, 0.06, 0.75, -0.03, 0.03], [17, 0.007, 0.06, 0, -0.1, 0.08]]) for (let i = 0; i < n; i++) {
    (turn ? turning : g).push(paint(new THREE.BoxGeometry(r - 0.08, thick, deep).rotateX(turn).translate(0.08 + (r - 0.08) / 2, 0, at).rotateZ((i / n) * Math.PI * 2), k));
  }
  return { still: join(g), blades: join(turning) };
}
