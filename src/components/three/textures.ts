import * as THREE from 'three';

function canvas(w: number, h = w): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function finish(c: HTMLCanvasElement, repeat: [number, number], srgb: boolean): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// small seeded generator so textures are identical on every load
function rng(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Height map of a plain weave, used as a bump map on fabric seats. */
export function weaveBump(repeat: [number, number] = [26, 26]): THREE.CanvasTexture {
  const [c, ctx] = canvas(64);
  const r = rng(7);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const over = (x + y) % 2 === 0;
      const v = (over ? 170 : 96) + Math.floor(r() * 30);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      if (over) ctx.fillRect(x * 8 + 1, y * 8, 6, 8);
      else ctx.fillRect(x * 8, y * 8 + 1, 8, 6);
    }
  }
  return finish(c, repeat, false);
}

/** Height map with fine pebbled grain, used on leather. */
export function leatherBump(repeat: [number, number] = [9, 9]): THREE.CanvasTexture {
  const [c, ctx] = canvas(256);
  const r = rng(21);
  ctx.fillStyle = '#8a8a8a';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5200; i++) {
    const x = r() * 256;
    const y = r() * 256;
    const s = 1.2 + r() * 2.6;
    const v = 60 + Math.floor(r() * 60);
    ctx.strokeStyle = `rgba(${v},${v},${v},0.55)`;
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.arc(x, y, s, 0, Math.PI * 2);
    ctx.stroke();
  }
  return finish(c, repeat, false);
}

/** Cabin carpet: colour map with a quiet woven chevron. */
export function carpetMaps(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const [c, ctx] = canvas(256);
  const [b, bctx] = canvas(256);
  const r = rng(3);
  ctx.fillStyle = '#23262b';
  ctx.fillRect(0, 0, 256, 256);
  bctx.fillStyle = '#707070';
  bctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 9000; i++) {
    const x = r() * 256;
    const y = r() * 256;
    const v = 26 + Math.floor(r() * 26);
    ctx.fillStyle = `rgba(${v + 6},${v + 8},${v + 12},0.6)`;
    ctx.fillRect(x, y, 1.6, 1.6);
    const h = 60 + Math.floor(r() * 150);
    bctx.fillStyle = `rgb(${h},${h},${h})`;
    bctx.fillRect(x, y, 2, 2);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.05)';
  ctx.lineWidth = 3;
  for (let y = -32; y < 300; y += 32) {
    ctx.beginPath();
    for (let x = 0; x <= 256; x += 32) ctx.lineTo(x, y + ((x / 32) % 2 === 0 ? 0 : 16));
    ctx.stroke();
  }
  return { map: finish(c, [5, 44], true), bump: finish(b, [10, 88], false) };
}

/** Straight-grain walnut veneer. */
export function woodMap(repeat: [number, number] = [1, 1]): THREE.CanvasTexture {
  const [c, ctx] = canvas(512);
  const r = rng(11);
  const g = ctx.createLinearGradient(0, 0, 512, 0);
  g.addColorStop(0, '#5a3d28');
  g.addColorStop(0.5, '#6b4a31');
  g.addColorStop(1, '#553824');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 420; i++) {
    const x = r() * 512;
    const w = 0.4 + r() * 2.2;
    const dark = r() > 0.45;
    ctx.strokeStyle = dark ? `rgba(40,24,14,${0.08 + r() * 0.22})` : `rgba(190,140,90,${0.05 + r() * 0.12})`;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    const drift = (r() - 0.5) * 26;
    ctx.bezierCurveTo(x + drift, 170, x - drift, 340, x + drift * 0.5, 512);
    ctx.stroke();
  }
  return finish(c, repeat, true);
}

/** Roughness streaks for brushed aluminium. */
export function brushedRoughness(): THREE.CanvasTexture {
  const [c, ctx] = canvas(256);
  const r = rng(5);
  ctx.fillStyle = '#6a6a6a';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) {
    const v = 70 + Math.floor(r() * 110);
    ctx.fillStyle = `rgba(${v},${v},${v},0.5)`;
    ctx.fillRect(0, r() * 256, 256, 0.6 + r());
  }
  return finish(c, [1, 1], false);
}

export const BRAND_FONT = '"Archivo Variable", "Arial Narrow", Arial, sans-serif';

/** Redraws a canvas texture once the brand font is available, so lettering never falls back. */
export function whenBrandFontReady(draw: () => void, tex: THREE.Texture) {
  if (typeof document === 'undefined' || !document.fonts) return;
  void document.fonts.load(`800 40px ${BRAND_FONT}`).then(() => {
    draw();
    tex.needsUpdate = true;
  });
}

/** Lettering on a transparent ground for cabin dividers. */
export function signTexture(text: string): THREE.CanvasTexture {
  const [c, ctx] = canvas(1024, 256);
  const draw = () => {
    ctx.clearRect(0, 0, 1024, 256);
    ctx.fillStyle = '#f4efe6';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `600 78px ${BRAND_FONT}`;
    if ('letterSpacing' in ctx) (ctx as unknown as { letterSpacing: string }).letterSpacing = '10px';
    ctx.fillText(text, 512, 128, 980);
  };
  draw();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  whenBrandFontReady(draw, t);
  return t;
}

