import * as THREE from 'three';

/**
 * Surface library. The images in /public/textures are baked by scripts/make-textures.py from CC0 material scans.
 * `surface()` lays a detail map over any material at true physical scale, without needing texture coordinates.
 */

const COLOUR = ['quilt', 'seat', 'carpet', 'walnut'] as const;
const DATA = ['quilt-n', 'carpet-n', 'leather-d', 'cloth-d', 'linen-d', 'plastic-d', 'brushed-d', 'walnut-d', 'skin-d'] as const;
export type SurfaceName = (typeof COLOUR)[number] | (typeof DATA)[number];

const TEX = {} as Record<SurfaceName, THREE.Texture>;
let loading: Promise<void> | null = null;

/** One neutral pixel, so a missing file leaves a plain surface instead of a black one. */
function neutral(colour: boolean): THREE.Texture {
  const t = new THREE.DataTexture(new Uint8Array(colour ? [150, 150, 150, 255] : [128, 128, 128, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
}

/** Loads every surface image once. Resolves even if some fail. */
export function loadSurfaces(gl: THREE.WebGLRenderer): Promise<void> {
  if (loading) return loading;
  const loader = new THREE.TextureLoader();
  const aniso = Math.min(16, gl.capabilities.getMaxAnisotropy());
  const one = async (name: SurfaceName, colour: boolean) => {
    const t = await loader.loadAsync(`/textures/${name}.jpg`).catch(() => neutral(colour));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = aniso;
    if (colour) t.colorSpace = THREE.SRGBColorSpace;
    TEX[name] = t;
    gl.initTexture(t); // upload now, so the first frame in the cabin does not stall
  };
  loading = Promise.all([...COLOUR.map((n) => one(n, true)), ...DATA.map((n) => one(n, false))]).then(() => undefined);
  return loading;
}

/** A loaded surface image; `size` is the width in metres one tile covers. */
export function tex(name: SurfaceName, size?: number): THREE.Texture {
  const base = TEX[name] ?? neutral(false);
  if (!size) return base;
  const t = base.clone();
  t.repeat.set(1 / size, 1 / size);
  return t;
}

export interface SurfaceOpts {
  detail: SurfaceName;
  /** metres covered by one tile of the detail map */
  size: number;
  /** strength of the relief, the tone variation, the gloss variation and the broad hand-worn smudging of the gloss */
  normal?: number;
  tone?: number;
  rough?: number;
  smudge?: number;
  /** colour image projected the same way, with its own tile size; the grain runs along this axis */
  veneer?: SurfaceName;
  veneerSize?: number;
  grain?: 'y' | 'z';
  /** use the fuselage's own coordinates instead of projection: tiles around, tiles along. Also varies each panel slightly */
  wrap?: [number, number];
}

const VERT_HEAD = /* glsl */ `
varying vec3 vSurfP;
varying vec3 vSurfN;
#ifdef SURF_WRAP
varying vec2 vSurfUv;
#endif
`;
const VERT_BODY = /* glsl */ `
#ifdef USE_INSTANCING
  vSurfP = (instanceMatrix * vec4(position, 1.0)).xyz;
  vSurfN = mat3(instanceMatrix) * normal;
#else
  vSurfP = position;
  vSurfN = normal;
#endif
#ifdef SURF_WRAP
  vSurfUv = uv;
#endif
`;
const FRAG_HEAD = /* glsl */ `
varying vec3 vSurfP;
varying vec3 vSurfN;
uniform mat3 normalMatrix;
uniform sampler2D surfMap;
uniform vec4 surfK;
uniform float surfScale;
#ifdef SURF_WRAP
varying vec2 vSurfUv;
uniform vec2 surfWrap;
#endif
#ifdef SURF_VENEER
uniform sampler2D surfVeneer;
uniform float surfVScale;
#endif
float surfHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float surfNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(surfHash(i), surfHash(i + vec3(1,0,0)), f.x), mix(surfHash(i + vec3(0,1,0)), surfHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(surfHash(i + vec3(0,0,1)), surfHash(i + vec3(1,0,1)), f.x), mix(surfHash(i + vec3(0,1,1)), surfHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
`;
const FRAG_COLOUR = /* glsl */ `
  vec3 surfD = vec3(0.0);
  float surfB = 0.0;
  float surfPanel = 0.0;
#ifdef SURF_WRAP
  {
    vec2 q = vSurfUv * surfWrap;
    vec3 t = texture2D(surfMap, q).xyz - 0.5;
    vec3 n = normalize(vSurfN);
    surfD = vec3(-n.y, n.x, 0.0) * t.x + vec3(0.0, 0.0, 1.0) * t.y;
    surfB = t.z;
    surfPanel = surfHash(vec3(floor(q - vec2(0.12, 0.94)), 3.0)) - 0.5;
    diffuseColor.rgb *= 1.0 + surfPanel * 0.035;
  }
#else
  {
    vec3 w = pow(abs(normalize(vSurfN)), vec3(8.0));
    w /= w.x + w.y + w.z;
    vec3 p = vSurfP * surfScale;
#ifdef SURF_GRAINZ
    vec3 tx = texture2D(surfMap, p.yz).xyz - 0.5;
    surfD += w.x * vec3(0.0, tx.x, tx.y);
#else
    vec3 tx = texture2D(surfMap, p.zy).xyz - 0.5;
    surfD += w.x * vec3(0.0, tx.y, tx.x);
#endif
    vec3 ty = texture2D(surfMap, p.xz + 0.37).xyz - 0.5;
    vec3 tz = texture2D(surfMap, p.xy + 0.71).xyz - 0.5;
    surfD += w.y * vec3(ty.x, 0.0, ty.y) + w.z * vec3(tz.x, tz.y, 0.0);
    surfB = w.x * tx.z + w.y * ty.z + w.z * tz.z;
#ifdef SURF_VENEER
    vec3 v = vSurfP * surfVScale;
#ifdef SURF_GRAINZ
    vec3 c = w.x * texture2D(surfVeneer, v.yz).rgb;
#else
    vec3 c = w.x * texture2D(surfVeneer, v.zy).rgb;
#endif
    diffuseColor.rgb *= c + w.y * texture2D(surfVeneer, v.xz + 0.37).rgb + w.z * texture2D(surfVeneer, v.xy + 0.71).rgb;
#endif
  }
#endif
  diffuseColor.rgb *= max(0.0, 1.0 + surfB * 2.0 * surfK.y);
`;
const FRAG_ROUGH = /* glsl */ `
  {
    float s = surfNoise(vSurfP * 3.1) * 0.6 + surfNoise(vSurfP * 11.0) * 0.4 - 0.5;
    roughnessFactor = clamp(roughnessFactor * (1.0 - surfB * 2.0 * surfK.z + s * surfK.w) + surfPanel * 0.05, 0.03, 1.0);
  }
`;
const FRAG_NORMAL = /* glsl */ `
  normal = normalize(normal + normalMatrix * surfD * (surfK.x * 2.0 * faceDirection));
`;

/** Adds the detail map to a standard or physical material and returns it. */
export function surface<T extends THREE.MeshStandardMaterial>(mat: T, o: SurfaceOpts): T {
  const uniforms = {
    surfMap: { value: tex(o.detail) },
    surfScale: { value: 1 / o.size },
    surfK: { value: new THREE.Vector4(o.normal ?? 0.5, o.tone ?? 0.1, o.rough ?? 0.2, o.smudge ?? 0.15) },
    surfWrap: { value: new THREE.Vector2(...(o.wrap ?? [1, 1])) },
    surfVeneer: { value: o.veneer ? tex(o.veneer) : null },
    surfVScale: { value: 1 / (o.veneerSize ?? 1) },
  };
  const flags = [o.wrap && 'SURF_WRAP', o.veneer && 'SURF_VENEER', o.grain === 'z' && 'SURF_GRAINZ'].filter(Boolean) as string[];
  const defs = flags.map((f) => `#define ${f}\n`).join('');
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = defs + s.vertexShader.replace('#include <common>', `#include <common>\n${VERT_HEAD}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERT_BODY}`);
    s.fragmentShader =
      defs +
      s.fragmentShader
        .replace('#include <common>', `#include <common>\n${FRAG_HEAD}`)
        .replace('#include <color_fragment>', `#include <color_fragment>\n${FRAG_COLOUR}`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${FRAG_ROUGH}`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${FRAG_NORMAL}`);
  };
  mat.customProgramCacheKey = () => `surface:${flags.join()}`;
  return mat;
}
