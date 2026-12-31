import * as THREE from 'three';
import type { CabinClass } from '@/lib/cabin';
import { across, bar, box, cyl, grey, inDetail, lay, merge, pillow, smooth, stand, tubeX, upward, type P2 } from './geoKit';

const C = {
  shell: '#565a61',
  shellDark: '#2b2d31',
  arm: '#c9c7c2',
  trim: '#1f2125',
  bezel: '#060708',
  tray: '#74777d',
  metal: '#a3a7ae',
  metalDark: '#5d6066',
  cloth: '#cdc8be',
  belt: '#141518',
  buckle: '#c4c7cc',
  vest: '#c9531a',
  taupe: '#5b534c',
  ivory: '#cfc8ba',
  wood: '#ffffff', // the veneer map supplies the colour
  stone: '#d8d2c6',
  brass: '#b79a62',
};

export interface SeatGeometry {
  /** upholstery; vertex colour is a shade multiplier, tinted per seat */
  soft: THREE.BufferGeometry;
  /** shells, frames and fittings in their own colours */
  hard: THREE.BufferGeometry;
  /** polished veneer in the suites; the laundered headrest cover on row seats */
  trim?: THREE.BufferGeometry;
}

/** Recline of the row seats, and the rear face of their back shell at height y (where screens and trays mount). */
export const ROW_LEAN = Math.atan(0.125 / 0.7);
export const rowBackZ = (y: number) => 0.3 + ((y - 0.43) * 0.125) / 0.7;

