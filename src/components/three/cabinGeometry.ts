import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CABIN, type CabinClass } from '@/lib/cabin';

const { radius: R, centerY: CY, length: L } = CABIN;

type P2 = [number, number];

/* ------------------------------------------------------------ primitives */

function paint(g: THREE.BufferGeometry, color: string | number): THREE.BufferGeometry {
  const n = g.attributes.position.count;
  const c = new THREE.Color(color);
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

const grey = (v: number) => new THREE.Color(v, v, v).getHex();

/** Closed polygon with every corner rounded. */
export function roundedShape(pts: P2[], r: number): THREE.Shape {
  const s = new THREE.Shape();
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i + n - 1) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const v1: P2 = [p0[0] - p1[0], p0[1] - p1[1]];
    const v2: P2 = [p2[0] - p1[0], p2[1] - p1[1]];
    const l1 = Math.hypot(v1[0], v1[1]);
    const l2 = Math.hypot(v2[0], v2[1]);
    const rr = Math.min(r, l1 / 2.05, l2 / 2.05);
    const a: P2 = [p1[0] + (v1[0] / l1) * rr, p1[1] + (v1[1] / l1) * rr];
    const b: P2 = [p1[0] + (v2[0] / l2) * rr, p1[1] + (v2[1] / l2) * rr];
    if (i === 0) s.moveTo(a[0], a[1]);
    else s.lineTo(a[0], a[1]);
    s.quadraticCurveTo(p1[0], p1[1], b[0], b[1]);
  }
  s.closePath();
  return s;
}

function extrude(shape: THREE.Shape, depth: number, bevel: number, curve = 3): THREE.BufferGeometry {
  const d = Math.max(0.002, depth - bevel * 2);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: d,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: bevel > 0.012 ? 2 : 1,
    curveSegments: curve,
    steps: 1,
  });
  g.translate(0, 0, -d / 2);
  return g;
}

/** Side profile given in (z, y), extruded across the seat width. */
function across(pts: P2[], width: number, color: string | number, x = 0, r = 0.03, bevel = 0.014): THREE.BufferGeometry {
  const g = extrude(roundedShape(pts, r), width, bevel);
  g.rotateY(-Math.PI / 2);
  g.translate(x, 0, 0);
  return paint(g, color);
}

/** Plan outline given in (x, z), extruded upward from y0 to y0 + h. */
function upward(pts: P2[], y0: number, h: number, color: string | number, r = 0.03, bevel = 0.01): THREE.BufferGeometry {
  const g = extrude(roundedShape(pts.map(([x, z]) => [x, -z] as P2), r), h, bevel);
  g.rotateX(-Math.PI / 2);
  g.translate(0, y0 + h / 2, 0);
  return paint(g, color);
}

function box(w: number, h: number, d: number, x: number, y: number, z: number, color: string | number, rx = 0): THREE.BufferGeometry {
  const g: THREE.BufferGeometry = new THREE.BoxGeometry(w, h, d).toNonIndexed();
  if (rx) g.rotateX(rx);
  g.translate(x, y, z);
  return paint(g, color);
}

function cyl(rt: number, rb: number, h: number, x: number, y: number, z: number, color: string | number, seg = 14): THREE.BufferGeometry {
  const g: THREE.BufferGeometry = new THREE.CylinderGeometry(rt, rb, h, seg).toNonIndexed();
  g.translate(x, y, z);
  return paint(g, color);
}

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const clean = parts.map((p) => {
    const g = p.index ? p.toNonIndexed() : p;
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
    return g;
  });
  const m = mergeGeometries(clean, false)!;
  clean.forEach((p) => p.dispose());
  m.computeBoundingSphere();
  m.computeBoundingBox();
  return m;
}

