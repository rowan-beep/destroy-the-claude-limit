// The 3D cockpit shown in the first-person view, built per aircraft from
// its layout (cockpitLayouts.ts) and the real canopy / fuselage loft
// sections so the frames line up with the glass seen from outside.
//
// It is rendered in its own pass (render/cockpitView.ts) with a tight
// near plane and its own sun shadow map, so the canopy bows throw crisp
// shadows across the panel as the jet manoeuvres.
//
// Moving parts: stick, twin throttles, rudder pedals, gear handle; lit
// annunciators: LOCK / SHOOT, MASTER CAUTION, engine FIRE, gear lights.
// Display screens get their canvas textures from the avionics.

import { AIRFIELDS, activeMap } from '../../world/islands';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AirframeVisual } from './visual';
import { COCKPIT_LAYOUTS, CockpitLayout, DisplayMount, GEAR_PLATE } from './cockpitLayouts';
import { Section, sectionAt, sectionArch, sectionHalfWidthAt, sectionPoint, loft } from './builder';
import { panelTexture, keypadTexture, stripeTexture, legendTexture, cushionTexture, canopyScratchTexture, PanelControl } from './cockpitTextures';
import { osbPosition } from '../../avionics/draw';
import { EAGLE_UFC, eagleHudFrame, eagleKeyTexture, eagleSideKeys, eagleUfc } from './f15exPanel';
import { PLATE, rhinoHandle, rhinoHood, rhinoHud, rhinoKnobs } from './fa18Panel';
import { labels35, lightningParts } from './f35aPanel';
import { COAM, coamDrop, LEGWELL, MIRRORS, rafaleBlock, rafaleCoaming, rafaleHud, rafaleMirror } from './rafalePanel';
import { COAMING, PEDESTAL, viperCoaming, viperHud, viperIcp, viperKeyTexture, viperPedestal } from './f16Panel';
import { clamp, lerp } from '../../core/math';
import { Atlas, buckle, hose, plateStrip, strap, tube, type Frame, type Mat } from './cockpitFit';
import { PLATES, edgePlates } from './cockpitPlates';
import { boot, girdle, handShape, harness, legs, legsField, mirrored, poseArm, round, sleeve, surfaceAt, trunk, vest, wristOf, type Joints } from './pilotBody';
import { fabric } from './pilot';
import { roundBox } from './kit';

export interface CockpitSlot {
  mount: DisplayMount;
  index: number;
  screen: THREE.Mesh;
  osb: THREE.InstancedMesh | null;
}

export interface CockpitState {
  pitch: number;
  roll: number;
  yaw: number;
  throttle: number;
  gearPos: number;
  gearHandleDown: boolean;
  lock: boolean;
  shoot: boolean;
  masterCaution: boolean;
  fireL: boolean;
  fireR: boolean;
  blink: boolean;
}

interface Lamp {
  mesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();

function std(color: number, rough = 0.85, metal = 0.15, map: THREE.Texture | null = null): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, map });
}

/**
 * The canopy acrylic seen from inside: nearly clear, a fresnel sheen of the
 * sky, and when you look toward the sun its scratches, wipe swirls and dust
 * light up around the sun's position with a soft veiling haze.
 */
function canopyGlassMaterial(scratch: THREE.Texture): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    color: 0xdfe8f0,
    transparent: true,
    opacity: 0.04,
    roughness: 0.03,
    metalness: 0.5,
    depthWrite: false,
    side: THREE.BackSide,
  });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.scratchMap = { value: scratch };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGlassUv;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvGlassUv = uv;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGlassUv;\nuniform sampler2D scratchMap;')
      .replace(
        '#include <opaque_fragment>',
        `#include <opaque_fragment>
        #if NUM_DIR_LIGHTS > 0
        {
          vec3 Vd = normalize( -vViewPosition );
          float al = max( dot( Vd, directionalLights[ 0 ].direction ), 0.0 );
          float halo = pow( al, 9.0 );
          float core = pow( al, 70.0 );
          float sc = texture2D( scratchMap, vGlassUv * vec2( 7.0, 5.0 ) ).r;
          vec3 glint = directionalLights[ 0 ].color * ( sc * ( halo * 0.3 + core * 1.4 ) + halo * 0.01 + core * 0.05 );
          float ga = clamp( dot( glint, vec3( 0.33 ) ), 0.0, 1.0 );
          float na = clamp( gl_FragColor.a + ga, 0.0, 1.0 );
          gl_FragColor.rgb = ( gl_FragColor.rgb * gl_FragColor.a + glint ) / max( na, 1e-4 );
          gl_FragColor.a = na;
        }
        #endif`,
      );
  };
  m.customProgramCacheKey = () => 'canopy-glass-v2';
  return m;
}

/** Rounded rectangle shape centred on the origin. */
function roundRect(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

/** Capsule between two points. */
/** the pilot's joints from his eye, sitting at the controls (the feet on the pedals); the arms' two bones */
const BODY: Joints = {
  hip: new THREE.Vector3(0.11, -0.71, 0.25), knee: new THREE.Vector3(0.14, -0.645, -0.215), ankle: new THREE.Vector3(0.14, -0.915, -0.545),
  shoulder: new THREE.Vector3(0.208, -0.25, 0.165), neck: new THREE.Vector3(0, -0.2, 0.15), pelvis: new THREE.Vector3(0, -0.69, 0.265), chest: new THREE.Vector3(0, -0.37, 0.205),
};
const ARM1 = 0.31, ARM2 = 0.285;

function limb(a: THREE.Vector3, b: THREE.Vector3, r: number): THREE.BufferGeometry {
  const len = a.distanceTo(b);
  const g = new THREE.CapsuleGeometry(r, Math.max(0.01, len), 4, 10);
  _v.subVectors(b, a).normalize();
  _q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), _v);
  g.applyQuaternion(_q);
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
}

/**
 * Prism from a closed side profile (z, y) swept across x, with a half-width
 * that may vary with z (tapered glare shields, consoles).
 */