function rowSeat(premium: boolean): SeatGeometry {
  const w = premium ? 0.49 : 0.44;
  const half = premium ? 0.26 : 0.235; // half the seat pitch: armrests, legs and beams are shared with the neighbour
  const top = premium ? 1.2 : 1.14;
  const T = premium ? 0.095 : 0.08;
  const lean = ROW_LEAN;
  const bz = rowBackZ;
  const backLen = (top - 0.455) / Math.cos(lean);

  const soft = [
    // seat cushion with a waterfall front edge and raised sides
    lay(
      pillow({
        w: w - 0.045,
        len: 0.49,
        t: premium ? 0.125 : 0.11,
        color: grey(0.96),
        rEnd: 0.07,
        nv: 4,
        seamU: [-0.7, 0.7],
        seamV: [0.3],
        front: (u, v) => 0.013 * Math.abs(u) ** 3 - 0.03 * (1 - smooth(0, 0.3, v)) ** 2 - 0.012 * smooth(0.72, 1, v),
        shade: (u, v, f) => (1 - 0.32 * f) * (1 - 0.16 * smooth(0.78, 1, v)),
      }),
      0.035,
      0,
      0.445,
      -0.28,
    ),
    // back with lumbar swell and side bolsters
    stand(
      pillow({
        w: w - 0.055,
        len: backLen,
        t: T,
        color: grey(0.86),
        rEnd: 0.075,
        nv: 6,
        seamU: [-0.62, 0.62],
        seamV: [0.3, 0.52],
        width: (v) => 1 - 0.07 * smooth(0.55, 1, v),
        front: (u, v) =>
          0.016 * Math.exp(-(((v - 0.2) / 0.17) ** 2)) + 0.024 * Math.abs(u) ** 2.4 * smooth(0.04, 0.2, v) * (1 - smooth(0.8, 1, v)),
        shade: (u, v, f) => (1 - 0.2 * f) * (0.84 + 0.16 * smooth(0, 0.16, v)),
      }),
      lean,
      0,
      0.455,
      bz(0.455) - 0.03 - T / 2,
    ),
    // headrest with wings
    stand(
      pillow({
        w: premium ? 0.34 : 0.31,
        len: 0.21,
        t: 0.092,
        color: grey(1.02),
        rEnd: 0.05,
        nx: 4,
        nv: 1,
        front: (u) => 0.026 * Math.abs(u) ** 2,
      }),
      lean,
      0,
      top - 0.065,
      bz(top - 0.065) - 0.03 - 0.046,
    ),
  ];
  if (premium) {
    // calf rest folded down in front of the cushion
    soft.push(stand(pillow({ w: w - 0.09, len: 0.3, t: 0.05, color: grey(0.8), rEnd: 0.04, nx: 4, nv: 2 }), 0.765, 0, 0.2, -0.5));
  }

  const ys = premium ? 0.98 * 1.03 : 0.98;
  const bezelW = premium ? 0.36 : 0.31;
  const bezelH = premium ? 0.215 : 0.195;
  const aw = premium ? 0.075 : 0.048;
  const arm: P2[] = [
    [-0.265, 0.612],
    [0.2, 0.598],
    [0.24, 0.672],
    [-0.2, 0.678],
    [-0.265, 0.662],
  ];
  const hard: THREE.BufferGeometry[] = [
    // back shell: its rear face carries the screen and the tray
    stand(
      pillow({
        w: w - 0.012,
        len: (top + 0.15 - 0.43) / Math.cos(lean),
        t: 0.03,
        color: C.shell,
        rc: 0.012,
        rEnd: 0.07,
        nx: 4,
        nv: 2,
        width: (v) => 1 - 0.17 * smooth(0.7, 1, v),
        shade: (u, v) => 0.82 + 0.18 * smooth(0, 0.3, v),
      }),
      lean,
      0,
      0.43,
      bz(0.43) - 0.015,
    ),
    box(bezelW + 0.045, bezelH + 0.05, 0.012, 0, ys - 0.006, bz(ys) + 0.005, C.shellDark, lean),
    box(bezelW, bezelH, 0.014, 0, ys, bz(ys) + 0.008, C.bezel, lean),
    box(0.03, 0.007, 0.006, bezelW / 2 - 0.03, ys - bezelH / 2 - 0.014, bz(ys - bezelH / 2 - 0.014) + 0.011, C.metal, lean),
    box(0.007, 0.007, 0.006, bezelW / 2 - 0.065, ys - bezelH / 2 - 0.014, bz(ys - bezelH / 2 - 0.014) + 0.011, '#3fae6a', lean),
    // tray table, stowed, with its latch
    box(w - 0.09, 0.205, 0.016, 0, 0.742, bz(0.742) + 0.009, C.tray, lean),
    box(w - 0.13, 0.165, 0.004, 0, 0.742, bz(0.742) + 0.018, '#7d8086', lean),
    box(0.07, 0.03, 0.01, 0, 0.855, bz(0.855) + 0.008, C.shellDark, lean),
    box(0.046, 0.018, 0.014, 0, 0.853, bz(0.853) + 0.014, C.buckle, lean),
    // literature pocket
    box(w - 0.11, 0.15, 0.026, 0, 0.552, bz(0.552) + 0.012, C.trim, lean),
    box(w - 0.105, 0.016, 0.03, 0, 0.622, bz(0.622) + 0.013, '#3b3e44', lean),
    // armrests with padded tops
    across(arm, aw, C.arm, -half, 0.022, 0.008),
    across(arm, aw, C.arm, half, 0.022, 0.008),
    box(aw - 0.012, 0.016, 0.425, -half, 0.6815, -0.0225, C.trim, 0.012),
    box(aw - 0.012, 0.016, 0.425, half, 0.6815, -0.0225, C.trim, 0.012),
    box(0.022, 0.24, 0.115, -half, 0.51, 0.21, C.arm, 0.12),
    box(0.022, 0.24, 0.115, half, 0.51, 0.21, C.arm, 0.12),
    // seat pan, life-vest pouch
    box(w - 0.05, 0.035, 0.4, 0, 0.388, -0.02, C.trim),
    box(0.22, 0.036, 0.13, 0, 0.352, -0.15, C.vest),
    box(0.05, 0.006, 0.134, 0, 0.352, -0.15, '#e9a37a'),
    // frame: two beams, legs, brace, floor fitting, baggage bar
    tubeX(0.021, half * 2, 0, 0.372, -0.13, C.metal, 8),
    tubeX(0.021, half * 2, 0, 0.372, 0.13, C.metal, 8),
    tubeX(0.008, half * 2, 0, 0.125, -0.215, C.metal, 6),
    // lap belt
    box(w * 0.8, 0.006, 0.044, 0, 0.497, 0.03, C.belt),
    box(0.058, 0.014, 0.05, 0.02, 0.502, 0.03, C.buckle),
  ];
  for (const x of [-half, half]) {
    hard.push(
      bar([x, 0.36, -0.13], [x, 0.02, -0.17], 0.015, C.metal, 6),
      bar([x, 0.36, 0.13], [x, 0.02, 0.22], 0.015, C.metal, 6),
      bar([x, 0.22, -0.146], [x, 0.035, 0.2], 0.01, C.metal, 6),
      bar([x, 0.125, -0.215], [x, 0.03, -0.17], 0.008, C.metal, 6),
      box(0.036, 0.022, 0.47, x, 0.012, 0.025, C.metalDark),
    );
  }
  if (premium) {
    hard.push(
      // cocktail ledge on the wider armrest and a foot bar under the seat in front
      box(0.06, 0.006, 0.12, half, 0.696, -0.12, C.shellDark),
      tubeX(0.012, w - 0.12, 0, 0.16, -0.62, C.metal, 8),
    );
  }
  // laundered headrest cover over the top of the headrest
  const cover =
    stand(
      pillow({ w: (premium ? 0.34 : 0.31) - 0.014, len: 0.112, t: 0.066, color: C.cloth, rEnd: 0.045, nx: 4, nv: 1, front: (u) => 0.027 * Math.abs(u) ** 2, shade: (u, v, f) => 1 - 0.1 * f }),
      lean,
      0,
      top - 0.065 + 0.1,
      bz(top - 0.065 + 0.1) - 0.03 - 0.046 - 0.016,
    );
  return { soft: merge(soft), hard: merge(hard), trim: merge([cover]) };
}

