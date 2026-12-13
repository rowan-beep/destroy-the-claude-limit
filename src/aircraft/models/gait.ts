import * as THREE from 'three';

/**
 * Reindeer gait. Pure maths, no repo imports.
 *
 * AXES: the animal faces -Z (same as reindeer.ts), up is +Y, legs hang along -Y.
 * Every pivot rotates about its local X only (body/neck/head pitch too). This
 * module writes OFFSETS around a neutral pose of 0 (neck/head/tail baselines
 * of the model must be added by the caller afterwards). Because forward is -Z:
 *   shoulder.rotation.x  > 0 : leg swings FORWARD, < 0 backward
 *   front elbow/wrist    < 0 : flexion (forearm / cannon folds back and up)
 *   hind  elbow(stifle)  < 0 : flexion (shin goes back);  hind wrist(hock) > 0 : flexion (cannon goes forward)
 *   hoof.rotation.x      : small flick
 * body/neck/head > 0 pitch the nose UP; tail > 0 raises the tail; jaw < 0 opens.
 * Ears/antlers/tail/bells/jaw use rotation.x (ears z a little for flick); ear.z is an offset that flicks the ear (earL +, earR mirrored).
 * Leg order: frontLeft, frontRight, hindLeft, hindRight.
 */
export interface LegRig { shoulder: THREE.Object3D; elbow: THREE.Object3D; wrist: THREE.Object3D; hoof: THREE.Object3D }
export interface ReindeerRig {
  legs: [LegRig, LegRig, LegRig, LegRig];
  body: THREE.Object3D; neck: THREE.Object3D; head: THREE.Object3D; jaw?: THREE.Object3D;
  earL?: THREE.Object3D; earR?: THREE.Object3D; antlers?: THREE.Object3D; tail?: THREE.Object3D; bells?: THREE.Object3D[];
}

const TAU = Math.PI * 2;
/** all X rotations are written times F: the model faces -Z (as in reindeer.ts), so a positive rotation is forward */
const F = -1;
interface State { t: number; theta: number; lag: number; lagV: number; bell: number; bellV: number }
const states = new WeakMap<ReindeerRig, State>();

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x: number) => { x = clamp01(x); return x * x * (3 - 2 * x); };
/** smooth pseudo-noise in [-1,1], continuous in t */
function noise(t: number, s: number): number {
  return 0.5 * Math.sin(t * 1.7 + s * 12.9898) + 0.3 * Math.sin(t * 2.9 + s * 78.233 + 1.3) + 0.2 * Math.sin(t * 5.3 + s * 3.7 + 4.1);
}
/** flexion bump: only while swinging forward (cos<0), C1-smooth */
function recov(psi: number, shift: number): number {
  const c = -Math.cos(psi + shift);
  return c > 0 ? c * c : 0;
}

// per-leg: [phase offset, amplitude scale, isHind]
const OFF = [Math.PI * 0.95, Math.PI * 0.95 + 0.38, 0.0, 0.22];

