'use client';

import * as THREE from 'three';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import {
  CABIN,
  CLASS_INFO,
  CLASS_ORDER,
  SEATS,
  SEATS_BY_CLASS,
  SEAT_BY_ID,
  SECTIONS,
  podMirrored,
  seatOffsetX,
  type CabinClass,
  type Seat,
} from '@/lib/cabin';
import { resolveMood, useBooking, useView, type SeatFilter } from '@/lib/store';
import {
  BAND_ANGLE,
  BIN_MODULE,
  PANE,
  WINDOW_A0,
  arcSkin,
  binDoorGeometry,
  ceilingBayGeometry,
  centreBinGeometry,
  curtainGeometry,
  psuLensGeometry,
  psuUnitGeometry,
  sideBinGeometry,
  sidePanel,
  wallSeamGeometry,
  windowBand,
  windowPaneGeometry,
  windowRevealGeometry,
  windowZs,
} from './cabinGeometry';
import { mirrorX } from './geoKit';
import { LAMP_POS, ROW_LEAN, comfortKit, rowBackZ, seatGeometry } from './seatGeometry';
import { surface, tex } from './surfaces';
import { cabinPanorama, glowRamp, screenTexture, signTexture, slatMap } from './textures';
import { rand01 } from '@/lib/rng';

const L = CABIN.length;
const CEIL = CABIN.ceilingY;
const R = CABIN.radius;
export const ACCENT = '#ff4f00';

/* ------------------------------------------------------------------ shell */

/** Reflections indoors come from a picture of the cabin itself, so gloss mirrors warm light and not the sky. */
function useCabinEnv(): THREE.Texture {
  const gl = useThree((s) => s.gl);
  return useMemo(() => {
    const pano = cabinPanorama();
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = pmrem.fromEquirectangular(pano).texture;
    pano.dispose();
    pmrem.dispose();
    return env;
  }, [gl]);
}

function useShellMaterials(env: THREE.Texture) {
  return useMemo(() => {
    const std = (p: THREE.MeshStandardMaterialParameters, k = 0.55) => new THREE.MeshStandardMaterial({ envMap: env, envMapIntensity: k, ...p });
    /** moulded cabin plastic: fine grain, slightly uneven gloss */
    const moulded = <T extends THREE.MeshStandardMaterial>(m: T, normal = 0.3, smudge = 0.22) =>
      surface(m, { detail: 'plastic-d', size: 0.085, normal, tone: 0.035, rough: 0.2, smudge });
    const cloth = <T extends THREE.MeshStandardMaterial>(m: T, size = 0.2) => surface(m, { detail: 'linen-d', size, normal: 0.9, tone: 0.4, rough: 0.1, smudge: 0 });
    const carpet = tex('carpet').clone();
    const pile = tex('carpet-n').clone();
    for (const t of [carpet, pile]) t.repeat.set((CABIN.floorHalf * 2 + 0.16) / 0.72, L / 0.72);
    return {
      wall: moulded(std({ color: '#ece8e1', roughness: 0.62 })),
      wash: moulded(std({ color: '#ece8e1', roughness: 0.62, emissiveMap: glowRamp('wash'), emissive: '#000000' })),
      dado: cloth(std({ color: '#b9b4ac', roughness: 0.95 }, 0.45)),
      grille: std({ map: slatMap(), roughness: 0.7 }, 0.3),
      reveal: moulded(std({ color: '#f3f0eb', roughness: 0.42 }, 0.75), 0.22),
      glass: new THREE.MeshPhysicalMaterial({ color: '#eaf2f8', roughness: 0.04, transparent: true, opacity: 0.1, envMap: env, envMapIntensity: 1.1, depthWrite: false }),
      shade: moulded(std({ color: '#e2dfd8', roughness: 0.7, side: THREE.DoubleSide })),
      binBody: moulded(std({ color: '#e4e1db', roughness: 0.75, emissive: '#4a4742' }, 0.4)),
      bin: moulded(
        new THREE.MeshPhysicalMaterial({ color: '#f3f1ed', vertexColors: true, roughness: 0.4, clearcoat: 0.45, clearcoatRoughness: 0.2, envMap: env, envMapIntensity: 0.8, side: THREE.DoubleSide }),
        0.16,
        0.3,
      ),
      rail: moulded(std({ color: '#ebe8e3', roughness: 0.46, emissive: '#4a4742' }, 0.7)),
      psu: moulded(std({ vertexColors: true, roughness: 0.52, emissive: '#3a3834' })),
      lens: new THREE.MeshBasicMaterial({ toneMapped: false }),
      seam: std({ color: '#a09c95', roughness: 0.9 }, 0.4),
      ceiling: moulded(std({ color: '#f5f2ed', roughness: 0.8, emissiveMap: glowRamp('cove'), emissive: '#000000' }, 0.5)),
      floor: std({ map: carpet, normalMap: pile, normalScale: new THREE.Vector2(1.2, 1.2), roughness: 1 }, 0.55),
      wood: surface(new THREE.MeshPhysicalMaterial({ roughness: 0.5, clearcoat: 0.4, clearcoatRoughness: 0.42, specularIntensity: 0.5, envMap: env, envMapIntensity: 0.8 }), {
        detail: 'walnut-d',
        size: 0.5,
        normal: 0.35,
        tone: 0,
        rough: 0.5,
        smudge: 0.3,
        veneer: 'walnut',
        veneerSize: 1.15,
      }),
      panel: moulded(std({ color: '#ddd8ce', roughness: 0.6 })),
      metal: surface(std({ color: '#c4bfb5', roughness: 0.3, metalness: 1 }, 1.1), { detail: 'brushed-d', size: 0.12, normal: 0.25, tone: 0.08, rough: 0.5, smudge: 0.4 }),
      curtain: cloth(new THREE.MeshPhysicalMaterial({ color: '#4b515c', roughness: 0.95, sheen: 1, sheenRoughness: 0.5, sheenColor: new THREE.Color('#9aa0ab'), side: THREE.DoubleSide, envMap: env, envMapIntensity: 0.5 }), 0.16),
      strip: new THREE.MeshBasicMaterial({ toneMapped: false }),
      path: new THREE.MeshBasicMaterial({ toneMapped: false }),
    };
  }, [env]);
}

