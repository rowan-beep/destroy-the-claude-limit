// The x-ray (the ` key, src/aircraft/models/xray.ts): every jet's model is built in Node and what the x-ray
// puts inside it is measured against the model -- engines from the nozzles, the radar inside the nose, the
// tanks inside the body and the wing, the gun behind its port. Also the key move from the weapon cycle,
// the spec sheet and the callout layout.
import { test } from 'node:test';
import assert from 'node:assert/strict';

// a stand-in canvas: the models paint textures (decals, cockpit screens) these checks never look at
const noop = (): unknown =>
  new Proxy(function () {}, { get: (_t, k) => (k === 'width' || k === 'height' ? 64 : k === 'data' ? new Uint8ClampedArray(64 * 64 * 4) : noop()), apply: () => noop() });
(globalThis as Record<string, unknown>).document ??= {
  createElement: () => ({ width: 64, height: 64, style: {}, getContext: () => noop(), toDataURL: () => '' }),
};

const load = async () => {
  const visual = await import('../../src/aircraft/models/visual');
  const common = await import('../../src/aircraft/models/common');
  const builder = await import('../../src/aircraft/models/builder');
  const xray = await import('../../src/aircraft/models/xray');
  const specs = await import('../../src/aircraft/specs');
  const m = {
    F15EX: (await import('../../src/aircraft/models/f15ex')).buildF15EX,
    FA18EF: (await import('../../src/aircraft/models/fa18')).buildFA18,
    F16C: (await import('../../src/aircraft/models/f16')).buildF16,
    TYPHOON: (await import('../../src/aircraft/models/typhoon')).buildTyphoon,
    SU35: (await import('../../src/aircraft/models/su35')).buildSu35,
    RAFALE: (await import('../../src/aircraft/models/rafale')).buildRafale,
    F22: (await import('../../src/aircraft/models/f22')).buildF22,
    MIG31: (await import('../../src/aircraft/models/mig31')).buildMig31,
    SR71: (await import('../../src/aircraft/models/sr71')).buildSr71,
    X15: (await import('../../src/aircraft/models/x15')).buildX15,
    SU57: (await import('../../src/aircraft/models/su57')).buildSu57,
    GRIPEN: (await import('../../src/aircraft/models/gripen')).buildGripen,
    J20: (await import('../../src/aircraft/models/j20')).buildJ20,
  };
  return { visual, common, builder, xray, specs, m };
};