export function poseReindeer(rig: ReindeerRig, time: number, phase: number, speed: number, boost: number, seed: number): void {
  let st = states.get(rig);
  if (!st) { st = { t: time, theta: phase + seed * 1.7, lag: 0, lagV: 0, bell: 0, bellV: 0 }; states.set(rig, st); }
  let dt = time - st.t; st.t = time;
  if (!(dt > 0)) dt = 0; else if (dt > 0.1) dt = 0.1;

  const sp = clamp01(speed / 250), bo = clamp01(boost);
  const vary = 1 + 0.06 * Math.sin(seed * 3.1);
  const freq = (1.1 + 1.4 * smooth(sp) + 0.1 * bo) * vary;
  st.theta += TAU * freq * dt;
  const th = st.theta;
  const amp = 0.2 + 0.42 * smooth(sp) + 0.26 * bo; // calm paddle -> stretched stride
  const flexA = 0.5 + 0.6 * sp + 0.25 * bo;
  const nz = noise(time, seed);

  for (let i = 0; i < 4; i++) {
    const hind = i >= 2;
    const psi = th + OFF[i] + 0.12 * Math.sin(seed * 5 + i * 2);
    const leg = rig.legs[i];
    const ext = hind ? 1.1 : 0.95;
    // fundamental + 2nd harmonic: quick forward recovery, longer push
    let sw = amp * (Math.sin(psi) + 0.28 * Math.sin(2 * psi + 0.9)) * ext;
    sw += hind ? 0.1 : -0.06;
    const r = recov(psi, 0.45);
    const r2 = recov(psi, 0.75);
    const flex = flexA * r;
    leg.shoulder.rotation.x = F * (sw);
    if (hind) {
      leg.elbow.rotation.x = F * (0.25 * flexA + 1.0 * flex);
      leg.wrist.rotation.x = F * (-(0.2 + 0.9 * flexA * r2));
      leg.hoof.rotation.x = F * (0.25 * Math.sin(psi - 1.2) + 0.2 * r);
    } else {
      leg.elbow.rotation.x = F * (0.1 + 1.25 * flexA * r);
      leg.wrist.rotation.x = F * (0.15 + 0.8 * flexA * r2);
      leg.hoof.rotation.x = F * (0.3 * Math.sin(psi - 0.8) + 0.2 * r);
    }
  }

  // gather/stretch: body pitch + vertical bob locked to the stride (two bobs per cycle fade in with speed)
  const g = th + 0.3;
  const stride = 0.02 + 0.06 * sp + 0.03 * bo;
  rig.body.rotation.x = F * (stride * Math.sin(g + 0.8) + 0.03 * bo);
  rig.body.position.y = (0.03 + 0.1 * sp) * Math.sin(2 * g + 0.4) * 0.5 + 0.02 * Math.sin(th);
  rig.body.rotation.z = 0.02 * Math.sin(th * 0.5 + seed);

  // neck and head counter the body: head stays level, nods on the reach
  const reach = Math.sin(th + OFF[0] + 0.6);
  const calm = 1 - 0.6 * sp;
  rig.neck.rotation.x = F * (-rig.body.rotation.x * 0.8 + (0.12 + 0.08 * bo) * reach * (0.5 + sp) + 0.04 * nz * calm + 0.1 * bo);
  rig.head.rotation.x = F * (-rig.body.rotation.x * 0.5 - rig.neck.rotation.x * 0.5 + 0.1 * Math.sin(th + OFF[0] + 1.3) * (0.4 + sp) + 0.05 * noise(time * 0.7, seed + 3) * calm);
  rig.head.rotation.y = 0.06 * calm * noise(time * 0.4, seed + 7);
  if (rig.jaw) rig.jaw.rotation.x = F * (0.04 + (0.1 + 0.12 * Math.sin(th * 2 + 0.5)) * bo + 0.03 * sp);

  // ears: back with speed, occasional twitch
  const twitch = Math.max(0, Math.sin(time * 0.9 + seed * 9.1)) ** 24;
  const back = 0.15 + 0.5 * sp + 0.2 * bo;
  if (rig.earL) { rig.earL.rotation.x = F * (-back * 0.5 + 0.25 * twitch); rig.earL.rotation.z = 0.25 * twitch + 0.05 * Math.sin(th * 2); }
  if (rig.earR) { rig.earR.rotation.x = F * (-back * 0.5 + 0.2 * Math.max(0, Math.sin(time * 0.7 + seed * 4.3)) ** 24); rig.earR.rotation.z = -0.05 * Math.sin(th * 2 + 1); }

  // lagging pendulum driven by the head's vertical motion (spring-damper, stable for dt<=0.1)
  const drive = rig.body.rotation.x + rig.neck.rotation.x;
  const h = Math.min(dt, 1 / 60);
  const steps = dt > 0 ? Math.max(1, Math.round(dt / h)) : 0;
  for (let k = 0; k < steps; k++) {
    st.lagV += (-36 * (st.lag - drive * 1.5) - 7 * st.lagV) * h; st.lag += st.lagV * h;
    st.bellV += (-60 * (st.bell - st.lag * 1.4 - 0.5 * Math.sin(th * 2)) - 5 * st.bellV) * h; st.bell += st.bellV * h;
  }
  if (rig.antlers) { rig.antlers.rotation.x = F * (st.lag * 0.7); rig.antlers.rotation.z = 0.03 * Math.sin(th + 1.1); }
  if (rig.tail) { rig.tail.rotation.x = F * (-0.1 * sp - 0.15 * Math.sin(th - 0.4)); rig.tail.rotation.z = 0.2 * Math.sin(th * 1.5 + seed) * (0.3 + sp); }
  if (rig.bells) for (let i = 0; i < rig.bells.length; i++) rig.bells[i].rotation.x = F * (st.bell * (1 + 0.15 * i) + 0.1 * Math.sin(th * 2 + i));
}