function prism(prof: [number, number][], halfWidth: (z: number) => number): THREE.BufferGeometry {
  const pos: number[] = [];
  const n = prof.length;
  const P = (i: number, side: number): [number, number, number] => {
    const [z, y] = prof[(i + n) % n];
    return [side * halfWidth(z), y, z];
  };
  const tri = (a: number[], b: number[], c: number[]) => pos.push(...a, ...b, ...c);
  // side walls
  for (let i = 0; i < n; i++) {
    const a = P(i, -1), b = P(i + 1, -1), c = P(i + 1, 1), d = P(i, 1);
    tri(a, b, c);
    tri(a, c, d);
  }
  // end caps (fan)
  for (const side of [-1, 1]) {
    const c0 = P(0, side);
    for (let i = 1; i < n - 1; i++) {
      if (side < 0) tri(c0, P(i + 1, side), P(i, side));
      else tri(c0, P(i, side), P(i + 1, side));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

export class Cockpit {
  readonly root = new THREE.Group();
  readonly slots: CockpitSlot[] = [];
  readonly clickables: THREE.Object3D[] = [];
  readonly layout: CockpitLayout;
  readonly eye: THREE.Vector3;
  private stick = new THREE.Group();
  private throttles: THREE.Group[] = [];
  private pedals: THREE.Group[] = [];
  private gearLever = new THREE.Group();
  private lamps: Record<string, Lamp> = {};
  private gearGreens: Lamp[] = [];
  private gearRed: Lamp | null = null;
  private statics = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private materials: THREE.Material[] = [];
  private textures: THREE.Texture[] = [];
  /** panel frame */
  private panelTop = new THREE.Vector3();
  private panelQuat = new THREE.Quaternion();
  private dDown = new THREE.Vector3();
  private nOut = new THREE.Vector3();
  private sillY = 0;
  private floorY = 0;
  private consoleY = 0;
  private arms: { upper: THREE.Object3D; fore: THREE.Object3D; grip: THREE.Object3D; wrist: THREE.Vector3; shoulder: THREE.Vector3; pole: THREE.Vector3 }[] = [];
  /** how much of the plates' picture is used (1: full) */
  plateRoom = 0;
  /** the shelves between the panel's outer parts and the consoles: inner edge, width, where they come out from under the panel */
  private shelf: { x: number; w: number; z: number } | null = null;
  /** the switches, knobs and buttons set into the instrument panel between the displays */
  private controls: PanelControl[] = [];

  constructor(readonly v: AirframeVisual) {
    this.root.name = 'cockpit';
    const L = (this.layout = COCKPIT_LAYOUTS[v.ac.type]);
    this.eye = v.cockpitEye.clone();
    const eye = this.eye;
    const t = L.panelTilt;
    this.panelTop.set(0, eye.y - L.panelDrop, eye.z - L.panelDist);
    this.dDown.set(0, -Math.cos(t), Math.sin(t));
    this.nOut.set(0, Math.sin(t), Math.cos(t));
    _m.makeBasis(new THREE.Vector3(1, 0, 0), this.dDown.clone().negate(), this.nOut);
    this.panelQuat.setFromRotationMatrix(_m);
    const can = v.canopySections;
    this.sillY = can.length ? sectionAt(can, eye.z).y ?? eye.y - 0.37 : eye.y - 0.37;
    this.floorY = eye.y - 1.05;
    this.consoleY = eye.y - L.consoleDrop;

    this.controls = this.planControls();
    const M = this.makeMaterials();
    this.buildTub(M);
    this.buildPanel(M);
    this.buildControls(M);
    this.buildGlareShield(M);
    this.buildHud(M);
    this.buildDisplays(M);
    this.buildAnnunciators(M);
    this.buildGear(M);
    this.buildConsoles(M);
    if (!this.layout.lightning) this.buildFootwell(M);
    this.buildThrottles(M);
    this.buildStick(M);
    this.buildPedals(M);
    this.buildSeat(M);
    this.buildPilot(M);
    this.buildCanopyFrame(M);
    if (L.lightning) this.handle35();
    this.flushStatics();
    this.poseArms();
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        // (the switch plates cast none: they lie flat on the consoles, and their own shadow striped them)
        m.castShadow = !(m.material as THREE.Material).transparent && !(m.material as THREE.Material).userData.flat;
        m.receiveShadow = true;
      }
    });
  }

  // -------------------------------------------------------------------------
  // helpers
  // -------------------------------------------------------------------------

  private mat<T extends THREE.Material>(m: T): T {
    this.materials.push(m);
    return m;
  }

  private addStatic(geo: THREE.BufferGeometry, mat: THREE.Material): void {
    // normalise attributes so geometries merge
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (!g.attributes.uv) {
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((g.attributes.position.count) * 2), 2));
    }
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    let list = this.statics.get(mat);
    if (!list) this.statics.set(mat, (list = []));
    list.push(g);
  }

  private flushStatics(): void {
    for (const [mat, list] of this.statics) {
      const merged = mergeGeometries(list, false);
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, mat);
      this.root.add(mesh);
    }
    this.statics.clear();
  }

  /** Position on the panel plane. */
  panelPoint(px: number, py: number, off = 0): THREE.Vector3 {
    return this.panelTop.clone().addScaledVector(new THREE.Vector3(1, 0, 0), px).addScaledVector(this.dDown, py).addScaledVector(this.nOut, off);
  }

  /** Geometry authored facing +Z (toward the pilot), moved onto the panel. */
  private toPanel(g: THREE.BufferGeometry, px: number, py: number, off: number, yaw = 0): THREE.BufferGeometry {
    if (yaw) g.applyQuaternion(_q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw));
    g.applyQuaternion(this.panelQuat);
    const p = this.panelPoint(px, py, off);
    g.translate(p.x, p.y, p.z);
    return g;
  }

  /** The glare-shield frame: x across, y down from its top at the lip, facing the pilot tilted back. */
  private glareFrame(): { q: THREE.Quaternion; o: THREE.Vector3; down: THREE.Vector3; out: THREE.Vector3 } {
    const L = this.layout, eye = this.eye;
    const tilt = 0.22;
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -tilt);
    const o = new THREE.Vector3(0, eye.y - L.glareDrop + 0.07, eye.z - L.panelDist + L.glareLip - 0.02);
    return { q, o, down: new THREE.Vector3(0, -1, 0).applyQuaternion(q), out: new THREE.Vector3(0, 0, 1).applyQuaternion(q) };
  }

  private toGlare(g: THREE.BufferGeometry, px: number, py: number, off: number, yaw = 0): THREE.BufferGeometry {
    const F = this.glareFrame();
    if (yaw) g.applyQuaternion(_q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw));
    g.applyQuaternion(F.q);
    const p = F.o.clone().addScaledVector(new THREE.Vector3(1, 0, 0), px).addScaledVector(F.down, py).addScaledVector(F.out, off);
    g.translate(p.x, p.y, p.z);
    return g;
  }

  private placeOnGlare(o: THREE.Object3D, px: number, py: number, off: number, yaw = 0): void {
    const F = this.glareFrame();
    o.quaternion.copy(F.q);
    if (yaw) o.quaternion.multiply(_q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw));
    o.position.copy(F.o).addScaledVector(new THREE.Vector3(1, 0, 0), px).addScaledVector(F.down, py).addScaledVector(F.out, off);
  }

  private placeOnPanel(o: THREE.Object3D, px: number, py: number, off: number, yaw = 0): void {
    o.quaternion.copy(this.panelQuat);
    if (yaw) o.quaternion.multiply(_q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw));
    o.position.copy(this.panelPoint(px, py, off));
  }

  private makeMaterials() {
    const L = this.layout;
    const tex = <T extends THREE.Texture>(t: T): T => {
      this.textures.push(t);
      return t;
    };
    const stripes = tex(stripeTexture());
    stripes.repeat.set(3, 1);
    const stripesRu = tex(stripeTexture('#e8e4dc', '#b3221a'));
    stripesRu.repeat.set(3, 1);
    return {
      tub: this.mat(std(L.tub, 0.92, 0.05)),
      panel: this.mat(std(0xffffff, 0.86, 0.08, tex(panelTexture(L.panel, L.label, this.panelFace())))),
      panelPlain: this.mat(std(L.panel, 0.85, 0.1)),
      consolePlain: this.mat(std(L.console, 0.85, 0.1)),
      frame: this.mat(std(L.frame, 0.55, 0.35)),
      bezel: this.mat(std(L.bezel ?? 0x17191b, 0.6, 0.2)),
      glare: this.mat(std(L.glare ?? 0x0d0e0f, 0.95, 0.0)),
      grip: this.mat(std(L.gripColor ?? 0x121416, 0.75, 0.1)),
      stripeRu: this.mat(std(0xffffff, 0.6, 0.1, stripesRu)),
      button: this.mat(std(0x2e3135, 0.55, 0.25)),
      dark: this.mat(std(0x121416, 0.85, 0.1)),
      metal: this.mat(std(0x8c9298, 0.35, 0.8)),
      seat: this.mat(std(L.seat, 0.85, 0.1)),
      cushion: this.mat(std(0xffffff, 0.95, 0.0, tex(cushionTexture(0x39452f)))),
      suit: this.mat(fabric(this.layout.suit ?? 0x4a523f, 0.86, { weave: 0.0024, bump: 0.35, rough: 0.14, wear: 0.16 })),
      red: this.mat(std(0xa01c14, 0.5, 0.1)),
      yellow: this.mat(std(0xc99a1c, 0.55, 0.1)),
      green: this.mat(new THREE.MeshStandardMaterial({ color: 0x2c8a4c, roughness: 0.3, emissive: 0x1c6a34, emissiveIntensity: 0.5 })),
      pad: this.mat(std(0x35322b, 0.7, 0)),
      brass: this.mat(std(0xb08a3e, 0.35, 0.8)),
      strap: this.mat(std(L.seatKind === 'k36' ? 0x8d8a78 : 0x6a6a5c, 0.95, 0)),
      vest: this.mat(fabric(this.layout.suit ?? 0x343a2f, 0.8, { weave: 0.003, bump: 0.16, rough: 0.1, wear: 0.12 })),
      boot: this.mat(fabric(0x1c1a18, 0.5, { weave: 0, bump: 0.22, rough: 0.16, wear: 0.2 })),
      glove: this.mat(fabric(this.layout.suit ? 0x4a473d : 0x3c4136, 0.66, { weave: 0, bump: 0.2, rough: 0.16, wear: 0.16 })),
      stripe: this.mat(std(0xffffff, 0.6, 0.1, stripes)),
      keypad: this.mat(std(0xffffff, 0.7, 0.1, tex(keypadTexture(L.panel)))),
      rubber: this.mat(std(0x0d0e0f, 0.95, 0.0)),
      white: this.mat(std(0xd8d8d0, 0.6, 0.1)),
      mirror: this.mat(new THREE.MeshStandardMaterial({ color: 0x6d757c, roughness: 0.08, metalness: 1.0 })),
      // the combiner is almost clear: a faint green-gold coating that shows mostly as reflections
      hudGlass: this.mat(
        new THREE.MeshStandardMaterial({
          color: 0xd6f5e0,
          transparent: true,
          opacity: 0.035,
          roughness: 0.02,
          metalness: 0.6,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      ),
      canopyGlass: this.mat(canopyGlassMaterial(tex(canopyScratchTexture()))),
      screenGlass: this.mat(
        new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.12, metalness: 0.0, envMapIntensity: 0.9, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
      ),
    };
  }

  // -------------------------------------------------------------------------
  // structure
  // -------------------------------------------------------------------------

  /** the canopy sill's height at z (the top of the tub's side walls) */
  private tubSill(z: number): number {
    const can = this.v.canopySections;
    return can.length ? (sectionAt(can, clamp(z, can[0].z, can[can.length - 1].z)).y ?? this.sillY) : this.sillY;
  }

  /** the tub's inner half width at z (its side walls) */
  private tubHalfWidth(z: number): number {
    const fus = this.v.fuselageSections;
    const fs = fus.length ? sectionAt(fus, z) : ({ z, w: 0.6, top: 0.6, bot: 0.6 } as Section);
    // (never narrower than the instrument panel: its edges must not poke through the side walls)
    return Math.max(0.36, Math.min(this.layout.tubMax ?? Infinity, sectionHalfWidthAt(fs, this.tubSill(z)) * 0.93), this.layout.panelHalfWidth + 0.03);
  }

  private buildTub(M: ReturnType<Cockpit['makeMaterials']>): void {
    const v = this.v;
    const eye = this.eye;
    const L = this.layout;
    const zFront = eye.z - L.panelDist - 0.12;
    const zBack = eye.z + 0.8;
    const fus = v.fuselageSections;
    const can = v.canopySections;
    const N = 12;
    void fus;
    const profile = (z: number): [number, number][] => {
      const sill = this.tubSill(z);
      const hw = this.tubHalfWidth(z);
      const fy = this.floorY;
      return [
        [-hw, sill + 0.01],
        [-hw * 0.99, sill - 0.2],
        [-hw * 0.9, fy + 0.18],
        [-hw * 0.55, fy],
        [hw * 0.55, fy],
        [hw * 0.9, fy + 0.18],
        [hw * 0.99, sill - 0.2],
        [hw, sill + 0.01],
      ];
    };
    const pos: number[] = [];
    const idx: number[] = [];
    const P = 8;
    for (let i = 0; i <= N; i++) {
      const z = lerp(zFront, zBack, i / N);
      for (const [x, y] of profile(z)) pos.push(x, y, z);
    }
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < P - 1; j++) {
        const a = i * P + j, b = a + 1, c = a + P, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const tubMat = M.tub.clone();
    tubMat.side = THREE.DoubleSide;
    this.materials.push(tubMat);
    this.addStatic(g, tubMat);
    // front and aft bulkheads
    for (const [z, sgn] of [
      [zFront, 1],
      [zBack, -1],
    ] as const) {
      const pr = profile(z);
      const shape = new THREE.Shape();
      shape.moveTo(pr[0][0], pr[0][1]);
      for (let k = 1; k < pr.length; k++) shape.lineTo(pr[k][0], pr[k][1]);
      shape.closePath();
      const sg = new THREE.ShapeGeometry(shape);
      sg.translate(0, 0, z);
      void sgn;
      this.addStatic(sg, tubMat);
    }
    // aft bulkhead rises behind the seat up to the canopy (headrest fairing)
    const aft = new THREE.BoxGeometry(0.62, 0.36, 0.06);
    aft.translate(0, this.sillY + 0.14, zBack - 0.02);
    this.addStatic(aft, M.tub);
    // canopy sills (rails) along both sides
    for (const sx of L.lightning || L.oneGlass ? [] : [-1, 1]) {
      const zs = this.v.windscreenArchZ || eye.z - 0.55;
      const len = zBack - zs;
      const rail = new THREE.BoxGeometry(0.07, 0.045, len);
      const hw = can.length ? sectionHalfWidthAt(sectionAt(can, eye.z), this.sillY + 0.02) : 0.45;
      rail.translate(sx * (hw - 0.02), this.sillY + 0.005, zs + len / 2);
      this.addStatic(rail, M.frame);
    }
  }

  private buildPanel(M: ReturnType<Cockpit['makeMaterials']>): void {
    const L = this.layout;
    const W = L.panelHalfWidth, H = L.panelHeight;
    const s = new THREE.Shape();
    const notchW = 0.12, notchH = this.kneeNotch();
    if (L.panelShape === 'arch') {
      // a D-shaped panel: straight sides, the top a round arch peaking over the middle
      s.moveTo(-W, -H * 0.42);
      s.bezierCurveTo(-W, -H * 0.06, -W * 0.56, 0, 0, 0);
      s.bezierCurveTo(W * 0.56, 0, W, -H * 0.06, W, -H * 0.42);
    } else if (L.viper) {
      // the F-16's: sloping shoulders under the coaming, and a tunnel for each leg either side of the pedestal
      const [, [a, b], [c, d]] = COAMING, at = (x: number) => -(b + ((x - a) * (d - b)) / (c - a)) - 0.004;
      s.moveTo(-W, at(W));
      s.lineTo(-a, -b);
      s.lineTo(a, -b);
      s.lineTo(W, at(W));
    } else if (L.rhino) {
      // the F/A-18's: rounded shoulders under the glareshield
      s.moveTo(-W, -0.16);
      for (const [x, y] of [[-W * 0.93, 0.085], [-W * 0.72, 0.022], [-W * 0.5, 0], [W * 0.5, 0], [W * 0.72, 0.022], [W * 0.93, 0.085], [W, 0.16]]) s.lineTo(x, -y);
    } else if (L.rafale) {
      // the Rafale's: under the coaming's sloping sides
      const up = L.panelDrop - L.glareDrop, y = (x: number) => Math.min(0, up - coamDrop(x));
      s.moveTo(-W, y(W));
      for (const [x] of COAM.slice(1).reverse()) s.lineTo(-x, y(x));
      for (const [x] of COAM.slice(1)) s.lineTo(x, y(x));
      s.lineTo(W, y(W));
    } else if (L.lightning) {
      // the F-35's: behind the screen; the panels on either side of it stand further out
      for (const [i, [x, y]] of [[-W, 0.16], [-0.28, 0.08], [-0.27, 0], [0.27, 0], [0.28, 0.08], [W, 0.16]].entries()) i ? s.lineTo(x, -y) : s.moveTo(x, -y);
    } else {
      s.moveTo(-W, 0);
      s.lineTo(W, 0);
    }
    s.lineTo(W, -H + 0.05);
    s.lineTo(W - 0.05, -H);
    if (L.viper) {
      for (const [x, y] of [[0.255, H], [0.245, 0.268], [0.1, 0.268], [0.095, H], [-0.095, H], [-0.1, 0.268], [-0.245, 0.268], [-0.255, H]]) s.lineTo(x, -y);
    } else if (L.rafale) {
      // (a well for each leg either side of the pedestal)
      const w = LEGWELL;
      for (const [x, y] of [[w.x1 + 0.008, H], [w.x1, w.top], [w.x0, w.top], [w.x0 - 0.005, H], [-w.x0 + 0.005, H], [-w.x0, w.top], [-w.x1, w.top], [-w.x1 - 0.008, H]]) s.lineTo(x, -y);
    } else if (L.lightning) {
      // (open for the legs on either side of the pedestal)
      for (const [x, y] of [[0.283, H], [0.28, 0.225], [0.09, 0.225], [0.09, H], [-0.09, H], [-0.09, 0.225], [-0.28, 0.225], [-0.283, H]]) s.lineTo(x, -y);
    } else if (notchH > 0) {
      s.lineTo(notchW, -H);
      s.lineTo(notchW - 0.03, -H + notchH);
      s.lineTo(-notchW + 0.03, -H + notchH);
      s.lineTo(-notchW, -H);
    }
    s.lineTo(-W + 0.05, -H);
    s.lineTo(-W, -H + 0.05);
    if (L.panelShape === 'arch') s.lineTo(-W, -H * 0.42);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2 });
    // UVs from the face outline
    const pos = g.attributes.position;
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uv[i * 2] = (pos.getX(i) + W) / (2 * W);
      uv[i * 2 + 1] = (pos.getY(i) + H) / H;
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.translate(0, 0, -0.056);
    // shape y runs up the panel: map (x, y, z) -> right, up-along-panel, normal
    this.addStatic(this.toPanel(g, 0, 0, 0), M.panel);
    if (L.lightning) return;
    if (L.viper || L.rafale) {
      // (the leg tunnels stay open; the outer panels run on into the consoles)
      const z0 = this.panelPoint(0, H).z - 0.05, z1 = this.eye.z - 0.375, x0 = L.rafale ? LEGWELL.x1 + 0.006 : 0.19, low = L.rafale ? 0.075 : 0;
      if (L.viper) this.shelf = { x: x0, w: W - x0, z: this.panelPoint(0, H).z + 0.012 };
      for (const s of [-1, 1]) this.addStatic(new THREE.BoxGeometry(W - x0, 0.3, z1 - z0).translate((s * (W + x0)) / 2, this.consoleY - 0.151 - low, (z0 + z1) / 2), M.panelPlain);
      return;
    }
    // lower sub-panel / knee well box closes the gap under the panel
    const kw = new THREE.BoxGeometry(2 * W, 0.3, 0.3);
    const p = this.panelPoint(0, H, -0.18);
    kw.translate(p.x, p.y - 0.15, p.z);
    this.addStatic(kw, M.panelPlain);
  }

  /**
   * How deep the knee notch in the panel's lower edge can be: 9 cm, less where a display reaches down
   * over it (a display must never hang over the cut-out), none when there is no room for one.
   */
  private kneeNotch(): number {
    const H = this.layout.panelHeight;
    let low = 0;
    for (const k of this.panelKeep()) if (Math.abs(k.px) - k.w / 2 < 0.12) low = Math.max(low, k.py + k.h / 2);
    const d = Math.min(0.09, H - low - 0.006);
    return d >= 0.025 ? d : 0;
  }

  /** The panel's displays (on the panel itself) as rectangles, with their bezels. */
  private panelKeep(): { px: number; py: number; w: number; h: number }[] {
    return this.layout.displays
      .filter((d) => !d.onGlare)
      .map((d) => {
        const m = d.bezel === 'osb' ? 0.03 : d.bezel === 'touch' ? 0.014 : d.bezel === 'hood' ? 0.016 : 0.008;
        return { px: d.px, py: d.py, w: d.sw + 2 * m, h: d.sh + 2 * m };
      });
  }

  private panelFace() {
    const L = this.layout;
    return { hw: L.panelHalfWidth, h: L.panelHeight, keep: this.panelKeep(), controls: this.controls, ru: L.lang === 'ru' };
  }

  /**
   * Where the panel's switches, knobs and buttons go: every free spot between the displays (not
   * under the glare-shield lip, not in the knee notch, not on the gear handle's plate), on a grid, a
   * deterministic mix of kinds with their legends in the jet's language.
   */
  private planControls(): PanelControl[] {
    const L = this.layout;
    const W = L.panelHalfWidth, H = L.panelHeight;
    const keep = this.panelKeep();
    const ru = L.lang === 'ru';
    const labels = ru
      ? ['ОСВ', 'ЯРК', 'ПИТ', 'КОНТР', 'РЕЖ', 'ТОПЛ', 'СВЕТ', 'СВЯЗЬ', 'АВАР', 'ОТКАЗ', 'ПРОВ', 'ПРФ', 'ИЗД', 'ГЕН', 'ВЫКЛ']
      : ['BRT', 'MODE', 'TEST', 'PWR', 'CMPTR', 'FUEL', 'LIGHTS', 'COMM', 'EMER', 'RESET', 'HUD', 'IFF', 'NAV', 'GEN', 'ANTI-SKID', 'PROBE', 'ALT FLAPS', 'HOOK'];
    const kinds: PanelControl['kind'][] = ['knob', 'toggle', 'toggle', 'button', 'knob', 'guard'];
    const notch = this.kneeNotch();
    const out: PanelControl[] = [];
    const clear = (x: number, y: number) =>
      keep.every((k) => Math.abs(x - k.px) > k.w / 2 + 0.03 || Math.abs(y - k.py) > k.h / 2 + 0.03);
    let n = 0;
    for (let y = 0.05; y < H - 0.03; y += 0.05) {
      for (let x = -W + 0.035; x < W - 0.03; x += 0.044) {
        n++;
        const h = Math.abs(Math.sin(n * 12.9898 + L.label.length * 78.233) * 43758.5453) % 1;
        if (L.lightning) continue; // (they come with its own panels)
        if (L.viper && (Math.abs(x) < 0.3 || y < 0.19)) continue; // (its switches are on the outer panels only)
        if (L.rafale && (y < coamDrop(x) + 0.03 || (y > LEGWELL.top - 0.03 && Math.abs(x) < LEGWELL.x1 + 0.03))) continue;
        if (h < 0.35) continue;
        if (!clear(x, y)) continue;
        if (notch > 0 && Math.abs(x) < 0.15 && y > H - notch - 0.02) continue; // the knee notch
        if (Math.abs(x - L.gear.px) < GEAR_PLATE.w / 2 + 0.024 && Math.abs(y - L.gear.py) < GEAR_PLATE.h / 2 + 0.024) continue; // the gear handle
        if (L.panelShape === 'arch' && y < 0.42 * H * Math.pow(Math.abs(x) / W, 2.2) + 0.03) continue;
        out.push({ px: x, py: y, kind: kinds[Math.floor(h * 997) % kinds.length], label: labels[Math.floor(h * 7919) % labels.length] });
      }
    }
    return out;
  }

  /** The panel's switches, knobs and buttons in 3D, on their drawn sub-panels. */
  private buildControls(M: ReturnType<Cockpit['makeMaterials']>): void {
    const red = this.mat(std(0x8c1a14, 0.5, 0.1));
    const lens = this.mat(new THREE.MeshStandardMaterial({ color: 0x2a2a26, roughness: 0.3, metalness: 0.0, emissive: 0x8a7a3a, emissiveIntensity: 0.12 }));
    for (const c of this.controls) {
      const y = c.py + 0.003;
      if (c.kind === 'knob') {
        // a fluted knob on a skirt, its pointer line on top
        const skirt = new THREE.CylinderGeometry(0.0105, 0.0115, 0.004, 16);
        skirt.rotateX(Math.PI / 2);
        skirt.translate(0, 0, 0.002);
        this.addStatic(this.toPanel(skirt, c.px, y, 0), M.dark);
        const knob = new THREE.CylinderGeometry(0.0075, 0.0085, 0.012, 12);
        knob.rotateX(Math.PI / 2);
        knob.translate(0, 0, 0.01);
        this.addStatic(this.toPanel(knob, c.px, y, 0), M.dark);
        const ptr = new THREE.BoxGeometry(0.0015, 0.007, 0.001);
        ptr.translate(0, 0.003, 0.0165);
        ptr.rotateZ((c.px * 37) % 2);
        this.addStatic(this.toPanel(ptr, c.px, y, 0), M.white);
      } else if (c.kind === 'toggle') {
        // a hex nut and a bat handle thrown up or down
        const nut = new THREE.CylinderGeometry(0.0055, 0.0055, 0.004, 6);
        nut.rotateX(Math.PI / 2);
        nut.translate(0, 0, 0.002);
        this.addStatic(this.toPanel(nut, c.px, y, 0), M.metal);
        const up = ((c.px * 91 + c.py * 53) | 0) % 2 === 0 ? 1 : -1;
        this.addStatic(this.toPanel(limb(new THREE.Vector3(0, 0, 0.003), new THREE.Vector3(0, up * 0.008, 0.017), 0.0018), c.px, y, 0), M.metal);
      } else if (c.kind === 'button') {
        // a square push-button with a dimly lit legend lens
        const bt = new THREE.BoxGeometry(0.016, 0.013, 0.006);
        bt.translate(0, 0, 0.003);
        this.addStatic(this.toPanel(bt, c.px, y, 0), M.dark);
        const ln = new THREE.PlaneGeometry(0.013, 0.01);
        ln.translate(0, 0, 0.0062);
        this.addStatic(this.toPanel(ln, c.px, y, 0), lens);
      } else {
        // a guarded switch: the switch under a red flip guard
        const g = new THREE.BoxGeometry(0.014, 0.022, 0.01);
        g.translate(0, 0.002, 0.005);
        this.addStatic(this.toPanel(g, c.px, y, 0), red);
      }
    }
  }

  private buildGlareShield(M: ReturnType<Cockpit['makeMaterials']>): void {
    const L = this.layout;
    const eye = this.eye;
    const gy = eye.y - L.glareDrop;
    if (L.viper) {
      const can = this.v.canopySections;
      for (const g of viperCoaming(gy, eye.z - L.panelDist, L.glareLip, (z) => (can.length ? sectionAt(can, z).w : 0.4))) this.addStatic(g, M.glare);
      return;
    }
    if (L.rhino) {
      const can = this.v.canopySections, V = (x: number, y: number, z: number) => new THREE.Vector3(x, eye.y + y, eye.z + z);
      for (const g of rhinoHood(gy, eye.z - L.panelDist, L.glareLip, (z) => (can.length ? sectionAt(can, z).w : 0.4))) this.addStatic(g, M.glare);
      const yellow = this.mat(std(0xb98a1c, 0.6, 0.05));
      for (const [g, m] of rhinoHandle(V(-0.333, -0.3, -0.45), V(-0.327, -0.44, -0.38), { yellow, dark: M.dark })) this.addStatic(g, m);
      return;
    }
    if (L.lightning) {
      const map = labels35();
      this.textures.push(map);
      const words = this.mat(new THREE.MeshStandardMaterial({ map, transparent: true, alphaTest: 0.2, roughness: 0.7, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.12 }));
      const make = (c: number, r: number, both = false) => { const m = this.mat(std(c, r, 0.05)); if (both) m.side = THREE.DoubleSide; return m; };
      for (const [g, m] of lightningParts({ hood: make(0x1f2223, 0.85, true), black: make(0x121415, 0.7, true), pale: make(0x54595b, 0.65), metal: M.metal, white: M.white, make, words })) this.addStatic(g, m);
      return;
    }
    if (L.rafale) {
      const can = this.v.canopySections;
      for (const g of rafaleCoaming(gy, eye.z - L.panelDist, L.glareLip, (z) => (can.length ? sectionAt(can, z).w : 0.4))) this.addStatic(g, M.glare);
      return;
    }
    const zl = eye.z - L.panelDist + L.glareLip;
    const zf = eye.z - L.panelDist - 0.3;
    // side profile (z, y): rounded lip toward the pilot, top sloping down
    // toward the windscreen so it hides as little of the view as possible
    const prof: [number, number][] = [
      [zl - 0.03, gy - 0.085],
      [zl, gy - 0.07],
      [zl + 0.006, gy - 0.04],
      [zl, gy - 0.012],
      [zl - 0.02, gy],
      [zf + 0.05, gy - 0.05],
      [zf, gy - 0.075],
      [zf, gy - 0.13],
    ];
    const hwBack = L.panelHalfWidth - 0.04;
    const hwFront = L.panelHalfWidth - 0.14;
    this.addStatic(prism(prof, (z) => lerp(hwFront, hwBack, clamp((z - zf) / (zl - zf), 0, 1))), M.glare);
    // the Typhoon's glare-shield key panels: a block of square lit keys either side of the HUD
    if (L.glareKeys) {
      for (const sx of [-1, 1]) {
        const w = 0.15, d = 0.075;
        const box = new THREE.BoxGeometry(w, 0.03, d);
        box.rotateX(0.5);
        box.translate(sx * (L.hud.halfW + 0.04 + w / 2), gy + 0.008, zl - 0.06);
        this.addStatic(box, M.dark);
        const face = new THREE.PlaneGeometry(w - 0.012, d - 0.01);
        face.rotateX(-Math.PI / 2 + 0.5);
        face.translate(sx * (L.hud.halfW + 0.04 + w / 2), gy + 0.024 + 0.004, zl - 0.06 + 0.008);
        this.addStatic(face, M.keypad);
      }
    }
  }

  private buildHud(M: ReturnType<Cockpit['makeMaterials']>): void {
    const L = this.layout;
    const eye = this.eye;
    const h = L.hud;
    // (no glass for a helmet-display jet: the symbology is on the visor)
    if (h.style === 'none' || h.style === 'hmd') return;
    const gy = eye.y - L.glareDrop;
    const z = eye.z - h.dist;
    const look = L.hudLook ?? 'std';
    if (L.viper) {
      // (its rounded top stands a little over the HUD's own square of light, so the heading's numbers stay on the glass)
      const yt = h.top + 0.014;
      const V = viperHud(h.halfW, eye.y + h.bottom, eye.y + yt, gy, z, M);
      for (const [g, m] of V.parts) this.addStatic(g, m);
      const gl = new THREE.Mesh(new THREE.ShapeGeometry(V.glass, 12), M.hudGlass);
      gl.position.set(0, eye.y + (h.bottom + yt) / 2, z);
      gl.rotation.x = 0.1; // (its top leans back toward the pilot)
      gl.renderOrder = 10;
      this.root.add(gl);
      return;
    }
    if (L.rhino) {
      const lens = this.mat(std(0x8f8a3c, 0.25, 0.1)), yb = eye.y + h.bottom, yt = eye.y + h.top;
      for (const [g, m] of rhinoHud(h.halfW, yb, yt, gy, z, { ...M, lens })) this.addStatic(g, m);
      const gl = new THREE.Mesh(new THREE.PlaneGeometry(2 * h.halfW, yt - yb), M.hudGlass);
      gl.position.set(0, (yb + yt) / 2, z);
      gl.rotation.x = 0.08; // (its top leans back toward the pilot)
      gl.renderOrder = 10;
      this.root.add(gl);
      return;
    }
    if (L.rafale) {
      const ph = h.top - h.bottom, R = rafaleHud(h.halfW, ph, gy, z, M);
      for (const [g, m] of R.parts) this.addStatic(g, m);
      const gl = new THREE.Mesh(new THREE.ShapeGeometry(R.glass), M.hudGlass);
      gl.position.set(0, eye.y + (h.bottom + h.top) / 2, z);
      gl.rotation.x = 0.08; // (its top leans back toward the pilot)
      gl.renderOrder = 10;
      this.root.add(gl);
      return;
    }
    const heavy = look === 'heavy';
    // projector housing on the glare shield (the low-profile HUD's is slim; a Russian one a big box)
    const bw = h.halfW * (look === 'lphud' ? 1.0 : heavy ? 1.5 : 1.25);
    // (the big one lower where a control panel stands under the HUD: the box swallowed the foot of its screen)
    const panelUnder = L.displays.some((d) => d.onGlare && d.px === 0);
    const bh = look === 'lphud' ? 0.035 : heavy && !panelUnder ? 0.075 : 0.05;
    const box = new THREE.BoxGeometry(bw, bh, heavy ? 0.2 : 0.16);
    // (the F-15EX's stands behind its up-front controller, or it would hide the keypad)
    const bz = L.eagle ? z - 0.12 : z + 0.02;
    box.translate(0, gy + bh / 2 - 0.005, bz);
    this.addStatic(box, M.dark);
    const lens = new THREE.BoxGeometry(bw * 0.84, 0.004, 0.1);
    lens.translate(0, gy + bh - 0.003, bz);
    this.addStatic(lens, M.mirror);
    const yb = eye.y + h.bottom, yt = eye.y + h.top;
    const postH = yt - yb;
    const glass = (geo: THREE.BufferGeometry, y: number, dz: number) => {
      const gl = new THREE.Mesh(geo, M.hudGlass);
      gl.position.set(0, y, z + dz);
      gl.rotation.x = -0.12;
      gl.renderOrder = 10;
      this.root.add(gl);
    };
    if (look === 'round') {
      // the Typhoon's wide-angle HUD: a big round combiner held in a thin ring, on an arm each side
      const r = postH / 2;
      const yc = yb + r;
      const ring = new THREE.TorusGeometry(r, 0.006, 6, 48);
      ring.rotateX(-0.12);
      ring.translate(0, yc, z);
      this.addStatic(ring, M.frame);
      for (const sx of [-1, 1]) {
        const arm = limb(new THREE.Vector3(sx * h.halfW * 0.7, gy + bh, z + 0.03), new THREE.Vector3(sx * r * 0.98, yc - r * 0.15, z), 0.008);
        this.addStatic(arm, M.frame);
      }
      glass(new THREE.CircleGeometry(r, 48), yc, 0);
      return;
    }
    if (look === 'lphud') {
      // a low-profile HUD: a tall combiner between two slim posts that lean in toward the top
      if (L.eagle) for (const g of eagleHudFrame(h.halfW, yb + postH / 2, postH, gy + bh, z)) this.addStatic(g, M.dark);
      else for (const sx of [-1, 1]) {
        const post = limb(new THREE.Vector3(sx * h.halfW * 0.92, gy + bh, z + 0.01), new THREE.Vector3(sx * h.halfW * 0.72, yt + 0.01, z - 0.012), 0.006);
        this.addStatic(post, M.frame);
      }
      const sh = new THREE.Shape();
      sh.moveTo(-h.halfW * 0.88, -postH / 2);
      sh.lineTo(h.halfW * 0.88, -postH / 2);
      sh.lineTo(h.halfW * 0.72, postH / 2 - 0.02);
      sh.quadraticCurveTo(0, postH / 2 + 0.012, -h.halfW * 0.72, postH / 2 - 0.02);
      sh.closePath();
      glass(new THREE.ShapeGeometry(sh, 8), yb + postH / 2, 0);
      return;
    }
    // frame posts and top bar (thick and dark on a Russian HUD)
    const pw = heavy ? 0.026 : 0.012, pd = heavy ? 0.03 : 0.014;
    for (const sx of [-1, 1]) {
      const post = new THREE.BoxGeometry(pw, postH + 0.02, pd);
      post.translate(sx * (h.halfW + pw * 0.6), yb + postH / 2, z);
      this.addStatic(post, heavy ? M.dark : M.frame);
    }
    const top = new THREE.BoxGeometry(2 * h.halfW + 2 * pw + 0.006, heavy ? 0.022 : 0.01, pd);
    top.translate(0, yt + (heavy ? 0.011 : 0.005), z);
    this.addStatic(top, heavy ? M.dark : M.frame);
    // combiner glass (two plates on a dual-combiner HUD)
    const plates = h.style === 'dual' ? [0, 0.035] : [0];
    for (const dz of plates) glass(new THREE.PlaneGeometry(2 * h.halfW, postH), yb + postH / 2, dz);
  }

  private buildDisplays(M: ReturnType<Cockpit['makeMaterials']>): void {
    if (this.layout.viper) {
      const map = viperKeyTexture();
      this.textures.push(map);
      const keys = this.mat(new THREE.MeshStandardMaterial({ map, roughness: 0.65, metalness: 0.1 }));
      for (const [g, m] of viperIcp({ ...M, keys })) this.addStatic(this.toPanel(g, 0, 0.026, PEDESTAL.out + 0.018), m);
      for (const [g, m] of viperPedestal({ bezel: M.panelPlain, metal: M.bezel })) this.addStatic(this.toPanel(g, 0, 0, 0), m);
    }
    this.layout.displays.forEach((mount, index) => {
      const margin = mount.bezel === 'osb' ? 0.03 : mount.bezel === 'touch' ? 0.014 : mount.bezel === 'hood' ? 0.016 : 0.008;
      const bw = mount.sw + 2 * margin, bh = mount.sh + 2 * margin;
      const yaw = mount.yaw ?? 0;
      // a display on the glare shield (an up-front controller standing under the HUD) or on the panel
      const xf = (g: THREE.BufferGeometry, px: number, py: number, off: number, yw = 0) => (mount.onGlare ? this.toGlare(g, px, py, off, yw) : this.toPanel(g, px, py, off + (mount.raise ?? 0), yw));
      const pl = (o: THREE.Object3D, px: number, py: number, off: number, yw = 0) => (mount.onGlare ? this.placeOnGlare(o, px, py, off, yw) : this.placeOnPanel(o, px, py, off + (mount.raise ?? 0), yw));
      if (mount.onGlare) {
        // the box it lives in, standing on the glare shield
        // (the keypads either side only on a UFC centred under the HUD: one beside it, like the Su-35's
        // PUI, is a small box of its own and must stay on the glare shield, clear of the HUD's posts)
        const extra = mount.def.kind === 'ufc' && mount.px === 0 ? 0.2 : 0.03;
        const eagle = this.layout.eagle && mount.def.kind === 'ufc';
        const house = new THREE.BoxGeometry(eagle ? EAGLE_UFC.w : bw + extra, bh + 0.08, 0.09);
        house.translate(eagle ? EAGLE_UFC.x : 0, -0.03, -0.045);
        this.addStatic(xf(house, mount.px, mount.py, 0, yaw), M.dark);
      }
      // bezel
      // (a round instrument sits in a round bezel, its case set into the panel)
      const round = mount.def.kind === 'gauge' && mount.def.gauge !== 'tdi';
      const bz = new THREE.ExtrudeGeometry(roundRect(bw, bh, round ? Math.min(bw, bh) / 2 - 0.0005 : 0.012), { depth: 0.02, bevelEnabled: false, curveSegments: round ? 10 : 4 });
      this.addStatic(xf(bz, mount.px, mount.py, 0.0, yaw), M.bezel);
      // screen (texture assigned by the avionics)
      const scrMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
      this.materials.push(scrMat);
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(mount.sw, mount.sh), scrMat);
      pl(screen, mount.px, mount.py, 0.021, yaw);
      screen.userData = { slot: index, kind: 'screen' };
      this.root.add(screen);
      // the screen's cover glass: black, so it only adds what it reflects (the sky, the canopy bows)
      const cover = new THREE.Mesh(new THREE.PlaneGeometry(mount.sw, mount.sh), M.screenGlass);
      pl(cover, mount.px, mount.py, 0.0235, yaw);
      cover.renderOrder = 5;
      this.root.add(cover);
      this.clickables.push(screen);
      // screen glass sheen
      let osb: THREE.InstancedMesh | null = null;
      if (mount.bezel === 'osb') {
        osb = new THREE.InstancedMesh(new THREE.BoxGeometry(0.016, 0.012, 0.008), M.button, 20);
        const o = new THREE.Object3D();
        for (let i = 0; i < 20; i++) {
          const p = osbPosition(i, mount.sw, mount.sh);
          let x = p.x - mount.sw / 2;
          let y = mount.sh / 2 - p.y;
          if (p.side === 'top') y += margin / 2;
          else if (p.side === 'bottom') y -= margin / 2;
          else if (p.side === 'left') x -= margin / 2;
          else x += margin / 2;
          o.position.set(x, y, 0.024);
          o.rotation.set(0, 0, p.side === 'left' || p.side === 'right' ? Math.PI / 2 : 0);
          o.updateMatrix();
          osb.setMatrixAt(i, o.matrix);
        }
        pl(osb, mount.px, mount.py, 0, yaw);
        osb.userData = { slot: index, kind: 'osb' };
        this.root.add(osb);
        this.clickables.push(osb);
        // corner rocker switches
        for (const [cx, cy] of [
          [-1, 1],
          [1, 1],
          [-1, -1],
          [1, -1],
        ]) {
          const rk = new THREE.BoxGeometry(0.02, 0.009, 0.007);
          rk.rotateZ(cx * cy > 0 ? -0.78 : 0.78);
          rk.translate(cx * (bw / 2 - 0.013), cy * (bh / 2 - 0.013), 0.024);
          this.addStatic(xf(rk, mount.px, mount.py, 0, yaw), M.button);
        }
      }
      if (mount.bezel === 'hood' && this.layout.rafale) {
        const lens = this.mat(std(0xd8c99a, 0.25, 0.05)), red = this.mat(std(0x7a201a, 0.5, 0.1));
        for (const [g, m] of rafaleBlock(mount.sw, mount.sh, mount.raise ?? 0, { ...M, lens, red })) this.addStatic(xf(g, mount.px, mount.py, 0, yaw), m);
      } else if (mount.bezel === 'hood') {
        // a deep box standing out round the screen, the picture well inside it
        const depth = 0.1, t = 0.012;
        for (const [w, hgt, x, y] of [
          [bw, t, 0, bh / 2 - t / 2],
          [bw, t, 0, -bh / 2 + t / 2],
          [t, bh, -bw / 2 + t / 2, 0],
          [t, bh, bw / 2 - t / 2, 0],
        ] as const) {
          const wall = new THREE.BoxGeometry(w, hgt, depth);
          wall.translate(x, y, depth / 2);
          this.addStatic(xf(wall, mount.px, mount.py, 0.0, yaw), M.bezel);
        }
      }
      if (this.layout.eagle && mount.def.kind === 'lad') for (const g of eagleSideKeys(bw / 2)) this.addStatic(xf(g, mount.px, mount.py, 0, yaw), M.button);
      if (this.layout.eagle && mount.def.kind === 'ufc') {
        const map = eagleKeyTexture();
        this.textures.push(map);
        const keys = this.mat(new THREE.MeshStandardMaterial({ map, roughness: 0.65, metalness: 0.1 }));
        for (const [g, m] of eagleUfc({ bezel: M.bezel, metal: M.metal, white: M.white, keys })) this.addStatic(xf(g, mount.px, mount.py, 0, yaw), m);
      } else if (this.layout.rhino && mount.def.kind === 'ufc') {
        for (const [g, m] of rhinoKnobs(M)) this.addStatic(xf(g, mount.px, mount.py, 0, yaw), m);
        this.addStatic(this.toPanel(new THREE.BoxGeometry(bw + 0.04, bh + 0.036, 0.03), mount.px, mount.py + 0.012, 0.0165), M.panelPlain);
      } else if (mount.def.kind === 'ufc' && !this.layout.viper && !(mount.onGlare && mount.px !== 0)) {
        // keypad plate beside the scratchpad
        const kp = new THREE.PlaneGeometry(0.075, mount.sh + 0.03);
        kp.translate(mount.sw / 2 + margin + 0.04, 0, 0.0215);
        const kg = new THREE.BoxGeometry(0.08, mount.sh + 0.035, 0.02);
        kg.translate(mount.sw / 2 + margin + 0.04, 0, 0.01);
        this.addStatic(xf(kg, mount.px, mount.py, 0, yaw), M.bezel);
        this.addStatic(xf(kp, mount.px, mount.py, 0, yaw), M.keypad);
        const kp2 = new THREE.PlaneGeometry(0.075, mount.sh + 0.03);
        kp2.translate(-(mount.sw / 2 + margin + 0.04), 0, 0.0215);
        const kg2 = new THREE.BoxGeometry(0.08, mount.sh + 0.035, 0.02);
        kg2.translate(-(mount.sw / 2 + margin + 0.04), 0, 0.01);
        this.addStatic(xf(kg2, mount.px, mount.py, 0, yaw), M.bezel);
        this.addStatic(xf(kp2, mount.px, mount.py, 0, yaw), M.keypad);
      }
      this.slots.push({ mount, index, screen, osb });
    });
  }

  /** An annunciator on the glare-shield lip (the face toward the pilot). */
  private lamp(name: string, text: string, color: string, x: number, w: number, h: number): Lamp {
    const L = this.layout;
    const eye = this.eye;
    const t = legendTexture(text, color);
    this.textures.push(t);
    const mat = new THREE.MeshStandardMaterial({ color: 0x333333, map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0, roughness: 0.4, metalness: 0 });
    this.materials.push(mat);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.01), mat);
    const gy = eye.y - L.glareDrop;
    mesh.position.set(x, gy - 0.042, eye.z - L.panelDist + L.glareLip + 0.017);
    if (L.viper) this.placeOnPanel(mesh, x, 0.024, 0.008);
    this.root.add(mesh);
    const l = { mesh, mat };
    this.lamps[name] = l;
    return l;
  }

  private buildAnnunciators(M: ReturnType<Cockpit['makeMaterials']>): void {
    const L = this.layout;
    const eye = this.eye;
    if (L.lockShoot) {
      // LOCK / SHOOT lights beside the HUD
      const z = eye.z - L.hud.dist + 0.012;
      const x = -L.hud.halfW - 0.036;
      for (const [name, text, color, dy] of [
        ['lock', 'LOCK', '#35ff7a', 0.02],
        ['shoot', 'SHOOT', '#35ff7a', -0.02],
      ] as const) {
        const t = legendTexture(text, color);
        this.textures.push(t);
        const mat = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0, roughness: 0.5 });
        this.materials.push(mat);
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.024, 0.01), mat);
        mesh.position.set(x, eye.y - L.glareDrop + 0.075 + dy, z);
        this.root.add(mesh);
        this.lamps[name] = { mesh, mat };
      }
      const hous = new THREE.BoxGeometry(0.055, 0.07, 0.02);
      hous.translate(x, eye.y - L.glareDrop + 0.075, z - 0.012);
      this.addStatic(hous, M.dark);
    }
    const ru = L.lang === 'ru';
    if (L.viper) {
      // (on the panel's top edge under the coaming, over the standby horizon and over the data display)
      this.lamp('caution', 'MASTER\nCAUTION', '#ffb21a', -0.15, 0.044, 0.02);
      this.lamp('fireL', 'ENG\nFIRE', '#ff3322', 0.15, 0.044, 0.02);
      return;
    }
    if (L.rhino) {
      // (on the plate at the glareshield's end, over the touch keypad)
      for (const [n, t, c, x] of [['fireL', 'L\nFIRE', '#ff3322', -0.07], ['caution', 'MASTER\nCAUTION', '#ffb21a', 0], ['fireR', 'R\nFIRE', '#ff3322', 0.07]] as const) {
        const l = this.lamp(n, t, c, x, 0.05, 0.03);
        l.mesh.position.set(x, eye.y - L.glareDrop - PLATE.h / 2 + 0.002, eye.z - L.panelDist + L.glareLip + 0.0055);
      }
      return;
    }
    if (L.rafale) {
      // (under the coaming's edge, over the side screens)
      for (const [n, t, c, x] of [['caution', 'MASTER\nCAUTION', '#ffb21a', -0.225], ['fireL', 'L\nFIRE', '#ff3322', -0.174], ['fireR', 'R\nFIRE', '#ff3322', 0.174]] as const) {
        const l = this.lamp(n, t, c, x, n === 'caution' ? 0.05 : 0.04, 0.024);
        l.mesh.position.set(x, eye.y - L.glareDrop - 0.027, eye.z - L.panelDist + L.glareLip - 0.004);
      }
      return;
    }
    if (L.lightning) {
      // (under the hood's edge, over the screen's two ends)
      for (const [n, t, c, x] of [['caution', 'MASTER\nCAUTION', '#ffb21a', -0.2], ['fireL', 'FIRE', '#ff3322', 0.2]] as const) {
        const l = this.lamp(n, t, c, x, 0.046, 0.022);
        l.mesh.position.set(x, eye.y - 0.176, eye.z - 0.65);
      }
      return;
    }
    this.lamp('caution', ru ? 'ВНИМАНИЕ' : 'MASTER\nCAUTION', '#ffb21a', -L.panelHalfWidth + 0.1, 0.052, 0.03);
    const twin = this.v.ac.spec.engines > 1;
    this.lamp('fireL', ru ? (twin ? 'ПОЖАР\nЛЕВ' : 'ПОЖАР') : twin ? 'L\nFIRE' : 'FIRE', '#ff3322', -L.hud.halfW - 0.06, 0.04, 0.028);
    if (twin) this.lamp('fireR', ru ? 'ПОЖАР\nПРАВ' : 'R\nFIRE', '#ff3322', L.hud.halfW + 0.06, 0.04, 0.028);
  }

  private buildGear(M: ReturnType<Cockpit['makeMaterials']>): void {
    const { px, py } = this.layout.gear;
    // lever pivots on the panel; the handle wheel sits at its end
    const lever = this.gearLever;
    this.placeOnPanel(lever, px, py, 0.01);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 0.07), M.metal);
    arm.position.set(0, 0, 0.035);
    lever.add(arm);
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.014, 18), M.white);
    wheel.rotation.x = Math.PI / 2;
    wheel.position.set(0, 0, 0.075);
    lever.add(wheel);
    // red "in transit" light inside the handle
    const redMat = new THREE.MeshStandardMaterial({ color: 0x551111, emissive: 0xff2211, emissiveIntensity: 0 });
    this.materials.push(redMat);
    const red = new THREE.Mesh(new THREE.SphereGeometry(0.008, 10, 8), redMat);
    red.position.set(0, 0, 0.084);
    lever.add(red);
    this.gearRed = { mesh: red, mat: redMat };
    this.root.add(lever);
    const plate = new THREE.BoxGeometry(GEAR_PLATE.w, GEAR_PLATE.h, 0.008);
    this.addStatic(this.toPanel(plate, px, py, 0.002), M.dark);
    // three greens, across the top of the plate: clear of the handle when it is down, which is when they light
    for (let i = 0; i < 3; i++) {
      const gm = new THREE.MeshStandardMaterial({ color: 0x113311, emissive: 0x22ff44, emissiveIntensity: 0 });
      this.materials.push(gm);
      const g = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.006, 10), gm);
      g.rotation.x = Math.PI / 2;
      this.placeOnPanel(g, px + (i - 1) * 0.015, py - 0.041, 0.01);
      g.rotateX(Math.PI / 2);
      this.root.add(g);
      this.gearGreens.push({ mesh: g, mat: gm });
    }
  }

  /** The F-35's gear handle, on the side panel left of the screen, its three lights under it (the plate it has elsewhere lies behind that panel). */
  private handle35(): void {
    const px = -0.316, py = 0.19;
    this.placeOnPanel(this.gearLever, px, py, 0.086);
    this.gearGreens.forEach(({ mesh }, i) => {
      this.placeOnPanel(mesh, px + [0, -0.014, 0.014][i], py + (i ? 0.092 : 0.078), 0.092);
      mesh.rotateX(Math.PI / 2);
    });
  }

  /** puts a fitting's parts into the cockpit, by the names of their materials */
  private putter(M: ReturnType<Cockpit['makeMaterials']>, atlas?: THREE.Material): (g: THREE.BufferGeometry, m: Mat) => void {
    return (g, m) => this.addStatic(g, m === 'atlas' ? atlas! : M[m]);
  }

  /** fittings on a moving part: one mesh a material */
  private addParts(to: THREE.Object3D, parts: [THREE.BufferGeometry, Mat][], M: ReturnType<Cockpit['makeMaterials']>, at = new THREE.Matrix4()): void {
    const by = new Map<Mat, THREE.BufferGeometry[]>();
    for (const [g0, m] of parts) {
      const g = (g0.index ? g0.toNonIndexed() : g0).applyMatrix4(at);
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
      if (!g.attributes.normal) g.computeVertexNormals();
      if (at.determinant() < 0) { const p = g.attributes.position, n = g.attributes.normal; for (const a of [p, n]) for (let i = 0; i < a.count; i += 3) { const q = [a.getX(i + 1), a.getY(i + 1), a.getZ(i + 1)]; a.setXYZ(i + 1, a.getX(i + 2), a.getY(i + 2), a.getZ(i + 2)); a.setXYZ(i + 2, q[0], q[1], q[2]); } }
      by.set(m, [...(by.get(m) ?? []), g]);
    }
    for (const [m, l] of by) { const g = mergeGeometries(l, false); if (g) to.add(new THREE.Mesh(g, M[m as 'dark'])); }
  }

  /** The footwell ahead of the pedals and the floor: tread plates, ribs, pipes, boxes with their plugs, the air outlets for the feet. */
  private buildFootwell(M: ReturnType<Cockpit['makeMaterials']>): void {
    const eye = this.eye, put = this.putter(M), V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), fy = this.floorY;
    const zf = eye.z - this.layout.panelDist - 0.12, hw = this.tubHalfWidth(zf) * 0.55, top = eye.y - this.layout.panelDrop - 0.36;
    for (const x of [-0.75, -0.25, 0.25, 0.75]) put(new THREE.BoxGeometry(0.018, top - fy, 0.016).translate(x * hw * 1.25, (fy + top) / 2, zf + 0.008), 'tub');
    for (const y of [0.16, 0.33]) { put(new THREE.BoxGeometry(hw * 2.6, 0.016, 0.014).translate(0, fy + y, zf + 0.007), 'tub'); for (let k = -7; k <= 7; k++) put(new THREE.SphereGeometry(0.003, 6, 4).translate((k / 7) * hw * 1.2, fy + y, zf + 0.0145), 'metal'); }
    // black boxes with a handle and a round plug with its cable
    for (const [x, y, w, h] of [[-0.62, 0.245, 0.11, 0.12], [0.62, 0.245, 0.11, 0.12], [0, 0.235, 0.15, 0.1]]) {
      put(roundBox(w, h, 0.05, 0.005, 1).translate(x * hw, fy + y, zf + 0.027), 'dark');
      put(tube([V(x * hw - 0.02, fy + y + h * 0.28, zf + 0.052), V(x * hw - 0.016, fy + y + h * 0.28, zf + 0.066), V(x * hw + 0.016, fy + y + h * 0.28, zf + 0.066), V(x * hw + 0.02, fy + y + h * 0.28, zf + 0.052)], 0.0024, 6), 'metal');
      for (const d of [-0.03, 0.03]) { put(new THREE.CylinderGeometry(0.01, 0.01, 0.018, 12).rotateX(Math.PI / 2).translate(x * hw + d, fy + y - h * 0.2, zf + 0.06), 'metal'); put(tube([V(x * hw + d, fy + y - h * 0.2, zf + 0.066), V(x * hw + d * 1.3, fy + y - h * 0.3, zf + 0.085), V(x * hw + d * 1.8, fy + 0.07, zf + 0.06), V(x * hw + d * 2, fy + 0.005, zf + 0.03)], 0.005, 7), 'rubber'); }
    }
    for (const s of [-1, 1]) {
      put(tube([V(s * hw * 1.1, fy + 0.02, zf + 0.03), V(s * hw * 1.1, top, zf + 0.03)], 0.008, 9, 1), 'metal');
      put(tube([V(s * hw * 1.02, fy + 0.02, zf + 0.026), V(s * hw * 1.02, top, zf + 0.026)], 0.005, 8, 1), 'brass');
      // warm air for the feet
      put(hose([V(s * hw * 0.5, top + 0.06, zf + 0.06), V(s * hw * 0.62, top - 0.06, zf + 0.07), V(s * hw * 0.9, top - 0.13, zf + 0.09)], 0.021, 0.013), 'rubber');
      put(new THREE.CylinderGeometry(0.028, 0.021, 0.04, 16, 1, true).rotateX(-0.6).translate(s * hw * 0.92, top - 0.15, zf + 0.1), 'metal');
    }
    // the floor: dark tread plates with their screws
    for (const [z0, z1] of [[zf + 0.02, eye.z - 0.47], [eye.z - 0.45, eye.z + 0.02]]) {
      put(new THREE.BoxGeometry(0.115, 0.004, z1 - z0).translate(0, fy + 0.003, (z0 + z1) / 2), 'rubber');
      for (let z = z0 + 0.02; z < z1 - 0.01; z += 0.03) for (const x of [-0.036, 0, 0.036]) put(new THREE.BoxGeometry(0.022, 0.002, 0.005).rotateY(Math.round(z * 33) % 2 ? 0.7 : -0.7).translate(x, fy + 0.0058, z), 'dark');
    }
  }

  private buildConsoles(M: ReturnType<Cockpit['makeMaterials']>): void {
    const eye = this.eye;
    const can = this.v.canopySections;
    const hwSill = can.length ? sectionHalfWidthAt(sectionAt(can, eye.z), this.sillY + 0.02) : 0.45;
    const inner = 0.19;
    // (inside the tub's side walls all along its length, so the walls never cover its outer edge)
    // (the front ends stop short of the panel's line of sight: no instrument low on the panel hides behind them)
    const z0 = eye.z - 0.38, z1 = eye.z + 0.45;
    let wall = Infinity;
    for (let k = 0; k <= 8; k++) wall = Math.min(wall, this.tubHalfWidth(lerp(z0, z1, k / 8)) * 0.97);
    const outer = Math.min(hwSill - 0.03, wall - 0.01);
    const top = this.consoleY;
    const bottom = this.floorY + 0.15;
    // the switch plates: this jet's own (cockpitPlates.ts), all in one picture
    const P = PLATES[this.v.ac.type], atlas = new Atlas(2048, outer - inner > 0.25 ? 1960 : 2350, P.paint ?? this.layout.console, P.ink, this.layout.lang === 'ru');
    const t = new THREE.CanvasTexture(atlas.canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    this.textures.push(t);
    const face = this.mat(std(0xffffff, 0.78, 0.08, t));
    face.userData.flat = true;
    const put = this.putter(M, face), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
    const flat = (x: number, z: number): Frame => ({ o: new THREE.Vector3(x, top + 0.0008, z), u: X, v: Z, n: Y });
    // (the main plates inboard, a narrow column along the outer edge where there is room for both)
    const all = outer - inner - 0.008, edge = all > 0.155 ? Math.min(0.056, all - 0.108) : 0, wide = all - edge, E = edgePlates(this.v.ac.type);
    // (a very wide console, as the J-20A's, has its main plates in two columns)
    const main = (x: number, z: number, l: number, list: string[], seed: number) => {
      const n = wide > 0.2 && list.length > 1 ? 2 : 1, w = (wide - (n - 1) * 0.003) / n, k = Math.ceil(list.length / n);
      for (let i = 0; i < n; i++) plateStrip(atlas, flat(x + i * (w + 0.003), z), w, l, list.slice(i * k, (i + 1) * k), put, true, seed + i * 40);
    };
    const edgeStrip = (s: number, za: number, zb: number, list: string[], seed: number) => { if (edge) plateStrip(atlas, flat(s < 0 ? -outer + 0.004 : inner + 0.004 + wide, za), edge, zb - za, list, put, true, seed); };
    edgeStrip(-1, eye.z + 0.02, z1 - 0.004, E[0], 21);
    if (!this.layout.lightning) plateStrip(atlas, flat(-0.245, z0 + 0.03), 0.049, eye.z + 0.012 - z0 - 0.03, P.quad, put, true, 3);
    main(-outer + 0.004 + edge, eye.z + 0.02, z1 - eye.z - 0.024, P.left, 5);
    const side = this.layout.stick === 'side';
    if (side) {
      // (the first ones ahead of the side-stick, the others behind it)
      const k = Math.max(1, Math.floor(P.right.length * 0.34));
      main(inner + 0.004, z0 + 0.004, eye.z - 0.19 - z0, P.right.slice(0, k), 7);
      edgeStrip(1, z0 + 0.004, eye.z - 0.186, E[1].slice(0, 1), 22);
      edgeStrip(1, eye.z - 0.05, z1 - 0.004, E[1].slice(1), 23);
      main(inner + 0.004, eye.z - 0.05, z1 - eye.z + 0.046, P.right.slice(k), 8);
    } else {
      main(inner + 0.004, z0 + 0.004, z1 - z0 - 0.008, P.right, 7);
      edgeStrip(1, z0 + 0.004, z1 - 0.004, E[1], 22);
    }
    const sh = this.shelf;
    if (sh && P.front) for (const s of [-1, 1]) plateStrip(atlas, flat(s < 0 ? -sh.x - sh.w : sh.x + 0.004, sh.z), sh.w - 0.006, eye.z - 0.38 - sh.z, [P.front[s < 0 ? 0 : 1]], put, true, 17);
    this.buildWalls(M, atlas, put, outer);
    this.plateRoom = atlas.used / atlas.size;
    for (const sx of [-1, 1]) {
      const w = outer - inner;
      const box = new THREE.BoxGeometry(w, top - bottom, z1 - z0);
      box.translate(sx * (inner + w / 2), (top + bottom) / 2, (z0 + z1) / 2);
      this.addStatic(box, M.consolePlain);
      // (the console's rounded inner edge)
      this.addStatic(new THREE.CylinderGeometry(0.005, 0.005, z1 - z0, 8).rotateX(Math.PI / 2).translate(sx * inner, top - 0.003, (z0 + z1) / 2), M.consolePlain);
      // armrest pad on the outboard edge
      if (sx > 0 && side) this.addStatic(roundBox(0.07, 0.035, 0.24, 0.012, 2).translate(0.35, top + 0.018, eye.z + 0.13), M.rubber);
    }
  }

  /** What is on the side walls: the plates above the consoles, frames and rivets, wiring, the oxygen hose, lamps, a map case. */
  private buildWalls(M: ReturnType<Cockpit['makeMaterials']>, atlas: Atlas, put: (g: THREE.BufferGeometry, m: Mat) => void, outer: number): void {
    const eye = this.eye, L = this.layout, P = PLATES[this.v.ac.type], top = this.consoleY, V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    const za = eye.z - 0.4, zb = eye.z + 0.3;
    let sill = Infinity, hw = Infinity;
    for (let k = 0; k <= 8; k++) { const z = lerp(za, zb, k / 8); sill = Math.min(sill, this.tubSill(z)); hw = Math.min(hw, this.tubHalfWidth(z)); }
    if (L.lightning) return;
    const ru = L.lang === 'ru' || L.seatKind === 'k36';
    for (const s of [-1, 1]) {
      // the sloping panel between the console and the sill
      const lo = V(s * (outer - 0.002), top + 0.006, 0), hi = V(s * Math.max(outer + 0.012, hw - 0.016), Math.min(sill - 0.05, top + 0.125), 0), up = hi.clone().sub(lo), h = up.length();
      if (h > 0.045) {
        const v = up.clone().normalize().negate(), u = V(0, 0, s), n = u.clone().cross(v.clone().negate()).normalize();
        plateStrip(atlas, { o: V(hi.x, hi.y, s < 0 ? zb : za), u, v, n }, zb - za, h, s < 0 ? P.wallL : P.wallR, put, false, s < 0 ? 11 : 13);
        // (its rounded upper edge, and the shelf from there to the wall)
        this.addStatic(new THREE.CylinderGeometry(0.005, 0.005, zb - za, 8).rotateX(Math.PI / 2).translate(hi.x, hi.y, (za + zb) / 2), M.consolePlain);
        this.addStatic(new THREE.BoxGeometry(0.06, 0.006, zb - za).translate(hi.x + s * 0.028, hi.y - 0.002, (za + zb) / 2), M.consolePlain);
      }
      // the wiring along the wall under the sill, in clamps
      const wall = (z: number, y: number, off: number) => V(s * (this.tubHalfWidth(z) - off), this.tubSill(z) - y, z), zs = [-0.6, -0.4, -0.2, 0, 0.2, 0.4, 0.6].map((d) => eye.z + d);
      for (const [y, r, m] of [[0.034, 0.0055, 'dark'], [0.046, 0.0038, 'strap'], [0.0245, 0.0032, 'dark']] as [number, number, Mat][]) put(tube(zs.map((z, i) => wall(z, y + (i % 2) * 0.0015, 0.011)), r, 7, 4), m);
      for (const z of zs) for (const d of [0.05, 0.13]) { const c = wall(z + d, 0.036, 0.008); put(new THREE.BoxGeometry(0.016, 0.036, 0.01).translate(c.x, c.y, c.z), 'metal'); put(new THREE.CylinderGeometry(0.0022, 0.0022, 0.004, 7).rotateZ(Math.PI / 2).translate(c.x - s * 0.009, c.y - 0.014, c.z), 'dark'); }
      // the tub's frames, low on the wall ahead of and behind the consoles
      for (const d of [-0.56, -0.44, 0.52, 0.64]) {
        const z = eye.z + d, a = this.tubHalfWidth(z), y0 = this.floorY + 0.2, y1 = this.tubSill(z) - 0.06;
        put(new THREE.BoxGeometry(0.012, y1 - y0, 0.022).translate(s * (a * 0.985 - 0.006), (y0 + y1) / 2, z), 'tub');
        for (let y = y0 + 0.03; y < y1; y += 0.05) put(new THREE.SphereGeometry(0.0026, 6, 4).translate(s * (a * 0.985 - 0.0125), y, z), 'metal');
      }
      // a lamp on a gooseneck at the sill, its red and white lens
      const g = wall(eye.z + 0.24, 0.02, 0.02), e = g.clone().add(V(-s * 0.045, 0.03, -0.09));
      put(tube([g, g.clone().add(V(-s * 0.008, 0.045, -0.01)), g.clone().add(V(-s * 0.03, 0.055, -0.05)), e], 0.0035, 7, 5), 'dark');
      const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), V(-s * 0.35, -0.8, -0.45).normalize());
      put(new THREE.CylinderGeometry(0.0125, 0.0095, 0.034, 14).applyQuaternion(q).translate(e.x, e.y, e.z), 'dark');
      const t = V(0, 0.018, 0).applyQuaternion(q);
      put(new THREE.CylinderGeometry(0.0105, 0.0105, 0.002, 14).applyQuaternion(q).translate(e.x + t.x, e.y + t.y, e.z + t.z), s < 0 ? 'white' : 'red');
      // the anti-g hose on the left, the oxygen hose on the right, from the console's back end to the pilot
      const m = s < 0 ? 0.0095 : 0.0125, a = V(s * 0.235, top + 0.004, eye.z + 0.3), b = s < 0 ? V(-0.16, eye.y - 0.66, eye.z + 0.2) : V(0.075, eye.y - 0.4, eye.z + 0.095);
      put(new THREE.CylinderGeometry(m * 1.5, m * 1.7, 0.02, 14).translate(a.x, a.y + 0.008, a.z), 'metal');
      put(hose([a, a.clone().add(V(0, 0.06, -0.01)), a.clone().lerp(b, 0.5).add(V(s * 0.03, s < 0 ? 0.045 : -0.02, 0)), b], m), s < 0 ? 'dark' : ru ? 'strap' : 'rubber');
      if (s > 0) { put(new THREE.CylinderGeometry(0.0165, 0.0165, 0.034, 14).rotateX(0.9).translate(b.x, b.y, b.z), 'metal'); put(new THREE.TorusGeometry(0.0175, 0.003, 6, 16).rotateX(0.9 + Math.PI / 2).translate(b.x, b.y + 0.006, b.z + 0.008), 'green'); }
      // a map case with papers in it at the back of the right console
      if (s > 0) {
        const x = outer - 0.02, z = eye.z + 0.56;
        put(roundBox(0.045, 0.16, 0.2, 0.008, 2).translate(x, top + 0.02, z), 'dark');
        for (const [o, h] of [[-0.009, 0.03], [0, 0.022], [0.008, 0.036]]) put(new THREE.BoxGeometry(0.004, 0.06, 0.15).translate(x + o, top + 0.08 + h * 0.5, z), 'white');
        put(strap([V(x - 0.024, top - 0.02, z), V(x - 0.027, top + 0.06, z), V(x - 0.02, top + 0.105, z)], 0.022, V(0, 0, 1)), 'strap');
      }
    }
  }

  /** the sleeve to a hand that moves with `grip`: two bones from the shoulder, set every frame by where the wrist (in the grip's frame) is */
  private addArm(M: ReturnType<Cockpit['makeMaterials']>, grip: THREE.Object3D, wrist: THREE.Vector3, side: 1 | -1, pole: THREE.Vector3): void {
    const mk = (fore: boolean) => { const g = sleeve(fore ? ARM2 : ARM1, fore, undefined, 1.1, fore ? 2 : 1), m = new THREE.Mesh(side < 0 ? mirrored(g) : g, M.suit); this.root.add(m); return m; };
    const a = { upper: mk(false), fore: mk(true), grip, wrist, shoulder: BODY.shoulder.clone().setX(BODY.shoulder.x * side).add(this.eye), pole };
    this.arms.push(a);
    if (side < 0) {
      // a watch over the left cuff
      const put = (g: THREE.BufferGeometry, m: THREE.Material) => a.fore.add(new THREE.Mesh(g, m));
      put(new THREE.TorusGeometry(0.0442, 0.0042, 8, 28).scale(1, 1, 2).rotateX(Math.PI / 2).translate(0, ARM2 - 0.045, 0), M.rubber);
      put(new THREE.CylinderGeometry(0.0165, 0.018, 0.01, 22).rotateZ(Math.PI / 2).translate(-0.0482, ARM2 - 0.045, 0), M.metal);
      put(new THREE.CylinderGeometry(0.0138, 0.0138, 0.0108, 22).rotateZ(Math.PI / 2).translate(-0.0482, ARM2 - 0.045, 0), M.dark);
    }
  }

  /** the arms follow the hands */
  private poseArms(): void {
    for (const a of this.arms) {
      a.grip.updateMatrix();
      poseArm(a.upper, a.fore, a.shoulder, _v.copy(a.wrist).applyMatrix4(a.grip.matrix), ARM1, ARM2, a.pole);
    }
  }

  private buildThrottles(M: ReturnType<Cockpit['makeMaterials']>): void {
    const eye = this.eye, top = this.consoleY, qx = -0.3, kind = PLATES[this.v.ac.type].throttle;
    const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), put = this.putter(M);
    const n = this.v.ac.spec.engines, pivotZ = eye.z - 0.1;
    // the quadrant: a raised housing with bevelled sides, its slots with brushes, stops and the marks beside them
    this.addStatic(roundBox(0.11, 0.024, 0.37, 0.006, 2).translate(qx, top + 0.01, eye.z - 0.17), M.consolePlain);
    for (let i = 0; i < n; i++) {
      const x = qx + (n === 1 ? 0 : (i === 0 ? -1 : 1) * 0.022);
      put(new THREE.BoxGeometry(0.018, 0.0014, 0.3).translate(x, top + 0.0225, eye.z - 0.17), 'rubber');
      for (const sx of [-1, 1]) put(new THREE.BoxGeometry(0.0015, 0.0025, 0.3).translate(x + sx * 0.0095, top + 0.0232, eye.z - 0.17), 'metal');
    }
    for (let k = 0; k <= 12; k++) put(new THREE.BoxGeometry(k % 4 ? 0.005 : 0.01, 0.0005, 0.0012).translate(qx - 0.046, top + 0.0224, eye.z - 0.3 + k * 0.0215), 'white');
    put(new THREE.BoxGeometry(0.1, 0.006, 0.006).translate(qx, top + 0.026, eye.z - 0.27), 'metal');
    put(new THREE.BoxGeometry(0.02, 0.0006, 0.014).translate(qx + 0.043, top + 0.0225, eye.z - 0.27), 'yellow');
    for (const [x, z] of [[-0.049, -0.34], [0.049, -0.34], [-0.049, 0], [0.049, 0]]) put(new THREE.CylinderGeometry(0.0032, 0.0032, 0.002, 8).translate(qx + x, top + 0.0225, eye.z + z), 'metal');
    for (let i = 0; i < n; i++) {
      const g = new THREE.Group();
      g.position.set(qx + (n === 1 ? 0 : (i === 0 ? -1 : 1) * 0.022), top - 0.05, pivotZ);
      this.root.add(g);
      this.throttles.push(g);
      const P: [THREE.BufferGeometry, Mat][] = [[roundBox(0.011, 0.15, 0.019, 0.004, 1).translate(0, 0.09, 0), 'metal']], side = n === 1 ? 0 : i === 0 ? -1 : 1, w = n === 1 ? 0.082 : 0.041;
      const ru = kind === 'ru';
      if (kind === 'classic') {
        // a plain round-ended knob on each lever
        P.push([new THREE.CapsuleGeometry(0.0155, 0.018, 5, 14).rotateZ(Math.PI / 2).translate(side * 0.004, 0.185, 0), 'dark'], [new THREE.CylinderGeometry(0.0158, 0.0158, 0.003, 16).rotateZ(Math.PI / 2).translate(side * 0.004, 0.185, 0), 'white']);
      } else {
        // the grip: a shaped body, swept forward at its top, a skirt below it
        const grip = roundBox(w, 0.062, kind === 'slab' ? 0.098 : 0.078, 0.014, 3), p = grip.attributes.position;
        for (let k = 0; k < p.count; k++) { const y = p.getY(k) / 0.062 + 0.5, z = p.getZ(k); p.setZ(k, z * (0.78 + 0.22 * y) - 0.016 * y * (ru ? 1.5 : 1)); if (kind === 'euro') p.setX(k, p.getX(k) * (0.86 + 0.14 * y)); }
        grip.computeVertexNormals();
        P.push([grip.translate(0, 0.192, 0), 'dark'], [roundBox(0.022, 0.03, 0.03, 0.006, 1).translate(0, 0.152, 0), 'dark']);
        // hats, buttons, a slider and wheels on its face towards the pilot and on its inner side
        const z = ru ? 0.034 : 0.036, hat = (x: number, y: number, m: Mat) => P.push([new THREE.CylinderGeometry(0.0062, 0.0055, 0.006, 8).rotateX(Math.PI / 2).translate(x, y, z), 'metal'], [new THREE.SphereGeometry(0.0046, 9, 6).translate(x, y, z + 0.005), m]);
        if (side >= 0) {
          hat(w * 0.27, 0.207, 'dark');
          hat(-w * 0.2, 0.183, 'metal');
          P.push([new THREE.CylinderGeometry(0.0048, 0.0048, 0.006, 12).rotateZ(Math.PI / 2).translate(w / 2 + 0.002, 0.2, 0.012), 'red'], [new THREE.BoxGeometry(0.004, 0.009, 0.02).translate(w / 2 + 0.001, 0.184, 0.002), 'metal']);
          P.push([new THREE.CylinderGeometry(0.0085, 0.0085, 0.007, 18).rotateZ(Math.PI / 2).translate(w / 2 - 0.001, 0.2, -0.022), 'rubber']);
        } else { hat(0, 0.2, 'red'); P.push([new THREE.CylinderGeometry(0.0085, 0.0085, 0.007, 18).rotateZ(Math.PI / 2).translate(-w / 2 + 0.001, 0.192, 0.004), 'rubber']); }
        if (n === 2) P.push([new THREE.BoxGeometry(0.0012, 0.04, 0.05).translate(-side * (w / 2 + 0.0003), 0.194, -0.006), 'metal']);
      }
      this.addParts(g, P, M);
    }
    // the left hand over the grip: the back of the hand up, the fingers over its front, the thumb on the inner side
    const r = kind === 'classic' ? 0.024 : 0.034, at = new THREE.Matrix4().makeTranslation(n === 1 ? 0 : 0.014, kind === 'classic' ? 0.186 : 0.193, kind === 'classic' ? 0 : -0.014).multiply(new THREE.Matrix4().makeRotationX(0.36)).multiply(new THREE.Matrix4().makeRotationZ(-Math.PI / 2 + 0.06));
    this.throttles[0].add(new THREE.Mesh(mirrored(handShape(r)).applyMatrix4(at), M.glove));
    const w = wristOf(r);
    this.addArm(M, this.throttles[0], V(-w.x, w.y, w.z).applyMatrix4(at), -1, V(-0.22, -0.8, 0.5));
  }

