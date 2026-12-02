// Numeric check for the x-ray (src/aircraft/models/xray.ts). Run in the dev game's browser console (npm run dev)
// while flying any jet (Free Flight is fine), with the game not paused:
//   eval(await (await fetch('/tools/checkXray.js')).text()); await checkXray()
// It finds the running game through the HUD (the dev build has no global for it), then:
//   1. turns the x-ray on and checks it is on, its spec sheet shows, and the camera and the rest of the HUD did
//      not change at all;
//   2. checks pressing it compiled no new shader (the samples in effectSamples() warmed them at load);
//   3. checks the jet's lit surfaces all wear an x-ray material and the parts are inside it;
//   4. turns it off and checks every material went back, the parts are gone, and the camera and HUD again.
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
  // the camera and the HUD as they are (none of it may change)
  const view = () => ({ mode: g.cam.mode, zoom: g.cam.zoom, yaw: g.cam.lookYaw, pitch: g.cam.lookPitch });
  const hudShown = () => [...document.querySelectorAll('#hud .panel, #hud .hud-left, #hud .hud-right, #hud .weapon-bar')].filter((e) => !e.classList.contains('xray-panel')).map((e) => getComputedStyle(e).display + e.className).join('|');
  const camBefore = JSON.stringify(view());
  const hudBefore = hudShown();
  info.jet = p.type;
  g.setXray(false);
  await frame();
  const programs = gl.info.programs.length;
  // 1. on
  g.setXray(true);
  await frame();
  await frame();
  if (!g.xray.on) fails.push('the x-ray did not come on (state ' + g.state + ')');
  if (JSON.stringify(view()) !== camBefore) fails.push('the camera changed: ' + JSON.stringify(view()) + ' was ' + camBefore);
  if (hudShown() !== hudBefore) fails.push('the HUD changed when the x-ray came on');
  const panel = document.querySelector('.xray-panel');
  if (!panel || panel.classList.contains('hidden')) fails.push('spec sheet not shown');
  else if (!panel.innerText.includes(p.spec.name.toUpperCase())) fails.push('spec sheet is not for the ' + p.spec.name);
  // 2. no shader compiled on the spot
  const fresh = gl.info.programs.slice(programs).map((q) => q.name);
  if (fresh.length) fails.push('shaders compiled when the x-ray came on: ' + fresh.join(', '));
  // 3. surfaces swapped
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
  if (JSON.stringify(view()) !== camBefore) fails.push('the camera changed after: ' + JSON.stringify(view()) + ' was ' + camBefore);
  if (hudShown() !== hudBefore) fails.push('the HUD changed after the x-ray went off');
  if (!panel?.classList.contains('hidden')) fails.push('spec sheet still shown after');
  console.log(`checkXray ${p.type} (${g.cam.mode} view): ${fails.length ? fails.length + ' FAIL' : 'ok'} (${swapped} surfaces swapped, ${info.parts} parts)`);
  return { fails, info };
}
