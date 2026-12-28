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

/** where the camera sits from the jet, and which way it looks */
function view(rig: CameraRig, ac: ReturnType<typeof jet>) {
  const cam = rig.camera;
  return {
    rel: cam.position.clone().sub(ac.fm.pos),
    fwd: new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion),
    up: new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion),
  };
}

/** idle for `secs`, checking every frame: no jump, no flip, and the camera stays on the same spot looking the same way */
function idleChecked(rig: CameraRig, ac: ReturnType<typeof jet>, secs: number, start: ReturnType<typeof view>, label: string) {
  let prev = rig.camera.quaternion.clone();
  for (let t = 0; t < secs; t += 1 / 60) {
    idle(rig, ac, 1 / 60);
    const v = view(rig, ac);
    assert.ok(Math.abs(rig.camera.quaternion.dot(prev)) > Math.cos((12 * DEG) / 2), `${label}: view jumped at ${t.toFixed(2)} s`);
    assert.ok(v.rel.distanceTo(start.rel) < 0.05 * start.rel.length(), `${label}: camera moved ${v.rel.distanceTo(start.rel).toFixed(2)} m at ${t.toFixed(2)} s`);
    assert.ok(v.fwd.dot(start.fwd) > Math.cos(3 * DEG), `${label}: looks somewhere else at ${t.toFixed(2)} s`);
    prev = rig.camera.quaternion.clone();
  }
}

test('upside down: turns upright where it is after 1 s with no input (not back to the view behind the jet)', async () => {
  const { UPSIDE_DOWN_IDLE } = await import('../../src/render/cameraRig');
  assert.equal(UPSIDE_DOWN_IDLE, 1);
  for (const elev of [120, 150, 180, -150, -110]) {
    const rig = new CameraRig(new THREE.PerspectiveCamera(70, 1.5, 0.1, 1e5));
    rig.setMode('chase');
    const ac = jet();
    dragTo(rig, ac, elev);
    rig.addLook(0.6, 0); // and round to one side too
    for (let k = 0; k < 60; k++) rig.update(1 / 60, ac as never, null);
    assert.ok(rig.camera.up.y < 0, `${elev}: not upside down to start with`);
    const start = view(rig, ac);
    // still upside down just before 1 s
    idle(rig, ac, 0.95);
    assert.ok(view(rig, ac).up.y < 0, `${elev}: turned before 1 s`);
    // then it rolls upright, staying put, and stays like that (no glide home afterwards)
    idleChecked(rig, ac, 6, start, `${elev}`);
    const end = view(rig, ac);
    assert.ok(end.up.y > 0.2, `${elev}: not upright (up.y ${end.up.y.toFixed(2)})`);
    // upright means no roll: the camera's right is level
    const right = new THREE.Vector3().crossVectors(end.fwd, end.up);
    assert.ok(Math.abs(right.y) < 0.02, `${elev}: rolled (${right.y.toFixed(3)})`);
  }
});

test('upside down with the camera-roll setting on, level flight: upright in place too', () => {
  const rig = new CameraRig(new THREE.PerspectiveCamera(70, 1.5, 0.1, 1e5));
  rig.setMode('chase');
  rig.followRoll = true;
  const ac = jet();
  dragTo(rig, ac, 160);
  const start = view(rig, ac);
  assert.ok(start.up.y < 0);
  idleChecked(rig, ac, 4, start, 'roll setting');
  assert.ok(view(rig, ac).up.y > 0.2);
});