/** What the seat-back screens show. */
export function screenTexture(from: string, to: string): THREE.CanvasTexture {
  const [c, ctx] = canvas(512, 300);
  const draw = () => {
    const g = ctx.createLinearGradient(0, 0, 0, 300);
    g.addColorStop(0, '#0b1a3c');
    g.addColorStop(0.62, '#3b4f8f');
    g.addColorStop(1, '#f08a4a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 300);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.textAlign = 'left';
    ctx.font = `700 20px ${BRAND_FONT}`;
    ctx.fillText('Aunliner', 26, 40);
    ctx.font = `600 46px ${BRAND_FONT}`;
    ctx.fillText('Welcome aboard', 26, 104);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([2, 9]);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(60, 236);
    ctx.quadraticCurveTo(256, 120, 452, 236);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#ffffff';
    for (const x of [60, 452]) {
      ctx.beginPath();
      ctx.arc(x, 236, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.font = `700 24px ${BRAND_FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(from, 60, 276);
    ctx.fillText(to, 452, 276);
  };
  draw();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  whenBrandFontReady(draw, t);
  return t;
}

/** Brightness ramp for light spilling from a hidden strip: 'cove' is bright at both edges, 'wash' at the top. */
export function glowRamp(kind: 'cove' | 'wash'): THREE.CanvasTexture {
  const [c, ctx] = kind === 'cove' ? canvas(256, 4) : canvas(4, 128);
  const n = kind === 'cove' ? 256 : 128;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    let v: number;
    if (kind === 'cove') {
      const d = Math.min(t, 1 - t) * 2;
      v = 0.05 + 0.95 * Math.exp(-((d / 0.2) ** 1.25));
    } else {
      v = (1 - t) ** 2.4; // canvas row 0 is the top of the wall
    }
    const g = Math.round(255 * Math.min(1, v));
    ctx.fillStyle = `rgb(${g},${g},${g})`;
    if (kind === 'cove') ctx.fillRect(i, 0, 1, 4);
    else ctx.fillRect(0, i, 4, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  if (kind === 'cove') tex.wrapT = THREE.RepeatWrapping;
  else tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

/** Slats of the return-air grille at the foot of the side wall. */
export function slatMap(): THREE.CanvasTexture {
  const [c, ctx] = canvas(8, 32);
  ctx.fillStyle = '#b7b3ac';
  ctx.fillRect(0, 0, 8, 32);
  ctx.fillStyle = '#3d3c3a';
  ctx.fillRect(0, 0, 8, 7);
  ctx.fillRect(0, 16, 8, 7);
  return finish(c, [1, 26], true);
}

/** Diamond quilting for the leather seats: a colour map with stitch lines and a matching height map. */
export function quiltMaps(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const S = 256;
  const [c, ctx] = canvas(S);
  const [b, bctx] = canvas(S);
  const img = ctx.createImageData(S, S);
  const himg = bctx.createImageData(S, S);
  const r = rng(31);
  const wrap = (v: number) => {
    const m = (((v - 64) % 128) + 128) % 128;
    return Math.min(m, 128 - m); // distance to the nearest stitch line, which sit at 64 mod 128
  };
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const d = Math.min(wrap(x + y), wrap(x - y)) / Math.SQRT2;
      const puff = 1 - Math.exp(-d / 9);
      const stitch = d < 1.6 ? 0.72 : 0.86 + 0.14 * Math.min(1, d / 14);
      const grain = (r() - 0.5) * 10;
      const i = (y * S + x) * 4;
      const col = Math.round(255 * stitch + grain * 0.4);
      img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.max(0, Math.min(255, col));
      img.data[i + 3] = 255;
      const h = Math.round(40 + 190 * puff + grain);
      himg.data[i] = himg.data[i + 1] = himg.data[i + 2] = Math.max(0, Math.min(255, h));
      himg.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  bctx.putImageData(himg, 0, 0);
  // texture coordinates on the seats are in metres: one tile is 15 cm, so each diamond is 7.5 cm across
  const rep: [number, number] = [1 / 0.15, 1 / 0.15];
  return { map: finish(c, rep, true), bump: finish(b, rep, false) };
}

/** Heathered yarn for the fabric seats, multiplied over the seat colour. */
export function fabricMap(): THREE.CanvasTexture {
  const S = 128;
  const [c, ctx] = canvas(S);
  const img = ctx.createImageData(S, S);
  const r = rng(17);
  for (let i = 0; i < S * S; i++) {
    const row = Math.floor(i / S);
    const v = 222 + (r() - 0.5) * 46 + ((row % 4) < 2 ? 6 : -6);
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = Math.max(0, Math.min(255, v));
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return finish(c, [16, 16], true);
}

/**
 * A simple picture of the cabin as seen from a seat: glowing ceiling, pale walls with bright windows, dark floor.
 * Used as the reflection environment indoors, so glossy surfaces mirror the cabin and not the sky outside.
 */
export function cabinPanorama(): THREE.CanvasTexture {
  const [c, ctx] = canvas(512, 256);
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#fff6e8');
  g.addColorStop(0.2, '#f1e9dc');
  g.addColorStop(0.34, '#a7a199');
  g.addColorStop(0.5, '#8f8a83');
  g.addColorStop(0.62, '#4c4945');
  g.addColorStop(1, '#1d1c1b');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 256);
  // cove lights and the two rows of windows
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 44, 512, 5);
  for (const cx of [128, 384]) {
    for (let k = -4; k <= 4; k++) {
      const w = 18 - Math.abs(k) * 2.5;
      ctx.fillStyle = 'rgba(235,244,255,0.95)';
      ctx.beginPath();
      ctx.ellipse(cx + k * 26, 126, w / 2, 14, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.mapping = THREE.EquirectangularReflectionMapping;
  return t;
}
