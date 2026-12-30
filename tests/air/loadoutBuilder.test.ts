// The custom loadout (src/aircraft/loadoutBuilder.ts): the hangar's CUSTOM BUILD, what hangs on each hardpoint
// chosen by the player. Checked in Node: every preset is a valid build as it is, the rules (pylon stores, quad
// racks' lower rails, the Super Hornet's dual racks, mirroring), every store a station offers is drawn on the
// jet clear of its skin, the build reaches the jet, and the settings keep the builds across a reload.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AIRCRAFT_TYPES, SPECS, type StoreType } from '../../src/aircraft/specs';
import { BUILD_ID, Build, blocker, canBuild, findLoadout, hardpoints, mirrorOf, offered, place, railAbove, sanitize, savedBuild, saveBuild, summary, useBuilds } from '../../src/aircraft/loadoutBuilder';
import { jetRacks, skinHeight } from '../../src/aircraft/models/racks';
import { storeCenterX, storeCenterY, storeRadius } from '../../src/aircraft/models/stores';
import { perJet } from '../../src/core/settings';
import { isBomb } from '../../src/weapons/weaponSpecs';
import { Aircraft } from '../../src/aircraft/aircraft';

const F15 = SPECS.F15EX;
const at = (id: number) => F15.stations.find((d) => d.id === id)!;

/** a fresh place for builds (no browser storage) */
function memory(): Record<string, Record<string, StoreType>> {
  const m: Record<string, Record<string, StoreType>> = {};
  useBuilds(m, () => undefined);
  return m;
}

test('every preset of every jet is a valid build, unchanged', () => {
  for (const type of AIRCRAFT_TYPES) {
    const spec = SPECS[type];
    for (const lo of spec.loadouts) assert.deepEqual(sanitize(spec, lo.stores), lo.stores, `${type} ${lo.id}`);
  }
});

test('a station offers only what this jet can use: its own two missiles, tanks and bombs', () => {
  for (const type of AIRCRAFT_TYPES) {
    const spec = SPECS[type];
    for (const d of spec.stations)
      for (const s of offered(spec, d)) {
        assert.ok(d.allowed.includes(s), `${type} ${d.label}: ${s} is not on the station's list`);
        assert.ok(s === 'TANK' || isBomb(s) || s === spec.missiles.radar || s === spec.missiles.ir, `${type} ${d.label}: ${s} cannot be fired by this jet`);
      }
  }
  // (the Gripen's pylons could take AMRAAMs, but the Gripen fires Meteors)
  assert.ok(!SPECS.GRIPEN.stations.some((d) => offered(SPECS.GRIPEN, d).includes('AIM120D')));
  assert.equal(canBuild(SPECS.SR71), false, 'the SR-71 carries nothing');
});

test('F-15EX inner wing pylon: an AIM-120D, an AIM-9X, a fuel tank or a GBU-31, with rails beside and below', () => {
  assert.deepEqual(offered(F15, at(3)).sort(), ['AIM120D', 'AIM9X', 'GBU31', 'TANK']);
  const inner = hardpoints(F15).find((h) => h.stations.some((d) => d.id === 3))!;
  assert.equal(inner.name, 'LEFT WING INBOARD');
  assert.deepEqual(inner.stations.map((d) => d.id).sort((a, b) => a - b), [3, 4, 14, 15]);
  // every station of every jet is on exactly one hardpoint
  for (const type of AIRCRAFT_TYPES) {
    const spec = SPECS[type];
    const seen = hardpoints(spec).flatMap((h) => h.stations.map((d) => d.id));
    assert.equal(new Set(seen).size, seen.length, `${type}: a station on two hardpoints`);
    assert.deepEqual(seen.sort((a, b) => a - b), spec.stations.filter((d) => offered(spec, d).length).map((d) => d.id).sort((a, b) => a - b), `${type}: stations missing`);
  }
});

