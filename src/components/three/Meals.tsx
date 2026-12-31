'use client';

import * as THREE from 'three';
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { SEAT_BY_ID, trayCentre, type CabinClass } from '@/lib/cabin';
import { useBooking, useView } from '@/lib/store';
import { roundedShape } from './geoKit';
import { surface } from './surfaces';

/* A small kit for modelling food out of primitives. Units are metres; y = 0 is the tray surface. */

type V3 = [number, number, number];

interface MatOpts {
  rough?: number;
  metal?: number;
  clear?: number;
  opacity?: number;
}

const matCache = new Map<string, THREE.Material>();
function mat(color: string, o: MatOpts = {}): THREE.Material {
  const key = `${color}|${o.rough ?? 0.7}|${o.metal ?? 0}|${o.clear ?? 0}|${o.opacity ?? 1}`;
  let m = matCache.get(key);
  if (!m) {
    const p = new THREE.MeshPhysicalMaterial({
      color,
      roughness: o.rough ?? 0.7,
      metalness: o.metal ?? 0,
      clearcoat: o.clear ?? 0,
      clearcoatRoughness: 0.12,
      transparent: (o.opacity ?? 1) < 1,
      opacity: o.opacity ?? 1,
      depthWrite: (o.opacity ?? 1) >= 1,
    });
    // food is never one flat colour: matte parts get a fine crumb and uneven tone
    const matte = (o.rough ?? 0.7) >= 0.4 && !o.metal && (o.opacity ?? 1) >= 1;
    m = matte ? surface(p, { detail: 'leather-d', size: 0.045, normal: 0.45, tone: 0.3, rough: 0.3, smudge: 0.3 }) : p;
    matCache.set(key, m);
  }
  return m;
}

function rng(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Kit {
  group = new THREE.Group();
  add(geo: THREE.BufferGeometry, m: THREE.Material, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], scale: V3 | number = 1) {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(...pos);
    mesh.rotation.set(...rot);
    if (typeof scale === 'number') mesh.scale.setScalar(scale);
    else mesh.scale.set(...scale);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    return mesh;
  }
}

const G = {
  sphere: new THREE.SphereGeometry(1, 20, 14),
  dome: new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2),
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 24),
  capsule: new THREE.CapsuleGeometry(1, 2, 4, 10),
  tube: new THREE.CylinderGeometry(1, 1, 1, 12, 1, true),
  ring: new THREE.TorusGeometry(1, 0.22, 6, 16),
  disc: new THREE.CircleGeometry(1, 28),
};

function lathe(profile: [number, number][], seg = 40): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg);
  g.computeVertexNormals();
  return g;
}

const plateGeo = (r: number) =>
  lathe([[0, 0.003], [r * 0.6, 0.003], [r * 0.72, 0.006], [r, 0.017], [r, 0.021], [r * 0.72, 0.011], [r * 0.6, 0.008], [0, 0.008]]);
const bowlGeo = (r: number, h: number) =>
  lathe([[0, 0], [r * 0.5, 0], [r * 0.86, h * 0.45], [r, h], [r * 0.95, h], [r * 0.8, h * 0.5], [r * 0.46, 0.006], [0, 0.006]]);
const glassGeo = (r: number, h: number) => lathe([[0, 0], [r * 0.78, 0], [r, h], [r * 0.94, h], [r * 0.72, 0.006], [0, 0.006]], 28);

const CERAMIC = () => mat('#fbfaf7', { rough: 0.16, clear: 1 });
const STEEL = () => mat('#e9e9ea', { rough: 0.28, metal: 0.55 });

