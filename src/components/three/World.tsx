'use client';

import * as THREE from 'three';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Environment, Lightformer, PerformanceMonitor } from '@react-three/drei';
import { Bloom, EffectComposer, N8AO, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing';
import { SMAAPreset, ToneMappingMode } from 'postprocessing';
import { CABIN, SEAT_BY_ID, aisleXAt, occupiedSet, seatEye, trayCentre } from '@/lib/cabin';
import { useBooking, useView } from '@/lib/store';
import { Aircraft } from './Aircraft';
import Cabin from './Cabin';
import MealService from './Meals';
import { SkyAndClouds, SKY_PRESETS } from './Sky';
import { loadSurfaces } from './surfaces';

/** Where the aircraft's own origin sits in cabin coordinates (cabin floor is y = 0, front wall z = 0). */
const AIR: [number, number, number] = [0, CABIN.centerY, 28];
const L = CABIN.length;

/* ------------------------------------------------------------------ aircraft */

function AircraftRig() {
  const group = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const slide = useView((s) => s.slide);
  const anim = useRef({ slide: -1, t: 1, dir: 1 });

  useFrame(({ camera, clock }, dt) => {
    const g = group.current;
    if (!g) return;
    const v = useView.getState();
    const a = anim.current;
    if (a.slide === -1) a.slide = slide;
    if (a.slide !== slide) {
      a.slide = slide;
      a.t = 0;
      a.dir = v.slideDir;
    }
    let dz = 0;
    let roll = 0;
    if (v.stage === 'flights' && a.t < 1) {
      a.t = Math.min(1, a.t + dt / 1.5);
      // the current aircraft pulls ahead and out of frame, the next one arrives from behind
      if (a.t < 0.45) {
        const u = a.t / 0.45;
        dz = -a.dir * 240 * u * u;
        roll = -a.dir * 0.12 * u;
      } else {
        const u = (a.t - 0.45) / 0.55;
        dz = a.dir * 240 * Math.pow(1 - u, 3);
        roll = a.dir * 0.12 * (1 - u);
      }
    } else {
      a.t = 1;
    }
    const outside = v.stage !== 'cabin';
    const t = clock.elapsedTime;
    const bob = outside ? Math.sin(t * 0.5) * 0.5 : 0;
    g.position.set(AIR[0], AIR[1] + bob, AIR[2] + dz);
    g.rotation.set(outside ? Math.sin(t * 0.41) * 0.01 : 0, 0, outside ? Math.sin(t * 0.33) * 0.02 + roll : 0);
    if (body.current) {
      const p = camera.position;
      const inside = Math.abs(p.x) < 3.02 && p.z > -0.6 && p.z < L + 0.6 && p.y < 3.95 && p.y > -1.2;
      const cut = v.stage === 'cabin' && v.step === 'seats' && v.mode === 'overview' && !v.boarding;
      body.current.visible = !inside;
      g.visible = !cut; // the cut-away shows the cabin alone
    }
  });

  return (
    <group ref={group} position={AIR}>
      <Aircraft bodyRef={body} />
    </group>
  );
}

/* ------------------------------------------------------------------ camera */

function Director() {
  const { camera, gl, size, scene } = useThree();
  const st = useRef({
    yaw: Math.PI,
    pitch: -0.08,
    tilt: 0.66,
    dist: 0,
    pointers: new Map<number, { x: number; y: number }>(),
    pinch: 0,
    lastKey: '',
    lastStage: '',
    first: true,
    px: 0,
    py: 0,
    board: null as null | { curve: THREE.CatmullRomCurve3; t: number; dur: number; z: number },
    inspect: null as null | number[],
    inspectIn: null as null | number[],
  });

  useEffect(() => {
    const el = gl.domElement;
    const s = st.current;
    el.style.touchAction = 'none';
    const cam = new URLSearchParams(window.location.search).get('cam');
    if (cam) {
      const v = cam.split(',').map(Number);
      if (v.length >= 6 && v.every((n) => Number.isFinite(n))) s.inspect = v;
      (window as unknown as { __cam?: (v: number[]) => void }).__cam = (v) => {
        s.inspect = v;
        s.first = true; // jump, do not glide
      };
    }
    const icam = new URLSearchParams(window.location.search).get('icam');
    if (icam) {
      // ?icam=x,y,z,tx,ty,tz[,fov] (cabin frame) pins the interior camera, for checking the model
      const v = icam.split(',').map(Number);
      if (v.length >= 6 && v.every((n) => Number.isFinite(n))) s.inspectIn = v;
      const dbg = window as unknown as { __icam?: (v: number[]) => void; __stats?: () => { triangles: number; calls: number; list: number[][] } };
      dbg.__icam = (v) => {
        s.inspectIn = v;
      };
      dbg.__stats = () => {
        // triangles and draw calls of everything currently visible
        let triangles = 0;
        let calls = 0;
        const list: number[][] = [];
        scene.traverseVisible((o) => {
          const m = o as THREE.Mesh & { count?: number };
          if (!m.isMesh || !m.geometry) return;
          const g = m.geometry;
          const n = (g.index ? g.index.count : g.attributes.position.count) / 3;
          triangles += n * (m.count ?? 1);
          list.push([Math.round(n), m.count ?? 1, Math.round(n * (m.count ?? 1))]);
          calls++;
        });
        return { triangles: Math.round(triangles), calls, list: list.sort((a, b) => b[2] - a[2]).slice(0, 16) };
      };
    }
    const unitsPerPx = () => (2 * s.dist * Math.tan((38 * Math.PI) / 360)) / el.clientHeight;
    const active = () => {
      const v = useView.getState();
      return v.stage === 'cabin' && !v.boarding;
    };
    const skipBoarding = () => {
      if (s.board) s.board.t = Math.max(s.board.t, 0.999);
    };

    const down = (e: PointerEvent) => {
      skipBoarding();
      s.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (s.pointers.size === 2) {
        const [a, b] = [...s.pointers.values()];
        s.pinch = Math.hypot(a.x - b.x, a.y - b.y);
      }
    };
    const move = (e: PointerEvent) => {
      s.px = (e.clientX / window.innerWidth) * 2 - 1;
      s.py = (e.clientY / window.innerHeight) * 2 - 1;
      const p = s.pointers.get(e.pointerId);
      if (!p || !active()) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      const view = useView.getState();
      if (view.step === 'meals') return;
      const overview = view.step === 'seats' && view.mode === 'overview';
      if (s.pointers.size === 2) {
        const [a, b] = [...s.pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (s.pinch > 0 && overview) s.dist = THREE.MathUtils.clamp(s.dist * (s.pinch / d), 6, 40);
        s.pinch = d;
        return;
      }
      if (overview) {
        const portrait = el.clientWidth < el.clientHeight;
        if (portrait) view.setFocusZ(view.focusZ - dy * unitsPerPx() * 1.2);
        else {
          view.setFocusZ(view.focusZ - dx * unitsPerPx());
          s.tilt = THREE.MathUtils.clamp(s.tilt + dy * 0.004, 0.2, 1.15);
        }
      } else {
        s.yaw -= dx * 0.0042;
        s.pitch = THREE.MathUtils.clamp(s.pitch + dy * 0.0042, -1.1, 1.1);
      }
    };
    const up = (e: PointerEvent) => {
      s.pointers.delete(e.pointerId);
      s.pinch = 0;
    };
    const wheel = (e: WheelEvent) => {
      const view = useView.getState();
      if (view.stage !== 'cabin') return;
      e.preventDefault();
      if (view.boarding) return skipBoarding();
      if (view.step !== 'seats') return;
      if (view.mode === 'overview') {
        if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) view.setFocusZ(view.focusZ + (e.deltaX || e.deltaY) * 0.012);
        else s.dist = THREE.MathUtils.clamp(s.dist * Math.exp(e.deltaY * 0.0012), 6, 40);
      } else if (view.mode === 'walk') {
        view.setFocusZ(view.focusZ + e.deltaY * 0.008);
      }
    };
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      const view = useView.getState();
      if (view.stage !== 'cabin' || view.step !== 'seats' || view.mode === 'seat') return;
      if (view.boarding) return skipBoarding();
      const step = view.mode === 'walk' ? 0.8 : 2;
      if (['ArrowUp', 'ArrowLeft', 'w', 'a'].includes(e.key)) view.setFocusZ(view.focusZ - step);
      if (['ArrowDown', 'ArrowRight', 's', 'd'].includes(e.key)) view.setFocusZ(view.focusZ + step);
    };
    el.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    el.addEventListener('wheel', wheel, { passive: false });
    window.addEventListener('keydown', key);
    return () => {
      el.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      el.removeEventListener('wheel', wheel);
      window.removeEventListener('keydown', key);
    };
  }, [gl]);

  const tmp = useMemo(
    () => ({
      pos: new THREE.Vector3(),
      q: new THREE.Quaternion(),
      m: new THREE.Matrix4(),
      focus: new THREE.Vector3(),
      e: new THREE.Euler(0, 0, 0, 'YXZ'),
      up: new THREE.Vector3(0, 1, 0),
      a: new THREE.Vector3(),
    }),
    [],
  );

  useFrame(({ clock }, dt) => {
    const s = st.current;
    const view = useView.getState();
    const booking = useBooking.getState();
    const portrait = size.width < size.height;
    if (!s.dist) s.dist = portrait ? 25 : 15;
    const cam = camera as THREE.PerspectiveCamera;
    const t = clock.elapsedTime;
    let fov = 38;
    let rate = 2.4;
    let snap = s.first;

    // entering the cabin from outside starts the boarding fly-through
    if (view.stage !== s.lastStage) {
      if (view.stage === 'cabin' && s.inspectIn) {
        s.board = null;
        if (view.boarding) view.setBoarding(false);
        snap = true;
      } else if (view.stage === 'cabin' && !s.first) {
        const tz = view.focusZ;
        const pts = [cam.position.clone(), new THREE.Vector3(12, 2.4, 1.75), new THREE.Vector3(3.7, 1.66, 1.75), new THREE.Vector3(1.5, 1.6, 2.5)];
        for (let z = 6; z < tz - 1; z += 5) pts.push(new THREE.Vector3(aisleXAt(z), 1.6, z));
        pts.push(new THREE.Vector3(aisleXAt(tz), 1.6, tz));
        s.board = { curve: new THREE.CatmullRomCurve3(pts, false, 'centripetal'), t: 0, dur: 3.4 + tz * 0.085, z: tz };
        view.setBoarding(true);
      } else if (view.stage === 'cabin' && s.first) {
        // first paint directly on the cabin page: start outside so the fly-through still plays
        cam.position.set(AIR[0] + 58, AIR[1] + 4, AIR[2] - 62);
        cam.lookAt(AIR[0], AIR[1], AIR[2] - 20);
        s.first = false;
        snap = false;
        s.lastStage = '';
        return;
      } else {
        s.board = null;
        if (view.boarding) view.setBoarding(false);
      }
      s.lastStage = view.stage;
    }

    if (view.stage === 'cabin' && s.board) {
      const b = s.board;
      b.t = Math.min(1, b.t + dt / b.dur);
      const e = b.t < 0.5 ? 4 * b.t * b.t * b.t : 1 - Math.pow(-2 * b.t + 2, 3) / 2;
      b.curve.getPoint(e, tmp.pos);
      b.curve.getPoint(Math.min(1, e + 0.035), tmp.focus);
      if (e > 0.96) tmp.focus.set(tmp.pos.x, 1.52, tmp.pos.z + 3);
      cam.position.copy(tmp.pos);
      tmp.m.lookAt(tmp.pos, tmp.focus, tmp.up);
      tmp.q.setFromRotationMatrix(tmp.m);
      cam.quaternion.slerp(tmp.q, 1 - Math.exp(-dt * 6));
      const f = 38 + (68 - 38) * Math.min(1, e * 2.2);
      if (Math.abs(cam.fov - f) > 0.05) {
        cam.fov = f;
        cam.updateProjectionMatrix();
      }
      if (b.t >= 1) {
        s.board = null;
        s.yaw = Math.PI;
        s.pitch = -0.08;
        s.lastKey = `seats|walk|`;
        view.setMode('walk');
        view.setBoarding(false);
      }
      return;
    }

    if (view.stage !== 'cabin') {
      const [ax, ay, az] = AIR;
      const sway = Math.sin(t * 0.07) * 0.1;
      if (view.stage === 'home') {
        const ang = -0.95 + sway + s.px * 0.08;
        const d = portrait ? 180 : 104;
        tmp.pos.set(ax + Math.sin(-ang) * d, ay + 5 - s.py * 3, az - Math.cos(ang) * d * 0.72);
        tmp.focus.set(ax + (portrait ? 0 : 11), ay + (portrait ? -38 : -9), az + 1);
        fov = 36;
      } else if (view.stage === 'flights') {
        const ang = -0.72 + sway * 0.6 + s.px * 0.06;
        const d = portrait ? 158 : 100;
        tmp.pos.set(ax + Math.sin(-ang) * d, ay + 2 - s.py * 2.5, az - Math.cos(ang) * d * 0.82);
        tmp.focus.set(ax + (portrait ? 0 : 6), ay + (portrait ? -20 : -8), az - 9);
        fov = 34;
      } else {
        // booked: the aircraft heads off toward the horizon
        const d = portrait ? 158 : 112;
        tmp.pos.set(ax - 34 + s.px * 4, ay + 16 - s.py * 3, az + d);
        tmp.focus.set(ax + (portrait ? 0 : -16), ay + (portrait ? -18 : 0), az - 10);
        fov = 36;
      }
      if (s.inspect) {
        // ?cam=x,y,z,tx,ty,tz (aircraft frame) pins the exterior camera, for checking the model
        tmp.pos.set(ax + s.inspect[0], ay + s.inspect[1], az + s.inspect[2]);
        tmp.focus.set(ax + s.inspect[3], ay + s.inspect[4], az + s.inspect[5]);
        fov = s.inspect[6] ?? 36;
      }
      tmp.m.lookAt(tmp.pos, tmp.focus, tmp.up);
      tmp.q.setFromRotationMatrix(tmp.m);
      rate = 1.6;
    } else {
      const paxSeat = booking.passengers[booking.activePax]?.seatId;
      const seatId = view.step === 'seats' ? view.seatViewId : paxSeat ?? view.seatViewId;
      const seat = seatId ? SEAT_BY_ID[seatId] : undefined;
      const key = `${view.step}|${view.step === 'seats' ? view.mode : ''}|${view.step === 'seats' && view.mode !== 'seat' ? '' : seatId}`;
      if (key !== s.lastKey) {
        if (view.step === 'seats' && view.mode === 'walk') {
          s.yaw = view.focusZ > 44 ? 0 : Math.PI;
          s.pitch = -0.08;
        } else if (seat && (view.step === 'details' || view.mode === 'seat')) {
          s.yaw = seatEye(seat).yaw;
          s.pitch = -0.12;
        }
        s.lastKey = key;
      }

      if (view.step === 'meals' && seat) {
        const eye = seatEye(seat);
        const tray = trayCentre(seat);
        tmp.pos.set(eye.pos[0] + s.px * 0.03, eye.pos[1] - 0.02, eye.pos[2] - 0.15);
        // in portrait the menu sheet covers the lower half, so aim lower to lift the tray into view
        tmp.focus.set(tray[0] + (portrait ? 0 : 0.035) + s.px * 0.015, tray[1] + 0.01 - (portrait ? 0.2 : 0), tray[2] + 0.02 - s.py * 0.02 + (portrait ? 0.1 : 0));
        tmp.m.lookAt(tmp.pos, tmp.focus, tmp.up);
        tmp.q.setFromRotationMatrix(tmp.m);
        fov = portrait ? 78 : 46;
        rate = 3.2;
      } else if (view.step === 'seats' && view.mode === 'overview') {
        tmp.focus.set(0, 0.7, view.focusZ);
        const h = s.dist * Math.cos(s.tilt);
        const o = s.dist * Math.sin(s.tilt);
        if (portrait) tmp.pos.set(0, 0.7 + h, view.focusZ + o);
        else tmp.pos.set(-o, 0.7 + h, view.focusZ);
        tmp.m.lookAt(tmp.pos, tmp.focus, tmp.up);
        tmp.q.setFromRotationMatrix(tmp.m);
        rate = 4.2;
      } else {
        if (seat && (view.step === 'details' || view.mode === 'seat')) {
          tmp.pos.set(...seatEye(seat).pos);
          fov = view.step === 'details' ? 64 : 68;
        } else {
          tmp.pos.set(aisleXAt(view.focusZ), 1.6, view.focusZ);
          fov = 70;
        }
        tmp.e.set(s.pitch, -s.yaw, 0);
        tmp.q.setFromEuler(tmp.e);
        rate = 4.2;
      }
    }

    if (view.stage === 'cabin' && s.inspectIn) {
      const v = s.inspectIn;
      tmp.pos.set(v[0], v[1], v[2]);
      tmp.focus.set(v[3], v[4], v[5]);
      tmp.m.lookAt(tmp.pos, tmp.focus, tmp.up);
      tmp.q.setFromRotationMatrix(tmp.m);
      fov = v[6] ?? 62;
      snap = true;
    }
    const k = snap ? 1 : 1 - Math.exp(-dt * rate);
    s.first = false;
    cam.position.lerp(tmp.pos, k);
    cam.quaternion.slerp(tmp.q, k);
    if (Math.abs(cam.fov - fov) > 0.05) {
      cam.fov += (fov - cam.fov) * k;
      cam.updateProjectionMatrix();
    }
  });

  return null;
}

