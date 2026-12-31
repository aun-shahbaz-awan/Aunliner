'use client';

import * as THREE from 'three';
import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useView } from '@/lib/store';
import { SKY_PRESETS } from './Sky';
import { BRAND_FONT, whenBrandFontReady } from './textures';
import { surface } from './surfaces';

/**
 * Exterior of the Aunliner A9: a long-range twinjet lofted from measured sections
 * (drooped nose, flat crown, swept-up tail cone, supercritical wing with a
 * trailing-edge kink and blended winglets). Metres, aircraft frame: nose toward
 * -z, y up, fuselage centre line at y = 0. The cabin's front wall is at z = -28.
 */
export const FUSE_R = 3.1;
const Z_NOSE = -37;
const Z_BODY0 = -28; // nose section ends, constant section starts
const Z_BODY1 = 22.5; // tail cone starts
const Z_TAIL = 41;
const FUSE_LEN = Z_TAIL - Z_NOSE;
/** The brand orange is #ff4f00; the camera's tone curve pulls reds down, so the paint starts lighter to land on it. */
export const BRAND_ORANGE = '#ff660a';
export const BRAND_INK = '#14161a';

/* ------------------------------------------------------------------ curves */

/** Monotone cubic interpolation (PCHIP): smooth, and never overshoots the data. */
function pchip(xs: number[], ys: number[]): (x: number) => number {
  const n = xs.length;
  const h: number[] = [];
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    h.push(xs[i + 1] - xs[i]);
    d.push((ys[i + 1] - ys[i]) / h[i]);
  }
  const m: number[] = new Array(n).fill(0);
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) m[i] = 0;
    else {
      const w1 = 2 * h[i] + h[i - 1];
      const w2 = h[i] + 2 * h[i - 1];
      m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
    }
  }
  return (x: number) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (x > xs[i + 1]) i++;
    const t = (x - xs[i]) / h[i];
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h[i] * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h[i] * m[i + 1];
  };
}

// Nose: [fraction of nose length, crown, keel, half-width] in fuselage radii.
// The tip sits below the centre line and the crown breaks upward at the windshield.
const NOSE: [number, number, number, number][] = [
  [0, -0.1, -0.1, 0],
  [0.027, 0.1, -0.285, 0.19],
  [0.081, 0.2, -0.38, 0.3],
  [0.135, 0.305, -0.47, 0.4],
  [0.189, 0.405, -0.56, 0.49],
  [0.243, 0.495, -0.62, 0.54],
  [0.297, 0.575, -0.67, 0.585],
  [0.351, 0.648, -0.705, 0.64],
  [0.405, 0.715, -0.74, 0.695],
  [0.459, 0.775, -0.775, 0.75],
  [0.568, 0.87, -0.835, 0.825],
  [0.73, 0.955, -0.92, 0.915],
  [0.892, 0.994, -0.985, 0.978],
  [1, 1, -1, 1],
  [1.08, 1, -1, 1],
];
// Tail cone: crown stays flat, keel sweeps up, the cone closes around the APU exhaust.
const TAIL: [number, number, number, number][] = [
  [-0.06, 1, -1, 1],
  [0, 1, -1, 1],
  [0.135, 1, -0.82, 0.965],
  [0.3, 1, -0.6, 0.865],
  [0.42, 1, -0.41, 0.76],
  [0.57, 0.995, -0.15, 0.61],
  [0.78, 0.985, 0.23, 0.42],
  [0.89, 0.97, 0.46, 0.3],
  [0.96, 0.95, 0.58, 0.225],
  [1, 0.94, 0.62, 0.2],
];

const sq = Math.sqrt;
const noseQ = NOSE.map((r) => sq(r[0])); // interpolate against sqrt(s) so the tip is round, not pointed
const nose = [1, 2, 3].map((k) => pchip(noseQ, NOSE.map((r) => r[k])));
const tailU = TAIL.map((r) => r[0]);
const tail = [1, 2, 3].map((k) => pchip(tailU, TAIL.map((r) => r[k])));

export interface Section {
  /** centre height, half-height and half-width of the elliptical section */
  c: number;
  h: number;
  w: number;
}

/** Fuselage cross-section at station z. */
export function sectionAt(z: number): Section {
  let top = 1;
  let bot = -1;
  let w = 1;
  if (z < Z_BODY0) {
    const q = sq(Math.max(0, (z - Z_NOSE) / (Z_BODY0 - Z_NOSE)));
    top = nose[0](q);
    bot = nose[1](q);
    w = nose[2](q);
  } else if (z > Z_BODY1) {
    const u = Math.min(1, (z - Z_BODY1) / (Z_TAIL - Z_BODY1));
    top = tail[0](u);
    bot = tail[1](u);
    w = tail[2](u);
    // round the very end closed
    const e = (u - 0.975) / 0.025;
    if (e > 0) {
      const k = sq(Math.max(0, 1 - e * e));
      const mid = (top + bot) / 2;
      top = mid + ((top - bot) / 2) * k;
      bot = mid - ((top - mid) * 1);
      w *= k;
    }
  }
  return { c: ((top + bot) / 2) * FUSE_R, h: ((top - bot) / 2) * FUSE_R, w: w * FUSE_R };
}

/** Point on the skin. theta = 0 at the keel, π at the crown; +x side is theta in (0, π). */
function skin(z: number, theta: number, out = new THREE.Vector3()): THREE.Vector3 {
  const s = sectionAt(z);
  return out.set(s.w * Math.sin(theta), s.c - s.h * Math.cos(theta), z);
}

