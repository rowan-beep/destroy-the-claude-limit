// Detailed shared components: engine nozzles, intakes with real ducts,
// wheels, landing-gear legs, ejection seats with pilots, antennas, probes.
// All built in the body frame (x right, y up, z aft).

import * as THREE from 'three';
import { PLUMES, type PlumeLook } from './plume';
import { ONE_SIDED } from './inside';
import { dense, lathe, rod, tube, skinRings, offsetLoop, resample, colorize, join, P2, P3, roundBox, strip, stamp } from './kit';

// ---------------------------------------------------------------------------
// Materials shared by every airframe (non-livery parts)
// ---------------------------------------------------------------------------

export interface PartMaterials {
  nozzle: THREE.MeshStandardMaterial;
  /** inside of the nozzle and burner can: sooty, and blind to the sky it cannot see */
  nozzleIn: THREE.MeshStandardMaterial;
  duct: THREE.MeshStandardMaterial;
  darkMetal: THREE.MeshStandardMaterial;
  strut: THREE.MeshStandardMaterial;
  tire: THREE.MeshStandardMaterial;
  hub: THREE.MeshStandardMaterial;
  seat: THREE.MeshStandardMaterial;
  flight: THREE.MeshStandardMaterial;
  helmet: THREE.MeshStandardMaterial;
  visor: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  /** the far wall of a canopy seen through its near wall (back faces) */
  glassBack: THREE.MeshStandardMaterial;
  frame: THREE.MeshStandardMaterial;
  antenna: THREE.MeshStandardMaterial;
  rubber: THREE.MeshStandardMaterial;
  lens: THREE.MeshBasicMaterial;
  formation: THREE.MeshBasicMaterial;
}

let PM: PartMaterials | null = null;

/**
 * The inside of a nozzle is a deep tube the sun barely reaches: most direct
 * light is dropped so the liner reads as a dark, sooty hole rather than a
 * sunlit pipe (the shadow map is far too coarse to catch it).
 */
function nozzleInterior(): THREE.MeshStandardMaterial {
  return burnerMaterial();
}

/**
 * Nozzle interior: the soot-black tube, and the fire in it. Each jet gets its own copy (same shader
 * program) so its afterburner can drive it.
 *
 * After film of an F-15E's and an F-16's engine run with the camera looking in from behind:
 *  - the fire stands at the far end, off the rings of the flame holders, and reaches further aft with more
 *    burner. A first stage is a deep orange disc with rings and soft streaks in it, thin enough to see the
 *    rings and spokes against; full burner is a yellow-white blaze that hides everything behind it;
 *  - the petals behind the throat do not glow. They are lit by the fire, so their soot and steel stay to be seen;
 *  - the pipe round the fire glows orange, in bands. When the burner is cut it dies away through a dull orange.
 *
 * The walls are what is drawn, so each pixel of them looks back towards the eye through the tube, as far as the
 * exit, and adds up the fire on the way: nothing in front of the jet can be covered by it. (Behind the exit the
 * flame of plume.ts takes over.)
 */
