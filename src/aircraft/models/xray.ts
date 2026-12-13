// X-ray view of the player's jet (the ` key): the airframe turns into a see-through blue shell and what
// is inside shows in colour -- the engines, the fuel tanks, the radar dish, the gun and its ammunition,
// the crew, the landing gear, the weapons and the weapons bays.
//
// Every part is placed from the jet's own model (its nozzles, fuselage sections, main wing, cockpit eye,
// gun port) and sized from the real equipment where a size is published. Where none was found the
// number is marked GUESS. The tank outlines are schematic: they show where the fuel is carried, not the
// shape of each tank.
//
// Only the player's own jet (its clone of the model) is changed, and only while the x-ray is on: each
// mesh's material is swapped and put back. Nothing here touches the flight model.

import * as THREE from 'three';
import type { AirframeVisual } from './visual';
import type { Section } from './builder';
import { sectionAt, loft } from './builder';
import type { WingStation } from './kit';
import { lathe } from './kit';
import type { AircraftSpec, AircraftType } from '../specs';

export type XrayKind = 'engine' | 'fuel' | 'radar' | 'gun' | 'crew' | 'gear' | 'weapons' | 'bay';

/** each system's colour (legible on the dark blue shell, by day and by night) */
export const XRAY_COLORS: Record<XrayKind, number> = {
  engine: 0xff9a3c,
  fuel: 0x46d68c,
  radar: 0xc58cff,
  gun: 0xffd84a,
  crew: 0xf2f5f8,
  gear: 0x9aa7b3,
  weapons: 0xff5f5f,
  bay: 0x6fb7ff,
};

export interface EngineDims {
  /** overall length, front flange to nozzle exit (m) */
  length: number;
  /** largest diameter of the casing (m) */
  dia: number;
  /** where the numbers come from */
  note: string;
}

/** each jet's engine, as built (sizes from the makers' data unless marked GUESS) */
export const XRAY_ENGINE: Record<AircraftType, EngineDims> = {
  F15EX: { length: 4.62, dia: 1.18, note: 'F110-GE-129: GE data, 182 in long, 46.5 in across' },
  FA18EF: { length: 3.91, dia: 0.89, note: 'F414-GE-400: GE data, 154 in long, 35 in across' },
  F16C: { length: 4.62, dia: 1.18, note: 'F110-GE-129: GE data' },
  TYPHOON: { length: 4.0, dia: 0.74, note: 'EJ200: Eurojet data, 4.0 m long, 0.74 m inlet' },
  SU35: { length: 4.94, dia: 1.18, note: 'AL-41F1S: length 4,942 mm per Rosoboronexport-based tables; diameter GUESS (1.18 to 1.28 m quoted, fan 932 mm)' },
  RAFALE: { length: 3.54, dia: 0.69, note: 'M88-2: Safran data, 3.54 m long, 0.69 m across' },
  F22: { length: 5.16, dia: 1.13, note: 'F119-PW-100: Pratt & Whitney data, 5.16 m long, 1.13 m across' },
  MIG31: { length: 7.0, dia: 1.46, note: 'D-30F6: GUESS (no published size found; the D-30KU family is 1.46 m across, plus a long afterburner)' },
  SR71: { length: 5.44, dia: 1.45, note: 'J58: SR-71 flight manual, 17 ft 10 in long, 4 ft 9 in across' },
  X15: { length: 2.08, dia: 1.09, note: 'XLR99 rocket: 81 in long, 43 in across' },
  // (Santa's sleigh has no x-ray: game.ts setXray; these only satisfy the type)
  SLEIGH: { length: 2.08, dia: 1.09, note: 'no engine: nine reindeer' },
  SU57: { length: 4.94, dia: 1.18, note: 'AL-41F1 (izdeliye 117): length about 4.9 m; diameter GUESS (1.18 to 1.28 m quoted)' },
  GRIPEN: { length: 3.91, dia: 0.89, note: 'F414G: GE data, as the F414-GE-400' },
  F35A: { length: 5.59, dia: 1.17, note: 'F135-PW-100: Pratt & Whitney data, 5.59 m long, 1.17 m inlet' },
  J20: { length: 4.7, dia: 1.2, note: 'WS-10C: GUESS (only the 950 mm inlet is published; sized like the AL-31F / F110 class)' },
};