/** Plain (unquilted) point of the leather map, for bolsters and small pads. */
const PLAIN: [number, number] = [0, 0];

function businessPod(): SeatGeometry {
  const sx = -0.1; // the seat sits off-centre, away from the console
  const lean = 0.18;
  const soft = [
    lay(
      pillow({
        w: 0.54,
        len: 0.56,
        t: 0.125,
        color: grey(0.96),
        rEnd: 0.08,
        nv: 6,
        front: (u, v) => 0.016 * Math.abs(u) ** 3 - 0.03 * (1 - smooth(0, 0.28, v)) ** 2,
        shade: (u, v, f) => (1 - 0.3 * f) * (1 - 0.14 * smooth(0.8, 1, v)),
      }),
      0.03,
      sx,
      0.44,
      -0.31,
    ),
    stand(
      pillow({
        w: 0.53,
        len: 0.79,
        t: 0.125,
        color: grey(0.88),
        rEnd: 0.09,
        nx: 7,
        nv: 8,
        seamU: [-0.72, 0.72],
        seamDepth: 0.01,
        width: (v) => 1 - 0.06 * smooth(0.6, 1, v),
        front: (u, v) => 0.018 * Math.exp(-(((v - 0.2) / 0.18) ** 2)) + 0.03 * Math.abs(u) ** 2.6 * smooth(0.04, 0.2, v) * (1 - smooth(0.82, 1, v)),
        shade: (u, v, f) => (1 - 0.2 * f) * (0.85 + 0.15 * smooth(0, 0.16, v)),
      }),
      lean,
      sx,
      0.46,
      0.265,
    ),
    stand(pillow({ w: 0.39, len: 0.28, t: 0.1, color: grey(1.02), rEnd: 0.06, nx: 5, nv: 2, front: (u) => 0.03 * Math.abs(u) ** 2, flatUv: PLAIN }), lean, sx, 1.12, 0.355),
    // ottoman, throw cushion, padded headboard inside the shell
    lay(pillow({ w: 0.46, len: 0.25, t: 0.11, color: grey(0.92), rEnd: 0.05, nx: 5, nv: 2 }), 0, sx, 0.37, -0.67),
    stand(pillow({ w: 0.3, len: 0.27, t: 0.085, color: grey(1.14), rEnd: 0.07, nx: 4, nv: 2, flatUv: PLAIN }), 0.22, sx, 0.535, 0.185),
    stand(pillow({ w: 0.84, len: 0.6, t: 0.04, color: grey(0.78), rEnd: 0.04, nx: 8, nv: 2, rc: 0.014 }), 0, 0, 0.62, 0.528),
  ];
  const wall: P2[] = [
    [-0.48, 0.12],
    [-0.48, 0.6],
    [0.48, 0.6],
    [0.48, 0.12],
    [0.43, 0.12],
    [0.43, 0.55],
    [-0.43, 0.55],
    [-0.43, 0.12],
  ];
  const hard = [
    upward(wall, 0, 1.26, C.taupe, 0.07),
    upward([[0.43, -0.72], [0.48, -0.72], [0.48, 0.14], [0.43, 0.14]], 0, 0.92, C.taupe, 0.015),
    upward([[-0.48, -0.08], [-0.43, -0.08], [-0.43, 0.14], [-0.48, 0.14]], 0, 0.7, C.taupe, 0.015),
    box(0.6, 1.18, 0.04, sx + 0.04, 0.59, -0.72, C.taupe),
    box(0.56, 0.36, 0.012, sx, 1.0, -0.697, C.shellDark),
    box(0.54, 0.34, 0.016, sx, 1.0, -0.692, C.bezel),
    box(0.5, 0.3, 0.44, sx, 0.2, 0.05, C.trim),
    box(0.44, 0.28, 0.22, sx, 0.15, -0.545, C.trim),
    box(0.2, 0.6, 1.0, 0.33, 0.3, -0.2, C.taupe),
    box(0.11, 0.012, 0.16, 0.33, 0.636, 0.1, C.bezel),
    // table lamp and a metal kick strip
    cyl(0.008, 0.008, 0.2, 0.36, 0.72, -0.52, C.brass, 8),
    cyl(0.05, 0.028, 0.07, 0.36, 0.84, -0.52, C.cloth, 16),
    cyl(0.04, 0.04, 0.008, 0.36, 0.632, -0.52, C.brass, 16),
    box(0.964, 0.05, 0.006, 0, 0.03, 0.603, C.metal),
  ];
  const trim = [
    upward(wall, 1.26, 0.026, C.wood, 0.07, 0.006),
    box(0.22, 0.026, 1.02, 0.33, 0.613, -0.2, C.wood),
    box(0.56, 0.2, 0.012, sx, 0.68, -0.697, C.wood),
    box(0.6, 0.03, 0.05, sx + 0.04, 1.195, -0.72, C.wood),
  ];
  return { soft: merge(soft), hard: merge(hard), trim: merge(trim) };
}

