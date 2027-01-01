import * as THREE from 'three';
import { AirframeVisual } from './visual';
import { addPilot } from './pilot';
import { Section } from './builder';
import { mirror, stamp, Livery, skinMaterial, colorize, strip } from './kit';
import { partMaterials, acrylic } from './parts';
import { nozzleSr71 } from './nozzles';
import { buildGearSet, sectionsFromProfile, setMainWing } from './common';
import { PLUMES } from './plume';
import { SPECS } from '../specs';
import { EYES, buildCockpitSr71 } from './sr71Cockpit';
import { buildDetailsSr71 } from './sr71Details';
import { PINS, WHEELS, buildGearSr71 } from './sr71Gear';
import { FIN_SHEET, SR71_BOTTOM, SR71_TOP, liverySr71 } from './sr71Paint';
import { hull, hoodX, skinY, SCREEN, inlet, SPIKE_BACK, AXIS, stretch, creased, steps, elevon, hinge, hinge2, finPoint, finX, FIN, ELEVON2, TAIL, outline, wingLe, wingTe, wingLe2, wingTe2, NOSE, nacelle, RIM, FLAPS } from './sr71Shape';
/** the hoods as the cockpit's fittings know them */
const CANOPY: Section[] = [SCREEN, -26.8, -26.6, -26.4, -26, -25.6, -25.2, -24.8, -24.4].map((t) => {
  // (the sill: in front, where the nose comes in, low enough that the cockpit's side walls stay under the skin)
  const z = t + TAIL, y = Math.min(0.79, skinY(0.43, z, true) - 0.02);
  return { z, w: hoodX(y, z), top: skinY(0, z, true) - y, bot: 0.02, y, n: 2 };
});
const liveries = new Map<string, Livery>();
export function buildSr71(v: AirframeVisual): void {
  const pm = partMaterials();
  const team = v.ac.team;
  let L = liveries.get(team);
  if (!L) { L = liverySr71(team); liveries.set(team, L); }
  const paint = skinMaterial({ top: new THREE.Color(SR71_TOP), bottom: new THREE.Color(SR71_BOTTOM), livery: L, roughness: 0.6, metalness: 0.06, finSheet: FIN_SHEET, seamRel: 0.9, seamDepth: 0.0012, coated: true, chips: 0.05, uneven: 0.22 });
  v.paintMat = paint;
  const skin = (g: THREE.BufferGeometry) => v.addMesh(stamp(g), paint);
  const body = hull();
  skin(body.skin);
  v.fuselageSections = sectionsFromProfile((z) => outline(z), NOSE + TAIL + 0.1, TAIL - 0.1, 50);
  setMainWing([2, 2.7, 3.4, 6.03, 7.2, 8.44].map((x) => { const le = (x < 5 ? wingLe : wingLe2)(x) + TAIL, te = (x < 5 ? wingTe : wingTe2)(x) + TAIL; return { x, le, te, y: x < 5 ? 0.03 : x < 7 ? 0 : -0.05, t: 0.032 }; }));
  {
    const o = { absorb: 0.34, haze: 0.012, smudge: 0.35 }, p = { color: '#8f9a96', roughness: 0.03, metalness: 0, envMapIntensity: 1.5 }, pane = strip(body.glass);
    v.canopy = v.addMesh(pane, acrylic(new THREE.MeshStandardMaterial(p), o));
    v.canopy.renderOrder = 11; // (after the clouds, as buildCanopy's)
    const far = new THREE.Mesh(pane, acrylic(new THREE.MeshStandardMaterial({ ...p, side: THREE.BackSide }), o));
    far.renderOrder = 10.99;
    v.canopy.add(far);
    v.hideInCockpit.push(far);
    v.canopySections = CANOPY;
    v.seatGlass = pane;
    v.windscreenArchZ = -26.9 + TAIL;
    v.cockpitEye.copy(EYES[0]);
    EYES.forEach((eye) => addPilot(v, eye.clone(), 0.16, { style: 'ps', stick: 'center', martinBaker: false, own: true, seatless: true }));
    buildCockpitSr71(v, body.lining);
  }
  // (the windows' red sealant and the edges of their openings; the cockpit draws them too, from the seat)
  for (const [q, r, gr, b] of [[body.seal, 0.2, 0.052, 0.03], [body.reveal, 0.05, 0.05, 0.05]] as const) {
    v.hideInCockpit.push(v.addMesh(colorize(strip(q), (_p, c) => c.setRGB(r, gr, b)), pm.duct));
    v.seatParts.push({ g: strip(q), m: new THREE.MeshStandardMaterial({ color: new THREE.Color(r, gr, b), roughness: 0.75, metalness: 0.05, side: THREE.DoubleSide }) });
  }
  v.addMesh(colorize(strip(body.dark), (_p, c) => c.setScalar(0.012)), pm.duct);
  // (nothing in there shines)
  const pit = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  // the openings in the nacelles: dark wells, with vanes across the louvres; the suck-in doors hang in front of theirs by their front edges
  v.addMesh(colorize(strip(body.wells), (p, c) => { const s = p.x < 0 ? -1 : 1, n = nacelle(p.z - TAIL), d = n.r - Math.hypot(p.x * s - n.x, p.y - n.y); c.setScalar(0.008 * Math.exp(-Math.max(0, d) * 14) + 0.0015); }), pit);
  v.addMesh(colorize(strip(body.vanes), (_p, c) => c.setScalar(0.024)), pit);
  for (const d of body.flaps) for (const s of [1, -1] as const) {
    const o = new THREE.Group(), g = s > 0 ? d.g.clone() : mirror(d.g), at = new THREE.Vector3(d.at.x * s, d.at.y, d.at.z);
    o.position.copy(at);
    v.body.add(o);
    v.addMesh(stamp(g.translate(at.x, at.y, at.z)).translate(-at.x, -at.y, -at.z), paint, o);
    v.reliefs.push({ o, axis: new THREE.Vector3(-d.axis.x * s, -d.axis.y, 0).multiplyScalar(s) });
  }
  for (const [i, xs] of [[0, [0, 0.03, ...steps(0.1, 0.72, 0.06), 0.745, 0.82, 0.9, 1]], [1, [0, 0.06, 0.16, ...steps(0.25, 1, 0.08)]]] as const) {
    const g = creased(stretch(elevon[i], [...xs], () => 0.0001, () => 1, { n: 14, nose: 0.03 }));
    const x0 = i ? ELEVON2[0] + 0.05 : 1, x1 = i ? 7.3 : 3, h = i ? hinge2 : hinge, a = new THREE.Vector3(x0, 0, h(x0) + TAIL), axis = new THREE.Vector3(x1, 0, h(x1) + TAIL).sub(a).normalize();
    for (const s of [1, -1] as const) { const ax = axis.clone(); if (s < 0) ax.x = -ax.x; v.addSurface(stamp(s > 0 ? g.clone() : mirror(g)), paint, new THREE.Vector3(a.x * s, a.y, a.z), s > 0 ? ax : ax.negate(), 'stab', s, 20); }
  }
  {
    const g = creased(stretch(finPoint, [...steps(FIN.split, 3.38, 0.12), 3.395, 3.41, 3.4175, FIN.top], () => 0, () => 1, { n: 34, ends: [true, true] }));
    const a = new THREE.Vector3(finX(FIN.split), FIN.split, FIN.pivot + TAIL), axis = new THREE.Vector3(finX(FIN.split + 1), FIN.split + 1, FIN.pivot + TAIL).sub(a).normalize();
    for (const s of [1, -1] as const) v.addSurface(stamp(s > 0 ? g.clone() : mirror(g)), paint, new THREE.Vector3(a.x * s, a.y, a.z), new THREE.Vector3(axis.x * s, axis.y, axis.z), 'rudder', s, 20);
  }
  for (const sx of [-1, 1] as const) {
    const c = nacelle(FLAPS);
    const nz = nozzleSr71({ cx: c.x * sx, cy: c.y, z0: FLAPS + TAIL, z1: RIM + TAIL, r0: c.r, r1: 0.7, floor: FLAPS + TAIL + 0.15 });
    const o = v.addMesh(nz.outer, nz.mat), n = v.addMesh(nz.inner, pm.nozzleIn);
    v.morphNozzle(o, n);
    v.nozzles.push({ pos: new THREE.Vector3(c.x * sx, c.y, RIM + TAIL - 0.02), radius: 0.7, depth: 2.6, area: nz.area, fire: 0.8 });
  }
  {
    const q = inlet(), tone = (g: THREE.BufferGeometry, k: number) => colorize(strip(g), (_p, c) => c.setScalar(k));
    for (const s of [1, -1] as const) {
      const at = (g: THREE.BufferGeometry) => (s > 0 ? g.clone() : mirror(g)), o = new THREE.Group();
      v.body.add(o);
      v.addMesh(stamp(at(q.spike)), paint, o);
      v.addMesh(tone(at(q.shade), 0.003), pit, o);
      v.addMesh(tone(at(q.slots), 0.008), pm.duct, o);
      v.spikes.push({ o, by: new THREE.Vector3(-AXIS[0] * s, -AXIS[1], -AXIS[2]).multiplyScalar(SPIKE_BACK) });
      v.addMesh(colorize(strip(at(q.cowl)), (p, c) => c.setScalar(0.007 * Math.exp(-(p.z + 2.65) * 3) + 0.002)), pit);
      v.addMesh(tone(at(q.end), 0.004), pm.duct);
    }
  }
  buildDetailsSr71(v, skin);
  v.buildFlames(PLUMES.j58);
  const { gear } = SPECS.SR71, pin = (p: readonly number[]) => new THREE.Vector3(p[0], p[1], p[2]);
  buildGearSet(v, {
    nose: { top: pin(PINS.nose), axle: new THREE.Vector3(0, -gear.height + WHEELS.nose.r, gear.nose), ...WHEELS.nose, twin: false, retract: 'forward', doors: false },
    mains: { top: pin(PINS.main), axle: new THREE.Vector3(gear.track, -gear.height + WHEELS.main.r, gear.main), ...WHEELS.main, retract: 'inward', outboard: 0, doors: false },
    doorColor: '#1e2023',
  });
  buildGearSr71(v, paint);
}
