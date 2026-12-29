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
import { mirrorX, pillow, smooth } from './geoKit';
import { LAMP_POS, ROW_LEAN, rowBackZ, seatGeometry } from './seatGeometry';
import { cabinPanorama, carpetMaps, fabricMap, glowRamp, leatherBump, quiltMaps, screenTexture, signTexture, slatMap, weaveBump, woodMap } from './textures';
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
    const carpet = carpetMaps();
    const wood = woodMap([1, 1]);
    const std = (p: THREE.MeshStandardMaterialParameters, k = 0.55) => new THREE.MeshStandardMaterial({ envMap: env, envMapIntensity: k, ...p });
    return {
      wall: std({ color: '#ece8e1', roughness: 0.74 }),
      wash: std({ color: '#ece8e1', roughness: 0.74, emissiveMap: glowRamp('wash'), emissive: '#000000' }),
      dado: std({ color: '#cdc8bf', roughness: 0.86 }),
      grille: std({ map: slatMap(), roughness: 0.7 }, 0.3),
      reveal: std({ color: '#f3f0eb', roughness: 0.46 }, 0.7),
      glass: new THREE.MeshPhysicalMaterial({ color: '#eaf2f8', roughness: 0.04, transparent: true, opacity: 0.1, envMap: env, envMapIntensity: 1.1, depthWrite: false }),
      shade: std({ color: '#e2dfd8', roughness: 0.9, side: THREE.DoubleSide }),
      binBody: std({ color: '#e4e1db', roughness: 0.8, emissive: '#4a4742' }, 0.3),
      bin: new THREE.MeshPhysicalMaterial({ color: '#f3f1ed', vertexColors: true, roughness: 0.34, clearcoat: 0.55, clearcoatRoughness: 0.22, envMap: env, envMapIntensity: 0.75, side: THREE.DoubleSide }),
      rail: std({ color: '#ebe8e3', roughness: 0.5, emissive: '#4a4742' }, 0.7),
      psu: std({ vertexColors: true, roughness: 0.58, emissive: '#3a3834' }),
      lens: new THREE.MeshBasicMaterial({ toneMapped: false }),
      seam: std({ color: '#a19d96', roughness: 0.9 }, 0.2),
      ceiling: std({ color: '#f5f2ed', roughness: 0.86, emissiveMap: glowRamp('cove'), emissive: '#000000' }, 0.4),
      floor: std({ map: carpet.map, bumpMap: carpet.bump, bumpScale: 0.6, roughness: 0.96 }, 0.15),
      wood: new THREE.MeshPhysicalMaterial({ map: wood, roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.4, specularIntensity: 0.5, envMap: env, envMapIntensity: 0.7 }),
      panel: std({ color: '#ddd8ce', roughness: 0.68 }),
      metal: std({ color: '#b9b4aa', roughness: 0.26, metalness: 0.9 }, 1),
      curtain: new THREE.MeshPhysicalMaterial({ color: '#3a3f47', roughness: 0.95, sheen: 1, sheenRoughness: 0.6, sheenColor: new THREE.Color('#8a8f99'), side: THREE.DoubleSide }),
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
    const quilt = leather ? quiltMaps() : null;
    const soft = new THREE.MeshPhysicalMaterial({
      vertexColors: true,
      map: quilt ? quilt.map : fabricMap(),
      roughness: leather ? 0.46 : 0.9,
      bumpMap: quilt ? quilt.bump : weaveBump([30, 30]),
      bumpScale: leather ? 1.6 : 0.9,
      sheen: leather ? 0.25 : 0.6,
      sheenRoughness: leather ? 0.5 : 0.7,
      sheenColor: new THREE.Color(leather ? '#fff2e0' : '#aeb4be'),
      clearcoat: leather ? 0.3 : 0,
      clearcoatRoughness: 0.45,
      envMap: env,
      envMapIntensity: leather ? 0.7 : 0.35,
    });
    const hard = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.1, envMap: env, envMapIntensity: 0.6 });
    const trim = new THREE.MeshPhysicalMaterial({
      vertexColors: true,
      map: woodMap([1.4, 1.4]),
      roughness: 0.3,
      clearcoat: 1,
      clearcoatRoughness: 0.12,
      envMap: env,
      envMapIntensity: 0.9,
    });
    return { soft, hard, trim };
  }, [cls, env]);
}