function firstSuite(): SeatGeometry {
  const sx = -0.08;
  const lean = 0.173;
  const soft = [
    lay(
      pillow({
        w: 0.64,
        len: 0.62,
        t: 0.135,
        color: grey(0.97),
        rEnd: 0.09,
        nx: 7,
        nv: 6,
        front: (u, v) => 0.018 * Math.abs(u) ** 3 - 0.03 * (1 - smooth(0, 0.26, v)) ** 2,
        shade: (u, v, f) => (1 - 0.3 * f) * (1 - 0.14 * smooth(0.8, 1, v)),
      }),
      0.03,
      sx,
      0.445,
      -0.33,
    ),
    stand(
      pillow({
        w: 0.63,
        len: 0.82,
        t: 0.135,
        color: grey(0.89),
        rEnd: 0.1,
        nx: 8,
        nv: 8,
        seamU: [-0.74, 0.74],
        seamDepth: 0.011,
        width: (v) => 1 - 0.06 * smooth(0.6, 1, v),
        front: (u, v) => 0.02 * Math.exp(-(((v - 0.2) / 0.18) ** 2)) + 0.034 * Math.abs(u) ** 2.6 * smooth(0.04, 0.2, v) * (1 - smooth(0.82, 1, v)),
        shade: (u, v, f) => (1 - 0.2 * f) * (0.85 + 0.15 * smooth(0, 0.16, v)),
      }),
      lean,
      sx,
      0.47,
      0.31,
    ),
    stand(pillow({ w: 0.45, len: 0.3, t: 0.1, color: grey(1.02), rEnd: 0.07, nx: 5, nv: 2, front: (u) => 0.032 * Math.abs(u) ** 2, flatUv: PLAIN }), lean, sx, 1.16, 0.4),
    lay(pillow({ w: 0.7, len: 0.36, t: 0.13, color: grey(0.93), rEnd: 0.06, nx: 6, nv: 2 }), 0, sx, 0.375, -1.33),
    stand(pillow({ w: 0.36, len: 0.3, t: 0.09, color: grey(1.12), rEnd: 0.08, nx: 4, nv: 2, flatUv: PLAIN }), 0.22, sx, 0.545, 0.225),
    stand(pillow({ w: 0.88, len: 0.72, t: 0.045, color: grey(0.8), rEnd: 0.04, nx: 9, nv: 3, rc: 0.016 }), 0, 0, 0.62, 0.605),
  ];
  const wallH = 1.2;
  const back: P2[] = [
    [-0.5, 0.08],
    [-0.5, 0.68],
    [0.5, 0.68],
    [0.5, 0.08],
    [0.45, 0.08],
    [0.45, 0.63],
    [-0.45, 0.63],
    [-0.45, 0.08],
  ];
  const sideR: P2[] = [[0.45, -1.45], [0.5, -1.45], [0.5, 0.1], [0.45, 0.1]];
  const frontW: P2[] = [[-0.5, -1.45], [0.5, -1.45], [0.5, -1.4], [-0.5, -1.4]];
  const sideLa: P2[] = [[-0.5, -1.45], [-0.45, -1.45], [-0.45, -0.98], [-0.5, -0.98]];
  const sideLb: P2[] = [[-0.5, -0.12], [-0.45, -0.12], [-0.45, 0.1], [-0.5, 0.1]];
  const hard = [
    upward(back, 0, wallH + 0.22, C.ivory, 0.08, 0.008),
    upward(sideR, 0, wallH, C.ivory, 0.015, 0.008),
    upward(frontW, 0, wallH, C.ivory, 0.015, 0.008),
    upward(sideLa, 0, wallH, C.ivory, 0.015, 0.008),
    upward(sideLb, 0, wallH, C.ivory, 0.015, 0.008),
    // sliding door, part open
    box(0.02, wallH - 0.04, 0.46, -0.525, wallH / 2, -0.36, C.stone),
    box(0.012, 0.12, 0.02, -0.54, 0.95, -0.17, C.brass),
    box(0.84, 0.5, 0.012, -0.02, 0.84, -1.396, C.shellDark),
    box(0.8, 0.48, 0.018, -0.02, 0.84, -1.39, C.bezel),
    box(0.6, 0.3, 0.5, sx, 0.2, 0.08, C.trim),
    box(0.66, 0.28, 0.3, sx, 0.15, -1.15, C.trim),
    box(0.22, 0.64, 1.5, 0.34, 0.32, -0.42, C.ivory),
    box(0.13, 0.012, 0.19, 0.34, 0.678, 0.1, C.bezel),
    cyl(0.009, 0.009, 0.24, 0.36, 0.79, -0.95, C.brass, 8),
    cyl(0.06, 0.035, 0.085, 0.36, 0.93, -0.95, C.cloth, 16),
    cyl(0.05, 0.05, 0.01, 0.36, 0.674, -0.95, C.brass, 16),
    cyl(0.03, 0.024, 0.11, 0.33, 0.73, -0.5, C.stone, 12),
    box(1.004, 0.05, 0.006, 0, 0.03, 0.683, C.brass),
  ];
  const trim = [
    upward(back, wallH + 0.22, 0.03, C.wood, 0.08, 0.006),
    upward(sideR, wallH, 0.03, C.wood, 0.015, 0.006),
    upward(frontW, wallH, 0.03, C.wood, 0.015, 0.006),
    upward(sideLa, wallH, 0.03, C.wood, 0.015, 0.006),
    upward(sideLb, wallH, 0.03, C.wood, 0.015, 0.006),
    box(0.24, 0.028, 1.52, 0.34, 0.654, -0.42, C.wood),
    box(0.9, 0.24, 0.012, 0, 0.36, -1.394, C.wood),
    box(0.012, 0.5, 1.2, 0.444, 0.94, -0.6, C.wood),
  ];
  return { soft: merge(soft), hard: merge(hard), trim: merge(trim) };
}

