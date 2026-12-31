'use client';

import * as THREE from 'three';
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { SkyTime } from '@/lib/flights';

export interface SkyPreset {
  top: string;
  mid: string;
  horizon: string;
  sun: string;
  sunDir: [number, number, number];
  cloudLit: string;
  cloudShade: string;
  ground: string;
  stars: number;
  sunIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  /** how strongly the aircraft's own lights and windows glow */
  glow: number;
}

export const SKY_PRESETS: Record<SkyTime, SkyPreset> = {
  dawn: {
    top: '#27408f',
    mid: '#8f8fd0',
    horizon: '#ffb8a0',
    sun: '#ffc9a6',
    sunDir: [-0.78, 0.17, -0.6],
    cloudLit: '#ffd6c8',
    cloudShade: '#6d6ea6',
    ground: '#4a5590',
    stars: 0,
    sunIntensity: 2.4,
    hemiSky: '#ffd2c2',
    hemiGround: '#8d86b4',
    hemiIntensity: 1.15,
    glow: 0.5,
  },
  day: {
    top: '#0f4aa8',
    mid: '#4f93e0',
    horizon: '#d6ebff',
    sun: '#fff6e0',
    sunDir: [-0.52, 0.72, -0.46],
    cloudLit: '#ffffff',
    cloudShade: '#a3b8d4',
    ground: '#5d86b8',
    stars: 0,
    sunIntensity: 2.6,
    hemiSky: '#dcebff',
    hemiGround: '#7d93b5',
    hemiIntensity: 0.55,
    glow: 0.1,
  },
  dusk: {
    top: '#1a245c',
    mid: '#8c5a86',
    horizon: '#ff9a52',
    sun: '#ffb070',
    sunDir: [-0.82, 0.11, -0.56],
    cloudLit: '#ffc592',
    cloudShade: '#5b4a78',
    ground: '#3a3462',
    stars: 0,
    sunIntensity: 2.6,
    hemiSky: '#ffc9a0',
    hemiGround: '#a07a92',
    hemiIntensity: 1.5,
    glow: 0.7,
  },
  night: {
    top: '#02040c',
    mid: '#081230',
    horizon: '#1a2c5e',
    sun: '#c7d6ff',
    sunDir: [-0.55, 0.5, -0.67],
    cloudLit: '#3b4d7e',
    cloudShade: '#0a1024',
    ground: '#050a18',
    stars: 1,
    sunIntensity: 0.5,
    hemiSky: '#3b4f8a',
    hemiGround: '#0a1024',
    hemiIntensity: 0.4,
    glow: 1,
  },
};

