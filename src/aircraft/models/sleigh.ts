import * as THREE from 'three';
import { mergeGeometries, mergeVertices, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface Sleigh {
  /** whole sleigh; origin = centre of the sleigh body at runner level height 0 = underside of the runners; nose/front toward -z, +y up, +x right */
  group: THREE.Group;
  /** where the reindeer team's traces attach: front centre of the sleigh (local to group) */
  hitch: THREE.Vector3;
  /** where the pilot's eyes sit: the seat, slightly above the seat cushion (local to group) */
  seatEye: THREE.Vector3;
  /** runner skid contact points (local, for ground collision / placing on the ground): at least 4 */
  groundPoints: THREE.Vector3[];
  /** the glowing lanterns / lights as materials, so effects can pulse them */
  lightMaterials: THREE.MeshStandardMaterial[];
  /** local position where the sack of presents sits, for decorative gift drops */
  giftDropPos: THREE.Vector3;
  /** gentle idle motion: lantern flicker, a slight rock of the sack, bells; time in seconds, speed in m/s */
  update(time: number, speed: number): void;
  dispose(): void;
}

type P2 = [number, number];

export function createSleigh(): Sleigh {
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  const texs = new Set<THREE.Texture>();
  const G = <T extends THREE.BufferGeometry>(g: T): T => { geos.add(g); return g; };
  const M = <T extends THREE.Material>(m: T): T => { mats.add(m); return m; };

  // ---------- materials ----------
  const red = M(new THREE.MeshPhysicalMaterial({
    color: 0x8f0d14, roughness: 0.3, metalness: 0.05, clearcoat: 0.8, clearcoatRoughness: 0.15,
  }));
  const gold = M(new THREE.MeshStandardMaterial({ color: 0xd4a017, metalness: 1.0, roughness: 0.25 }));
  const steel = M(new THREE.MeshStandardMaterial({ color: 0xbfc4cc, metalness: 0.9, roughness: 0.3 }));
  const leather = M(new THREE.MeshStandardMaterial({ color: 0x3a2214, roughness: 0.6, metalness: 0.0 }));
  const velvet = M(new THREE.MeshStandardMaterial({ color: 0x4a0a12, roughness: 0.85, metalness: 0.0 }));
  const burlap = M(new THREE.MeshStandardMaterial({ color: 0xa98354, roughness: 0.92, metalness: 0.0 }));
  const ropeMat = M(new THREE.MeshStandardMaterial({ color: 0x6b1a1a, roughness: 0.7 }));
  const mkLamp = () => M(new THREE.MeshStandardMaterial({
    color: 0xffd48a, emissive: 0xff9a2e, emissiveIntensity: 1.8, roughness: 0.3, transparent: true, opacity: 0.95,
  }));
  const lampL = mkLamp();
  const lampR = mkLamp();

  // optional small canvas detail on the sack (browser only)
  if (typeof document !== 'undefined') {
    try {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const g = c.getContext('2d');
      if (g) {
        g.fillStyle = '#a98354'; g.fillRect(0, 0, 128, 128);
        for (let i = 0; i < 128; i += 4) {
          g.fillStyle = i % 8 ? 'rgba(80,50,20,0.18)' : 'rgba(255,230,180,0.14)';
          g.fillRect(i, 0, 2, 128); g.fillRect(0, i, 128, 2);
        }
        const t = new THREE.CanvasTexture(c);
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(4, 4);
        t.colorSpace = THREE.SRGBColorSpace;
        texs.add(t);
        burlap.map = t;
        burlap.color.set(0xffffff);
      }
    } catch { /* no canvas */ }
  }

  // ---------- helpers ----------
  /** smooth the flat normals of an extrusion but keep real creases */
  const crease = (g: THREE.BufferGeometry) => toCreasedNormals(g, 0.7);

  /** thin band polygon around a (z,y) centre line */
  const bandShape = (pts: P2[], th: (t: number) => number) => {
    const L: THREE.Vector2[] = [], R: THREE.Vector2[] = [];
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
      let tx = b[0] - a[0], ty = b[1] - a[1];
      const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
      const h = th(i / (n - 1)) / 2;
      L.push(new THREE.Vector2(pts[i][0] - ty * h, pts[i][1] + tx * h));
      R.push(new THREE.Vector2(pts[i][0] + ty * h, pts[i][1] - tx * h));
    }
    const s = new THREE.Shape();
    s.moveTo(L[0].x, L[0].y);
    for (let i = 1; i < n; i++) s.lineTo(L[i].x, L[i].y);
    for (let i = n - 1; i >= 0; i--) s.lineTo(R[i].x, R[i].y);
    s.closePath();
    return s;
  };

  /** extrude a (u=z, v=y) shape across x (width), centred on xc */
  const extrudeX = (shape: THREE.Shape, width: number, bevel: number, xc: number, cs = 24, bs = 4) => {
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: width, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: bs, curveSegments: cs,
    });
    g.rotateY(-Math.PI / 2);
    g.computeBoundingBox();
    const bb = g.boundingBox!;
    g.translate(xc - (bb.min.x + bb.max.x) / 2, 0, 0);
    return G(crease(g));
  };

  const spline = (pts: P2[], n: number): P2[] =>
    new THREE.SplineCurve(pts.map(p => new THREE.Vector2(p[0], p[1]))).getPoints(n).map(v => [v.x, v.y] as P2);

  /** tube along a (z,y) path at constant x */
  const tubeZY = (pts: P2[], x: number, r: number, seg = 64, rad = 8, closedEnds = true) => {
    const c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(x, p[1], p[0])), false, 'centripetal');
    void closedEnds;
    return G(new THREE.TubeGeometry(c, Math.round(seg * 0.75), r, Math.min(rad, 8), false));
  };

  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, name: string, parent: THREE.Object3D) => {
    const o = new THREE.Mesh(g, m); o.name = name; parent.add(o); return o;
  };

  const group = new THREE.Group();
  group.name = 'sleigh';

  // ---------- runners ----------
  const runnerPts: P2[] = [
    [3.7, 0.34], [3.3, 0.17], [2.4, 0.12], [0.5, 0.12], [-1.5, 0.12], [-2.5, 0.15],
    [-3.1, 0.38], [-3.52, 0.85], [-3.58, 1.38], [-3.3, 1.75], [-3.0, 1.7],
  ];
  const RUN_R = 0.12, RUN_SEG = 96, RUN_RAD = 14;
  const runnerGeo = (() => {
    const c = new THREE.CatmullRomCurve3(runnerPts.map(p => new THREE.Vector3(0, p[1], p[0])), false, 'centripetal');
    const g = new THREE.TubeGeometry(c, RUN_SEG, RUN_R, RUN_RAD, false);
    // taper the tail and the curled tip
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i <= RUN_SEG; i++) {
      const t = i / RUN_SEG;
      const f = t < 0.12 ? 0.55 + 0.45 * (t / 0.12) : t > 0.88 ? 1 - 0.55 * ((t - 0.88) / 0.12) : 1;
      const cp = c.getPointAt(t);
      for (let j = 0; j <= RUN_RAD; j++) {
        const k = i * (RUN_RAD + 1) + j;
        pos.setXYZ(k, (pos.getX(k) - cp.x) * f * 1.15 + cp.x, (pos.getY(k) - cp.y) * f + cp.y, (pos.getZ(k) - cp.z) * f + cp.z);
      }
    }
    g.computeVertexNormals();
    return G(g);
  })();
  const RUNX = 1.85;
  for (const s of [-1, 1]) {
    const r = mesh(runnerGeo, steel, s < 0 ? 'runnerL' : 'runnerR', group);
    r.position.x = s * RUNX;
  }
  // gold tip caps
  const capGeo = G(new THREE.SphereGeometry(0.15, 20, 14));
  for (const s of [-1, 1]) {
    const c = mesh(capGeo, gold, 'runnerTip', group);
    c.position.set(s * RUNX, 1.7, -3.0);
  }

  // ---------- struts ----------
  const strutZ = [-2.6, -1.3, 0, 1.3, 2.6];
  const strutGeoms = strutZ.map(z => {
    const c = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(0, 0.15, z), new THREE.Vector3(0.15, 0.65, z), new THREE.Vector3(-0.85, 0.95, z));
    return G(new THREE.TubeGeometry(c, 20, 0.075, 12, false));
  });
  for (const s of [-1, 1]) {
    strutGeoms.forEach((g, i) => {
      const m = mesh(g, gold, 'strut', group);
      m.scale.x = s; m.position.x = s * RUNX;
      m.name = `strut${s < 0 ? 'L' : 'R'}${i}`;
    });
  }

  // ---------- hull ----------
  const hull = new THREE.Shape();
  hull.moveTo(3.3, 1.2);
  hull.bezierCurveTo(3.3, 0.9, 3.1, 0.82, 2.7, 0.82);
  hull.lineTo(-1.9, 0.82);
  hull.bezierCurveTo(-2.9, 0.82, -3.45, 1.15, -3.52, 1.9);
  hull.lineTo(-3.5, 2.1);
  hull.lineTo(-2.4, 2.1);
  hull.bezierCurveTo(-1.0, 2.0, 1.0, 2.05, 2.8, 2.1);
  hull.bezierCurveTo(3.3, 2.2, 3.45, 2.5, 3.4, 2.7);
  hull.bezierCurveTo(3.45, 2.2, 3.38, 1.6, 3.3, 1.2);
  const hullGeo = extrudeX(hull, 2.2, 0.1, 0, 32);
  mesh(hullGeo, red, 'body', group);

  // front splash board / dashboard that sweeps up and curls over
  const dashPts = spline([
    [-2.3, 2.0], [-3.0, 2.15], [-3.45, 2.7], [-3.55, 3.3], [-3.35, 3.8], [-2.95, 3.95], [-2.6, 3.75], [-2.7, 3.45], [-2.95, 3.4],
  ], 80);
  const dashGeo = extrudeX(bandShape(dashPts, t => 0.26 - 0.12 * t), 2.2, 0.05, 0, 16);
  mesh(dashGeo, red, 'dashboard', group);
  const dashRailGeo = tubeZY(dashPts, 0, 0.08, 80, 10);
  for (const s of [-1, 1]) {
    mesh(dashRailGeo, gold, 'dashRail', group).position.x = s * 1.17;
  }
  const finialGeo = G(new THREE.SphereGeometry(0.17, 16, 12));
  for (const s of [-1, 1]) {
    mesh(finialGeo, gold, 'finial', group).position.set(s * 1.17, 3.4, -2.95);
  }
  // gold bar across the top of the dashboard curl
  {
    const c = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.17, 3.95, -2.95), new THREE.Vector3(0, 4.0, -2.95), new THREE.Vector3(1.17, 3.95, -2.95)]);
    // (kept low: this is the cap along the curl crest)
    mesh(G(new THREE.TubeGeometry(c, 24, 0.07, 10, false)), gold, 'dashCap', group).position.z = -0.0;
  }

  // gold moulding along the hull sides
  const moulding = tubeZY(spline([[3.3, 1.05], [2, 0.98], [0, 0.95], [-2, 0.98], [-3.0, 1.25], [-3.5, 1.85]], 60), 0, 0.055, 80, 10);
  const topRail = tubeZY(spline([[3.0, 2.38], [2.0, 2.3], [0, 2.26], [-2.0, 2.3], [-2.9, 2.28]], 40), 0, 0.07, 64, 12);
  for (const s of [-1, 1]) {
    mesh(moulding, gold, 'moulding', group).position.x = s * 1.2;
    mesh(topRail, gold, 'rail', group).position.x = s * 1.17;
  }
  // rear corner posts with finials
  const postGeo = G(new THREE.CylinderGeometry(0.06, 0.08, 0.7, 14));
  for (const s of [-1, 1]) {
    mesh(postGeo, gold, 'railPost', group).position.set(s * 1.17, 2.5, 3.05);
    mesh(finialGeo, gold, 'finial', group).position.set(s * 1.17, 2.92, 3.05);
  }

  // carved scroll panels (relief): spiral bands with tails
  const scrollPts = (dir: number, z0: number, y0: number): P2[] => {
    const pts: P2[] = [[-1.15, -0.32], [-0.95, -0.1], [-0.78, 0.04]];
    for (let i = 1; i <= 26; i++) {
      const t = i / 26;
      const a = Math.PI + t * Math.PI * 3.4;
      const r = 0.52 * (1 - t) + 0.06;
      pts.push([r * Math.cos(a), r * Math.sin(a)]);
    }
    return spline(pts.map(p => [p[0] * dir + z0, p[1] + y0] as P2), 60);
  };
  const scrollSpecs: [number, number, number][] = [[1, 2.05, 1.5], [-1, 0.35, 1.5], [1, -1.2, 1.5]];
  const scrollGeos = scrollSpecs.map(([d, z, y]) =>
    extrudeX(bandShape(scrollPts(d, z, y), t => 0.15 * (1 - 0.65 * t) + 0.04), 0.06, 0.025, 0, 12, 1));
  for (const s of [-1, 1]) {
    scrollGeos.forEach((g, i) => {
      mesh(g, gold, 'scroll', group).position.x = s * 1.22;
      void i;
    });
  }
  // raised oval cartouche on the hull side
  const cart = new THREE.Shape();
  cart.absellipse(0, 0, 0.55, 0.22, 0, Math.PI * 2, false, 0);
  void cart;

  // footwell carpet
  const carpet = new THREE.Shape();
  carpet.moveTo(-3.0, 2.05); carpet.lineTo(-1.0, 2.05); carpet.lineTo(-1.0, 2.14); carpet.lineTo(-3.0, 2.14); carpet.closePath();
  mesh(extrudeX(carpet, 1.9, 0.03, 0, 4), velvet, 'floor', group);

  // rear footboard
  {
    const s = new THREE.Shape();
    s.moveTo(3.15, 0.62); s.lineTo(3.7, 0.62); s.lineTo(3.7, 0.82); s.lineTo(3.15, 0.82); s.closePath();
    mesh(extrudeX(s, 1.7, 0.06, 0, 4), leather, 'footboard', group);
    const braceGeo = G(new THREE.CylinderGeometry(0.05, 0.05, 0.55, 10));
    for (const sx of [-1, 1]) {
      const b = mesh(braceGeo, gold, 'footboardBrace', group);
      b.rotation.x = Math.PI / 2; b.position.set(sx * 0.8, 0.72, 3.4);
    }
  }

  // ---------- seat ----------
  const rounded = (w: number, d: number, r: number) => {
    const s = new THREE.Shape();
    const x = -w / 2, y = -d / 2;
    s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
    s.lineTo(x + w, y + d - r); s.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
    s.lineTo(x + r, y + d); s.quadraticCurveTo(x, y + d, x, y + d - r);
    s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
    return s;
  };
  const seatGeo = (() => {
    const g = new THREE.ExtrudeGeometry(rounded(2.0, 1.6, 0.3), {
      depth: 0.3, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.12, bevelSegments: 5, curveSegments: 12,
    });
    g.rotateX(-Math.PI / 2);
    return G(crease(g));
  })();
  const seatY = 2.1, seatZ = -0.15;
  mesh(seatGeo, leather, 'seat', group).position.set(0, seatY + 0.12, seatZ);
  const seatTop = seatY + 0.12 + 0.3 + 0.12;

  const backPts = spline([[0.55, 2.35], [0.7, 2.9], [0.95, 3.5], [1.1, 3.8]], 40);
  const backGeo = extrudeX(bandShape(backPts, () => 0.5), 2.0, 0.12, 0, 16);
  mesh(backGeo, leather, 'backrest', group);
  const backRail = tubeZY(backPts.slice(-12), 0, 0.07, 24, 10);
  for (const s of [-1, 1]) mesh(backRail, gold, 'backRail', group).position.x = s * 1.08;
  {
    const c = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.08, 3.85, 1.1), new THREE.Vector3(0, 3.95, 1.1), new THREE.Vector3(1.08, 3.85, 1.1)]);
    mesh(G(new THREE.TubeGeometry(c, 24, 0.07, 10, false)), gold, 'backCap', group);
  }
  // tufting buttons
  const btnGeo = G(new THREE.SphereGeometry(0.06, 12, 8));
  const frontZAt = (y: number) => {
    let best = backPts[0];
    for (const p of backPts) if (Math.abs(p[1] - y) < Math.abs(best[1] - y)) best = p;
    return best[0] - 0.27;
  };
  [3.0, 3.35, 3.65].forEach((y, row) => {
    for (let i = 0; i < 4; i++) {
      const x = -0.75 + i * 0.5 + (row % 2 ? 0.25 : 0);
      if (Math.abs(x) > 0.95) continue;
      mesh(btnGeo, gold, 'button', group).position.set(x, y, frontZAt(y) + 0.02);
    }
  });
  for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
    mesh(btnGeo, gold, 'button', group).position.set(-0.7 + i * 0.47, seatTop - 0.005, seatZ - 0.3 + j * 0.55);
  }

  // ---------- lantern posts ----------
  const lampGlassProfile = [
    new THREE.Vector2(0.001, 0.0), new THREE.Vector2(0.22, 0.0), new THREE.Vector2(0.3, 0.08),
    new THREE.Vector2(0.32, 0.3), new THREE.Vector2(0.28, 0.6), new THREE.Vector2(0.001, 0.62),
  ];
  const lampGlassGeo = G(new THREE.LatheGeometry(lampGlassProfile, 24));
  const lampCapGeo = G(new THREE.LatheGeometry([
    new THREE.Vector2(0.001, 0.0), new THREE.Vector2(0.34, 0.0), new THREE.Vector2(0.36, 0.05),
    new THREE.Vector2(0.2, 0.2), new THREE.Vector2(0.08, 0.3), new THREE.Vector2(0.1, 0.4), new THREE.Vector2(0.001, 0.5),
  ], 24));
  const lampBaseGeo = G(new THREE.LatheGeometry([
    new THREE.Vector2(0.001, 0.0), new THREE.Vector2(0.14, 0.0), new THREE.Vector2(0.3, 0.08), new THREE.Vector2(0.34, 0.14), new THREE.Vector2(0.001, 0.14),
  ], 24));
  const lampMats = [lampL, lampR];
  [-1, 1].forEach((s, idx) => {
    const x = s * 1.17, z = -2.0;
    const c = new THREE.CatmullRomCurve3([
      new THREE.Vector3(x, 2.05, z), new THREE.Vector3(x * 1.06, 2.9, z), new THREE.Vector3(x * 1.1, 3.6, z - 0.02), new THREE.Vector3(x, 4.2, z)]);
    mesh(G(new THREE.TubeGeometry(c, 40, 0.065, 12, false)), gold, 'lanternPost', group);
    mesh(finialGeo, gold, 'postBase', group).position.set(x, 2.15, z);
    const lg = new THREE.Group(); lg.position.set(x, 4.2, z); lg.name = 'lanternAssembly';
    mesh(lampBaseGeo, gold, 'lanternBase', lg);
    mesh(lampGlassGeo, lampMats[idx], 'lantern', lg).position.y = 0.12;
    mesh(lampCapGeo, gold, 'lanternCap', lg).position.y = 0.74;
    const ring = mesh(G(new THREE.TorusGeometry(0.1, 0.025, 8, 16)), gold, 'lanternRing', lg);
    ring.position.y = 1.26; ring.rotation.x = Math.PI / 2;
    group.add(lg);
  });

  // ---------- bells ----------
  const bellGeo = G(new THREE.LatheGeometry([
    new THREE.Vector2(0.001, 0.0), new THREE.Vector2(0.03, 0.0), new THREE.Vector2(0.06, 0.06), new THREE.Vector2(0.09, 0.15),
    new THREE.Vector2(0.15, 0.2), new THREE.Vector2(0.17, 0.22), new THREE.Vector2(0.001, 0.22),
  ], 16));
  const bells: THREE.Group[] = [];
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
    const pv = new THREE.Group();
    pv.position.set(s * 1.3, 2.3, -2.7 + i * 0.35);
    const strap = mesh(G(new THREE.CylinderGeometry(0.02, 0.02, 0.3, 6)), leather, 'bellStrap', pv);
    strap.position.y = -0.15;
    const b = mesh(bellGeo, gold, 'bell', pv); b.position.y = -0.52;
    b.rotation.x = Math.PI; b.position.y = -0.3;
    mesh(btnGeo, steel, 'bellClapper', pv).position.y = -0.55;
    group.add(pv); bells.push(pv);
  }

  // ---------- sack of presents ----------
  const sackPivot = new THREE.Group();
  sackPivot.name = 'cargo';
  sackPivot.position.set(0, 2.1, 2.45);
  group.add(sackPivot);
  const sackGeo = (() => {
    let g: THREE.BufferGeometry = new THREE.SphereGeometry(1, 40, 32);
    g.deleteAttribute('uv');
    g = mergeVertices(g, 1e-4);
    const p = g.attributes.position as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const lump = 1 + 0.07 * Math.sin(v.x * 5 + 1.3) * Math.cos(v.y * 4 + 0.4) + 0.05 * Math.sin(v.z * 7 + v.x * 3) + 0.04 * Math.cos(v.y * 9 + v.z * 2);
      let y = v.y;
      let k = lump;
      if (y < 0) { y *= 0.7; k *= 1 + 0.12 * -v.y; }
      if (v.y > 0.55) k *= 1 - 0.5 * Math.pow((v.y - 0.55) / 0.45, 2);
      p.setXYZ(i, v.x * k, y * k, v.z * k);
    }
    g.computeVertexNormals();
    return G(g);
  })();
  const sack = mesh(sackGeo, burlap, 'sack', sackPivot);
  sack.scale.set(1.25, 1.3, 1.2);
  sack.position.y = 1.15;
  const neckGeo = G(new THREE.LatheGeometry([
    new THREE.Vector2(0.5, 0.0), new THREE.Vector2(0.42, 0.25), new THREE.Vector2(0.26, 0.5), new THREE.Vector2(0.2, 0.62),
    new THREE.Vector2(0.3, 0.8), new THREE.Vector2(0.5, 1.0), new THREE.Vector2(0.58, 1.1), new THREE.Vector2(0.5, 1.1),
    new THREE.Vector2(0.38, 0.95), new THREE.Vector2(0.18, 0.7), new THREE.Vector2(0.001, 0.6),
  ], 28));
  const neck = mesh(neckGeo, burlap, 'sackNeck', sackPivot);
  neck.position.y = 2.1;
  const tie = mesh(G(new THREE.TorusGeometry(0.22, 0.05, 10, 24)), ropeMat, 'sackTie', sackPivot);
  tie.position.y = 2.1 + 0.62; tie.rotation.x = Math.PI / 2;
  const bowL = G(new THREE.TorusGeometry(0.14, 0.04, 8, 16));
  for (const s of [-1, 1]) {
    const lp = mesh(bowL, ropeMat, 'sackBow', sackPivot);
    lp.position.set(s * 0.17, 2.1 + 0.62, 0.2); lp.scale.set(1.3, 0.8, 0.6); lp.rotation.z = s * 0.6;
  }

  // ---------- gift boxes ----------
  const boxGeo = G(new THREE.BoxGeometry(1, 1, 1, 1, 1, 1));
  const loopGeo = G(new THREE.TorusGeometry(0.1, 0.03, 6, 12));
  const knotGeo = G(new THREE.SphereGeometry(0.05, 12, 8));
  const dotGeo = G(new THREE.SphereGeometry(1, 8, 6));
  const palette: [number, number][] = [
    [0x1f6b3a, 0xe8c547], [0x2a4fa8, 0xf2f2f2], [0xf2f2f2, 0xc81e2d], [0xe0b020, 0x2a7a3a],
    [0x7a2d9a, 0xf0d060], [0x0e7c86, 0xff8a3d], [0xc2185b, 0xf5f5f5], [0xe8e0d0, 0x1f6b3a],
  ];
  const giftMats = palette.map(([a, b]) => ({
    box: M(new THREE.MeshStandardMaterial({ color: a, roughness: 0.55, metalness: 0.05 })),
    rib: M(new THREE.MeshStandardMaterial({ color: b, roughness: 0.4, metalness: 0.2 })),
  }));
  const gifts: [number, number, number, number, number, number, number, number, number][] = [
    // x, y0, z, w, h, d, ry, rz, colour
    [-1.35, 2.1, 1.05, 0.8, 0.7, 0.8, 0.3, 0, 0],
    [1.35, 2.1, 1.2, 0.75, 0.9, 0.7, -0.4, 0, 1],
    [-1.35, 2.1, 2.5, 0.9, 0.6, 0.8, 0.2, 0, 2],
    [1.35, 2.1, 2.7, 0.8, 0.8, 0.8, 0.5, 0, 3],
    [-1.4, 2.8, 1.1, 0.5, 0.45, 0.5, 0.8, 0, 4],
    [1.35, 3.0, 1.2, 0.55, 0.5, 0.5, -0.2, 0, 5],
    [-0.8, 2.1, 3.2, 0.7, 0.5, 0.6, 0.1, 0, 6],
    [0.85, 2.1, 3.2, 0.6, 0.7, 0.6, -0.5, 0, 7],
    [0.85, 3.85, 1.85, 0.5, 0.45, 0.45, 0.3, 0.45, 2],
    [-0.8, 4.05, 2.0, 0.45, 0.4, 0.45, -0.4, -0.5, 0],
  ];
  gifts.forEach(([x, y0, z, w, h, d, ry, rz, ci], gi) => {
    const gg = new THREE.Group();
    gg.name = `gift${gi}`;
    gg.position.set(x, y0 + h / 2, z);
    gg.rotation.set(0, ry, rz);
    const cm = giftMats[ci];
    mesh(boxGeo, cm.box, 'giftBox', gg).scale.set(w, h, d);
    const r1 = mesh(boxGeo, cm.rib, 'giftRibbon', gg); r1.scale.set(w * 1.02, h * 1.02, d * 0.16);
    const r2 = mesh(boxGeo, cm.rib, 'giftRibbon', gg); r2.scale.set(w * 0.16, h * 1.02, d * 1.02);
    const bs = Math.min(w, d) * 2.2;
    const top = new THREE.Group(); top.position.y = h / 2 + 0.02; top.scale.setScalar(bs); gg.add(top);
    for (const s of [-1, 1]) {
      const l = mesh(loopGeo, cm.rib, 'giftBow', top);
      l.position.set(s * 0.1, 0.05, 0); l.rotation.set(0.9, 0, s * 0.5); l.scale.set(1, 1.2, 0.7);
    }
    mesh(knotGeo, cm.rib, 'giftBow', top).position.y = 0.03;
    // wrapping patterns made of geometry: diagonal-free stripes / polka dots
    if (gi % 3 === 1) {
      for (let k = -1; k <= 1; k += 2) for (const off of [0.28, 0.4]) {
        const st = mesh(boxGeo, cm.rib, 'giftStripe', gg);
        st.scale.set(w * 1.01, h * 0.05, d * 1.01); st.position.y = k * h * off;
      }
    } else if (gi % 3 === 2) {
      for (let a = 0; a < 7; a++) {
        const th = a * 0.9, rr = 0.3 + (a % 3) * 0.05;
        const dot = mesh(dotGeo, cm.rib, 'giftDot', gg);
        dot.scale.set(0.05, 0.012, 0.05);
        dot.position.set(Math.cos(th) * w * rr, h / 2 + 0.003, Math.sin(th) * d * rr);
      }
    }
    sackPivot.attach(gg);
  });


  // =====================================================================
  //  DETAIL PASS: trim, hardware, cockpit, lights, decorations, cargo
  // =====================================================================
  type V3 = [number, number, number];
  const anim: Record<string, any> = {};
  const flag = <T extends THREE.Object3D>(o: T): T => { o.userData.anim = true; return o; };
  const cache = new Map<string, THREE.BufferGeometry>();
  const gc = (k: string, f: () => THREE.BufferGeometry) => {
    let g = cache.get(k);
    if (!g) { g = G(f()); cache.set(k, g); }
    return g;
  };
  const uSph = () => gc('sph', () => new THREE.SphereGeometry(1, 9, 6));
  const uSphLo = () => gc('sphlo', () => new THREE.SphereGeometry(1, 6, 4));
  const uCyl = () => gc('cyl', () => new THREE.CylinderGeometry(1, 1, 1, 16, 1));
  const uCylLo = () => gc('cyllo', () => new THREE.CylinderGeometry(1, 1, 1, 8, 1));
  const uCone = () => gc('cone', () => new THREE.ConeGeometry(1, 1, 8, 1));
  const uTor = (r: number, t: number, ts = 8, rs = 20) => gc(`tor${r}_${t}_${ts}_${rs}`, () => new THREE.TorusGeometry(r, t, Math.max(4, ts - 2), Math.max(8, Math.round(rs * 0.7))));
  const P = (g: THREE.BufferGeometry, m: THREE.Material, name: string, parent: THREE.Object3D,
    pos: V3 = [0, 0, 0], sc: V3 | number = 1, rot: V3 = [0, 0, 0]) => {
    const o = mesh(g, m, name, parent);
    o.position.set(pos[0], pos[1], pos[2]);
    if (typeof sc === 'number') o.scale.setScalar(sc); else o.scale.set(sc[0], sc[1], sc[2]);
    o.rotation.set(rot[0], rot[1], rot[2]);
    return o;
  };
  const rod = (a: THREE.Vector3, b: THREE.Vector3, r: number, m: THREE.Material, name: string, parent: THREE.Object3D) => {
    const o = mesh(uCylLo(), m, name, parent);
    const d = b.clone().sub(a);
    o.scale.set(r, d.length(), r);
    o.position.copy(a).addScaledVector(d, 0.5);
    o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    return o;
  };
  const matS = (color: number, rough = 0.6, metal = 0, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
    M(new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra }));
  const emis = (color: number, em: number, inten: number) =>
    M(new THREE.MeshStandardMaterial({ color, emissive: em, emissiveIntensity: inten, roughness: 0.35 }));
  const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const rnd = (i: number) => { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

  const brass = matS(0xb5882b, 0.3, 1.0);
  const darkRed = M(new THREE.MeshPhysicalMaterial({ color: 0x4d070c, roughness: 0.4, clearcoat: 0.5 }));
  const snow = matS(0xf4f8ff, 0.95, 0.0);
  const ice = M(new THREE.MeshPhysicalMaterial({ color: 0xcfeaff, roughness: 0.1, transparent: true, opacity: 0.7, clearcoat: 1.0 }));
  const holly = matS(0x1f5a2a, 0.55);
  const ivy = matS(0x3f7a3a, 0.6);
  const berry = matS(0xc0121a, 0.3);
  const white = matS(0xf1ece2, 0.5);
  const cream = matS(0xeadfc4, 0.8);
  const fur = matS(0xf2ece0, 1.0);
  const darkMetal = matS(0x24262a, 0.4, 0.8);
  const ribbonRed = M(new THREE.MeshPhysicalMaterial({ color: 0xc8102e, roughness: 0.35, sheen: 1, sheenColor: new THREE.Color(0xff6a6a) }));
  const glassOrn = (c: number) => M(new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.05, metalness: 0.3, clearcoat: 1.0, clearcoatRoughness: 0.03 }));
  const wood = matS(0x5a3a1e, 0.7);
  if (typeof document !== 'undefined') {
    try {
      const c = document.createElement('canvas'); c.width = 256; c.height = 64;
      const g = c.getContext('2d');
      if (g) {
        for (let i = 0; i < 64; i++) {
          const l = 28 + Math.floor(rnd(i) * 14);
          g.fillStyle = `hsl(28,45%,${l}%)`; g.fillRect(0, i, 256, 1);
          g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(Math.floor(rnd(i + 9) * 256), i, 40 + rnd(i + 3) * 60, 1);
        }
        const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; texs.add(t);
        wood.map = t; wood.color.set(0xffffff);
      }
    } catch { /* ignore */ }
  }

  // ---------- gold pinstripes, studs, brass band, snow, icicles ----------
  for (const s of [-1, 1]) {
    for (const y of [1.12, 1.93]) {
      mesh(tubeZY([[3.1, y], [0.3, y], [-2.5, y]], 0, 0.017, 40, 6), gold, 'pinstripe', group).position.x = s * 1.206;
    }
    // studs along the rim
    for (let z = -2.4; z <= 3.05; z += 0.2) P(uSphLo(), gold, 'stud', group, [s * 1.205, 2.03, z], 0.036);
    // riveted brass band along the lower edge
    P(boxGeo, brass, 'brassBand', group, [s * 1.222, 0.97, 0.45], [0.05, 0.14, 5.4]);
    for (let z = -2.1; z <= 3.0; z += 0.3) P(uSphLo(), gold, 'rivet', group, [s * 1.255, 0.97, z], 0.03);
    // snow on the top rail
    for (let i = 0; i < 20; i++) {
      const z = -2.7 + i * 0.29 + rnd(i) * 0.1;
      P(uSphLo(), snow, 'snow', group, [s * 1.17, 2.355 + (z > 2.0 ? 0.04 : 0), z], [0.1 + rnd(i + 2) * 0.05, 0.045, 0.14 + rnd(i + 5) * 0.06]);
    }
    // snow on the runner tops
    for (let z = -2.4; z <= 3.2; z += 0.37) P(uSphLo(), snow, 'snow', group, [s * RUNX, 0.245, z], [0.1, 0.04, 0.2 + rnd(z * 10) * 0.08]);
    // snow on the dashboard crest
    P(uSphLo(), snow, 'snow', group, [s * 0.9, 3.97, -2.95], [0.3, 0.05, 0.14]);
    P(uSphLo(), snow, 'snow', group, [s * 0.3, 4.03, -2.95], [0.3, 0.05, 0.14]);
    // icicles hanging under the rim
    for (let i = 0; i < 17; i++) {
      const z = -2.4 + i * 0.33 + rnd(i + 20) * 0.12;
      const h = 0.14 + rnd(i + 40) * 0.22;
      P(uCone(), ice, 'icicle', group, [s * 1.255, 2.07 - h / 2, z], [0.032, h, 0.032], [0, 0, Math.PI]);
    }
  }
  // snow on lantern caps
  for (const s of [-1, 1]) P(uSphLo(), snow, 'snow', group, [s * 1.17, 4.2 + 0.74 + 0.27, -2.0], [0.2, 0.07, 0.2]);

  // ---------- swan-neck curl on the rear corners ----------
  for (const s of [-1, 1]) {
    const pts: P2[] = [[3.3, 2.45], [3.6, 2.7], [3.72, 3.15], [3.58, 3.5], [3.3, 3.58]];
    mesh(tubeZY(pts, 0, 0.06, 40, 10), gold, 'swanNeck', group).position.x = s * 1.17;
    P(uSph(), gold, 'swanHead', group, [s * 1.17, 3.58, 3.24], [0.1, 0.1, 0.13]);
    P(uCone(), brass, 'swanBeak', group, [s * 1.17, 3.55, 3.08], [0.045, 0.2, 0.045], [-Math.PI / 2, 0, 0]);
    P(uSphLo(), darkMetal, 'swanEye', group, [s * 1.255, 3.62, 3.26], 0.02);
  }

  // darker inner lining behind the dashboard
  const offsetPts = (pts: P2[], d: number): P2[] => pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    let tz = b[0] - a[0], ty = b[1] - a[1]; const l = Math.hypot(tz, ty) || 1; tz /= l; ty /= l;
    return [p[0] + ty * d, p[1] - tz * d] as P2;
  });
  mesh(extrudeX(bandShape(offsetPts(dashPts.slice(6, 48), 0.17), () => 0.05), 2.0, 0.02, 0, 12, 1), darkRed, 'dashLining', group);

  // nameplate on the dashboard front
  {
    const plate = new THREE.Mesh(G(new THREE.ExtrudeGeometry(rounded(0.9, 0.34, 0.08), {
      depth: 0.025, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 2, curveSegments: 8 })), gold);
    plate.name = 'nameplate';
    plate.position.set(0, 2.7, -3.63);
    group.add(plate);
    plate.lookAt(0, 2.45, -4.6);
    const pg = new THREE.Group(); pg.position.copy(plate.position); pg.quaternion.copy(plate.quaternion); group.add(pg);
    for (const dy of [-0.07, 0.07]) {
      P(uCylLo(), brass, 'nameplateLine', pg, [0, dy, 0.04], [0.012, 0.6, 0.012], [0, 0, Math.PI / 2]);
    }
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) P(uSphLo(), brass, 'nameplateRivet', pg, [sx * 0.4, sy * 0.13, 0.045], 0.022);
    P(uSph(), brass, 'nameplateGem', pg, [0, 0, 0.05], [0.045, 0.045, 0.02]);
  }

  // ---------- reliefs between the scrolls: snowflakes, stars, candy canes ----------
  const starShape = (n: number, ro: number, ri: number) => {
    const s = new THREE.Shape();
    for (let i = 0; i < n * 2; i++) {
      const a = (i / (n * 2)) * Math.PI * 2 + Math.PI / 2, r = i % 2 ? ri : ro;
      if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r); else s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    s.closePath(); return s;
  };
  const starGeo = G(crease(new THREE.ExtrudeGeometry(starShape(5, 0.2, 0.09), { depth: 0.04, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.012, bevelSegments: 2 })));
  const candyMats = [matS(0xd01c28, 0.35), matS(0xf6f2ea, 0.35)];
  const candyPath = (len: number) => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 8; i++) pts.push(v3(0, (i / 8) * len, 0));
    for (let i = 1; i <= 10; i++) { const a = (i / 10) * Math.PI; pts.push(v3(0.14 * (1 - Math.cos(a)), len + 0.14 * Math.sin(a), 0)); }
    return pts;
  };
  const candyGeos = (() => {
    const pts = candyPath(0.7), out: THREE.BufferGeometry[] = [];
    for (let i = 0; i + 3 < pts.length; i += 2) out.push(G(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.slice(i, i + 4)), 4, 0.032, 8, false)));
    return out;
  })();
  const addCandyCane = (parent: THREE.Object3D, pos: V3, rot: V3, sc = 1) => {
    const g = new THREE.Group(); g.position.set(...pos); g.rotation.set(...rot); g.scale.setScalar(sc); parent.add(g);
    candyGeos.forEach((cg, i) => mesh(cg, candyMats[i % 2], 'candyCane', g));
    return g;
  };
  for (const s of [-1, 1]) {
    const rel = new THREE.Group(); rel.position.x = s * 1.26; group.add(rel);
    rel.rotation.y = 0;
    // snowflake at z=1.2
    for (let k = 0; k < 3; k++) {
      const sp = P(boxGeo, gold, 'snowflake', rel, [0, 1.46, 1.2], [0.03, 0.46, 0.03], [k * Math.PI / 3, 0, 0]);
      void sp;
    }
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      P(boxGeo, gold, 'snowflake', rel, [0, 1.46 + Math.cos(a) * 0.14, 1.2 + Math.sin(a) * 0.14], [0.025, 0.03, 0.12], [a, 0, 0]);
      P(uSphLo(), gold, 'snowflake', rel, [0, 1.46 + Math.cos(a) * 0.23, 1.2 + Math.sin(a) * 0.23], 0.028);
    }
    // star at z=-2.25
    const st = mesh(starGeo, gold, 'star', rel);
    st.rotation.y = Math.PI / 2; st.position.set(0, 1.46, -2.25);
    // candy canes pair at z=-0.42
    const cc = addCandyCane(rel, [0.02, 1.0, -0.42], [0, Math.PI / 2, 0], 0.9);
    cc.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2;
    // little stars near the top of the panel
    for (const z of [2.8, -1.7]) {
      const m = mesh(starGeo, brass, 'star', rel); m.rotation.y = Math.PI / 2; m.position.set(0, 1.62, z); m.scale.setScalar(0.55);
    }
  }

  // ---------- holly garland painted on the side panels ----------
  const leafGeo = uSphLo();
  for (const s of [-1, 1]) {
    for (let i = 0; i < 39; i++) {
      const z = -2.0 + i * 0.13;
      const y = 1.1 + 0.07 * Math.sin(z * 5.2);
      const side = i % 2 ? 1 : -1;
      P(leafGeo, holly, 'paintedHolly', group, [s * 1.215, y + side * 0.06, z], [0.012, 0.045, 0.1], [0.8 * side + rnd(i) * 0.3, 0, 0]);
      if (i % 5 === 2) for (let b = 0; b < 3; b++) P(uSphLo(), berry, 'paintedBerry', group, [s * 1.22, y - 0.01 + (b % 2) * 0.03, z + (b - 1) * 0.035], 0.02);
    }
  }

  // ---------- underside planks, cross braces, hardware ----------
  mesh(boxGeo, wood, 'underside', group).scale.set(2.0, 0.07, 5.0);
  group.children[group.children.length - 1].position.set(0, 0.8, 0.45);
  for (const z of [-2.6, -1.3, 0, 1.3, 2.6]) {
    const r = rod(v3(-1.84, 0.43, z), v3(1.84, 0.43, z), 0.035, steel, 'crossBrace', group); void r;
  }
  for (const [za, zb] of [[-2.6, 0], [0, 2.6]]) {
    rod(v3(-1.84, 0.43, za), v3(1.84, 0.43, zb), 0.025, steel, 'xBrace', group);
    rod(v3(1.84, 0.43, za), v3(-1.84, 0.43, zb), 0.025, steel, 'xBrace', group);
  }
  // collars, bolts on struts and runners
  for (const s of [-1, 1]) {
    strutZ.forEach(z => {
      const c = new THREE.QuadraticBezierCurve3(v3(s * RUNX, 0.15, z), v3(s * (RUNX - 0.15), 0.65, z), v3(s * (RUNX - 0.85), 0.95, z));
      for (const t of [0.28, 0.62]) {
        const p = c.getPoint(t), tg = c.getTangent(t);
        const tor = mesh(uTor(0.085, 0.024, 8, 16), brass, 'strutCollar', group);
        tor.position.copy(p); tor.quaternion.setFromUnitVectors(v3(0, 0, 1), tg);
      }
      for (const t of [0.0, 1.0]) { const p = c.getPoint(t); P(uSphLo(), gold, 'strutBolt', group, [p.x, p.y, p.z], 0.065); }
      P(uTor(0.125, 0.02, 6, 16), brass, 'runnerCollar', group, [s * RUNX, 0.12, z], [1, 0.9, 1]);
    });
  }
  // brass shoes on the runner tips
  const runnerCurve = new THREE.CatmullRomCurve3(runnerPts.map(p => v3(0, p[1], p[0])), false, 'centripetal');
  for (const s of [-1, 1]) {
    for (const [t, len, r] of [[0.965, 0.34, 0.165], [0.03, 0.3, 0.1]] as [number, number, number][]) {
      const p = runnerCurve.getPointAt(t), tg = runnerCurve.getTangentAt(t);
      const o = mesh(uCyl(), brass, 'brassShoe', group);
      o.scale.set(r, len, r); o.position.set(s * RUNX, p.y, p.z); o.quaternion.setFromUnitVectors(v3(0, 1, 0), tg);
      for (const k of [-1, 1]) {
        const ring = mesh(uTor(r + 0.005, 0.02, 6, 18), gold, 'brassShoeRing', group);
        ring.position.copy(o.position).addScaledVector(tg, k * len * 0.45); ring.quaternion.setFromUnitVectors(v3(0, 0, 1), tg);
      }
    }
    // ornamental curled finial on the front tip
    const curl: P2[] = [[-3.05, 1.75], [-3.3, 1.95], [-3.42, 2.25], [-3.3, 2.52], [-3.08, 2.5], [-3.06, 2.3], [-3.18, 2.24]];
    mesh(tubeZY(curl, 0, 0.04, 60, 8), gold, 'runnerCurl', group).position.x = s * RUNX;
    P(uSph(), gold, 'runnerCurlBall', group, [s * RUNX, 2.24, -3.2], 0.06);
  }

  // ---------- yoke bar, hitch ring, anchor bolts, shackles ----------
  rod(v3(-1.12, 1.45, -3.62), v3(1.12, 1.45, -3.62), 0.095, gold, 'yoke', group);
  for (const s of [-1, 1]) P(uSph(), gold, 'yokeCap', group, [s * 1.14, 1.45, -3.62], 0.13);
  P(uTor(0.17, 0.035, 10, 28), gold, 'hitchRing', group, [0, 1.45, -3.68]);
  for (const x of [-0.95, -0.6, 0.6, 0.95]) {
    P(uSphLo(), brass, 'anchorBolt', group, [x, 1.45, -3.68], 0.05);
    const sh = mesh(uTor(0.055, 0.016, 6, 14), steel, 'shackle', group); sh.position.set(x, 1.37, -3.68); sh.rotation.x = Math.PI / 2;
  }
  // rune lines glowing along the runners
  const runeMat = emis(0x7fe8ff, 0x35d0ff, 1.6);
  for (const s of [-1, 1]) for (let i = 0; i < 23; i++) {
    const z = -2.3 + i * 0.245;
    P(boxGeo, runeMat, 'rune', group, [s * RUNX, 0.243, z], [0.05, 0.014, 0.1], [0, i * 0.5, 0]);
    if (i % 3 === 0) P(boxGeo, runeMat, 'rune', group, [s * RUNX, 0.243, z + 0.07], [0.09, 0.014, 0.025], [0, 0.6, 0]);
  }

  // ---------- seat: piping, armrests, fur blanket, footrest ----------
  {
    const loop: THREE.Vector3[] = [];
    const hw = 0.97, hd = 0.76, rr = 0.28;
    const corner = (cx: number, cz: number, a0: number) => { for (let i = 0; i <= 6; i++) { const a = a0 + (i / 6) * Math.PI / 2; loop.push(v3(cx + Math.cos(a) * rr, seatTop - 0.01, cz + Math.sin(a) * rr)); } };
    corner(hw - rr, seatZ + hd - rr, 0); corner(-hw + rr, seatZ + hd - rr, Math.PI / 2);
    corner(-hw + rr, seatZ - hd + rr, Math.PI); corner(hw - rr, seatZ - hd + rr, Math.PI * 1.5);
    const pc = new THREE.CatmullRomCurve3(loop, true, 'catmullrom', 0.2);
    mesh(G(new THREE.TubeGeometry(pc, 120, 0.028, 8, true)), gold, 'seatPiping', group);
    // second piping line: seam under the front lip
    const pc2 = new THREE.CatmullRomCurve3([v3(-0.97, seatTop - 0.2, seatZ - 0.88), v3(0, seatTop - 0.21, seatZ - 0.9), v3(0.97, seatTop - 0.2, seatZ - 0.88)]);
    mesh(G(new THREE.TubeGeometry(pc2, 30, 0.022, 8, false)), brass, 'seatSeam', group);
    // quilting stitches: crossing thin ridges on the cushion
    for (let i = -2; i <= 2; i++) {
      const a = v3(i * 0.38 - 0.35, seatTop + 0.004, seatZ - 0.55), b = v3(i * 0.38 + 0.35, seatTop + 0.004, seatZ + 0.55);
      const c = v3(i * 0.38 + 0.35, seatTop + 0.004, seatZ - 0.55), d = v3(i * 0.38 - 0.35, seatTop + 0.004, seatZ + 0.55);
      const clamp = (v: THREE.Vector3) => v.setX(Math.max(-0.88, Math.min(0.88, v.x)));
      rod(clamp(a), clamp(b), 0.01, brass, 'quilt', group); rod(clamp(c), clamp(d), 0.01, brass, 'quilt', group);
    }
    // backrest piping along the edges
    for (const s of [-1, 1]) {
      mesh(tubeZY(offsetPts(backPts, -0.25), 0, 0.028, 40, 8), gold, 'backPiping', group).position.x = s * 0.99;
    }
    // armrests
    const armGeo = gc('arm', () => new THREE.CapsuleGeometry(0.1, 0.95, 6, 14));
    for (const s of [-1, 1]) {
      P(armGeo, leather, 'armrest', group, [s * 1.03, seatTop + 0.12, seatZ - 0.05], 1, [Math.PI / 2, 0, 0]);
      P(uSph(), gold, 'armrestCap', group, [s * 1.03, seatTop + 0.12, seatZ - 0.64], [0.09, 0.09, 0.05]);
      P(uTor(0.1, 0.02, 8, 18), gold, 'armrestBand', group, [s * 1.03, seatTop + 0.12, seatZ - 0.45]);
      P(uTor(0.1, 0.02, 8, 18), gold, 'armrestBand', group, [s * 1.03, seatTop + 0.12, seatZ + 0.35]);
    }
    // fur-lined footrest
    const fr = (() => {
      const g = new THREE.ExtrudeGeometry(rounded(1.3, 0.6, 0.15), { depth: 0.1, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 4, curveSegments: 10 });
      g.rotateX(-Math.PI / 2); return G(crease(g));
    })();
    const fr2 = (() => {
      const g = new THREE.ExtrudeGeometry(rounded(1.15, 0.46, 0.13), { depth: 0.04, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 4, curveSegments: 10 });
      g.rotateX(-Math.PI / 2); return G(crease(g));
    })();
    P(fr, leather, 'footrest', group, [0, 2.12, -2.35]);
    P(fr2, fur, 'footrestFur', group, [0, 2.26, -2.35]);
    for (const s of [-1, 1]) for (const z of [-2.1, -2.6]) P(uSphLo(), brass, 'footrestStud', group, [s * 0.66, 2.25, z], 0.03);
  }
  // fur throw blanket draped over the bench
  const blanketGeo = (() => {
    const g = new THREE.PlaneGeometry(1.25, 1.35, 24, 22);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) + 0.52, z0 = p.getZ(i) + seatZ - 0.42;
      const dz = Math.max(0, -0.93 - z0);
      const y = seatTop + 0.045 + 0.018 * Math.sin(x * 9 + z0 * 7) - dz * dz * 3.4 - Math.max(0, x - 1.0) * 0.5;
      p.setXYZ(i, x, Math.max(y, seatTop - 0.55), z0 - dz * 0.12);
    }
    g.computeVertexNormals();
    return G(g);
  })();
  const blanket = mesh(blanketGeo, fur, 'furBlanket', group);
  flag(blanket);
  anim.blanketBase = Float32Array.from((blanketGeo.attributes.position as THREE.BufferAttribute).array);
  for (let i = 0; i < 16; i++) {   // fur tassels along the free edge
    const x = -0.12 + i * 0.08;
    P(uSphLo(), fur, 'furTassel', group, [x, seatTop - 0.27, seatZ - 1.17], [0.025, 0.07, 0.025]);
  }

  // ---------- dashboard instruments ----------
  const dashMount = (idx: number, x: number, off: number) => {
    const op = offsetPts(dashPts, off)[idx];
    const g = new THREE.Group();
    const a = dashPts[Math.max(0, idx - 1)], b = dashPts[Math.min(dashPts.length - 1, idx + 1)];
    let tz = b[0] - a[0], ty = b[1] - a[1]; const l = Math.hypot(tz, ty); tz /= l; ty /= l;
    g.position.set(x, op[1], op[0]);
    g.lookAt(x, op[1] - tz, op[0] + ty);   // local +z along the dash normal (toward the cabin)
    group.add(g); return g;
  };
  const dg = 0.185;
  const dialMat = matS(0xf4efe0, 0.5), blackMat = matS(0x111111, 0.5);
  {
    const c = dashMount(24, -0.55, dg);
    P(uCyl(), brass, 'compassBody', c, [0, 0, 0.025], [0.19, 0.05, 0.19], [Math.PI / 2, 0, 0]);
    P(uTor(0.185, 0.025, 8, 28), gold, 'compassBezel', c, [0, 0, 0.055]);
    P(uCyl(), dialMat, 'compassFace', c, [0, 0, 0.052], [0.165, 0.01, 0.165], [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; P(boxGeo, blackMat, 'compassTick', c, [Math.sin(a) * 0.14, Math.cos(a) * 0.14, 0.06], [0.008, i % 3 ? 0.02 : 0.04, 0.004], [0, 0, -a]); }
    P(boxGeo, berry, 'compassN', c, [0, 0.1, 0.062], [0.03, 0.05, 0.004]);
    const needle = new THREE.Group(); needle.position.z = 0.068; c.add(needle);
    P(boxGeo, berry, 'compassNeedle', needle, [0, 0.06, 0], [0.018, 0.12, 0.005]);
    P(boxGeo, steel, 'compassNeedle', needle, [0, -0.06, 0], [0.018, 0.12, 0.005]);
    P(uSphLo(), gold, 'compassPin', needle, [0, 0, 0.004], 0.014);
    flag(needle); anim.needle = needle;
    for (const s of [-1, 1]) P(boxGeo, brass, 'compassMount', c, [s * 0.15, -0.2, -0.0], [0.05, 0.08, 0.06]);
    // little nav-instrument cluster
    const k = dashMount(25, 0.55, dg);
    P(boxGeo, brass, 'cluster', k, [0, 0, 0.03], [0.62, 0.3, 0.06]);
    for (let i = 0; i < 3; i++) {
      const x = -0.2 + i * 0.2;
      P(uCyl(), darkMetal, 'gauge', k, [x, 0, 0.064], [0.075, 0.012, 0.075], [Math.PI / 2, 0, 0]);
      P(uTor(0.078, 0.012, 6, 20), gold, 'gaugeBezel', k, [x, 0, 0.066]);
      const nd = new THREE.Group(); nd.position.set(x, 0, 0.074); k.add(nd);
      P(boxGeo, berry, 'gaugeNeedle', nd, [0, 0.03, 0], [0.008, 0.06, 0.004]);
      flag(nd); (anim.gauges ||= []).push(nd);
    }
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) P(uSphLo(), gold, 'clusterRivet', k, [sx * 0.29, sy * 0.12, 0.065], 0.015);
    // star-map globe in a brass cradle
    const gl = dashMount(15, 0, dg - 0.02);
    P(uCyl(), brass, 'globeBase', gl, [0, 0, 0.03], [0.1, 0.06, 0.1], [Math.PI / 2, 0, 0]);
    P(uTor(0.2, 0.016, 8, 28), gold, 'globeRing', gl, [0, 0, 0.26], 1, [0.3, Math.PI / 2, 0.4]);
    for (const s of [-1, 1]) rod(v3(s * 0.12, 0, 0.04), v3(s * 0.19, 0, 0.22), 0.012, brass, 'globeArm', gl);
    const globeMat = M(new THREE.MeshStandardMaterial({ color: 0x14306a, emissive: 0x2b5fd0, emissiveIntensity: 1.3, roughness: 0.25, metalness: 0.2 }));
    const globe = new THREE.Group(); globe.position.z = 0.26; gl.add(globe);
    P(uSph(), globeMat, 'globe', globe, [0, 0, 0], 0.17);
    const starDot = emis(0xfff2b0, 0xffe58a, 2.0);
    for (let i = 0; i < 22; i++) {
      const th = rnd(i) * Math.PI * 2, ph = Math.acos(2 * rnd(i + 30) - 1);
      P(uSphLo(), starDot, 'globeStar', globe, [Math.sin(ph) * Math.cos(th) * 0.172, Math.cos(ph) * 0.172, Math.sin(ph) * Math.sin(th) * 0.172], 0.012);
    }
    flag(globe); anim.globe = globe; anim.globeMat = globeMat; anim.starDot = starDot;

    // rein hooks with coiled leather reins
    for (const s of [-1, 1]) {
      const h = dashMount(31, s * 0.85, dg);
      const hc = new THREE.CatmullRomCurve3([v3(0, 0, 0), v3(0, 0, 0.12), v3(0, 0.07, 0.19), v3(0, 0.14, 0.14)]);
      mesh(G(new THREE.TubeGeometry(hc, 14, 0.018, 8, false)), brass, 'reinHook', h);
      P(uSphLo(), brass, 'reinHookPlate', h, [0, 0, 0.01], [0.05, 0.05, 0.02]);
      const sway = new THREE.Group(); sway.position.set(0, 0.14, 0.14); h.add(sway); flag(sway);
      const hp: THREE.Vector3[] = [];
      for (let i = 0; i <= 60; i++) { const t = i / 60, a = t * Math.PI * 6; hp.push(v3(Math.cos(a) * 0.08, -t * 0.4 - 0.02, Math.sin(a) * 0.08 + 0.02)); }
      mesh(G(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hp), 90, 0.014, 6, false)), leather, 'reins', sway);
      P(uSphLo(), gold, 'reinRing', sway, [0, -0.44, 0.02], 0.025);
      for (const dx of [-0.02, 0.02]) rod(v3(dx, -0.44, 0.02), v3(dx * 4, -0.62, 0.05), 0.01, leather, 'reinTail', sway);
      (anim.reins ||= []).push(sway);
    }
  }

  // ---------- cocoa, cookies and milk, scrolls ----------
  {
    const mug = new THREE.Group(); mug.position.set(0.82, 2.14, -1.5); group.add(mug);
    P(uCyl(), brass, 'mugHolderBase', mug, [0, 0.015, 0], [0.13, 0.03, 0.13]);
    P(uTor(0.1, 0.018, 8, 20), gold, 'mugHolderRing', mug, [0, 0.1, 0], 1, [Math.PI / 2, 0, 0]);
    for (const a of [0, 2.1, 4.2]) rod(v3(Math.cos(a) * 0.09, 0.03, Math.sin(a) * 0.09), v3(Math.cos(a) * 0.105, 0.1, Math.sin(a) * 0.105), 0.01, brass, 'mugHolderArm', mug);
    P(uCyl(), matS(0xb3202a, 0.3), 'mug', mug, [0, 0.14, 0], [0.085, 0.2, 0.085]);
    P(uCyl(), matS(0x3b1c0e, 0.4), 'cocoa', mug, [0, 0.238, 0], [0.074, 0.006, 0.074]);
    for (let i = 0; i < 4; i++) P(uSphLo(), white, 'marshmallow', mug, [Math.cos(i * 1.6) * 0.035, 0.252, Math.sin(i * 1.6) * 0.035], [0.028, 0.02, 0.028]);
    P(uTor(0.055, 0.013, 6, 14), matS(0xb3202a, 0.3), 'mugHandle', mug, [0.1, 0.14, 0]);
    const steamMat = M(new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.25, roughness: 1, depthWrite: false }));
    for (let i = 0; i < 4; i++) {
      const sm = P(uSph(), steamMat, 'steam', mug, [0, 0.3, 0], 0.03); flag(sm); (anim.steam ||= []).push(sm);
    }
    // cookies + milk
    const pl = new THREE.Group(); pl.position.set(-0.8, 2.14, -1.5); group.add(pl);
    P(uCyl(), white, 'plate', pl, [0, 0.012, 0], [0.21, 0.024, 0.21]);
    P(uTor(0.19, 0.012, 6, 24), gold, 'plateRim', pl, [0, 0.025, 0], 1, [Math.PI / 2, 0, 0]);
    const cookie = matS(0x9a6a33, 0.8), chip = matS(0x2b1608, 0.5);
    [[0.08, 0.03], [-0.07, 0.07], [-0.01, -0.09], [0.04, -0.01]].forEach(([x, z], i) => {
      const y = 0.03 + (i === 3 ? 0.022 : 0);
      P(uCyl(), cookie, 'cookie', pl, [x, y, z], [0.06, 0.02, 0.06]);
      for (let k = 0; k < 4; k++) P(uSphLo(), chip, 'cookieChip', pl, [x + Math.cos(k * 1.7 + i) * 0.03, y + 0.011, z + Math.sin(k * 1.7 + i) * 0.03], 0.009);
    });
    const glassMat = M(new THREE.MeshPhysicalMaterial({ color: 0xdfefff, roughness: 0.05, transparent: true, opacity: 0.35, clearcoat: 1 }));
    P(uCyl(), glassMat, 'milkGlass', pl, [0.27, 0.085, 0.04], [0.05, 0.17, 0.05]);
    P(uCyl(), white, 'milk', pl, [0.27, 0.06, 0.04], [0.043, 0.11, 0.043]);
    // map and list scrolls on the seat
    const paper = matS(0xe9dcb8, 0.85);
    P(uCyl(), paper, 'mapScroll', group, [-0.5, seatTop + 0.075, seatZ + 0.32], [0.07, 0.85, 0.07], [0, 0, Math.PI / 2]);
    for (const s of [-1, 1]) P(uCyl(), wood, 'mapRod', group, [-0.5 + s * 0.44, seatTop + 0.075, seatZ + 0.32], [0.04, 0.06, 0.04], [0, 0, Math.PI / 2]);
    P(uTor(0.076, 0.013, 6, 16), ribbonRed, 'mapRibbon', group, [-0.5, seatTop + 0.075, seatZ + 0.32], 1, [0, Math.PI / 2, 0]);
    P(uCyl(), paper, 'listScroll', group, [-0.28, seatTop + 0.058, seatZ + 0.58], [0.055, 0.62, 0.055], [0, 0.3, Math.PI / 2]);
    P(uTor(0.06, 0.013, 6, 16), ribbonRed, 'listRibbon', group, [-0.28, seatTop + 0.058, seatZ + 0.58], 1, [0, 0.3 + Math.PI / 2, 0]);
    P(boxGeo, ribbonRed, 'listRibbonTail', group, [-0.28, seatTop + 0.03, seatZ + 0.66], [0.02, 0.005, 0.16], [0, 0.4, 0]);
    P(uSphLo(), gold, 'listSeal', group, [-0.28, seatTop + 0.1, seatZ + 0.58], 0.025);
  }

  // ---------- lanterns: candle, flame, frosted panes ----------
  const flameMat = M(new THREE.MeshStandardMaterial({ color: 0xffe9a0, emissive: 0xffb347, emissiveIntensity: 3.2, roughness: 0.3 }));
  lampMats.forEach(m => { m.opacity = 0.55; m.roughness = 0.55; m.depthWrite = false; m.emissiveIntensity = 1.4; });
  const lanterns = group.children.filter(c => c.name === 'lanternAssembly') as THREE.Group[];
  lanterns.forEach((lg, li) => {
    P(uCyl(), cream, 'candle', lg, [0, 0.27, 0], [0.04, 0.3, 0.04]);
    P(uSphLo(), darkMetal, 'wick', lg, [0, 0.43, 0], [0.006, 0.02, 0.006]);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
      P(uCylLo(), gold, 'lanternBar', lg, [Math.cos(a) * 0.3, 0.42, Math.sin(a) * 0.3], [0.014, 0.62, 0.014]);
    }
    P(uTor(0.3, 0.014, 6, 22), gold, 'lanternHoop', lg, [0, 0.36, 0], 1, [Math.PI / 2, 0, 0]);
    const fl = new THREE.Group(); fl.position.set(0, 0.5, 0); lg.add(fl); flag(fl);
    P(uSph(), flameMat, 'flame', fl, [0, 0.07, 0], [0.055, 0.12, 0.055]);
    P(uSphLo(), flameMat, 'flameCore', fl, [0, 0.03, 0], [0.03, 0.06, 0.03]);
    (anim.flames ||= []).push({ g: fl, p: li * 1.9 });
    // red ribbon bow on each post
  });

  // ---------- nav lights ----------
  const navRed = emis(0xff2a2a, 0xff1010, 2.2), navGreen = emis(0x2aff5a, 0x10ff40, 2.2), navWhite = emis(0xffffff, 0xf0f4ff, 2.2);
  for (const [s, m] of [[-1, navRed], [1, navGreen]] as [number, THREE.MeshStandardMaterial][]) {
    P(uCyl(), brass, 'navBase', group, [s * 1.31, 2.3, -2.55], [0.07, 0.05, 0.07]);
    P(uSph(), m, 'navLight', group, [s * 1.31, 2.37, -2.55], 0.085);
    P(uTor(0.085, 0.012, 6, 16), gold, 'navCage', group, [s * 1.31, 2.37, -2.55], 1, [Math.PI / 2, 0, 0]);
    rod(v3(s * 1.2, 2.28, -2.55), v3(s * 1.31, 2.3, -2.55), 0.02, brass, 'navStem', group);
  }
  P(uCyl(), brass, 'navBase', group, [0, 1.5, 3.53], [0.07, 0.05, 0.07], [Math.PI / 2, 0, 0]);
  P(uSph(), navWhite, 'navLight', group, [0, 1.5, 3.6], 0.09);

  // ---------- fairy lights along the rim ----------
  const bulbCols: [number, number][] = [[0xff4040, 0xff1a1a], [0x40ff70, 0x20ff50], [0x4a8bff, 0x2a6aff], [0xffd84a, 0xffb800]];
  const fairyMats = bulbCols.map(([c, e]) => emis(c, e, 1.6));
  const wireMat = matS(0x16301c, 0.6);
  for (const s of [-1, 1]) {
    const wp: THREE.Vector3[] = [];
    const bz: number[] = [];
    for (let z = 3.0, i = 0; z > -2.6; z -= 0.4, i++) {
      wp.push(v3(s * 1.265, 2.24, z));
      wp.push(v3(s * 1.28, 2.14, z - 0.2)); bz.push(z - 0.2);
    }
    wp.push(v3(s * 1.265, 2.24, -2.6));
    mesh(G(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(wp, false, 'catmullrom', 0.3), 100, 0.01, 4, false)), wireMat, 'fairyWire', group);
    bz.forEach((z, i) => {
      P(uCylLo(), brass, 'bulbCap', group, [s * 1.28, 2.115, z], [0.014, 0.03, 0.014]);
      P(uSph(), fairyMats[(i + (s > 0 ? 2 : 0)) % 4], 'fairyBulb', group, [s * 1.28, 2.065, z], [0.032, 0.05, 0.032]);
    });
  }

  // ---------- star on a pole ----------
  const starMat = emis(0xffd54a, 0xffc020, 2.4);
  {
    const sg = new THREE.Group(); sg.position.set(0, 4.98, -2.95); group.add(sg); flag(sg);
    mesh(starGeo, starMat, 'beaconStar', sg).scale.setScalar(1.35);
    sg.children[0].position.z = -0.03;
    P(uSph(), starMat, 'beaconCore', sg, [0, 0, 0], 0.06);
    anim.star = sg;
    rod(v3(0, 4.0, -2.95), v3(0, 4.82, -2.95), 0.028, gold, 'starPole', group);
    P(uCyl(), gold, 'starPoleBase', group, [0, 4.03, -2.95], [0.07, 0.06, 0.07]);
    P(uTor(0.05, 0.012, 6, 14), brass, 'starPoleRing', group, [0, 4.4, -2.95], 1, [Math.PI / 2, 0, 0]);
  }

  // ---------- crossbar between the lantern posts: ornaments + mistletoe ----------
  {
    const bp = [v3(-1.2, 3.72, -2.0), v3(-0.6, 3.66, -2.0), v3(0, 3.64, -2.0), v3(0.6, 3.66, -2.0), v3(1.2, 3.72, -2.0)];
    const bc = new THREE.CatmullRomCurve3(bp);
    mesh(G(new THREE.TubeGeometry(bc, 30, 0.035, 8, false)), gold, 'crossbar', group);
    const ornCols = [0xc8102e, 0x2a5cc8, 0xd4a017, 0x1f8a4a, 0x8a2ac8, 0xc8102e];
    [-1.0, -0.72, 0.72, 1.0].forEach((x, i) => {
      const t = (x + 1.2) / 2.4, p = bc.getPoint(t);
      const pv = new THREE.Group(); pv.position.copy(p); group.add(pv); flag(pv);
      P(uCylLo(), darkMetal, 'ornString', pv, [0, -0.1, 0], [0.004, 0.2, 0.004]);
      P(uCyl(), gold, 'ornCap', pv, [0, -0.215, 0], [0.025, 0.04, 0.025]);
      P(uSph(), glassOrn(ornCols[i]), 'ornament', pv, [0, -0.32, 0], 0.1);
      P(uTor(0.1, 0.004, 4, 24), white, 'ornStripe', pv, [0, -0.32, 0], 1, [Math.PI / 2, 0, 0]);
      (anim.orns ||= []).push({ g: pv, p: i * 1.3 });
    });
    // mistletoe
    const mp = new THREE.Group(); mp.position.set(0, 3.64, -2.0); group.add(mp); flag(mp);
    P(uCylLo(), darkMetal, 'mistleString', mp, [0, -0.06, 0], [0.004, 0.12, 0.004]);
    for (let i = 0; i < 9; i++) {
      const a = i * 0.9;
      P(uSph(), ivy, 'mistleLeaf', mp, [Math.cos(a) * 0.07, -0.14 - (i % 3) * 0.035, Math.sin(a) * 0.07], [0.022, 0.07, 0.014], [0.3, a, Math.cos(a) * 0.8]);
    }
    for (let i = 0; i < 5; i++) P(uSphLo(), white, 'mistleBerry', mp, [Math.cos(i * 1.3) * 0.03, -0.14 - (i % 2) * 0.05, Math.sin(i * 1.3) * 0.03], 0.017);
    P(uTor(0.03, 0.01, 5, 10), ribbonRed, 'mistleRibbon', mp, [0, -0.1, 0], 1, [Math.PI / 2, 0, 0]);
    (anim.orns ||= []).push({ g: mp, p: 4.1 });
  }

  // ---------- ribbon bows ----------
  const makeBow = (parent: THREE.Object3D, pos: V3, sc: number, mat: THREE.Material, tails = true) => {
    const b = new THREE.Group(); b.position.set(...pos); b.scale.setScalar(sc); parent.add(b);
    for (const s of [-1, 1]) {
      P(uTor(0.1, 0.034, 6, 18), mat, 'bowLoop', b, [s * 0.11, 0.04, 0], [1.1, 1.3, 0.65], [0.3, 0, s * 0.45]);
    }
    P(uSph(), mat, 'bowKnot', b, [0, 0.02, 0.0], [0.045, 0.045, 0.04]);
    const tl: THREE.Group[] = [];
    if (tails) for (const s of [-1, 1]) {
      const t = new THREE.Group(); t.position.set(s * 0.02, 0, 0); b.add(t); flag(t); tl.push(t);
      P(boxGeo, mat, 'bowTail', t, [s * 0.04, -0.12, 0.0], [0.06, 0.22, 0.012], [0, 0, s * 0.18]);
    }
    return { g: b, tails: tl };
  };
  for (const s of [-1, 1]) {
    const bw = makeBow(group, [s * 1.275, 3.0, -2.0], 1.0, ribbonRed);
    P(uTor(0.08, 0.02, 6, 16), ribbonRed, 'postRibbon', group, [s * 1.275, 3.0, -2.0], 1, [Math.PI / 2, 0, 0]);
    flag(bw.g); (anim.bows ||= []).push(bw);
  }
  {
    const bw = makeBow(group, [0, 4.02, -2.95], 1.1, ribbonRed); (anim.bows ||= []).push(bw);
  }

  // ---------- holly & ivy garlands along the rails ----------
  for (const s of [-1, 1]) {
    const gp = new THREE.Group(); gp.position.set(s * 1.245, 2.33, 0.0); group.add(gp); flag(gp); (anim.garlands ||= []).push(gp);
    const wp: THREE.Vector3[] = [];
    for (let i = 0; i <= 44; i++) { const z = 3.0 - i * 0.127; wp.push(v3(0, 0.05 * Math.sin(z * 5.4) - 0.015, z)); }
    mesh(G(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(wp), 140, 0.026, 6, false)), matS(0x1b3d20, 0.6), 'garlandVine', gp);
    wp.forEach((p, i) => {
      for (let k = 0; k < 2; k++) {
        const a = rnd(i * 3 + k) * 6.28;
        P(uSphLo(), (i + k) % 3 ? holly : ivy, 'garlandLeaf', gp, [p.x + Math.cos(a) * 0.04, p.y + Math.sin(a) * 0.04, p.z], [0.02, 0.016, 0.075], [Math.sin(a) * 0.8, rnd(i) * 1.2, a]);
      }
      if (i % 4 === 1) for (let b = 0; b < 3; b++) P(uSphLo(), berry, 'garlandBerry', gp, [p.x + (b - 1) * 0.02, p.y - 0.035 - (b === 1 ? 0.02 : 0), p.z + (b % 2) * 0.02], 0.022);
    });
  }

  // ---------- bell strap along each side + a big cluster at the front curl ----------
  const bellG2 = (() => {
    const a = new THREE.LatheGeometry([
      new THREE.Vector2(0.001, 0.0), new THREE.Vector2(0.03, 0.0), new THREE.Vector2(0.065, 0.06), new THREE.Vector2(0.085, 0.14),
      new THREE.Vector2(0.14, 0.2), new THREE.Vector2(0.155, 0.22), new THREE.Vector2(0.001, 0.22)], 14);
    const c = new THREE.SphereGeometry(0.03, 8, 6); c.translate(0, -0.015, 0);
    a.deleteAttribute('uv'); c.deleteAttribute('uv');
    const ai = a.index ? a : a, ci = c;
    void ai;
    const m = mergeGeometries([a, ci], false);
    a.dispose(); c.dispose();
    return G(m ?? bellGeo);
  })();
  const bellMat = matS(0xcc9a2a, 0.22, 1.0);
  anim.bellsA = [] as { g: THREE.Group; p: number }[];
  for (const s of [-1, 1]) {
    const sp: THREE.Vector3[] = [];
    for (let z = 3.05; z >= -2.55; z -= 0.28) { sp.push(v3(s * 1.34, 1.96, z)); sp.push(v3(s * 1.34, 1.915, z - 0.14)); }
    mesh(G(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(sp), 90, 0.022, 5, false)), leather, 'bellStrapSide', group);
    for (let i = 0; i < 9; i++) {
      const z = 3.0 - i * 0.64;
      const pv = new THREE.Group(); pv.position.set(s * 1.34, 1.9, z); group.add(pv); flag(pv);
      P(uCylLo(), leather, 'bellLoop', pv, [0, -0.04, 0], [0.012, 0.08, 0.012]);
      P(bellG2, bellMat, 'sideBell', pv, [0, -0.3, 0], 1, [Math.PI, 0, 0]);
      anim.bellsA.push({ g: pv, p: i * 0.8 + (s > 0 ? 0.5 : 0) });
    }
  }
  anim.cluster = [] as THREE.Group[];
  for (const s of [-1, 1]) {
    const cg = new THREE.Group(); cg.position.set(s * 1.4, 3.48, -2.95); group.add(cg); flag(cg); anim.cluster.push(cg);
    P(uTor(0.06, 0.015, 6, 16), gold, 'clusterRing', cg, [0, 0.04, 0], 1, [Math.PI / 2, 0, 0]);
    makeBow(cg, [0, 0.12, 0], 0.8, ribbonRed, false);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2, r = i === 0 ? 0 : 0.15;
      const sz = i === 0 ? 1.4 : 1.0 - (i % 2) * 0.15;
      P(bellG2, bellMat, 'frontBell', cg, [Math.cos(a) * r, -0.12 - (i % 3) * 0.07 - (i === 0 ? 0.1 : 0), Math.sin(a) * r], sz, [Math.PI, 0, 0]);
    }
  }

  // ---------- sack details: stitching, patches, star patch, drawstring ----------
  const sackAt = (az: number, el: number, out = 1.0) => {
    const dx = Math.sin(az) * Math.cos(el), dy = Math.sin(el), dz = Math.cos(az) * Math.cos(el);
    const lump = 1 + 0.07 * Math.sin(dx * 5 + 1.3) * Math.cos(dy * 4 + 0.4) + 0.05 * Math.sin(dz * 7 + dx * 3) + 0.04 * Math.cos(dy * 9 + dz * 2);
    let y = dy, k = lump;
    if (y < 0) { y *= 0.7; k *= 1 + 0.12 * -dy; }
    if (dy > 0.55) k *= 1 - 0.5 * Math.pow((dy - 0.55) / 0.45, 2);
    k *= out;
    const p = v3(dx * k * 1.25, 1.15 + y * k * 1.3, dz * k * 1.2);
    const n = v3(dx / 1.25, dy / 1.3, dz / 1.2).normalize();
    return { p, n };
  };
  const onSack = (az: number, el: number, out = 1.0) => {
    const { p, n } = sackAt(az, el, out);
    const g = new THREE.Group(); g.position.copy(p); g.lookAt(p.clone().add(n)); sackPivot.add(g); return g;
  };
  const thread = matS(0x3a2614, 0.8);
  const patchSpec: [number, number, number, number, number, number][] = [
    [Math.PI + 0.55, 0.05, 0.4, 0.34, 0x2d5aa0, 0.1], [Math.PI - 0.7, 0.3, 0.3, 0.3, 0x2f7a43, -0.2],
    [Math.PI + 1.45, -0.2, 0.34, 0.3, 0xb3202a, 0.25], [Math.PI - 1.5, -0.1, 0.3, 0.36, 0x7a4a9a, 0.15],
  ];
  patchSpec.forEach(([az, el, w, h, col, rot], pi) => {
    const g = onSack(az, el, 1.0); g.rotateZ(rot);
    P(boxGeo, matS(col, 0.85), 'sackPatch', g, [0, 0, 0.0], [w, h, 0.035]);
    const n = 14;
    for (let i = 0; i < n; i++) {
      const t = i / n, per = 2 * (w + h) * 0.9;
      let sx = 0, sy = 0, rz = 0;
      const d = t * per;
      if (d < w * 0.9) { sx = -w * 0.45 + d; sy = h * 0.45; rz = 0; }
      else if (d < (w + h) * 0.9) { sx = w * 0.45; sy = h * 0.45 - (d - w * 0.9); rz = Math.PI / 2; }
      else if (d < (2 * w + h) * 0.9) { sx = w * 0.45 - (d - (w + h) * 0.9); sy = -h * 0.45; rz = 0; }
      else { sx = -w * 0.45; sy = -h * 0.45 + (d - (2 * w + h) * 0.9); rz = Math.PI / 2; }
      P(boxGeo, thread, 'stitch', g, [sx, sy, 0.02], [0.05, 0.012, 0.012], [0, 0, rz]);
    }
    void pi;
  });
  {
    const g = onSack(Math.PI - 0.05, 0.42, 1.0); g.rotateZ(0.2);
    P(boxGeo, matS(0x1d3d78, 0.85), 'sackStarPatch', g, [0, 0, 0], [0.48, 0.48, 0.03]);
    P(starGeo, M(new THREE.MeshStandardMaterial({ color: 0xe9b722, roughness: 0.4, metalness: 0.5 })), 'sackStar', g, [0, 0, 0.005], 1.0);
  }
  {   // vertical seam with cross stitches
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 14; i++) {
      const el = -0.65 + i * 0.1;
      const { p, n } = sackAt(Math.PI / 2 + 0.45, el, 1.004);
      pts.push(p);
      const st = P(boxGeo, thread, 'seamStitch', sackPivot, [p.x, p.y, p.z], [0.1, 0.014, 0.014]);
      st.lookAt(p.clone().add(n)); st.rotateZ(i % 2 ? 0.7 : -0.7);
    }
    mesh(G(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.011, 5, false)), thread, 'seam', sackPivot);
  }
  for (const [y, r] of [[2.46, 0.36], [2.52, 0.33]] as [number, number][]) P(uTor(r, 0.035, 8, 24), ropeMat, 'drawstring', sackPivot, [0, y, 0], 1, [Math.PI / 2, 0, 0]);
  for (const s of [-1, 1]) {
    const dc = new THREE.CatmullRomCurve3([v3(s * 0.05, 2.7, -0.2), v3(s * 0.2, 2.45, -0.4), v3(s * 0.3, 2.15, -0.5), v3(s * 0.34, 1.95, -0.62)]);
    mesh(G(new THREE.TubeGeometry(dc, 20, 0.02, 6, false)), ropeMat, 'drawstringTail', sackPivot);
    P(uSph(), gold, 'tassel', sackPivot, [s * 0.34, 1.9, -0.62], [0.04, 0.07, 0.04]);
  }

  // ---------- more presents: cylinders, spheres, tubes, bags ----------
  const tagMat = matS(0xf2ead0, 0.8);
  const addTag = (parent: THREE.Object3D, pos: V3, rot = 0.3) => {
    const t = P(boxGeo, tagMat, 'giftTag', parent, pos, [0.14, 0.09, 0.008], [0.2, 0, rot]);
    P(uSphLo(), gold, 'giftTagEye', parent, [pos[0] - 0.05, pos[1] + 0.03, pos[2]], 0.012);
    P(boxGeo, berry, 'giftTagStripe', parent, [pos[0] + 0.02, pos[1] - 0.01, pos[2] + 0.005], [0.07, 0.016, 0.004], [0.2, 0, rot]);
    return t;
  };
  const extra = (kind: string, x: number, y0: number, z: number, a: number, b: number, ry: number, rz: number, ci: number) => {
    const cm = giftMats[ci % giftMats.length];
    const g = new THREE.Group(); g.position.set(x, y0, z); g.rotation.set(0, ry, rz);
    if (kind === 'hat') {    // round hat box: a = radius, b = height
      P(uCyl(), cm.box, 'hatBox', g, [0, b / 2, 0], [a, b, a]);
      P(uCyl(), cm.rib, 'hatLid', g, [0, b + 0.03, 0], [a * 1.05, 0.08, a * 1.05]);
      P(uTor(a, 0.022, 6, 24), cm.rib, 'hatBand', g, [0, b * 0.5, 0], 1, [Math.PI / 2, 0, 0]);
      makeBow(g, [0, b + 0.07, 0], a * 2.2, cm.rib, false);
      addTag(g, [a * 0.7, b + 0.1, a * 0.3]);
    } else if (kind === 'ball') {   // wrapped sphere
      P(uSph(), cm.box, 'ballGift', g, [0, a, 0], a);
      for (const r of [0, Math.PI / 2]) P(uTor(a * 1.005, 0.024, 6, 26), cm.rib, 'ballRibbon', g, [0, a, 0], 1, [0, r, 0]);
      makeBow(g, [0, a * 2 + 0.01, 0], a * 2.6, cm.rib, false);
      for (let i = 0; i < 8; i++) { const ph = i * 2.4; P(uSphLo(), cm.rib, 'ballDot', g, [Math.cos(ph) * a * 0.97 * 0.8, a + a * 0.55 * Math.sin(ph * 0.7), Math.sin(ph) * a * 0.97 * 0.8], 0.02); }
      addTag(g, [a * 0.5, a * 2 + 0.03, a * 0.2]);
    } else if (kind === 'tube') {   // poster tube: a = radius, b = length
      P(uCyl(), cm.box, 'tubeGift', g, [0, b / 2, 0], [a, b, a]);
      for (const y of [0.04, b - 0.04]) P(uCyl(), gold, 'tubeCap', g, [0, y, 0], [a * 1.07, 0.06, a * 1.07]);
      for (let i = 0; i < 5; i++) P(uTor(a * 1.01, 0.012, 5, 18), cm.rib, 'tubeStripe', g, [0, b * (0.2 + i * 0.15), 0], 1, [Math.PI / 2, 0, 0]);
      P(uTor(a * 1.04, 0.02, 6, 18), ribbonRed, 'tubeRibbon', g, [0, b * 0.5, 0], 1, [Math.PI / 2, 0, 0]);
      makeBow(g, [a * 1.0, b * 0.5, 0], 0.7, ribbonRed, false).g.rotation.y = Math.PI / 2;
    } else if (kind === 'bag') {    // gift bag: a = width, b = height
      const bagGeo = gc('bag', () => new THREE.CylinderGeometry(0.72, 1, 1, 4, 1));
      P(bagGeo, cm.box, 'giftBag', g, [0, b / 2, 0], [a, b, a * 0.62], [0, Math.PI / 4, 0]);
      P(uTor(a * 0.22, 0.015, 6, 20), cm.rib, 'bagHandle', g, [0, b + 0.06, 0], [1, 1.1, 1]);
      P(uTor(a * 0.22, 0.015, 6, 20), cm.rib, 'bagHandle', g, [0, b + 0.06, 0.0], [1, 1.1, 1], [0, Math.PI / 2, 0]);
      for (let i = 0; i < 4; i++) P(uSph(), i % 2 ? white : matS(0xd0305a, 0.7), 'tissue', g, [(i - 1.5) * a * 0.14, b + 0.05, 0], [0.05, 0.14 + (i % 2) * 0.05, 0.02], [0, 0, (i - 1.5) * 0.25]);
      addTag(g, [a * 0.3, b * 0.6, a * 0.37]);
    } else {    // plain box with ribbon, bow, tag: a = side, b = height
      P(boxGeo, cm.box, 'giftBox', g, [0, b / 2, 0], [a, b, a]);
      P(boxGeo, cm.rib, 'giftRibbon', g, [0, b / 2, 0], [a * 1.02, b * 1.02, a * 0.16]);
      P(boxGeo, cm.rib, 'giftRibbon', g, [0, b / 2, 0], [a * 0.16, b * 1.02, a * 1.02]);
      makeBow(g, [0, b + 0.01, 0], a * 2.0, cm.rib, false);
      addTag(g, [a * 0.3, b + 0.03, a * 0.22]);
    }
    group.add(g);
    return g;
  };
  const exs = [
    extra('hat', -0.3, 2.1, 1.7, 0.36, 0.42, 0.3, 0, 2),
    extra('ball', -0.78, 2.1, 1.75, 0.3, 0, 0, 0, 1),
    extra('tube', -1.2, 2.1, 3.15, 0.09, 0.95, 0.4, 0.28, 4),
    extra('bag', 0.5, 2.1, 1.75, 0.5, 0.58, -0.3, 0, 5),
    extra('tube', 0.95, 2.1, 3.4, 0.08, 0.8, 0, -0.22, 3),
    extra('box', -0.5, 0.82, 3.45, 0.34, 0.3, 0.4, 0, 6),
    extra('box', 0.45, 0.82, 3.5, 0.3, 0.34, -0.3, 0, 7),
    extra('ball', 0.0, 0.82, 3.35, 0.14, 0, 0, 0, 0),
    extra('box', -0.5, 2.14, -2.85, 0.32, 0.26, 0.6, 0, 1),
    extra('ball', 0.2, 2.14, -2.85, 0.16, 0, 0, 0, 3),
    extra('hat', 0.62, 2.14, -2.65, 0.14, 0.2, 0.2, 0, 6),
    extra('box', -1.35, 3.12, 2.5, 0.38, 0.32, 0.2, 0, 7),
    extra('hat', 1.35, 3.0, 2.7, 0.22, 0.26, 0, 0, 4),
    extra('bag', 1.05, 2.1, 2.1, 0.4, 0.46, 0.5, 0, 2),
  ];
  exs.forEach(g => { if (g.position.z > 1.0 && g.position.y > 1.0) sackPivot.attach(g); });

  // ---------- toys poking out of the sack ----------
  const sackToy = (az: number, el: number, tilt: number, sc: number, embed: number, build: (g: THREE.Group) => void) => {
    const { p, n } = sackAt(az, el);
    const g = new THREE.Group(); build(g);
    const dir = n.clone().multiplyScalar(tilt).add(v3(0, 1, 0).multiplyScalar(1 - tilt)).normalize();
    g.quaternion.setFromUnitVectors(v3(0, 1, 0), dir);
    g.position.copy(p).addScaledVector(n, -embed);
    g.scale.setScalar(sc); sackPivot.add(g); return g;
  };
  const brown = matS(0x8a5a2f, 0.9), tan = matS(0xc9a070, 0.9), black = matS(0x1a1a1a, 0.5), redP = M(new THREE.MeshStandardMaterial({ color: 0xc8202a, roughness: 0.4 }));
  const blueP = matS(0x2a4fa8, 0.45), yellowP = matS(0xe8c020, 0.45), woodL = matS(0xc08a4a, 0.7), woodD = matS(0x6a4020, 0.7);
  // teddy bear
  sackToy(Math.PI + 0.35, 0.78, 0.55, 1.15, 0.12, g => {
    P(uSph(), brown, 'teddyBody', g, [0, 0.2, 0], [0.17, 0.2, 0.14]);
    P(uSph(), tan, 'teddyBelly', g, [0, 0.19, 0.1], [0.1, 0.13, 0.05]);
    P(uSph(), brown, 'teddyHead', g, [0, 0.47, 0.02], 0.125);
    P(uSph(), tan, 'teddySnout', g, [0, 0.44, 0.12], [0.06, 0.045, 0.05]);
    P(uSphLo(), black, 'teddyNose', g, [0, 0.46, 0.165], 0.018);
    for (const s of [-1, 1]) {
      P(uSph(), brown, 'teddyEar', g, [s * 0.1, 0.57, 0.0], 0.05);
      P(uSph(), tan, 'teddyEarIn', g, [s * 0.1, 0.57, 0.035], 0.028);
      P(uSphLo(), black, 'teddyEye', g, [s * 0.05, 0.5, 0.115], 0.014);
      P(uSph(), brown, 'teddyArm', g, [s * 0.2, 0.26, 0.03], [0.055, 0.12, 0.06], [0, 0, s * 0.5]);
      P(uSph(), brown, 'teddyLeg', g, [s * 0.1, 0.05, 0.09], [0.07, 0.07, 0.11]);
      P(uSph(), tan, 'teddyPad', g, [s * 0.1, 0.05, 0.17], [0.04, 0.04, 0.012]);
      P(uCone(), redP, 'teddyBow', g, [s * 0.04, 0.35, 0.1], [0.04, 0.06, 0.03], [0, 0, s * -Math.PI / 2]);
    }
    P(uSphLo(), redP, 'teddyKnot', g, [0, 0.35, 0.1], 0.02);
  });
  // wooden toy train
  sackToy(Math.PI - 0.55, 0.7, 0.7, 1.1, 0.1, g => {
    P(boxGeo, woodD, 'trainBase', g, [0, 0.07, 0], [0.5, 0.05, 0.2]);
    P(uCyl(), redP, 'trainBoiler', g, [0.1, 0.18, 0], [0.085, 0.3, 0.085], [0, 0, Math.PI / 2]);
    P(uCyl(), yellowP, 'trainCab', g, [-0.12, 0.2, 0], [0.09, 0.18, 0.09]);
    P(boxGeo, blueP, 'trainRoof', g, [-0.12, 0.3, 0], [0.18, 0.025, 0.2]);
    P(uCyl(), black, 'trainChimney', g, [0.2, 0.3, 0], [0.032, 0.12, 0.032]);
    P(uCone(), black, 'trainFunnel', g, [0.2, 0.37, 0], [0.05, 0.05, 0.05], [Math.PI, 0, 0]);
    P(uCyl(), gold, 'trainDome', g, [0.02, 0.28, 0], [0.025, 0.04, 0.025]);
    for (const x of [-0.14, 0.14]) for (const z of [-1, 1]) {
      P(uCyl(), matS(0xc01c28, 0.4), 'trainWheel', g, [x, 0.06, z * 0.11], [0.065, 0.03, 0.065], [Math.PI / 2, 0, 0]);
      P(uSphLo(), gold, 'trainHub', g, [x, 0.06, z * 0.125], 0.018);
    }
    P(uCone(), brass, 'trainCatcher', g, [0.29, 0.08, 0], [0.09, 0.07, 0.09], [0, 0, -Math.PI / 2]);
  });
  // rocking horse
  sackToy(0.5, 0.74, 0.6, 1.15, 0.13, g => {
    const rg = gc('rocker', () => new THREE.TorusGeometry(0.34, 0.02, 6, 24, Math.PI * 0.8));
    for (const z of [-1, 1]) {
      P(rg, woodD, 'rocker', g, [0, 0.34, z * 0.075], 1, [0, 0, Math.PI * 1.5 - Math.PI * 0.4]);
      for (const x of [-0.12, 0.12]) rod(v3(x * 1.4, 0.075 + 0.002, z * 0.075), v3(x * 0.7, 0.3, z * 0.06), 0.014, woodL, 'horseLeg', g);
    }
    P(uSph(), woodL, 'horseBody', g, [0, 0.36, 0], [0.19, 0.09, 0.09]);
    P(boxGeo, redP, 'horseSaddle', g, [0, 0.44, 0], [0.12, 0.025, 0.15]);
    rod(v3(0.12, 0.4, 0), v3(0.2, 0.55, 0), 0.04, woodL, 'horseNeck', g);
    P(uSph(), woodL, 'horseHead', g, [0.24, 0.58, 0], [0.09, 0.05, 0.045], [0, 0, -0.5]);
    for (const z of [-1, 1]) P(uCone(), woodL, 'horseEar', g, [0.19, 0.65, z * 0.03], [0.015, 0.05, 0.015]);
    P(boxGeo, black, 'horseMane', g, [0.15, 0.55, 0], [0.012, 0.13, 0.025], [0, 0, 0.5]);
    P(uSphLo(), black, 'horseTail', g, [-0.2, 0.36, 0], [0.012, 0.09, 0.02], [0, 0, 0.3]);
  });
  // drum with sticks
  sackToy(1.3, 0.62, 0.55, 1.1, 0.1, g => {
    P(uCyl(), redP, 'drum', g, [0, 0.13, 0], [0.16, 0.2, 0.16]);
    P(uCyl(), white, 'drumSkin', g, [0, 0.235, 0], [0.155, 0.012, 0.155]);
    for (const y of [0.03, 0.23]) P(uTor(0.16, 0.014, 6, 24), gold, 'drumRim', g, [0, y, 0], 1, [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; rod(v3(Math.cos(a) * 0.16, 0.04, Math.sin(a) * 0.16), v3(Math.cos(a + 0.4) * 0.16, 0.22, Math.sin(a + 0.4) * 0.16), 0.006, white, 'drumRope', g); }
    for (const s of [-1, 1]) {
      rod(v3(-0.1 * s, 0.25, -0.1), v3(0.1 * s, 0.25, 0.08), 0.012, woodL, 'drumStick', g);
      P(uSphLo(), woodL, 'drumStickTip', g, [0.1 * s, 0.25, 0.08], 0.02);
    }
  });
  // spinning top (spins in update)
  {
    const topGeo = gc('top', () => new THREE.LatheGeometry([
      new THREE.Vector2(0.001, 0), new THREE.Vector2(0.02, 0.03), new THREE.Vector2(0.09, 0.1), new THREE.Vector2(0.125, 0.15),
      new THREE.Vector2(0.1, 0.19), new THREE.Vector2(0.04, 0.22), new THREE.Vector2(0.02, 0.3), new THREE.Vector2(0.02, 0.4), new THREE.Vector2(0.001, 0.41)], 20));
    sackToy(Math.PI - 1.6, 0.66, 0.5, 1.1, 0.1, g => {
      const sp = new THREE.Group(); g.add(sp); flag(sp);
      P(topGeo, blueP, 'spinTop', sp);
      for (const [y, r, m] of [[0.12, 0.112, yellowP], [0.16, 0.12, redP]] as [number, number, THREE.Material][]) P(uTor(r, 0.012, 6, 22), m, 'topStripe', sp, [0, y, 0], 1, [Math.PI / 2, 0, 0]);
      P(uSphLo(), gold, 'topKnob', sp, [0, 0.41, 0], 0.03);
      (anim.tops ||= []).push(sp);
    });
  }
  // toy plane (propeller spins)
  sackToy(2.45, 0.72, 0.6, 1.1, 0.1, g => {
    const pl = new THREE.Group(); pl.rotation.x = Math.PI / 2; pl.position.y = 0.2; g.add(pl);
    const capG = gc('planeBody', () => new THREE.CapsuleGeometry(0.055, 0.34, 6, 12));
    P(capG, yellowP, 'planeBody', pl, [0, 0, 0], 1, [Math.PI / 2, 0, 0]);
    P(boxGeo, blueP, 'planeWing', pl, [0, 0.0, 0.04], [0.56, 0.015, 0.12]);
    P(boxGeo, blueP, 'planeWing2', pl, [0, 0.06, 0.04], [0.5, 0.012, 0.1]);
    for (const s of [-1, 1]) rod(v3(s * 0.15, 0, 0.04), v3(s * 0.15, 0.06, 0.04), 0.008, woodD, 'planeStrut', pl);
    P(boxGeo, blueP, 'planeTail', pl, [0, 0, -0.2], [0.2, 0.012, 0.07]);
    P(boxGeo, redP, 'planeFin', pl, [0, 0.05, -0.2], [0.012, 0.1, 0.07]);
    P(uSph(), matS(0x9bd0ff, 0.15, 0.1), 'planeCanopy', pl, [0, 0.05, 0.03], [0.035, 0.03, 0.06]);
    const prop = new THREE.Group(); prop.position.set(0, 0, 0.22); pl.add(prop); flag(prop);
    P(boxGeo, woodD, 'propBlade', prop, [0, 0, 0], [0.22, 0.02, 0.012]);
    P(boxGeo, woodD, 'propBlade', prop, [0, 0, 0], [0.02, 0.22, 0.012]);
    P(uSphLo(), gold, 'propHub', pl, [0, 0, 0.225], 0.025);
    (anim.props ||= []).push(prop);
  });
  // tin soldier
  sackToy(Math.PI + 1.9, 0.7, 0.5, 1.2, 0.1, g => {
    P(uCyl(), green2(), 'soldierBase', g, [0, 0.01, 0], [0.07, 0.02, 0.07]);
    for (const s of [-1, 1]) P(uCyl(), blueP, 'soldierLeg', g, [s * 0.03, 0.1, 0], [0.025, 0.16, 0.025]);
    P(uCyl(), redP, 'soldierCoat', g, [0, 0.27, 0], [0.065, 0.2, 0.05]);
    P(uCyl(), white, 'soldierBelt', g, [0, 0.22, 0], [0.067, 0.018, 0.052]);
    for (let i = 0; i < 3; i++) P(uSphLo(), gold, 'soldierButton', g, [0, 0.27 + i * 0.045, 0.05], 0.009);
    P(uSph(), matS(0xe8b99a, 0.6), 'soldierHead', g, [0, 0.41, 0], 0.045);
    P(uCyl(), black, 'soldierShako', g, [0, 0.49, 0], [0.04, 0.09, 0.04]);
    P(uCyl(), gold, 'soldierPlate', g, [0, 0.47, 0.04], [0.018, 0.02, 0.006], [Math.PI / 2, 0, 0]);
    P(uSphLo(), redP, 'soldierPlume', g, [0, 0.55, 0], [0.012, 0.03, 0.012]);
    rod(v3(0.07, 0.15, 0.03), v3(0.1, 0.62, 0.03), 0.01, woodD, 'soldierRifle', g);
    P(uCone(), steel, 'soldierBayonet', g, [0.1, 0.66, 0.03], [0.01, 0.07, 0.01]);
    for (const s of [-1, 1]) P(uSph(), redP, 'soldierArm', g, [s * 0.075, 0.28, 0.02], [0.02, 0.07, 0.02], [0, 0, s * 0.2]);
  });
  // candy canes sticking out
  [[0.2, 0.8, 0.2, 1.0], [Math.PI * 0.8, 0.55, 0.5, 0.95], [-0.6, 0.62, 0.45, 1.1], [Math.PI + 1.0, 0.6, 0.6, 0.9], [2.0, 0.5, 0.5, 1.0]]
    .forEach(([az, el, tilt, sc], i) => {
      sackToy(az, el, tilt, sc, 0.12, g => { candyGeos.forEach((cg, k) => mesh(cg, candyMats[(k + i) % 2], 'candyCane', g)); });
    });
  function green2() { return matS(0x2f6b3a, 0.6); }

  // snowballs and snow piles
  [[-0.3, 2.62, 1.7, 0.13], [0.0, 0.93, 3.62, 0.1], [0.3, 0.92, 3.3, 0.09], [0.62, seatTop + 0.1, seatZ + 0.45, 0.12],
    [-0.9, seatTop + 0.1, seatZ - 0.3, 0.1], [1.35, 3.42, 2.7, 0.11], [0.35, 2.24, -2.2, 0.11]]
    .forEach(([x, y, z, r]) => {
      P(uSph(), snow, 'snowball', group, [x, y, z], r);
      P(uSphLo(), snow, 'snowPile', group, [x + r * 1.2, y - r * 0.6, z + 0.05], [r * 0.9, r * 0.5, r * 0.9]);
    });

  // ---------- merge static meshes by material (few draw calls) ----------
  const mergeStatic = (root: THREE.Object3D, keep: Set<string>) => {
    root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
    const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
    const rm: THREE.Mesh[] = [];
    const walk = (o: THREE.Object3D) => {
      for (const c of o.children.slice()) {
        if (c.userData.anim) continue;
        const m = c as THREE.Mesh;
        if (m.isMesh) {
          if (keep.has(m.name)) continue;
          const g0 = m.geometry as THREE.BufferGeometry;
          const g = g0.index ? g0.toNonIndexed() : g0.clone();
          for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
          if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
          g.clearGroups();
          g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
          const mat = m.material as THREE.Material;
          if (!buckets.has(mat)) buckets.set(mat, []);
          buckets.get(mat)!.push(g); rm.push(m);
        } else walk(c);
      }
    };
    walk(root);
    rm.forEach(m => m.parent?.remove(m));
    let i = 0;
    buckets.forEach((list, mat) => {
      const merged = mergeGeometries(list, false);
      list.forEach(l => l.dispose());
      if (!merged) return;
      const mm = new THREE.Mesh(G(merged), mat);
      mm.name = (mat as any).name || `static${i++}`;
      mm.name = `${root.name || 'sleigh'}_static_${i}`;
      root.add(mm);
    });
  };
  flag(sackPivot); bells.forEach(b => flag(b));
  mergeStatic(group, new Set(['runnerL', 'runnerR', 'seat', 'body', 'dashboard', 'backrest', 'nameplate']));
  mergeStatic(sackPivot, new Set(['sack', 'sackNeck']));
  const animGroups: THREE.Object3D[] = [];
  group.traverse(o => { if (o !== group && o !== sackPivot && !(o as THREE.Mesh).isMesh && o.userData.anim) animGroups.push(o); });
  sackPivot.traverse(o => { if (o !== sackPivot && !(o as THREE.Mesh).isMesh && o.userData.anim) animGroups.push(o); });
  animGroups.forEach(o => mergeStatic(o, new Set()));

  // ---------- result ----------
  const groundPoints: THREE.Vector3[] = [];
  for (const s of [-1, 1]) for (const z of [-2.2, -0.4, 1.6, 3.1]) groundPoints.push(new THREE.Vector3(s * RUNX, 0, z));

  const phase = [0, 1.7];
  const blanketPos = blanketGeo.attributes.position as THREE.BufferAttribute;
  const blanketBase = anim.blanketBase as Float32Array;
  const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
  const update = (time: number, speed: number) => {
    const sp = clamp01(Math.max(0, speed) / 80);
    lampMats.forEach((m, i) => {
      m.emissiveIntensity = 1.5 + 0.2 * Math.sin(time * 9 + phase[i]) + 0.12 * Math.sin(time * 23.7 + phase[i] * 3) + 0.08 * Math.sin(time * 4.1);
    });
    for (const f of anim.flames as { g: THREE.Group; p: number }[]) {
      const k = 1 + 0.18 * Math.sin(time * 13 + f.p) + 0.1 * Math.sin(time * 31 + f.p * 2) + 0.06 * Math.sin(time * 7.3);
      f.g.scale.set(1 / Math.sqrt(k), k, 1 / Math.sqrt(k));
      f.g.position.x = Math.sin(time * 9 + f.p) * 0.006; f.g.rotation.z = Math.sin(time * 5 + f.p) * 0.12;
    }
    flameMat.emissiveIntensity = 3.0 + 0.6 * Math.sin(time * 17) + 0.3 * Math.sin(time * 29);
    sackPivot.rotation.z = Math.sin(time * 1.6) * (0.012 + 0.02 * sp);
    sackPivot.rotation.x = Math.sin(time * 1.1 + 1) * (0.008 + 0.015 * sp);
    bells.forEach((b, i) => {
      b.rotation.z = Math.sin(time * 6 + i * 1.3) * (0.12 + 0.3 * sp);
      b.rotation.x = Math.sin(time * 5 + i * 0.9) * (0.06 + 0.15 * sp);
    });
    for (const b of anim.bellsA as { g: THREE.Group; p: number }[]) {
      b.g.rotation.z = Math.sin(time * 5.5 + b.p) * (0.12 + 0.5 * sp) + Math.sin(time * 2.1 + b.p * 0.5) * 0.05;
      b.g.rotation.x = Math.sin(time * 4.3 + b.p * 1.3) * (0.08 + 0.3 * sp);
    }
    (anim.cluster as THREE.Group[]).forEach((c, i) => {
      c.rotation.z = Math.sin(time * 5 + i * 2) * (0.1 + 0.35 * sp);
      c.rotation.x = Math.sin(time * 4.2 + i) * (0.08 + 0.25 * sp);
    });
    for (const o of anim.orns as { g: THREE.Group; p: number }[]) {
      o.g.rotation.z = Math.sin(time * 1.7 + o.p) * (0.07 + 0.2 * sp);
      o.g.rotation.x = Math.sin(time * 1.3 + o.p * 1.7) * (0.05 + 0.12 * sp);
    }
    for (const g of anim.garlands as THREE.Group[]) {
      g.rotation.x = Math.sin(time * 1.3 + g.position.x) * (0.012 + 0.025 * sp);
      g.rotation.z = Math.sin(time * 1.9 + g.position.x * 2) * (0.01 + 0.02 * sp);
    }
    (anim.bows as { g: THREE.Group; tails: THREE.Group[] }[]).forEach((b, i) => {
      b.g.rotation.z = Math.sin(time * 2 + i) * (0.03 + 0.08 * sp);
      b.tails.forEach((t, k) => { t.rotation.x = Math.sin(time * 5 + i * 1.3 + k) * (0.12 + 0.5 * sp); t.rotation.z = Math.sin(time * 4 + k * 2) * (0.06 + 0.2 * sp); });
    });
    (anim.reins as THREE.Group[]).forEach((r, i) => {
      r.rotation.x = Math.sin(time * 2.2 + i) * (0.05 + 0.12 * sp);
      r.rotation.z = Math.sin(time * 1.6 + i * 2) * (0.06 + 0.14 * sp);
    });
    // fairy lights twinkle in sequence
    fairyMats.forEach((m, k) => { const v = Math.max(0, Math.sin(time * 2.6 - k * 1.5)); m.emissiveIntensity = 0.35 + 2.2 * v * v; });
    navRed.emissiveIntensity = 2.0 + 0.7 * Math.sin(time * 3);
    navGreen.emissiveIntensity = 2.0 + 0.7 * Math.sin(time * 3 + 1.5);
    navWhite.emissiveIntensity = 1.2 + 2.0 * Math.pow(Math.max(0, Math.sin(time * 4)), 8);
    runeMat.emissiveIntensity = 1.3 + 0.7 * Math.sin(time * 2.2);
    const star = anim.star as THREE.Group;
    star.rotation.y = Math.sin(time * 0.9) * 0.7; star.rotation.z = Math.sin(time * 1.3) * 0.05;
    starMat.emissiveIntensity = 2.4 + 0.6 * Math.sin(time * 3.1);
    (anim.globe as THREE.Group).rotation.y = time * 0.4;
    anim.globeMat.emissiveIntensity = 1.2 + 0.25 * Math.sin(time * 2);
    anim.starDot.emissiveIntensity = 1.8 + 0.8 * Math.sin(time * 5);
    (anim.needle as THREE.Group).rotation.z = Math.sin(time * 0.7) * 0.6 + Math.sin(time * 6.3) * 0.04 * (1 + sp * 3);
    (anim.gauges as THREE.Group[]).forEach((n, i) => { n.rotation.z = Math.sin(time * 0.9 + i * 2) * 0.9 + sp * 0.5; });
    (anim.steam as THREE.Mesh[]).forEach((s, i) => {
      const t = (time * 0.3 + i * 0.25) % 1;
      s.position.set(Math.sin(time * 2 + i) * 0.02 * t, 0.27 + 0.32 * t, Math.cos(time * 1.7 + i) * 0.02 * t);
      s.scale.setScalar(0.025 + 0.035 * t);
    });
    for (const t of anim.tops as THREE.Group[]) t.rotation.y = time * 14;
    for (const p of anim.props as THREE.Group[]) p.rotation.z = time * (10 + speed * 0.3);
    // fur blanket flutters (more at speed)
    const A = 0.004 + 0.035 * sp;
    for (let i = 0; i < blanketPos.count; i++) {
      const bx = blanketBase[i * 3], by = blanketBase[i * 3 + 1], bz = blanketBase[i * 3 + 2];
      const free = clamp01((seatTop + 0.03 - by) / 0.3) + 0.25;
      const w = Math.sin(time * 4.5 + bx * 7 + bz * 5) * A * free;
      blanketPos.setXYZ(i, bx, by + w, bz + w * 0.6);
    }
    blanketPos.needsUpdate = true;
    blanketGeo.computeVertexNormals();
  };

  const lightMaterials: THREE.MeshStandardMaterial[] = [
    lampL, lampR, navRed, navGreen, navWhite, starMat, runeMat, anim.globeMat, ...fairyMats,
  ];

  return {
    group,
    hitch: new THREE.Vector3(0, 1.45, -3.55),
    seatEye: new THREE.Vector3(0, seatTop + 0.75, seatZ - 0.1),
    groundPoints,
    lightMaterials,
    giftDropPos: new THREE.Vector3(0, 3.3, 2.45),
    update,
    dispose() {
      geos.forEach(g => g.dispose());
      mats.forEach(m => m.dispose());
      texs.forEach(t => t.dispose());
      geos.clear(); mats.clear(); texs.clear();
    },
  };
}