/* ------------------------------------------------------------------ light */

function Sun() {
  const light = useRef<THREE.DirectionalLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const quality = useView((s) => s.quality);
  const dir = useMemo(() => new THREE.Vector3(-0.8, 0.12, -0.56), []);
  const tmp = useMemo(() => ({ v: new THREE.Vector3(), c: new THREE.Color(), half: 0 }), []);
  useFrame(({ camera, scene }, dt) => {
    const l = light.current;
    if (!l) return;
    const v = useView.getState();
    scene.environmentIntensity += ((v.stage === 'cabin' ? 0.28 : 0.88) - scene.environmentIntensity) * (1 - Math.exp(-dt * 2));
    const p = SKY_PRESETS[v.sky];
    const k = 1 - Math.exp(-dt * 1.8);
    dir.lerp(tmp.v.set(...p.sunDir), k).normalize();
    l.color.lerp(tmp.c.set(p.sun), k);
    const inCabin = v.stage === 'cabin';
    // inside, lift the sun a little so shafts reach the seats instead of skimming the ceiling
    const elev = inCabin ? Math.max(dir.y, 0.3) : dir.y;
    // without shadows the sun would flood the whole cabin, so indoors it only counts when shadows are on
    l.intensity += (p.sunIntensity * (inCabin ? (quality === 'high' ? 1.7 : 0.25) : 1) - l.intensity) * k;
    if (inCabin) l.target.position.set(0, 1, THREE.MathUtils.clamp(camera.position.z, 2, L - 2));
    else l.target.position.set(AIR[0], AIR[1], AIR[2]);
    l.position.set(l.target.position.x + dir.x * 90, l.target.position.y + elev * 90, l.target.position.z + dir.z * 90);
    l.target.updateMatrixWorld();
    const half = inCabin ? 9 : 46;
    if (tmp.half !== half) {
      tmp.half = half;
      const c = l.shadow.camera;
      c.left = -half;
      c.right = half;
      c.top = half;
      c.bottom = -half;
      c.near = 10;
      c.far = 220;
      c.updateProjectionMatrix();
    }
    if (hemi.current) {
      hemi.current.color.lerp(tmp.c.set(p.hemiSky), k);
      hemi.current.groundColor.lerp(tmp.c.set(p.hemiGround), k);
      hemi.current.intensity += ((inCabin ? 0.06 : p.hemiIntensity) - hemi.current.intensity) * k;
    }
  });
  return (
    <>
      <hemisphereLight ref={hemi} args={['#ffc9a0', '#3a3462', 0.7]} />
      <directionalLight
        ref={light}
        castShadow={quality === 'high'}
        intensity={3}
        shadow-mapSize={[4096, 4096]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.035}
      />
    </>
  );
}