test('every jet: the x-ray parts sit inside the model', async () => {
  const { visual, common, builder, xray, specs, m } = await load();
  for (const type of specs.AIRCRAFT_TYPES) {
    const spec = specs.SPECS[type];
    const ac = { type, spec, callsign: 'T', stations: [], team: 'blue' } as never;
    const v = new visual.AirframeVisual(ac);
    common.takeMainWing();
    m[type](v);
    v.wingSections = common.takeMainWing();
    const secs = v.fuselageSections;
    const nose = secs[0].z, tail = secs[secs.length - 1].z;
    const L = xray.xrayLayout({ type, spec, sections: secs, nozzles: xray.nozzleExits(v), eyeZ: v.cockpitEye.z, wing: v.wingSections });
    const at = (s: string) => `${type}: ${s}`;
    // the main wing is the widest surface the model built, reaching most of the half span
    const tip = Math.max(...v.wingSections.map((s) => s.x));
    assert.ok(tip > spec.span * 0.3 && tip < spec.span * 0.56, at(`main wing tip ${tip.toFixed(2)} m for a ${spec.span.toFixed(1)} m span`));
    // engines: one per engine, from the nozzle forward by the engine's length, never overlapping, not ahead of the nose
    assert.equal(L.engines.length, spec.engines, at('one engine per nozzle'));
    for (const e of L.engines) {
      assert.ok(Math.abs(e.zExit - e.zFront - xray.XRAY_ENGINE[type].length) < 1e-9, at('engine length'));
      assert.ok(e.zFront > nose, at(`engine front ${e.zFront.toFixed(2)} ahead of the nose ${nose.toFixed(2)}`));
      assert.ok(e.r > 0 && e.rExit > 0 && e.rExit <= e.r + 1e-9, at('engine radii'));
    }
    for (let i = 0; i < L.engines.length; i++)
      for (let j = i + 1; j < L.engines.length; j++) {
        const a = L.engines[i], b = L.engines[j];
        assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= a.r + b.r - 1e-6, at('two engines overlap'));
      }
    // radar: ahead of the cockpit, inside the nose section where it stands
    if (xray.XRAY_RADAR[type].dia > 0) {
      assert.ok(L.radar, at('no radar'));
      const r = L.radar!;
      assert.ok(r.z > nose && r.z < v.cockpitEye.z, at(`radar at ${r.z.toFixed(2)}`));
      const fit = xray.sectionFit(builder.sectionAt(secs, r.z));
      assert.ok(r.r <= fit.r * 0.9 + 1e-6, at(`radar dish ${r.r.toFixed(2)} m wider than the nose (${fit.r.toFixed(2)} m)`));
      assert.ok(Math.abs(r.y - fit.y) < 1e-6, at('radar off the nose centre'));
    } else assert.equal(L.radar, null, at('a radar on a jet with none'));
    // gun: behind its port, the magazine behind the gun
    if (xray.XRAY_GUN[type].length > 0) {
      const g = L.gun!;
      assert.ok(g && g.z1 > g.z0 && g.drum.z > g.z1, at('gun / magazine order'));
      assert.ok(g.drum.z + g.drum.len / 2 < tail, at('magazine past the tail'));
    } else assert.equal(L.gun, null, at('a gun on a jet with none'));
    // fuselage tank: behind the cockpit, inside the body's length
    const ft = L.fuselageTank!;
    assert.ok(ft && ft.z0 > v.cockpitEye.z && ft.z1 > ft.z0 + 0.5 && ft.z1 <= tail, at('fuselage tank stations'));
    assert.equal(ft.full, !!spec.rocket, at('only the rocket plane is all tank'));
    // wing tanks: between the spars, outboard of the fuselage side, inside the wing
    if (spec.rocket) assert.equal(L.wingTank, null, at('wing tanks on the X-15'));
    else {
      const wt = L.wingTank!;
      assert.ok(wt && wt.length > 2, at('no wing tank'));
      const xs = [...v.wingSections].sort((a, b) => a.x - b.x);
      for (const s of wt) {
        const w = xray.wingAt(xs, s.x);
        assert.ok(s.zf >= w.le - 1e-6 && s.zb <= w.te + 1e-6 && s.zb > s.zf, at(`wing tank outside the chord at x ${s.x.toFixed(2)}`));
        assert.ok(s.x <= tip * xray.WING_TANK_SPAN + 0.2 + 1e-6, at('wing tank past its span'));
        assert.ok(s.h > 0 && s.h < (w.te - w.le) * w.t, at('wing tank thicker than the wing'));
      }
      const root = xray.wingAt(xs, xs[0].x);
      assert.ok(wt[0].x >= builder.sectionAt(secs, (root.le + root.te) / 2).w, at('wing tank inside the fuselage'));
    }
    // the meshes build with no NaN, and a callout for each system
    const parts = xray.buildXrayParts(v, spec);
    let n = 0;
    parts.group.traverse((o) => {
      const g = (o as { geometry?: { attributes: { position: { array: ArrayLike<number> } } } }).geometry;
      if (!g) return;
      const arr = g.attributes.position.array;
      for (let i = 0; i < arr.length; i++) assert.ok(Number.isFinite(arr[i]), at('NaN in an x-ray mesh'));
      n++;
    });
    // (engines and fuel on every jet; radar, gun and wing tanks where it has them)
    const want = L.engines.length + 1 + (L.radar ? 2 : 0) + (L.gun ? 2 : 0) + (L.wingTank ? 2 : 0);
    assert.equal(n, want, at(`${n} x-ray meshes, expected ${want}`));
    const kinds = new Set(parts.labels.map((l) => l.kind));
    for (const k of ['engine', 'fuel', 'crew'] as const) assert.ok(kinds.has(k), at(`no ${k} callout`));
    for (const l of parts.labels) assert.ok(!/\s\(|undefined|NaN/.test(l.title + l.detail), at(`callout "${l.title} ${l.detail}"`));
  }
});

