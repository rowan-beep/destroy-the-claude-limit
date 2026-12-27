// What the volumetric clouds and smoke share: a copy of the scene's depth taken in the middle of the
// frame (so a ray through cloud or smoke stops at the mountain or the jet it meets), the light they are
// lit by, the 3-D noise they are made of (vaporNoise.ts), and the clouds' own picture, so that smoke
// behind a cloud is hidden by it.

import * as THREE from 'three';
import { vaporNoiseTexture } from './vaporNoise';

const blank = (v: number[]): THREE.DataTexture => {
  const t = new THREE.DataTexture(new Uint8Array(v), 1, 1, THREE.RGBAFormat);
  t.needsUpdate = true;
  return t;
};
/** no cloud anywhere (the clouds' picture before there is one) */
export const NO_CLOUD = blank([0, 0, 0, 0]);
const NO_DEPTH = blank([0, 0, 0, 0]);

/** how many fires (flares, motors, blasts) can light smoke, cloud and sea at once */
export const VOL_FIRES = 6;

/** shared by reference: every volumetric material holds these very objects */
export const VOLUME = {
  volDepth: { value: NO_DEPTH as THREE.Texture },
  /** near, far, how depth is stored (0: none, look as far as you like; 1: reversed; 2: logarithmic; 3: plain), log-depth factor */
  volDepthInfo: { value: new THREE.Vector4(0.3, 1700000, 0, 1) },
  /** the scene picture's size (px) */
  volRes: { value: new THREE.Vector2(1, 1) },
  volForward: { value: new THREE.Vector3(0, 0, -1) },
  volNoise: { value: null as THREE.Texture | null },
  volSunDir: { value: new THREE.Vector3(0, 1, 0) },
  volSunCol: { value: new THREE.Color(1, 1, 1) },
  volAmbCol: { value: new THREE.Color(0.4, 0.46, 0.55) },
  /** the clouds: light (premultiplied) and cover; and how far away they are (mean, front; km) */
  volCloud: { value: NO_CLOUD as THREE.Texture },
  volCloudDist: { value: NO_CLOUD as THREE.Texture },
  /** what burns nearby (fireLights.ts): how many fires, where each is (from the camera, m; w: its own size squared) and its light */
  volFireN: { value: 0 },
  volFire: { value: Array.from({ length: VOL_FIRES }, () => new THREE.Vector4(0, 0, 0, 1)) },
  volFireCol: { value: Array.from({ length: VOL_FIRES }, () => new THREE.Color(0, 0, 0)) },
};
export type VolumeUniforms = typeof VOLUME;
export function volumeUniforms(): VolumeUniforms {
  VOLUME.volNoise.value ??= vaporNoiseTexture();
  return VOLUME;
}

/** GLSL: the fires nearby */
export const FIRES_GLSL = /* glsl */ `
#define VOL_FIRES ${VOL_FIRES}
uniform int volFireN;
uniform vec4 volFire[VOL_FIRES];
uniform vec3 volFireCol[VOL_FIRES];
`;