test('the quad rack: a lower rail needs a missile above it; a pylon tank or bomb takes the lower rails off', () => {
  assert.equal(railAbove(F15, at(14))?.id, 3);
  assert.equal(railAbove(F15, at(15))?.id, 4);
  assert.match(blocker(F15, {}, 14, 'AIM120D') ?? '', /missile on the rail above/);
  let b: Build = { 3: 'AIM120D', 4: 'AIM120D', 14: 'AIM120D', 15: 'AIM120D' };
  assert.deepEqual(sanitize(F15, b), b);
  // a tank on the pylon: the lower pair comes off, the inner rail's missile stays (as on the ferry preset)
  const r = place(F15, b, 3, 'TANK');
  assert.deepEqual(r.build, { 3: 'TANK', 4: 'AIM120D' });
  assert.deepEqual(r.removed.sort(), [14, 15]);
  // a bomb too
  b = place(F15, { 3: 'AIM120D', 4: 'AIM120D', 14: 'AIM120D', 15: 'AIM120D' }, 3, 'GBU31').build;
  assert.deepEqual(b, { 3: 'GBU31', 4: 'AIM120D' });
  // emptying the rail above takes its lower rail off with it
  assert.deepEqual(place(F15, { 3: 'AIM120D', 4: 'AIM120D', 14: 'AIM120D', 15: 'AIM120D' }, 4, null).build, { 3: 'AIM120D', 14: 'AIM120D' });
});

test('the Super Hornet: each pylon takes one store (no twin racks since fa18 v3); two bombs keep their pylons', () => {
  const H = SPECS.FA18EF;
  const r = place(H, { 3: 'AIM120D', 4: 'AIM120D' }, 4, 'TANK');
  assert.deepEqual(r.build, { 3: 'AIM120D', 4: 'TANK' });
  assert.deepEqual(r.removed, []);
  assert.deepEqual(sanitize(H, { 3: 'GBU32', 4: 'GBU32' }), { 3: 'GBU32', 4: 'GBU32' });
});

test('one kind of bomb per build (the jet drops one kind)', () => {
  const V = SPECS.F16C;
  const r = place(V, { 3: 'GBU31', 4: 'GBU31', 6: 'GBU31', 7: 'GBU31' }, 4, 'GBU32');
  assert.deepEqual(r.build, { 4: 'GBU32' });
  assert.deepEqual(r.removed.sort(), [3, 6, 7]);
  assert.deepEqual(sanitize(SPECS.GRIPEN, { 3: 'GBU39', 8: 'PAVEWAY4' }), { 3: 'GBU39' });
});

test('mirroring: a change on one wing is made on the other', () => {
  for (const type of AIRCRAFT_TYPES) {
    const spec = SPECS[type];
    for (const d of spec.stations) {
      const m = mirrorOf(spec, d);
      if (m) assert.equal(mirrorOf(spec, m), d, `${type} ${d.label}: mirror of the mirror`);
    }
  }
  const b = place(F15, {}, 1, 'AIM9X', true).build;
  assert.deepEqual(b, { 1: 'AIM9X', 13: 'AIM9X' });
  assert.deepEqual(place(F15, b, 13, null, true).build, {});
  // the centreline has no mirror
  assert.deepEqual(place(F15, {}, 7, 'TANK', true).build, { 7: 'TANK' });
});

test('every store each station offers is drawn on its own rack, clear of the skin, nothing NaN', () => {
  for (const type of AIRCRAFT_TYPES) {
    const spec = SPECS[type];
    for (const def of spec.stations) {
      if (def.mount === 'internal') continue;
      for (const store of offered(spec, def)) {
        // a lower rail is drawn with the missile above it
        const above = railAbove(spec, def);
        const loaded = [...(above ? [{ def: above, store: spec.missiles.radar }] : []), { def, store }];
        const rk = jetRacks(spec, loaded);
        if (rk.geo) {
          const a = rk.geo.attributes.position.array;
          for (let i = 0; i < a.length; i++) assert.ok(Number.isFinite(a[i]), `${type} ${def.label} ${store}: NaN in the rack`);
          assert.ok(rk.handled.has(def.id), `${type} ${def.label} ${store}: no rack drawn`);
        }
        if (def.mount === 'semi-recessed' || def.mount === 'conformal') continue;
        // (the Gripen's wingtip missiles ride on the outer face of the pod, beside it and not under it)
        if (type === 'GRIPEN' && (def.label === 'LWT' || def.label === 'RWT')) continue;
        const top = storeCenterY(def, store) + storeRadius(store);
        const skin = skinHeight(type, def.rack ?? def.pos[0], def.pos[2]);
        if (skin === null) continue;
        assert.ok(top <= skin + 0.02, `${type} ${def.label} ${store}: top ${top.toFixed(3)} above the skin ${skin.toFixed(3)}`);
        assert.ok(Number.isFinite(storeCenterX(def, store)), `${type} ${def.label} ${store}: x`);
      }
    }
  }
});

