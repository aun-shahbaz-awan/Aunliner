import * as THREE from 'three';
import { CABIN } from '@/lib/cabin';
import { box, cyl, merge, mirrorX, paint, roundedShape, type P2 } from './geoKit';

const { radius: R, centerY: CY, length: L } = CABIN;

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
export function arcSkin(a0: number, a1: number, segs = 40, radius = R, unitV = false): THREE.BufferGeometry {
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
      uv.push(z, unitV ? i / segs : a * radius);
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
const WIN_W = 0.345;
const WIN_H = 0.49;
const WIN_R = 0.158;
/** Clear opening of the pane at the bottom of the reveal. */
export const PANE = { w: 0.236, h: 0.346, r: 0.1, depth: 0.071 };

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

function rrPoints(w: number, h: number, r: number, n = 10): P2[] {
  const pts: P2[] = [];
  const cx = w / 2 - r;
  const cy = h / 2 - r;
  const corner = (ox: number, oy: number, from: number) => {
    for (let i = 0; i <= n; i++) {
      const a = from + (i / n) * (Math.PI / 2);
      pts.push([ox + Math.cos(a) * r, oy + Math.sin(a) * r]);
    }
  };
  corner(cx, cy, 0);
  corner(-cx, cy, Math.PI / 2);
  corner(-cx, -cy, Math.PI);
  corner(cx, -cy, Math.PI * 1.5);
  return pts;
}

/**
 * Sculpted window reveal: a soft flange on the wall that funnels outward to the pane.
 * Local frame: x along the cabin, y up the wall, +z into the cabin; the wall surface is z = 0.
 */
export function windowRevealGeometry(): THREE.BufferGeometry {
  const rings = [
    { w: 0.41, h: 0.556, r: 0.19, z: -0.002, bend: 1 },
    { w: 0.396, h: 0.542, r: 0.184, z: 0.008, bend: 1 },
    { w: 0.374, h: 0.52, r: 0.173, z: 0.011, bend: 1 },
    { w: 0.352, h: 0.498, r: 0.162, z: 0.005, bend: 0.9 },
    { w: 0.318, h: 0.455, r: 0.145, z: -0.018, bend: 0.6 },
    { w: 0.28, h: 0.402, r: 0.124, z: -0.046, bend: 0.25 },
    { w: 0.254, h: 0.366, r: 0.108, z: -0.064, bend: 0 },
    { w: PANE.w, h: PANE.h, r: PANE.r, z: -PANE.depth, bend: 0 },
  ];
  const pos: number[] = [];
  const idx: number[] = [];
  let M = 0;
  for (const ring of rings) {
    const pts = rrPoints(ring.w, ring.h, ring.r);
    M = pts.length;
    for (const [x, y] of pts) pos.push(x, y, ring.z + ((y * y) / (2 * R)) * ring.bend);
  }
  for (let j = 0; j < rings.length - 1; j++) {
    for (let i = 0; i < M; i++) {
      const p0 = j * M + i;
      const p1 = j * M + ((i + 1) % M);
      idx.push(p0, p1, p0 + M, p1, p1 + M, p0 + M);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // the flange must face into the cabin
  if ((g.attributes.normal as THREE.BufferAttribute).getZ(2 * M) < 0) {
    for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    g.setIndex(idx);
    g.computeVertexNormals();
  }
  return g;
}

/** Flat pane shape at the bottom of the reveal, used for the glass. */
export function windowPaneGeometry(): THREE.BufferGeometry {
  const s = roundedRectPath(new THREE.Shape(), -PANE.w / 2 - 0.004, -PANE.h / 2 - 0.004, PANE.w + 0.008, PANE.h + 0.008, PANE.r);
  const g = new THREE.ShapeGeometry(s, 8);
  g.translate(0, 0, -PANE.depth - 0.004);
  return g;
}

/** Hairline joint between two side-wall panels, following the wall from the floor to the bins. */
export function wallSeamGeometry(side: 1 | -1): THREE.BufferGeometry {
  const a0 = Math.asin((0.01 - CY) / R);
  const a1 = Math.asin((1.77 - CY) / R);
  const pos: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  const n = 12;
  const r = R - 0.003;
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    const cx = Math.cos(a) * side;
    const sy = Math.sin(a);
    for (const z of [-0.0018, 0.0018]) {
      pos.push(r * cx, CY + r * sy, z);
      nor.push(-cx, -sy, 0);
    }
  }
  for (let i = 0; i < n; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return faceInward(g);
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
    [1.5, 1.8],
    [1.41, 1.98],
    [1.5, 2.27],
    [1.73, 2.42],
    [2.47, 2.44],
    [2.72, 2.02],
    [2.79, 1.75],
  ];
  const s = roundedShape(pts.map(([x, y]) => [x * side, y] as P2), 0.07);
  const g = new THREE.ExtrudeGeometry(s, { depth: length, bevelEnabled: false, curveSegments: 5 });
  return g;
}

/** Face of a side bin, from the lip up to the top, and of a centre bin (right-hand face). */
const SIDE_FACE: P2[] = [
  [1.468, 1.8],
  [1.378, 1.975],
  [1.468, 2.27],
  [1.7, 2.43],
];
const CENTRE_FACE: P2[] = [
  [0.535, 1.998],
  [0.712, 2.11],
  [0.7, 2.3],
  [0.668, 2.45],
];
export const BIN_MODULE = 1.08;

/**
 * One bin door: a shell that sits proud of the bin body with eased edges, plus its latch.
 * `where` picks the bin row: the right side wall, the left, or either face of the centre bins.
 */
export function binDoorGeometry(where: 'right' | 'left' | 'centreRight' | 'centreLeft'): THREE.BufferGeometry {
  const centre = where.startsWith('centre');
  const face = centre ? CENTRE_FACE : SIDE_FACE;
  const curve = new THREE.CatmullRomCurve3(face.map(([x, y]) => new THREE.Vector3(x, y, 0)), false, 'centripetal');
  const N = 18;
  const len = BIN_MODULE;
  const zs = [0.007, 0.011, 0.02, len - 0.02, len - 0.011, len - 0.007];
  const lift = [0, 0.009, 0.013, 0.013, 0.009, 0];
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const frame = (s: number) => {
    const p = curve.getPoint(s);
    const t = curve.getTangent(s);
    // the side bins face the aisle (-x), the centre bins face outward (+x)
    const n = centre ? new THREE.Vector2(t.y, -t.x) : new THREE.Vector2(-t.y, t.x);
    return { p, t, n };
  };
  for (let i = 0; i <= N; i++) {
    const s = i / N;
    const { p, n } = frame(s);
    const edge = Math.min(1, Math.sqrt(Math.min(s / 0.07, (1 - s) / 0.06)));
    for (let k = 0; k < zs.length; k++) {
      const o = lift[k] * edge;
      pos.push(p.x + n.x * o, p.y + n.y * o, zs[k]);
      uv.push(zs[k], s);
    }
  }
  const K = zs.length;
  for (let i = 0; i < N; i++) for (let k = 0; k < K - 1; k++) idx.push(i * K + k, i * K + k + 1, (i + 1) * K + k, i * K + k + 1, (i + 1) * K + k + 1, (i + 1) * K + k);
  let door = new THREE.BufferGeometry();
  door.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  door.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  door.setIndex(idx);
  door.computeVertexNormals();
  // faces must look the way the frame normal does
  const f = frame(0.5);
  const nrm = door.attributes.normal as THREE.BufferAttribute;
  const mid = Math.floor(N / 2) * K + 2;
  if (nrm.getX(mid) * f.n.x + nrm.getY(mid) * f.n.y < 0) {
    for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    door.setIndex(idx);
    door.computeVertexNormals();
  }
  door = paint(door.toNonIndexed(), '#ffffff');

  // latch: a dark recess with a metal paddle, low on the door where a hand reaches it
  const at = frame(centre ? 0.3 : 0.13);
  const basis = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(at.t.x, at.t.y, 0), new THREE.Vector3(at.n.x, at.n.y, 0).multiplyScalar(centre ? -1 : 1));
  basis.setPosition(at.p.x + at.n.x * 0.0125, at.p.y + at.n.y * 0.0125, len / 2);
  const sign = centre ? -1 : 1;
  const latch = merge([box(0.17, 0.05, 0.006, 0, 0, 0, '#35373b'), box(0.11, 0.02, 0.009, 0, -0.006, sign * 0.004, '#b9bcc2')]);
  latch.applyMatrix4(basis);
  const g = merge([door, latch]);
  return where === 'left' || where === 'centreLeft' ? mirrorX(g) : g;
}

export function centreBinGeometry(length: number): THREE.BufferGeometry {
  const s = roundedShape(
    [
      [-0.63, 2.46],
      [-0.69, 2.12],
      [-0.5, 2.0],
      [0.5, 2.0],
      [0.69, 2.12],
      [0.63, 2.46],
    ],
    0.07,
  );
  return new THREE.ExtrudeGeometry(s, { depth: length, bevelEnabled: false, curveSegments: 5 });
}

/** Half-width of the ceiling panels between the bins. */
export const CEIL_HALF = 1.66;

/** Arched height of the ceiling at x, before the per-bay vaulting. */
export const ceilingY = (x: number, vault = 0) => {
  const u = Math.min(1, Math.abs(x) / CEIL_HALF);
  return 2.452 + 0.135 * (1 - u * u) ** 0.9 + 0.05 * vault * (1 - 0.45 * u * u);
};

/**
 * One bay of ceiling: a shallow vault between two ribs, the way moulded ceiling panels sit between frames.
 * uv.x runs across the cabin (for the cove-light wash), uv.y along the bay.
 */
export function ceilingBayGeometry(): THREE.BufferGeometry {
  const nx = 30;
  const nz = 10;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= nz; j++) {
    const v = j / nz;
    const vault = Math.sin(Math.PI * v) ** 0.75;
    for (let i = 0; i <= nx; i++) {
      const u = i / nx;
      const x = -CEIL_HALF + u * CEIL_HALF * 2;
      pos.push(x, ceilingY(x, vault), v * BIN_MODULE);
      uv.push(u, v);
    }
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const p = j * (nx + 1) + i;
    idx.push(p, p + 1, p + nx + 1, p + 1, p + nx + 2, p + nx + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  if ((g.attributes.normal as THREE.BufferAttribute).getY(Math.floor(nz / 2) * (nx + 1) + nx / 2) > 0) {
    for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    g.setIndex(idx);
    g.computeVertexNormals();
  }
  return g;
}

/** Passenger service unit under the bins, facing down: plate, air vents, sign and call button. */
export function psuUnitGeometry(): THREE.BufferGeometry {
  const parts = [box(0.84, 0.008, 0.2, 0, -0.004, 0, '#dcd9d3'), box(0.66, 0.006, 0.13, 0, -0.009, 0, '#c9c6c0')];
  for (const x of [-0.21, 0, 0.21]) {
    parts.push(cyl(0.029, 0.031, 0.008, x, -0.014, 0.03, '#9a9da3', 12));
    parts.push(cyl(0.02, 0.025, 0.016, x, -0.018, -0.036, '#2d2f33', 8));
    parts.push(cyl(0.011, 0.011, 0.02, x, -0.019, -0.036, '#77797f', 6));
  }
  parts.push(box(0.075, 0.004, 0.03, -0.345, -0.01, 0.03, '#26282c'), box(0.075, 0.004, 0.03, 0.345, -0.01, 0.03, '#26282c'));
  parts.push(box(0.022, 0.005, 0.022, 0.105, -0.013, -0.036, '#e2a445'));
  return merge(parts);
}

/** The three reading-light lenses of a service unit, drawn unlit so they glow. */
export function psuLensGeometry(): THREE.BufferGeometry {
  return merge([-0.21, 0, 0.21].map((x) => cyl(0.021, 0.021, 0.004, x, -0.019, 0.03, '#ffffff', 12)));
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
