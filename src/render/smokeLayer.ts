// Smoke balls overlap many deep, so they are drawn into a picture half the screen's size (light, cover and
// how far away the smoke is), which is then laid over the scene pixel by pixel: whatever stands in
// front of the smoke keeps its sharp edge.

import * as THREE from 'three';
import { inScene, takeDepth, VOLUME_GLSL, volumeUniforms } from './volume';

/** the smoke picture has at most this many rows */
const MAX_ROWS = 540;

let picture: THREE.WebGLRenderTarget | null = null;
const uPic = { value: null as THREE.Texture | null };
const uDist = { value: null as THREE.Texture | null };
/** the scene's pixels in one of the smoke picture's */
export const uSmokeCell = { value: new THREE.Vector2(2, 2) };

const FRAG = /* glsl */ `
${VOLUME_GLSL}
varying vec2 vUv;
varying vec3 vRay;
uniform sampler2D uPic;
uniform sampler2D uDist;
void main() {
  vec4 c = textureLod( uPic, vUv, 0.0 );
  if ( c.a < 0.003 ) discard;
  vec2 d = textureLod( uDist, vUv, 0.0 ).xy;
  float mean = d.x / max( d.y, 1e-4 ) * 1000.0;
  gl_FragColor = c * smoothstep( 0.96, 1.0, volSceneDist( vUv, normalize( vRay ) ) / max( mean, 0.1 ) );
}
`;

/** Lays `balls` over the scene when drawn (and draws them into their picture just before). */
export function smokeLayer(balls: THREE.Mesh, count: () => number): THREE.Mesh {
  const scene = new THREE.Scene();
  scene.add(balls);
  const uUnproject = { value: new THREE.Matrix4() };
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...volumeUniforms(), uPic, uDist, uUnproject },
    vertexShader: /* glsl */ `
varying vec2 vUv;
varying vec3 vRay;
uniform mat4 uUnproject;
void main() {
  vUv = uv;
  vRay = ( uUnproject * vec4( position.xy, 0.0, 1.0 ) ).xyz;
  gl_Position = vec4( position.xy, 0.0, 1.0 );
}
`,
    fragmentShader: FRAG,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  });
  const lay = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  lay.frustumCulled = false;
  const old = new THREE.Color();
  let warm = false;
  lay.onBeforeRender = (r, sc, camera) => {
    const n = inScene(r) ? count() : 0;
    lay.geometry.setDrawRange(0, n ? 6 : 0);
    // (drawn once with no smoke at all, so that its shader is ready before the first shot)
    if (!n && (warm || !inScene(r))) return;
    const cam = camera as THREE.PerspectiveCamera, target = r.getRenderTarget();
    takeDepth(r, cam);
    if (!target) return;
    warm = true;
    const k = Math.min(0.5, MAX_ROWS / target.height), w = Math.max(1, Math.round(target.width * k)), h = Math.max(1, Math.round(target.height * k));
    picture ??= new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, count: 2, depthBuffer: false, generateMipmaps: false });
    if (picture.width !== w || picture.height !== h) picture.setSize(w, h);
    uSmokeCell.value.set(target.width / w, target.height / h);
    const e = cam.projectionMatrix.elements;
    uUnproject.value.extractRotation(cam.matrixWorld).multiply(new THREE.Matrix4().set(1 / e[0], 0, 0, e[8] / e[0], 0, 1 / e[5], 0, e[9] / e[5], 0, 0, 0, -1, 0, 0, 0, 1));
    const auto = r.autoClear, alpha = r.getClearAlpha();
    r.getClearColor(old);
    r.autoClear = false;
    scene.fog = (sc as THREE.Scene).fog;
    r.setRenderTarget(picture);
    r.setClearColor(0x000000, 0);
    r.clear(true, false, false);
    r.render(scene, cam);
    r.setRenderTarget(target);
    r.setClearColor(old, alpha);
    r.autoClear = auto;
    uPic.value = picture.textures[0];
    uDist.value = picture.textures[1];
  };
  return lay;
}
