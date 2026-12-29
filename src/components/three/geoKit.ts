import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Small modelling kit shared by the seat and cabin generators. Everything returns painted, mergeable geometry. */

export type P2 = [number, number];

export function paint(g: THREE.BufferGeometry, color: string | number): THREE.BufferGeometry {
  const n = g.attributes.position.count;
  const c = new THREE.Color(color);
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

export const grey = (v: number) => new THREE.Color(v, v, v).getHex();

export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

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

export function extrude(shape: THREE.Shape, depth: number, bevel: number, curve = 2): THREE.BufferGeometry {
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
export function across(pts: P2[], width: number, color: string | number, x = 0, r = 0.03, bevel = 0.014): THREE.BufferGeometry {
  const g = extrude(roundedShape(pts, r), width, bevel);
  g.rotateY(-Math.PI / 2);
  g.translate(x, 0, 0);
  return paint(g, color);
}

/** Plan outline given in (x, z), extruded upward from y0 to y0 + h. */
export function upward(pts: P2[], y0: number, h: number, color: string | number, r = 0.03, bevel = 0.01): THREE.BufferGeometry {
  const g = extrude(roundedShape(pts.map(([x, z]) => [x, -z] as P2), r), h, bevel);
  g.rotateX(-Math.PI / 2);
  g.translate(0, y0 + h / 2, 0);
  return paint(g, color);
}

export function box(w: number, h: number, d: number, x: number, y: number, z: number, color: string | number, rx = 0): THREE.BufferGeometry {
  const g: THREE.BufferGeometry = new THREE.BoxGeometry(w, h, d).toNonIndexed();
  if (rx) g.rotateX(rx);
  g.translate(x, y, z);
  return paint(g, color);
}

export function cyl(rt: number, rb: number, h: number, x: number, y: number, z: number, color: string | number, seg = 14): THREE.BufferGeometry {
  const g: THREE.BufferGeometry = new THREE.CylinderGeometry(rt, rb, h, seg).toNonIndexed();
  g.translate(x, y, z);
  return paint(g, color);
}

/** Round tube lying across the cabin (along x). */
export function tubeX(r: number, len: number, x: number, y: number, z: number, color: string | number, seg = 10): THREE.BufferGeometry {
  const g: THREE.BufferGeometry = new THREE.CylinderGeometry(r, r, len, seg).toNonIndexed();
  g.rotateZ(Math.PI / 2);
  g.translate(x, y, z);
  return paint(g, color);
}

/** Round bar between two points. */
export function bar(a: [number, number, number], b: [number, number, number], r: number, color: string | number, seg = 8): THREE.BufferGeometry {
  const va = new THREE.Vector3(...a);
  const vb = new THREE.Vector3(...b);
  const len = va.distanceTo(vb);
  const g: THREE.BufferGeometry = new THREE.CylinderGeometry(r, r, len, seg).toNonIndexed();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize());
  g.applyQuaternion(q);
  g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  return paint(g, color);
}

export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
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

export interface PillowOpts {
  /** width across (x), length (local +y) and thickness (z); the front face looks toward -z */
  w: number;
  len: number;
  t: number;
  color: string | number;
  /** corner radius of the cross-section */
  rc?: number;
  /** corner radius of the outline, seen from the front */
  rEnd?: number;
  nx?: number;
  /** steps along the middle of the pad; the rounded ends add three each */
  nv?: number;
  /** width multiplier along the length, v in 0..1 */
  width?: (v: number) => number;
  /** thickness multiplier along the length */
  thick?: (v: number) => number;
  /** metres the front face swells toward the sitter; u in -1..1 across, v in 0..1 along */
  front?: (u: number, v: number) => number;
  /** metres the whole section shifts in z along the length (positive = away from the sitter) */
  bend?: (v: number) => number;
  /** colour multiplier; f is 0 on the front face and 1 on the back */
  shade?: (u: number, v: number, f: number) => number;
  /** fixed texture coordinate, for parts that should stay plain where the map has a pattern */
  flatUv?: [number, number];
}

/**
 * Upholstered pad: a rounded slab lofted along its length with soft ends and smooth normals.
 * Local frame: x across, y from 0 to len, z through the thickness with the front face at -z.
 */
export function pillow(o: PillowOpts): THREE.BufferGeometry {
  const nx = o.nx ?? 6;
  const nv = o.nv ?? 6;
  const cs = 2;
  const a0 = o.w / 2;
  const b0 = o.t / 2;
  const rEnd = o.rEnd ?? Math.min(o.w, o.len) * 0.14;
  // ring template: [side of the slab, parameter]; built per station because radii change
  const ring = (a: number, b: number, rc: number): { x: number; z: number; f: number }[] => {
    const pts: { x: number; z: number; f: number }[] = [];
    const ax = Math.max(0, a - rc);
    const bz = Math.max(0, b - rc);
    const arc = (cx: number, cz: number, from: number) => {
      for (let i = 0; i <= cs; i++) {
        const ang = from + (i / cs) * (Math.PI / 2);
        pts.push({ x: cx + Math.cos(ang) * rc, z: cz + Math.sin(ang) * rc, f: 0 });
      }
    };
    // front edge, left to right (z = -b)
    for (let i = 1; i < nx; i++) pts.push({ x: -ax + (2 * ax * i) / nx, z: -b, f: 0 });
    arc(ax, -bz, -Math.PI / 2); // front right corner
    arc(ax, bz, 0); // back right corner
    for (let i = 1; i < 3; i++) pts.push({ x: ax - (2 * ax * i) / 3, z: b, f: 0 });
    arc(-ax, bz, Math.PI / 2); // back left corner
    arc(-ax, -bz, Math.PI); // front left corner
    for (const p of pts) p.f = b > 1e-6 ? Math.min(1, Math.max(0, (p.z / b + 1) / 2)) : 0.5;
    return pts;
  };
  const M = ring(a0, b0, Math.min(b0, a0) * 0.5).length;
  const pos: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const base = new THREE.Color(o.color);
  // stations: three steps round each end, where the outline turns, then even steps along the middle
  const zone = Math.min(0.45, Math.max(rEnd, b0) / o.len);
  const vs: number[] = [0, zone * 0.18, zone * 0.55];
  for (let j = 0; j <= nv; j++) vs.push(zone + ((1 - 2 * zone) * j) / nv);
  vs.push(1 - zone * 0.55, 1 - zone * 0.18, 1);
  const rows = vs.length - 1;
  for (const v of vs) {
    const dEnd = Math.min(v, 1 - v) * o.len;
    const wMul = o.width ? o.width(v) : 1;
    const tMul = o.thick ? o.thick(v) : 1;
    let a = a0 * wMul;
    let b = b0 * tMul;
    const rt = b * 0.92;
    if (dEnd < rt) b *= Math.sqrt(Math.max(0, 1 - (1 - dEnd / rt) ** 2));
    if (dEnd < rEnd) a -= rEnd * (1 - Math.sqrt(Math.max(0, 1 - (1 - dEnd / rEnd) ** 2)));
    a = Math.max(a, 0.001);
    b = Math.max(b, 0.0004);
    const rc = Math.min(o.rc ?? b0 * 0.9, b, a);
    const pts = ring(a, b, rc);
    const shift = o.bend ? o.bend(v) : 0;
    for (const p of pts) {
      const u = a0 > 0 ? p.x / a0 : 0;
      const swell = o.front ? o.front(u, v) * (1 - p.f) * Math.min(1, b / (b0 * 0.6)) : 0;
      pos.push(p.x, v * o.len, p.z - swell + shift);
      if (o.flatUv) uv.push(o.flatUv[0], o.flatUv[1]);
      else uv.push(p.x + (p.f > 0.5 ? 0.37 : 0), v * o.len + p.z);
      const s = o.shade ? o.shade(u, v, p.f) : 1 - 0.14 * p.f;
      col.push(base.r * s, base.g * s, base.b * s);
    }
  }
  const idx: number[] = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < M; i++) {
      const p0 = j * M + i;
      const p1 = j * M + ((i + 1) % M);
      const p2 = p0 + M;
      const p3 = p1 + M;
      idx.push(p0, p2, p1, p1, p2, p3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // make sure faces look outward
  const nrm = g.attributes.normal as THREE.BufferAttribute;
  const mid = Math.floor(rows / 2) * M;
  if (nrm.getZ(mid) > 0) {
    for (let i = 0; i < idx.length; i += 3) {
      const t = idx[i + 1];
      idx[i + 1] = idx[i + 2];
      idx[i + 2] = t;
    }
    g.setIndex(idx);
    g.computeVertexNormals();
  }
  return g;
}

/** Place a pad built by `pillow`: lean it back by `lean` radians, then move its base to (x, y, z). */
export function stand(g: THREE.BufferGeometry, lean: number, x: number, y: number, z: number): THREE.BufferGeometry {
  if (lean) g.rotateX(lean);
  g.translate(x, y, z);
  return g;
}

/** Lay a pad flat with its front face up and its length running toward the tail (+z). */
export function lay(g: THREE.BufferGeometry, tilt: number, x: number, y: number, z: number): THREE.BufferGeometry {
  g.rotateX(Math.PI / 2 + tilt);
  g.translate(x, y, z);
  return g;
}