/** Seat models with their origin on the floor, facing the nose (-z). `near` builds the full-detail version. */
export function seatGeometry(cls: CabinClass, near = false): SeatGeometry {
  if (near) return inDetail(() => seatGeometry(cls));
  if (cls === 'economy') return rowSeat(false);
  if (cls === 'premium') return rowSeat(true);
  if (cls === 'business') return businessPod();
  return firstSuite();
}

/** What waits on a seat that is already taken: a folded blanket with its paper band, and a pillow against the back. */
export function comfortKit(): { blanket: THREE.BufferGeometry; pillow: THREE.BufferGeometry } {
    const folds = [0, 1, 2].map((k) =>
      lay(
        pillow({ w: 0.3 - k * 0.004, len: 0.225 - k * 0.004, t: 0.03, color: '#8f8a84', rc: 0.014, rEnd: 0.016, nx: 5, nv: 3, front: (u, v) => 0.003 * Math.sin(u * 5 + k) * Math.sin(v * 7 + k * 2) }),
        0,
        k * 0.003,
        0.522 + k * 0.027,
        -0.225 + k * 0.002,
      ),
    );
    const band = box(0.05, 0.09, 0.232, 0.02, 0.552, -0.112, '#ff660a');
    const cushion = stand(
      pillow({
        w: 0.37,
        len: 0.27,
        t: 0.11,
        color: grey(1),
        rc: 0.05,
        rEnd: 0.05,
        nx: 8,
        nv: 8,
        thick: (v) => 0.55 + 0.45 * Math.sin(Math.PI * v),
        front: (u, v) => 0.02 * (1 - u * u) * Math.sin(Math.PI * v) - 0.006 * Math.exp(-(((u - 0.15 * v) / 0.12) ** 2)) * v,
      }),
      0.24,
      0,
      0.52,
      0.115,
    );
    return { blanket: merge([...folds, band]), pillow: merge([cushion]) };
}

/** Where the lamp shade sits in a luxury pod (unmirrored), for the glow sprites. */
export const LAMP_POS: Record<'first' | 'business', [number, number, number]> = {
  business: [0.36, 0.84, -0.52],
  first: [0.36, 0.93, -0.95],
};
