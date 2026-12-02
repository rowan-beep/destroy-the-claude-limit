// The chase camera (src/render/cameraRig.ts) orbits freely: no limit up or down, over the top and under the belly
// and round, never flipping, in both the keyboard / joystick chase and the mouse-aim chase, with and without
// the camera-roll setting; and below 85 degrees it is exactly the camera it was.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CameraRig, orbitTurn } from '../../src/render/cameraRig';
import { SPECS } from '../../src/aircraft/specs';

const DEG = Math.PI / 180;

function jet(y = 3000) {
  const fm = {
    pos: new THREE.Vector3(100, y, -50),
    fwd: new THREE.Vector3(0, 0, -1),
    up: new THREE.Vector3(0, 1, 0),
    right: new THREE.Vector3(1, 0, 0),
    vel: new THREE.Vector3(0, 0, -200),
    buffet: 0,
    afterburner: 0,
    onGround: false,
    gs: 0,
  };
  return { fm, spec: SPECS.F15EX, gunFiring: false } as never as { fm: typeof fm; spec: (typeof SPECS)['F15EX']; gunFiring: boolean };
}

/** drag the view by `step` per frame, `n` times, and check the camera every frame */
function sweep(rig: CameraRig, ac: ReturnType<typeof jet>, step: number, n: number, opts: { mouseAim?: boolean } = {}) {
  const cam = rig.camera;
  const dist = ac.spec.length * 1.25 + 8;
  let prevPos: THREE.Vector3 | null = null;
  let prevQ: THREE.Quaternion | null = null;
  let maxElev = -Infinity, minElev = Infinity;
  for (let i = 0; i < n; i++) {
    rig.lookHeld = true;
    rig.addLook(0, step);
    // (several frames each step: the smoothing and the lag settle)
    for (let k = 0; k < 20; k++) rig.update(1 / 60, ac as never, null);
    const rel = cam.position.clone().sub(ac.fm.pos);
    if (!opts.mouseAim) {
      assert.ok(Math.abs(rel.length() - dist) < 0.01, `distance ${rel.length().toFixed(3)} (step ${i})`);
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
      const to = ac.fm.pos.clone().add(new THREE.Vector3(0, ac.spec.height * 0.25, 0)).sub(cam.position).normalize();
      assert.ok(fwd.dot(to) > 0.9999, `not looking at the jet (step ${i})`);
    }
    if (prevPos) assert.ok(cam.position.distanceTo(prevPos) < dist * 0.12, `camera jumped (step ${i})`);
    // never a flip: the view turns a little each step, not half a turn
    if (prevQ) assert.ok(Math.abs(cam.quaternion.dot(prevQ)) > Math.cos((12 * DEG) / 2), `view flipped (step ${i})`);
    prevPos = cam.position.clone();
    prevQ = cam.quaternion.clone();
    const e = Math.asin(THREE.MathUtils.clamp(rel.y / rel.length(), -1, 1));
    maxElev = Math.max(maxElev, e);
    minElev = Math.min(minElev, e);
  }
  return { maxElev, minElev };
}

test('below 85 degrees the orbit is the chase view it was', () => {
  for (const yaw of [0, 0.7, 2.5, -1.9])
    for (const p of [-80, -40, 0, 10, 45, 84]) {
      const pitch = p * DEG;
      const old = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
      const now = new THREE.Vector3(0, 0, 1).applyQuaternion(orbitTurn(Math.PI - yaw, pitch));
      assert.ok(now.distanceTo(old) < 1e-9, `yaw ${yaw} pitch ${p}`);
      // and right way up, as the world-up camera was
      assert.ok(new THREE.Vector3(0, 1, 0).applyQuaternion(orbitTurn(Math.PI - yaw, pitch)).y > 0);
    }
});

test('chase: drag over the top and on round, a full loop both ways, no limit and no flip', () => {
  for (const step of [2 * DEG, -2 * DEG]) {
    const rig = new CameraRig(new THREE.PerspectiveCamera(70, 1.5, 0.1, 1e5));
    rig.setMode('chase');
    const r = sweep(rig, jet(), step, 200);
    assert.ok(r.maxElev > 89 * DEG && r.minElev < -89 * DEG, `went from ${(r.minElev / DEG).toFixed(0)} to ${(r.maxElev / DEG).toFixed(0)} degrees`);
  }
});

test('chase with the camera-roll setting: still smooth over the top', () => {
  const rig = new CameraRig(new THREE.PerspectiveCamera(70, 1.5, 0.1, 1e5));
  rig.setMode('chase');
  rig.followRoll = true;
  const ac = jet();
  // banked 30 degrees right
  ac.fm.up.set(Math.sin(30 * DEG), Math.cos(30 * DEG), 0);
  ac.fm.right.set(Math.cos(30 * DEG), -Math.sin(30 * DEG), 0);
  const r = sweep(rig, ac, 2 * DEG, 200);
  assert.ok(r.maxElev > 89 * DEG && r.minElev < -89 * DEG);
});

