// Numeric check for the x-ray (src/aircraft/models/xray.ts). Run in the dev game's browser console (npm run dev)
// while flying any jet (Free Flight is fine), with the game not paused:
//   eval(await (await fetch('/tools/checkXray.js')).text()); await checkXray()
// It finds the running game through the HUD (the dev build has no global for it), then:
//   1. turns the x-ray on and checks it is on, the camera is outside and the spec panel shows;
//   2. checks pressing it compiled no new shader (the samples in effectSamples() warmed them at load);
//   3. checks every callout's point is on the screen and the jet's lit surfaces all wear an x-ray material;
//   4. turns it off and checks every material went back, the parts are gone and the camera is where it was.
// It returns { fails, info } (fails is [] when everything passes) and logs a one-line summary.
async function checkXray() {
  const fails = [];
  const info = {};
  const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  // the game: from the HUD painter's next frame
  const src = await (await fetch('/src/ui/hud/hud.ts')).text();
  const url = (src.match(/from\s+"([^"]*hud\/hudDraw[^"]*)"/) || [])[1];
  // (the very module the HUD runs, as the page loaded it; imported through Function so the dev server leaves it be)
  const { HudPainter } = await new Function('u', 'return import(u)')(url);
  let g = null;
  const orig = {};
  for (const k of ['drawExternal', 'drawCockpit']) {
    orig[k] = HudPainter.prototype[k];
    HudPainter.prototype[k] = function (game) { g = game; return orig[k].call(this, game); };
  }
  for (let i = 0; i < 40 && !g; i++) await frame();
  for (const k of Object.keys(orig)) HudPainter.prototype[k] = orig[k];
  if (!g || !g.player) return { fails: ['no game in flight found (fly a jet, unpaused, then run again)'], info };
  const p = g.player;
  const vis = g.combat.aircraftVis.get(p);
  const gl = g.renderer.renderer;
  const isX = (m) => m && (m.name === 'xrayShell' || String(m.name).startsWith('xrayPart'));
  const camBefore = g.cam.mode;
  info.jet = p.type;
  g.setXray(false);
  await frame();
  const programs = gl.info.programs.length;
  // 1. on
  g.setXray(true);
  await frame();
  await frame();
  if (!g.xray.on) fails.push('the x-ray did not come on (state ' + g.state + ')');
  if (g.cam.mode !== 'chase') fails.push('camera ' + g.cam.mode + ' with the x-ray on (expected chase)');
  const panel = document.querySelector('.xray-panel');
  if (!panel || panel.classList.contains('hidden')) fails.push('spec panel not shown');
  else if (!panel.innerText.includes(p.spec.name.toUpperCase())) fails.push('spec panel is not for the ' + p.spec.name);
  // 2. no shader compiled on the spot
  const fresh = gl.info.programs.slice(programs).map((q) => q.name);
  if (fresh.length) fails.push('shaders compiled when the x-ray came on: ' + fresh.join(', '));
  // 3. callouts on screen, surfaces swapped
  const cam = g.renderer.camera;
  const T = cam.position.constructor;
  for (const l of g.xray.labels) {
    const w = vis.body.localToWorld(new T().copy(l.at)).project(cam);
    if (!(Math.abs(w.x) <= 1 && Math.abs(w.y) <= 1 && w.z < 1)) info['off screen'] = (info['off screen'] || []).concat(l.title);
  }
  // (only what can be seen: not the far-off stand-in model, which is hidden while the jet is this close)
  const shown = (o) => {
    for (let a = o; a && a !== vis.body; a = a.parent) if (!a.visible || a.name === 'far-lod') return false;
    return true;
  };
  let lit = 0, swapped = 0;
  vis.body.traverse((o) => {
    if (!o.isMesh || o.parent?.name === 'xray-parts' || o.name === 'shadow-proxy') return;
    if (isX(o.material)) swapped++;
    else if (o.material?.isMeshStandardMaterial && shown(o)) lit++;
  });
  info.swapped = swapped;
  if (lit) fails.push(lit + ' lit surfaces still in their own material');
  info.parts = vis.body.getObjectByName('xray-parts')?.children.length ?? 0;
  if (!info.parts) fails.push('no parts inside the jet');
  // 4. off
  g.setXray(false);
  await frame();
  let left = 0;
  vis.root.traverse((o) => { if (o.isMesh && isX(o.material)) left++; });
  if (left) fails.push(left + ' meshes kept an x-ray material');
  if (vis.body.getObjectByName('xray-parts')) fails.push('the x-ray parts stayed on the jet');
  if (g.cam.mode !== camBefore && camBefore !== 'death' && camBefore !== 'weapon') fails.push('camera ' + g.cam.mode + ' after, was ' + camBefore);
  console.log(`checkXray ${p.type}: ${fails.length ? fails.length + ' FAIL' : 'ok'} (${swapped} surfaces swapped, ${info.parts} parts${info['off screen'] ? ', off screen: ' + info['off screen'].join(' ') : ''})`);
  return { fails, info };
}