test('every engine, radar and gun has a size and a note; the unpublished ones say GUESS', async () => {
  const { xray, specs } = await load();
  for (const t of specs.AIRCRAFT_TYPES) {
    const e = xray.XRAY_ENGINE[t];
    assert.ok(e.length > 1.5 && e.length < 8 && e.dia > 0.5 && e.dia < 1.6 && e.note.length > 5, t);
    assert.ok(xray.XRAY_RADAR[t].note.length > 3 && xray.XRAY_GUN[t].note.length > 3, t);
  }
  for (const t of ['MIG31', 'J20'] as const) assert.match(xray.XRAY_ENGINE[t].note, /GUESS/);
});

test('` is the x-ray key: the weapon cycle moves to 5, saved keys move over once', async () => {
  const { DEFAULT_BINDINGS } = await import('../../src/core/input');
  const { moveKeyToXray } = await import('../../src/core/settings');
  assert.deepEqual(DEFAULT_BINDINGS.xray, ['Backquote']);
  assert.deepEqual(DEFAULT_BINDINGS.cycleWeapon, ['Digit5']);
  const owners = Object.entries(DEFAULT_BINDINGS).filter(([, keys]) => keys.includes('Backquote')).map(([a]) => a);
  assert.deepEqual(owners, ['xray']);
  type B = Parameters<typeof moveKeyToXray>[0];
  const fresh = () => JSON.parse(JSON.stringify(DEFAULT_BINDINGS)) as B;
  // saved before the x-ray: ` on the weapon cycle
  let b = fresh();
  b.cycleWeapon = ['Backquote'];
  moveKeyToXray(b);
  assert.deepEqual(b.cycleWeapon, ['Digit5']);
  assert.deepEqual(b.xray, ['Backquote']);
  // the weapon cycle had a second key: it keeps that one only
  b = fresh();
  b.cycleWeapon = ['Backquote', 'KeyQ'];
  moveKeyToXray(b);
  assert.deepEqual(b.cycleWeapon, ['KeyQ']);
  // 5 already taken by the player: the weapon cycle is left without a key rather than steal it
  b = fresh();
  b.cycleWeapon = ['Backquote'];
  b.nvg = ['Digit5'];
  moveKeyToXray(b);
  assert.deepEqual(b.cycleWeapon, []);
  // the player had put ` on something else: they keep it, the x-ray starts with no key
  b = fresh();
  b.cycleWeapon = ['KeyQ'];
  b.map = ['Backquote'];
  moveKeyToXray(b);
  assert.deepEqual(b.map, ['Backquote']);
  assert.deepEqual(b.xray, []);
});

test('the spec sheet has every row filled, in both units', async () => {
  const { specRows } = await import('../../src/ui/hud/xrayPanel');
  const { AIRCRAFT_TYPES, SPECS } = await import('../../src/aircraft/specs');
  for (const t of AIRCRAFT_TYPES)
    for (const metric of [false, true]) {
      const rows = specRows(SPECS[t], metric);
      assert.ok(rows.length > 20, t);
      for (const [k, v] of rows) assert.ok(k && (v === undefined || (v.length > 0 && !/undefined|NaN|Infinity/.test(v))), `${t} ${k}: ${v}`);
    }
});

test('callout names: kept apart on each side, on the screen, flipped at the edge', async () => {
  const { layoutCallouts, CALLOUT_GAP } = await import('../../src/ui/hud/xrayPanel');
  const W = 800, H = 600;
  const pts = [
    { x: 500, y: 300, width: 120 },
    { x: 520, y: 305, width: 120 },
    { x: 540, y: 310, width: 120 },
    { x: 780, y: 200, width: 200 },
    { x: 100, y: 590, width: 90 },
    { x: 120, y: 595, width: 90 },
  ];
  const out = layoutCallouts(pts, W, H);
  for (const side of [true, false]) {
    const ys = out.filter((o) => o.right === side).map((o) => o.ey).sort((a, b) => a - b);
    for (let i = 1; i < ys.length; i++) assert.ok(ys[i] - ys[i - 1] >= CALLOUT_GAP - 1e-9, 'names overlap');
  }
  out.forEach((o, i) => {
    assert.ok(o.ey >= 16 && o.ey <= H - 16, `name ${i} off the screen`);
    const textEnd = o.right ? o.ex + 18 + pts[i].width : o.ex - 18 - pts[i].width;
    assert.ok(textEnd >= 0 && textEnd <= W, `name ${i} runs off the side`);
  });
  assert.equal(out[3].right, false, 'a name at the right edge flips left');
});
