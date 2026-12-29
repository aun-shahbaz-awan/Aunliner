'use client';

import * as THREE from 'three';
import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useView } from '@/lib/store';
import { SKY_PRESETS } from './Sky';
import { BRAND_FONT, whenBrandFontReady } from './textures';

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
export const BRAND_ORANGE = '#ff4f00';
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
  const A = 112;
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

function merged(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  for (const p of parts) {
    const g = p.index ? p.toNonIndexed() : p;
    pos.push(...(g.attributes.position.array as Float32Array));
    nor.push(...(g.attributes.normal.array as Float32Array));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

/* ------------------------------------------------------------------ livery */

function liveryTextures(): { map: THREE.CanvasTexture; glow: THREE.CanvasTexture } {
  const W = 2048;
  const H = 4096;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  const e = document.createElement('canvas');
  e.width = W / 2;
  e.height = H / 2;
  const ectx = e.getContext('2d')!;
  const yOf = (z: number) => (1 - (z - Z_NOSE) / FUSE_LEN) * H; // canvas y for a station
  const pxm = H / FUSE_LEN; // pixels per metre along the fuselage
  const girth = W / (2 * Math.PI * FUSE_R); // pixels per metre around the constant section
  const doors = [-26.3, -9.3, 8.7, 20.6];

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
    // radome joint, skin joints and doors
    ctx.strokeStyle = 'rgba(40,46,56,0.09)';
    ctx.lineWidth = 2;
    for (const z of [-35.4, -17, -6, 5, 16]) {
      ctx.beginPath();
      ctx.moveTo(0, yOf(z));
      ctx.lineTo(W, yOf(z));
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(40,46,56,0.34)';
    ctx.lineWidth = 2.5;
    for (const z of doors) {
      for (const u of [0.262, 0.738]) {
        ctx.beginPath();
        ctx.roundRect(u * W - 0.98 * girth, yOf(z) - 0.55 * pxm, 1.96 * girth, 1.1 * pxm, 14);
        ctx.stroke();
        // door window
        ctx.fillStyle = '#161c28';
        ctx.beginPath();
        ctx.roundRect(u * W + (u < 0.5 ? 0.42 : -0.64) * girth, yOf(z) - 0.12 * pxm, 0.22 * girth, 0.24 * pxm, 6);
        ctx.fill();
      }
    }
    // cabin windows: glass with a light surround
    ectx.fillStyle = '#000';
    ectx.fillRect(0, 0, e.width, e.height);
    const ww = 0.26 * pxm;
    const wh = 0.36 * girth;
    for (let z = -27.2; z < 21.6; z += 0.547) {
      if (doors.some((d) => Math.abs(z - d) < 0.95)) continue;
      for (const u of [0.2715, 0.7285]) {
        const x = u * W;
        const y = yOf(z);
        ctx.fillStyle = '#d9dbdf';
        ctx.beginPath();
        ctx.roundRect(x - wh / 2 - 3, y - ww / 2 - 3, wh + 6, ww + 6, 8);
        ctx.fill();
        const g = ctx.createLinearGradient(x - wh / 2, 0, x + wh / 2, 0);
        g.addColorStop(0, u < 0.5 ? '#0d1119' : '#2b3446');
        g.addColorStop(1, u < 0.5 ? '#2b3446' : '#0d1119');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.roundRect(x - wh / 2, y - ww / 2, wh, ww, 6);
        ctx.fill();
        ectx.fillStyle = '#ffd9a0';
        ectx.beginPath();
        ectx.roundRect((x - wh / 2 + 2) / 2, (y - ww / 2 + 2) / 2, (wh - 4) / 2, (ww - 4) / 2, 2);
        ectx.fill();
      }
    }
    // wordmark and registration, both sides
    const mark = (u: number, rot: number) => {
      ctx.save();
      ctx.translate(W * u, yOf(-17.6));
      ctx.rotate(rot);
      ctx.scale(-1, -1);
      ctx.fillStyle = BRAND_INK;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 132px ${BRAND_FONT}`;
      ctx.fillText('Aunliner', 0, 0);
      ctx.restore();
      ctx.save();
      ctx.translate(W * (u < 0.5 ? 0.215 : 0.785), yOf(17.2));
      ctx.rotate(rot);
      ctx.scale(-1, -1);
      ctx.fillStyle = BRAND_INK;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `600 40px ${BRAND_FONT}`;
      ctx.fillText('A6-AUN', 0, 0);
      ctx.restore();
    };
    mark(0.345, -Math.PI / 2);
    mark(0.655, Math.PI / 2);
  };
  draw();
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 16;
  const glow = new THREE.CanvasTexture(e);
  glow.colorSpace = THREE.SRGBColorSpace;
  glow.anisotropy = 8;
  whenBrandFontReady(draw, map);
  return { map, glow };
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
  const N = 20;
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
  const g = new THREE.LatheGeometry(curve.getPoints(smooth), 64);
  g.rotateX(Math.PI / 2);
  g.computeVertexNormals();
  return g;
}

function bladeGeometry(): THREE.BufferGeometry {
  // one wide-chord fan blade, root at r = 0.42, tip at r = 1.5, twisted along its length
  const g = new THREE.PlaneGeometry(0.46, 1.08, 4, 10);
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

function Engine({ x, paint, metal, dark }: { x: number; paint: THREE.Material; metal: THREE.Material; dark: THREE.Material }) {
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
      <mesh geometry={geo.core} material={metal} castShadow />
      <mesh geometry={geo.plug} material={metal} />
      <mesh geometry={geo.pylon} material={paint} castShadow />
      <mesh position={[0, 0, -2.2]} material={dark}>
        <circleGeometry args={[1.5, 48]} />
      </mesh>
      <group ref={fan} position={[0, 0, -2.86]}>
        <instancedMesh ref={blades} args={[geo.blade, undefined, N]} frustumCulled={false}>
          <meshStandardMaterial color="#3a3f48" roughness={0.3} metalness={0.9} side={THREE.DoubleSide} />
        </instancedMesh>
        <mesh geometry={geo.spinner} position={[0, 0, 2.86]} material={metal} />
      </group>
    </group>
  );
}

function Light({ position, color, blink = 0 }: { position: [number, number, number]; color: string; blink?: number }) {
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ toneMapped: false }), []);
  const base = useMemo(() => new THREE.Color(color), [color]);
  useFrame(({ clock }) => {
    const glow = 0.6 + SKY_PRESETS[useView.getState().sky].glow * 5;
    const on = blink ? ((clock.elapsedTime + blink) % 1.4 < 0.08 ? 1 : 0.04) : 1;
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
            <sphereGeometry args={[1, 20, 14]} />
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
      glass: merged(PANES.flatMap((p) => [panePatch(p, 1, 0.02), panePatch(p, -1, 0.02)])),
      surround: merged(PANES.flatMap((p) => [panePatch(p, 1, 0.008, 0.16), panePatch(p, -1, 0.008, 0.16)])),
    }),
    [],
  );
  const tex = useMemo(() => liveryTextures(), []);

  const mats = useMemo(
    () => ({
      body: new THREE.MeshPhysicalMaterial({
        map: tex.map,
        emissiveMap: tex.glow,
        emissive: new THREE.Color('#ffffff'),
        emissiveIntensity: 0,
        roughness: 0.26,
        metalness: 0.04,
        clearcoat: 1,
        clearcoatRoughness: 0.05,
      }),
      paint: new THREE.MeshPhysicalMaterial({ color: '#f3f3f1', roughness: 0.28, metalness: 0.04, clearcoat: 1, clearcoatRoughness: 0.06, side: THREE.DoubleSide }),
      wing: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.45, clearcoat: 0.6, clearcoatRoughness: 0.18, side: THREE.DoubleSide }),
      fin: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.06, side: THREE.DoubleSide }),
      metal: new THREE.MeshStandardMaterial({ color: '#b9bec6', roughness: 0.16, metalness: 1, side: THREE.DoubleSide }),
      dark: new THREE.MeshStandardMaterial({ color: '#07090c', roughness: 0.7, side: THREE.DoubleSide }),
      glass: new THREE.MeshPhysicalMaterial({ color: '#0a0e14', roughness: 0.04, metalness: 0.6, clearcoat: 1, clearcoatRoughness: 0.02, side: THREE.DoubleSide, envMapIntensity: 1.6 }),
      surround: new THREE.MeshStandardMaterial({ color: '#1a1d22', roughness: 0.55, side: THREE.DoubleSide }),
    }),
    [tex],
  );

  useFrame((_, dt) => {
    const glow = SKY_PRESETS[useView.getState().sky].glow;
    mats.body.emissiveIntensity += (glow * 1.6 - mats.body.emissiveIntensity) * (1 - Math.exp(-dt * 2));
  });

  const tipY = wingY(SEMI);
  return (
    <group>
      <group ref={bodyRef}>
        <mesh geometry={geo.fuselage} material={mats.body} castShadow receiveShadow />
        <mesh geometry={geo.surround} material={mats.surround} />
        <mesh geometry={geo.glass} material={mats.glass} />
        <mesh geometry={geo.fin} material={mats.fin} castShadow />
        <mesh geometry={geo.stabR} material={mats.wing} castShadow />
        <mesh geometry={geo.stabL} material={mats.wing} castShadow />
        {/* wing-to-body fairing */}
        <mesh position={[0, -1.72, -1.6]} scale={[3.42, 1.86, 10.2]} material={mats.paint} castShadow receiveShadow>
          <sphereGeometry args={[1, 48, 28]} />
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
      <Engine x={KINK} paint={mats.paint} metal={mats.metal} dark={mats.dark} />
      <Engine x={-KINK} paint={mats.paint} metal={mats.metal} dark={mats.dark} />
    </group>
  );
}