test('random builds (every jet, 300 each): what place() makes is always a valid build, and draws', () => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (const type of AIRCRAFT_TYPES) {
    const spec = SPECS[type];
    if (!canBuild(spec)) continue;
    let b: Build = {};
    for (let k = 0; k < 300; k++) {
      const d = spec.stations[Math.floor(rnd() * spec.stations.length)];
      const opts = offered(spec, d);
      const s = rnd() < 0.15 || !opts.length ? null : opts[Math.floor(rnd() * opts.length)];
      b = place(spec, b, d.id, s, rnd() < 0.5).build;
      assert.deepEqual(sanitize(spec, b), b, `${type}: place() made an invalid build`);
      // (two kinds of bomb only where a preset carries them together: the Gripen's strike load)
      for (const [i, x] of Object.entries(b)) for (const [j, y] of Object.entries(b)) if (isBomb(x) && isBomb(y) && x !== y) assert.ok(spec.loadouts.some((l) => l.stores[+i] === x && l.stores[+j] === y), `${type}: two kinds of bomb`);
    }
    const loaded = spec.stations.flatMap((def) => (b[def.id] ? [{ def, store: b[def.id] }] : []));
    const rk = jetRacks(spec, loaded);
    if (rk.geo) for (const v of rk.geo.attributes.position.array as Float32Array) assert.ok(Number.isFinite(v), `${type}: NaN in the racks`);
  }
});

test('the build reaches the jet: saved per jet, cleaned, and the first preset to start from', () => {
  const m = memory();
  // nothing saved yet: the first preset
  assert.deepEqual(findLoadout(F15, BUILD_ID)!.stores, F15.loadouts[0].stores);
  assert.equal(savedBuild('F15EX'), null);
  // a build with something that does not fit (a lower rail with nothing above) is saved without it
  const kept = saveBuild(F15, { 1: 'AIM9X', 13: 'AIM9X', 7: 'TANK', 14: 'AIM120D' });
  assert.deepEqual(kept, { 1: 'AIM9X', 13: 'AIM9X', 7: 'TANK' });
  assert.deepEqual(m.F15EX, { 1: 'AIM9X', 13: 'AIM9X', 7: 'TANK' });
  const lo = findLoadout(F15, BUILD_ID)!;
  assert.equal(lo.id, BUILD_ID);
  assert.match(lo.name, /2× AIM-9X · FUEL TANK/);
  // the jet flies it, and a rearm puts it back
  const ac = new Aircraft('F15EX', 'blue', 'TEST', BUILD_ID);
  assert.equal(ac.countOf('AIM9X'), 2);
  assert.equal(ac.countOf('TANK'), 1);
  assert.equal(ac.selectedWeapon, 'AIM9X');
  ac.stations[0].store = null;
  ac.rearm();
  assert.equal(ac.countOf('AIM9X'), 2);
  // a preset id still finds the preset; an unknown id nothing
  assert.equal(findLoadout(F15, 'eagle-strike')!.id, 'eagle-strike');
  assert.equal(findLoadout(F15, 'nope'), undefined);
  assert.equal(summary({}), 'CLEAN');
});

test('settings keep the per-jet maps across a reload (they used to come back empty)', () => {
  const saved = JSON.parse(JSON.stringify({ F15EX: { 1: 'AIM9X', 7: 'TANK' }, F16C: 'junk', GRIPEN: { 3: 5 } }));
  assert.deepEqual(perJet(saved, (v): v is Record<string, StoreType> => !!v && typeof v === 'object' && Object.values(v as object).every((x) => typeof x === 'string')), { F15EX: { 1: 'AIM9X', 7: 'TANK' } });
  assert.deepEqual(perJet({ F15EX: 'build', F16C: 3 }, (v): v is string => typeof v === 'string'), { F15EX: 'build' });
  assert.deepEqual(perJet(undefined, (v): v is string => typeof v === 'string'), {});
  assert.deepEqual(perJet([1, 2], (v): v is string => typeof v === 'string'), {});
});