type ShellMaterials = ReturnType<typeof useShellMaterials>;

function Sign({ text, z, y = 1.86, w = 1.5 }: { text: string; z: number; y?: number; w?: number }) {
  const tex = useMemo(() => signTexture(text), [text]);
  return (
    <mesh position={[0, y, z]}>
      <planeGeometry args={[w, w / 4]} />
      <meshBasicMaterial map={tex} transparent toneMapped={false} />
    </mesh>
  );
}

const MONUMENT_H = CEIL + 0.3;

function Monument({ x0, x1, z0, z1, m }: { x0: number; x1: number; z0: number; z1: number; m: ShellMaterials }) {
  const w = x1 - x0;
  const d = z1 - z0;
  return (
    <group position={[(x0 + x1) / 2, 0, (z0 + z1) / 2]}>
      <mesh position={[0, MONUMENT_H / 2, 0]} material={m.wood} castShadow receiveShadow>
        <boxGeometry args={[w, MONUMENT_H, d]} />
      </mesh>
      {/* pale end caps, a brushed waist rail and kick plate */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * (w / 2 + 0.006), MONUMENT_H / 2, 0]} material={m.panel} receiveShadow>
          <boxGeometry args={[0.012, MONUMENT_H, d + 0.012]} />
        </mesh>
      ))}
      <mesh position={[0, 1.02, 0]} material={m.metal}>
        <boxGeometry args={[w + 0.03, 0.018, d + 0.02]} />
      </mesh>
      <mesh position={[0, 0.07, 0]} material={m.metal}>
        <boxGeometry args={[w + 0.03, 0.14, d + 0.016]} />
      </mesh>
    </group>
  );
}

function Divider({ z, inner, m }: { z: number; inner: number; m: ShellMaterials }) {
  const right = useMemo(() => sidePanel(inner, 1), [inner]);
  const left = useMemo(() => sidePanel(inner, -1), [inner]);
  const curtain = useMemo(() => curtainGeometry(), []);
  return (
    <group position={[0, 0, z]}>
      <mesh geometry={right} material={m.panel} castShadow receiveShadow />
      <mesh geometry={left} material={m.panel} castShadow receiveShadow />
      <mesh geometry={curtain} material={m.curtain} position={[inner - 0.21, 0, 0.06]} scale={[0.6, 1, 1]} castShadow />
      <mesh geometry={curtain} material={m.curtain} position={[-inner + 0.005, 0, 0.06]} scale={[0.6, 1, 1]} castShadow />
    </group>
  );
}

/** Sculpted window reveals with glass and part-drawn shades for one side of the cabin. */
function Windows({ side, m }: { side: 1 | -1; m: ShellMaterials }) {
  const reveals = useRef<THREE.InstancedMesh>(null);
  const panes = useRef<THREE.InstancedMesh>(null);
  const shades = useRef<THREE.InstancedMesh>(null);
  const zs = useMemo(() => windowZs(), []);
  const geo = useMemo(() => ({ reveal: windowRevealGeometry(), pane: windowPaneGeometry() }), []);
  useLayoutEffect(() => {
    const d = new THREE.Object3D();
    const local = new THREE.Matrix4();
    const out = new THREE.Matrix4();
    // face into the cabin, then lean with the wall
    const q = new THREE.Quaternion()
      .setFromAxisAngle(new THREE.Vector3(0, 0, 1), side * WINDOW_A0)
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -side * (Math.PI / 2)));
    const y = CABIN.centerY + (R - 0.001) * Math.sin(WINDOW_A0);
    zs.forEach((z, i) => {
      d.position.set(side * (R - 0.001) * Math.cos(WINDOW_A0), y, z);
      d.quaternion.copy(q);
      d.scale.set(1, 1, 1);
      d.updateMatrix();
      reveals.current?.setMatrixAt(i, d.matrix);
      panes.current?.setMatrixAt(i, d.matrix);
      // a few shades are part drawn, the way a real cabin looks
      const r = rand01(`shade${side}${i}`);
      const drop = r > 0.9 ? 0.3 : r > 0.78 ? 0.15 : r > 0.66 ? 0.07 : 0.001;
      local.makeScale(PANE.w + 0.02, drop, 1).setPosition(0, PANE.h / 2 - drop / 2, -PANE.depth + 0.006);
      shades.current?.setMatrixAt(i, out.multiplyMatrices(d.matrix, local));
    });
    for (const r of [reveals.current, panes.current, shades.current]) if (r) r.instanceMatrix.needsUpdate = true;
  }, [zs, side]);
  return (
    <>
      <instancedMesh ref={reveals} args={[geo.reveal, m.reveal, zs.length]} frustumCulled={false} raycast={() => null} receiveShadow />
      <instancedMesh ref={panes} args={[geo.pane, m.glass, zs.length]} frustumCulled={false} raycast={() => null} renderOrder={2} />
      <instancedMesh ref={shades} args={[undefined, m.shade, zs.length]} frustumCulled={false} raycast={() => null}>
        <planeGeometry args={[1, 1]} />
      </instancedMesh>
    </>
  );
}