/** Mirror a non-indexed geometry across the y-z plane, keeping faces outward. */
export function mirrorX(src: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = src.clone();
  for (const name of Object.keys(g.attributes)) {
    const a = g.attributes[name] as THREE.BufferAttribute;
    const size = a.itemSize;
    const arr = a.array as Float32Array;
    if (name === 'position' || name === 'normal') for (let i = 0; i < arr.length; i += 3) arr[i] = -arr[i];
    for (let t = 0; t < a.count; t += 3) {
      for (let k = 0; k < size; k++) {
        const i1 = (t + 1) * size + k;
        const i2 = (t + 2) * size + k;
        const tmp = arr[i1];
        arr[i1] = arr[i2];
        arr[i2] = tmp;
      }
    }
    a.needsUpdate = true;
  }
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

/* ------------------------------------------------------------ seats */

const C = {
  shell: '#34373c',
  shellLux: '#4b443d',
  trim: '#23252a',
  bezel: '#08090a',
  tray: '#5b5e64',
  metal: '#9a9ea6',
  cloth: '#efece6',
  belt: '#17181b',
  wood: '#6b4a31',
  woodDark: '#4a3220',
  stone: '#d8d2c6',
};

export interface SeatGeometry {
  /** upholstery; vertex colour is a shade multiplier, tinted per seat */
  soft: THREE.BufferGeometry;
  /** shells, frames and fittings in their own colours */
  hard: THREE.BufferGeometry;
}

function rowSeat(premium: boolean): SeatGeometry {
  const w = premium ? 0.49 : 0.44;
  const top = premium ? 1.2 : 1.14;
  const k = (top - 0.47) / 0.67; // stretch the back
  const bz = (y: number) => 0.3 + ((y - 0.43) * 0.125) / 0.7; // rear surface of the shell at height y
  const lean = Math.atan(0.125 / 0.7);
  const soft = [
    across([[-0.27, 0.4], [0.2, 0.385], [0.2, 0.47], [-0.2, 0.5], [-0.27, 0.47]], w - 0.04, grey(0.92), 0, 0.035),
    across([[0.16, 0.46], [0.27, 0.44], [0.27 + 0.12 * k, top - 0.02], [0.19 + 0.12 * k, top], [0.215, 0.78]], w - 0.05, grey(0.84), 0, 0.03),
    across([[0.155 + 0.12 * k, top - 0.06], [0.24 + 0.12 * k, top - 0.08], [0.285 + 0.12 * k, top + 0.16], [0.21 + 0.12 * k, top + 0.18]], w * 0.74, grey(1), 0, 0.03),
  ];
  if (premium) soft.push(across([[-0.5, 0.2], [-0.27, 0.4], [-0.25, 0.45], [-0.3, 0.45], [-0.54, 0.24]], w - 0.08, grey(0.8), 0, 0.02));
  const hz = 0.155 + 0.12 * k;
  const hard = [
    across([[0.275, 0.43], [0.3, 0.43], [0.3 + 0.125 * k, top - 0.01], [0.275 + 0.125 * k, top]], w - 0.02, C.shell, 0, 0.012, 0.006),
    box(w * 0.74, 0.15, 0.01, 0, top + 0.09, hz + 0.045, C.cloth, 0.22),
    box(premium ? 0.36 : 0.31, premium ? 0.215 : 0.195, 0.014, 0, 0.98 * (premium ? 1.03 : 1), bz(0.98) + 0.008, C.bezel, lean),
    box(w - 0.1, 0.19, 0.014, 0, 0.745, bz(0.745) + 0.008, C.tray, lean),
    box(0.05, 0.02, 0.02, 0, 0.85, bz(0.85) + 0.012, C.metal, lean),
    box(w - 0.12, 0.13, 0.022, 0, 0.555, bz(0.555) + 0.012, C.trim, lean),
    across([[-0.2, 0.6], [0.2, 0.585], [0.22, 0.635], [-0.2, 0.65]], premium ? 0.07 : 0.045, C.trim, -w / 2, 0.02, 0.008),
    across([[-0.2, 0.6], [0.2, 0.585], [0.22, 0.635], [-0.2, 0.65]], premium ? 0.07 : 0.045, C.trim, w / 2, 0.02, 0.008),
    box(0.03, 0.36, 0.035, -w * 0.3, 0.19, 0.14, C.metal),
    box(0.03, 0.36, 0.035, w * 0.3, 0.19, 0.14, C.metal),
    box(0.03, 0.03, 0.34, -w * 0.3, 0.035, 0.0, C.metal),
    box(0.03, 0.03, 0.34, w * 0.3, 0.035, 0.0, C.metal),
    box(w - 0.02, 0.05, 0.07, 0, 0.37, 0.04, C.metal),
    box(w * 0.78, 0.005, 0.045, 0, 0.487, 0.03, C.belt),
    box(0.06, 0.013, 0.055, 0.02, 0.492, 0.03, C.metal),
  ];
  return { soft: merge(soft), hard: merge(hard) };
}

function businessPod(): SeatGeometry {
  const sx = -0.1; // the seat sits off-centre, away from the console
  const soft = [
    across([[-0.3, 0.38], [0.24, 0.37], [0.24, 0.48], [-0.24, 0.5], [-0.3, 0.47]], 0.54, grey(0.94), sx, 0.04, 0.018),
    across([[0.2, 0.47], [0.33, 0.45], [0.47, 1.22], [0.38, 1.24], [0.26, 0.82]], 0.52, grey(0.86), sx, 0.035, 0.018),
    across([[0.345, 1.14], [0.44, 1.12], [0.485, 1.38], [0.4, 1.4]], 0.38, grey(1), sx, 0.035, 0.016),
    across([[-0.66, 0.3], [-0.43, 0.3], [-0.43, 0.42], [-0.66, 0.42]], 0.46, grey(0.9), sx, 0.035, 0.016),
    across([[0.3, 0.55], [0.36, 0.54], [0.4, 0.8], [0.33, 0.81]], 0.3, grey(1.12), sx, 0.03, 0.016),
  ];
  const hard = [
    upward([[-0.48, 0.12], [-0.48, 0.6], [0.48, 0.6], [0.48, 0.12], [0.43, 0.12], [0.43, 0.55], [-0.43, 0.55], [-0.43, 0.12]], 0, 1.26, C.shellLux, 0.04),
    upward([[-0.48, 0.12], [-0.48, 0.6], [0.48, 0.6], [0.48, 0.12], [0.43, 0.12], [0.43, 0.55], [-0.43, 0.55], [-0.43, 0.12]], 1.26, 0.025, C.wood, 0.04, 0.004),
    upward([[0.43, -0.72], [0.48, -0.72], [0.48, 0.14], [0.43, 0.14]], 0, 0.92, C.shellLux, 0.015),
    upward([[-0.48, -0.08], [-0.43, -0.08], [-0.43, 0.14], [-0.48, 0.14]], 0, 0.7, C.shellLux, 0.015),
    box(0.6, 1.18, 0.04, sx + 0.04, 0.59, -0.72, C.shellLux),
    box(0.54, 0.34, 0.016, sx, 1.0, -0.692, C.bezel),
    box(0.5, 0.3, 0.44, sx, 0.2, 0.05, C.trim),
    box(0.44, 0.28, 0.22, sx, 0.15, -0.545, C.trim),
    box(0.2, 0.6, 1.0, 0.33, 0.3, -0.2, C.shellLux),
    box(0.22, 0.022, 1.02, 0.33, 0.611, -0.2, C.wood),
    box(0.11, 0.012, 0.16, 0.33, 0.628, 0.1, C.bezel),
    cyl(0.008, 0.008, 0.2, 0.36, 0.72, -0.52, C.metal, 8),
    cyl(0.05, 0.028, 0.07, 0.36, 0.84, -0.52, C.cloth, 16),
    cyl(0.04, 0.04, 0.008, 0.36, 0.626, -0.52, C.metal, 16),
  ];
  return { soft: merge(soft), hard: merge(hard) };
}

function firstSuite(): SeatGeometry {
  const sx = -0.08;
  const soft = [
    across([[-0.32, 0.38], [0.28, 0.37], [0.28, 0.49], [-0.26, 0.51], [-0.32, 0.48]], 0.64, grey(0.95), sx, 0.045, 0.02),
    across([[0.24, 0.48], [0.38, 0.46], [0.52, 1.26], [0.42, 1.28], [0.3, 0.84]], 0.62, grey(0.87), sx, 0.04, 0.02),
    across([[0.39, 1.18], [0.49, 1.16], [0.535, 1.44], [0.445, 1.46]], 0.44, grey(1), sx, 0.04, 0.018),
    across([[-1.32, 0.3], [-0.98, 0.3], [-0.98, 0.44], [-1.32, 0.44]], 0.7, grey(0.92), sx, 0.04, 0.018),
    across([[0.33, 0.56], [0.4, 0.55], [0.45, 0.86], [0.37, 0.87]], 0.36, grey(1.14), sx, 0.035, 0.018),
  ];
  const wallH = 1.2;
  const ring = (h0: number, h: number, color: string, bevel: number, extra = 0.22) => [
    upward([[-0.5, 0.08], [-0.5, 0.68], [0.5, 0.68], [0.5, 0.08], [0.45, 0.08], [0.45, 0.63], [-0.45, 0.63], [-0.45, 0.08]], h0, h + extra, color, 0.05, bevel),
    upward([[0.45, -1.45], [0.5, -1.45], [0.5, 0.1], [0.45, 0.1]], h0, h, color, 0.015, bevel),
    upward([[-0.5, -1.45], [0.5, -1.45], [0.5, -1.4], [-0.5, -1.4]], h0, h, color, 0.015, bevel),
    upward([[-0.5, -1.45], [-0.45, -1.45], [-0.45, -0.98], [-0.5, -0.98]], h0, h, color, 0.015, bevel),
    upward([[-0.5, -0.12], [-0.45, -0.12], [-0.45, 0.1], [-0.5, 0.1]], h0, h, color, 0.015, bevel),
  ];
  const hard = [
    ...ring(0, wallH, C.shellLux, 0.008),
    ...ring(wallH, 0.028, C.wood, 0.004, 0).map((g, i) => (i === 0 ? g.translate(0, 0.22, 0) : g)),
    box(0.02, wallH - 0.04, 0.46, -0.525, wallH / 2, -0.36, C.stone),
    box(0.8, 0.48, 0.018, -0.02, 0.84, -1.39, C.bezel),
    box(0.6, 0.3, 0.5, sx, 0.2, 0.08, C.trim),
    box(0.66, 0.28, 0.3, sx, 0.15, -1.15, C.trim),
    box(0.22, 0.64, 1.5, 0.34, 0.32, -0.42, C.shellLux),
    box(0.24, 0.024, 1.52, 0.34, 0.652, -0.42, C.wood),
    box(0.13, 0.012, 0.19, 0.34, 0.67, 0.1, C.bezel),
    cyl(0.009, 0.009, 0.24, 0.36, 0.78, -0.95, C.metal, 8),
    cyl(0.06, 0.035, 0.085, 0.36, 0.92, -0.95, C.cloth, 16),
    cyl(0.05, 0.05, 0.01, 0.36, 0.668, -0.95, C.metal, 16),
    cyl(0.03, 0.024, 0.11, 0.33, 0.72, -0.5, C.stone, 12),
  ];
  return { soft: merge(soft), hard: merge(hard) };
}

/** Seat models with their origin on the floor, facing the nose (-z). */
export function seatGeometry(cls: CabinClass): SeatGeometry {
  if (cls === 'economy') return rowSeat(false);
  if (cls === 'premium') return rowSeat(true);
  if (cls === 'business') return businessPod();
  return firstSuite();
}

/** Where the lamp shade sits in a luxury pod (unmirrored), for the glow sprites. */
export const LAMP_POS: Record<'first' | 'business', [number, number, number]> = {
  business: [0.36, 0.84, -0.52],
  first: [0.36, 0.92, -0.95],
};

/* ------------------------------------------------------------ fuselage */

function faceInward(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = g.attributes.position as THREE.BufferAttribute;
  const idx = g.index!;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const n = new THREE.Vector3();
  const inward = new THREE.Vector3();
  let vote = 0;
  for (let t = 0; t < idx.count; t += 3) {
    a.fromBufferAttribute(pos, idx.getX(t));
    b.fromBufferAttribute(pos, idx.getX(t + 1));
    c.fromBufferAttribute(pos, idx.getX(t + 2));
    n.copy(b).sub(a).cross(c.sub(a));
    vote += n.dot(inward.set(-a.x, CY - a.y, 0));
  }
  if (vote < 0) {
    const arr = idx.array as Uint16Array | Uint32Array;
    for (let i = 0; i < arr.length; i += 3) {
      const t = arr[i + 1];
      arr[i + 1] = arr[i + 2];
      arr[i + 2] = t;
    }
    idx.needsUpdate = true;
  }
  return g;
}

/** Section of the fuselage lining between two angles (0 = +x horizon, π/2 = crown). */
export function arcSkin(a0: number, a1: number, segs = 40, radius = R): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const a = a0 + ((a1 - a0) * i) / segs;
    const cx = Math.cos(a);
    const sy = Math.sin(a);
    for (const z of [0, L]) {
      pos.push(radius * cx, CY + radius * sy, z);
      nor.push(-cx, -sy, 0);
      uv.push(z, a * radius);
    }
  }
  for (let i = 0; i < segs; i++) {
    const p = i * 2;
    idx.push(p, p + 1, p + 2, p + 1, p + 3, p + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return faceInward(g);
}

export const WINDOW_A0 = Math.asin((CABIN.windowY - CY) / R);
export const BAND_HALF = 0.3; // metres of arc above/below the window centre line
export const BAND_ANGLE = BAND_HALF / R;
const WIN_W = 0.25;
const WIN_H = 0.36;
const WIN_R = 0.105;

export function windowZs(): number[] {
  const out: number[] = [];
  for (let z = 1.0; z < L - 0.9; z += CABIN.windowPitch) out.push(z);
  return out;
}

function roundedRectPath<T extends THREE.Path>(p: T, x0: number, y0: number, w: number, h: number, r: number): T {
  p.moveTo(x0 + r, y0);
  p.lineTo(x0 + w - r, y0);
  p.absarc(x0 + w - r, y0 + r, r, -Math.PI / 2, 0, false);
  p.lineTo(x0 + w, y0 + h - r);
  p.absarc(x0 + w - r, y0 + h - r, r, 0, Math.PI / 2, false);
  p.lineTo(x0 + r, y0 + h);
  p.absarc(x0 + r, y0 + h - r, r, Math.PI / 2, Math.PI, false);
  p.lineTo(x0, y0 + r);
  p.absarc(x0 + r, y0 + r, r, Math.PI, Math.PI * 1.5, false);
  return p;
}

/** Side-wall strip with real window cut-outs, bent onto the fuselage. side = 1 (right, +x) or -1 (left). */
export function windowBand(side: 1 | -1): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, -BAND_HALF);
  shape.lineTo(L, -BAND_HALF);
  shape.lineTo(L, BAND_HALF);
  shape.lineTo(0, BAND_HALF);
  shape.closePath();
  for (const z of windowZs()) shape.holes.push(roundedRectPath(new THREE.Path(), z - WIN_W / 2, -WIN_H / 2, WIN_W, WIN_H, WIN_R));
  const g = new THREE.ShapeGeometry(shape, 8);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const nor = g.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getX(i);
    const a = WINDOW_A0 + pos.getY(i) / R;
    const cx = Math.cos(a) * side;
    const sy = Math.sin(a);
    pos.setXYZ(i, R * cx, CY + R * sy, z);
    nor.setXYZ(i, -cx, -sy, 0);
  }
  pos.needsUpdate = true;
  g.computeBoundingSphere();
  return faceInward(g);
}