/** GLSL: how far away the scene is behind this pixel, and how much of a thing at a distance the clouds hide */
export const VOLUME_GLSL = /* glsl */ `
uniform highp sampler2D volDepth;
uniform vec4 volDepthInfo;
uniform vec2 volRes;
uniform vec3 volForward;
uniform highp sampler3D volNoise;
uniform vec3 volSunDir;
uniform vec3 volSunCol;
uniform vec3 volAmbCol;
uniform sampler2D volCloud;
uniform sampler2D volCloudDist;
${FIRES_GLSL}
// a depth-buffer value as metres along the camera's axis
float volViewZ( float d ) {
  if ( volDepthInfo.z < 0.5 ) return 1e9;
  float n = volDepthInfo.x, f = volDepthInfo.y;
  if ( volDepthInfo.z < 1.5 ) return d <= 0.0 ? 1e9 : f * n / ( d * ( f - n ) + n );
  if ( volDepthInfo.z < 2.5 ) return d >= 1.0 ? 1e9 : exp2( d * 2.0 / volDepthInfo.w ) - 1.0;
  return d >= 1.0 ? 1e9 : f * n / ( f - d * ( f - n ) );
}
// metres to the scene along this ray (unit, world)
float volSceneDist( vec2 uv, vec3 dir ) {
  return volViewZ( textureLod( volDepth, uv, 0.0 ).x ) / max( dot( dir, volForward ), 0.05 );
}
// how much of the cloud on this ray lies before something this far away (all of it, or a part when it is inside)
float volBefore( float dist, vec2 meanFront ) {
  float mean = meanFront.x * 1000.0, front = min( meanFront.y * 1000.0, mean );
  return smoothstep( front - 1.0, 2.0 * mean - front + 2.0, dist );
}
float volBehindCloud( vec2 uv, float dist ) {
  float a = textureLod( volCloud, uv, 0.0 ).a;
  if ( a < 0.004 ) return 1.0;
  return 1.0 - a * volBefore( dist, textureLod( volCloudDist, uv, 0.0 ).xy );
}
float volHG( float mu, float g ) { float g2 = g * g; return ( 1.0 - g2 ) / pow( max( 1.0 + g2 - 2.0 * g * mu, 1e-4 ), 1.5 ); }
// The light in smoke at o (from the middle of its column or ball, in radii): sunlight dimmed by the smoke
// it came through (tau across the whole), some of it scattered on and on, and the sky's from above.
vec3 volSmokeLight( vec3 o, float tau, vec3 dir, vec3 sun ) {
  float b = dot( o, sun ), s2 = max( dot( sun, sun ), 0.06 );
  float d = ( sqrt( max( b * b + s2 * ( 1.0 - dot( o, o ) ), 0.0 ) ) - b ) / s2;
  float od = tau * 0.5 * d;
  float ph = 0.52 + 0.1 * min( volHG( dot( dir, volSunDir ), 0.6 ), 5.0 );
  return volSunCol * ( exp( -od ) * ph + exp( -od * 0.22 ) * 0.3 ) + volAmbCol * ( 0.74 + 0.26 * o.y );
}
// The light of the fires nearby in smoke at p (m from the eye), o (as above) in a ball or column of radius r:
// dimmed by the smoke in between, and the redder the more of it there is; brightest looking towards the fire.
vec3 volFireLight( vec3 p, vec3 o, float r, float tau, vec3 dir ) {
  vec3 sum = vec3( 0.0 );
  for ( int i = 0; i < VOL_FIRES; i ++ ) {
    if ( i >= volFireN ) break;
    vec3 l = volFire[i].xyz - p;
    float d2 = dot( l, l ), d = sqrt( d2 ) + 1e-3;
    l /= d;
    float b = dot( o, l ), s = min( sqrt( max( b * b + 1.0 - dot( o, o ), 0.0 ) ) - b, d / r ), od = tau * 0.5 * max( s, 0.0 );
    float ph = 0.42 + 0.12 * min( volHG( dot( dir, l ), 0.6 ), 5.0 );
    sum += volFireCol[i] / ( d2 + volFire[i].w ) * ( exp( -od * vec3( 1.0, 1.25, 1.6 ) ) * ph + exp( -od * vec3( 0.2, 0.34, 0.62 ) ) * 0.3 );
  }
  // (however close the fire, smoke is only ever so bright: it must not outshine it)
  return sum / ( 1.0 + 0.45 * max( sum.r, max( sum.g, sum.b ) ) );
}
// noise that differs from pixel to pixel and evens out over its neighbours
float volDither( vec2 px ) { return fract( 52.9829189 * fract( dot( px, vec2( 0.06711056, 0.00583715 ) ) ) ); }
`;

// --- the depth copy -------------------------------------------------------------------------------------------------------------------

let source: THREE.WebGLRenderTarget | null = null;
let taken = false;
let copy: THREE.WebGLRenderTarget | null = null;

/** The scene is about to be drawn into `target` (null: it has been). */
export function volumeScene(target: THREE.WebGLRenderTarget | null): void {
  source = target;
  taken = false;
  if (!target) VOLUME.volDepthInfo.value.z = 0;
}

/** is this the picture the scene is being drawn into (and not a mirror's or a map's)? */
export function inScene(r: THREE.WebGLRenderer): boolean {
  return !!source && r.getRenderTarget() === source;
}

type Props = { __webglFramebuffer?: WebGLFramebuffer; __webglMultisampledFramebuffer?: WebGLFramebuffer };

/**
 * Copy the depth drawn so far, once a frame. Called by the first cloud or smoke mesh as it comes to be
 * drawn: every solid thing is in the buffer by then.
 */
export function takeDepth(r: THREE.WebGLRenderer, camera: THREE.Camera): void {
  if (taken || !source || !inScene(r)) return;
  taken = true;
  const cam = camera as THREE.PerspectiveCamera, w = source.width, h = source.height;
  const float = !!source.depthTexture;
  if (copy && (copy.width !== w || copy.height !== h || (copy.depthTexture!.type === THREE.FloatType) !== float)) {
    copy.dispose();
    copy = null;
  }
  if (!copy) {
    copy = new THREE.WebGLRenderTarget(w, h, { type: THREE.UnsignedByteType, depthBuffer: true, generateMipmaps: false });
    copy.depthTexture = new THREE.DepthTexture(w, h, float ? THREE.FloatType : THREE.UnsignedIntType);
    copy.depthTexture.minFilter = copy.depthTexture.magFilter = THREE.NearestFilter;
    r.initRenderTarget(copy);
  }
  const gl = r.getContext() as WebGL2RenderingContext;
  const from = r.properties.get(source) as Props, to = r.properties.get(copy) as Props;
  const src = from.__webglMultisampledFramebuffer ?? from.__webglFramebuffer, dst = to.__webglFramebuffer;
  if (!src || !dst) return;
  r.state.bindFramebuffer(gl.READ_FRAMEBUFFER, src);
  r.state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, dst);
  gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
  r.state.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
  r.setRenderTarget(source);
  VOLUME.volDepth.value = copy.depthTexture!;
  VOLUME.volRes.value.set(w, h);
  const kind = (cam as { reversedDepth?: boolean }).reversedDepth ? 1 : r.capabilities.logarithmicDepthBuffer ? 2 : 3;
  VOLUME.volDepthInfo.value.set(cam.near, cam.far, kind, 2 / (Math.log(cam.far + 1) / Math.LN2));
  VOLUME.volForward.value.set(0, 0, -1).transformDirection(cam.matrixWorld);
}
