import type { Actor, BackgroundValue, Layer, Pose, Project } from '../types';
import { alpha, clamp, mix } from './color';
import { drawCharacter, type RigLook } from './rig';
import { drawVillageLocation } from './video/villageRender';
import { sceneAt, type SceneFrameState } from './timeline';

export const STAGE_W = 1280;
export const STAGE_H = 720;
export const STAGE_ASPECT = STAGE_W / STAGE_H;

/* --------------------------- Image cache (browser) -------------------------- */

const imageCache = new Map<string, HTMLImageElement>();
const pendingImages = new Map<string, Promise<HTMLImageElement>>();

export function ensureImage(src: string): Promise<HTMLImageElement> {
  const cached = imageCache.get(src);
  if (cached && cached.complete) return Promise.resolve(cached);
  const pending = pendingImages.get(src);
  if (pending) return pending;
  const img = new Image();
  img.decoding = 'async';
  const promise = new Promise<HTMLImageElement>((resolve, reject) => {
    img.onload = () => {
      imageCache.set(src, img);
      pendingImages.delete(src);
      resolve(img);
    };
    img.onerror = () => {
      pendingImages.delete(src);
      reject(new Error('Could not load image'));
    };
  });
  img.src = src;
  pendingImages.set(src, promise);
  return promise;
}

export function getLoadedImage(src: string): HTMLImageElement | null {
  const img = imageCache.get(src);
  return img && img.complete && img.naturalWidth > 0 ? img : null;
}

export async function preloadLayerImages(layers: Layer[]) {
  await Promise.all(layers.map((l) => ensureImage(l.src).catch(() => null)));
}