function cutlery(k: Kit, x: number, z: number) {
  // linen napkin with a fork and knife resting on it
  k.add(G.box, mat('#ece6da', { rough: 0.95 }), [x, 0.004, z], [0, 0, 0], [0.05, 0.006, 0.17]);
  k.add(G.box, STEEL(), [x - 0.011, 0.009, z + 0.02], [0, 0, 0], [0.006, 0.002, 0.11]);
  k.add(G.box, STEEL(), [x - 0.011, 0.009, z - 0.052], [0, 0, 0], [0.014, 0.002, 0.036]);
  k.add(G.box, STEEL(), [x + 0.011, 0.009, z + 0.03], [0, 0, 0], [0.007, 0.002, 0.09]);
  k.add(G.box, STEEL(), [x + 0.011, 0.009, z - 0.045], [0, 0, 0], [0.011, 0.0015, 0.07]);
}

function water(k: Kit, x: number, z: number, drink = '#dfeefc') {
  k.add(G.cyl, mat(drink, { rough: 0.1, opacity: 0.92 }), [x, 0.036, z], [0, 0, 0], [0.0225, 0.06, 0.0225]);
  k.add(glassGeo(0.027, 0.085), mat('#ffffff', { rough: 0.05, opacity: 0.16, clear: 1 }), [x, 0, z]);
}

function roll(k: Kit, x: number, z: number) {
  k.add(plateGeo(0.04), CERAMIC(), [x, 0, z]);
  k.add(G.sphere, mat('#c98f4e', { rough: 0.75 }), [x, 0.026, z], [0, 0.5, 0], [0.028, 0.02, 0.023]);
  k.add(G.box, mat('#f1d77a', { rough: 0.4, clear: 0.4 }), [x + 0.022, 0.014, z + 0.02], [0, 0.4, 0], [0.014, 0.008, 0.014]);
}

function leaves(k: Kit, r: () => number, n: number, cx: number, cz: number, spread: number, y: number, color = '#3f8a3a') {
  for (let i = 0; i < n; i++) {
    k.add(G.sphere, mat(color, { rough: 0.6 }), [cx + (r() - 0.5) * spread, y + r() * 0.006, cz + (r() - 0.5) * spread], [r() * 3, r() * 3, r() * 3], [0.011, 0.002, 0.007]);
  }
}

function salad(k: Kit, x: number, z: number, r: () => number) {
  k.add(bowlGeo(0.045, 0.028), CERAMIC(), [x, 0, z]);
  for (let i = 0; i < 16; i++) {
    const a = r() * 6.28;
    const d = r() * 0.028;
    k.add(G.sphere, mat(r() > 0.3 ? '#5ea64a' : '#8fc15a', { rough: 0.6 }), [x + Math.cos(a) * d, 0.022 + r() * 0.01, z + Math.sin(a) * d], [r() * 3, r() * 3, r() * 3], [0.016, 0.003, 0.011]);
  }
  for (let i = 0; i < 4; i++) {
    const a = r() * 6.28;
    k.add(G.sphere, mat('#d8342b', { rough: 0.3, clear: 0.8 }), [x + Math.cos(a) * 0.02, 0.03, z + Math.sin(a) * 0.02], [0, 0, 0], 0.008);
  }
}

type Builder = (k: Kit) => void;