/** Repeats one piece of geometry along the cabin. */
function Run({
  geometry,
  material,
  zs,
  x = 0,
  y = 0,
  scaleZ = 1,
  shadow = false,
}: {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  zs: number[];
  x?: number;
  y?: number;
  scaleZ?: number;
  shadow?: boolean;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const d = new THREE.Object3D();
    zs.forEach((z, i) => {
      d.position.set(x, y, z);
      d.scale.set(1, 1, scaleZ);
      d.updateMatrix();
      ref.current?.setMatrixAt(i, d.matrix);
    });
    if (ref.current) ref.current.instanceMatrix.needsUpdate = true;
  }, [zs, x, y, scaleZ]);
  return <instancedMesh ref={ref} args={[geometry, material, zs.length]} frustumCulled={false} raycast={() => null} castShadow={shadow} receiveShadow />;
}

/** Centre bins hang over the middle seats from Premium Economy back: [start, length]. */
const CENTRE_BINS: [number, number][] = [
  [20.1, 4.9],
  [25.9, 9.9],
  [37.8, 10.9],
];

function Shell({ roof, hideLeft, env }: { roof: boolean; hideLeft: boolean; env: THREE.Texture }) {
  const m = useShellMaterials(env);
  const mood = useView((s) => s.mood);
  const sky = useView((s) => s.sky);
  const spec = resolveMood(mood, sky);

  const geo = useMemo(() => {
    const top = WINDOW_A0 + BAND_ANGLE;
    const bot = WINDOW_A0 - BAND_ANGLE;
    const washTop = Math.asin((1.77 - CABIN.centerY) / R);
    const floorA = Math.asin((0 - CABIN.centerY) / R);
    const grilleA = Math.asin((0.15 - CABIN.centerY) / R);
    return {
      upper: arcSkin(washTop, Math.PI - washTop, 44),
      washR: arcSkin(top, washTop, 6, R, true),
      washL: arcSkin(Math.PI - top, Math.PI - washTop, 6, R, true),
      lowerR: arcSkin(-1.3, bot, 16),
      lowerL: arcSkin(Math.PI - bot, Math.PI + 1.3, 16),
      grilleR: arcSkin(floorA, grilleA, 2, R - 0.008),
      grilleL: arcSkin(Math.PI - floorA, Math.PI - grilleA, 2, R - 0.008),
      bandR: windowBand(1),
      bandL: windowBand(-1),
      seamR: wallSeamGeometry(1),
      seamL: wallSeamGeometry(-1),
      binR: sideBinGeometry(1, L - 0.3),
      binL: sideBinGeometry(-1, L - 0.3),
      doorR: binDoorGeometry('right'),
      doorL: binDoorGeometry('left'),
      doorCR: binDoorGeometry('centreRight'),
      doorCL: binDoorGeometry('centreLeft'),
      bay: ceilingBayGeometry(),
      psu: psuUnitGeometry(),
      lens: psuLensGeometry(),
      centre: CENTRE_BINS.map(([, len]) => centreBinGeometry(len)),
    };
  }, []);

  const runs = useMemo(() => {
    const pitch = CABIN.windowPitch;
    const seams: number[] = [];
    for (let z = 1.0 + pitch * 1.5; z < L - 1; z += pitch * 2) seams.push(z);
    const doors: number[] = [];
    for (let z = 0.7; z + BIN_MODULE < L - 0.2; z += BIN_MODULE) doors.push(z);
    const bays: number[] = [];
    for (let z = 0.05; z < L; z += BIN_MODULE) bays.push(z);
    const rows: number[] = [];
    for (const sec of SECTIONS) for (let r = 0; r < sec.rows; r++) rows.push(sec.zStart + r * sec.pitch - 0.08);
    const centreRows = rows.filter((z) => CENTRE_BINS.some(([z0, len]) => z > z0 + 0.15 && z < z0 + len - 0.15));
    const centreDoors = CENTRE_BINS.map(([z0, len]) => {
      const n = Math.round(len / BIN_MODULE);
      return { scale: len / n / BIN_MODULE, zs: Array.from({ length: n }, (_, i) => z0 + (i * len) / n) };
    });
    return { seams, doors, bays, rows, centreRows, centreDoors };
  }, []);

  useEffect(() => {
    m.strip.color.set(spec.strip).multiplyScalar(1.1 + spec.intensity * 1.1);
    m.path.color.set(spec.strip).multiplyScalar(0.3 + spec.intensity * 0.25);
    m.lens.color.set('#fff1d8').multiplyScalar(1.1 + spec.intensity * 1.3);
    m.ceiling.emissive.set(spec.strip).multiplyScalar(0.1 + spec.intensity * 0.5);
    m.wash.emissive.set(spec.strip).multiplyScalar(0.06 + spec.intensity * 0.3);
  }, [spec, m]);

  return (
    <group>
      <mesh geometry={geo.upper} material={m.wall} castShadow receiveShadow />
      <mesh geometry={geo.washR} material={m.wash} castShadow receiveShadow />
      <mesh geometry={geo.lowerR} material={m.dado} castShadow receiveShadow />
      <mesh geometry={geo.grilleR} material={m.grille} />
      <mesh geometry={geo.bandR} material={m.wall} castShadow receiveShadow />
      <Windows side={1} m={m} />
      <Run geometry={geo.seamR} material={m.seam} zs={runs.seams} />
      <group visible={!hideLeft}>
        <mesh geometry={geo.washL} material={m.wash} castShadow receiveShadow />
        <mesh geometry={geo.lowerL} material={m.dado} castShadow receiveShadow />
        <mesh geometry={geo.grilleL} material={m.grille} />
        <mesh geometry={geo.bandL} material={m.wall} castShadow receiveShadow />
        <Windows side={-1} m={m} />
        <Run geometry={geo.seamL} material={m.seam} zs={runs.seams} />
      </group>

      <mesh rotation-x={-Math.PI / 2} position={[0, 0, L / 2]} material={m.floor} receiveShadow>
        <planeGeometry args={[CABIN.floorHalf * 2 + 0.16, L]} />
      </mesh>

      {/* floor path lighting */}
      {[-1, 1].map((s) => (
        <group key={s}>
          {[1.03, 1.65].map((x) => (
            <mesh key={x} position={[s * x, 0.008, 13]} material={m.path}>
              <boxGeometry args={[0.012, 0.008, 23.4]} />
            </mesh>
          ))}
          {[0.72, 1.19].map((x) => (
            <mesh key={x} position={[s * x, 0.008, 37.6]} material={m.path}>
              <boxGeometry args={[0.012, 0.008, 23]} />
            </mesh>
          ))}
        </group>
      ))}

      {/* end walls */}
      <mesh position={[0, CABIN.centerY, 0.02]} material={m.panel} receiveShadow>
        <circleGeometry args={[R, 48]} />
      </mesh>
      <mesh position={[0, CABIN.centerY, L - 0.02]} rotation-y={Math.PI} material={m.panel} receiveShadow>
        <circleGeometry args={[R, 48]} />
      </mesh>

      {/* galleys, dividers, lavatories */}
      <Monument x0={-1.0} x1={1.0} z0={0.3} z1={1.5} m={m} />
      <Sign text="First" z={1.515} />
      <Monument x0={-1.0} x1={1.0} z0={6.62} z1={6.78} m={m} />
      <Divider z={6.7} inner={1.7} m={m} />
      <Sign text="Business" z={6.795} />
      <Monument x0={-1.0} x1={1.0} z0={18.0} z1={19.5} m={m} />
      <Divider z={19.6} inner={1.7} m={m} />
      <Sign text="Premium Economy" z={19.515} w={1.7} />
      <Monument x0={-0.72} x1={0.72} z0={25.42} z1={25.58} m={m} />
      <Divider z={25.5} inner={1.7} m={m} />
      <Sign text="Economy" z={25.595} w={1.3} />
      <Monument x0={-0.7} x1={0.7} z0={36.0} z1={37.5} m={m} />
      <Sign text="Aunliner" z={37.515} w={1.2} />
      <Monument x0={-1.6} x1={1.6} z0={48.9} z1={49.7} m={m} />

      {/* ceiling, bins, service units and mood lighting: hidden in the cut-away overview */}
      <group visible={roof}>
        <Run geometry={geo.bay} material={m.ceiling} zs={runs.bays} />
        <mesh geometry={geo.binR} material={m.binBody} position={[0, 0, 0.15]} castShadow receiveShadow />
        <mesh geometry={geo.binL} material={m.binBody} position={[0, 0, 0.15]} castShadow receiveShadow />
        <Run geometry={geo.doorR} material={m.bin} zs={runs.doors} shadow />
        <Run geometry={geo.doorL} material={m.bin} zs={runs.doors} shadow />
        {[-1, 1].map((s) => (
          <group key={s}>
            {/* grab rail under the door lip, service channel, cove and wall-wash strips */}
            <mesh position={[s * 1.492, 1.782, L / 2]} material={m.rail} castShadow>
              <boxGeometry args={[0.07, 0.044, L - 0.3]} />
            </mesh>
            <mesh position={[s * 1.95, 1.768, L / 2]} material={m.rail} receiveShadow>
              <boxGeometry args={[0.86, 0.016, L - 0.3]} />
            </mesh>
            <Run geometry={geo.psu} material={m.psu} zs={runs.rows} x={s * 1.95} y={1.76} />
            <Run geometry={geo.lens} material={m.lens} zs={runs.rows} x={s * 1.95} y={1.76} />
            <mesh position={[s * 1.695, 2.446, L / 2]} material={m.strip}>
              <boxGeometry args={[0.05, 0.012, L - 0.6]} />
            </mesh>
            <mesh position={[s * 2.775, 1.752, L / 2]} material={m.strip}>
              <boxGeometry args={[0.02, 0.012, L - 0.6]} />
            </mesh>
          </group>
        ))}
        {CENTRE_BINS.map(([z0], i) => (
          <group key={z0}>
            <mesh geometry={geo.centre[i]} material={m.binBody} position={[0, 0, z0]} castShadow />
            <Run geometry={geo.doorCR} material={m.bin} zs={runs.centreDoors[i].zs} scaleZ={runs.centreDoors[i].scale} shadow />
            <Run geometry={geo.doorCL} material={m.bin} zs={runs.centreDoors[i].zs} scaleZ={runs.centreDoors[i].scale} shadow />
          </group>
        ))}
        <Run geometry={geo.psu} material={m.psu} zs={runs.centreRows} y={1.998} />
        <Run geometry={geo.lens} material={m.lens} zs={runs.centreRows} y={1.998} />
      </group>
    </group>
  );
}