const skyVert = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const skyFrag = /* glsl */ `
  uniform vec3 uTop;
  uniform vec3 uMid;
  uniform vec3 uHorizon;
  uniform vec3 uSun;
  uniform vec3 uSunDir;
  uniform float uStars;
  uniform float uTime;
  varying vec3 vDir;

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
  float noise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), u.x), mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), u.x), u.y);
  }

  void main() {
    vec3 d = normalize(vDir);
    float h = clamp(d.y, 0.0, 1.0);
    vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.22, h));
    col = mix(col, uTop, smoothstep(0.12, 0.75, h));
    vec3 sd = normalize(uSunDir);
    float s = max(dot(d, sd), 0.0);
    // sun disc, tight corona and wide scatter
    col += uSun * (smoothstep(0.99965, 0.99985, s) * 8.0 + pow(s, 600.0) * 1.6 + pow(s, 48.0) * 0.4 + pow(s, 7.0) * 0.16);
    // high thin cirrus
    if (d.y > 0.02) {
      vec2 p = d.xz / (d.y + 0.12);
      float c = noise(p * vec2(1.2, 4.0) + vec2(uTime * 0.01, 0.0)) * noise(p * 2.6 + 9.0);
      c = smoothstep(0.28, 0.75, c) * smoothstep(0.02, 0.3, d.y) * 0.16;
      col = mix(col, mix(uHorizon, vec3(1.0), 0.6) + uSun * pow(s, 4.0) * 0.4, c * (1.0 - uStars * 0.8));
    }
    if (uStars > 0.01) {
      vec3 sp = d * 420.0;
      vec3 g = floor(sp);
      float r = length(fract(sp) - 0.5);
      float tw = 0.75 + 0.25 * sin(uTime * 2.0 + hash(g) * 40.0);
      float st = step(0.9935, hash(g)) * smoothstep(0.3, 0.04, r) * smoothstep(0.0, 0.25, d.y);
      col += vec3(st) * uStars * tw * (0.5 + 1.2 * hash(g + 3.1));
    }
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const cloudVert = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const cloudFrag = /* glsl */ `
  uniform vec3 uLit;
  uniform vec3 uShade;
  uniform vec3 uGround;
  uniform vec3 uHorizon;
  uniform vec3 uSun;
  uniform vec3 uSunDir;
  uniform vec2 uOffset;
  uniform float uFar;
  uniform float uScale;
  varying vec3 vWorld;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
  float noise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0; float a = 0.5;
    for (int i = 0; i < 6; i++) { v += a * noise(p); p = p * 2.02 + 11.7; a *= 0.5; }
    return v;
  }
  float field(vec2 p) { return fbm(p) * 0.78 + fbm(p * 3.3 + 4.0) * 0.26; }

  void main() {
    vec2 p = vWorld.xz * uScale + uOffset;
    float n = field(p);
    float d = smoothstep(0.42, 0.7, n);
    // fake relief: compare the field a step toward the sun to light the sun-facing flanks
    vec2 toSun = normalize(uSunDir.xz + vec2(0.0001));
    float n2 = field(p + toSun * 0.045);
    float relief = clamp((n - n2) * 9.0 + 0.5, 0.0, 1.0);
    float body = smoothstep(0.45, 0.95, n);
    vec3 cloud = mix(uShade, uLit, relief * 0.75 + body * 0.35);
    cloud += uSun * pow(relief, 3.0) * 0.18;
    vec3 col = mix(uGround, cloud, d);
    float dist = length(vWorld.xz - cameraPosition.xz);
    col = mix(col, uHorizon, smoothstep(uFar * 0.1, uFar * 0.9, dist));
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

interface SkyProps {
  time: SkyTime;
  cloudY?: number;
  /** how fast the cloud deck streams past (noise units per second, toward +z) */
  speed?: number;
  scale?: number;
  /** for the reflection capture: start on the right colours, because it is only drawn once */
  still?: boolean;
}

/** Sky dome with sun, stars and cirrus over a streaming cloud deck. Follows the camera. */
export function SkyAndClouds({ time, cloudY = -70, speed = 0.16, scale = 0.0046, still = false }: SkyProps) {
  const dome = useRef<THREE.Mesh>(null);
  const deck = useRef<THREE.Mesh>(null);
  const preset = SKY_PRESETS[time];

  const skyMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: skyVert,
        fragmentShader: skyFrag,
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          uTop: { value: new THREE.Color() },
          uMid: { value: new THREE.Color() },
          uHorizon: { value: new THREE.Color() },
          uSun: { value: new THREE.Color() },
          uSunDir: { value: new THREE.Vector3(-0.8, 0.12, -0.56) },
          uStars: { value: 0 },
          uTime: { value: 0 },
        },
      }),
    [],
  );

  const cloudMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: cloudVert,
        fragmentShader: cloudFrag,
        uniforms: {
          uLit: { value: new THREE.Color() },
          uShade: { value: new THREE.Color() },
          uGround: { value: new THREE.Color() },
          uHorizon: { value: new THREE.Color() },
          uSun: { value: new THREE.Color() },
          uSunDir: { value: new THREE.Vector3(-0.8, 0.12, -0.56) },
          uOffset: { value: new THREE.Vector2() },
          uFar: { value: 1500 },
          uScale: { value: scale },
        },
      }),
    [scale],
  );

  const t = useMemo(
    () => ({ a: new THREE.Color(), dir: new THREE.Vector3(), first: true }),
    [],
  );
  useMemo(() => {
    if (!still) return;
    const su = skyMat.uniforms;
    const cu = cloudMat.uniforms;
    su.uTop.value.set(preset.top);
    su.uMid.value.set(preset.mid);
    su.uHorizon.value.set(preset.horizon);
    su.uSun.value.set(preset.sun);
    su.uSunDir.value.set(...preset.sunDir).normalize();
    su.uStars.value = 0;
    cu.uLit.value.set(preset.cloudLit);
    cu.uShade.value.set(preset.cloudShade);
    cu.uGround.value.set(preset.ground);
    cu.uHorizon.value.set(preset.horizon);
    cu.uSun.value.set(preset.sun);
    cu.uSunDir.value.copy(su.uSunDir.value);
  }, [still, preset, skyMat, cloudMat]);

  useFrame(({ camera }, dt) => {
    if (still) return;
    const k = t.first ? 1 : 1 - Math.exp(-dt * 1.8);
    t.first = false;
    const su = skyMat.uniforms;
    const cu = cloudMat.uniforms;
    su.uTop.value.lerp(t.a.set(preset.top), k);
    su.uMid.value.lerp(t.a.set(preset.mid), k);
    su.uHorizon.value.lerp(t.a.set(preset.horizon), k);
    su.uSun.value.lerp(t.a.set(preset.sun), k);
    su.uSunDir.value.lerp(t.dir.set(...preset.sunDir), k).normalize();
    su.uStars.value += (preset.stars - su.uStars.value) * k;
    su.uTime.value += dt;
    cu.uLit.value.lerp(t.a.set(preset.cloudLit), k);
    cu.uShade.value.lerp(t.a.set(preset.cloudShade), k);
    cu.uGround.value.lerp(t.a.set(preset.ground), k);
    cu.uHorizon.value.copy(su.uHorizon.value);
    cu.uSun.value.copy(su.uSun.value);
    cu.uSunDir.value.copy(su.uSunDir.value);
    cu.uOffset.value.y -= dt * speed;
    if (dome.current) dome.current.position.copy(camera.position);
    if (deck.current) deck.current.position.set(camera.position.x, cloudY, camera.position.z);
  });

  return (
    <>
      <mesh ref={dome} material={skyMat} renderOrder={-10} frustumCulled={false}>
        <sphereGeometry args={[1800, 48, 24]} />
      </mesh>
      <mesh ref={deck} material={cloudMat} position-y={cloudY} rotation-x={-Math.PI / 2} frustumCulled={false}>
        <circleGeometry args={[1700, 64]} />
      </mesh>
    </>
  );
}