/* ------------------------------ Backgrounds -------------------------------- */

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function starField(ctx: CanvasRenderingContext2D, count: number, maxY: number) {
  for (let i = 0; i < count; i++) {
    const x = ((i * 197.3 + 43) % 1280);
    const y = ((i * 83.7 + 17) % maxY);
    const r = 1.2 + ((i * 7) % 5) * 0.45;
    const a = 0.45 + 0.45 * Math.abs(Math.sin(i * 3.1));
    ctx.fillStyle = `rgba(255, 246, 214, ${a})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function cloud(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, 78 * s, 28 * s, 0, 0, Math.PI * 2);
  ctx.ellipse(x - 48 * s, y + 8 * s, 45 * s, 22 * s, 0, 0, Math.PI * 2);
  ctx.ellipse(x + 46 * s, y + 6 * s, 52 * s, 24 * s, 0, 0, Math.PI * 2);
  ctx.ellipse(x + 8 * s, y - 20 * s, 42 * s, 28 * s, 0, 0, Math.PI * 2);
  ctx.fill();
}

function hill(ctx: CanvasRenderingContext2D, color: string, y: number, peaks: [number, number][], bottom = STAGE_H) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, bottom);
  ctx.lineTo(0, y);
  for (const [x, py] of peaks) {
    ctx.quadraticCurveTo(x - 160, py, x, py + 26);
  }
  ctx.lineTo(STAGE_W, y + 20);
  ctx.lineTo(STAGE_W, bottom);
  ctx.closePath();
  ctx.fill();
}

export function drawBackground(ctx: CanvasRenderingContext2D, bg: BackgroundValue, time = 0) {
  if (bg.preset === 'village') {
    ctx.save();
    drawVillageLocation(ctx, bg.locationId || 'tin-house', time);
    ctx.restore();
    return;
  }
  const grad = ctx.createLinearGradient(0, 0, 0, STAGE_H);
  grad.addColorStop(0, bg.color1);
  grad.addColorStop(1, bg.color2);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, STAGE_W, STAGE_H);

  switch (bg.preset) {
    case 'golden': {
      const sun = ctx.createRadialGradient(1000, 190, 20, 1000, 190, 230);
      sun.addColorStop(0, 'rgba(255,248,214,0.75)');
      sun.addColorStop(1, 'rgba(255,248,214,0)');
      ctx.fillStyle = sun;
      ctx.fillRect(740, 0, 540, 470);
      ctx.fillStyle = '#FFF3C4';
      ctx.beginPath();
      ctx.arc(1000, 190, 86, 0, Math.PI * 2);
      ctx.fill();
      cloud(ctx, 260, 150, 1.15, 'rgba(255,244,230,0.55)');
      cloud(ctx, 610, 100, 0.8, 'rgba(255,244,230,0.42)');
      cloud(ctx, 1140, 310, 0.75, 'rgba(255,240,225,0.35)');
      hill(ctx, mix(bg.color2, '#B84F63', 0.55), 470, [[160, 420], [520, 470], [900, 415], [1250, 455]]);
      hill(ctx, mix(bg.color2, '#743758', 0.62), 565, [[-40, 520], [330, 560], [760, 505], [1120, 550], [1340, 520]]);
      // Foreground strip.
      ctx.fillStyle = mix(bg.color2, '#4A2648', 0.72);
      ctx.beginPath();
      ctx.moveTo(0, 642);
      ctx.quadraticCurveTo(360, 610, 700, 640);
      ctx.quadraticCurveTo(1020, 668, 1280, 628);
      ctx.lineTo(1280, 720);
      ctx.lineTo(0, 720);
      ctx.closePath();
      ctx.fill();
      // Stylised birds.
      ctx.strokeStyle = 'rgba(60,35,60,0.45)';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      for (const [bx, by, bs] of [[770, 150, 1], [820, 122, 0.75], [700, 110, 0.65]]) {
        ctx.beginPath();
        ctx.moveTo(bx - 16 * bs, by);
        ctx.quadraticCurveTo(bx - 8 * bs, by - 10 * bs, bx, by);
        ctx.quadraticCurveTo(bx + 8 * bs, by - 10 * bs, bx + 16 * bs, by);
        ctx.stroke();
      }
      break;
    }
    case 'studio': {
      // Soft spotlight and a rounded stage floor.
      const glow = ctx.createRadialGradient(640, 310, 40, 640, 310, 520);
      glow.addColorStop(0, 'rgba(94,230,184,0.20)');
      glow.addColorStop(1, 'rgba(94,230,184,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);
      ctx.strokeStyle = 'rgba(255,255,255,0.055)';
      ctx.lineWidth = 2;
      for (let x = 80; x < STAGE_W; x += 80) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 720); ctx.stroke();
      }
      for (let y = 80; y < 640; y += 80) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(STAGE_W, y); ctx.stroke();
      }
      // Arch.
      ctx.strokeStyle = 'rgba(94,230,184,0.28)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(370, 610);
      ctx.lineTo(370, 360);
      ctx.arc(640, 360, 270, Math.PI, 0);
      ctx.lineTo(910, 610);
      ctx.stroke();
      ctx.fillStyle = 'rgba(94,230,184,0.06)';
      ctx.fill();
      // Floor.
      ctx.fillStyle = '#0B1F29';
      ctx.beginPath();
      ctx.ellipse(640, 760, 900, 210, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(94,230,184,0.3)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(640, 760, 900, 210, 0, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
      // Floating marks.
      ctx.fillStyle = 'rgba(255,209,102,0.8)';
      for (const [sx, sy, ss] of [[170, 150, 1], [1120, 200, 0.7], [1030, 110, 0.45]]) {
        drawStar(ctx, sx, sy, 16 * ss, 7 * ss, 5, -Math.PI / 2);
      }
      ctx.fillStyle = 'rgba(255,122,102,0.5)';
      ctx.beginPath(); ctx.arc(190, 480, 28, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(124,92,255,0.45)';
      ctx.beginPath(); ctx.arc(1090, 430, 42, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'night': {
      starField(ctx, 70, 430);
      const moon = ctx.createRadialGradient(980, 170, 20, 980, 170, 190);
      moon.addColorStop(0, 'rgba(255,241,201,0.4)');
      moon.addColorStop(1, 'rgba(255,241,201,0)');
      ctx.fillStyle = moon;
      ctx.fillRect(760, 0, 440, 380);
      ctx.fillStyle = '#FFF1C9';
      ctx.beginPath();
      ctx.arc(980, 170, 72, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = mix(bg.color1, '#14143A', 0.35);
      ctx.beginPath();
      ctx.arc(1010, 150, 62, 0, Math.PI * 2);
      ctx.fill();
      // Shooting star.
      ctx.strokeStyle = 'rgba(255,241,201,0.55)';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(300, 110); ctx.lineTo(400, 150); ctx.stroke();
      hill(ctx, mix(bg.color1, '#0C0C28', 0.55), 520, [[140, 470], [520, 520], [900, 465], [1240, 505]]);
      hill(ctx, '#0C0C28', 610, [[-30, 570], [380, 608], [760, 555], [1120, 600], [1330, 570]]);
      // Cabin silhouette.
      ctx.fillStyle = '#0A0A22';
      rr(ctx, 1040, 540, 120, 80, 6); ctx.fill();
      ctx.beginPath(); ctx.moveTo(1024, 544); ctx.lineTo(1100, 486); ctx.lineTo(1176, 544); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#FFD166';
      rr(ctx, 1072, 562, 28, 30, 6); ctx.fill();
      break;
    }
    case 'meadow': {
      ctx.fillStyle = '#FFF2AD';
      ctx.beginPath(); ctx.arc(1030, 150, 70, 0, Math.PI * 2); ctx.fill();
      cloud(ctx, 260, 150, 1.15, 'rgba(255,255,255,0.88)');
      cloud(ctx, 650, 105, 0.72, 'rgba(255,255,255,0.7)');
      cloud(ctx, 1140, 300, 0.62, 'rgba(255,255,255,0.6)');
      hill(ctx, mix('#8BE0AE', bg.color2, 0.15), 470, [[120, 410], [470, 470], [860, 402], [1230, 460]]);
      hill(ctx, '#4CC38A', 565, [[-40, 520], [320, 560], [740, 505], [1100, 552], [1340, 520]]);
      ctx.fillStyle = '#2F9E75';
      ctx.beginPath();
      ctx.moveTo(0, 650);
      ctx.quadraticCurveTo(380, 612, 720, 644);
      ctx.quadraticCurveTo(1040, 670, 1280, 632);
      ctx.lineTo(1280, 720); ctx.lineTo(0, 720); ctx.closePath(); ctx.fill();
      // Flowers and tufts.
      const flowers = [[140, 632, '#FFF2AD'], [214, 672, '#FF9FB8'], [318, 636, '#FFFFFF'], [1010, 652, '#FF9FB8'], [1100, 686, '#FFF2AD'], [1180, 642, '#FFFFFF'], [520, 690, '#FF9FB8'], [840, 678, '#FFF2AD']];
      for (const [fx, fy, col] of flowers as [number, number, string][]) {
        ctx.strokeStyle = '#238764'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx, fy + 24); ctx.stroke();
        ctx.fillStyle = col;
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2;
          ctx.beginPath(); ctx.arc(fx + Math.cos(a) * 8, fy + Math.sin(a) * 8, 6, 0, Math.PI * 2); ctx.fill();
        }
        ctx.fillStyle = '#FFB23F'; ctx.beginPath(); ctx.arc(fx, fy, 5, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
    case 'pop': {
      ctx.fillStyle = 'rgba(255,255,255,0.32)';
      ctx.beginPath(); ctx.arc(1040, 170, 150, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#FFE66D';
      ctx.beginPath(); ctx.arc(1040, 170, 104, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#7C5CFF';
      ctx.beginPath(); ctx.arc(180, 200, 84, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#6EE7B7';
      rr(ctx, 70, 460, 120, 120, 34); ctx.fill();
      ctx.save();
      ctx.translate(1090, 470);
      ctx.rotate(0.2);
      ctx.fillStyle = '#FF6B7A';
      rr(ctx, -70, -70, 140, 140, 34); ctx.fill();
      ctx.restore();
      // Sunburst rays from left.
      ctx.save();
      ctx.globalAlpha = 0.22;
      ctx.translate(0, 360);
      for (let i = 0; i < 9; i++) {
        const a = -0.5 + i * 0.16;
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(1600, Math.tan(a) * 1600 - 30); ctx.lineTo(1600, Math.tan(a) * 1600 + 30); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
      // Dots pattern.
      ctx.fillStyle = 'rgba(124,92,255,0.25)';
      for (let yy = 0; yy < 4; yy++) for (let xx = 0; xx < 8; xx++) {
        ctx.beginPath(); ctx.arc(820 + xx * 26, 60 + yy * 26, 4.5, 0, Math.PI * 2); ctx.fill();
      }
      // Squiggle.
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(360, 130);
      for (let i = 1; i < 8; i++) ctx.lineTo(360 + i * 27, 130 + (i % 2 === 0 ? -1 : 1) * 18);
      ctx.stroke();
      // Floor.
      ctx.fillStyle = 'rgba(255,255,255,0.3)';
      ctx.beginPath(); ctx.ellipse(640, 760, 860, 180, 0, 0, Math.PI * 2); ctx.fill();
      break;
    }
  }

  // Soft vignette for depth.
  const vig = ctx.createRadialGradient(640, 360, 260, 640, 360, 780);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(12,10,25,0.24)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, STAGE_W, STAGE_H);
}

function drawStar(ctx: CanvasRenderingContext2D, cx: number, cy: number, outer: number, inner: number, points: number, angle: number) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = angle + (i * Math.PI) / points;
    if (i === 0) ctx.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    else ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
}

/* --------------------------------- Layers ---------------------------------- */

export function drawLayer(ctx: CanvasRenderingContext2D, layer: Layer) {
  const img = getLoadedImage(layer.src);
  if (!img) return;
  ctx.save();
  ctx.globalAlpha = clamp(layer.opacity, 0, 1);
  ctx.translate(layer.x, layer.y);
  ctx.rotate((layer.rotation * Math.PI) / 180);
  ctx.drawImage(img, -layer.width / 2, -layer.height / 2, layer.width, layer.height);
  ctx.restore();
}

export function actorBounds(pose: Pose, actor: Actor) {
  // Generous click box: 330 px wide, from the feet up.
  const w = 300 * pose.scale;
  const h = 600 * pose.scale;
  return {
    x: pose.x - w / 2,
    y: pose.y - h,
    w,
    h,
    actor,
  };
}

export function propBounds(layer: Layer) {
  const rad = (layer.rotation * Math.PI) / 180;
  const w = Math.abs(Math.cos(rad)) * layer.width + Math.abs(Math.sin(rad)) * layer.height;
  const h = Math.abs(Math.sin(rad)) * layer.width + Math.abs(Math.cos(rad)) * layer.height;
  return { x: layer.x - w / 2, y: layer.y - h / 2, w, h };
}

export interface GhostFrame {
  pose: Pose;
  look: RigLook;
}

export interface RenderOptions {
  width?: number;
  height?: number;
  /** Scene time in seconds, used by animated village backgrounds. */
  time?: number;
  ghostPrev?: GhostFrame;
  ghostNext?: GhostFrame;
  selectedActor?: boolean;
  selectedLayerId?: string | null;
  selectedLayerType?: 'front' | 'back' | null;
}

export function renderScene(
  ctx: CanvasRenderingContext2D,
  state: SceneFrameState,
  layers: Layer[],
  options: RenderOptions = {},
) {
  const outW = options.width ?? STAGE_W;
  const outH = options.height ?? STAGE_H;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, outW, outH);
  ctx.scale(outW / STAGE_W, outH / STAGE_H);

  drawBackground(ctx, state.background, options.time ?? 0);

  for (const layer of layers) if (layer.type === 'back') drawLayer(ctx, layer);

  const drawPosed = (pose: Pose, look: RigLook, opts: Parameters<typeof drawCharacter>[3] = {}) => {
    ctx.save();
    ctx.translate(pose.x, pose.y);
    ctx.rotate((pose.rotation * Math.PI) / 180);
    ctx.scale(pose.scale, pose.scale);
    drawCharacter(ctx, state.actor, look, opts);
    ctx.restore();
  };

  if (options.ghostPrev) {
    const g = options.ghostPrev;
    ctx.save();
    ctx.globalAlpha = 0.28;
    drawPosed(g.pose, g.look, { shadow: false, ghostTint: '#FF7A66' });
    ctx.restore();
  }
  if (options.ghostNext) {
    const g = options.ghostNext;
    ctx.save();
    ctx.globalAlpha = 0.22;
    drawPosed(g.pose, g.look, { shadow: false, ghostTint: '#5EA8FF' });
    ctx.restore();
  }

  // Character.
  drawPosed(state.pose, { expression: state.expression, jaw: state.jaw, mouth: state.mouth });

  for (const layer of layers) if (layer.type === 'front') drawLayer(ctx, layer);

  // Editor selection overlays (never used for export).
  ctx.setLineDash([10, 8]);
  ctx.lineWidth = 3;
  if (options.selectedActor) {
    const b = actorBounds(state.pose, state.actor);
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.strokeRect(b.x, b.y, b.w, b.h);
    ctx.setLineDash([]);
    ctx.fillStyle = '#FFFFFF';
    for (const [hx, hy] of [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]]) {
      ctx.beginPath(); ctx.arc(hx, hy, 7, 0, Math.PI * 2); ctx.fill();
    }
  }
  if (options.selectedLayerId) {
    const layer = layers.find((l) => l.id === options.selectedLayerId);
    if (layer) {
      const b = propBounds(layer);
      ctx.strokeStyle = '#FFFFFF';
      ctx.strokeRect(b.x, b.y, b.w, b.h);
      ctx.setLineDash([]);
      ctx.fillStyle = '#FF7A66';
      for (const [hx, hy] of [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]]) {
        ctx.beginPath(); ctx.arc(hx, hy, 8, 0, Math.PI * 2); ctx.fill();
        ctx.lineWidth = 3; ctx.strokeStyle = '#FFFFFF'; ctx.stroke();
      }
    }
  }

  ctx.restore();
}

export function actorStateAt(project: Project, time: number): SceneFrameState {
  return sceneAt(project, time);
}

export function boundsHit(b: { x: number; y: number; w: number; h: number }, x: number, y: number) {
  return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
}

export { alpha };