/* ------------------------------------------------------------------ seats */

const COL_PICKED = new THREE.Color(ACCENT);
const COL_DIM = new THREE.Color('#0c0d0f');

function matchesFilter(seat: Seat, f: SeatFilter): boolean {
  if (f === 'window') return seat.window;
  if (f === 'aisle') return seat.aisle;
  if (f === 'legroom') return seat.extraLegroom || seat.cls === 'first' || seat.cls === 'business';
  return true;
}

function useSeatMaterials(cls: CabinClass, env: THREE.Texture) {
  return useMemo(() => {
    const leather = cls === 'first' || cls === 'business';
    const soft = leather
      ? surface(
          new THREE.MeshPhysicalMaterial({
            vertexColors: true,
            map: tex('quilt', 0.3),
            color: new THREE.Color(1.12, 1.12, 1.12),
            normalMap: tex('quilt-n', 0.3),
            normalScale: new THREE.Vector2(0.9, 0.9),
            roughness: 0.5,
            sheen: 0.2,
            sheenRoughness: 0.5,
            sheenColor: new THREE.Color('#fff2e0'),
            envMap: env,
            envMapIntensity: 0.95,
          }),
          { detail: 'leather-d', size: 0.17, normal: 0.75, tone: 0.16, rough: 0.35, smudge: 0.3 },
        )
      : surface(
          new THREE.MeshPhysicalMaterial({
            vertexColors: true,
            map: tex('seat', 0.12),
            // the pattern map is mid-grey, so the class colour is lifted to match
            color: new THREE.Color(2.5, 2.5, 2.5),
            roughness: 0.95,
            sheen: 0.7,
            sheenRoughness: 0.55,
            sheenColor: new THREE.Color('#8f9db8'),
            envMap: env,
            envMapIntensity: 0.9,
          }),
          { detail: 'cloth-d', size: 0.13, normal: 1.1, tone: 0.5, rough: 0.05, smudge: 0 },
        );
    const hard = surface(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.48, envMap: env, envMapIntensity: 0.95, clearcoat: 0.12, clearcoatRoughness: 0.35 }), {
      detail: 'plastic-d',
      size: 0.06,
      normal: 0.38,
      tone: 0.06,
      rough: 0.25,
      smudge: 0.3,
    });
    const trim = leather
      ? surface(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.36, clearcoat: 1, clearcoatRoughness: 0.07, envMap: env, envMapIntensity: 1 }), {
          detail: 'walnut-d',
          size: 0.4,
          normal: 0.25,
          tone: 0,
          rough: 0.4,
          smudge: 0.2,
          veneer: 'walnut',
          veneerSize: 0.8,
          grain: 'z',
        })
      : surface(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.95, sheen: 0.4, sheenColor: new THREE.Color('#ffffff'), envMap: env, envMapIntensity: 0.7 }), {
          detail: 'linen-d',
          size: 0.12,
          normal: 1,
          tone: 0.35,
          rough: 0,
          smudge: 0,
        });
    return { soft, hard, trim };
  }, [cls, env]);
}

