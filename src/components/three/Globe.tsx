'use client';

import * as THREE from 'three';
import { useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import land from '@/lib/land-dots.json';
import type { Airport } from '@/lib/airports';

const R = 2;

function toVec(lat: number, lon: number, r = R): THREE.Vector3 {
  const phi = ((90 - lat) * Math.PI) / 180;
  const theta = ((lon + 180) * Math.PI) / 180;
  return new THREE.Vector3(-r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(theta));
}

function arcPoints(a: Airport, b: Airport, n = 72): THREE.Vector3[] {
  const va = toVec(a.lat, a.lon).normalize();
  const vb = toVec(b.lat, b.lon).normalize();
  const angle = va.angleTo(vb);
  const lift = 0.12 + angle * 0.16;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const s = Math.sin(angle) || 1;
    const p = va
      .clone()
      .multiplyScalar(Math.sin((1 - t) * angle) / s)
      .add(vb.clone().multiplyScalar(Math.sin(t * angle) / s));
    pts.push(p.normalize().multiplyScalar(R * (1 + Math.sin(Math.PI * t) * lift)));
  }
  return pts;
}

export interface Route {
  from: Airport;
  to: Airport;
}

function GlobeBody({ routes, focus, spin }: { routes: Route[]; focus?: Route; spin: boolean }) {
  const group = useRef<THREE.Group>(null);
  const movers = useRef<THREE.InstancedMesh>(null);

  const dots = useMemo(() => {
    const arr = land as number[];
    const pos = new Float32Array((arr.length / 2) * 3);
    for (let i = 0; i < arr.length / 2; i++) {
      const v = toVec(arr[i * 2], arr[i * 2 + 1], R * 1.002);
      pos.set([v.x, v.y, v.z], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return g;
  }, []);

  const arcs = useMemo(() => routes.map((r) => arcPoints(r.from, r.to)), [routes]);

  const lines = useMemo(
    () =>
      arcs.map((pts) => {
        const g = new THREE.BufferGeometry().setFromPoints(pts);
        return new THREE.Line(g, new THREE.LineBasicMaterial({ color: '#ff4f00', transparent: true, opacity: 0.9 }));
      }),
    [arcs],
  );

  const cities = useMemo(() => {
    const map = new Map<string, Airport>();
    routes.forEach((r) => {
      map.set(r.from.code, r.from);
      map.set(r.to.code, r.to);
    });
    return [...map.values()];
  }, [routes]);

  const targetQ = useMemo(() => {
    const q = new THREE.Quaternion();
    if (focus) {
      const mid = toVec(focus.from.lat, focus.from.lon).add(toVec(focus.to.lat, focus.to.lon)).normalize();
      q.setFromUnitVectors(mid, new THREE.Vector3(0, 0.25, 1).normalize());
    }
    return q;
  }, [focus]);

  const dummy = useMemo(() => new THREE.Object3D(), []);

  useFrame(({ clock }, dt) => {
    const g = group.current;
    if (!g) return;
    if (focus && !spin) {
      g.quaternion.slerp(targetQ, 1 - Math.exp(-dt * 2));
    } else {
      g.rotation.y += dt * 0.05;
    }
    const m = movers.current;
    if (m) {
      arcs.forEach((pts, i) => {
        const t = (clock.elapsedTime * 0.12 + i * 0.37) % 1;
        const p = pts[Math.min(pts.length - 1, Math.floor(t * pts.length))];
        dummy.position.copy(p);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        m.setMatrixAt(i, dummy.matrix);
      });
      m.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group ref={group} rotation={focus ? undefined : [0.3, -2.75, 0]}>
      <mesh>
        <sphereGeometry args={[R * 0.995, 48, 32]} />
        <meshBasicMaterial color="#e9ebee" />
      </mesh>
      <points geometry={dots}>
        <pointsMaterial color="#14161a" size={0.02} sizeAttenuation transparent opacity={0.85} />
      </points>
      {lines.map((l, i) => (
        <primitive key={i} object={l} />
      ))}
      {cities.map((c) => {
        const v = toVec(c.lat, c.lon, R * 1.006);
        return (
          <mesh key={c.code} position={v}>
            <sphereGeometry args={[0.028, 12, 12]} />
            <meshBasicMaterial color="#14161a" />
          </mesh>
        );
      })}
      <instancedMesh ref={movers} args={[undefined, undefined, Math.max(1, arcs.length)]}>
        <sphereGeometry args={[0.03, 10, 10]} />
        <meshBasicMaterial color="#ff4f00" />
      </instancedMesh>
      <mesh scale={1.12}>
        <sphereGeometry args={[R, 48, 32]} />
        <meshBasicMaterial color="#14161a" transparent opacity={0.04} side={THREE.BackSide} />
      </mesh>
    </group>
  );
}

export default function Globe({ routes, focus, spin = false }: { routes: Route[]; focus?: Route; spin?: boolean }) {
  return (
    <Canvas camera={{ fov: 35, position: [0, 0, 9.6] }} dpr={[1, 2]} gl={{ antialias: true, alpha: true }}>
      <GlobeBody routes={routes} focus={focus} spin={spin} />
    </Canvas>
  );
}