/** Reflections outside are a capture of the actual sky and cloud deck, so the paint mirrors clouds and the horizon. */
function SkyEnvironment() {
  const sky = useView((s) => s.sky);
  const p = SKY_PRESETS[sky];
  return (
    <Environment key={sky} resolution={512} frames={1} near={1} far={4000}>
      <SkyAndClouds time={sky} still />
      <Lightformer form="rect" intensity={0.5} color={p.top} position={[0, 60, 0]} rotation-x={Math.PI / 2} scale={[60, 60, 1]} />
    </Environment>
  );
}

/* ------------------------------------------------------------------ post */

function Effects() {
  const stage = useView((s) => s.stage);
  const dpr = useThree((s) => s.viewport.dpr);
  const inside = stage === 'cabin';
  return (
    <EffectComposer multisampling={0} enableNormalPass={false}>
      <N8AO halfRes={dpr > 1.1} depthAwareUpsampling aoRadius={inside ? 0.42 : 2.4} distanceFalloff={1} intensity={inside ? 2.2 : 1.5} quality="high" />
      <Bloom mipmapBlur intensity={0.42} luminanceThreshold={1.02} luminanceSmoothing={0.25} radius={0.7} />
      <Vignette offset={0.2} darkness={0.38} />
      <SMAA preset={SMAAPreset.HIGH} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
    </EffectComposer>
  );
}