const MEAL_BUILDERS: Record<string, Builder> = {
  chef: (k) => {
    const r = rng(1);
    k.add(plateGeo(0.098), CERAMIC(), [-0.065, 0, 0.012]);
    // jus
    k.add(G.cyl, mat('#3a1a10', { rough: 0.08, clear: 1 }), [-0.05, 0.0095, 0.03], [0, 0, 0], [0.04, 0.001, 0.032]);
    // fillet, seared with a crosshatch
    k.add(G.cyl, mat('#5b2f1d', { rough: 0.62 }), [-0.05, 0.022, 0.026], [0, 0.3, 0], [0.034, 0.024, 0.03]);
    k.add(G.dome, mat('#683623', { rough: 0.55 }), [-0.05, 0.033, 0.026], [0, 0.3, 0], [0.034, 0.006, 0.03]);
    for (let i = -1; i <= 1; i++) k.add(G.box, mat('#2a140c', { rough: 0.8 }), [-0.05 + i * 0.013, 0.0385, 0.026], [0, 0.9, 0], [0.003, 0.001, 0.05]);
    // potato purée
    k.add(G.sphere, mat('#f1e3bd', { rough: 0.5 }), [-0.1, 0.022, -0.02], [0, 0.6, 0.2], [0.03, 0.016, 0.02]);
    k.add(G.sphere, mat('#f6ebca', { rough: 0.5 }), [-0.092, 0.032, -0.022], [0, 0.6, 0.2], [0.016, 0.008, 0.011]);
    // glazed carrots and beans
    for (let i = 0; i < 5; i++) k.add(G.capsule, mat('#ef7a1f', { rough: 0.25, clear: 0.8 }), [-0.02 + i * 0.009, 0.015, -0.035 + i * 0.005], [Math.PI / 2, 0, 0.5 + r() * 0.3], [0.0038, 0.012, 0.0038]);
    for (let i = 0; i < 6; i++) k.add(G.capsule, mat('#3f8d3c', { rough: 0.4, clear: 0.4 }), [-0.118 + i * 0.006, 0.014 + (i % 2) * 0.004, 0.035], [Math.PI / 2, 0, -0.5 + r() * 0.2], [0.0028, 0.018, 0.0028]);
    leaves(k, r, 5, -0.05, 0.026, 0.02, 0.041);
    salad(k, 0.085, -0.06, r);
    // chocolate dome
    k.add(plateGeo(0.036), CERAMIC(), [0.085, 0, 0.055]);
    k.add(G.dome, mat('#3b1e12', { rough: 0.12, clear: 1 }), [0.085, 0.008, 0.055], [0, 0, 0], 0.021);
    k.add(G.sphere, mat('#e9c46a', { rough: 0.3, metal: 1 }), [0.085, 0.03, 0.055], [0, 0, 0], 0.003);
    water(k, 0.17, -0.075, '#6a1226');
    cutlery(k, 0.168, 0.045);
  },
  halal: (k) => {
    const r = rng(2);
    k.add(plateGeo(0.098), CERAMIC(), [-0.065, 0, 0.012]);
    k.add(G.dome, mat('#ecc65e', { rough: 0.85 }), [-0.065, 0.008, 0.012], [0, 0, 0], [0.07, 0.03, 0.062]);
    for (let i = 0; i < 90; i++) {
      const a = r() * 6.28;
      const d = Math.sqrt(r()) * 0.066;
      const h = 0.03 * Math.sqrt(Math.max(0, 1 - (d / 0.07) ** 2));
      k.add(G.capsule, mat(r() > 0.35 ? '#f6e7b0' : '#f0b83c', { rough: 0.7 }), [-0.065 + Math.cos(a) * d, 0.01 + h, 0.012 + Math.sin(a) * d * 0.88], [r() * 3, r() * 3, r() * 3], [0.0016, 0.0032, 0.0016]);
    }
    for (let i = 0; i < 4; i++) {
      const a = 0.6 + i * 1.5;
      k.add(G.sphere, mat('#a5551f', { rough: 0.5, clear: 0.3 }), [-0.065 + Math.cos(a) * 0.03, 0.036, 0.012 + Math.sin(a) * 0.026], [r(), r(), r()], [0.017, 0.012, 0.014]);
    }
    for (let i = 0; i < 9; i++) k.add(G.ring, mat('#6e3512', { rough: 0.6 }), [-0.065 + (r() - 0.5) * 0.07, 0.036 + r() * 0.006, 0.012 + (r() - 0.5) * 0.06], [r() * 3, r() * 3, 0], 0.006);
    leaves(k, r, 9, -0.065, 0.012, 0.08, 0.04, '#2f7d32');
    // raita
    k.add(bowlGeo(0.045, 0.028), CERAMIC(), [0.085, 0, -0.06]);
    k.add(G.cyl, mat('#f7f6f0', { rough: 0.35 }), [0.085, 0.021, -0.06], [0, 0, 0], [0.037, 0.002, 0.037]);
    leaves(k, r, 6, 0.085, -0.06, 0.04, 0.0225, '#5aa24a');
    // gulab jamun
    k.add(bowlGeo(0.036, 0.02), CERAMIC(), [0.085, 0, 0.055]);
    k.add(G.cyl, mat('#c9791f', { rough: 0.05, clear: 1, opacity: 0.85 }), [0.085, 0.012, 0.055], [0, 0, 0], [0.029, 0.002, 0.029]);
    k.add(G.sphere, mat('#6b2f12', { rough: 0.2, clear: 1 }), [0.076, 0.02, 0.052], [0, 0, 0], 0.0115);
    k.add(G.sphere, mat('#6b2f12', { rough: 0.2, clear: 1 }), [0.095, 0.02, 0.06], [0, 0, 0], 0.0115);
    water(k, 0.17, -0.075, '#f3d9a2');
    cutlery(k, 0.168, 0.045);
  },
  vegetarian: (k) => {
    const r = rng(3);
    k.add(bowlGeo(0.098, 0.03), CERAMIC(), [-0.065, 0, 0.012]);
    k.add(G.dome, mat('#b3261a', { rough: 0.3, clear: 0.5 }), [-0.065, 0.006, 0.012], [0, 0, 0], [0.068, 0.02, 0.062]);
    for (let i = 0; i < 26; i++) {
      const a = r() * 6.28;
      const d = Math.sqrt(r()) * 0.052;
      k.add(G.tube, mat('#f0cf7a', { rough: 0.55 }), [-0.065 + Math.cos(a) * d, 0.024 + r() * 0.014 - d * 0.12, 0.012 + Math.sin(a) * d * 0.9], [r() * 3, r() * 3, Math.PI / 2 + (r() - 0.5)], [0.0068, 0.022, 0.0068]);
    }
    for (let i = 0; i < 7; i++) k.add(G.sphere, mat('#c9281d', { rough: 0.25, clear: 0.8 }), [-0.065 + (r() - 0.5) * 0.08, 0.036 + r() * 0.006, 0.012 + (r() - 0.5) * 0.07], [0, 0, 0], [0.008, 0.006, 0.008]);
    for (let i = 0; i < 5; i++) k.add(G.sphere, mat('#2f8a37', { rough: 0.5 }), [-0.065 + (r() - 0.5) * 0.06, 0.044, 0.012 + (r() - 0.5) * 0.05], [r(), r() * 3, r()], [0.014, 0.002, 0.009]);
    for (let i = 0; i < 14; i++) k.add(G.box, mat('#fbf3d6', { rough: 0.8 }), [-0.065 + (r() - 0.5) * 0.09, 0.042 + r() * 0.004, 0.012 + (r() - 0.5) * 0.08], [r() * 3, r() * 3, r() * 3], [0.006, 0.0008, 0.004]);
    roll(k, 0.085, -0.065);
    // panna cotta
    k.add(plateGeo(0.036), CERAMIC(), [0.085, 0, 0.055]);
    k.add(G.cyl, mat('#fbf6ea', { rough: 0.25, clear: 0.6 }), [0.085, 0.02, 0.055], [0, 0, 0], [0.018, 0.024, 0.018]);
    k.add(G.cyl, mat('#a3122a', { rough: 0.1, clear: 1 }), [0.085, 0.0325, 0.055], [0, 0, 0], [0.014, 0.001, 0.014]);
    k.add(G.sphere, mat('#c2183a', { rough: 0.3, clear: 0.8 }), [0.085, 0.038, 0.055], [0, 0, 0], 0.006);
    water(k, 0.17, -0.075);
    cutlery(k, 0.168, 0.045);
  },
  vegan: (k) => {
    const r = rng(4);
    k.add(bowlGeo(0.096, 0.04), mat('#2d3035', { rough: 0.5, clear: 0.4 }), [-0.065, 0, 0.012]);
    k.add(G.cyl, mat('#d8c9a0', { rough: 0.9 }), [-0.065, 0.027, 0.012], [0, 0, 0], [0.082, 0.004, 0.082]);
    // quinoa
    for (let i = 0; i < 70; i++) k.add(G.sphere, mat(r() > 0.5 ? '#e4d5ac' : '#c9b78a', { rough: 0.9 }), [-0.095 + (r() - 0.5) * 0.05, 0.031 + r() * 0.006, -0.02 + (r() - 0.5) * 0.05], [0, 0, 0], 0.0028);
    // avocado fan
    for (let i = 0; i < 5; i++) k.add(G.sphere, mat(i % 2 ? '#b9d46a' : '#8fb84a', { rough: 0.4, clear: 0.3 }), [-0.05 + i * 0.009, 0.036, -0.03 + i * 0.004], [0, 0.4, 0.5], [0.024, 0.004, 0.009]);
    // roast squash
    for (let i = 0; i < 8; i++) k.add(G.box, mat('#e8862a', { rough: 0.5, clear: 0.3 }), [-0.03 + (r() - 0.5) * 0.04, 0.035 + r() * 0.006, 0.035 + (r() - 0.5) * 0.04], [r(), r() * 3, r()], 0.0115);
    // edamame
    for (let i = 0; i < 16; i++) k.add(G.sphere, mat('#6fbf4f', { rough: 0.35, clear: 0.5 }), [-0.1 + (r() - 0.5) * 0.04, 0.034 + r() * 0.006, 0.04 + (r() - 0.5) * 0.04], [r() * 3, r() * 3, 0], [0.0062, 0.0042, 0.0042]);
    // red cabbage
    for (let i = 0; i < 14; i++) k.add(G.box, mat('#7a2a6e', { rough: 0.5 }), [-0.065 + (r() - 0.5) * 0.03, 0.036 + r() * 0.008, 0.01 + (r() - 0.5) * 0.03], [r() * 3, r() * 3, r() * 3], [0.022, 0.001, 0.003]);
    for (let i = 0; i < 20; i++) k.add(G.sphere, mat('#f4ecd4', { rough: 0.6 }), [-0.065 + (r() - 0.5) * 0.12, 0.042, 0.012 + (r() - 0.5) * 0.12], [0, 0, 0], 0.0012);
    // hummus
    k.add(bowlGeo(0.045, 0.026), CERAMIC(), [0.085, 0, -0.06]);
    k.add(G.cyl, mat('#e2c88f', { rough: 0.6 }), [0.085, 0.02, -0.06], [0, 0, 0], [0.037, 0.002, 0.037]);
    k.add(G.cyl, mat('#b9831f', { rough: 0.1, clear: 1 }), [0.085, 0.0213, -0.06], [0, 0, 0], [0.014, 0.0005, 0.014]);
    // fruit
    k.add(bowlGeo(0.036, 0.022), CERAMIC(), [0.085, 0, 0.055]);
    for (let i = 0; i < 9; i++) k.add(G.sphere, mat(['#c2183a', '#3b2a7a', '#f2a31b'][i % 3], { rough: 0.3, clear: 0.7 }), [0.085 + (r() - 0.5) * 0.04, 0.02 + r() * 0.006, 0.055 + (r() - 0.5) * 0.04], [0, 0, 0], 0.0075);
    water(k, 0.17, -0.075, '#c9e6a0');
    cutlery(k, 0.168, 0.045);
  },
  'gluten-free': (k) => {
    const r = rng(5);
    k.add(plateGeo(0.098), CERAMIC(), [-0.065, 0, 0.012]);
    // salmon fillet with its fat lines
    k.add(G.sphere, mat('#f0876a', { rough: 0.45, clear: 0.4 }), [-0.06, 0.022, 0.022], [0, 0.35, 0], [0.052, 0.014, 0.027]);
    for (let i = -3; i <= 3; i++) k.add(G.box, mat('#f9c4b0', { rough: 0.5 }), [-0.06 + i * 0.012, 0.0345 - Math.abs(i) * 0.0012, 0.022 + i * 0.0045], [0, 0.35 + 1.2, 0], [0.036, 0.001, 0.0016]);
    // asparagus
    for (let i = 0; i < 5; i++) {
      k.add(G.capsule, mat('#5f9a3d', { rough: 0.45, clear: 0.3 }), [-0.07 + i * 0.006, 0.015 + (i % 2) * 0.004, -0.035], [Math.PI / 2, 0, 1.2 + r() * 0.1], [0.004, 0.032, 0.004]);
      k.add(G.sphere, mat('#3f7a2c', { rough: 0.6 }), [-0.105 + i * 0.006 + 0.07, 0.016 + (i % 2) * 0.004, -0.049 - i * 0.0005], [0, 0, 0], [0.008, 0.005, 0.005]);
    }
    // new potatoes
    for (let i = 0; i < 3; i++) k.add(G.sphere, mat('#e9d79a', { rough: 0.6 }), [-0.125 + i * 0.012, 0.02, 0.01 + i * 0.022], [r(), r(), r()], [0.016, 0.013, 0.014]);
    // lemon
    k.add(G.sphere, mat('#f4d21f', { rough: 0.4, clear: 0.5 }), [-0.005, 0.017, 0.055], [0.3, 0.6, 0], [0.02, 0.011, 0.013]);
    leaves(k, r, 7, -0.06, 0.022, 0.05, 0.036, '#4e9a45');
    salad(k, 0.085, -0.06, r);
    k.add(bowlGeo(0.036, 0.022), CERAMIC(), [0.085, 0, 0.055]);
    for (let i = 0; i < 10; i++) k.add(G.sphere, mat(i % 2 ? '#c2183a' : '#3b2a7a', { rough: 0.3, clear: 0.7 }), [0.085 + (r() - 0.5) * 0.04, 0.02 + r() * 0.006, 0.055 + (r() - 0.5) * 0.04], [0, 0, 0], 0.007);
    water(k, 0.17, -0.075, '#f5efc0');
    cutlery(k, 0.168, 0.045);
  },
  child: (k) => {
    const r = rng(6);
    k.add(plateGeo(0.098), mat('#ffd23f', { rough: 0.3, clear: 0.8 }), [-0.065, 0, 0.012]);
    // mini burger
    const bx = -0.085;
    const bz = 0.02;
    k.add(G.cyl, mat('#d79a52', { rough: 0.7 }), [bx, 0.016, bz], [0, 0, 0], [0.032, 0.012, 0.032]);
    k.add(G.cyl, mat('#5fae45', { rough: 0.6 }), [bx, 0.0235, bz], [0, 0, 0], [0.036, 0.003, 0.036]);
    k.add(G.cyl, mat('#4a2414', { rough: 0.75 }), [bx, 0.03, bz], [0, 0, 0], [0.033, 0.011, 0.033]);
    k.add(G.box, mat('#ffc21f', { rough: 0.4, clear: 0.3 }), [bx, 0.0365, bz], [0, 0.6, 0], [0.058, 0.002, 0.058]);
    k.add(G.cyl, mat('#d8342b', { rough: 0.3, clear: 0.6 }), [bx, 0.039, bz], [0, 0, 0], [0.029, 0.003, 0.029]);
    k.add(G.dome, mat('#d79a52', { rough: 0.6, clear: 0.2 }), [bx, 0.0405, bz], [0, 0, 0], [0.033, 0.022, 0.033]);
    for (let i = 0; i < 14; i++) {
      const a = r() * 6.28;
      const d = r() * 0.02;
      k.add(G.sphere, mat('#fbeecb', { rough: 0.6 }), [bx + Math.cos(a) * d, 0.0405 + 0.022 * Math.sqrt(1 - (d / 0.033) ** 2), bz + Math.sin(a) * d], [0, a, 0], [0.002, 0.0008, 0.0012]);
    }
    // fries in a paper cup
    k.add(lathe([[0.016, 0], [0.024, 0.05], [0.022, 0.05], [0.014, 0.004], [0, 0.004]], 20), mat('#ff4f00', { rough: 0.8 }), [-0.02, 0.008, -0.02]);
    for (let i = 0; i < 11; i++) k.add(G.box, mat('#f6c64a', { rough: 0.6 }), [-0.02 + (r() - 0.5) * 0.026, 0.055 + r() * 0.012, -0.02 + (r() - 0.5) * 0.026], [(r() - 0.5) * 0.5, r() * 3, (r() - 0.5) * 0.5], [0.006, 0.05, 0.006]);
    // carrot sticks
    for (let i = 0; i < 4; i++) k.add(G.box, mat('#ef7a1f', { rough: 0.5 }), [-0.03 + i * 0.009, 0.014, 0.05], [0, 0.3, 0], [0.006, 0.006, 0.04]);
    // apple slices
    k.add(bowlGeo(0.045, 0.026), CERAMIC(), [0.085, 0, -0.06]);
    for (let i = 0; i < 5; i++) k.add(G.sphere, mat(i % 2 ? '#f3e9c4' : '#8fc15a', { rough: 0.4, clear: 0.4 }), [0.07 + i * 0.008, 0.024, -0.06 + (i % 2) * 0.008], [0, 0.4, 0.9], [0.02, 0.005, 0.01]);
    // cookie
    k.add(plateGeo(0.036), CERAMIC(), [0.085, 0, 0.055]);
    k.add(G.cyl, mat('#c98a4b', { rough: 0.85 }), [0.085, 0.012, 0.055], [0, 0, 0], [0.024, 0.006, 0.024]);
    for (let i = 0; i < 7; i++) k.add(G.sphere, mat('#3b1e12', { rough: 0.4 }), [0.085 + (r() - 0.5) * 0.034, 0.0155, 0.055 + (r() - 0.5) * 0.034], [0, 0, 0], 0.0032);
    // juice box
    k.add(G.box, mat('#f5f1e8', { rough: 0.5 }), [0.17, 0.045, -0.075], [0, 0.25, 0], [0.04, 0.09, 0.028]);
    k.add(G.box, mat('#7ac043', { rough: 0.5 }), [0.17, 0.035, -0.075], [0, 0.25, 0], [0.0405, 0.04, 0.0285]);
    k.add(G.cyl, mat('#ffffff', { rough: 0.5 }), [0.178, 0.1, -0.078], [0, 0, -0.25], [0.002, 0.03, 0.002]);
    k.add(G.box, mat('#ece6da', { rough: 0.95 }), [0.168, 0.004, 0.045], [0, 0, 0], [0.05, 0.006, 0.12]);
    k.add(G.box, mat('#ff4f00', { rough: 0.4 }), [0.168, 0.009, 0.05], [0, 0, 0], [0.01, 0.003, 0.1]);
  },
};

