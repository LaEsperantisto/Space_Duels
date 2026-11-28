import * as THREE from 'three';

/**
 * Every texture in Space Duels is drawn at runtime: no image files, no
 * downloads, and the look can be retuned from code. The rng is seeded per
 * texture so a hull looks the same every time you load it.
 */

const cache = new Map<string, THREE.CanvasTexture>();

function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function surface(size: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2d canvas is unavailable');
  return { canvas, ctx };
}

function finish(canvas: HTMLCanvasElement, key: string, colorSpace = THREE.SRGBColorSpace): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = colorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  cache.set(key, texture);
  return texture;
}

function speckle(ctx: CanvasRenderingContext2D, size: number, rand: () => number, count: number, alpha: number): void {
  for (let i = 0; i < count; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = rand() * 2 + 0.4;
    ctx.fillStyle = `rgba(255,255,255,${(rand() * alpha).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

export interface PanelOptions {
  key: string;
  base: string;
  edge: string;
  glyph: string;
  rank: number;
  seed: number;
}

/** A hull-module face: plating, rivets, wear, a rank band and a short glyph. */
export function panelTexture(options: PanelOptions): THREE.CanvasTexture {
  const { key, base, edge, glyph, rank, seed } = options;
  const hit = cache.get(key);
  if (hit) return hit;

  const size = 256;
  const { canvas, ctx } = surface(size);
  const rand = mulberry(seed);

  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);

  const gradient = ctx.createLinearGradient(0, 0, size, size);
  gradient.addColorStop(0, 'rgba(255,255,255,0.12)');
  gradient.addColorStop(0.5, 'rgba(0,0,0,0.05)');
  gradient.addColorStop(1, 'rgba(0,0,0,0.35)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 3;
  for (let i = 1; i < 4; i++) {
    const p = (size / 4) * i + (rand() - 0.5) * 12;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p + (rand() - 0.5) * 20, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p + (rand() - 0.5) * 20);
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  for (let x = 12; x < size; x += 32) {
    for (let y = 12; y < size; y += 32) {
      ctx.beginPath();
      ctx.arc(x + (rand() - 0.5) * 4, y + (rand() - 0.5) * 4, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  speckle(ctx, size, rand, 260, 0.16);

  // rank band along the bottom edge
  ctx.fillStyle = edge;
  ctx.fillRect(0, size - 26, size, 26);
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  for (let i = 0; i < rank; i++) {
    ctx.fillRect(18 + i * 26, size - 20, 14, 14);
  }

  ctx.font = 'bold 96px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillText(glyph, size / 2 + 4, size / 2 + 4);
  ctx.fillStyle = edge;
  ctx.fillText(glyph, size / 2, size / 2);

  return finish(canvas, key);
}

/** Scorched plating for a Flipped card. */
export function debrisTexture(key: string, seed: number): THREE.CanvasTexture {
  const hit = cache.get(key);
  if (hit) return hit;

  const size = 256;
  const { canvas, ctx } = surface(size);
  const rand = mulberry(seed);

  ctx.fillStyle = '#20242b';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 26; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 20 + rand() * 70;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(0,0,0,0.85)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 14; i++) {
    const x = rand() * size;
    const y = rand() * size;
    ctx.strokeStyle = `rgba(255,${120 + Math.floor(rand() * 90)},60,${(0.12 + rand() * 0.25).toFixed(3)})`;
    ctx.lineWidth = 1 + rand() * 3;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rand() - 0.5) * 120, y + (rand() - 0.5) * 120);
    ctx.stroke();
  }
  speckle(ctx, size, rand, 200, 0.1);

  return finish(canvas, key);
}

/** Deck plating for the hull spine between modules. */
export function deckTexture(): THREE.CanvasTexture {
  const key = 'deck';
  const hit = cache.get(key);
  if (hit) return hit;

  const size = 256;
  const { canvas, ctx } = surface(size);
  const rand = mulberry(9182);

  ctx.fillStyle = '#2b3340';
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 2;
  for (let y = 0; y < size; y += 16) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y + (rand() - 0.5) * 6);
    ctx.stroke();
  }
  for (let x = 0; x < size; x += 42) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + (rand() - 0.5) * 8, size);
    ctx.stroke();
  }
  speckle(ctx, size, rand, 420, 0.14);

  const texture = finish(canvas, key);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

/** Soft round dot for the starfield. */
export function starSprite(): THREE.CanvasTexture {
  const key = 'star';
  const hit = cache.get(key);
  if (hit) return hit;

  const size = 64;
  const { canvas, ctx } = surface(size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return finish(canvas, key);
}

/** The void behind the battlefield: dust lanes and a couple of nebulae. */
export function nebulaTexture(): THREE.CanvasTexture {
  const key = 'nebula';
  const hit = cache.get(key);
  if (hit) return hit;

  const size = 1024;
  const { canvas, ctx } = surface(size);
  const rand = mulberry(4477);

  ctx.fillStyle = '#04060d';
  ctx.fillRect(0, 0, size, size);

  const clouds = [
    { x: size * 0.2, y: size * 0.3, r: size * 0.42, c: 'rgba(60,110,190,0.30)' },
    { x: size * 0.75, y: size * 0.65, r: size * 0.5, c: 'rgba(150,70,140,0.22)' },
    { x: size * 0.55, y: size * 0.12, r: size * 0.3, c: 'rgba(40,150,160,0.18)' },
  ];
  for (const cloud of clouds) {
    const g = ctx.createRadialGradient(cloud.x, cloud.y, 0, cloud.x, cloud.y, cloud.r);
    g.addColorStop(0, cloud.c);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }

  for (let i = 0; i < 2200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const a = rand();
    ctx.fillStyle = `rgba(255,255,255,${(a * a * 0.9).toFixed(3)})`;
    const r = a > 0.985 ? 1.9 : a > 0.9 ? 1.1 : 0.6;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const texture = finish(canvas, key);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}