/** Moulded surround that sits proud of the wall around each window. Lies in its own x-y plane, facing +z. */
export function windowFrameGeometry(): THREE.BufferGeometry {
  const s = roundedRectPath(new THREE.Shape(), -0.175, -0.235, 0.35, 0.47, 0.16);
  s.holes.push(roundedRectPath(new THREE.Path(), -WIN_W / 2 + 0.004, -WIN_H / 2 + 0.004, WIN_W - 0.008, WIN_H - 0.008, WIN_R));
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.01, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.01, bevelSegments: 2, curveSegments: 8 });
  g.translate(0, 0, -0.004);
  return g;
}

export const wallX = (y: number): number => Math.sqrt(Math.max(0, R * R - (y - CY) * (y - CY)));

/** Cross-section panel from x = inner out to the fuselage wall, floor to ceiling. side = ±1. */
export function sidePanel(inner: number, side: 1 | -1): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(inner * side, 0);
  const steps = 14;
  for (let i = 0; i <= steps; i++) {
    const y = (CABIN.ceilingY * i) / steps;
    s.lineTo((wallX(y) + 0.02) * side, y);
  }
  s.lineTo(inner * side, CABIN.ceilingY);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: false });
  g.translate(0, 0, -0.025);
  return g;
}

/** Overhead bin run along one side wall. */
export function sideBinGeometry(side: 1 | -1, length: number): THREE.BufferGeometry {
  const pts: P2[] = [
    [1.46, 1.79],
    [1.37, 1.98],
    [1.47, 2.28],
    [1.72, 2.44],
    [2.47, 2.44],
    [2.72, 2.02],
    [2.79, 1.75],
  ];
  const s = roundedShape(pts.map(([x, y]) => [x * side, y] as P2), 0.07);
  const g = new THREE.ExtrudeGeometry(s, { depth: length, bevelEnabled: false, curveSegments: 5 });
  return g;
}