function RendererSetup() {
  const gl = useThree((s) => s.gl);
  const quality = useView((s) => s.quality);
  useEffect(() => {
    gl.toneMapping = quality === 'high' ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = 1;
    gl.shadowMap.type = THREE.PCFSoftShadowMap;
  }, [gl, quality]);
  return null;
}

function Scene() {
  const stage = useView((s) => s.stage);
  const sky = useView((s) => s.sky);
  const quality = useView((s) => s.quality);
  const flightId = useBooking((s) => s.flightId);
  const size = useThree((s) => s.size);
  const occupied = useMemo(() => (flightId ? occupiedSet(flightId) : new Set<string>()), [flightId]);
  // the cabin is built once the traveller reaches the flight list, so boarding starts without a pause
  const [built, setBuilt] = useState(false);
  useEffect(() => {
    if (stage === 'flights' || stage === 'cabin') setBuilt(true);
  }, [stage]);

  return (
    <>
      <RendererSetup />
      {/* first, so everything below reacts to where the camera is in this frame, not the last one */}
      <Director />
      <SkyAndClouds time={sky} speed={stage === 'cabin' ? 0.14 : 0.2} />
      <Sun />
      <SkyEnvironment />
      <AircraftRig />
      {built && (
        <group visible={stage === 'cabin'}>
          <Cabin occupied={occupied} portrait={size.width < size.height} />
          <MealService />
        </group>
      )}
      {quality === 'high' && <Effects />}
    </>
  );
}