function buildMeal(id: string): THREE.Group {
  const k = new Kit();
  (MEAL_BUILDERS[id] ?? MEAL_BUILDERS.chef)(k);
  return k.group;
}

function Tray({ cls }: { cls: CabinClass }) {
  const lux = cls === 'first' || cls === 'business';
  const w = lux ? 0.56 : 0.44;
  const d = lux ? 0.4 : 0.29;
  const geo = useMemo(() => {
    const g = new THREE.ExtrudeGeometry(roundedShape([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]], 0.03), {
      depth: 0.012,
      bevelEnabled: true,
      bevelThickness: 0.003,
      bevelSize: 0.003,
      bevelSegments: 2,
      curveSegments: 6,
    });
    g.rotateX(Math.PI / 2);
    g.translate(0, -0.003, 0);
    return g;
  }, [w, d]);
  const mats = useMemo(
    () => ({
      top: lux
        ? surface(new THREE.MeshPhysicalMaterial({ roughness: 0.36, clearcoat: 0.9, clearcoatRoughness: 0.1 }), {
            detail: 'walnut-d',
            size: 0.35,
            normal: 0.3,
            tone: 0,
            rough: 0.4,
            smudge: 0.3,
            veneer: 'walnut',
            veneerSize: 0.7,
          })
        : surface(new THREE.MeshPhysicalMaterial({ color: '#d2d3d5', roughness: 0.46, clearcoat: 0.2 }), { detail: 'plastic-d', size: 0.05, normal: 0.35, tone: 0.05, rough: 0.25, smudge: 0.35 }),
      linen: surface(new THREE.MeshPhysicalMaterial({ color: lux ? '#efeae0' : '#343840', roughness: 0.95, sheen: 0.4 }), { detail: 'linen-d', size: 0.1, normal: 1.1, tone: 0.45, rough: 0, smudge: 0 }),
    }),
    [lux],
  );
  return (
    <group>
      <mesh geometry={geo} material={mats.top} castShadow receiveShadow />
      {/* linen placemat */}
      <mesh position={[0, 0.0012, 0]} rotation-x={-Math.PI / 2} material={mats.linen} receiveShadow>
        <planeGeometry args={[w - 0.05, d - 0.04]} />
      </mesh>
      {!lux &&
        [-1, 1].map((s) => (
          <mesh key={s} position={[s * (w / 2 - 0.02), -0.02, -d / 2 - 0.1]} castShadow>
            <boxGeometry args={[0.014, 0.014, 0.24]} />
            <meshStandardMaterial color="#8d9198" roughness={0.3} metalness={0.9} />
          </mesh>
        ))}
    </group>
  );
}