private buildStick(M: ReturnType<Cockpit['makeMaterials']>): void {
    if (this.layout.stick === 'side') {
      this.buildSideStick(M);
      return;
    }
    const eye = this.eye, s = this.stick, V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    // (a shorter shaft where the jet's own panel needs the grip lower)
    const short = this.layout.stickShort ?? 0;
    s.position.set(0, this.floorY + 0.12, eye.z - 0.36);
    // the gaiter: folds of rubber on a plate with screws
    const put = this.putter(M), o = s.position, prof = [[0.085, -0.02], [0.082, 0], [0.066, 0.008], [0.07, 0.018], [0.053, 0.028], [0.057, 0.038], [0.04, 0.049], [0.043, 0.058], [0.027, 0.071], [0.021, 0.085]];
    put(new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 24).translate(o.x, o.y, o.z), 'rubber');
    put(new THREE.CylinderGeometry(0.1, 0.103, 0.01, 28).translate(o.x, o.y - 0.014, o.z), 'metal');
    for (let k = 0; k < 8; k++) put(new THREE.CylinderGeometry(0.0038, 0.0038, 0.003, 8).translate(o.x + Math.cos(k * 0.785) * 0.092, o.y - 0.008, o.z + Math.sin(k * 0.785) * 0.092), 'dark');
    const P: [THREE.BufferGeometry, Mat][] = [[new THREE.CylinderGeometry(0.0115, 0.0155, 0.33 - short, 14).translate(0, (0.33 - short) / 2, 0), 'metal'], [new THREE.CylinderGeometry(0.0185, 0.0185, 0.022, 14).translate(0, 0.315 - short, 0), 'dark'], [tube([V(0.012, 0.1, 0.012), V(0.022, 0.2 - short / 2, 0.014), V(0.014, 0.3 - short, 0.012)], 0.0028, 6), 'rubber']];
    const grip = this.stickGrip(this.layout.grip ?? 'us'), tilt = new THREE.Matrix4().makeTranslation(0, 0.385 - short, -0.008).multiply(new THREE.Matrix4().makeRotationX(-0.16));
    this.addParts(s, P, M);
    this.addParts(s, grip, M, tilt);
    s.add(new THREE.Mesh(handShape(0.0215).applyMatrix4(tilt), M.glove));
    this.addArm(M, s, wristOf(0.0215).applyMatrix4(tilt), 1, V(0.35, -0.8, 0.45));
    this.root.add(s);
  }

  /** The stick's grip with its middle where the hand closes: a shaped handle, the head with its hats and buttons, trigger and paddle. */
  private stickGrip(kind: NonNullable<CockpitLayout['grip']>): [THREE.BufferGeometry, Mat][] {
    const P: [THREE.BufferGeometry, Mat][] = [], g: Mat = 'dark';
    const handle = new THREE.CylinderGeometry(0.0205, 0.0215, 0.118, 20, 8), p = handle.attributes.position;
    // (waisted where the fingers lie, deeper than it is wide, a rest for the hand's edge at its foot)
    for (let i = 0; i < p.count; i++) { const y = p.getY(i), k = 1 + 0.1 * Math.sin(y * 105) + (y < -0.045 ? 0.25 : 0); p.setX(i, p.getX(i) * k * 0.94); p.setZ(i, p.getZ(i) * k * 1.1); }
    handle.computeVertexNormals();
    P.push([handle, g]);
    const button = (x: number, y: number, z: number, m: Mat, r = 0.0056) => P.push([new THREE.CylinderGeometry(r * 1.25, r * 1.3, 0.004, 14).rotateX(0.95).translate(x, y, z), 'metal'], [new THREE.CylinderGeometry(r, r, 0.008, 14).rotateX(0.95).translate(x, y + 0.002, z + 0.003), m]);
    const hat = (x: number, y: number, z: number) => { P.push([new THREE.CylinderGeometry(0.0068, 0.0074, 0.007, 8).rotateX(0.95).translate(x, y, z), 'metal']); P.push([new THREE.ConeGeometry(0.0062, 0.007, 4).rotateX(0.95 + Math.PI).translate(x, y + 0.0045, z + 0.0055), 'dark']); };
    if (kind === 'classic') {
      P.push([new THREE.SphereGeometry(0.03, 18, 12).scale(1, 0.72, 1.1).translate(0, 0.07, -0.006), g]);
      button(0, 0.083, 0.014, 'red');
      button(-0.014, 0.079, 0.014, 'metal', 0.004);
    } else {
      const wide = kind === 'ru' ? 0.056 : kind === 'euro' ? 0.058 : 0.05, head = roundBox(wide, 0.042, 0.062, 0.012, 3), q = head.attributes.position;
      for (let i = 0; i < q.count; i++) q.setX(i, q.getX(i) * (1 - 0.28 * (0.5 - q.getZ(i) / 0.062) * (kind === 'us' ? 1 : 0.5)));
      head.computeVertexNormals();
      P.push([head.rotateX(kind === 'ru' ? 0.5 : 0.28).translate(0, 0.075, -0.012), g]);
      hat(0, 0.093, 0.006);
      hat(-wide * 0.3, 0.078, 0.02);
      button(wide * 0.3, 0.09, 0.004, 'red');
      button(wide * 0.3, 0.072, 0.02, kind === 'ru' ? 'yellow' : 'metal', 0.0045);
      // the castle switch or wheel on its left cheek
      P.push([new THREE.CylinderGeometry(0.006, 0.006, 0.008, 10).rotateZ(Math.PI / 2).translate(-wide * 0.5 - 0.002, 0.066, -0.006), 'metal']);
      if (kind === 'ru') {
        // the big folding trigger and its guard
        P.push([new THREE.TorusGeometry(0.02, 0.0028, 7, 16, Math.PI).rotateY(Math.PI / 2).rotateX(-0.3 - Math.PI / 2).translate(0, 0.045, -0.03), 'metal']);
      }
    }
    P.push([tube([new THREE.Vector3(0, 0.056, -0.027), new THREE.Vector3(0, 0.044, -0.039), new THREE.Vector3(0, 0.03, -0.035)], 0.0038, 7), kind === 'ru' ? 'red' : 'metal']);
    // the paddle at its foot
    if (kind !== 'classic') P.push([roundBox(0.012, 0.034, 0.004, 0.0015, 1).rotateX(0.2).translate(0, -0.052, -0.034), 'metal']);
    return P;
  }

  /** A side-stick on the right console, the forearm on its armrest (F-16, F-22, Rafale). */