/** Seats nearer than this are drawn in full detail. Distances are scaled by the zoom, so the cut-away counts too. */
const NEAR = 3.2;
const PARTS = ['soft', 'hard', 'trim'] as const;

function SeatLayer({ cls, mirrored, occupied, pickable, env }: { cls: CabinClass; mirrored: boolean; occupied: Set<string>; pickable: boolean; env: THREE.Texture }) {
  const seats = useMemo(() => SEATS_BY_CLASS[cls].filter((s) => podMirrored(s) === mirrored), [cls, mirrored]);
  const mat = useSeatMaterials(cls, env);
  // two versions of each model; every frame decides which seats are close enough for the detailed one
  const levels = useMemo(
    () =>
      [true, false].map((near) => {
        const g = seatGeometry(cls, near);
        const mesh = Object.fromEntries(
          PARTS.filter((k) => g[k]).map((k) => {
            const m = new THREE.InstancedMesh(mirrored ? mirrorX(g[k]!) : g[k]!, mat[k], seats.length);
            m.castShadow = m.receiveShadow = true;
            m.frustumCulled = false;
            m.count = 0;
            m.userData.near = near;
            if (k === 'soft') m.setColorAt(0, new THREE.Color('#ffffff')); // so the shader is built with seat colours from the start
            return [k, m];
          }),
        ) as unknown as Record<(typeof PARTS)[number], THREE.InstancedMesh>;
        return { near, mesh, list: [] as Seat[] };
      }),
    [cls, mirrored, mat, seats],
  );
  const passengers = useBooking((s) => s.passengers);
  const assignSeat = useBooking((s) => s.assignSeat);
  const hoverId = useView((s) => s.hoverId);
  const filter = useView((s) => s.filter);
  const setHover = useView((s) => s.setHover);
  const lastClick = useRef({ id: '', t: 0 });
  const colour = useRef<(s: Seat, c: THREE.Color) => void>(() => {});
  const tmp = useMemo(() => ({ d: new THREE.Object3D(), c: new THREE.Color(), dir: new THREE.Vector3(), key: '' }), []);

  const paintSeats = () => {
    for (const { mesh, list } of levels) {
      list.forEach((s, i) => {
        colour.current(s, tmp.c);
        mesh.soft.setColorAt(i, tmp.c);
      });
      if (mesh.soft.instanceColor) mesh.soft.instanceColor.needsUpdate = true;
    }
  };

  const place = () => {
    for (const { mesh, list } of levels) {
      for (const m of Object.values(mesh)) {
        m.count = list.length;
        list.forEach((s, i) => {
          tmp.d.position.set(s.x, 0, s.z);
          tmp.d.updateMatrix();
          m.setMatrixAt(i, tmp.d.matrix);
        });
        m.instanceMatrix.needsUpdate = true;
        m.boundingSphere = null; // worked out again the next time the pointer needs it
        m.boundingBox = null;
      }
    }
    paintSeats();
  };

  useFrame(({ camera }) => {
    const cam = camera as THREE.PerspectiveCamera;
    camera.getWorldDirection(tmp.dir);
    const zoom = Math.tan((cam.fov * Math.PI) / 360);
    let key = '';
    for (const s of seats) {
      const dx = s.x - camera.position.x;
      const dy = 0.7 - camera.position.y;
      const dz = s.z - camera.position.z;
      const dist = Math.hypot(dx, dy, dz);
      const ahead = dist < 1.6 || dx * tmp.dir.x + dy * tmp.dir.y + dz * tmp.dir.z > -0.3;
      key += ahead && dist * zoom < NEAR ? '1' : '0';
    }
    if (key === tmp.key) return;
    tmp.key = key;
    levels[0].list = seats.filter((_, i) => key[i] === '1');
    levels[1].list = seats.filter((_, i) => key[i] === '0');
    place();
  });

  useEffect(() => {
    const picked = new Set(passengers.map((p) => p.seatId).filter(Boolean) as string[]);
    const base = new THREE.Color(CLASS_INFO[cls].color);
    colour.current = (s, c) => {
      if (picked.has(s.id)) return void c.copy(COL_PICKED);
      c.copy(base);
      if (occupied.has(s.id)) return;
      if (!matchesFilter(s, filter)) c.lerp(COL_DIM, 0.72);
      if (hoverId === s.id) c.lerp(COL_PICKED, 0.5);
    };
    paintSeats();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [passengers, occupied, hoverId, filter, seats, cls, levels]);

  const seatAt = (e: ThreeEvent<PointerEvent | MouseEvent>): Seat | undefined =>
    e.instanceId === undefined ? undefined : levels[e.object.userData.near ? 0 : 1].list[e.instanceId];

  const handlers = {
    onPointerMove: (e: ThreeEvent<PointerEvent>) => {
      if (!pickable) return;
      e.stopPropagation();
      const s = seatAt(e);
      const id = s && !occupied.has(s.id) ? s.id : null;
      if (useView.getState().hoverId !== id) setHover(id);
      document.body.style.cursor = id ? 'pointer' : s ? 'not-allowed' : '';
    },
    onPointerOut: () => {
      setHover(null);
      document.body.style.cursor = '';
    },
    onClick: (e: ThreeEvent<MouseEvent>) => {
      // ignore the click that skipped the boarding fly-through
      if (!pickable || e.delta > 6 || performance.now() - useView.getState().boardedAt < 600) return;
      e.stopPropagation();
      const s = seatAt(e);
      if (!s || occupied.has(s.id)) return;
      const now = e.nativeEvent.timeStamp || performance.now();
      if (lastClick.current.id === s.id && now - lastClick.current.t < 450) {
        // second click on the same seat: sit in it
        lastClick.current.id = '';
        setHover(null);
        document.body.style.cursor = '';
        useView.getState().sitIn(s.id);
        return;
      }
      lastClick.current = { id: s.id, t: now };
      assignSeat(s.id);
    },
  };

  if (seats.length === 0) return null;
  return <>{levels.flatMap(({ near, mesh }) => Object.entries(mesh).map(([k, m]) => <primitive key={`${k}${near}`} object={m} {...handlers} />))}</>;
}

/** Folded blanket and pillow on every seat that is already taken. */
function TakenSeats({ occupied, env }: { occupied: Set<string>; env: THREE.Texture }) {
  const blankets = useRef<THREE.InstancedMesh>(null);
  const pillows = useRef<THREE.InstancedMesh>(null);
  const list = useMemo(() => SEATS.filter((s) => occupied.has(s.id)), [occupied]);
  const geo = useMemo(() => comfortKit(), []);
  const mat = useMemo(
    () => ({
      blanket: surface(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 1, sheen: 1, sheenRoughness: 0.45, sheenColor: new THREE.Color('#b9b2aa'), envMap: env, envMapIntensity: 0.8 }), {
        detail: 'cloth-d',
        size: 0.2,
        normal: 1.3,
        tone: 0.6,
        rough: 0,
        smudge: 0,
      }),
      pillow: surface(new THREE.MeshPhysicalMaterial({ vertexColors: true, color: '#cbc6bc', roughness: 0.95, sheen: 0.5, sheenColor: new THREE.Color('#ffffff'), envMap: env, envMapIntensity: 0.75 }), {
        detail: 'linen-d',
        size: 0.13,
        normal: 1,
        tone: 0.3,
        rough: 0,
        smudge: 0,
      }),
    }),
    [env],
  );
  useLayoutEffect(() => {
    const d = new THREE.Object3D();
    list.forEach((s, i) => {
      const r = (k: string) => rand01(k + s.id) - 0.5;
      const lux = s.cls === 'first' || s.cls === 'business';
      d.position.set(s.x + seatOffsetX(s) + r('x') * 0.03, lux ? 0.012 : 0, s.z + (lux ? -0.03 : 0) + r('z') * 0.03);
      d.rotation.set(0, r('b') * 0.35, 0);
      d.updateMatrix();
      blankets.current?.setMatrixAt(i, d.matrix);
      d.position.z = s.z + (s.cls === 'first' ? 0.07 : lux ? 0.03 : 0);
      d.rotation.set(0, r('p') * 0.12, r('q') * 0.1);
      d.updateMatrix();
      pillows.current?.setMatrixAt(i, d.matrix);
    });
    for (const m of [blankets.current, pillows.current]) if (m) m.instanceMatrix.needsUpdate = true;
  }, [list]);
  return (
    <>
      <instancedMesh ref={blankets} args={[geo.blanket, mat.blanket, list.length]} frustumCulled={false} castShadow receiveShadow raycast={() => null} />
      <instancedMesh ref={pillows} args={[geo.pillow, mat.pillow, list.length]} frustumCulled={false} castShadow receiveShadow raycast={() => null} />
    </>
  );
}

