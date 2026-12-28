'use client';

import * as THREE from 'three';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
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
  LAMP_POS,
  WINDOW_A0,
  arcSkin,
  binSeamGeometry,
  ceilingGeometry,
  centreBinGeometry,
  curtainGeometry,
  mirrorX,
  seatGeometry,
  sideBinGeometry,
  sidePanel,
  windowBand,
  windowFrameGeometry,
  windowZs,
} from './cabinGeometry';
import { carpetMaps, leatherBump, screenTexture, signTexture, weaveBump, woodMap } from './textures';
import { rand01 } from '@/lib/rng';

const L = CABIN.length;
const CEIL = CABIN.ceilingY;
const R = CABIN.radius;
export const ACCENT = '#ff4f00';

/* ------------------------------------------------------------------ shell */

function useShellMaterials() {
  return useMemo(() => {
    const carpet = carpetMaps();
    const wood = woodMap([1, 1]);
    return {
      wall: new THREE.MeshStandardMaterial({ color: '#ebe8e3', roughness: 0.78 }),
      dado: new THREE.MeshStandardMaterial({ color: '#b9b4ab', roughness: 0.9 }),
      frame: new THREE.MeshStandardMaterial({ color: '#f3f1ed', roughness: 0.45 }),
      shade: new THREE.MeshStandardMaterial({ color: '#dedbd4', roughness: 0.9, side: THREE.DoubleSide }),
      bin: new THREE.MeshPhysicalMaterial({ color: '#f1efeb', roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.25 }),
      seam: new THREE.MeshStandardMaterial({ color: '#a8a5a0', roughness: 0.8 }),
      ceiling: new THREE.MeshStandardMaterial({ color: '#f6f4f0', roughness: 0.9 }),
      floor: new THREE.MeshStandardMaterial({ map: carpet.map, bumpMap: carpet.bump, bumpScale: 0.6, roughness: 0.96 }),
      wood: new THREE.MeshPhysicalMaterial({ map: wood, roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.3 }),
      panel: new THREE.MeshStandardMaterial({ color: '#d9d4ca', roughness: 0.7 }),
      metal: new THREE.MeshStandardMaterial({ color: '#b5b0a6', roughness: 0.28, metalness: 0.9 }),
      curtain: new THREE.MeshPhysicalMaterial({ color: '#30343b', roughness: 0.95, sheen: 1, sheenRoughness: 0.6, sheenColor: new THREE.Color('#8a8f99'), side: THREE.DoubleSide }),
      strip: new THREE.MeshBasicMaterial({ toneMapped: false }),
    };
  }, []);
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

function Monument({ x0, x1, z0, z1, m }: { x0: number; x1: number; z0: number; z1: number; m: ShellMaterials }) {
  const w = x1 - x0;
  const d = z1 - z0;
  return (
    <group position={[(x0 + x1) / 2, 0, (z0 + z1) / 2]}>
      <mesh position={[0, CEIL / 2, 0]} material={m.wood} castShadow receiveShadow>
        <boxGeometry args={[w, CEIL, d]} />
      </mesh>
      <mesh position={[0, 1.02, 0]} material={m.metal}>
        <boxGeometry args={[w + 0.016, 0.022, d + 0.016]} />
      </mesh>
      <mesh position={[0, 0.06, 0]} material={m.metal}>
        <boxGeometry args={[w + 0.012, 0.12, d + 0.012]} />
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

/** Window surrounds and part-drawn shades for one side of the cabin. */
function Windows({ side, m }: { side: 1 | -1; m: ShellMaterials }) {
  const frames = useRef<THREE.InstancedMesh>(null);
  const shades = useRef<THREE.InstancedMesh>(null);
  const zs = useMemo(() => windowZs(), []);
  const geo = useMemo(() => windowFrameGeometry(), []);
  useLayoutEffect(() => {
    const d = new THREE.Object3D();
    const y = CABIN.centerY + R * Math.sin(WINDOW_A0);
    zs.forEach((z, i) => {
      d.position.set(side * (R - 0.014) * Math.cos(WINDOW_A0), y, z);
      d.rotation.set(0, -side * (Math.PI / 2), 0);
      d.scale.set(1, 1, 1);
      d.updateMatrix();
      frames.current?.setMatrixAt(i, d.matrix);
      // a few shades are part drawn, the way a real cabin looks
      const r = rand01(`shade${side}${i}`);
      const drop = r > 0.9 ? 0.34 : r > 0.78 ? 0.16 : r > 0.66 ? 0.07 : 0.001;
      d.position.set(side * (R + 0.012) * Math.cos(WINDOW_A0), y + 0.19 - drop / 2, z);
      d.scale.set(0.27, drop, 1);
      d.updateMatrix();
      shades.current?.setMatrixAt(i, d.matrix);
    });
    if (frames.current) frames.current.instanceMatrix.needsUpdate = true;
    if (shades.current) shades.current.instanceMatrix.needsUpdate = true;
  }, [zs, side]);
  return (
    <>
      <instancedMesh ref={frames} args={[geo, m.frame, zs.length]} frustumCulled={false} raycast={() => null} />
      <instancedMesh ref={shades} args={[undefined, m.shade, zs.length]} frustumCulled={false} raycast={() => null}>
        <planeGeometry args={[1, 1]} />
      </instancedMesh>
    </>
  );
}

function BinSeams({ side, m }: { side: 1 | -1; m: ShellMaterials }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const geo = useMemo(() => binSeamGeometry(side), [side]);
  const n = Math.floor((L - 1) / 1.08);
  useLayoutEffect(() => {
    const d = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      d.position.set(0, 0, 0.7 + i * 1.08);
      d.updateMatrix();
      ref.current?.setMatrixAt(i, d.matrix);
    }
    if (ref.current) ref.current.instanceMatrix.needsUpdate = true;
  }, [n]);
  return <instancedMesh ref={ref} args={[geo, m.seam, n]} frustumCulled={false} raycast={() => null} />;
}

function Shell({ roof, hideLeft }: { roof: boolean; hideLeft: boolean }) {
  const m = useShellMaterials();
  const mood = useView((s) => s.mood);
  const sky = useView((s) => s.sky);
  const spec = resolveMood(mood, sky);

  const geo = useMemo(() => {
    const top = WINDOW_A0 + BAND_ANGLE;
    const bot = WINDOW_A0 - BAND_ANGLE;
    return {
      upper: arcSkin(top, Math.PI - top, 48),
      lowerR: arcSkin(-1.3, bot, 16),
      lowerL: arcSkin(Math.PI - bot, Math.PI + 1.3, 16),
      bandR: windowBand(1),
      bandL: windowBand(-1),
      binR: sideBinGeometry(1, L - 0.3),
      binL: sideBinGeometry(-1, L - 0.3),
      ceiling: ceilingGeometry(L - 0.1),
      centreA: centreBinGeometry(4.9),
      centreB: centreBinGeometry(9.9),
      centreC: centreBinGeometry(10.9),
    };
  }, []);

  useEffect(() => {
    m.strip.color.set(spec.strip).multiplyScalar(1.1 + spec.intensity * 1.1);
  }, [spec, m]);

  return (
    <group>
      <mesh geometry={geo.upper} material={m.wall} castShadow receiveShadow />
      <mesh geometry={geo.lowerR} material={m.dado} castShadow receiveShadow />
      <mesh geometry={geo.bandR} material={m.wall} castShadow receiveShadow />
      <Windows side={1} m={m} />
      <group visible={!hideLeft}>
        <mesh geometry={geo.lowerL} material={m.dado} castShadow receiveShadow />
        <mesh geometry={geo.bandL} material={m.wall} castShadow receiveShadow />
        <Windows side={-1} m={m} />
      </group>

      <mesh rotation-x={-Math.PI / 2} position={[0, 0, L / 2]} material={m.floor} receiveShadow>
        <planeGeometry args={[CABIN.floorHalf * 2 + 0.16, L]} />
      </mesh>

      {/* floor path lighting */}
      {[-1, 1].map((s) => (
        <group key={s}>
          {[1.03, 1.65].map((x) => (
            <mesh key={x} position={[s * x, 0.008, 13]} material={m.strip}>
              <boxGeometry args={[0.018, 0.01, 23.4]} />
            </mesh>
          ))}
          {[0.72, 1.19].map((x) => (
            <mesh key={x} position={[s * x, 0.008, 37.6]} material={m.strip}>
              <boxGeometry args={[0.018, 0.01, 23]} />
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

      {/* ceiling, bins and mood lighting: hidden in the cut-away overview */}
      <group visible={roof}>
        <mesh geometry={geo.ceiling} material={m.ceiling} position={[0, 0, 0.05]} receiveShadow />
        <mesh geometry={geo.binR} material={m.bin} position={[0, 0, 0.15]} castShadow receiveShadow />
        <mesh geometry={geo.binL} material={m.bin} position={[0, 0, 0.15]} castShadow receiveShadow />
        <BinSeams side={1} m={m} />
        <BinSeams side={-1} m={m} />
        {[-1, 1].map((s) => (
          <group key={s}>
            <mesh position={[s * 1.58, 2.462, L / 2]} material={m.strip}>
              <boxGeometry args={[0.07, 0.012, L - 0.6]} />
            </mesh>
            <mesh position={[s * 1.5, 1.775, L / 2]} material={m.strip}>
              <boxGeometry args={[0.022, 0.012, L - 0.6]} />
            </mesh>
          </group>
        ))}
        <mesh geometry={geo.centreA} material={m.bin} position={[0, 0, 20.1]} castShadow />
        <mesh geometry={geo.centreB} material={m.bin} position={[0, 0, 25.9]} castShadow />
        <mesh geometry={geo.centreC} material={m.bin} position={[0, 0, 37.8]} castShadow />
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

function useSeatMaterials(cls: CabinClass) {
  return useMemo(() => {
    const leather = cls === 'first' || cls === 'business';
    const soft = new THREE.MeshPhysicalMaterial({
      vertexColors: true,
      roughness: leather ? 0.5 : 0.92,
      bumpMap: leather ? leatherBump() : weaveBump(),
      bumpScale: leather ? 0.35 : 0.9,
      sheen: leather ? 0.2 : 0.45,
      sheenRoughness: 0.6,
      sheenColor: new THREE.Color(leather ? '#fff2e0' : '#8b8f96'),
      clearcoat: leather ? 0.25 : 0,
      clearcoatRoughness: 0.5,
    });
    const hard = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.12 });
    return { soft, hard };
  }, [cls]);
}

function SeatLayer({ cls, mirrored, occupied, pickable }: { cls: CabinClass; mirrored: boolean; occupied: Set<string>; pickable: boolean }) {
  const softRef = useRef<THREE.InstancedMesh>(null);
  const hardRef = useRef<THREE.InstancedMesh>(null);
  const seats = useMemo(() => SEATS_BY_CLASS[cls].filter((s) => podMirrored(s) === mirrored), [cls, mirrored]);
  const geo = useMemo(() => {
    const g = seatGeometry(cls);
    return mirrored ? { soft: mirrorX(g.soft), hard: mirrorX(g.hard) } : g;
  }, [cls, mirrored]);
  const mat = useSeatMaterials(cls);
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
    });
    for (const m of [softRef.current, hardRef.current]) {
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
    </>
  );
}

const CLOTHES = ['#27324a', '#4a4f57', '#8a8377', '#5b6b5a', '#6b2f36', '#2f2f33', '#9aa3ad', '#b9a58c', '#37506b', '#7b6a8a'];
const SKIN = ['#f0c9a8', '#d9a67c', '#b9825a', '#8b5a3c', '#6a4329', '#e6b594'];
const HAIR = ['#1b1512', '#2e2119', '#4a3020', '#6b4a2a', '#8a8580', '#111111'];

function nonIndexed(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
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

/** Stylised passengers on the taken seats: clothes, skin and hair in muted tones, no faces. */
function Occupants({ occupied, hideId }: { occupied: Set<string>; hideId: string | null }) {
  const body = useRef<THREE.InstancedMesh>(null);
  const head = useRef<THREE.InstancedMesh>(null);
  const hair = useRef<THREE.InstancedMesh>(null);
  const list = useMemo(() => SEATS.filter((s) => occupied.has(s.id)), [occupied]);
  const geo = useMemo(() => {
    const torso = new THREE.CapsuleGeometry(0.135, 0.3, 4, 12);
    torso.scale(1.2, 1, 0.72);
    torso.rotateX(0.14);
    torso.translate(0, 0.82, 0.07);
    const arm = new THREE.CapsuleGeometry(0.045, 0.28, 3, 8);
    arm.rotateX(-0.5);
    const lap = new THREE.CapsuleGeometry(0.072, 0.3, 3, 8);
    lap.rotateX(Math.PI / 2);
    const shin = new THREE.CapsuleGeometry(0.055, 0.3, 3, 8);
    const skull = new THREE.SphereGeometry(0.092, 16, 12);
    skull.scale(0.92, 1.08, 1);
    skull.translate(0, 1.235, 0.13);
    const neck = new THREE.CylinderGeometry(0.036, 0.044, 0.1, 10);
    neck.translate(0, 1.11, 0.115);
    const cap = new THREE.SphereGeometry(0.098, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.58);
    cap.scale(0.94, 1.06, 1.04);
    cap.rotateX(0.5);
    cap.translate(0, 1.245, 0.14);
    return {
      body: nonIndexed([
        torso,
        arm.clone().translate(-0.19, 0.74, -0.02),
        arm.clone().translate(0.19, 0.74, -0.02),
        lap.clone().translate(-0.085, 0.555, -0.1),
        lap.clone().translate(0.085, 0.555, -0.1),
        shin.clone().translate(-0.085, 0.29, -0.29),
        shin.clone().translate(0.085, 0.29, -0.29),
      ]),
      head: nonIndexed([skull, neck]),
      hair: nonIndexed([cap]),
    };
  }, []);
  useLayoutEffect(() => {
    const d = new THREE.Object3D();
    const c = new THREE.Color();
    list.forEach((s, i) => {
      const lux = s.cls === 'first' || s.cls === 'business';
      const k = s.id === hideId ? 0.0001 : 0.95 + rand01(`h${s.id}`) * 0.08;
      d.position.set(s.x + seatOffsetX(s), 0, s.z + (lux ? 0.12 : 0));
      d.scale.set(k, k, k);
      d.rotation.y = (rand01(`r${s.id}`) - 0.5) * 0.22;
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
        <meshStandardMaterial roughness={0.7} />
      </instancedMesh>
      <instancedMesh ref={hair} args={[geo.hair, undefined, list.length]} frustumCulled={false} castShadow raycast={() => null}>
        <meshStandardMaterial roughness={0.85} />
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
    const lean = Math.atan(0.125 / 0.7);
    const bz = (y: number) => 0.3 + ((y - 0.43) * 0.125) / 0.7;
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

/** Lamp shades in the suites and the reading lights under the bins. */
function Glows({ roof }: { roof: boolean }) {
  const lamps = useRef<THREE.InstancedMesh>(null);
  const reading = useRef<THREE.InstancedMesh>(null);
  const lux = useMemo(() => SEATS.filter((s) => s.cls === 'first' || s.cls === 'business'), []);
  const rows = useMemo(() => {
    const out: number[] = [];
    for (const sec of SECTIONS) for (let r = 0; r < sec.rows; r++) out.push(sec.zStart + r * sec.pitch - 0.1);
    return out;
  }, []);
  useLayoutEffect(() => {
    const d = new THREE.Object3D();
    lux.forEach((s, i) => {
      const p = LAMP_POS[s.cls as 'first' | 'business'];
      d.position.set(s.x + (podMirrored(s) ? -p[0] : p[0]), p[1] - 0.012, s.z + p[2]);
      d.scale.setScalar(1);
      d.updateMatrix();
      lamps.current?.setMatrixAt(i, d.matrix);
    });
    rows.forEach((z, i) => {
      for (const s of [0, 1]) {
        d.position.set((s ? 1 : -1) * 1.9, 1.772, z);
        d.scale.set(1, 0.25, 1);
        d.updateMatrix();
        reading.current?.setMatrixAt(i * 2 + s, d.matrix);
      }
    });
    if (lamps.current) lamps.current.instanceMatrix.needsUpdate = true;
    if (reading.current) reading.current.instanceMatrix.needsUpdate = true;
  }, [lux, rows]);
  return (
    <>
      <instancedMesh ref={lamps} args={[undefined, undefined, lux.length]} frustumCulled={false} raycast={() => null}>
        <sphereGeometry args={[0.034, 12, 10]} />
        <meshBasicMaterial color={new THREE.Color('#ffc98a').multiplyScalar(3.2)} toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={reading} args={[undefined, undefined, rows.length * 2]} frustumCulled={false} raycast={() => null} visible={roof}>
        <sphereGeometry args={[0.022, 10, 8]} />
        <meshBasicMaterial color={new THREE.Color('#fff1d8').multiplyScalar(2.4)} toneMapped={false} />
      </instancedMesh>
    </>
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
    a.current?.position.set(0, 2.25, z - 4.5);
    b.current?.position.set(0, 2.25, z + 4.5);
    for (const l of [a.current, b.current]) {
      if (!l) continue;
      l.color.lerp(col.set(spec.strip), k);
      l.intensity += (1.8 + spec.intensity * 5 - l.intensity) * k;
    }
    if (hemi.current) {
      hemi.current.color.lerp(col.set(spec.ambient), k);
      hemi.current.intensity += (0.18 + spec.intensity * 0.5 - hemi.current.intensity) * k;
    }
  });
  return (
    <>
      <hemisphereLight ref={hemi} args={['#fff0dc', '#6f6a62', 0.8]} />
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

  return (
    <group>
      <CabinLights />
      <Shell roof={!overview} hideLeft={overview && !portrait} />
      {CLASS_ORDER.map((c) => (
        <group key={c}>
          <SeatLayer cls={c} mirrored={false} occupied={occupied} pickable={step === 'seats' && mode !== 'seat' && !boarding} />
          {(c === 'first' || c === 'business') && (
            <SeatLayer cls={c} mirrored occupied={occupied} pickable={step === 'seats' && mode !== 'seat' && !boarding} />
          )}
        </group>
      ))}
      <Occupants occupied={occupied} hideId={seated} />
      <Screens />
      <Glows roof={!overview} />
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