private buildSideStick(M: ReturnType<Cockpit['makeMaterials']>): void {
    const eye = this.eye, s = this.stick, x = 0.3, top = this.consoleY, V = (a: number, b: number, c: number) => new THREE.Vector3(a, b, c), put = this.putter(M);
    s.position.set(x, top + 0.02, eye.z - 0.12);
    // the base on the console, its screws, and the folds of the gaiter
    put(roundBox(0.1, 0.032, 0.125, 0.008, 2).translate(x, top + 0.014, eye.z - 0.12), 'dark');
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) put(new THREE.CylinderGeometry(0.0036, 0.0036, 0.003, 8).translate(x + a * 0.041, top + 0.031, eye.z - 0.12 + b * 0.053), 'metal');
    put(new THREE.LatheGeometry([[0.04, 0.028], [0.038, 0.036], [0.029, 0.04], [0.032, 0.047], [0.023, 0.052], [0.025, 0.058], [0.017, 0.065]].map(([r, y]) => new THREE.Vector2(r, y)), 22).translate(x, top, eye.z - 0.12), 'rubber');
    const at = new THREE.Matrix4().makeTranslation(0, 0.11, -0.014).multiply(new THREE.Matrix4().makeRotationX(-0.28)).multiply(new THREE.Matrix4().makeRotationZ(0.1));
    this.addParts(s, [[new THREE.CylinderGeometry(0.012, 0.014, 0.06, 14).translate(0, 0.035, 0), 'metal']], M);
    this.addParts(s, this.stickGrip(this.layout.grip === 'side' || !this.layout.grip ? 'us' : this.layout.grip), M, at);
    // (the arm comes from behind here, so the hand is turned round the grip to meet it)
    at.multiply(new THREE.Matrix4().makeRotationY(-0.5));
    s.add(new THREE.Mesh(handShape(0.0215).applyMatrix4(at), M.glove));
    this.root.add(s);
    this.addArm(M, s, wristOf(0.0215).applyMatrix4(at), 1, V(0.3, -0.65, 0.7));
  }

  private buildPedals(M: ReturnType<Cockpit['makeMaterials']>): void {
    const eye = this.eye;
    // heel rests, and the floor's tread between them
    for (const sx of [-1, 1]) {
      this.addStatic(roundBox(0.13, 0.012, 0.26, 0.004, 1).translate(sx * 0.14, this.floorY + 0.03, eye.z - 0.5), M.metal);
      for (let k = 0; k < 7; k++) this.addStatic(new THREE.BoxGeometry(0.11, 0.004, 0.008).translate(sx * 0.14, this.floorY + 0.037, eye.z - 0.6 + k * 0.034), M.rubber);
    }
    for (const sx of [-1, 1]) {
      const g = new THREE.Group();
      g.position.set(sx * 0.14, this.floorY + 0.14, eye.z - 0.72);
      // a cast pedal with treads, a toe plate for the brake on its hinge, side cheeks, and the arm it hangs on
      const P: [THREE.BufferGeometry, Mat][] = [[roundBox(0.1, 0.11, 0.014, 0.005, 2).translate(0, -0.045, 0), 'metal'], [roundBox(0.1, 0.09, 0.012, 0.005, 2).rotateX(0.16).translate(0, 0.06, 0.006), 'metal'], [new THREE.CylinderGeometry(0.006, 0.006, 0.108, 10).rotateZ(Math.PI / 2).translate(0, 0.012, 0.001), 'dark']];
      for (let k = 0; k < 9; k++) P.push([new THREE.BoxGeometry(0.084, 0.005, 0.004).translate(0, -0.088 + k * 0.011 + (k > 5 ? 0.038 : 0), k > 5 ? 0.012 : 0.008), 'rubber']);
      for (const a of [-1, 1]) P.push([roundBox(0.006, 0.2, 0.034, 0.002, 1).translate(a * 0.053, 0, 0.008), 'dark']);
      P.push([new THREE.CylinderGeometry(0.011, 0.011, 0.24, 10).translate(0, 0.02, -0.03), 'metal']);
      this.addParts(g, P, M, new THREE.Matrix4().makeRotationX(-0.5));
      this.root.add(g);
      this.pedals.push(g);
    }
  }