function Screens({ env }: { env: THREE.Texture }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const route = useView((s) => s.route);
  const image = useMemo(() => screenTexture(route[0], route[1]), [route]);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const d = new THREE.Object3D();
    const lean = ROW_LEAN;
    const bz = rowBackZ;
    SEATS.forEach((s, i) => {
      d.rotation.set(0, 0, 0);
      const ox = seatOffsetX(s);
      if (s.cls === 'economy') {
        d.position.set(s.x, 0.98, s.z + bz(0.98) + 0.017);
        d.rotation.x = lean;
        d.scale.set(0.285, 0.17, 1);
      } else if (s.cls === 'premium') {
        d.position.set(s.x, 1.01, s.z + bz(1.01) + 0.017);
        d.rotation.x = lean;
        d.scale.set(0.335, 0.19, 1);
      } else if (s.cls === 'business') {
        d.position.set(s.x + ox, 1.0, s.z - 0.682);
        d.scale.set(0.51, 0.31, 1);
      } else {
        d.position.set(s.x + ox * 0.25, 0.84, s.z - 1.379);
        d.scale.set(0.76, 0.44, 1);
      }
      d.updateMatrix();
      m.setMatrixAt(i, d.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  }, []);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, SEATS.length]} frustumCulled={false} raycast={() => null}>
      <planeGeometry args={[1, 1]} />
      <meshPhysicalMaterial color="#020203" emissive="#ffffff" emissiveMap={image} emissiveIntensity={0.8} roughness={0.08} envMap={env} envMapIntensity={0.7} />
    </instancedMesh>
  );
}