/** the radar dish's diameter (m; 0: no dish) */
export const XRAY_RADAR: Record<AircraftType, { dia: number; note: string }> = {
  F15EX: { dia: 0.9, note: 'APG-82: GUESS (uses the APG-63(V)3 array; no size published)' },
  FA18EF: { dia: 0.7, note: 'APG-79: GUESS' },
  F16C: { dia: 0.7, note: 'APG-83: GUESS' },
  TYPHOON: { dia: 0.7, note: 'CAPTOR-E: GUESS' },
  SU35: { dia: 0.9, note: 'Irbis-E: about 0.9 m (most sources; 0.98 m also quoted)' },
  RAFALE: { dia: 0.6, note: 'RBE2: GUESS' },
  F22: { dia: 0.9, note: 'APG-77: about 0.9 to 1.0 m (sources disagree)' },
  MIG31: { dia: 1.1, note: 'Zaslon-M: about 1.1 m (one source)' },
  SR71: { dia: 0.5, note: 'ASARS-1: GUESS (a side-looking ground-mapping radar in the nose)' },
  X15: { dia: 0, note: 'no radar' },
  SLEIGH: { dia: 0, note: 'no radar' },
  SU57: { dia: 0.7, note: 'N036 Byelka: GUESS (not published)' },
  GRIPEN: { dia: 0.6, note: 'ES-05 Raven: GUESS' },
  J20: { dia: 0.9, note: 'KLJ-5: GUESS (not published)' },
  F35A: { dia: 0.7, note: 'APG-81: GUESS (about 1,600 modules; no size published)' },
};

/** the gun's length (m) and how much room each round takes in the magazine (m^3, GUESS: drawn to show where it is) */
export const XRAY_GUN: Record<AircraftType, { length: number; note: string }> = {
  F15EX: { length: 1.88, note: 'M61A1: 1.88 m' },
  FA18EF: { length: 1.88, note: 'M61A2: 1.88 m' },
  F16C: { length: 1.88, note: 'M61A1: 1.88 m' },
  TYPHOON: { length: 2.31, note: 'BK-27: 2.31 m' },
  SU35: { length: 1.98, note: 'GSh-30-1: 1.98 m' },
  RAFALE: { length: 2.4, note: '30M791: GUESS' },
  F22: { length: 1.88, note: 'M61A2: 1.88 m' },
  MIG31: { length: 1.4, note: 'GSh-6-23M: GUESS' },
  SR71: { length: 0, note: 'unarmed' },
  X15: { length: 0, note: 'unarmed' },
  SLEIGH: { length: 0, note: 'unarmed' },
  SU57: { length: 1.98, note: 'GSh-30-1: 1.98 m' },
  GRIPEN: { length: 2.31, note: 'BK-27: 2.31 m' },
  J20: { length: 0, note: 'no internal gun' },
  F35A: { length: 2.13, note: 'GAU-22/A: GUESS (about 2.1 m, the GAU-12 family is a little longer)' },
};

/** GUESS: magazine volume per round (m^3) -- drawn to show where the ammunition is, not measured */
export const AMMO_M3_PER_ROUND = 0.0008;
/** GUESS: how far out along the semispan the wing tanks reach (typical of fighter wet wings) */
export const WING_TANK_SPAN = 0.75;
/** GUESS: the wing box between the spars, as fractions of the chord */
export const WING_TANK_CHORD: [number, number] = [0.15, 0.6];

// ---------------------------------------------------------------------------
// Layout (plain numbers, body frame: x right, y up, z forward negative)
// ---------------------------------------------------------------------------

export interface EngineSlot {
  x: number;
  y: number;
  /** front face and nozzle exit */
  zFront: number;
  zExit: number;
  /** casing radius and nozzle exit radius */
  r: number;
  rExit: number;
}

export interface XrayLayout {
  engines: EngineSlot[];
  radar: { z: number; y: number; r: number } | null;
  gun: { x: number; y: number; z0: number; z1: number; drum: { x: number; y: number; z: number; r: number; len: number } } | null;
  /** the fuselage tank: between two stations, inside the body sections */
  fuselageTank: { z0: number; z1: number; full: boolean } | null;
  /** the wing tank stations (right wing; the left mirrors it): span x, front / back z, centre y, half thickness */
  wingTank: { x: number; zf: number; zb: number; y: number; h: number }[] | null;
}