test('the right way up, the camera keeps its old 1.8 s glide home', () => {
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

test('touching the view before 1 s stops it turning; it waits for the next quiet second', () => {
  const rig = new CameraRig(new THREE.PerspectiveCamera(70, 1.5, 0.1, 1e5));
  rig.setMode('chase');
  const ac = jet();
  dragTo(rig, ac, 170);
  idle(rig, ac, 0.8);
  rig.addLook(0, 0.01);
  idle(rig, ac, 0.8);
  assert.ok(rig.camera.up.y < 0, 'turned though the view was touched');
  idle(rig, ac, 2);
  assert.ok(rig.camera.up.y > 0.2, 'never turned upright');
});

test('mouse-aim: aimed over the top, upright in place after 1 s, the aim (the jet\'s course) untouched', () => {
  const rig = new CameraRig(new THREE.PerspectiveCamera(70, 1.5, 0.1, 1e5));
  rig.setMode('chase');
  const ac = jet();
  // aimed 30 degrees past straight up: upside down, as the game keeps it
  const aimDir = new THREE.Vector3(0, Math.cos(30 * DEG), Math.sin(30 * DEG));
  const aimUp = new THREE.Vector3(0, 1, 0).addScaledVector(aimDir, -aimDir.y).normalize();
  if (aimUp.y > 0) aimUp.negate();
  aimUp.copy(new THREE.Vector3(0, -Math.sin(30 * DEG), Math.cos(30 * DEG)));
  rig.aimDir = aimDir;
  rig.aimUp = aimUp;
  const aim0 = aimDir.clone();
  for (let k = 0; k < 120; k++) rig.update(1 / 60, ac as never, null);
  assert.ok(rig.camera.up.y < 0, 'not upside down to start with');
  const start = view(rig, ac);
  // flying (moving the aim) holds it off
  for (let k = 0; k < 90; k++) {
    rig.noteAimInput();
    idle(rig, ac, 1 / 60);
  }
  assert.ok(rig.camera.up.y < 0, 'turned while the aim was moving');
  idle(rig, ac, 0.9);
  assert.ok(rig.camera.up.y < 0, 'turned before 1 s');
  idleChecked(rig, ac, 3, start, 'mouse-aim');
  assert.ok(view(rig, ac).up.y > 0.2, 'not upright');
  assert.ok(aimDir.distanceTo(aim0) < 1e-12, 'the aim moved');
  assert.ok(aimUp.y > 0, 'the aim\'s up was not turned over');
});

test('mouse-aim: dragged upside down with the look, upright in place after 1 s', () => {
  const rig = new CameraRig(new THREE.PerspectiveCamera(70, 1.5, 0.1, 1e5));
  rig.setMode('chase');
  const ac = jet();
  rig.aimDir = new THREE.Vector3(0, 0, -1);
  rig.aimUp = new THREE.Vector3(0, 1, 0);
  dragTo(rig, ac, 160);
  for (let k = 0; k < 120; k++) rig.update(1 / 60, ac as never, null);
  assert.ok(rig.camera.up.y < 0, 'not upside down to start with');
  const start = view(rig, ac);
  idle(rig, ac, 0.9);
  assert.ok(rig.camera.up.y < 0, 'turned before 1 s');
  idleChecked(rig, ac, 4, start, 'mouse-aim drag');
  assert.ok(view(rig, ac).up.y > 0.2, 'not upright');
});

// --- looking around stays level with the ground ---

/** the mouse-aim point at a heading and a climb angle (past 90: over the top), with its up, as the game keeps them */
function aimAt(rig: CameraRig, hdg: number, climb: number) {
  const q = orbitTurn(hdg * DEG, -climb * DEG);
  (rig.aimDir ??= new THREE.Vector3()).set(0, 0, -1).applyQuaternion(q);
  (rig.aimUp ??= new THREE.Vector3()).set(0, 1, 0).applyQuaternion(q);
}
/** how far the horizon leans on the screen (degrees) */
function lean(rig: CameraRig) {
  return Math.asin(THREE.MathUtils.clamp(new THREE.Vector3(1, 0, 0).applyQuaternion(rig.camera.quaternion).y, -1, 1)) / DEG;
}
function mouseAimRig(hdg: number, climb: number) {
  const rig = new CameraRig(new THREE.PerspectiveCamera(70, 1.5, 0.1, 1e5));
  rig.setMode('chase');
  aimAt(rig, hdg, climb);
  return rig;
}

test('mouse-aim: looking all the way round, the horizon stays level at any climb or dive', () => {
  for (const climb of [-70, -30, 0, 25, 45, 80])
    for (const up of [0, 0.3, -0.4]) {
      const rig = mouseAimRig(35, climb), ac = jet();
      rig.lookHeld = true;
      rig.addLook(0, up);
      for (let i = 0; i < 180; i++) {
        rig.addLook(4 * DEG, 0);
        rig.update(1 / 60, ac as never, null);
        assert.ok(Math.abs(lean(rig)) < 0.01, `climb ${climb}: leans ${lean(rig).toFixed(1)} degrees`);
      }
    }
});

test('mouse-aim: to the sides and behind, the view looks along the ground whatever the climb', () => {
  for (const climb of [-55, -20, 0, 40, 55]) {
    const rig = mouseAimRig(0, climb), ac = jet();
    rig.lookHeld = true;
    for (let round = 60; round <= 300; round += 10) {
      rig.addLook((round === 60 ? 60 : 10) * DEG, 0);
      for (let i = 0; i < 90; i++) rig.update(1 / 60, ac as never, null);
      // (only the raised view's couple of degrees down)
      assert.ok(Math.abs(Math.asin(view(rig, ac).fwd.y)) < 3 * DEG, `climb ${climb}, ${round} round: ${(Math.asin(view(rig, ac).fwd.y) / DEG).toFixed(1)}`);
    }
  }
});

test('mouse-aim: no jump as the aim loops while the view is off to one side', () => {
  for (const side of [0.5, 1.4, 3]) {
    const rig = mouseAimRig(0, 0), ac = jet();
    rig.addLook(side, 0);
    for (let i = 0; i < 90; i++) rig.update(1 / 60, ac as never, null);
    let prev = rig.camera.quaternion.clone();
    for (let c = 1; c <= 720; c++) {
      aimAt(rig, 0, c);
      rig.update(1 / 60, ac as never, null);
      assert.ok(Math.abs(rig.camera.quaternion.dot(prev)) > Math.cos((5 * DEG) / 2), `side ${side}: jumped at ${c}`);
      prev = rig.camera.quaternion.clone();
    }
  }
});

test('mouse-aim: a climbing aim, dragged over the top and round to a side: upright in place after 1 s', () => {
  let turned = 0;
  for (const [climb, up, side] of [[40, 110, 0.5], [40, 110, 2], [-30, -100, 1], [130, 10, 0.6], [75, 60, 1.2]]) {
    const rig = mouseAimRig(0, climb), ac = jet();
    rig.lookHeld = true;
    rig.addLook(side, -up * DEG);
    for (let k = 0; k < 120; k++) rig.update(1 / 60, ac as never, null);
    const start = view(rig, ac);
    if (start.up.y >= 0) continue;
    turned++;
    idleChecked(rig, ac, 4, start, `climb ${climb}`);
    assert.ok(view(rig, ac).up.y > 0, `climb ${climb}: not upright`);
    assert.ok(Math.abs(lean(rig)) < 0.01, `climb ${climb}: leans`);
  }
  assert.ok(turned >= 4, `only ${turned} were upside down`);
});

test('mouse-aim: with no look the view is along the aim, as it was', () => {
  for (const [h, c] of [[0, 0], [70, 40], [-120, -65], [10, 130]]) {
    const rig = mouseAimRig(h, c), ac = jet();
    for (let i = 0; i < 90; i++) rig.update(1 / 60, ac as never, null);
    // (the raised view: a little down from the aim)
    assert.ok(view(rig, ac).fwd.dot(rig.aimDir!) > Math.cos(3 * DEG), `heading ${h} climb ${c}`);
    assert.equal(rig.camera.up.y > 0, c < 90);
  }
});

test('mouse-aim: looking around holds still over the ground while the jet turns and loops under it', () => {
  const rig = mouseAimRig(0, 5), ac = jet();
  rig.lookHeld = true;
  rig.addLook(0.9, 0.3);
  for (let i = 0; i < 90; i++) rig.update(1 / 60, ac as never, null);
  const f0 = view(rig, ac).fwd;
  for (let i = 0; i <= 400; i++) {
    aimAt(rig, i * 0.3, 5 + i);
    rig.update(1 / 60, ac as never, null);
    assert.ok(Math.abs(lean(rig)) < 0.01, `leans at ${i}`);
    assert.ok(view(rig, ac).up.y > 0, `upside down at ${i}`);
    assert.ok(view(rig, ac).fwd.dot(f0) > Math.cos(13 * DEG), `view swung at ${i}`);
  }
});

test('mouse-aim: dragging right turns the view right on the screen, also upside down', () => {
  for (const climb of [30, 150]) {
    const rig = mouseAimRig(0, climb), ac = jet();
    for (let i = 0; i < 90; i++) rig.update(1 / 60, ac as never, null);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(rig.camera.quaternion);
    rig.lookHeld = true;
    rig.addLook(0.2, 0);
    for (let i = 0; i < 90; i++) rig.update(1 / 60, ac as never, null);
    assert.ok(view(rig, ac).fwd.dot(right) > 0.05, `climb ${climb}`);
  }
});

test('camera-roll setting: level while looking around, rolls with the jet again afterwards', () => {
  const rig = new CameraRig(new THREE.PerspectiveCamera(70, 1.5, 0.1, 1e5));
  rig.setMode('chase');
  rig.followRoll = true;
  const ac = jet();
  ac.fm.up.set(Math.sin(40 * DEG), Math.cos(40 * DEG), 0);
  ac.fm.right.set(Math.cos(40 * DEG), -Math.sin(40 * DEG), 0);
  idle(rig, ac, 1);
  assert.ok(Math.abs(lean(rig)) > 35, 'does not roll with the jet');
  rig.lookHeld = true;
  rig.addLook(1.2, 0);
  let prev = lean(rig);
  for (let i = 0; i < 120; i++) {
    rig.update(1 / 60, ac as never, null);
    assert.ok(Math.abs(lean(rig) - prev) < 6, 'the horizon jumped');
    prev = lean(rig);
  }
  assert.ok(Math.abs(lean(rig)) < 0.1, `leans ${lean(rig).toFixed(1)} while looking`);
  idle(rig, ac, 8);
  assert.ok(Math.abs(lean(rig)) > 35, 'does not roll with the jet again');
});