/** Lit lamp shades in the suites. */
function Glows() {
  const lamps = useRef<THREE.InstancedMesh>(null);
  const lux = useMemo(() => SEATS.filter((s) => s.cls === 'first' || s.cls === 'business'), []);
  useLayoutEffect(() => {
    const d = new THREE.Object3D();
    lux.forEach((s, i) => {
      const p = LAMP_POS[s.cls as 'first' | 'business'];
      d.position.set(s.x + (podMirrored(s) ? -p[0] : p[0]), p[1], s.z + p[2]);
      d.scale.setScalar(s.cls === 'first' ? 1.21 : 1);
      d.updateMatrix();
      lamps.current?.setMatrixAt(i, d.matrix);
    });
    if (lamps.current) lamps.current.instanceMatrix.needsUpdate = true;
  }, [lux]);
  return (
    <instancedMesh ref={lamps} args={[undefined, undefined, lux.length]} frustumCulled={false} raycast={() => null}>
      {/* a sleeve just outside the shade: linen lit from within, brightest low down where the bulb sits */}
      <cylinderGeometry args={[0.0512, 0.0295, 0.07, 32, 1, true]} />
      <meshBasicMaterial color={new THREE.Color('#ffd9a8').multiplyScalar(1.25)} toneMapped={false} />
    </instancedMesh>
  );
}