export interface XrayInput {
  type: AircraftType;
  spec: Pick<AircraftSpec, 'crew' | 'engines' | 'gun' | 'rocket'>;
  sections: Section[];
  /** nozzle exits in the body frame */
  nozzles: { x: number; y: number; z: number; r: number }[];
  eyeZ: number;
  wing: WingStation[];
}

/** a section's vertical centre and the radius of the largest circle it holds */
export function sectionFit(s: Section): { y: number; r: number } {
  return { y: s.y ?? 0, r: Math.min(s.w, (s.top + s.bot) / 2) };
}

/** the wing station interpolated at span x */
export function wingAt(w: WingStation[], x: number): WingStation {
  if (x <= w[0].x) return { ...w[0] };
  for (let i = 0; i < w.length - 1; i++) {
    const a = w[i], b = w[i + 1];
    if (x > b.x) continue;
    const t = (x - a.x) / Math.max(1e-6, b.x - a.x);
    const l = (u: number, v: number) => u + (v - u) * t;
    return { x, le: l(a.le, b.le), te: l(a.te, b.te), y: l(a.y ?? 0, b.y ?? 0), t: l(a.t, b.t) };
  }
  return { ...w[w.length - 1] };
}

/** where everything inside goes */
export function xrayLayout(inp: XrayInput): XrayLayout {
  const { type, spec, sections, nozzles, eyeZ, wing } = inp;
  const E = XRAY_ENGINE[type];
  const rocket = !!spec.rocket;
  // --- engines: from each nozzle exit forward by the engine's length
  // (two engines side by side never overlap: where a guessed diameter is wider than the model's nozzle
  // spacing allows, the spacing wins)
  const twinR = nozzles.length > 1 ? Math.min(...nozzles.map((n) => Math.abs(n.x))) * 0.97 : Infinity;
  const engines: EngineSlot[] = nozzles.map((n) => {
    const r = Math.min(E.dia / 2, twinR);
    return { x: n.x, y: n.y, zFront: n.z - E.length, zExit: n.z, r, rExit: Math.min(n.r, r * (rocket ? 1 : 0.8)) };
  });
  const zEng = engines.length ? Math.min(...engines.map((e) => e.zFront)) : (sections[sections.length - 1]?.z ?? 0) - 2;
  // --- radar: the first station back from the nose where the dish fits (or the roomiest one ahead of the cockpit)
  let radar: XrayLayout['radar'] = null;
  const R = XRAY_RADAR[type].dia / 2;
  if (R > 0 && sections.length) {
    const z0 = sections[0].z;
    let best: { z: number; y: number; r: number } | null = null;
    for (let z = z0 + 0.15; z < eyeZ - 0.6; z += 0.05) {
      const f = sectionFit(sectionAt(sections, z));
      const room = f.r * 0.9;
      if (room >= R) {
        best = { z, y: f.y, r: R };
        break;
      }
      if (!best || room > best.r) best = { z, y: f.y, r: room };
    }
    radar = best;
  }
  // --- gun: from the port aft along the body, the magazine behind it, a little inboard
  let gun: XrayLayout['gun'] = null;
  const G = XRAY_GUN[type];
  if (G.length > 0 && spec.gun.rounds > 0) {
    const [gx, gy, gz] = spec.gun.port;
    const vol = spec.gun.rounds * AMMO_M3_PER_ROUND;
    const dr = 0.32; // GUESS: magazine radius
    const len = Math.max(0.5, vol / (Math.PI * dr * dr));
    const z1 = gz + G.length;
    // (a gun on the centreline sits in the nose, its magazine below the cockpit floor: GUESS 0.45 m lower)
    const dy = Math.abs(gx) < 0.3 ? -0.45 : 0;
    gun = { x: gx, y: gy, z0: gz, z1, drum: { x: gx * 0.75, y: gy + dy, z: z1 + len / 2 + 0.1, r: dr, len } };
  }
  // --- fuselage fuel: behind the cockpit to the engines' front (the whole body behind them where the
  // engines hang in nacelles; the X-15's propellant fills its fuselage)
  let fuselageTank: XrayLayout['fuselageTank'] = null;
  if (sections.length) {
    const zLast = sections[sections.length - 1].z;
    const zStart = eyeZ + (spec.crew > 1 ? 2.4 : 1.2);
    const inBody = engines.every((e) => {
      const s = sectionAt(sections, (e.zFront + e.zExit) / 2);
      return Math.abs(e.x) < s.w;
    });
    const zEnd = rocket ? zEng - 0.3 : inBody ? zEng + 1.0 : zLast - 1.5;
    if (zEnd > zStart + 0.5) fuselageTank = { z0: zStart, z1: zEnd, full: rocket };
  }
  // --- wing fuel: the wing box from the fuselage side out along the semispan (not on the X-15: no wing tanks)
  let wingTank: XrayLayout['wingTank'] = null;
  if (wing.length >= 2 && !rocket) {
    const xs = [...wing].sort((a, b) => a.x - b.x);
    const tip = xs[xs.length - 1].x;
    // the fuselage side at the wing's mid-chord
    const mid = wingAt(xs, xs[0].x);
    const side = sectionAt(sections, (mid.le + mid.te) / 2).w;
    const x0 = Math.max(xs[0].x, side + 0.1);
    const x1 = Math.max(x0 + 0.2, tip * WING_TANK_SPAN);
    const out: NonNullable<XrayLayout['wingTank']> = [];
    const N = 8;
    for (let i = 0; i <= N; i++) {
      const x = x0 + ((x1 - x0) * i) / N;
      const s = wingAt(xs, x);
      const c = s.te - s.le;
      out.push({ x, zf: s.le + c * WING_TANK_CHORD[0], zb: s.le + c * WING_TANK_CHORD[1], y: s.y ?? 0, h: Math.max(0.02, s.t * c * 0.35) });
    }
    if (x1 > x0 + 0.3) wingTank = out;
  }
  return { engines, radar, gun, fuselageTank, wingTank };
}