/** Thin dark seam between bin doors, same outline as the bin, a hair larger. */
export function binSeamGeometry(side: 1 | -1): THREE.BufferGeometry {
  const pts: P2[] = [
    [1.455, 1.785],
    [1.362, 1.98],
    [1.464, 2.284],
    [1.72, 2.446],
  ];
  const outer = pts.map(([x, y]) => [x * side, y] as P2);
  const inner = pts.map(([x, y]) => [(x + 0.006) * side, y + 0.004] as P2).reverse();
  const s = new THREE.Shape();
  [...outer, ...inner].forEach(([x, y], i) => (i === 0 ? s.moveTo(x, y) : s.lineTo(x, y)));
  s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: 0.008, bevelEnabled: false });
}

export function centreBinGeometry(length: number): THREE.BufferGeometry {
  const s = roundedShape(
    [
      [-0.66, 2.46],
      [-0.72, 2.12],
      [-0.52, 1.99],
      [0.52, 1.99],
      [0.72, 2.12],
      [0.66, 2.46],
    ],
    0.07,
  );
  return new THREE.ExtrudeGeometry(s, { depth: length, bevelEnabled: false, curveSegments: 5 });
}

/** Shallow arched ceiling panel between the bins. */
export function ceilingGeometry(length: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-1.76, 2.43);
  s.quadraticCurveTo(0, 2.66, 1.76, 2.43);
  s.lineTo(1.76, 2.7);
  s.lineTo(-1.76, 2.7);
  s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: length, bevelEnabled: false, curveSegments: 16 });
}

/** A curtain gathered to one side of an aisle. */
export function curtainGeometry(): THREE.BufferGeometry {
  const front: P2[] = [];
  const back: P2[] = [];
  const N = 28;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const x = t * 0.34;
    const z = Math.sin(t * Math.PI * 5) * 0.035;
    front.push([x, z + 0.012]);
    back.push([x, z - 0.012]);
  }
  const s = new THREE.Shape();
  [...front, ...back.reverse()].forEach(([x, z], i) => (i === 0 ? s.moveTo(x, z) : s.lineTo(x, z)));
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 1.98, bevelEnabled: false });
  g.rotateX(-Math.PI / 2);
  g.translate(0, 0.04, 0);
  g.computeVertexNormals();
  return g;
}