function SeatLayer({ cls, mirrored, occupied, pickable, env }: { cls: CabinClass; mirrored: boolean; occupied: Set<string>; pickable: boolean; env: THREE.Texture }) {
  const softRef = useRef<THREE.InstancedMesh>(null);
  const hardRef = useRef<THREE.InstancedMesh>(null);
  const trimRef = useRef<THREE.InstancedMesh>(null);
  const seats = useMemo(() => SEATS_BY_CLASS[cls].filter((s) => podMirrored(s) === mirrored), [cls, mirrored]);
  const geo = useMemo(() => {
    const g = seatGeometry(cls);
    return mirrored ? { soft: mirrorX(g.soft), hard: mirrorX(g.hard), trim: g.trim && mirrorX(g.trim) } : g;
  }, [cls, mirrored]);
  const mat = useSeatMaterials(cls, env);
  const passengers = useBooking((s) => s.passengers);
  const assignSeat = useBooking((s) => s.assignSeat);
  const hoverId = useView((s) => s.hoverId);
  const filter = useView((s) => s.filter);
  const setHover = useView((s) => s.setHover);
  const lastClick = useRef({ id: '', t: 0 });

  useLayoutEffect(() => {
    const d = new THREE.Object3D();
    seats.forEach((s, i) => {
      d.position.set(s.x, 0, s.z);
      d.updateMatrix();
      softRef.current?.setMatrixAt(i, d.matrix);
      hardRef.current?.setMatrixAt(i, d.matrix);
      trimRef.current?.setMatrixAt(i, d.matrix);
    });
    for (const m of [softRef.current, hardRef.current, trimRef.current]) {
      if (!m) continue;
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere();
      m.computeBoundingBox();
    }
  }, [seats]);

  useEffect(() => {
    const m = softRef.current;
    if (!m) return;
    const picked = new Set(passengers.map((p) => p.seatId).filter(Boolean) as string[]);
    const base = new THREE.Color(CLASS_INFO[cls].color);
    const c = new THREE.Color();
    seats.forEach((s, i) => {
      if (picked.has(s.id)) c.copy(COL_PICKED);
      else {
        c.copy(base);
        if (!occupied.has(s.id)) {
          if (!matchesFilter(s, filter)) c.lerp(COL_DIM, 0.72);
          if (hoverId === s.id) c.lerp(COL_PICKED, 0.5);
        }
      }
      m.setColorAt(i, c);
    });
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [passengers, occupied, hoverId, filter, seats, cls]);

  const seatAt = (e: ThreeEvent<PointerEvent | MouseEvent>): Seat | undefined =>
    e.instanceId === undefined ? undefined : seats[e.instanceId];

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
  return (
    <>
      <instancedMesh ref={softRef} args={[geo.soft, mat.soft, seats.length]} frustumCulled={false} castShadow receiveShadow {...handlers} />
      <instancedMesh ref={hardRef} args={[geo.hard, mat.hard, seats.length]} frustumCulled={false} castShadow receiveShadow {...handlers} />
      {geo.trim && <instancedMesh ref={trimRef} args={[geo.trim, mat.trim, seats.length]} frustumCulled={false} castShadow receiveShadow {...handlers} />}
    </>
  );
}

const CLOTHES = ['#27324a', '#4a4f57', '#8a8377', '#5b6b5a', '#6b2f36', '#2f2f33', '#9aa3ad', '#b9a58c', '#37506b', '#7b6a8a'];
const SKIN = ['#f0c9a8', '#d9a67c', '#b9825a', '#8b5a3c', '#6a4329', '#e6b594'];
const HAIR = ['#1b1512', '#2e2119', '#4a3020', '#6b4a2a', '#8a8580', '#111111'];

/** Faint resting face, multiplied over the skin tone: brows, closed eyes, the shadow of a nose, a mouth. */
function faceTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 512, 256);
  const cx = 384; // the sphere's seam is at the back of the head; this is straight ahead
  const cy = 122;
  ctx.lineCap = 'round';
  // soft shading under the brow, beside the nose and under the lip
  const shade = (x: number, y: number, rx: number, ry: number, a: number) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, 1);
    g.addColorStop(0, `rgba(96,58,44,${a})`);
    g.addColorStop(1, 'rgba(96,58,44,0)');
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(rx, ry);
    ctx.translate(-x, -y);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };
  for (const s of [-1, 1]) {
    shade(cx + s * 27, cy - 4, 18, 11, 0.34);
    shade(cx + s * 44, cy + 26, 20, 26, 0.12);
    ctx.strokeStyle = 'rgba(40,26,20,0.72)';
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(cx + s * 14, cy - 15);
    ctx.quadraticCurveTo(cx + s * 28, cy - 21, cx + s * 42, cy - 14);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(34,22,18,0.8)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(cx + s * 16, cy - 1);
    ctx.quadraticCurveTo(cx + s * 27, cy + 4, cx + s * 39, cy - 1);
    ctx.stroke();
  }
  shade(cx, cy + 22, 12, 7, 0.3);
  shade(cx, cy + 52, 22, 8, 0.2);
  ctx.strokeStyle = 'rgba(120,52,48,0.62)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - 15, cy + 41);
  ctx.quadraticCurveTo(cx, cy + 45, cx + 15, cy + 41);
  ctx.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Same attributes on every part so they can be merged; `uvAt` pins a part to one spot of the map. */