// ---------------------------------------------------------------------------
// Materials (two new shaders: warm them up with xraySamples() in effectSamples())
// ---------------------------------------------------------------------------

let shellMat: THREE.ShaderMaterial | null = null;
/** the see-through airframe: faint faces, bright edges where the skin turns away from the eye */
export function xrayShellMaterial(): THREE.ShaderMaterial {
  if (shellMat) return shellMat;
  shellMat = new THREE.ShaderMaterial({
    name: 'xrayShell',
    uniforms: {
      // GUESS (by eye): face and rim strength
      uColor: { value: new THREE.Color(0x5fb8ff) },
      uBase: { value: 0.025 },
      uRim: { value: 0.6 },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = -mv.xyz;
        gl_Position = projectionMatrix * mv;
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform vec3 uColor;
      uniform float uBase;
      uniform float uRim;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        #include <logdepthbuf_fragment>
        float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
        float a = uBase + uRim * pow(f, 2.5);
        gl_FragColor = vec4(uColor * a, 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  return shellMat;
}

const partMats = new Map<string, THREE.MeshStandardMaterial>();
/** a system inside the jet: its own colour, lit, glowing a little so it reads at night */
export function xrayPartMaterial(kind: XrayKind): THREE.MeshStandardMaterial {
  let m = partMats.get(kind);
  if (m) return m;
  const c = new THREE.Color(XRAY_COLORS[kind]);
  // (fuel is see-through: the engines and ducts show through it)
  const glass = kind === 'fuel' || kind === 'bay';
  m = new THREE.MeshStandardMaterial({
    name: 'xrayPart-' + kind,
    color: c,
    emissive: c.clone().multiplyScalar(0.35),
    roughness: 0.55,
    metalness: 0.1,
    transparent: glass,
    opacity: glass ? 0.5 : 1,
    depthWrite: !glass,
    side: glass ? THREE.DoubleSide : THREE.FrontSide,
  });
  partMats.set(kind, m);
  return m;
}

let samples: THREE.Group | null = null;
/** one of each x-ray material for the loading screen to compile (never freed) */
export function xraySamples(): THREE.Group {
  if (samples) return samples;
  const g = (samples = new THREE.Group());
  const box = new THREE.BoxGeometry(0.5, 0.5, 0.5);
  const mats: THREE.Material[] = [xrayShellMaterial(), xrayPartMaterial('engine'), xrayPartMaterial('fuel')];
  mats.forEach((mat, i) => {
    const m = new THREE.Mesh(box, mat);
    m.position.x = (i - 1) * 0.7;
    m.frustumCulled = false;
    g.add(m);
  });
  // the shell on a variable nozzle (a mesh with one morph target, positions and normals: its own shader variant)
  const morph = new THREE.BoxGeometry(0.5, 0.5, 0.5);
  morph.morphAttributes.position = [morph.attributes.position.clone()];
  morph.morphAttributes.normal = [morph.attributes.normal.clone()];
  const mm = new THREE.Mesh(morph, xrayShellMaterial());
  mm.morphTargetInfluences = [1];
  mm.position.x = 1.4;
  mm.frustumCulled = false;
  g.add(mm);
  return g;
}

// ---------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------

/** a jet engine along z: the fan case, the core tapering back, the afterburner duct and the nozzle */
function engineGeometry(e: EngineSlot, rocket: boolean): THREE.BufferGeometry {
  const L = e.zExit - e.zFront;
  const R = e.r;
  // profile [radius, z] front to back (GUESS: a generic turbofan / rocket outline, scaled to the engine)
  const prof: [number, number][] = rocket
    ? [
        [R * 0.35, 0],
        [R * 0.4, L * 0.25],
        [R * 0.3, L * 0.42],
        [R * 0.55, L * 0.6],
        [R * 0.85, L * 0.82],
        [Math.max(R * 0.9, e.rExit), L],
      ]
    : [
        [R * 0.92, 0],
        [R, L * 0.06],
        [R, L * 0.18],
        [R * 0.86, L * 0.36],
        [R * 0.84, L * 0.55],
        [R * 0.8, L * 0.62],
        [R * 0.8, L * 0.88],
        [e.rExit, L],
      ];
  const g = lathe(
    prof.map(([r, z]) => [r, e.zFront + z]),
    24,
    e.x,
    e.y,
    true,
    false,
  );
  return g;
}

/** the fuselage tank: the body sections shrunk to the space above the ducts and engines (all of it on the X-15) */
function fuselageTankGeometry(secs: Section[], t: NonNullable<XrayLayout['fuselageTank']>): THREE.BufferGeometry {
  const out: Section[] = [];
  const N = 14;
  for (let i = 0; i <= N; i++) {
    const z = t.z0 + ((t.z1 - t.z0) * i) / N;
    const s = sectionAt(secs, z);
    const h = s.top + s.bot;
    // GUESS: the upper part of the body (the ducts and the engines take the lower part)
    out.push(
      t.full
        ? { z, w: s.w * 0.85, top: s.top * 0.82, bot: s.bot * 0.82, y: s.y, n: s.n }
        : { z, w: s.w * 0.62, top: h * 0.26, bot: h * 0.1, y: (s.y ?? 0) + s.top * 0.4, n: s.n },
    );
  }
  return loft(out, 24, 2, true);
}

/** the wing tanks: a box through the wing stations (right side; mirrored for the left) */
function wingTankGeometry(st: NonNullable<XrayLayout['wingTank']>, side: 1 | -1): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  for (const s of st) {
    const x = s.x * side;
    // four corners per station: front-top, back-top, back-bottom, front-bottom
    pos.push(x, s.y + s.h, s.zf, x, s.y + s.h, s.zb, x, s.y - s.h, s.zb, x, s.y - s.h, s.zf);
  }
  for (let i = 0; i < st.length - 1; i++) {
    const a = i * 4, b = (i + 1) * 4;
    for (let k = 0; k < 4; k++) {
      const k1 = (k + 1) % 4;
      if (side > 0) idx.push(a + k, b + k, b + k1, a + k, b + k1, a + k1);
      else idx.push(a + k, b + k1, b + k, a + k, a + k1, b + k1);
    }
  }
  const last = (st.length - 1) * 4;
  // end caps
  if (side > 0) idx.push(0, 2, 1, 0, 3, 2, last, last + 1, last + 2, last, last + 2, last + 3);
  else idx.push(0, 1, 2, 0, 2, 3, last, last + 2, last + 1, last, last + 3, last + 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** a short name for a part: no count, no brackets, no trailing description */
export function shortName(s: string): string {
  return s
    .replace(/^\d+ x /, '')
    .split(' (')[0]
    .split(',')[0]
    .replace(/ (afterburning|throttleable).*$/, '')
    .trim();
}

/** a part by name: a point on the jet (body frame) and what it is (not drawn on screen; for the checks and any future labels) */
export interface XrayLabel {
  kind: XrayKind;
  at: THREE.Vector3;
  title: string;
  detail: string;
}

/** the jet's nozzles in its body frame (a vectoring nozzle's gimbal at rest) */
export function nozzleExits(v: AirframeVisual): XrayInput['nozzles'] {
  v.root.updateMatrixWorld(true);
  const inv = v.body.matrixWorld.clone().invert();
  return v.nozzles.map((n) => {
    const p = n.pos.clone();
    if (n.parent) p.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, n.parent.matrixWorld));
    return { x: p.x, y: p.y, z: p.z, r: n.radius };
  });
}

/** build the parts inside one jet (added to its body, so they fly with it) and their names */
export function buildXrayParts(v: AirframeVisual, spec: AircraftSpec): { group: THREE.Group; labels: XrayLabel[]; layout: XrayLayout } {
  const type = spec.type;
  const L = xrayLayout({ type, spec, sections: v.fuselageSections, nozzles: nozzleExits(v), eyeZ: v.cockpitEye.z, wing: v.wingSections });
  const group = new THREE.Group();
  group.name = 'xray-parts';
  const labels: XrayLabel[] = [];
  const add = (geo: THREE.BufferGeometry, kind: XrayKind) => {
    const m = new THREE.Mesh(geo, xrayPartMaterial(kind));
    m.castShadow = false;
    m.receiveShadow = false;
    m.renderOrder = kind === 'fuel' || kind === 'bay' ? 11.5 : 0;
    group.add(m);
    return m;
  };
  const rocket = !!spec.rocket;
  for (const e of L.engines) add(engineGeometry(e, rocket), 'engine');
  if (L.engines.length) {
    const e = L.engines.reduce((a, b) => (Math.abs(b.x) > Math.abs(a.x) ? b : a));
    labels.push({
      kind: 'engine',
      at: new THREE.Vector3(e.x, e.y, (e.zFront + e.zExit) / 2),
      title: rocket ? 'ROCKET ENGINE' : spec.engines > 1 ? `${spec.engines} ENGINES` : 'ENGINE',
      detail: shortName(spec.engineName),
    });
  }
  if (L.radar) {
    const r = L.radar;
    const dish = new THREE.CylinderGeometry(r.r, r.r, 0.07, 32);
    dish.rotateX(Math.PI / 2);
    dish.translate(0, r.y, r.z);
    add(dish, 'radar');
    const box = new THREE.BoxGeometry(r.r * 1.1, r.r * 0.9, 0.35);
    box.translate(0, r.y, r.z + 0.24);
    add(box, 'radar');
    labels.push({ kind: 'radar', at: new THREE.Vector3(0, r.y, r.z), title: 'RADAR', detail: shortName(spec.radar.name) });
  }
  if (L.gun) {
    const g = L.gun;
    const barrel = new THREE.CylinderGeometry(0.09, 0.11, g.z1 - g.z0, 12);
    barrel.rotateX(Math.PI / 2);
    barrel.translate(g.x, g.y, (g.z0 + g.z1) / 2);
    add(barrel, 'gun');
    const d = g.drum;
    const drum = new THREE.CylinderGeometry(d.r, d.r, d.len, 20);
    drum.rotateX(Math.PI / 2);
    drum.translate(d.x, d.y, d.z);
    add(drum, 'gun');
    labels.push({ kind: 'gun', at: new THREE.Vector3(g.x, g.y, (g.z0 + g.z1) / 2), title: 'GUN', detail: `${spec.gun.name.split(/\s\d+mm/)[0]} · ${spec.gun.rounds} rounds` });
  }
  let fuelAt: THREE.Vector3 | null = null;
  if (L.fuselageTank) {
    add(fuselageTankGeometry(v.fuselageSections, L.fuselageTank), 'fuel');
    const zm = (L.fuselageTank.z0 + L.fuselageTank.z1) / 2;
    const s = sectionAt(v.fuselageSections, zm);
    fuelAt = new THREE.Vector3(0, (s.y ?? 0) + s.top * 0.5, zm);
  }
  if (L.wingTank) {
    add(wingTankGeometry(L.wingTank, 1), 'fuel');
    add(wingTankGeometry(L.wingTank, -1), 'fuel');
    const m = L.wingTank[Math.floor(L.wingTank.length / 2)];
    fuelAt ??= new THREE.Vector3(m.x, m.y, (m.zf + m.zb) / 2);
    if (L.fuselageTank) fuelAt = new THREE.Vector3(-m.x, m.y, (m.zf + m.zb) / 2);
  }
  if (fuelAt) labels.push({ kind: 'fuel', at: fuelAt, title: rocket ? 'PROPELLANT' : 'FUEL', detail: '' });
  if (spec.crew > 0) labels.push({ kind: 'crew', at: v.cockpitEye.clone().add(new THREE.Vector3(0, -0.3, 0)), title: spec.crew > 1 ? `CREW OF ${spec.crew}` : 'PILOT', detail: '' });
  group.traverse((o) => (o.frustumCulled = false));
  return { group, labels, layout: L };
}

// ---------------------------------------------------------------------------
// Switching a jet into x-ray and back
// ---------------------------------------------------------------------------

/** the player's jet in x-ray: swaps the materials of its clone, adds the parts, and puts it all back */
export class XrayView {
  private v: AirframeVisual | null = null;
  private orig = new Map<THREE.Mesh, { mat: THREE.Material | THREE.Material[]; order: number }>();
  private parts: THREE.Group | null = null;
  labels: XrayLabel[] = [];
  layout: XrayLayout | null = null;

  get on(): boolean {
    return this.v !== null;
  }

  get visual(): AirframeVisual | null {
    return this.v;
  }

  enable(v: AirframeVisual, spec: AircraftSpec): void {
    if (this.v === v) return;
    this.disable();
    this.v = v;
    const built = buildXrayParts(v, spec);
    this.parts = built.group;
    this.labels = built.labels;
    this.layout = built.layout;
    v.body.add(this.parts);
    this.update();
  }

  disable(): void {
    const v = this.v;
    if (!v) return;
    for (const [m, o] of this.orig) {
      m.material = o.mat;
      m.renderOrder = o.order;
    }
    this.orig.clear();
    if (this.parts) {
      v.body.remove(this.parts);
      this.parts.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    }
    this.parts = null;
    this.labels = [];
    this.layout = null;
    this.v = null;
  }

  /** every frame: anything new on the jet (stores after a rearm) goes x-ray too; the bays show */
  update(): void {
    const v = this.v;
    if (!v) return;
    const shell = xrayShellMaterial();
    // (a drop tank is fuel, everything else on a station is a weapon)
    const stores = new Map<THREE.Object3D, XrayKind>();
    for (const st of v.ac.stations) {
      const g = v.stationMeshes.get(st.def.id);
      if (g) stores.set(g, st.store === 'TANK' ? 'fuel' : 'weapons');
    }
    for (const g of v.stationMeshes.values()) if (!stores.has(g)) stores.set(g, 'weapons');
    const gear = new Set<THREE.Object3D>(v.gear.map((g) => g.pivot));
    const cavities = new Set<THREE.Object3D>(v.bayCavities.map((c) => c.mesh));
    const walk = (o: THREE.Object3D, kind: XrayKind | null) => {
      if (o === this.parts || o.name === 'far-lod' || o.name === 'shadow-proxy' || o.name === 'speck') return;
      if (stores.has(o)) kind = stores.get(o)!;
      else if (gear.has(o)) kind = 'gear';
      else if (cavities.has(o)) kind = 'bay';
      else if (o.userData.pilot) kind = 'crew';
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        const cur = m.material as THREE.Material;
        // only the lit surfaces change (flames, lights and glows stay as they are)
        if (!this.orig.has(m) && !Array.isArray(m.material) && (cur as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
          this.orig.set(m, { mat: cur, order: m.renderOrder });
          m.material = kind ? xrayPartMaterial(kind) : shell;
          // (after the clouds, as the canopy glass is: see buildCanopy)
          if (!kind) m.renderOrder = 12;
        }
        if (kind === 'bay') m.visible = true;
      }
      for (const c of o.children) walk(c, kind);
    };
    walk(v.body, null);
    // the weapons in the bays show through the shut doors (those not yet fired)
    for (const st of v.ac.stations) {
      const g = v.stationMeshes.get(st.def.id);
      if (g && st.store && st.def.mount === 'internal') g.visible = true;
    }
    // meshes taken off the jet (a store dropped) need nothing put back
    for (const m of [...this.orig.keys()]) if (!m.parent) this.orig.delete(m);
  }
}
