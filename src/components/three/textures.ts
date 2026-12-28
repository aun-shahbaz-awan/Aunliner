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