/**
 * Holds the scene back until its surfaces are loaded, then lifts the loading screen once two frames are drawn.
 */
function WhenLoaded({ children }: { children: React.ReactNode }) {
  const gl = useThree((s) => s.gl);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let live = true;
    void loadSurfaces(gl).then(() => {
      if (!live) return;
      setLoaded(true);
      requestAnimationFrame(() => requestAnimationFrame(() => useView.setState({ ready: true })));
    });
    return () => {
      live = false;
    };
  }, [gl]);
  return loaded ? <>{children}</> : null;
}

/**
 * Keeps the picture as sharp as the machine can draw smoothly. It starts at the screen's own resolution (up to 2x) and
 * steps down one notch at a time; shadows and shading are only given up when the lowest resolution is still too slow.
 */
function useSharpness() {
  const quality = useView((s) => s.quality);
  const steps = useMemo(() => {
    const max = Math.min(2, typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1);
    return [max, ...[1.6, 1.25, 1].filter((v) => v < max - 0.1)];
  }, []);
  const [step, setStep] = useState(0);
  const quiet = useRef(0);
  useEffect(() => {
    // building the cabin or changing stage always costs a moment: do not judge the machine by it
    quiet.current = performance.now() + 5000;
    return useView.subscribe((a, b) => {
      if (a.stage !== b.stage || a.boarding !== b.boarding || a.ready !== b.ready || a.sky !== b.sky) quiet.current = performance.now() + 4000;
    });
  }, []);
  const slower = () => {
    if (performance.now() < quiet.current || document.hidden) return;
    quiet.current = performance.now() + 2500;
    if (step < steps.length - 1) setStep(step + 1);
    else useView.getState().setQuality('low');
  };
  return { dpr: quality === 'high' ? steps[step] : 1, slower };
}

/** The persistent 3D world behind every page: sky, aircraft and cabin, with one camera that travels between them. */
export default function World() {
  const { dpr, slower } = useSharpness();
  const [auto, setAuto] = useState(true);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('q');
    if (q === 'high' || q === 'low') {
      useView.getState().setQuality(q);
      setAuto(false);
    }
  }, []);
  return (
    <div className="world" aria-hidden="true">
      <Canvas
        shadows
        flat
        camera={{ fov: 36, near: 0.1, far: 4500, position: [88, 9, -18] }}
        dpr={dpr}
        gl={{ antialias: false, powerPreference: 'high-performance', stencil: false }}
        onPointerMissed={() => useView.getState().setHover(null)}
      >
        {/* below 40 frames a second counts as slow, whatever the screen's refresh rate */}
        {auto && <PerformanceMonitor bounds={() => [40, 1000]} onDecline={slower} />}
        <WhenLoaded>
          <Suspense fallback={null}>
            <Scene />
          </Suspense>
        </WhenLoaded>
      </Canvas>
    </div>
  );
}