function joined(parts: THREE.BufferGeometry[], uvAt?: [number, number]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  parts.forEach((p, k) => {
    const g = p.index ? p.toNonIndexed() : p;
    pos.push(...(g.attributes.position.array as Float32Array));
    nor.push(...(g.attributes.normal.array as Float32Array));
    const n = g.attributes.position.count;
    const src = g.attributes.uv ? (g.attributes.uv.array as Float32Array) : null;
    for (let i = 0; i < n; i++) {
      if (uvAt && k > 0) uv.push(uvAt[0], uvAt[1]);
      else uv.push(src ? src[i * 2] : 0, src ? src[i * 2 + 1] : 0);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

/** Passengers resting in the taken seats, in muted clothes with their eyes closed. */
function Occupants({ occupied, hideId }: { occupied: Set<string>; hideId: string | null }) {
  const body = useRef<THREE.InstancedMesh>(null);
  const head = useRef<THREE.InstancedMesh>(null);
  const hair = useRef<THREE.InstancedMesh>(null);
  const list = useMemo(() => SEATS.filter((s) => occupied.has(s.id)), [occupied]);
  const face = useMemo(() => faceTexture(), []);
  const geo = useMemo(() => {
    // torso: shoulders, a narrower waist, rounded into the neck
    const torso = pillow({
      w: 0.4,
      len: 0.62,
      t: 0.2,
      color: '#ffffff',
      rEnd: 0.075,
      nx: 4,
      nv: 2,
      width: (v) => 0.78 + 0.22 * smooth(0.1, 0.72, v) - 0.08 * smooth(0.93, 1, v),
      thick: (v) => 1 - 0.18 * smooth(0.7, 1, v),
      front: (u, v) => 0.02 * Math.exp(-(((v - 0.62) / 0.2) ** 2)),
    });
    torso.rotateX(0.16);
    torso.translate(0, 0.5, 0.14);
    const limb = (a: [number, number, number], b: [number, number, number], r: number) => {
      const va = new THREE.Vector3(...a);
      const vb = new THREE.Vector3(...b);
      const g = new THREE.CapsuleGeometry(r, va.distanceTo(vb), 2, 6);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize()));
      g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
      return g;
    };
    const clothes: THREE.BufferGeometry[] = [torso];
    const skin: THREE.BufferGeometry[] = [];
    for (const s of [-1, 1]) {
      clothes.push(
        limb([s * 0.2, 0.98, 0.2], [s * 0.225, 0.72, 0.1], 0.046),
        limb([s * 0.225, 0.72, 0.1], [s * 0.11, 0.6, -0.13], 0.04),
        limb([s * 0.09, 0.555, 0.08], [s * 0.095, 0.545, -0.24], 0.07),
        limb([s * 0.095, 0.52, -0.25], [s * 0.095, 0.16, -0.3], 0.052),
      );
      const hand = new THREE.SphereGeometry(0.04, 8, 6);
      hand.scale(0.9, 0.6, 1.25);
      hand.translate(s * 0.09, 0.605, -0.17);
      const ear = new THREE.SphereGeometry(0.015, 6, 4);
      ear.scale(0.32, 1, 0.72);
      ear.translate(s * 0.083, 1.238, 0.225);
      skin.push(hand, ear);
    }
    // head: a little longer than wide, narrowing to the chin
    const skull = new THREE.SphereGeometry(0.094, 18, 12);
    const sp = skull.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < sp.count; i++) {
      const y = sp.getY(i) / 0.094;
      const jaw = y < 0 ? 1 - 0.2 * Math.min(1, -y) ** 1.6 : 1;
      const front = sp.getZ(i) < 0 ? 1 - 0.06 * Math.max(0, y) : 1;
      sp.setXYZ(i, sp.getX(i) * 0.9 * jaw, sp.getY(i) * 1.16, sp.getZ(i) * (y < 0 ? 0.94 + 0.06 * jaw : 1) * front);
    }
    skull.computeVertexNormals();
    skull.translate(0, 1.245, 0.21);
    const nose = new THREE.SphereGeometry(0.014, 6, 5);
    nose.scale(0.85, 1.5, 1.1);
    nose.translate(0, 1.228, 0.118);
    const neck = new THREE.CylinderGeometry(0.044, 0.056, 0.12, 8, 1, true);
    neck.translate(0, 1.1, 0.2);
    // hair: the same head shape a little larger, kept only above the hairline
    const scalp = skull.clone().toNonIndexed();
    scalp.translate(0, -1.245, -0.21);
    scalp.scale(1.085, 1.06, 1.09);
    const hp = scalp.attributes.position as THREE.BufferAttribute;
    const hn = scalp.attributes.normal as THREE.BufferAttribute;
    const keepPos: number[] = [];
    const keepNor: number[] = [];
    const dir = new THREE.Vector3();
    for (let t = 0; t < hp.count; t += 3) {
      let inside = 0;
      for (let k = 0; k < 3; k++) {
        dir.fromBufferAttribute(hp, t + k).normalize();
        if (dir.y > 0.12 - 0.62 * dir.z) inside++;
      }
      if (inside < 3) continue;
      for (let k = 0; k < 3; k++) {
        keepPos.push(hp.getX(t + k), hp.getY(t + k) + 1.245, hp.getZ(t + k) + 0.21);
        keepNor.push(hn.getX(t + k), hn.getY(t + k), hn.getZ(t + k));
      }
    }
    const cap = new THREE.BufferGeometry();
    cap.setAttribute('position', new THREE.Float32BufferAttribute(keepPos, 3));
    cap.setAttribute('normal', new THREE.Float32BufferAttribute(keepNor, 3));
    return {
      body: joined(clothes),
      // every part after the skull samples the plain back of the map, so only the face carries features
      head: joined([skull, nose, neck, ...skin], [0.25, 0.5]),
      hair: joined([cap]),
    };
  }, []);
  useLayoutEffect(() => {
    const d = new THREE.Object3D();
    const c = new THREE.Color();
    list.forEach((s, i) => {
      const lux = s.cls === 'first' || s.cls === 'business';
      const k = s.id === hideId ? 0.0001 : 0.95 + rand01(`h${s.id}`) * 0.07;
      d.position.set(s.x + seatOffsetX(s), 0, s.z + (s.cls === 'first' ? 0.06 : lux ? 0.02 : 0));
      d.scale.set(k, k, k);
      d.rotation.y = (rand01(`r${s.id}`) - 0.5) * 0.2;
      d.updateMatrix();
      const pick = (arr: string[], key: string) => arr[Math.floor(rand01(key + s.id) * arr.length) % arr.length];
      for (const [m, col] of [
        [body.current, pick(CLOTHES, 'c')],
        [head.current, pick(SKIN, 's')],
        [hair.current, pick(HAIR, 'a')],
      ] as const) {
        if (!m) continue;
        m.setMatrixAt(i, d.matrix);
        m.setColorAt(i, c.set(col));
      }
    });
    for (const m of [body.current, head.current, hair.current]) {
      if (!m) continue;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }, [list, hideId]);
  return (
    <>
      <instancedMesh ref={body} args={[geo.body, undefined, list.length]} frustumCulled={false} castShadow receiveShadow raycast={() => null}>
        <meshStandardMaterial roughness={0.95} />
      </instancedMesh>
      <instancedMesh ref={head} args={[geo.head, undefined, list.length]} frustumCulled={false} castShadow raycast={() => null}>
        <meshStandardMaterial roughness={0.62} map={face} />
      </instancedMesh>
      <instancedMesh ref={hair} args={[geo.hair, undefined, list.length]} frustumCulled={false} castShadow raycast={() => null}>
        <meshStandardMaterial roughness={0.8} />
      </instancedMesh>
    </>
  );
}

function Screens() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const route = useView((s) => s.route);
  const tex = useMemo(() => screenTexture(route[0], route[1]), [route]);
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
      <meshBasicMaterial map={tex} toneMapped={false} color="#d8d8d8" />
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
      d.position.set(s.x + (podMirrored(s) ? -p[0] : p[0]), p[1] - 0.012, s.z + p[2]);
      d.updateMatrix();
      lamps.current?.setMatrixAt(i, d.matrix);
    });
    if (lamps.current) lamps.current.instanceMatrix.needsUpdate = true;
  }, [lux]);
  return (
    <instancedMesh ref={lamps} args={[undefined, undefined, lux.length]} frustumCulled={false} raycast={() => null}>
      <sphereGeometry args={[0.034, 12, 10]} />
      <meshBasicMaterial color={new THREE.Color('#ffc98a').multiplyScalar(3.2)} toneMapped={false} />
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
  const activePax = useBooking((s) => s.activePax);
  const overview = step === 'seats' && mode === 'overview' && !boarding;
  const seated = step !== 'seats' ? passengers[activePax]?.seatId ?? null : mode === 'seat' ? seatViewId : null;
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
      <Occupants occupied={occupied} hideId={seated} />
      <Screens />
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