private buildSeat(M: ReturnType<Cockpit['makeMaterials']>): void {
    const eye = this.eye, L = this.layout, kind = L.seatKind, panY = eye.y - 0.8, V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), put = this.putter(M);
    // (how far the back leans: the head rest stands close behind the helmet, so a strongly reclined seat's hips come forward)
    const lean = Math.min(L.seatRecline ?? 0.14, 0.26), zb = eye.z + 0.44 - 0.72 * Math.tan(lean);
    const onBack = (g: THREE.BufferGeometry, x: number, y: number, z: number) => g.translate(x, y, z).rotateX(lean).translate(0, panY, zb), B = (x: number, y: number, z: number) => V(x, y, z).applyAxisAngle(V(1, 0, 0), lean).add(V(0, panY, zb));
    // the bucket: pan, sides with their rolled edges, front lip
    put(roundBox(0.46, 0.07, 0.46, 0.015, 2).translate(0, panY - 0.045, eye.z + 0.26), 'seat');
    for (const s of [-1, 1]) {
      put(roundBox(0.022, 0.19, 0.42, 0.008, 2).translate(s * 0.238, panY + 0.02, eye.z + 0.3), 'seat');
      put(new THREE.CylinderGeometry(0.008, 0.008, 0.4, 8).rotateX(Math.PI / 2).translate(s * 0.238, panY + 0.114, eye.z + 0.3), 'seat');
      for (let k = 0; k < 6; k++) put(new THREE.SphereGeometry(0.0034, 6, 4).translate(s * 0.226, panY + 0.085, eye.z + 0.14 + k * 0.06), 'metal');
    }
    // cushions: quilted pads with piping round them
    const pad = (w: number, h: number, d: number) => roundBox(w, h, d, Math.min(d * 0.45, 0.018), 3);
    for (const s of [-1, 1]) this.addStatic(pad(0.195, 0.38, 0.05).rotateX(Math.PI / 2).translate(s * 0.1, panY + 0.012, eye.z + 0.25), M.cushion);
    this.addStatic(onBack(roundBox(0.46, 0.8, 0.07, 0.02, 2), 0, 0.4, 0.06), M.seat);
    for (let k = 0; k < 4; k++) { this.addStatic(onBack(pad(0.36, 0.145, 0.05), 0, 0.12 + k * 0.15, 0.012), M.cushion); put(onBack(new THREE.CylinderGeometry(0.0035, 0.0035, 0.35, 7).rotateZ(Math.PI / 2), 0, 0.195 + k * 0.15, -0.004), 'dark'); }
    for (const s of [-1, 1]) {
      put(onBack(roundBox(0.045, 0.6, 0.075, 0.018, 2), s * 0.2, 0.36, 0.01), 'dark');
      // the guide rails behind, with their rollers and the catapult's tube
      put(onBack(roundBox(0.03, 1.02, 0.045, 0.004, 1), s * 0.2, 0.5, 0.12), 'metal');
      put(onBack(new THREE.CylinderGeometry(0.02, 0.02, 0.95, 12), s * 0.13, 0.5, 0.13), 'metal');
      for (const y of [0.25, 0.55, 0.85]) put(onBack(new THREE.CylinderGeometry(0.016, 0.016, 0.012, 12).rotateZ(Math.PI / 2), s * 0.223, y, 0.12), 'dark');
      // shoulder straps out of their reel to the shoulders
      put(strap([B(s * 0.055, 0.74, 0.02), B(s * 0.07, 0.69, -0.03), V(s * 0.085, eye.y - 0.19, eye.z + 0.27)], 0.042, V(1, 0, 0)), 'strap');
    }
    put(onBack(roundBox(0.18, 0.05, 0.05, 0.012, 2), 0, 0.735, 0.03), 'metal');
    // the head of the seat
    const hz = eye.z + 0.29, hy = eye.y + 0.02, head = (g: THREE.BufferGeometry, m: Mat, x = 0, y = 0, z = 0) => put(g.translate(x, hy + y, hz + z), m);
    head(pad(0.2, 0.18, 0.05), 'pad');
    head(new THREE.CylinderGeometry(0.0028, 0.0028, 0.17, 6).rotateZ(Math.PI / 2), 'dark', 0, 0, -0.026);
    for (const s of [-1, 1]) head(pad(0.045, 0.17, 0.045).rotateY(s * 0.55), 'pad', s * 0.115, 0, -0.008);
    if (kind === 'k36') {
      // the K-36D: a wide head rest with its ears, the two stabilising booms above, arm guards at the sides
      head(roundBox(0.36, 0.25, 0.13, 0.025, 3), 'seat', 0, 0.01, 0.085);
      for (const s of [-1, 1]) {
        head(roundBox(0.035, 0.22, 0.17, 0.014, 3).rotateY(-s * 0.16), 'seat', s * 0.178, 0.01, 0.045);
        head(new THREE.CylinderGeometry(0.031, 0.031, 0.5, 18).rotateX(-0.1), 'metal', s * 0.135, 0.1, 0.19);
        head(new THREE.CylinderGeometry(0.034, 0.034, 0.035, 18).rotateX(-0.1), 'dark', s * 0.135, 0.33, 0.166);
        head(new THREE.ConeGeometry(0.03, 0.04, 18).rotateX(-0.1), 'red', s * 0.135, 0.37, 0.162);
        put(roundBox(0.014, 0.16, 0.24, 0.006, 2).translate(s * 0.262, panY + 0.2, eye.z + 0.33), 'seat');
        put(new THREE.CylinderGeometry(0.006, 0.006, 0.26, 8).rotateX(Math.PI / 2).translate(s * 0.262, panY + 0.285, eye.z + 0.33), 'red');
      }
      head(roundBox(0.22, 0.07, 0.1, 0.02, 2), 'seat', 0, 0.165, 0.08);
      head(new THREE.BoxGeometry(0.11, 0.022, 0.002), 'white', 0, 0.165, 0.029);
      head(new THREE.BoxGeometry(0.1, 0.005, 0.001), 'red', 0, 0.165, 0.0275);
    } else if (kind === 'mk16' || kind === 'sju17') {
      // the Martin-Bakers: the parachute's box across the head, a gas tube each side with its banded cap, the drogue's hatch
      head(roundBox(0.33, 0.2, 0.15, 0.03, 3), 'strap', 0, 0.045, 0.1);
      head(strap([V(0, -0.055, 0.02), V(0, 0.05, 0.018), V(0, 0.148, 0.05), V(0, 0.15, 0.15)], 0.03, V(1, 0, 0)), 'dark', 0.125, 0.0, 0);
      head(strap([V(0, -0.055, 0.02), V(0, 0.05, 0.018), V(0, 0.148, 0.05), V(0, 0.15, 0.15)], 0.03, V(1, 0, 0)), 'dark', -0.125, 0.0, 0);
      head(new THREE.BoxGeometry(0.07, 0.03, 0.002), 'white', 0, 0.118, 0.024);
      for (const s of [-1, 1]) {
        head(new THREE.CylinderGeometry(0.029, 0.029, 0.56, 18).rotateX(0.1), 'dark', s * 0.196, -0.06, 0.11);
        head(new THREE.CylinderGeometry(0.0325, 0.0325, 0.03, 18), 'metal', s * 0.196, 0.215, 0.138);
        head(new THREE.SphereGeometry(0.029, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), 'metal', s * 0.196, 0.228, 0.138);
        head(new THREE.CylinderGeometry(0.0298, 0.0298, 0.02, 18).rotateX(0.1), 'stripe', s * 0.196, 0.15, 0.131);
        if (kind === 'sju17') head(new THREE.ConeGeometry(0.014, 0.05, 4), 'yellow', s * 0.13, 0.175, 0.1);
      }
      head(new THREE.CylinderGeometry(0.045, 0.045, 0.24, 18).rotateZ(Math.PI / 2), 'seat', 0, 0.15, 0.17);
    } else if (kind === 'aces') {
      // ACES II: the soft parachute pack behind the head, a pitot on each side of it, the drogue's tube, a yellow-striped safety label
      head(roundBox(0.3, 0.21, 0.16, 0.035, 3), 'seat', 0, 0.035, 0.105);
      head(roundBox(0.27, 0.07, 0.15, 0.028, 3), 'strap', 0, 0.15, 0.11);
      for (const x of [-0.08, 0.08]) head(strap([V(0, 0.1, 0.022), V(0, 0.186, 0.06), V(0, 0.186, 0.16)], 0.026, V(1, 0, 0)), 'dark', x);
      for (const s of [-1, 1]) {
        head(roundBox(0.045, 0.16, 0.1, 0.01, 2), 'dark', s * 0.178, 0.03, 0.11);
        head(new THREE.CylinderGeometry(0.0085, 0.011, 0.19, 10), 'metal', s * 0.178, 0.19, 0.1);
        head(new THREE.CylinderGeometry(0.0062, 0.0085, 0.06, 10).rotateX(-Math.PI / 2), 'metal', s * 0.178, 0.285, 0.075);
      }
      head(new THREE.BoxGeometry(0.1, 0.03, 0.002), 'stripe', 0, 0.118, 0.024);
    } else if (kind === 'sr1') {
      // the SR-1: a hard head rest with its scissor-like separation reel above, the big parachute pack is the back's upper half
      head(roundBox(0.26, 0.23, 0.11, 0.02, 3), 'seat', 0, 0.02, 0.08);
      head(new THREE.CylinderGeometry(0.034, 0.034, 0.2, 18).rotateZ(Math.PI / 2), 'metal', 0, 0.16, 0.1);
      for (const s of [-1, 1]) { head(new THREE.CylinderGeometry(0.041, 0.041, 0.012, 18).rotateZ(Math.PI / 2), 'dark', s * 0.1, 0.16, 0.1); head(roundBox(0.02, 0.34, 0.09, 0.006, 1), 'metal', s * 0.155, -0.02, 0.11); }
      head(new THREE.BoxGeometry(0.1, 0.025, 0.002), 'stripe', 0, 0.116, 0.024);
    } else {
      // the X-15's: a broad rest with wings that hold the helmet, the folding fins and booms beside it
      head(roundBox(0.32, 0.27, 0.12, 0.02, 3), 'seat', 0, 0.02, 0.085);
      for (const s of [-1, 1]) { head(roundBox(0.03, 0.22, 0.16, 0.012, 2).rotateY(-s * 0.25), 'seat', s * 0.17, 0.02, 0.03); head(new THREE.CylinderGeometry(0.022, 0.022, 0.5, 14).rotateX(0.1), 'metal', s * 0.21, -0.03, 0.13); }
      head(new THREE.BoxGeometry(0.11, 0.03, 0.002), 'stripe', 0, 0.12, 0.024);
    }
    // firing handles
    if (kind === 'aces') {
      for (const s of [-1, 1]) {
        put(tube([V(s * 0.257, panY + 0.02, eye.z + 0.28), V(s * 0.262, panY + 0.115, eye.z + 0.25), V(s * 0.262, panY + 0.125, eye.z + 0.15), V(s * 0.257, panY + 0.03, eye.z + 0.125)], 0.0105, 10), 'stripe');
        put(roundBox(0.02, 0.06, 0.2, 0.005, 1).translate(s * 0.25, panY + 0.01, eye.z + 0.2), 'dark');
      }
      put(roundBox(0.01, 0.014, 0.075, 0.003, 1).rotateX(0.35).translate(-0.262, panY + 0.13, eye.z + 0.36), 'red');
    } else if (kind === 'x15') {
      for (const s of [-1, 1]) {
        put(roundBox(0.06, 0.035, 0.32, 0.012, 2).translate(s * 0.27, panY + 0.17, eye.z + 0.12), 'rubber');
        put(new THREE.CylinderGeometry(0.016, 0.014, 0.09, 12).translate(s * 0.27, panY + 0.22, eye.z - 0.02), 'stripe');
      }
    } else {
      const m: Mat | 'ru' = kind === 'k36' ? 'ru' : 'stripe', bar = (g: THREE.BufferGeometry) => this.addStatic(g, m === 'ru' ? M.stripeRu : M.stripe), o = V(0, panY + 0.02, eye.z + 0.04);
      const ring = (pts: [number, number, number][], r: number) => bar(tube(pts.map(([x, y, z]) => o.clone().add(V(x, y, z))), r, 10));
      if (kind === 'k36') for (const s of [-1, 1]) ring([[s * 0.012, 0, 0.01], [s * 0.014, 0.05, -0.012], [s * 0.04, 0.085, -0.022], [s * 0.064, 0.05, -0.012], [s * 0.062, 0, 0.01]], 0.0095);
      else if (kind === 'sr1') ring([[-0.045, 0, 0], [-0.052, 0.045, -0.01], [0, 0.075, -0.02], [0.052, 0.045, -0.01], [0.045, 0, 0]], 0.0075);
      else ring([[-0.024, 0, 0.01], [-0.038, 0.05, -0.01], [-0.03, 0.09, -0.022], [0.03, 0.09, -0.022], [0.038, 0.05, -0.01], [0.024, 0, 0.01]], 0.0098);
      put(roundBox(0.15, 0.03, 0.035, 0.008, 2).translate(o.x, o.y - 0.008, o.z + 0.008), 'dark');
    }
  }

  private buildPilot(M: ReturnType<Cockpit['makeMaterials']>): void {
    const eye = this.eye;
    const panY = eye.y - 0.8;
    const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), plain = !!this.layout.suit, place = (g: THREE.BufferGeometry, m: THREE.Material) => this.addStatic(g.translate(eye.x, eye.y, eye.z), m);
    place(legs('cockpit', BODY, undefined, plain), M.suit);
    place(trunk('cockpit', BODY), M.suit);
    place(vest('cockpit', BODY), M.vest);
    // what lies on the suit is laid on its real surface (from the eye, as the joints are)
    const leg = legsField(BODY, plain);
    for (const sx of [-1, 1]) {
      const hip = BODY.hip.clone().setX(sx * BODY.hip.x), knee = BODY.knee.clone().setX(sx * BODY.knee.x), ankle = BODY.ankle.clone().setX(sx * BODY.ankle.x);
      // the boot, toe up on the pedal, its laces and eyelets
      const B = (g: THREE.BufferGeometry) => g.rotateX(0.35).translate(ankle.x, ankle.y, ankle.z);
      place(B(boot()), M.boot);
      for (let k = 0; k < 7; k++) {
        const y = 0.062 - k * 0.0165 - Math.max(0, k - 4) * -0.006, z = -0.036 - Math.max(0, k - 2) * 0.0185;
        place(B(tube([V(-0.021, y - 0.002, z + 0.005), V(-0.008, y + 0.003, z - 0.004), V(0.008, y + 0.003, z - 0.004), V(0.021, y - 0.002, z + 0.005)], 0.0021, 5)), M.strap);
      }
      const dirOf = (a: THREE.Vector3, b: THREE.Vector3, ang: number) => { const d = b.clone().sub(a).normalize(), up = V(1, 0, 0).cross(d).normalize(); if (up.y < 0) up.negate(); return V(Math.cos(ang), 0, 0).addScaledVector(up, Math.sin(ang)); };
      const skinAt = (a: THREE.Vector3, b: THREE.Vector3, t: number, ang: number, off: number) => surfaceAt(leg, a.clone().lerp(b, t), dirOf(a, b, ang), off);
      // the garters that the seat pulls the legs in by, each with its ring
      for (const [a, b, t] of [[hip, knee, 0.84], [knee, ankle, 0.7]] as const) { const r = round(a, b, t); place(girdle(leg, r.rays, 0.024, r.axis), M.strap); const q = skinAt(a, b, t, Math.PI / 2, 0.007); place(new THREE.TorusGeometry(0.011, 0.0024, 8, 18).rotateX(0.5).translate(q.x, q.y, q.z), M.metal); }
      if (plain) continue;
      // the anti-g suit's zips, and its lacing down the outer side of thigh and calf
      const zip = (a: THREE.Vector3, b: THREE.Vector3, t0: number, t1: number, ang: number, m: THREE.Material, th: number) => place(tube(Array.from({ length: 9 }, (_, k) => skinAt(a, b, lerp(t0, t1, k / 8), ang, 0.0004)), th, 5, 2), m);
      const out = sx > 0 ? 0.5 : Math.PI - 0.5, inn = sx > 0 ? Math.PI - 0.75 : 0.75;
      zip(hip, knee, 0.3, 0.74, inn, M.metal, 0.0018);
      zip(knee, ankle, 0.16, 0.62, inn, M.metal, 0.0018);
      for (const [a, b, t0, t1, n] of [[hip, knee, 0.28, 0.72, 9], [knee, ankle, 0.18, 0.6, 8]] as const) {
        zip(a, b, t0, t1, out - 0.2, M.dark, 0.0026);
        zip(a, b, t0, t1, out + 0.2, M.dark, 0.0026);
        const st = (t1 - t0) / n;
        for (let k = 0; k < n; k++) for (const e of [1, -1]) place(tube([skinAt(a, b, t0 + k * st, out - 0.19 * e, 0.002), skinAt(a, b, t0 + (k + 0.5) * st, out, 0.0024), skinAt(a, b, t0 + (k + 1) * st, out + 0.19 * e, 0.002)], 0.0011, 4, 2), M.strap);
      }
    }
    // the harness, its buckles and the round lock on the lap
    const H = harness(BODY, plain);
    for (const g of H.webs) place(g, M.strap);
    for (const q of H.chest) for (const g of buckle(0.05, 0.034)) place(g.translate(q.x, q.y, q.z), M.metal);
    H.ends.forEach((e, i) => { const s = i ? 1 : -1; place(strap([e, V(s * 0.212, e.y - 0.035, e.z + 0.03), V(s * 0.226, BODY.pelvis.y - 0.07, e.z + 0.07)], 0.046, V(0, 0.69, 0.72)), M.strap); });
    for (const q of H.hips) for (const g of buckle(0.026, 0.05)) place(g.rotateX(-0.81).translate(q.x, q.y - 0.002, q.z + 0.002), M.dark);
    place(roundBox(0.066, 0.056, 0.014, 0.006, 2).rotateX(-0.81).translate(H.lock.x, H.lock.y, H.lock.z), M.metal);
    place(new THREE.CylinderGeometry(0.021, 0.021, 0.008, 24).rotateX(0.76).translate(H.lock.x, H.lock.y + 0.0065, H.lock.z - 0.0062), M.dark);
    // kneeboard on the right thigh with the theater card
    const kbTex = this.kneeboardTexture();
    const kbMat = new THREE.MeshStandardMaterial({ map: kbTex, roughness: 0.8 });
    this.materials.push(kbMat);
    const kb = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.21), kbMat);
    const hipR = new THREE.Vector3(0.11, panY + 0.09, eye.z + 0.24);
    const kneeR = new THREE.Vector3(0.14, eye.y - 0.64, eye.z - 0.22);
    const mid = hipR.clone().lerp(kneeR, 0.62);
    kb.position.set(mid.x + 0.01, mid.y + (this.layout.lightning ? 0.11 : 0.108), mid.z);
    kb.lookAt(eye);
    kb.rotateZ(0.08);
    this.root.add(kb);
  }

  private kneeboardTexture(): THREE.CanvasTexture {
    const fieldRows = (team: string) =>
      AIRFIELDS.filter((f) => f.team === team).map((f) => {
        const a = Math.round(f.heading / 10) % 36 || 36;
        const b = ((a + 17) % 36) + 1;
        const nm = f.name.replace(/ AB$/, '').replace('HVITØY ', 'HVIT ').slice(0, 12).padEnd(12);
        return `${nm} ${f.icao} ${f.tacan} ${String(a).padStart(2, '0')}/${String(b).padStart(2, '0')} ${Math.round(f.elev / 0.3048)}`;
      });
    const c = document.createElement('canvas');
    c.width = 360;
    c.height = 504;
    const g = c.getContext('2d')!;
    g.fillStyle = '#f2efe4';
    g.fillRect(0, 0, 360, 504);
    g.fillStyle = '#111';
    g.font = 'bold 22px Arial, sans-serif';
    g.fillText('THEATER CARD', 20, 34);
    g.font = '15px monospace';
    const ac = this.v.ac;
    const rows = [
      `A/C  ${ac.spec.shortName}  ${ac.callsign}`,
      `LIM  ${ac.spec.gLimit}G / ${ac.spec.gOverride}G OVRD`,
      `APP  ${ac.spec.approachKts} KT  ROT ${ac.spec.rotateKts} KT`,
      '',
      'FIELD        ICAO TCN RWY  ELEV',
      ...fieldRows('blue'),
      '--- HOSTILE ---',
      ...fieldRows('red'),
      '',
      'BULLSEYE: THEATER CENTRE',
      `THEATER: ${activeMap.name}`,
      'GCI: OVERLORD (ALL BLUE FIELDS)',
      '',
      'G: +4 GREY  +8 TUNNEL  +10.5 LOC',
      '   -2 RED 50%   -5 RED 100%',
    ];
    rows.forEach((r, i) => g.fillText(r, 16, 64 + i * 22));
    g.strokeStyle = '#555';
    g.strokeRect(6, 6, 348, 492);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    this.textures.push(t);
    return t;
  }

  /** the flat rail inside the foot of a one-piece canopy, from its front point to the back */
  private glassRail(can: Section[], mat: THREE.Material): void {
    const N = 48, a = can[1].z, b = can[can.length - 2].z;
    for (const s of [-1, 1]) {
      const rows = Array.from({ length: N + 1 }, (_, i) => {
        const z = lerp(a, b, i / N), sec = sectionAt(can, z), y = sec.y ?? this.sillY, x = sectionHalfWidthAt(sec, y + 0.02);
        // (the glass's foot, up its inside, the flat top, the rounded inner edge and down over the wall's top)
        return [[x + 0.004, y - 0.006], [x - 0.008, y + 0.016], [x - 0.05, y + 0.022], [x - 0.062, y + 0.014], [x - 0.066, y - 0.004], [x - 0.066, y - 0.06]].map(([u, v]) => [s * u, v, z]);
      });
      const pos = rows.flat(2), M = rows[0].length, ix: number[] = [];
      for (let i = 0; i < N; i++) for (let j = 0; j < M - 1; j++) { const p = i * M + j, q = p + M; ix.push(...(s > 0 ? [p, p + 1, q, q, p + 1, q + 1] : [p, q, p + 1, q, q + 1, p + 1])); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
      g.setIndex(ix);
      g.computeVertexNormals();
      this.addStatic(g, mat);
    }
  }

  private buildCanopyFrame(M: ReturnType<Cockpit['makeMaterials']>): void {
    const v = this.v;
    for (const p of v.seatParts) this.addStatic(p.g.clone(), p.m);
    const can = v.canopySections;
    if (!can.length) return;
    const eye = this.eye;
    const archZ = v.windscreenArchZ || eye.z - 0.5, bowless = this.layout.lightning || this.layout.oneGlass;
    if (this.layout.oneGlass) this.glassRail(can, M.frame);
    // windscreen arch: a wide flat frame, two tubes deep
    for (const dz of bowless ? [] : [0, 0.035]) {
      this.addStatic(sectionArch(sectionAt(can, archZ + dz), 0.022, 0.028), M.frame);
    }
    for (const z of v.canopyBows) this.addStatic(sectionArch(sectionAt(can, z), 0.026, 0.03), M.frame);
    // lower canopy frame along each side
    const zEnd = can[can.length - 1].z - 0.3;
    for (const sx of bowless ? [] : [-1, 1]) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 10; i++) {
        const z = lerp(archZ, zEnd, i / 10);
        const s = sectionAt(can, z);
        const [x, y] = sectionPoint(sx > 0 ? 0.08 : Math.PI - 0.08, s);
        pts.push(new THREE.Vector3(x - sx * 0.02, y, z));
      }
      this.addStatic(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 30, 0.018, 6, false), M.frame);
    }
    // the frames' bolts, the hooks that lock the canopy along its sides, grab handles, and the standby compass
    const put = this.putter(M), V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    for (const z of bowless ? [] : [archZ + 0.056, ...v.canopyBows.map((b) => b + 0.025)]) {
      const q = sectionAt(can, z);
      for (let k = 1; k < 24; k++) { const [x, y] = sectionPoint((k / 24) * Math.PI, q), cy = q.y ?? 0, l = Math.hypot(x, y - cy) || 1; put(new THREE.CylinderGeometry(0.0045, 0.0045, 0.006, 6).rotateX(Math.PI / 2).translate(x - (x / l) * 0.033, y - ((y - cy) / l) * 0.033, z), 'metal'); }
    }
    for (const s of bowless ? [] : [-1, 1]) {
      for (let k = 0; k < 5; k++) {
        const z = lerp(archZ + 0.14, zEnd - 0.05, k / 4), [x, y] = sectionPoint(s > 0 ? 0.05 : Math.PI - 0.05, sectionAt(can, z)), X = x - s * 0.046;
        put(roundBox(0.012, 0.05, 0.03, 0.004, 1).translate(X, y - 0.008, z), 'metal');
        put(tube([V3(X - s * 0.004, y + 0.014, z), V3(X - s * 0.014, y + 0.002, z - 0.004), V3(X - s * 0.01, y - 0.02, z - 0.01)], 0.0042, 7), 'dark');
      }
      // (by the windscreen arch, where the pilot pulls up by)
      const q = sectionAt(can, archZ + 0.06), at = (t: number, k: number, z: number) => { const [x, y] = sectionPoint(s > 0 ? t : Math.PI - t, q); return V3(x * k, lerp(q.y ?? 0, y, k), z); };
      put(tube([at(0.3, 0.97, archZ + 0.055), at(0.34, 0.9, archZ + 0.085), at(0.62, 0.9, archZ + 0.085), at(0.66, 0.97, archZ + 0.055)], 0.0075, 9), 'rubber');
    }
    if (['F15EX', 'F16C', 'FA18EF', 'SU35', 'MIG31'].includes(v.ac.type)) {
      // GUESS: just under the arch on the right
      const q = sectionAt(can, archZ + 0.07), [x0, y0] = sectionPoint(0.78, q), c = V3(x0 * 0.87, lerp(q.y ?? 0, y0, 0.87), archZ + 0.085);
      put(roundBox(0.044, 0.04, 0.034, 0.009, 2).translate(c.x, c.y, c.z), 'dark');
      put(new THREE.CylinderGeometry(0.0125, 0.0125, 0.03, 18).rotateZ(Math.PI / 2).translate(c.x, c.y + 0.001, c.z + 0.0085), 'rubber');
      for (let k = -2; k <= 2; k++) put(new THREE.BoxGeometry(0.0014, k ? 0.005 : 0.009, 0.001).translate(c.x + k * 0.006, c.y + 0.001, c.z + 0.0213), 'white');
      put(new THREE.CylinderGeometry(0.004, 0.004, 0.036, 8).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), V3(x0, y0 - (q.y ?? 0), -0.15).normalize())).translate(c.x + x0 * 0.055, c.y + (y0 - (q.y ?? 0)) * 0.055, c.z - 0.012), 'metal');
    }
    // rear-view mirrors on the arch
    const sec = sectionAt(can, archZ + 0.05);
    if (this.layout.rafale) {
      // (the Rafale's are let into it: three long strips following its curve)
      for (const [a, b] of MIRRORS) for (const [g, m] of rafaleMirror(a, b, archZ + 0.075, (t) => sectionPoint(t, sec), sec.y ?? 0, M)) this.addStatic(g, m);
    }
    for (const th of this.layout.rafale || bowless ? [] : [Math.PI / 2, Math.PI / 2 - 0.62, Math.PI / 2 + 0.62]) {
      const [x, y] = sectionPoint(th, sec);
      const cy = sec.y ?? 0;
      const dx = x, dy = y - cy;
      const l = Math.hypot(dx, dy) || 1;
      const pos = new THREE.Vector3(x - (dx / l) * 0.06, y - (dy / l) * 0.06, archZ + 0.06);
      const mir = new THREE.Mesh(new THREE.PlaneGeometry(th === Math.PI / 2 ? 0.1 : 0.07, 0.032), M.mirror);
      mir.position.copy(pos);
      mir.lookAt(eye.x, eye.y + 0.2, eye.z + 0.6);
      this.root.add(mir);
      const back = new THREE.Mesh(new THREE.BoxGeometry(th === Math.PI / 2 ? 0.108 : 0.078, 0.04, 0.012), M.dark);
      back.position.copy(pos);
      back.quaternion.copy(mir.quaternion);
      back.translateZ(-0.008);
      this.root.add(back);
    }
    // faint inner canopy glass for glare and reflections
    const shell = v.seatGlass?.clone() ?? loft(can, 32, 6);
    if (v.seatGlass) {
      const p = shell.getAttribute('position'), uv = new Float32Array(p.count * 2);
      for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getZ(i) / 3; uv[i * 2 + 1] = (p.getY(i) + Math.abs(p.getX(i))) / 1.5; }
      shell.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    }
    if (this.layout.lightning) {
      // (without its underside, that would mirror the sun below the sills)
      const p = shell.getAttribute('position'), ix = shell.index!, keep: number[] = [];
      for (let i = 0; i < ix.count; i += 3) { const t = [0, 1, 2].map((k) => ix.getX(i + k)); if (t.some((j) => p.getY(j) > (sectionAt(can, p.getZ(j)).y ?? 0) + 0.004)) keep.push(...t); }
      shell.setIndex(keep);
    }
    const glass = new THREE.Mesh(shell, M.canopyGlass);
    glass.renderOrder = 20;
    this.root.add(glass);
  }

  // -------------------------------------------------------------------------
  // per frame
  // -------------------------------------------------------------------------

  update(st: CockpitState): void {
    // (a side-stick barely moves: the F-16's senses force, the others travel a few degrees)
    const travel = this.layout.stick === 'side' ? 0.09 : 0.3;
    this.stick.rotation.set(clamp(st.pitch, -1, 1) * travel, 0, -clamp(st.roll, -1, 1) * travel);
    const thr = clamp(st.throttle, 0, 1.1);
    const ang = thr <= 1 ? lerp(0.5, -0.32, thr) : lerp(-0.32, -0.62, (thr - 1) / 0.1);
    for (const t of this.throttles) t.rotation.x = ang;
    this.poseArms();
    this.pedals.forEach((p, i) => (p.position.z = this.eye.z - 0.72 + (i === 0 ? -1 : 1) * clamp(st.yaw, -1, 1) * 0.035));
    const baseQ = this.panelQuat.clone().multiply(_q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), st.gearHandleDown ? 0.45 : -0.45));
    this.gearLever.quaternion.copy(baseQ);
    const transit = st.gearPos > 0.02 && st.gearPos < 0.98;
    if (this.gearRed) this.gearRed.mat.emissiveIntensity = transit ? 2.5 : 0;
    for (const gl of this.gearGreens) gl.mat.emissiveIntensity = st.gearPos > 0.98 ? 2.2 : 0;
    const set = (name: string, on: boolean, level = 1.6) => {
      const l = this.lamps[name];
      if (l) l.mat.emissiveIntensity = on ? level : 0;
    };
    set('lock', st.lock);
    set('shoot', st.shoot && st.blink);
    set('caution', st.masterCaution);
    set('fireL', st.fireL && st.blink, 2.2);
    set('fireR', st.fireR && st.blink, 2.2);
  }

  /** Give each display screen its avionics texture. */
  setScreenTextures(textures: (THREE.Texture | null)[]): void {
    this.slots.forEach((s, i) => {
      const mat = s.screen.material as THREE.MeshBasicMaterial;
      mat.map = textures[i] ?? null;
      mat.color.set(textures[i] ? 0xffffff : 0x050505);
      mat.needsUpdate = true;
    });
  }

  dispose(): void {
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.geometry.dispose();
    });
    for (const m of this.materials) m.dispose();
    for (const t of this.textures) t.dispose();
  }
}