function Marker({ seat, label }: { seat: Seat; label: string }) {
  const y = seat.cls === 'economy' || seat.cls === 'premium' ? 1.62 : 1.78;
  return (
    <Html position={[seat.x + seatOffsetX(seat), y, seat.z + 0.2]} center zIndexRange={[4, 0]} style={{ pointerEvents: 'none' }}>
      <div className="seat-tag">{label}</div>
    </Html>
  );
}

/** Galleys and dividers along the centre line: [from, to]. Lights keep their distance so no wall gets a hot spot. */
const WALLS: [number, number][] = [
  [0.3, 1.5],
  [6.62, 6.78],
  [18.0, 19.5],
  [25.42, 25.58],
  [36.0, 37.5],
  [48.9, 49.7],
];

function clearOfWalls(z: number, dir: 1 | -1): number {
  const gap = 2.2;
  for (const [z0, z1] of WALLS) if (z > z0 - gap && z < z1 + gap) return dir > 0 ? z1 + gap : z0 - gap;
  return z;
}

function CabinLights() {
  const a = useRef<THREE.PointLight>(null);
  const b = useRef<THREE.PointLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const col = useMemo(() => new THREE.Color(), []);
  useFrame(({ camera }, dt) => {
    const v = useView.getState();
    const spec = resolveMood(v.mood, v.sky);
    const k = 1 - Math.exp(-dt * 3);
    const z = THREE.MathUtils.clamp(camera.position.z, 3, L - 3);
    a.current?.position.set(0, 2.25, clearOfWalls(z - 4.5, -1));
    b.current?.position.set(0, 2.25, clearOfWalls(z + 4.5, 1));
    for (const l of [a.current, b.current]) {
      if (!l) continue;
      l.color.lerp(col.set(spec.strip), k);
      l.intensity += (1.8 + spec.intensity * 5 - l.intensity) * k;
    }
    if (hemi.current) {
      hemi.current.color.lerp(col.set(spec.ambient), k);
      hemi.current.intensity += (0.3 + spec.intensity * 0.6 - hemi.current.intensity) * k;
    }
  });
  return (
    <>
      <hemisphereLight ref={hemi} args={['#fff0dc', '#b9b2a6', 0.8]} />
      <pointLight ref={a} distance={16} decay={1.6} intensity={4} />
      <pointLight ref={b} distance={16} decay={1.6} intensity={4} />
    </>
  );
}

/** The whole cabin interior in cabin coordinates: x across, y up from the floor, z from nose (0) to tail. */
export default function Cabin({ occupied, portrait }: { occupied: Set<string>; portrait: boolean }) {
  const mode = useView((s) => s.mode);
  const step = useView((s) => s.step);
  const boarding = useView((s) => s.boarding);
  const seatViewId = useView((s) => s.seatViewId);
  const passengers = useBooking((s) => s.passengers);
  const overview = step === 'seats' && mode === 'overview' && !boarding;
  const env = useCabinEnv();

  return (
    <group>
      <CabinLights />
      <Shell roof={!overview} hideLeft={overview && !portrait} env={env} />
      {CLASS_ORDER.map((c) => (
        <group key={c}>
          <SeatLayer cls={c} mirrored={false} occupied={occupied} pickable={step === 'seats' && mode !== 'seat' && !boarding} env={env} />
          {(c === 'first' || c === 'business') && (
            <SeatLayer cls={c} mirrored occupied={occupied} pickable={step === 'seats' && mode !== 'seat' && !boarding} env={env} />
          )}
        </group>
      ))}
      <TakenSeats occupied={occupied} env={env} />
      <Screens env={env} />
      <Glows />
      {step === 'seats' &&
        !boarding &&
        passengers.map((p, i) =>
          p.seatId && SEAT_BY_ID[p.seatId] && !(mode === 'seat' && seatViewId === p.seatId) ? (
            <Marker key={i} seat={SEAT_BY_ID[p.seatId]} label={`${p.seatId}  ${p.name.trim() ? p.name.trim().split(' ')[0] : `Traveller ${i + 1}`}`} />
          ) : null,
        )}
    </group>
  );
}
