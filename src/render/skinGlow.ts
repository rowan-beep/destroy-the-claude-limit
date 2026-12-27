// The pool of light a small lamp throws on what it is mounted on: the red and green on a wingtip, a strobe's
// flash on the spine. Worked out from the depth of the scene (where each pixel's surface is and which way it faces), so any number
// of lamps costs little and no other shader has to know of them. Only seen at night: see AirframeVisual.lamps.

import * as THREE from 'three';
import { takeDepth, VOLUME_GLSL, volumeUniforms } from './volume';

const MAX = 96;

const VERT = /* glsl */ `
attribute vec4 iLamp;  // where, how far its light reaches
attribute vec3 iLight;
uniform vec3 uEye;
flat varying vec4 vLamp;
flat varying vec3 vLight;
varying vec3 vRel;
#include <common>
void main() {
  vLamp = vec4( iLamp.xyz - uEye, iLamp.w );
  vLight = iLight;
  vRel = vLamp.xyz + position * 2.0 * iLamp.w;
  vec4 mvPosition = curveView( viewMatrix * vec4( vRel, 0.0 ) );
  gl_Position = projectionMatrix * vec4( mvPosition.xyz, 1.0 );
}
`;

const FRAG = /* glsl */ `
#include <common>
${VOLUME_GLSL}
flat varying vec4 vLamp;
flat varying vec3 vLight;
varying vec3 vRel;
uniform mat4 uUnproject;
vec3 at( vec2 px ) {
  vec2 uv = ( gl_FragCoord.xy + px ) / volRes;
  vec3 d = normalize( ( uUnproject * vec4( uv * 2.0 - 1.0, 0.0, 1.0 ) ).xyz );
  return d * volSceneDist( uv, d );
}
void main() {
  vec3 p = at( vec2( 0.0 ) ), l = vLamp.xyz - p;
  float d2 = dot( l, l ), r2 = vLamp.w * vLamp.w;
  if ( d2 > r2 ) discard;
  // which way the surface faces: from the neighbour on the side where it goes on smoothly
  vec3 x1 = at( vec2( 1.0, 0.0 ) ) - p, x0 = p - at( vec2( -1.0, 0.0 ) ), y1 = at( vec2( 0.0, 1.0 ) ) - p, y0 = p - at( vec2( 0.0, -1.0 ) );
  vec3 n = normalize( cross( dot( x1, x1 ) < dot( x0, x0 ) ? x1 : x0, dot( y1, y1 ) < dot( y0, y0 ) ? y1 : y0 ) );
  float fade = 1.0 - d2 / r2, face = max( dot( n, l ) / ( sqrt( d2 ) + 1e-4 ) * 0.85 + 0.15, 0.0 );
  gl_FragColor = vec4( vLight * face * fade * fade / ( 1.0 + d2 * 18.0 / r2 ), 1.0 );
}
`;

export class SkinGlow {
  readonly mesh: THREE.Mesh;
  private geo = new THREE.InstancedBufferGeometry();
  private lamp: THREE.InstancedBufferAttribute;
  private light: THREE.InstancedBufferAttribute;
  private origin = new THREE.Vector3();
  count = 0;

  constructor() {
    const box = new THREE.BoxGeometry(1, 1, 1), eye = { value: new THREE.Vector3() }, un = { value: new THREE.Matrix4() };
    this.geo.index = box.index;
    this.geo.setAttribute('position', box.attributes.position);
    this.lamp = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
    this.light = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
    this.lamp.setUsage(THREE.DynamicDrawUsage);
    this.light.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('iLamp', this.lamp);
    this.geo.setAttribute('iLight', this.light);
    this.geo.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { ...volumeUniforms(), uEye: eye, uUnproject: un },
      transparent: true,
      side: THREE.BackSide,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.name = 'skin-glow';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 13;
    this.mesh.onBeforeRender = (r, _s, cam) => {
      if (!this.count) return;
      takeDepth(r, cam);
      eye.value.setFromMatrixPosition(cam.matrixWorld).sub(this.mesh.position);
      const e = cam.projectionMatrix.elements;
      un.value.extractRotation(cam.matrixWorld).multiply(_m.set(1 / e[0], 0, 0, e[8] / e[0], 0, 1 / e[5], 0, e[9] / e[5], 0, 0, 0, -1, 0, 0, 0, 1));
    };
  }

  begin(cam: THREE.Vector3): void {
    this.origin.set(Math.round(cam.x / 500) * 500, Math.round(cam.y / 500) * 500, Math.round(cam.z / 500) * 500);
    this.count = 0;
  }

  add(p: THREE.Vector3, reach: number, r: number, g: number, b: number): void {
    if (this.count >= MAX) return;
    this.lamp.setXYZW(this.count, p.x - this.origin.x, p.y - this.origin.y, p.z - this.origin.z, reach);
    this.light.setXYZ(this.count++, r, g, b);
  }

  finish(): void {
    this.geo.instanceCount = this.count;
    this.mesh.position.copy(this.origin);
    this.lamp.needsUpdate = this.light.needsUpdate = true;
  }

  dispose(): void {
    this.geo.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
const _m = new THREE.Matrix4();