export function burnerMaterial(look: PlumeLook = PLUMES.f110): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.3, envMapIntensity: 0.35 });
  // (the far side of a flame holder's ring or hub is meant to let the fire behind it through)
  m.userData[ONE_SIDED] = true;
  const u = {
    /** the burner, and how hot the metal is (it lags the fire), 0..1 */
    burn: { value: 0 },
    heat: { value: 0 },
    dry: { value: 0 },
    /** how much of the hot engine's own glow an eye used to the dark sees, 0 by day */
    night: { value: 0 },
    burnTime: { value: 0 },
    /** the turbine: how far round it is (rad; fans.ts), and whether its vanes are there as shapes (the attribute `turns`) */
    turn: { value: 0 },
    vanes: { value: 0 },
    /** the exit, and the end of the tube */
    zExit: { value: 0 },
    zDeep: { value: -1 },
    /** nozzle axis (x, y) and radius, in the mesh's frame; a flat nozzle's width over its height */
    axisR: { value: new THREE.Vector3(0, 0, 1) },
    flat: { value: 1 },
    /** how wide the fire is (over the radius above) */
    fireR: { value: 1 },
    cLip: { value: new THREE.Vector3(...look.lip) },
    cPipe: { value: new THREE.Vector3(...look.pipe) },
    cFire: { value: new THREE.Vector3(...look.fire) },
  };
  m.userData.burner = u;
  m.onBeforeCompile = (sh) => {
    for (const [k, v] of Object.entries(u)) sh.uniforms[k === 'flat' ? 'flatK' : k] = v;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBurnP;\nvarying vec3 vBurnEye;\nattribute float turns;\nvarying float vTurns;\nuniform float turn;\nuniform vec3 axisR;')
      // (the turbine's vanes go round the pipe's axis)
      .replace('#include <defaultnormal_vertex>', 'if ( turns > 0.5 ) objectNormal.xy = mat2( cos( turn ), sin( turn ), - sin( turn ), cos( turn ) ) * objectNormal.xy;\n#include <defaultnormal_vertex>')
      .replace('#include <morphtarget_vertex>', '#include <morphtarget_vertex>\nvTurns = turns;\nif ( turns > 0.5 ) transformed.xy = axisR.xy + mat2( cos( turn ), sin( turn ), - sin( turn ), cos( turn ) ) * ( transformed.xy - axisR.xy );\nvBurnP = transformed;\nvBurnEye = ( inverse( modelViewMatrix ) * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float burn;
uniform float heat;
uniform float dry;
uniform float night;
uniform float burnTime;
uniform float turn;
uniform float vanes;
varying float vTurns;
uniform float zExit;
uniform float zDeep;
uniform float flatK;
uniform float fireR;
uniform vec3 axisR;
uniform vec3 cLip;
uniform vec3 cPipe;
uniform vec3 cFire;
varying vec3 vBurnP;
varying vec3 vBurnEye;
float bh3( vec3 p ) { p = fract( p * 0.1031 ); p += dot( p, p.zyx + 31.32 ); return fract( ( p.x + p.y ) * p.z ); }
float bvn( vec3 p ) {
  vec3 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( mix( bh3( i ), bh3( i + vec3( 1, 0, 0 ) ), f.x ), mix( bh3( i + vec3( 0, 1, 0 ) ), bh3( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
              mix( mix( bh3( i + vec3( 0, 0, 1 ) ), bh3( i + vec3( 1, 0, 1 ) ), f.x ), mix( bh3( i + vec3( 0, 1, 1 ) ), bh3( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
}`,
      )
      .replace(
        '#include <lights_fragment_end>',
        '#include <lights_fragment_end>\n  reflectedLight.directDiffuse *= 0.14;\n  reflectedLight.directSpecular *= 0.14;',
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
  // what the fire in front of this wall sends to the eye, and how much of the wall still shows through it
  vec3 fireE = vec3( 0.0 );
  float fireT = 1.0;
  {
    float deep = max( 0.01, zExit - zDeep );
    float h = clamp( ( zExit - vBurnP.z ) / deep, 0.0, 1.0 );
    // the turbine behind the flame holders: its blades go round
    vec2 g = ( vBurnP.xy - axisR.xy ) * vec2( 1.0 / flatK, flatK ) / axisR.z;
    float gr = length( g ) / fireR, at = atan( g.y, g.x ) - turn;
    float sharp = ( 0.5 + 0.5 * cos( at * 30.0 ) ) * ( 1.0 - smoothstep( 0.6, 2.5, length( vec2( dFdx( g.x ), dFdy( g.y ) ) ) * 30.0 / max( gr, 0.1 ) ) );
    float end = smoothstep( 0.62, 1.0, h ), face = 0.0;
    #ifdef USE_COLOR
      // (only the dark face at the very end is the turbine: the darkest grey there is in a pipe, square to its axis)
      vec3 fn = normalize( cross( dFdx( vBurnP ), dFdy( vBurnP ) ) );
      face = ( 1.0 - smoothstep( 0.0085, 0.0105, vColor.r ) ) * smoothstep( 0.92, 0.96, h ) * smoothstep( 0.12, 0.3, gr ) * step( 0.9, abs( fn.z ) );
      diffuseColor.rgb += vec3( 0.12, 0.11, 0.1 ) * face * sharp * ( 1.0 - vanes );
    #endif
    // how much of the glow there comes between the blades (what is not the turbine, as the cone in the middle, stands still)
    float vane = mix( mix( 0.78, mix( 1.05 - 0.6 * sharp, 1.0, vanes ), face ), 0.45, step( 0.5, vTurns ) );
    // (at military power only a faint glow deep in the can: in daylight photos the inside of a
    // nozzle reads dark, the flame holders grey against the black can)
    totalEmissiveRadiance += mix( cLip, cPipe, h ) * dry * ( 0.0003 + 0.003 * h * h );
    if ( night > 0.002 ) {
      // in the dark: no light of a flame, but hot metal. At the far end of the pipe the turbine's vanes glow a dull
      // orange round its dark cone, the flame holders stand black before them, and the pipe takes a little of it
      float core = smoothstep( 0.1, 0.3, gr );
      float dim = 0.0;
      #ifdef USE_COLOR
        dim = step( 0.035, vColor.r ) * smoothstep( 0.55, 0.75, h );
      #endif
      vec3 ember = mix( vec3( 1.0, 0.1, 0.008 ), vec3( 1.0, 0.23, 0.032 ), end * night );
      totalEmissiveRadiance += ember * night * ( 0.1 * h * h * h * h + 0.27 * end * ( 0.06 + 0.94 * core ) * ( 1.2 - 0.75 * min( gr, 1.0 ) ) * vane ) * ( 1.0 - 0.75 * dim );
    }
    if ( burn + heat > 0.002 ) {
      float b = clamp( burn, 0.0, 1.3 ), b1 = min( b, 1.0 );
      vec2 sq = vec2( 1.0 / flatK, flatK ) / axisR.z;
      vec2 w = ( vBurnP.xy - axisR.xy ) * sq;
      float fl = 0.94 + 0.04 * sin( burnTime * 53.0 ) + 0.03 * sin( burnTime * 31.0 );
      // flame holder gutters and spokes (lighter soot colour, deep in the can) stand dark before the fire
      #ifdef USE_COLOR
        float holder = step( 0.035, vColor.r ) * smoothstep( 0.55, 0.75, h );
      #else
        float holder = 0.0;
      #endif
      // the walls: the petals lit by the fire at the end of the tube, the pipe round it aglow in bands
      float pipe = smoothstep( 0.24, 0.5, h );
      float band = 0.85 + 0.15 * sin( vBurnP.z * 41.0 + 1.5 * bvn( vec3( w * 2.0, vBurnP.z * 3.0 ) ) );
      totalEmissiveRadiance += ( diffuseColor.rgb + 0.012 ) * mix( cLip, cPipe, 0.25 + 0.4 * b1 ) * b * fl * mix( 1.0, 5.0, smoothstep( 0.0, 0.32, h ) );
      totalEmissiveRadiance += mix( vec3( 1.0, 0.13, 0.015 ), cLip, smoothstep( 0.3, 1.0, max( heat, b1 * 3.0 ) ) ) * heat * ( 0.05 * b1 * b1 + pipe * ( 0.16 + 0.5 * heat * h ) * band ) * ( 1.0 - 0.7 * holder ) * mix( 1.0, vane, end );
      // the fire (looked for no further aft than it gets)
      float lowK = mix( 0.62, 0.02, b1 );
      vec3 ray = vBurnEye - vBurnP;
      float far = length( ray );
      ray /= far;
      float reach = ray.z > 0.0 ? min( far, ( zExit - vBurnP.z - deep * lowK ) / max( ray.z, 1e-3 ) ) : min( far, deep );
      if ( reach > 0.0 && b > 0.002 ) {
        float dt = reach / 16.0;
        float t = dt * fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
        for ( int i = 0; i < 16; i ++ ) {
          vec3 p = vBurnP + ray * t;
          t += dt;
          float k = ( zExit - p.z ) / deep;
          vec2 q = ( p.xy - axisR.xy ) * sq;
          float r = length( q ) / fireR;
          // it comes off the holders in rings, and is torn into streaks that run aft
          float n = bvn( vec3( q * 3.2, p.z * 1.7 - burnTime * 15.0 ) );
          float n2 = bvn( vec3( q * 8.0 + 5.0, p.z * 2.6 - burnTime * 23.0 ) );
          float ring = 0.5 + 0.5 * cos( ( r + 0.05 * n ) * 21.0 );
          float body = smoothstep( lowK, mix( 1.0, 0.62, b1 ), k );
          float gas = body * ( 1.0 - smoothstep( 0.75, 1.3, r ) ) * ( 0.45 + 0.75 * n + 0.35 * n2 ) * mix( 1.0, 0.35 + 0.9 * ring, ( flatK > 1.1 ? 0.25 : 0.8 ) * smoothstep( 0.3, 0.9, k ) * ( 1.0 - 0.55 * b1 ) );
          float a = 1.0 - exp( - gas * ( 1.1 + 5.4 * b1 ) * dt * 5.0 / deep );
          // hotter with more burner, near the holders, and inwards
          float hot = ( 0.12 + 0.88 * b1 ) * ( 0.55 + 0.5 * k ) * ( 0.55 + 0.6 * n + 0.45 * n2 ) * ( 1.15 - 0.42 * r * r );
          vec3 c = mix( mix( cLip, cPipe, smoothstep( 0.2, 0.66, hot ) ), cFire, smoothstep( 0.6, 1.3, hot ) );
          fireE += fireT * a * c * ( 0.45 + 1.3 * hot ) * fl;
          fireT *= 1.0 - a;
        }
        fireE *= 1.0 + 0.25 * max( 0.0, b - 1.0 );
      }
    }
  }`,
      )
      .replace('#include <opaque_fragment>', 'outgoingLight = outgoingLight * fireT + fireE;\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'nozzle-burner-v11';
  return m;
}

/**
 * Canopy glass the way it looks on a real jet: almost clear looking straight
 * through it (you see the seats and the pilot), turning into a mirror of the
 * sky and hangar toward the edges, where you look across the curve (Fresnel).
 * Works on clones too: call it again on a copied material.
 */
export function glassify<T extends THREE.MeshStandardMaterial>(m: T, edge = 0.88): T {
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <opaque_fragment>',
      `{
        float glassCos = clamp( abs( dot( normalize( vViewPosition ), normal ) ), 0.0, 1.0 );
        float glassFr = pow( 1.0 - glassCos, 3.0 );
        diffuseColor.a = mix( diffuseColor.a, ${edge.toFixed(3)}, glassFr );
      }
      #include <opaque_fragment>`,
    );
  };
  m.customProgramCacheKey = () => `glass-fresnel-${edge.toFixed(3)}`;
  return m;
}

export interface AcrylicOptions {
  /** absorption along the path through one wall, looking straight through it */
  absorb: number;
  /** the faint glow of light scattered in the glass and its coatings (times the material colour) */
  haze: number;
  /** smudges, wipe swirls and dust that light up when the sun is on them */
  smudge: number;
  /** body z over which the glass's tail dissolves into the skin under it (none if unset) */
  fade?: [number, number];
}

/**
 * Stretched-acrylic canopy glass seen from outside, built like the real thing:
 *
 * - what lies behind it (seats, pilots, the far wall) shows through, dimmed only by the
 *   light lost to reflection at its surfaces and absorbed along the slant path through
 *   the wall (Fresnel for n = 1.49, Beer-Lambert absorption) -- so it is nearly clear
 *   looking straight in and turns into a mirror of the sky and the ground toward the sill
 * - the reflections are added on top at full strength instead of being faded with the glass,
 *   and both walls reflect: you see the sky in the near wall and, fainter, in the far one
 * - a tinted haze of scattered light and a pattern of smudges and wipe swirls that only
 *   show when the light catches them, and slightly blur the reflections where they are
 *
 * Drawn with normal blending, the colour written un-premultiplied so the haze of distant air
 * mixes in correctly. The far wall is a second, back-face copy (`glassBack`) drawn first.
 */
export function acrylic<T extends THREE.MeshStandardMaterial>(m: T, o: AcrylicOptions = { absorb: 0.07, haze: 0.05, smudge: 1 }): T {
  m.transparent = true;
  m.depthWrite = false;
  m.userData.acrylic = o;
  const u = {
    glassAcr: { value: new THREE.Vector3(o.absorb, o.haze, o.smudge) },
    glassFade: { value: new THREE.Vector2(...(o.fade ?? [1e6, 1e6 + 1])) },
  };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAcrP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAcrP = transformed;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vAcrP;
        uniform vec3 glassAcr;
        uniform vec2 glassFade;
        float acrHash( vec3 p ) { return fract( sin( dot( p, vec3( 127.1, 311.7, 74.7 ) ) ) * 43758.5453 ); }
        float acrNoise( vec3 p ) {
          vec3 i = floor( p ); vec3 f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
          return mix( mix( mix( acrHash( i ), acrHash( i + vec3( 1, 0, 0 ) ), f.x ), mix( acrHash( i + vec3( 0, 1, 0 ) ), acrHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
                      mix( mix( acrHash( i + vec3( 0, 0, 1 ) ), acrHash( i + vec3( 1, 0, 1 ) ), f.x ), mix( acrHash( i + vec3( 0, 1, 1 ) ), acrHash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
        }
        // smudges and the arcs a cloth leaves wiping the canopy (0..1)
        float acrSmudge( vec3 p ) {
          float blot = acrNoise( p * 3.1 ) * 0.6 + acrNoise( p * 7.3 ) * 0.4;
          blot = smoothstep( 0.55, 0.85, blot );
          float swirl = sin( length( p.xz * vec2( 1.0, 0.6 ) - vec2( 0.3, 0.0 ) ) * 46.0 + acrNoise( p * 5.0 ) * 6.0 );
          swirl = smoothstep( 0.9, 1.0, swirl ) * smoothstep( 0.5, 0.9, acrNoise( p * 2.3 + 4.0 ) );
          float dust = smoothstep( 0.82, 0.95, acrNoise( p * 160.0 ) ) * 0.5;
          return clamp( blot * 0.7 + swirl * 0.6 + dust, 0.0, 1.0 );
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float acrS = acrSmudge( vAcrP ) * glassAcr.z;
        roughnessFactor = clamp( roughnessFactor + acrS * 0.05, 0.0, 1.0 );`,
      )
      .replace(
        '#include <lights_fragment_begin>',
        // a flare or a gun's flash mirrored in the glass is a small bright streak, not a second flare: uncapped, the
        // bloom makes a ball of light of it
        THREE.ShaderChunk.lights_fragment_begin.replace(
          '#if ( NUM_SPOT_LIGHTS > 0 )',
          'reflectedLight.directSpecular = min( reflectedLight.directSpecular, vec3( 1.2 ) );\n#if ( NUM_SPOT_LIGHTS > 0 )',
        ) + '\n{ vec3 s = reflectedLight.directSpecular; reflectedLight.directSpecular = s * min( 1.0, 3.0 / max( max( s.r, max( s.g, s.b ) ), 1e-3 ) ); } // (the sun\'s glint too)',
      )
      .replace(
        '#include <opaque_fragment>',
        `{
          float cosT = clamp( abs( dot( normalize( vViewPosition ), normal ) ), 0.0, 1.0 );
          float sinR = sqrt( max( 0.0, 1.0 - cosT * cosT ) ) / 1.49;
          float cosR = sqrt( 1.0 - sinR * sinR );
          float Fs = 0.039 + 0.961 * pow( 1.0 - cosT, 5.0 );
          float trans = ( 1.0 - Fs ) * ( 1.0 - Fs ) * exp( -glassAcr.x / cosR );
          // the far wall (seen from inside the bubble) mirrors the dim cockpit, not the open sky
          float wall = gl_FrontFacing ? 1.0 : 0.3;
          vec3 haze = totalDiffuse * ( glassAcr.y + acrS * 0.025 ) / cosR;
          // (smudges catch the light where the glass mirrors something bright: the sun's glint spreads round them)
          vec3 rgb = totalSpecular * wall * ( 1.0 + 0.7 * ( 1.0 - Fs ) ) * ( 1.0 + acrS * 0.6 ) + haze;
          float a = 1.0 - trans;
          a = clamp( max( a, max( rgb.r, max( rgb.g, rgb.b ) ) ), 0.0, 1.0 ) * opacity;
          // the tail running out flush onto the skin: the glass thins away to nothing
          a *= 1.0 - smoothstep( glassFade.x, glassFade.y, vAcrP.z );
          gl_FragColor = vec4( rgb / max( a, 1e-3 ) * opacity, a );
        }`,
      );
  };
  m.customProgramCacheKey = () => 'acrylic-v2';
  return m;
}

const CANOPY_ACRYLIC: AcrylicOptions = { absorb: 0.12, haze: 0.05, smudge: 1 };

/** Canopy glass (near wall, far wall) whose tail fades out over body z `fade`. */
export function canopyGlass(fade: [number, number]): [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] {
  const o = { ...CANOPY_ACRYLIC, fade };
  const p = { color: 0x9fb6b4, roughness: 0.02, metalness: 0.0, envMapIntensity: 2.8 };
  return [acrylic(new THREE.MeshStandardMaterial(p), o), acrylic(new THREE.MeshStandardMaterial({ ...p, side: THREE.BackSide }), o)];
}

/**
 * Canopy glass (near wall, far wall) with a coloured coating: a metallised film (the J-20's gold
 * tint) colours both what is seen through the glass and the sky it reflects.
 */
export function tintedCanopyGlass(color: number): [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] {
  const p = { color, roughness: 0.02, metalness: 0.0, envMapIntensity: 2.8 };
  return [acrylic(new THREE.MeshStandardMaterial(p), CANOPY_ACRYLIC), acrylic(new THREE.MeshStandardMaterial({ ...p, side: THREE.BackSide }), CANOPY_ACRYLIC)];
}

export function partMaterials(): PartMaterials {
  if (PM) return PM;
  PM = {
    nozzle: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.58, metalness: 0.62 }),
    nozzleIn: nozzleInterior(),
    duct: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.1, side: THREE.DoubleSide }),
    darkMetal: new THREE.MeshStandardMaterial({ color: 0x2b2d30, roughness: 0.5, metalness: 0.8 }),
    strut: new THREE.MeshStandardMaterial({ color: 0xd9dcdf, roughness: 0.35, metalness: 0.55 }),
    tire: new THREE.MeshStandardMaterial({ color: 0x1c1c1d, roughness: 0.92, metalness: 0 }),
    hub: new THREE.MeshStandardMaterial({ color: 0xc8cbce, roughness: 0.4, metalness: 0.6 }),
    seat: new THREE.MeshStandardMaterial({ color: 0x232527, roughness: 0.75, metalness: 0.15 }),
    flight: new THREE.MeshStandardMaterial({ color: 0x5e6247, roughness: 0.9, metalness: 0 }),
    helmet: new THREE.MeshStandardMaterial({ color: 0x6f7263, roughness: 0.55, metalness: 0.05 }),
    visor: new THREE.MeshStandardMaterial({ color: 0x1a1a14, roughness: 0.08, metalness: 0.9 }),
    // (a dielectric, not a metal: clear head-on, reflective at a glancing angle)
    // (stretched acrylic: clear looking in, a mirror of the sky across the curve)
    glass: acrylic(new THREE.MeshStandardMaterial({ color: 0x9fb6b4, roughness: 0.02, metalness: 0.0, envMapIntensity: 2.8 }), CANOPY_ACRYLIC),
    glassBack: acrylic(new THREE.MeshStandardMaterial({ color: 0x9fb6b4, roughness: 0.02, metalness: 0.0, envMapIntensity: 2.8, side: THREE.BackSide }), CANOPY_ACRYLIC),
    frame: new THREE.MeshStandardMaterial({ color: 0x2f3337, roughness: 0.6, metalness: 0.3 }),
    antenna: new THREE.MeshStandardMaterial({ color: 0x4b5054, roughness: 0.6, metalness: 0.3 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x151617, roughness: 0.85, metalness: 0 }),
    lens: new THREE.MeshBasicMaterial({ color: 0xfff4d6 }),
    formation: new THREE.MeshBasicMaterial({ color: 0x7fcf5a, transparent: true, opacity: 0.55 }),
  };
  return PM;
}

// ---------------------------------------------------------------------------
// Engine nozzle: convergent-divergent petals, sawtooth exit, burner can,
// flame holders and the turbine face deep inside.
// ---------------------------------------------------------------------------

export interface NozzleSpec {
  cx: number;
  cy: number;
  /** z where the nozzle leaves the nacelle, and its exit */
  z0: number;
  z1: number;
  /** radius at the nacelle and at the exit */
  r0: number;
  r1: number;
  petals: number;
  /** sawtooth depth of the exit (m) */
  saw: number;
  /**
   * z of a closed bulkhead just ahead of the nozzle (a fuselage loft capped at
   * the nacelle end): the burner can is then built short, aft of it
   */
  floor?: number;
  /**
   * A bare nozzle without external flaps (the F-15's, its 'turkey feathers' taken
   * off): a smooth metal shroud from the nacelle over the first `shroud` of the
   * length, then a ring of ribbed outer flaps with gaps between them closing to the
   * exit, and the light seal tiles of the divergent flaps showing inside the lip.
   */
  bare?: { shroud: number };
}

/**
 * Exit radius of the variable nozzle, as a fraction of the spec's `r1`: fully
 * closed (military power: the petals converge hard) and fully open (idle, a
 * stopped engine, full afterburner: the petals swing out almost straight).
 */
export const NOZZLE_CLOSED = 0.87;
export function nozzleOpenK(s: { r0: number; r1: number }): number {
  return Math.min((s.r0 * 0.99) / s.r1, 1.17);
}

/**
 * The nozzle built fully closed, with a morph target to fully open (same
 * topology, so the petals, actuator rods and liner move together when the
 * mesh's morph influence changes).
 */
export function nozzle(s: NozzleSpec): { outer: THREE.BufferGeometry; inner: THREE.BufferGeometry; area: [number, number] } {
  const k = nozzleOpenK(s);
  const closed = nozzleShape({ ...s, r1: s.r1 * NOZZLE_CLOSED });
  const open = nozzleShape({ ...s, r1: s.r1 * k });
  return { outer: withMorph(closed.outer, open.outer), inner: withMorph(closed.inner, open.inner), area: [NOZZLE_CLOSED, k] };
}

/** Give `base` one absolute morph target: `target`'s positions (and normals). */
export function withMorph(base: THREE.BufferGeometry, target: THREE.BufferGeometry): THREE.BufferGeometry {
  const a = base.attributes.position;
  const b = target.attributes.position;
  if (!a || !b || a.count !== b.count) return base;
  base.morphAttributes.position = [b];
  if (base.attributes.normal && target.attributes.normal) base.morphAttributes.normal = [target.attributes.normal];
  base.morphTargetsRelative = false;
  return base;
}

function nozzleShape(s: NozzleSpec): { outer: THREE.BufferGeometry; inner: THREE.BufferGeometry } {
  if (s.bare) return bareNozzleShape(s, s.bare.shroud);
  const per = dense(6);
  const seg = s.petals * per;
  const rings: P3[][] = [];
  const N = dense(18);
  const L = s.z1 - s.z0;
  // outer: actuator ring at the root, then overlapping petal plates that
  // shingle over each other (a small ledge at every plate edge, growing aft)
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    let r = s.r0 + (s.r1 - s.r0) * (u * u * 0.4 + u * 0.6);
    // actuator / sync ring: a raised band just behind the nacelle joint
    r *= 1 + 0.035 * Math.exp(-Math.pow((u - 0.07) / 0.05, 2));
    const ring: P3[] = [];
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      const k = j % per;
      // plate ledge: each plate rises across its width and drops at the next plate's edge
      const ledge = u > 0.14 ? 1 + (0.004 + 0.016 * u) * (k / (per - 1)) : 1;
      // alternate plates are narrower seals sitting slightly lower
      const seal = u > 0.14 && Math.floor(j / per) % 2 === 1 ? 0.994 : 1;
      const tri = Math.abs((k / per) * 2 - 1); // 1 at seams, 0 mid-plate
      const z = s.z0 + L * u - (u > 0.999 ? s.saw * tri : s.saw * tri * Math.pow(u, 8));
      ring.push([s.cx + Math.cos(a) * r * ledge * seal, s.cy + Math.sin(a) * r * ledge * seal, z]);
    }
    rings.push(ring);
  }
  // lip: roll inward, then back up the inside (divergent flaps)
  const last = rings[rings.length - 1];
  const inset = (k: number, dz: number) =>
    last.map(([x, y, z]) => {
      const dx = x - s.cx;
      const dy = y - s.cy;
      return [s.cx + dx * k, s.cy + dy * k, z + dz] as P3;
    });
  rings.push(inset(0.985, 0.012));
  rings.push(inset(0.955, 0.0));
  const outerRings = rings.slice();
  const hash = (n: number) => {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  };
  const outer = colorize(skinRings(outerRings), (p, c) => {
    const u = Math.min(1, Math.max(0, (p.z - s.z0) / L));
    const a = Math.atan2(p.y - s.cy, p.x - s.cx);
    const plate = Math.floor((((a / (Math.PI * 2)) + 1) % 1) * s.petals);
    const v = 0.9 + 0.2 * hash(plate + s.petals * 7);
    // heat-stained titanium: pale bronze at the root, straw, then blue-violet toward the exit
    const straw = Math.exp(-Math.pow((u - 0.35) / 0.25, 2));
    const blue = Math.max(0, Math.min(1, (u - 0.45) / 0.4));
    let rr = 0.3 + 0.06 * straw - 0.085 * blue;
    let gg = 0.29 + 0.03 * straw - 0.075 * blue;
    let bb = 0.28 - 0.04 * straw - 0.015 * blue;
    // soot at the lip, the ring a little darker
    const soot = Math.max(0, (u - 0.9) / 0.1);
    const ringDark = Math.exp(-Math.pow((u - 0.07) / 0.05, 2)) * 0.12;
    const k2 = v * (1 - 0.45 * soot - ringDark);
    rr *= k2;
    gg *= k2;
    bb *= k2;
    c.setRGB(rr, gg, bb);
  });
  // actuator rods: from the ring onto the petals
  const acts: THREE.BufferGeometry[] = [];
  const nAct = s.petals >= 14 ? 8 : 6;
  for (let k = 0; k < nAct; k++) {
    const a = ((k + 0.5) / nAct) * Math.PI * 2;
    const rA = s.r0 * 1.03;
    const uB = 0.55;
    const rB = (s.r0 + (s.r1 - s.r0) * (uB * uB * 0.4 + uB * 0.6)) * 1.012;
    const g = rod(
      new THREE.Vector3(s.cx + Math.cos(a) * rA, s.cy + Math.sin(a) * rA, s.z0 + L * 0.08),
      new THREE.Vector3(s.cx + Math.cos(a) * rB, s.cy + Math.sin(a) * rB, s.z0 + L * uB),
      0.016,
      0.012,
      6,
    );
    acts.push(colorize(g, (_p, c) => c.setRGB(0.22, 0.21, 0.2)));
  }
  const outerAll = join([outer, ...acts]);
  // inside: divergent flaps, throat, liner with rings, flame holders, turbine
  const capped = s.floor !== undefined;
  const zF = s.floor ?? s.z0 - 1.6;
  const deep = s.z1 - zF;
  const prof: P2[] = capped
    ? [
        [s.r1 * 0.95, s.z1],
        [s.r1 * 0.86, s.z1 - deep * 0.45],
        [s.r1 * 0.8, s.z1 - deep * 0.72],
        [s.r0 * 0.84, zF + 0.01],
      ]
    : [
        [s.r1 * 0.95, s.z1],
        [s.r1 * 0.86, s.z1 - L * 0.45],
        [s.r1 * 0.8, s.z1 - L * 0.7],
        [s.r0 * 0.9, s.z0 - 0.05],
        [s.r0 * 0.9, s.z0 - 1.1],
        [s.r0 * 0.86, s.z0 - 1.6],
      ];
  const liner = colorize(lathe(prof, seg, s.cx, s.cy), (p, c) => {
    // heat-stained flaps at the exit, sooting over quickly toward the burner can
    // (linear values: 0.08 is a mid grey on screen, 0.012 near black)
    const d = (s.z1 - p.z) / deep;
    const k = 0.012 + 0.07 * Math.exp(-d * 4);
    c.setRGB(k, k * 0.94, k * 0.86);
  });
  const parts: THREE.BufferGeometry[] = [liner];
  // liner rings (only where the can runs deep)
  if (!capped) {
    for (let k = 0; k < 4; k++) {
      const z = s.z0 - 0.15 - k * 0.28;
      const t = new THREE.TorusGeometry(s.r0 * 0.88, 0.012, 5, seg);
      t.translate(s.cx, s.cy, z);
      parts.push(colorize(strip(t), (_p, c) => c.setRGB(0.03, 0.03, 0.03)));
    }
  }
  // flame holders (concentric V-gutters) and radial spokes
  const zH = capped ? zF + 0.1 : s.z0 - 1.25;
  for (const rr of [0.35, 0.62]) {
    const t = new THREE.TorusGeometry(s.r0 * rr, 0.02, 5, seg);
    t.translate(s.cx, s.cy, zH);
    parts.push(colorize(strip(t), (_p, c) => c.setRGB(0.05, 0.047, 0.044)));
  }
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2;
    const g = rod(
      new THREE.Vector3(s.cx + Math.cos(a) * s.r0 * 0.12, s.cy + Math.sin(a) * s.r0 * 0.12, zH),
      new THREE.Vector3(s.cx + Math.cos(a) * s.r0 * 0.8, s.cy + Math.sin(a) * s.r0 * 0.8, zH),
      0.012,
      0.012,
      4,
    );
    parts.push(colorize(g, (_p, c) => c.setRGB(0.045, 0.042, 0.04)));
  }
  // turbine exit cone and the dark face behind it (facing aft, out of the nozzle)
  const cone = lathe(
    capped
      ? [
          [0.001, zF + 0.3],
          [s.r0 * 0.16, zF + 0.14],
          [s.r0 * 0.22, zF + 0.02],
        ]
      : [
          [0.001, s.z0 - 0.95],
          [s.r0 * 0.18, s.z0 - 1.2],
          [s.r0 * 0.24, s.z0 - 1.55],
        ],
    24,
    s.cx,
    s.cy,
  );
  parts.push(colorize(cone, (_p, c) => c.setRGB(0.025, 0.025, 0.025)));
  const disc = new THREE.CircleGeometry(capped ? s.r0 * 0.85 : s.r0 * 0.86, seg);
  disc.translate(s.cx, s.cy, capped ? zF + 0.005 : s.z0 - 1.58);
  parts.push(colorize(strip(disc), (_p, c) => c.setRGB(0.008, 0.008, 0.008)));
  return { outer: outerAll, inner: join(parts.map((g) => g)) };
}

/**
 * The bare nozzle (see NozzleSpec.bare): the outer shell is its own; the burner
 * can inside is the standard one.
 */
function bareNozzleShape(s: NozzleSpec, shroud: number): { outer: THREE.BufferGeometry; inner: THREE.BufferGeometry } {
  const per = dense(8);
  const seg = s.petals * per;
  const L = s.z1 - s.z0;
  const zs = s.z0 + L * shroud;
  // the flaps' root radius, just inside the shroud's trailing edge
  const rF = s.r0 * 0.94;
  const flap = (u: number) => {
    const t = (u - shroud) / (1 - shroud);
    return rF + (s.r1 - rF) * (t * 0.55 + t * t * 0.45);
  };
  const hash = (n: number) => {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  };
  const v = (j: number) => 0.92 + 0.16 * hash(Math.floor(j / per) + s.petals * 7);
  const rib = (f: number) => Math.exp(-Math.pow((f - 0.14) / 0.07, 2)) + Math.exp(-Math.pow((f - 0.86) / 0.07, 2));
  const rings: P3[][] = [];
  const cols: number[] = [];
  // the shroud: dull sooty metal (dark in the photos), straw-tinted toward its edge, a darker joint band a third of the way back
  const nS = dense(6);
  const shroudRing = (z: number, r: number, k: number, heat: number) => {
    const ring: P3[] = [];
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      ring.push([s.cx + Math.cos(a) * r, s.cy + Math.sin(a) * r, z]);
      cols.push((0.25 + 0.02 * heat) * k, (0.255 + 0.01 * heat) * k, (0.27 - 0.03 * heat) * k);
    }
    rings.push(ring);
  };
  for (let i = 0; i <= nS; i++) {
    const u = i / nS;
    const bandK = Math.exp(-Math.pow((u - 0.36) / 0.06, 2));
    shroudRing(s.z0 + L * shroud * u, s.r0 * (1 - 0.025 * u) * (1 + 0.009 * bandK), 0.98 - 0.25 * bandK, Math.max(0, (u - 0.5) / 0.5));
  }
  // its trailing edge: a small step down onto the flaps (a dark face)
  shroudRing(zs + 0.004, s.r0 * 0.966, 0.35, 1);
  // the flaps: recessed black gaps at the seams, raised lighter ribs along both edges, pointed tips
  const nF = dense(8);
  for (let i = 0; i <= nF; i++) {
    const u = shroud + ((1 - shroud) * i) / nF;
    const r = flap(u), z = i === 0 ? zs + 0.008 : s.z0 + L * u;
    const soot = 1 - 0.35 * Math.max(0, (i / nF - 0.75) / 0.25);
    const ring: P3[] = [];
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      const k = j % per, f = k / per;
      const rr = r * (1 - (k === 0 ? 0.03 : 0) + 0.012 * rib(f));
      const zz = i === nF ? z - s.saw * Math.abs(f * 2 - 1) : z;
      ring.push([s.cx + Math.cos(a) * rr, s.cy + Math.sin(a) * rr, zz]);
      const base = k === 0 ? 0.03 : 0.12 + 0.07 * rib(f);
      const kk = v(j) * soot;
      cols.push(base * kk * 1.05, base * kk, base * kk * 0.94);
    }
    rings.push(ring);
  }
  // the lip rolls inside: the divergent flaps' liners (light, heat-bleached seal tiles with dark seams),
  // forward from the exit, darkening going in
  const last = rings[rings.length - 1];
  for (const [kr, dz, lit] of [[0.975, 0.006, 0.5], [0.95, -0.006, 0.95], [0.9, -0.1, 1], [0.84, -0.2, 0.8], [0.79, -0.3, 0.35]] as [number, number, number][]) {
    rings.push(last.map(([x, y, z]) => [s.cx + (x - s.cx) * kr, s.cy + (y - s.cy) * kr, z + dz] as P3));
    for (let j = 0; j < seg; j++) {
      const k = j % per, f = k / per;
      const seam = Math.min(f, 1 - f) < 0.07 ? 0.22 : 1;
      const t = lit * seam * v(j);
      cols.push(0.42 * t, 0.38 * t, 0.3 * t);
    }
  }
  const outer = skinRings(rings);
  outer.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  // the burner can: the standard one, in deeper shadow (seen through the tiles it reads black, as in photos)
  const inner = nozzleShape({ ...s, bare: undefined }).inner;
  const ic = inner.attributes.color as THREE.BufferAttribute | undefined;
  if (ic) for (let i = 0; i < ic.count; i++) ic.setXYZ(i, ic.getX(i) * 0.45, ic.getY(i) * 0.45, ic.getZ(i) * 0.45);
  return { outer, inner };
}

// ---------------------------------------------------------------------------
// Intake: outer cowl + rounded lip + duct fading to the compressor face.
// ---------------------------------------------------------------------------

export interface IntakeSpec {
  /** outer control loop (CCW, full) at station z and a list of stations */
  loop: (z: number) => P2[];
  /** stations from the lip back along the outside */
  outer: number[];
  /** lip thickness */
  lip: number;
  /** duct depth behind the lip */
  depth: number;
  /** points around the loop */
  n?: number;
  /** tilt of the mouth: z offset per metre of y (raked mouths) */
  rake?: (x: number, y: number) => number;
  /**
   * how far behind the lip the rake fades out of the skin and the duct
   * (default 0.6 m; a mouth raked further than that needs a longer fade or
   * the rings behind the lip would cross it)
   */
  rakeFade?: number;
  /** how thick the lip is at a place on the mouth's outline, as a part of `lip` (1 where left out) */
  lipK?: (x: number, y: number) => number;
  /** compressor face / fan radius and centre (in the duct end plane) */
  fan?: { cx: number; cy: number; r: number };
  /**
   * duct wall shade from the lip to the fan: `k0 * (1 - depth)^fall + floor`
   * (default 0.42, 1.8, 0.03), and the fan's own shade as a multiplier (default 1)
   */
  ductShade?: { k0: number; fall: number; floor: number; fan?: number };
  /** fraction of the duct that keeps the mouth's shape before it turns round toward the fan (default 0) */
  ductStraight?: number;
  /**
   * the duct follows the outer loop inward (offset by the lip) instead of keeping
   * the mouth's shape (for a mouth that differs from the trunk behind it)
   */
  ductFollow?: boolean;
  /** with ductFollow: how much further the duct draws in from the outer loop per metre going back (default 0) */
  ductInset?: number;
  /**
   * the duct's own section at depth u (0 at the lip, 1 at the fan) and build station z, given the mouth's
   * inner loop (it must return that loop at u = 0); replaces ductFollow and the fan morph
   */
  ductRing?: (u: number, z: number, inner0: P2[]) => P2[];
  /**
   * measure the duct shade's depth from the raked mouth (z of the lip at that height) instead of from
   * the first station (default false): a hard-raked mouth then darkens evenly into the duct
   */
  ductShadeRaked?: boolean;
  /**
   * use the loop's own points as the rings (every station must return the same count, `n` is then
   * ignored) instead of resampling each by arc length: a loop built with its points at fixed places
   * (corners, walls) keeps them there from station to station (default false)
   */
  exactLoop?: boolean;
  /** rings along the duct (scaled by the mesh density; default 16 with ductStraight, else 10, not scaled) */
  ductRings?: number;
}

export function intake(s: IntakeSpec): { skin: THREE.BufferGeometry; duct: THREE.BufferGeometry } {
  const n = s.exactLoop ? s.loop(s.outer[0]).length : dense(s.n ?? 64);
  const rake = s.rake ?? (() => 0);
  const zl = s.outer[0];
  const fade = s.rakeFade ?? 0.6;
  const at = (z: number) => (s.exactLoop ? s.loop(z) : resample(s.loop(z), n));
  const mouth = at(zl);
  const toP3 = (loop: P2[], z: number, raked: number | boolean = true): P3[] => loop.map(([x, y]) => [x, y, z + (raked ? rake(x, y) * +raked : 0)]);
  const inner = offsetLoop(mouth, -s.lip);
  const lipK = mouth.map(([x, y]) => s.lipK?.(x, y) ?? 1);
  // lip roll: from the outside at the mouth over the lip into the duct
  const lipRings: P3[][] = [];
  const LIP = 6;
  for (let k = LIP; k >= 1; k--) {
    const th = (k / LIP) * Math.PI; // pi = inner side, 0 = outer side
    const off = -s.lip * (1 - Math.cos(th)) * 0.5;
    const dz = -Math.sin(th) * s.lip * 0.55;
    if (s.lipK) lipRings.push(mouth.map(([x, y], i) => { const q = (lipK[i] * off) / -s.lip, a = x + (inner[i][0] - x) * q, b = y + (inner[i][1] - y) * q; return [a, b, zl + dz * lipK[i] + rake(a, b)]; }));
    else lipRings.push(toP3(offsetLoop(mouth, off), zl + dz));
  }
  // duct: inner loop shrinks slightly and fades toward the fan
  const inner0 = s.lipK ? mouth.map(([x, y], i): P2 => [x + (inner[i][0] - x) * lipK[i], y + (inner[i][1] - y) * lipK[i]]) : inner;
  const ductRings: P3[][] = [];
  const DN = s.ductRings ? dense(s.ductRings) : s.ductStraight ? 16 : 10;
  const fan = s.fan;
  for (let k = 0; k <= DN; k++) {
    const u = k / DN;
    const z = zl + 0.02 + u * s.depth;
    const base = s.ductRing ? s.ductRing(u, z, inner0) : s.ductFollow ? offsetLoop(at(z), -(s.lip + (s.ductInset ?? 0) * (z - zl))) : inner0;
    let loop = base;
    if (fan && !s.ductRing) {
      // morph toward a circle round the fan
      const circ: P2[] = base.map((_p, i) => {
        const a = Math.atan2(base[i][1] - fan.cy, base[i][0] - fan.cx);
        return [fan.cx + Math.cos(a) * fan.r, fan.cy + Math.sin(a) * fan.r];
      });
      const st = s.ductStraight ?? 0;
      const v = Math.min(1, Math.max(0, (u - st) / (1 - st)));
      const m = v * v * (3 - 2 * v);
      loop = base.map((p, i) => [p[0] + (circ[i][0] - p[0]) * m, p[1] + (circ[i][1] - p[1]) * m] as P2);
    }
    // (a long fade is shared by the duct, so its rings never cross the lip)
    ductRings.push(toP3(loop, z, s.rakeFade ? Math.max(0, 1 - (z - zl) / fade) : k < 2));
  }
  // outer skin rings (start at the mouth)
  const outerRings: P3[][] = s.outer.map((z, i) => toP3(at(z), z, i === 0 || z - zl < fade).map(([x, y, zz]) => {
    // the rake fades out over the first `fade` metres
    const f = Math.max(0, 1 - (z - zl) / fade);
    return [x, y, z + (zz - z) * f] as P3;
  }));
  // one continuous sheet: deep duct -> lip -> outside
  const ductRev = ductRings.slice().reverse();
  const skinSheet = skinRings([ductRev[ductRev.length - 2], ductRev[ductRev.length - 1], ...lipRings, ...outerRings]);
  const duct = colorize(skinRings(ductRev.slice(0, ductRev.length - 1), true, true, false), (p, c) => {
    const d = Math.min(1, Math.max(0, (p.z - zl - (s.ductShadeRaked ? rake(p.x, p.y) : 0)) / s.depth));
    const sh = s.ductShade ?? { k0: 0.42, fall: 1.8, floor: 0.03 };
    const k = sh.k0 * Math.pow(1 - d, sh.fall) + sh.floor;
    c.setRGB(k, k, k * 1.02);
  });
  if (fan) {
    const hub = lathe(
      [
        [0.001, zl + s.depth - 0.25],
        [fan.r * 0.3, zl + s.depth - 0.05],
        [fan.r * 0.32, zl + s.depth],
      ],
      20,
      fan.cx,
      fan.cy,
    );
    const fk = s.ductShade?.fan ?? 1;
    const blades: THREE.BufferGeometry[] = [colorize(hub, (_p, c) => c.setRGB(0.18 * fk, 0.18 * fk, 0.2 * fk))];
    for (let k = 0; k < 18; k++) {
      const a = (k / 18) * Math.PI * 2;
      const b = new THREE.BoxGeometry(fan.r * 0.66, 0.012, 0.09);
      b.rotateX(0.5);
      b.translate(fan.r * 0.64, 0, 0);
      b.rotateZ(a);
      b.translate(fan.cx, fan.cy, zl + s.depth - 0.03);
      blades.push(colorize(strip(b), (_p, c) => c.setRGB(0.12 * fk, 0.12 * fk, 0.13 * fk)));
    }
    return { skin: skinSheet, duct: join([duct, ...blades]) };
  }
  return { skin: skinSheet, duct };
}

// ---------------------------------------------------------------------------
// Wheels and landing gear
// ---------------------------------------------------------------------------

/** Tyre + hub, axle along x, centred at the origin. */
export function wheel(r: number, w: number): { tire: THREE.BufferGeometry; hub: THREE.BufferGeometry } {
  const hw = w / 2;
  // tyre cross-section (radius, x) revolved about the axle
  const prof: P2[] = [];
  const rim = r * 0.62;
  for (let k = 0; k <= 12; k++) {
    const a = -Math.PI / 2 + (k / 12) * Math.PI;
    const x = Math.sin(a) * hw;
    const rr = r - hw * 0.35 + Math.cos(a) * hw * 0.35;
    prof.push([rr, x]);
  }
  prof.unshift([rim, -hw * 0.92]);
  prof.push([rim, hw * 0.92]);
  const tire = lathe(prof, 40);
  tire.rotateY(Math.PI / 2);
  const hubProf: P2[] = [
    [0.001, -hw * 0.95],
    [r * 0.22, -hw * 0.95],
    [r * 0.26, -hw * 0.8],
    [rim * 0.98, -hw * 0.7],
    [rim * 0.98, hw * 0.7],
    [r * 0.26, hw * 0.8],
    [r * 0.22, hw * 0.95],
    [0.001, hw * 0.95],
  ];
  const hub = lathe(hubProf, 28);
  hub.rotateY(Math.PI / 2);
  // brake/hub bolt pattern
  const bolts: THREE.BufferGeometry[] = [hub];
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    for (const sx of [-1, 1]) {
      const b = new THREE.CylinderGeometry(0.012, 0.012, 0.02, 6);
      b.rotateZ(Math.PI / 2);
      b.translate(sx * hw * 0.97, Math.cos(a) * r * 0.16, Math.sin(a) * r * 0.16);
      bolts.push(strip(b));
    }
  }
  return { tire, hub: join(bolts) };
}

export interface GearLegParts {
  meshes: THREE.Mesh[];
}

/**
 * A detailed gear leg in body coordinates: oleo strut from the top pivot down
 * to the axle, polished piston, torque links, drag brace and axle.
 */
export function strutLeg(top: THREE.Vector3, axle: THREE.Vector3, rOuter: number, braceTo: THREE.Vector3 | null, forkSide = 0): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = [];
  const dir = axle.clone().sub(top);
  const L = dir.length();
  dir.normalize();
  const mid = top.clone().addScaledVector(dir, L * 0.58);
  // outer cylinder with a collar, polished piston below
  parts.push(rod(top, mid, rOuter, rOuter, 14));
  parts.push(rod(mid.clone().addScaledVector(dir, -0.04), mid.clone().addScaledVector(dir, 0.03), rOuter * 1.25, rOuter * 1.25, 14));
  const pistonEnd = axle.clone().addScaledVector(dir, -rOuter * 0.5);
  parts.push(rod(mid, pistonEnd, rOuter * 0.72, rOuter * 0.72, 14));
  // torque links (scissor) on the front
  const fwd = new THREE.Vector3(0, 0, -1);
  const kneeA = mid.clone().addScaledVector(dir, -0.12).addScaledVector(fwd, rOuter * 1.6);
  const knee = mid.clone().addScaledVector(dir, (pistonEnd.distanceTo(mid)) * 0.5).addScaledVector(fwd, rOuter * 3.2);
  const kneeB = pistonEnd.clone().addScaledVector(dir, -0.05).addScaledVector(fwd, rOuter * 1.6);
  parts.push(rod(kneeA, knee, rOuter * 0.28, rOuter * 0.28, 6));
  parts.push(rod(knee, kneeB, rOuter * 0.28, rOuter * 0.28, 6));
  // drag brace
  if (braceTo) {
    const b0 = top.clone().addScaledVector(dir, L * 0.4);
    parts.push(rod(b0, braceTo, rOuter * 0.42, rOuter * 0.42, 8));
  }
  // axle / fork
  if (forkSide !== 0) {
    parts.push(rod(pistonEnd, axle.clone().setX(axle.x + forkSide * 0.02), rOuter * 0.6, rOuter * 0.6, 10));
  }
  return parts;
}

// ---------------------------------------------------------------------------
// Ejection seat and pilot (seen through the canopy)
// ---------------------------------------------------------------------------

/** Seat + seated pilot. `eye` = pilot's eye point; `recline` in radians. */
export function seatAndPilot(eye: THREE.Vector3, recline = 0.23, martinBaker = false): { seat: THREE.BufferGeometry; flight: THREE.BufferGeometry; helmet: THREE.BufferGeometry; visor: THREE.BufferGeometry } {
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), recline);
  const place = (g: THREE.BufferGeometry, x: number, y: number, z: number) => {
    g.applyQuaternion(q);
    const o = new THREE.Vector3(x, y, z).applyQuaternion(q);
    g.translate(eye.x + o.x, eye.y + o.y, eye.z + o.z);
    return strip(g);
  };
  const seat: THREE.BufferGeometry[] = [];
  // back, headbox, pan, side rails, pack
  seat.push(place(roundBox(0.5, 0.78, 0.12, 0.03), 0, -0.52, 0.3));
  seat.push(place(roundBox(martinBaker ? 0.34 : 0.3, martinBaker ? 0.34 : 0.26, 0.18, 0.05), 0, martinBaker ? 0.02 : -0.04, 0.3));
  seat.push(place(roundBox(0.5, 0.12, 0.46, 0.03), 0, -0.93, 0.08));
  for (const sx of [-1, 1]) seat.push(place(roundBox(0.05, 0.9, 0.14, 0.015), sx * 0.26, -0.5, 0.3));
  if (martinBaker) {
    // firing handle loop between the knees
    seat.push(place(strip(new THREE.TorusGeometry(0.06, 0.012, 6, 14, Math.PI)), 0, -0.9, -0.16));
  }
  // pilot: torso, harness, shoulders, arms, legs, helmet with visor and mask
  const flight: THREE.BufferGeometry[] = [];
  flight.push(place(roundBox(0.42, 0.56, 0.26, 0.1), 0, -0.44, 0.13));
  for (const sx of [-1, 1]) {
    flight.push(place(roundBox(0.14, 0.14, 0.16, 0.06), sx * 0.22, -0.22, 0.12));
    flight.push(place(roundBox(0.1, 0.34, 0.12, 0.045), sx * 0.26, -0.44, 0.02));
    flight.push(place(roundBox(0.11, 0.1, 0.36, 0.045), sx * 0.2, -0.62, -0.14));
    flight.push(place(roundBox(0.15, 0.14, 0.48, 0.06), sx * 0.11, -0.86, -0.2));
    flight.push(place(roundBox(0.12, 0.44, 0.13, 0.05), sx * 0.11, -1.1, -0.44));
  }
  flight.push(place(roundBox(0.1, 0.1, 0.1, 0.04), 0, -0.14, 0.08)); // neck
  const helmet: THREE.BufferGeometry[] = [];
  const shell = new THREE.SphereGeometry(0.135, 20, 14);
  shell.scale(1, 1.08, 1.12);
  helmet.push(place(shell, 0, 0.03, 0.06));
  const visorG = new THREE.SphereGeometry(0.14, 20, 10, -Math.PI * 0.42, Math.PI * 0.84, Math.PI * 0.36, Math.PI * 0.28);
  visorG.rotateY(Math.PI);
  visorG.scale(1, 1.05, 1.1);
  const mask = new THREE.SphereGeometry(0.06, 12, 8);
  mask.scale(1, 1.1, 1.2);
  helmet.push(place(mask, 0, -0.07, -0.06));
  return { seat: join(seat), flight: join(flight), helmet: join(helmet), visor: place(visorG, 0, 0.03, 0.06) };
}

// ---------------------------------------------------------------------------
// Small external details
// ---------------------------------------------------------------------------

/** Blade antenna standing on a surface point, swept back. */
export function blade(base: THREE.Vector3, h: number, chord: number, up = new THREE.Vector3(0, 1, 0)): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.lineTo(chord, 0);
  s.lineTo(chord * 0.95, h);
  s.lineTo(chord * 0.55, h);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.018, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2 });
  g.translate(0, 0, -0.009);
  g.rotateY(-Math.PI / 2); // chord along +z, thickness along x
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), up.clone().normalize()));
  g.translate(base.x, base.y, base.z);
  return strip(g);
}

/** Pitot / AoA probe: tapered tube with a base fairing, pointing forward. */
export function probe(base: THREE.Vector3, len: number, r: number, dir = new THREE.Vector3(0, 0, -1)): THREE.BufferGeometry {
  const tip = base.clone().addScaledVector(dir, len);
  const parts = [rod(base, tip, r * 1.6, r * 0.7, 10), rod(tip, tip.clone().addScaledVector(dir, len * 0.12), r * 0.7, r * 0.5, 8)];
  const f = new THREE.SphereGeometry(r * 3, 10, 8);
  f.scale(1, 1, 1.8);
  f.translate(base.x, base.y, base.z);
  parts.push(strip(f));
  return join(parts);
}

/** Flat formation-light strip lying on a surface. */
export function formationStrip(center: THREE.Vector3, normal: THREE.Vector3, along: THREE.Vector3, len: number, w = 0.06): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(len, w);
  const n = normal.clone().normalize();
  const a = along.clone().normalize();
  const b = new THREE.Vector3().crossVectors(n, a).normalize();
  const m = new THREE.Matrix4().makeBasis(a, b, n);
  g.applyMatrix4(m);
  g.translate(center.x + n.x * 0.006, center.y + n.y * 0.006, center.z + n.z * 0.006);
  return strip(g);
}

/** Body-frame geometry for the livery shader. */
export function skinned(g: THREE.BufferGeometry): THREE.BufferGeometry {
  return stamp(g);
}

export { tube };
