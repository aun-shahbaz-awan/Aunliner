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
  const [c, ctx] = canvas(2048, 512);
  const draw = () => {
    ctx.clearRect(0, 0, 2048, 512);
    ctx.fillStyle = '#f4efe6';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `600 156px ${BRAND_FONT}`;
    if ('letterSpacing' in ctx) (ctx as unknown as { letterSpacing: string }).letterSpacing = '20px';
    ctx.fillText(text, 1024, 256, 1960);
  };
  draw();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  whenBrandFontReady(draw, t);
  return t;
}

/** What the seat-back screens show: tonight's route over a sunset horizon. */
export function screenTexture(from: string, to: string): THREE.CanvasTexture {
  const W = 1280;
  const H = 750;
  const [c, ctx] = canvas(W, H);
  const draw = () => {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0a1330');
    g.addColorStop(0.42, '#2a3d7c');
    g.addColorStop(0.66, '#b0708a');
    g.addColorStop(0.78, '#f49a5c');
    g.addColorStop(0.86, '#ffd39a');
    g.addColorStop(1, '#8a5a78');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // sun on the horizon and layers of cloud below it
    const sun = ctx.createRadialGradient(W * 0.72, H * 0.8, 0, W * 0.72, H * 0.8, 330);
    sun.addColorStop(0, 'rgba(255,246,220,0.95)');
    sun.addColorStop(0.12, 'rgba(255,220,160,0.6)');
    sun.addColorStop(1, 'rgba(255,180,110,0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, W, H);
    for (let k = 0; k < 6; k++) {
      const y = H * (0.8 + k * 0.036);
      ctx.fillStyle = `rgba(${96 - k * 11},${66 - k * 8},${110 - k * 8},${0.34 + k * 0.09})`;
      ctx.beginPath();
      ctx.moveTo(0, H);
      ctx.lineTo(0, y);
      for (let x = 0; x <= W; x += 16) ctx.lineTo(x, y + Math.sin(x * 0.007 + k * 2.1) * 10 + Math.sin(x * 0.023 + k * 5) * 6 + Math.sin(x * 0.061 + k) * 3);
      ctx.lineTo(W, H);
      ctx.fill();
    }
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.font = `700 40px ${BRAND_FONT}`;
    ctx.fillText('Aunliner', 64, 92);
    ctx.font = `600 104px ${BRAND_FONT}`;
    ctx.fillText('Welcome aboard', 60, 232);
    const [x0, x1, y0, y1] = [92, W - 92, 520, 300];
    const at = (t: number): [number, number] => [x0 + (x1 - x0) * t, (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * y1 + t * t * y0];
    ctx.lineCap = 'round';
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.beginPath();
    for (let i = 0; i <= 60; i++) ctx.lineTo(...at(i / 60));
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.beginPath();
    for (let i = 0; i <= 14; i++) ctx.lineTo(...at((i / 14) * 0.22));
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    for (const x of [x0, x1]) {
      ctx.beginPath();
      ctx.arc(x, y0, 12, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(...at(0.22), 17, 0, Math.PI * 2);
    ctx.fillStyle = '#ff4f00';
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 50px ${BRAND_FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(from, 64, 600);
    ctx.textAlign = 'right';
    ctx.fillText(to, W - 64, 600);
  };
  draw();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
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

/**
 * A simple picture of the cabin as seen from a seat: glowing cove lines, pale bins and walls, rows of bright windows,
 * dark seats and floor. Used as the reflection environment indoors, so glossy surfaces mirror the cabin and not the sky outside.
 */
export function cabinPanorama(): THREE.CanvasTexture {
  const W = 2048;
  const H = 1024;
  const [c, ctx] = canvas(W, H);
  const rad = (v: number) => (v * Math.PI) / 180;
  // draw by direction: every pixel column is a heading, 0 at the nose; the cabin is a long box around the viewer
  const img = ctx.createImageData(W, H);
  const put = (i: number, r: number, g: number, b: number) => {
    img.data[i] = r;
    img.data[i + 1] = g;
    img.data[i + 2] = b;
    img.data[i + 3] = 255;
  };
  for (let py = 0; py < H; py++) {
    const el = rad(90 - (py / H) * 180);
    const ce = Math.cos(el);
    const dy = Math.sin(el);
    for (let px = 0; px < W; px++) {
      const az = (px / W) * Math.PI * 2;
      const dx = Math.sin(az) * ce;
      const dz = Math.cos(az) * ce;
      const i = (py * W + px) * 4;
      // distance to the wall, ceiling or floor from eye height
      const tx = 2.9 / Math.max(1e-4, Math.abs(dx));
      const ty = dy > 0 ? 1.3 / Math.max(1e-4, dy) : 1.2 / Math.max(1e-4, -dy);
      const tz = 14 / Math.max(1e-4, Math.abs(dz));
      const t = Math.min(tx, ty, tz);
      const hx = Math.abs(dx * t);
      const hy = 1.25 + dy * t;
      const hz = dz * t + 100;
      const far = Math.min(1, t / 16);
      if (t === tz) put(i, 120, 108, 96);
      else if (t === ty && dy > 0) {
        const cove = Math.exp(-(((hx - 1.7) / 0.09) ** 2));
        const wash = Math.exp(-(((hx - 1.6) / 0.5) ** 2));
        const v = hx > 1.75 ? 176 : 188 + 40 * wash;
        put(i, Math.min(255, v + 90 * cove), Math.min(255, v * 0.98 + 90 * cove), Math.min(255, v * 0.94 + 92 * cove));
      } else if (t === ty) {
        const seat = hx > 1.2 || hx < 0.7;
        const v = (seat ? 44 : 30) + 26 * far;
        put(i, v, v, v * 1.08);
      } else {
        const wz = (((hz % 0.547) + 0.547) % 0.547) - 0.2735;
        const win = Math.max(Math.abs(wz) / 0.13, Math.abs(hy - 1.2) / 0.19);
        const base = hy < 0.75 ? 74 : 168 + 34 * Math.max(0, hy - 1.2);
        if (win < 1) put(i, 250, 253, 255);
        else put(i, base, base * 0.98, base * 0.94);
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.mapping = THREE.EquirectangularReflectionMapping;
  return t;
}