function skinNormal(z: number, theta: number): THREE.Vector3 {
  const e = 0.02;
  const a = skin(z, theta + e).sub(skin(z, theta - e));
  const b = skin(Math.min(Z_TAIL, z + e * 4), theta).sub(skin(Math.max(Z_NOSE + 0.001, z - e * 4), theta));
  return a.cross(b).normalize();
}

function stations(): number[] {
  const zs: number[] = [];
  const N = 64;
  for (let i = 0; i <= N; i++) zs.push(Z_NOSE + (Z_BODY0 - Z_NOSE) * Math.pow(i / N, 1.7) + (i === 0 ? 0.0006 : 0));
  for (let i = 1; i <= 8; i++) zs.push(Z_BODY0 + ((Z_BODY1 - Z_BODY0) * i) / 8);
  const M = 52;
  for (let i = 1; i <= M; i++) {
    const u = i / M;
    // extra rings where the cone closes
    zs.push(Z_BODY1 + (Z_TAIL - Z_BODY1) * (u < 0.9 ? u : 0.9 + 0.1 * (1 - Math.pow(1 - (u - 0.9) / 0.1, 2))) - (i === M ? 0.0006 : 0));
  }
  return zs;
}

function fuselageGeometry(): THREE.BufferGeometry {
  const zs = stations();
  const A = 192;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const p = new THREE.Vector3();
  zs.forEach((z) => {
    for (let k = 0; k <= A; k++) {
      skin(z, (k / A) * Math.PI * 2, p);
      pos.push(p.x, p.y, p.z);
      uv.push(k / A, (z - Z_NOSE) / FUSE_LEN);
    }
  });
  const row = A + 1;
  for (let i = 0; i < zs.length - 1; i++) {
    for (let k = 0; k < A; k++) {
      const a = i * row + k;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  // normals from the surface itself rather than from the triangles, so the nose tip and the seam shade cleanly
  const nor: number[] = [];
  zs.forEach((z, i) => {
    for (let k = 0; k <= A; k++) {
      if (i === 0) nor.push(0, -0.15, -0.99);
      else if (i === zs.length - 1) nor.push(0, 0, 1);
      else {
        const n = skinNormal(z, (k / A) * Math.PI * 2);
        nor.push(n.x, n.y, n.z);
      }
    }
  });
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

/* ------------------------------------------------------------------ flight deck glazing */

// Windshield: a band between a lower and an upper sill that wraps from the centre post round to the side.
// Both sills are [metres from the nose tip, metres out from the centre line] as a function of t (0 = centre, 1 = rearmost corner).
const GLAZE = 1.07; // the reference fuselage is slightly narrower than this one
const sillLow = (t: number): [number, number] => [(1.4 + 2.1 * Math.pow(t, 1.2)) * GLAZE * 0.97, 1.84 * Math.pow(t, 0.8) * GLAZE];
const sillTop = (t: number): [number, number] => [(2.26 + 1.22 * Math.pow(t, 1.1)) * GLAZE * 0.97, 1.6 * Math.pow(t, 0.86) * GLAZE];
// three panes a side, separated by posts
const PANES: [number, number][] = [
  [0.022, 0.5],
  [0.535, 0.79],
  [0.82, 1],
];

/** A pane that follows the fuselage skin, raised `lift` metres off it; `grow` widens it into a surround. */
function panePatch([t0, t1]: [number, number], side: 1 | -1, lift: number, grow = 0): THREE.BufferGeometry {
  const U = 14;
  const V = 6;
  const pos: number[] = [];
  const idx: number[] = [];
  const g0 = grow * 0.35;
  for (let j = 0; j <= V; j++) {
    for (let i = 0; i <= U; i++) {
      const t = Math.max(0, t0 - g0 * 0.12 + ((t1 - t0 + g0 * 0.24) * i) / U);
      const v = -grow * 0.9 + ((1 + grow * 1.8) * j) / V;
      const lo = sillLow(t);
      const hi = sillTop(t);
      const sFromTip = lo[0] + (hi[0] - lo[0]) * v;
      const x = Math.max(0.004, lo[1] + (hi[1] - lo[1]) * v);
      const z = Z_NOSE + sFromTip;
      const sec = sectionAt(z);
      const up = Math.PI - Math.asin(Math.min(0.9995, x / sec.w));
      const theta = side === 1 ? up : Math.PI * 2 - up;
      const p = skin(z, theta);
      p.addScaledVector(skinNormal(z, theta), lift);
      pos.push(p.x, p.y, p.z);
    }
  }
  for (let j = 0; j < V; j++) {
    for (let i = 0; i < U; i++) {
      const a = j * (U + 1) + i;
      idx.push(a, a + 1, a + U + 1, a + 1, a + U + 2, a + U + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function merged(parts: THREE.BufferGeometry[], withUv = false): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  for (const p of parts) {
    const g = p.index ? p.toNonIndexed() : p;
    pos.push(...(g.attributes.position.array as Float32Array));
    nor.push(...(g.attributes.normal.array as Float32Array));
    if (withUv) uv.push(...(g.attributes.uv.array as Float32Array));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  if (withUv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

/* ------------------------------------------------------------------ livery */

function liveryTexture(): THREE.CanvasTexture {
  const W = 2048;
  const H = 4096;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  const yOf = (z: number) => (1 - (z - Z_NOSE) / FUSE_LEN) * H; // canvas y for a station

  const draw = () => {
    ctx.fillStyle = '#f7f7f5';
    ctx.fillRect(0, 0, W, H);
    // belly, with a soft edge
    const belly = ctx.createLinearGradient(0, 0, W, 0);
    belly.addColorStop(0, '#c4c8ce');
    belly.addColorStop(0.105, '#c9ccd2');
    belly.addColorStop(0.13, '#f7f7f5');
    belly.addColorStop(0.87, '#f7f7f5');
    belly.addColorStop(0.895, '#c9ccd2');
    belly.addColorStop(1, '#c4c8ce');
    ctx.fillStyle = belly;
    ctx.fillRect(0, 0, W, H);
    // the grey belly stops short of the nose
    const fade = ctx.createLinearGradient(0, yOf(-27), 0, yOf(-31));
    fade.addColorStop(0, 'rgba(247,247,245,0)');
    fade.addColorStop(1, '#f7f7f5');
    ctx.fillStyle = fade;
    ctx.fillRect(0, yOf(-27), W, H - yOf(-27));
    // tail: the brand colour sweeps up from the belly line and takes the whole cone
    const y0 = yOf(21);
    const y1 = yOf(11);
    ctx.fillStyle = BRAND_ORANGE;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(W, 0);
    ctx.lineTo(W, y0);
    ctx.bezierCurveTo(W * 0.82, y0, W * 0.64, y1 + 240, W * 0.5, y1);
    ctx.bezierCurveTo(W * 0.36, y1 + 240, W * 0.18, y0, 0, y0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = BRAND_INK;
    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.moveTo(W, y0 + 44);
    ctx.bezierCurveTo(W * 0.82, y0 + 44, W * 0.64, y1 + 284, W * 0.5, y1 + 44);
    ctx.bezierCurveTo(W * 0.36, y1 + 284, W * 0.18, y0 + 44, 0, y0 + 44);
    ctx.stroke();
  };
  draw();
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 16;
  return map;
}

/** Lettering for the fuselage at close-up sharpness, on its own patch of skin. */
function letterTexture(text: string, weight: number, stretch: number, W: number, H: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  const draw = () => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = BRAND_INK;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `${weight} ${Math.round(H * 0.86)}px ${BRAND_FONT}`;
    ctx.translate(W / 2, H * 0.54);
    ctx.scale(stretch, 1);
    ctx.fillText(text, 0, 0, (W * 0.98) / stretch);
  };
  draw();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 16;
  whenBrandFontReady(draw, t);
  return t;
}

/** A passenger door drawn flat: seal line, scuff plate, handle, vent and porthole. */
function doorTexture(): THREE.CanvasTexture {
  const W = 512;
  const H = 960;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  const box = (x: number, y: number, w: number, h: number, r: number) => {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  };
  // warning outline, then the shadowed gap around the door
  ctx.strokeStyle = 'rgba(120,126,136,0.8)';
  ctx.lineWidth = 9;
  box(16, 16, W - 32, H - 32, 78);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(24,28,36,0.9)';
  ctx.lineWidth = 5;
  box(40, 40, W - 80, H - 80, 62);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 2;
  box(45, 45, W - 90, H - 90, 58);
  ctx.stroke();
  const sill = ctx.createLinearGradient(0, H - 118, 0, H - 48);
  sill.addColorStop(0, '#aeb3ba');
  sill.addColorStop(1, '#868c95');
  ctx.fillStyle = sill;
  box(70, H - 112, W - 140, 58, 8);
  ctx.fill();
  // porthole
  ctx.fillStyle = '#c6cad0';
  box(W / 2 - 52, 232, 104, 142, 48);
  ctx.fill();
  ctx.fillStyle = '#10151f';
  box(W / 2 - 38, 246, 76, 114, 36);
  ctx.fill();
  // handle in its recess, vent flap, hinge covers
  ctx.fillStyle = '#5f656e';
  box(W / 2 - 92, 512, 184, 54, 14);
  ctx.fill();
  ctx.fillStyle = '#dfe2e6';
  box(W / 2 - 78, 530, 156, 18, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(40,46,56,0.6)';
  ctx.lineWidth = 3;
  box(W / 2 - 60, 110, 120, 62, 10);
  ctx.stroke();
  for (const y of [300, 640]) {
    ctx.fillStyle = 'rgba(150,156,165,0.9)';
    box(52, y, 26, 88, 8);
    ctx.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 16;
  return t;
}

/** Gaps round the slats, flaps, ailerons, elevators and rudder, laid over the flying surfaces by their own coordinates. */
function hingeTexture(): THREE.CanvasTexture {
  const S = 2048;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, S, S);
  // where a chordwise position falls on the loop that runs trailing edge, top, leading edge, underside
  const u = (chord: number, top: boolean) => {
    const k = Math.acos(2 * chord - 1) / Math.PI / 2;
    return (top ? k : 1 - k) * S;
  };
  const gap = (x0: number, y0: number, x1: number, y1: number, w = 5) => {
    ctx.strokeStyle = 'rgba(30,34,42,0.62)';
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  };
  const breaks = [0.09, 0.3, 0.44, 0.6, 0.76];
  for (const top of [true, false]) {
    const hinge = u(0.73, top);
    const spoiler = u(0.62, top);
    const slat = u(0.11, top);
    gap(hinge, S * 0.03, hinge, S * 0.8);
    gap(slat, S * 0.03, slat, S * 0.8, 4);
    if (top) gap(spoiler, S * 0.12, spoiler, S * 0.6, 3);
    for (const b of breaks) {
      gap(hinge, b * S, top ? 0 : S, b * S, 4);
      gap(slat, b * S, u(0.004, top), b * S, 3);
      if (top && b > 0.1 && b < 0.62) gap(spoiler, b * S, hinge, b * S, 3);
    }
    // grime drawn back from the hinge line
    const g = ctx.createLinearGradient(hinge, 0, top ? 0 : S, 0);
    g.addColorStop(0, 'rgba(70,72,78,0.16)');
    g.addColorStop(1, 'rgba(70,72,78,0)');
    ctx.fillStyle = g;
    ctx.fillRect(Math.min(hinge, top ? 0 : S), 0, Math.abs(hinge - (top ? 0 : S)), S * 0.8);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = false;
  t.anisotropy = 16;
  return t;
}

/** Fan spinner: black with the white comma that shows ground crew the engine is turning. */
function spinnerTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#15171b';
  ctx.fillRect(0, 0, 1024, 256);
  ctx.strokeStyle = '#f4f4f2';
  ctx.lineCap = 'round';
  for (let i = 0; i <= 80; i++) {
    const k = i / 80;
    ctx.lineWidth = 10 + 40 * Math.sin(k * Math.PI);
    const x = k * 560;
    for (const o of [0, 1024]) {
      ctx.beginPath();
      ctx.moveTo(x + o - 4, 200 - k * 130);
      ctx.lineTo(x + o + 4, 199 - k * 130);
      ctx.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** A patch that lies on the fuselage: centre station z, arc centre u (0..1 round from the keel), size along and around in metres. */
function decal(z: number, u: number, along: number, around: number, lift: number, nz: number, nu: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const right = u < 0.5; // +x side
  const du = around / (2 * Math.PI * FUSE_R);
  for (let j = 0; j <= nu; j++) {
    for (let i = 0; i <= nz; i++) {
      const s = i / nz;
      const t = j / nu;
      // read from outside, text runs toward the nose on the right side and toward the tail on the left
      const zz = z + (right ? 0.5 - s : s - 0.5) * along;
      const theta = (u + (right ? 1 : -1) * (t - 0.5) * du) * Math.PI * 2;
      const n = skinNormal(zz, theta);
      const p = skin(zz, theta).addScaledVector(n, lift);
      pos.push(p.x, p.y, p.z);
      nor.push(n.x, n.y, n.z);
      uv.push(s, t);
    }
  }
  for (let j = 0; j < nu; j++) for (let i = 0; i < nz; i++) {
    const a = j * (nz + 1) + i;
    idx.push(a, a + 1, a + nz + 1, a + 1, a + nz + 2, a + nz + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

const DOORS = [-26.3, -9.3, 8.7, 20.6];

/** Cabin windows as real panes: a bright rim, dark glass set inside it that reflects the sky, and light behind it at night. */
function CabinWindows({ glass, rim }: { glass: THREE.Material; rim: THREE.Material }) {
  const a = useRef<THREE.InstancedMesh>(null);
  const b = useRef<THREE.InstancedMesh>(null);
  const spots = useMemo(() => {
    const out: [number, number][] = [];
    for (let z = -27.2; z < 21.6; z += 0.547) if (!DOORS.some((d) => Math.abs(z - d) < 0.95)) out.push([z, 0.2715], [z, 0.7285]);
    return out;
  }, []);
  const geo = useMemo(() => {
    const oval = (w: number, h: number, r: number) => {
      const s = new THREE.Shape();
      s.moveTo(-w / 2 + r, -h / 2);
      s.lineTo(w / 2 - r, -h / 2);
      s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
      s.lineTo(w / 2, h / 2 - r);
      s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
      s.lineTo(-w / 2 + r, h / 2);
      s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
      s.lineTo(-w / 2, -h / 2 + r);
      s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
      return s;
    };
    const frame = oval(0.315, 0.43, 0.14);
    frame.holes.push(oval(0.236, 0.346, 0.105));
    const g = new THREE.ExtrudeGeometry(frame, { depth: 0.002, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.008, bevelOffset: -0.008, bevelSegments: 2, curveSegments: 7 });
    return { rim: g, pane: new THREE.ShapeGeometry(oval(0.25, 0.36, 0.11), 7) };
  }, []);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const y = new THREE.Vector3();
    const zAxis = new THREE.Vector3(0, 0, 1);
    spots.forEach(([z, u], i) => {
      const n = skinNormal(z, u * Math.PI * 2);
      const x = zAxis.clone().multiplyScalar(u < 0.5 ? -1 : 1);
      y.crossVectors(n, x);
      const p = skin(z, u * Math.PI * 2);
      m.makeBasis(x, y, n).setPosition(p.clone().addScaledVector(n, 0.001));
      a.current?.setMatrixAt(i, m);
      m.setPosition(p.addScaledVector(n, 0.0045));
      b.current?.setMatrixAt(i, m);
    });
    for (const r of [a.current, b.current]) if (r) r.instanceMatrix.needsUpdate = true;
  }, [spots]);
  return (
    <>
      <instancedMesh ref={a} args={[geo.rim, rim, spots.length]} frustumCulled={false} raycast={() => null} />
      <instancedMesh ref={b} args={[geo.pane, glass, spots.length]} frustumCulled={false} raycast={() => null} />
    </>
  );
}

/** The small things that stand off a real fuselage: aerials, satellite dome, air-data probes, wipers. */
function fittings(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const crown = (z: number) => skin(z, Math.PI).y;
  const keel = (z: number) => skin(z, 0).y;
  const blade = (z: number, y: number, up: 1 | -1, h: number, c: number) => {
    const s = new THREE.Shape();
    s.moveTo(-c / 2, -0.05);
    s.lineTo(c / 2, -0.05);
    s.lineTo(c * 0.5, h * 0.98);
    s.lineTo(c * 0.12, h);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 2 });
    g.translate(0, 0, -0.01);
    g.rotateY(-Math.PI / 2);
    if (up < 0) g.rotateZ(Math.PI);
    g.translate(0, y, z);
    parts.push(g);
  };
  blade(-23, crown(-23), 1, 0.42, 0.42);
  blade(3.5, crown(3.5), 1, 0.42, 0.42);
  blade(-20.5, keel(-20.5), -1, 0.38, 0.4);
  blade(13, keel(13), -1, 0.38, 0.4);
  const dome = new THREE.SphereGeometry(1, 40, 20);
  dome.scale(0.62, 0.36, 2.5);
  dome.translate(0, crown(-2) - 0.06, -2);
  parts.push(dome);
  for (const side of [1, -1]) {
    // pitot probes below the side windows
    for (const [z, th] of [[-33.6, 0.34], [-33.2, 0.31]] as const) {
      const theta = (side > 0 ? th : 1 - th) * Math.PI * 2 * 0.72 + (side > 0 ? 0 : Math.PI * 2 * 0.28);
      const n = skinNormal(z, theta);
      const p = skin(z, theta);
      const mast = new THREE.BoxGeometry(0.014, 0.12, 0.05);
      mast.translate(0, 0.05, 0);
      const tube = new THREE.CylinderGeometry(0.012, 0.014, 0.26, 10);
      tube.rotateX(Math.PI / 2);
      tube.translate(0, 0.11, -0.09);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
      for (const g of [mast, tube]) {
        g.applyQuaternion(q);
        g.translate(p.x, p.y, p.z);
        parts.push(g);
      }
    }
  }
  return merged(parts);
}

/* ------------------------------------------------------------------ lifting surfaces */

/** Closed aerofoil loop: trailing edge, over the top to the leading edge, back underneath. x in 0..1 of chord. */
function aerofoil(n: number, t: number, camber: number): [number, number][] {
  const pts: [number, number][] = [];
  const at = (x: number, sign: 1 | -1): [number, number] => {
    const yt = 5 * t * (0.2969 * sq(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4);
    return [x, camber * 4 * x * (1 - x) + sign * yt];
  };
  for (let i = 0; i <= n; i++) pts.push(at((1 + Math.cos((Math.PI * i) / n)) / 2, 1));
  for (let i = 1; i <= n; i++) pts.push(at((1 - Math.cos((Math.PI * i) / n)) / 2, -1));
  return pts;
}

interface Rib {
  /** leading edge position */
  le: [number, number, number];
  chord: number;
  /** direction of the section's thickness (unit vector) */
  up: [number, number, number];
  t: number;
}

/** Skin a row of ribs into one smooth surface. Vertex colours mark the polished leading edge. */
function loft(ribs: Rib[], paint: string, edge: string): THREE.BufferGeometry {
  const N = 40;
  const pos: number[] = [];
  const col: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const cPaint = new THREE.Color(paint);
  const cEdge = new THREE.Color(edge);
  const c = new THREE.Color();
  ribs.forEach((r, i) => {
    const loop = aerofoil(N, r.t, 0.018);
    loop.forEach(([x, y], k) => {
      pos.push(r.le[0] + r.up[0] * y * r.chord, r.le[1] + r.up[1] * y * r.chord, r.le[2] + x * r.chord + r.up[2] * y * r.chord);
      c.copy(cPaint).lerp(cEdge, 1 - THREE.MathUtils.smoothstep(x, 0.025, 0.06));
      col.push(c.r, c.g, c.b);
      uv.push(k / (loop.length - 1), i / (ribs.length - 1));
    });
  });
  const L = N * 2 + 1;
  for (let i = 0; i < ribs.length - 1; i++) {
    for (let k = 0; k < L - 1; k++) {
      const a = i * L + k;
      idx.push(a, a + L, a + 1, a + 1, a + L, a + L + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export const WING_Y = -1.75;
const WING_LE0 = -8.6;
const KINK = 10.4;
const SEMI = 31.5;
const wingLE = (x: number) => WING_LE0 + (x <= KINK ? 0.5 * x : 0.5 * KINK + 0.54 * (x - KINK));
const wingChord = (x: number) => (x <= KINK ? 11.4 - 0.5 * x : 6.2 - ((6.2 - 2.6) * (x - KINK)) / (SEMI - KINK));
const wingY = (x: number) => WING_Y + 0.088 * x + Math.pow(x / SEMI, 3) * 0.7;

/** Wing with a straight inboard trailing edge and a blended winglet. side = 1 is the right wing. */
function wingGeometry(side: 1 | -1): THREE.BufferGeometry {
  const ribs: Rib[] = [];
  // the wing starts at the fuselage side: a root carried through to the centre line would rise through the cabin floor
  for (const x of [2.86, 3.6, 5, 7.5, KINK, 13, 16, 19, 22, 25, 28, 30, SEMI]) {
    const slope = 0.088 + (3 * 0.7 * x * x) / SEMI ** 3;
    const l = Math.hypot(1, slope);
    ribs.push({ le: [side * x, wingY(x), wingLE(x)], chord: wingChord(x), up: [(-slope / l) * side, 1 / l, 0], t: 0.14 - 0.045 * (x / SEMI) });
  }
  // winglet: the span line curls upward through 74° and runs on
  const tipSlope = Math.atan(0.088 + (3 * 0.7) / SEMI);
  const r = 1.5;
  let px = SEMI;
  let py = wingY(SEMI);
  let pz = wingLE(SEMI);
  let chord = 2.6;
  let a = tipSlope;
  const steps = 9;
  for (let i = 1; i <= steps + 5; i++) {
    const arc = i <= steps;
    const ds = arc ? (r * (1.29 - tipSlope)) / steps : 0.36;
    if (arc) a += (1.29 - tipSlope) / steps;
    px += Math.cos(a) * ds;
    py += Math.sin(a) * ds;
    pz += ds * 0.95;
    chord -= arc ? 0.105 : 0.16;
    ribs.push({ le: [side * px, py, pz], chord: Math.max(0.5, chord), up: [-Math.sin(a) * side, Math.cos(a), 0], t: 0.09 });
  }
  ribs.push({ le: [side * (px + Math.cos(a) * 0.1), py + Math.sin(a) * 0.1, pz + 0.3], chord: 0.06, up: [-Math.sin(a) * side, Math.cos(a), 0], t: 0.04 });
  return loft(ribs, '#d2d5da', '#f1f2f4');
}

function stabiliserGeometry(side: 1 | -1): THREE.BufferGeometry {
  const ribs: Rib[] = [];
  const span = 11.6;
  for (const x of [0, 0.8, 3, 6, 9, 11, span]) {
    const k = x / span;
    ribs.push({ le: [side * x, 1.75 + 0.115 * x, 30.4 + 0.66 * x], chord: 5.7 - 3.75 * k, up: [-0.114 * side, 0.993, 0], t: 0.1 });
  }
  ribs.push({ le: [side * (span + 0.12), 1.75 + 0.115 * span, 30.4 + 0.66 * span + 0.5], chord: 0.08, up: [-0.114 * side, 0.993, 0], t: 0.05 });
  return loft(ribs, '#d2d5da', '#f1f2f4');
}

function finGeometry(): THREE.BufferGeometry {
  const ribs: Rib[] = [];
  // [height above the centre line, leading edge z, chord]; the first ribs form the dorsal fillet
  const rows: [number, number, number][] = [
    [2.2, 24.2, 14.4],
    [3.05, 25.4, 13.2],
    [3.7, 27.9, 10.9],
    [4.6, 29.7, 9.4],
    [7, 32.6, 7.6],
    [9.5, 35.7, 5.6],
    [11.6, 38.2, 3.9],
    [12.15, 38.9, 3.3],
  ];
  for (const [y, z, c] of rows) ribs.push({ le: [0, y, z], chord: c, up: [1, 0, 0], t: 0.085 });
  ribs.push({ le: [0, 12.3, 39.6], chord: 0.1, up: [1, 0, 0], t: 0.04 });
  return loft(ribs, BRAND_ORANGE, BRAND_ORANGE);
}

/* ------------------------------------------------------------------ engines */

function spun(points: [number, number][], smooth = 48): THREE.BufferGeometry {
  const curve = new THREE.SplineCurve(points.map(([r, z]) => new THREE.Vector2(r, z)));
  const g = new THREE.LatheGeometry(curve.getPoints(smooth), 128);
  g.rotateX(Math.PI / 2);
  g.computeVertexNormals();
  return g;
}

function bladeGeometry(): THREE.BufferGeometry {
  // one wide-chord fan blade, root at r = 0.42, tip at r = 1.5, twisted along its length
  const g = new THREE.PlaneGeometry(0.46, 1.08, 8, 20);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const r = pos.getY(i) + 0.54; // 0 at root
    const k = r / 1.08;
    const tw = 0.95 - k * 0.5;
    const x = pos.getX(i) * (0.72 + 0.5 * Math.sin(k * Math.PI * 0.9));
    const sweep = k * k * 0.1;
    pos.setXYZ(i, x * Math.cos(tw) + sweep, 0.42 + r, x * Math.sin(tw));
  }
  g.computeVertexNormals();
  return g;
}

function Engine({ x, paint, metal, dark, hot, spin }: { x: number; paint: THREE.Material; metal: THREE.Material; dark: THREE.Material; hot: THREE.Material; spin: THREE.Material }) {
  const fan = useRef<THREE.Group>(null);
  const blades = useRef<THREE.InstancedMesh>(null);
  const geo = useMemo(
    () => ({
      // fan cowl: round intake lip, fattest a third of the way back, thin trailing edge, then the inner duct back to the lip
      cowl: spun([
        [1.5, -3.5], [1.56, -3.86], [1.66, -3.96], [1.76, -3.88], [1.86, -3.5], [1.93, -2.6], [1.95, -1.4], [1.9, -0.2], [1.78, 1.0], [1.64, 1.9], [1.56, 2.28],
        [1.52, 2.26], [1.46, 1.4], [1.5, -0.6], [1.53, -2.4], [1.5, -3.5],
      ]),
      lip: spun([[1.5, -3.5], [1.56, -3.86], [1.66, -3.96], [1.76, -3.88], [1.845, -3.56]], 20),
      core: spun([[1.16, 0.6], [1.2, 1.4], [1.1, 2.5], [0.9, 3.5], [0.78, 3.95], [0.72, 3.9], [0.7, 2.4]], 28),
      plug: spun([[0.62, 3.2], [0.56, 3.9], [0.36, 4.6], [0.12, 5.15], [0.01, 5.3]], 20),
      spinner: spun([[0.01, -3.72], [0.16, -3.66], [0.32, -3.42], [0.42, -3.1], [0.44, -2.86]], 20),
      blade: bladeGeometry(),
      pylon: (() => {
        const s = new THREE.Shape();
        s.moveTo(-3.0, 1.72);
        s.lineTo(1.7, 1.5);
        s.lineTo(4.9, 2.3);
        s.lineTo(4.9, 2.72);
        s.lineTo(0.8, 2.82);
        s.quadraticCurveTo(-1.4, 2.7, -3.0, 1.72);
        const g = new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.1, bevelSegments: 3, curveSegments: 12 });
        g.translate(0, 0, -0.08);
        g.rotateY(-Math.PI / 2);
        return g;
      })(),
    }),
    [],
  );
  const N = 22;
  useLayoutEffect(() => {
    const d = new THREE.Object3D();
    for (let i = 0; i < N; i++) {
      d.rotation.set(0, 0, (i / N) * Math.PI * 2);
      d.updateMatrix();
      blades.current?.setMatrixAt(i, d.matrix);
    }
    if (blades.current) blades.current.instanceMatrix.needsUpdate = true;
  }, []);
  useFrame((_, dt) => {
    if (fan.current) fan.current.rotation.z -= dt * 7;
  });
  const local = Math.abs(x);
  return (
    <group position={[x, wingY(local) - 2.42, wingLE(local) - 2.05]}>
      <mesh geometry={geo.cowl} material={paint} castShadow receiveShadow />
      <mesh geometry={geo.lip} material={metal} scale={1.004} />
      <mesh geometry={geo.core} material={hot} castShadow />
      <mesh geometry={geo.plug} material={hot} />
      <mesh geometry={geo.pylon} material={paint} castShadow />
      <mesh position={[0, 0, -2.2]} material={dark}>
        <circleGeometry args={[1.5, 96]} />
      </mesh>
      <group ref={fan} position={[0, 0, -2.86]}>
        <instancedMesh ref={blades} args={[geo.blade, undefined, N]} frustumCulled={false}>
          <meshStandardMaterial color="#9aa1ab" roughness={0.34} metalness={0.85} side={THREE.DoubleSide} />
        </instancedMesh>
        <mesh geometry={geo.spinner} position={[0, 0, 2.86]} material={spin} />
      </group>
    </group>
  );
}

function Light({ position, color, blink = 0 }: { position: [number, number, number]; color: string; blink?: number }) {
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ toneMapped: false }), []);
  const base = useMemo(() => new THREE.Color(color), [color]);
  useFrame(({ clock }) => {
    const glow = 0.6 + SKY_PRESETS[useView.getState().sky].glow * 5;
    const on = blink ? ((clock.elapsedTime + blink) % 1.4 < 0.08 ? 1 : 0.22) : 1;
    mat.color.copy(base).multiplyScalar(glow * on);
  });
  return (
    <mesh position={position} material={mat}>
      <sphereGeometry args={[0.14, 12, 12]} />
    </mesh>
  );
}

/** Flap-track fairings under the trailing edge. */
function Canoes({ side, material }: { side: 1 | -1; material: THREE.Material }) {
  return (
    <>
      {[6.2, 12.6, 18.4, 24.2].map((x, i) => {
        const len = 2.9 - i * 0.4;
        const drop = 0.26 - i * 0.03;
        return (
          <mesh key={x} position={[side * x, wingY(x) - drop, wingLE(x) + wingChord(x) - len * 0.5]} scale={[0.26 - i * 0.025, 0.34 - i * 0.035, len]} material={material} castShadow>
            <sphereGeometry args={[1, 40, 24]} />
          </mesh>
        );
      })}
    </>
  );
}

/** Complete exterior. `bodyRef` holds the fuselage and tail so they can be hidden while the camera is inside the cabin. */
export function Aircraft({ bodyRef }: { bodyRef?: React.Ref<THREE.Group> }) {
  const geo = useMemo(
    () => ({
      fuselage: fuselageGeometry(),
      wingR: wingGeometry(1),
      wingL: wingGeometry(-1),
      stabR: stabiliserGeometry(1),
      stabL: stabiliserGeometry(-1),
      fin: finGeometry(),
      word: merged([0.342, 0.658].map((u) => decal(-17.6, u, 12.1, 1.89, 0.006, 24, 10)), true),
      reg: merged([0.215, 0.785].map((u) => decal(17.2, u, 2.1, 0.44, 0.006, 6, 3)), true),
      door: merged(DOORS.flatMap((z) => [0.262, 0.738].map((u) => decal(z, u, 1.12, 2.1, 0.005, 4, 12))), true),
      fittings: fittings(),
      glass: merged(PANES.flatMap((p) => [panePatch(p, 1, 0.02), panePatch(p, -1, 0.02)])),
      surround: merged(PANES.flatMap((p) => [panePatch(p, 1, 0.008, 0.16), panePatch(p, -1, 0.008, 0.16)])),
    }),
    [],
  );
  const mats = useMemo(() => {
    const paintwork = { roughness: 0.34, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.045 };
    const hinge = hingeTexture();
    /** riveted skin projected on to the wings, tail and pods */
    const riveted = <T extends THREE.MeshStandardMaterial>(m: T, normal: number) => surface(m, { detail: 'skin-d', size: 2.4, normal, tone: 0.22, rough: 0.5, smudge: 0.5 });
    const sticker = (map: THREE.Texture) =>
      new THREE.MeshPhysicalMaterial({ ...paintwork, map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    return {
      body: surface(new THREE.MeshPhysicalMaterial({ ...paintwork, map: liveryTexture() }), { detail: 'skin-d', size: 1, wrap: [8, 30], normal: 1, tone: 0.3, rough: 0.5, smudge: 0.5 }),
      paint: riveted(new THREE.MeshPhysicalMaterial({ ...paintwork, color: '#f3f3f1', side: THREE.DoubleSide }), 0.5),
      wing: riveted(new THREE.MeshPhysicalMaterial({ vertexColors: true, map: hinge, roughness: 0.42, metalness: 0.25, clearcoat: 0.5, clearcoatRoughness: 0.22, side: THREE.DoubleSide }), 0.7),
      fin: riveted(new THREE.MeshPhysicalMaterial({ ...paintwork, vertexColors: true, map: hinge, side: THREE.DoubleSide }), 0.6),
      metal: surface(new THREE.MeshStandardMaterial({ color: '#c3c7cd', roughness: 0.2, metalness: 1, side: THREE.DoubleSide }), { detail: 'brushed-d', size: 0.7, normal: 0.12, tone: 0.06, rough: 0.5, smudge: 0.7 }),
      hot: surface(new THREE.MeshStandardMaterial({ color: '#8f8579', roughness: 0.36, metalness: 1, side: THREE.DoubleSide }), { detail: 'brushed-d', size: 0.5, normal: 0.2, tone: 0.12, rough: 0.6, smudge: 1 }),
      fitting: new THREE.MeshPhysicalMaterial({ ...paintwork, color: '#eceded' }),
      dark: new THREE.MeshStandardMaterial({ color: '#07090c', roughness: 0.7, side: THREE.DoubleSide }),
      glass: new THREE.MeshPhysicalMaterial({ color: '#0a0e14', roughness: 0.03, metalness: 0.5, clearcoat: 1, clearcoatRoughness: 0.02, side: THREE.DoubleSide, envMapIntensity: 1.5 }),
      surround: new THREE.MeshStandardMaterial({ color: '#1a1d22', roughness: 0.55, side: THREE.DoubleSide }),
      pane: new THREE.MeshPhysicalMaterial({ color: '#0b0f17', roughness: 0.05, metalness: 0.3, clearcoat: 1, clearcoatRoughness: 0.02, emissive: '#ffd19a', emissiveIntensity: 0, envMapIntensity: 1.3 }),
      rim: new THREE.MeshPhysicalMaterial({ color: '#d9dce1', roughness: 0.3, metalness: 0.4, clearcoat: 0.6 }),
      spin: new THREE.MeshPhysicalMaterial({ map: spinnerTexture(), roughness: 0.32, clearcoat: 0.8, side: THREE.DoubleSide }),
      word: sticker(letterTexture('Aunliner', 800, 1.12, 4096, 640)),
      reg: sticker(letterTexture('A6-AUN', 650, 1, 768, 160)),
      door: sticker(doorTexture()),
    };
  }, []);

  useFrame((_, dt) => {
    const glow = SKY_PRESETS[useView.getState().sky].glow;
    mats.pane.emissiveIntensity += (Math.max(0, glow - 0.12) * 1.6 - mats.pane.emissiveIntensity) * (1 - Math.exp(-dt * 2));
  });

  const tipY = wingY(SEMI);
  return (
    <group>
      <group ref={bodyRef}>
        <mesh geometry={geo.fuselage} material={mats.body} castShadow receiveShadow />
        <CabinWindows glass={mats.pane} rim={mats.rim} />
        <mesh geometry={geo.door} material={mats.door} renderOrder={1} receiveShadow />
        <mesh geometry={geo.word} material={mats.word} renderOrder={1} receiveShadow />
        <mesh geometry={geo.reg} material={mats.reg} renderOrder={1} receiveShadow />
        <mesh geometry={geo.fittings} material={mats.fitting} castShadow />
        <mesh geometry={geo.surround} material={mats.surround} />
        <mesh geometry={geo.glass} material={mats.glass} />
        <mesh geometry={geo.fin} material={mats.fin} castShadow />
        <mesh geometry={geo.stabR} material={mats.wing} castShadow />
        <mesh geometry={geo.stabL} material={mats.wing} castShadow />
        {/* wing-to-body fairing */}
        <mesh position={[0, -1.72, -1.6]} scale={[3.42, 1.86, 10.2]} material={mats.paint} castShadow receiveShadow>
          <sphereGeometry args={[1, 96, 56]} />
        </mesh>
        <Light position={[0, 3.2, -8]} color="#ff2a1a" blink={0.5} />
        <Light position={[0, -3.5, 2]} color="#ff2a1a" blink={1.1} />
        <Light position={[0, 2.6, 40.9]} color="#ffffff" blink={0.9} />
      </group>
      <mesh geometry={geo.wingR} material={mats.wing} castShadow receiveShadow />
      <mesh geometry={geo.wingL} material={mats.wing} castShadow receiveShadow />
      {([1, -1] as const).map((s) => (
        <group key={s}>
          <Canoes side={s} material={mats.paint} />
          <Light position={[s * (SEMI + 0.5), tipY + 0.35, wingLE(SEMI) + 0.4]} color={s === 1 ? '#19ff5a' : '#ff2a1a'} />
          <Light position={[s * (SEMI + 0.9), tipY + 1.1, wingLE(SEMI) + 2.6]} color="#ffffff" blink={s === 1 ? 0.3 : 0.32} />
        </group>
      ))}
      <Engine x={KINK} paint={mats.paint} metal={mats.metal} dark={mats.dark} hot={mats.hot} spin={mats.spin} />
      <Engine x={-KINK} paint={mats.paint} metal={mats.metal} dark={mats.dark} hot={mats.hot} spin={mats.spin} />
    </group>
  );
}