/** The meal for the active traveller, served on the table at their seat. Swaps with a small turn when the choice changes. */
export default function MealService() {
  const step = useView((s) => s.step);
  const passengers = useBooking((s) => s.passengers);
  const activePax = useBooking((s) => s.activePax);
  const pax = passengers[activePax];
  const seat = pax?.seatId ? SEAT_BY_ID[pax.seatId] : undefined;
  const holder = useRef<THREE.Group>(null);
  const cache = useMemo(() => new Map<string, THREE.Group>(), []);
  const state = useRef({ shown: '', t: 1 });
  const luxRef = useRef(false);
  luxRef.current = !!seat && (seat.cls === 'first' || seat.cls === 'business');

  const wanted = pax?.meal ?? 'chef';

  useFrame((_, dt) => {
    const h = holder.current;
    if (!h) return;
    const s = state.current;
    if (s.shown !== wanted && s.t >= 1) s.t = 0; // start a swap
    if (s.t < 1) {
      const before = s.t;
      s.t = Math.min(1, s.t + dt * 2.6);
      if (before < 0.5 && s.t >= 0.5) s.shown = wanted;
    } else if (s.shown !== wanted) {
      s.shown = wanted;
    }
    if (s.shown && h.userData.id !== s.shown) {
      let g = cache.get(s.shown);
      if (!g) {
        g = buildMeal(s.shown);
        cache.set(s.shown, g);
      }
      h.clear();
      h.add(g);
      h.userData.id = s.shown;
    }
    // shrink away, swap at the midpoint, grow back with a slight overshoot
    const u = s.t < 0.5 ? 1 - s.t * 2 : (s.t - 0.5) * 2;
    const ease = s.t < 0.5 ? u * u : 1 - Math.pow(1 - u, 3) + Math.sin(u * Math.PI) * 0.06;
    h.scale.setScalar(Math.max(0.0001, ease) * (luxRef.current ? 1.2 : 1));
    h.rotation.y = (s.t < 0.5 ? 1 - u : -(1 - u)) * 1.1;
  });

  if (step !== 'meals' || !seat) return null;
  const c = trayCentre(seat);
  const lux = seat.cls === 'first' || seat.cls === 'business';
  return (
    <group position={c}>
      {/* the reading light above the seat comes on for the meal */}
      <pointLight position={[0.05, 0.62, 0.12]} intensity={0.5} distance={1.7} decay={1.4} color="#fff0dc" />
      <Tray cls={seat.cls} />
      <group ref={holder} scale={0.0001} position={[lux ? 0.01 : 0.012, 0.002, 0]} />
    </group>
  );
}
