// Santa's sleigh as an airframe: the sleigh (sleigh.ts) and its nine reindeer (reindeer.ts),
// with Rudolph's glowing nose and a pooled sparkle trail (cold air, gold, brighter on boost).
// Unlike the jets it is not built from a shared template: it is animated, and only the
// player (or the hangar) ever has one, so each visual builds its own.

import * as THREE from 'three';
import type { AirframeVisual, MagicRig } from './visual';
import { createSleigh } from './sleigh';
import { createReindeerTeam } from './reindeer';
import { loadSettings } from '../../core/settings';

/** how far ahead of the hitch the team reaches (m) */
export const SLEIGH_TEAM_REACH = 14;

const TRAIL_MAX = 700;
const TRAIL_REDUCED = 160;

let _spark: THREE.Texture | null = null;
/** a soft round glow (shared by every sleigh) */
function sparkTexture(): THREE.Texture {
  if (_spark) return _spark;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,255,255,0.7)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  _spark = new THREE.CanvasTexture(c);
  return _spark;
}

function reducedEffects(): boolean {
  try {
    if (loadSettings().gameplay.reducedEffects) return true;
  } catch {
    /* defaults */
  }
  try {
    return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

const _p = new THREE.Vector3();
const _c = new THREE.Color();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const GOLD = new THREE.Color(1.0, 0.78, 0.3);
const COLD = new THREE.Color(0.75, 0.88, 1.0);
const BOOST = new THREE.Color(1.0, 0.95, 0.75);

export function buildSantaSleigh(v: AirframeVisual): void {
  const sleigh = createSleigh();
  const team = createReindeerTeam();
  v.body.add(sleigh.group);
  team.group.position.copy(sleigh.hitch);
  v.body.add(team.group);
  // the whole rig (sleigh and team) is centred on the aircraft's origin, fore and aft: the chase
  // camera and the hangar's turntable then frame all nine reindeer with the sleigh. The runners
  // stay at y = 0 (the ground contact).
  // (from the meshes alone: the team's pooled particles park their spare points far below)
  v.body.updateMatrixWorld(true);
  const box = new THREE.Box3();
  v.body.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) box.expandByObject(o, false);
  });
  const off = Number.isFinite(box.min.z + box.max.z) ? -(box.min.z + box.max.z) / 2 : 0;
  sleigh.group.position.z += off;
  team.group.position.z += off;
  v.cockpitEye.copy(sleigh.seatEye).add(sleigh.group.position);
  v.noCockpit = true;

  // Rudolph's nose: an additive glow on top of the emissive nose
  const glowMat = new THREE.SpriteMaterial({ map: sparkTexture(), color: 0xff2a1a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
  const glow = new THREE.Sprite(glowMat);
  glow.scale.setScalar(0.9);
  glow.renderOrder = 2;
  // (on Rudolph's head, so it bobs with his gallop; the team's first rig is his)
  const head = team.rigs[0]?.head;
  v.body.updateMatrixWorld(true);
  if (head) {
    const nose = team.group.localToWorld(team.nosePos.clone());
    glow.position.copy(head.worldToLocal(nose));
    head.add(glow);
  } else {
    glow.position.copy(team.nosePos);
    team.group.add(glow);
  }

  // the sparkle trail: one pooled Points cloud in the aircraft's parent space
  const reduced = reducedEffects();
  const N = reduced ? TRAIL_REDUCED : TRAIL_MAX;
  const pos = new Float32Array(N * 3);
  const col = new Float32Array(N * 3);
  const life = new Float32Array(N);
  const max = new Float32Array(N);
  const base = new Float32Array(N * 3);
  const drift = new Float32Array(N * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
  const mat = new THREE.PointsMaterial({ size: 0.55, map: sparkTexture(), vertexColors: true, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, sizeAttenuation: true });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.name = 'sleigh-sparkles';
  let next = 0;
  let carry = 0;
  let time = 0;
  let camDist = 0;
  let frame = 0;

  const emit = (at: THREE.Vector3, color: THREE.Color, ttl: number, spread: number, vel: THREE.Vector3): void => {
    const i = next;
    next = (next + 1) % N;
    pos[i * 3] = at.x + (Math.random() - 0.5) * spread;
    pos[i * 3 + 1] = at.y + (Math.random() - 0.5) * spread;
    pos[i * 3 + 2] = at.z + (Math.random() - 0.5) * spread;
    base[i * 3] = color.r;
    base[i * 3 + 1] = color.g;
    base[i * 3 + 2] = color.b;
    drift[i * 3] = vel.x + (Math.random() - 0.5) * 1.5;
    drift[i * 3 + 1] = vel.y - 0.6 + (Math.random() - 0.5) * 1.5;
    drift[i * 3 + 2] = vel.z + (Math.random() - 0.5) * 1.5;
    life[i] = max[i] = ttl * (0.7 + Math.random() * 0.6);
  };

  const rig: MagicRig = {
    setDistance(d: number) {
      camDist = d;
    },
    update(dt: number) {
      const fm = v.ac.fm;
      const speed = fm.tas;
      const boost = fm.magicBoost;
      time += dt;
      frame++;
      // the reindeer gallop every frame only when near the camera; further off, a few times a second
      const every = camDist < 400 ? 1 : camDist < 2500 ? 4 : 0;
      if (every > 0 && frame % every === 0) {
        sleigh.update(time, speed);
        team.update(time, speed, boost);
      }
      // Rudolph's nose pulses (and blazes on boost)
      const pulse = 1 + 0.15 * Math.sin(time * 3.1);
      glow.scale.setScalar((0.9 + 0.8 * boost) * pulse);
      glowMat.opacity = reduced ? 0.6 : 0.85;

      // the trail
      const parent = v.root.parent;
      if (parent && points.parent !== parent) parent.add(points);
      if (!parent) return;
      if (v.ac.alive && camDist < 6000 && (speed > 15 || boost > 0.05)) {
        const rate = (reduced ? 40 : 160) * (0.4 + Math.min(1, speed / 250) * 0.6 + boost * 2);
        carry += rate * dt;
        let n = Math.floor(carry);
        carry -= n;
        n = Math.min(n, 60);
        const back = _p;
        const coldV = _v1.copy(fm.vel).multiplyScalar(0.04);
        const goldV = _v2.copy(fm.vel).multiplyScalar(0.02);
        for (let k = 0; k < n; k++) {
          const which = Math.random();
          if (which < 0.45) {
            // off the runners' tails: cold air
            back.set((Math.random() < 0.5 ? -1 : 1) * 1.6, 0.3, 3.6 + off).applyQuaternion(v.root.quaternion).add(v.root.position);
            emit(back, boost > 0.3 ? BOOST : COLD, 1.4, 0.6, coldV);
          } else {
            // gold sparkles shed from the hooves along the team
            const z = team.group.position.z - Math.random() * SLEIGH_TEAM_REACH;
            back.set((Math.random() - 0.5) * 1.6, sleigh.hitch.y - 0.8 + Math.random() * 0.6, z).applyQuaternion(v.root.quaternion).add(v.root.position);
            emit(back, boost > 0.3 ? BOOST : GOLD, 1.8, 0.8, goldV);
          }
        }
      } else carry = 0;
      for (let i = 0; i < N; i++) {
        if (life[i] <= 0) {
          col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = 0;
          continue;
        }
        life[i] -= dt;
        const k = Math.max(0, life[i] / max[i]);
        // twinkle as they fade
        const tw = k * (0.65 + 0.35 * Math.sin(time * 25 + i));
        _c.setRGB(base[i * 3] * tw, base[i * 3 + 1] * tw, base[i * 3 + 2] * tw);
        col[i * 3] = _c.r;
        col[i * 3 + 1] = _c.g;
        col[i * 3 + 2] = _c.b;
        pos[i * 3] += drift[i * 3] * dt;
        pos[i * 3 + 1] += drift[i * 3 + 1] * dt;
        pos[i * 3 + 2] += drift[i * 3 + 2] * dt;
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.color.needsUpdate = true;
      mat.size = 0.55 + 0.5 * boost;
    },
    dispose() {
      points.removeFromParent();
      geo.dispose();
      mat.dispose();
      glowMat.dispose();
      sleigh.dispose();
      team.dispose();
    },
  };
  v.magic = rig;
}