test('mouse-aim chase: no limit and no flip either', () => {
  const rig = new CameraRig(new THREE.PerspectiveCamera(70, 1.5, 0.1, 1e5));
  rig.setMode('chase');
  rig.aimDir = new THREE.Vector3(0, 0, -1);
  const r = sweep(rig, jet(), 2 * DEG, 200, { mouseAim: true });
  assert.ok(r.maxElev > 80 * DEG && r.minElev < -80 * DEG, `went from ${(r.minElev / DEG).toFixed(0)} to ${(r.maxElev / DEG).toFixed(0)} degrees`);
});

test('the drag is not limited in the chase view or in the cockpit (a free camera)', () => {
  const rig = new CameraRig(new THREE.PerspectiveCamera(70, 1.5, 0.1, 1e5));
  rig.setMode('chase');
  rig.addLook(0, 2);
  rig.addLook(0, 2);
  assert.ok(Math.abs(rig.lookPitch) > 3, 'chase pitch limited');
  rig.setMode('cockpit');
  rig.addLook(0, -2.5);
  assert.ok(rig.lookPitch > 2.4, 'cockpit pitch limited');
  rig.addLook(4, 0);
  assert.ok(Math.abs(rig.lookYaw) > 3.5, 'cockpit yaw limited');
});

test('the chase camera can go below the ground', () => {
  const rig = new CameraRig(new THREE.PerspectiveCamera(70, 1.5, 0.1, 1e5));
  rig.setMode('chase');
  const ac = jet(2);
  // swing round under the belly (drag up)
  sweep(rig, ac, -2 * DEG, 50);
  assert.ok(rig.camera.position.y < 0, `camera at ${rig.camera.position.y.toFixed(1)} m`);
});

/** run the camera for `secs` with no input (the auto-recenter on, as in flight) */
function idle(rig: CameraRig, ac: ReturnType<typeof jet>, secs: number) {
  rig.lookHeld = false;
  for (let t = 0; t < secs; t += 1 / 60) {
    rig.autoCenter = true;
    rig.update(1 / 60, ac as never, null);
  }
}
/** drag the view to `elev` degrees above the jet (past 90: over the top), in small steps, then let go */
function dragTo(rig: CameraRig, ac: ReturnType<typeof jet>, elev: number) {
  const steps = Math.ceil(Math.abs(elev - 10) / 2);
  for (let i = 0; i < steps; i++) {
    rig.lookHeld = true;
    rig.addLook(0, ((elev - 10) / steps) * DEG);
    for (let k = 0; k < 3; k++) rig.update(1 / 60, ac as never, null);
  }
  for (let k = 0; k < 60; k++) rig.update(1 / 60, ac as never, null);
}

test('upside down: back upright behind the jet after 1 s with no input', async () => {
  const { UPSIDE_DOWN_IDLE } = await import('../../src/render/cameraRig');
  assert.equal(UPSIDE_DOWN_IDLE, 1);
  for (const elev of [150, 180, -150]) {
    const rig = new CameraRig(new THREE.PerspectiveCamera(70, 1.5, 0.1, 1e5));
    rig.setMode('chase');
    const ac = jet();
    dragTo(rig, ac, elev);
    assert.ok(rig.camera.up.y < 0, `${elev}: not upside down to start with`);
    const pitch0 = rig.lookPitch;
    // still there just before 1 s
    idle(rig, ac, 0.95);
    assert.equal(rig.lookPitch, pitch0, `${elev}: moved before 1 s`);
    // then home: upright, behind the jet, 10 degrees above (no flip on the way: checked by the sweep test's rule)
    let prev = rig.camera.quaternion.clone();
    for (let t = 0; t < 4; t += 1 / 60) {
      idle(rig, ac, 1 / 60);
      assert.ok(Math.abs(rig.camera.quaternion.dot(prev)) > Math.cos((12 * DEG) / 2), `${elev}: view flipped on the way home`);
      prev = rig.camera.quaternion.clone();
    }
    assert.ok(Math.abs(rig.lookPitch) < 1e-3 && Math.abs(rig.lookYaw) < 1e-3, `${elev}: not home (${rig.lookPitch})`);
    assert.ok(rig.camera.up.y > 0.9, `${elev}: not upright`);
  }
});

test('the right way up, the camera keeps its old 1.8 s wait', () => {
  const rig = new CameraRig(new THREE.PerspectiveCamera(70, 1.5, 0.1, 1e5));
  rig.setMode('chase');
  const ac = jet();
  dragTo(rig, ac, 60);
  assert.ok(rig.camera.up.y > 0);
  const pitch0 = rig.lookPitch;
  idle(rig, ac, 1.5);
  assert.equal(rig.lookPitch, pitch0, 'moved before 1.8 s');
  idle(rig, ac, 4);
  assert.ok(Math.abs(rig.lookPitch) < 1e-3, 'not home');
});

test('touching the view stops the way home', () => {
  const rig = new CameraRig(new THREE.PerspectiveCamera(70, 1.5, 0.1, 1e5));
  rig.setMode('chase');
  const ac = jet();
  dragTo(rig, ac, 170);
  idle(rig, ac, 1.3);
  rig.addLook(0, 0.01);
  const p = rig.lookPitch;
  idle(rig, ac, 0.9);
  assert.equal(rig.lookPitch, p, 'kept going after new input');
});
