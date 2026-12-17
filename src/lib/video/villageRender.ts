// Stage 3 canvas renderer: flat-colour Bangladeshi village locations + full-body resident
// rig with actions, pose blending, expressions, mouth shapes, Bangla subtitles and title card.
import type { PlanScene, Resident, VillageLocation } from '../world/types';
import { VILLAGE_LOCATIONS } from '../villageStyle';
import { clamp, mix, shade } from '../color';
import { correctBengali, correctTitle } from '../spell';
import type { VowelShape } from './voice';
import { lipAt } from './voice';

export const VW = 1280;
export const VH = 720;
const OUT = '#2A1F2D';
export const BN_FONT = '"Noto Sans Bengali", "Hind Siliguri", "SolaimanLipi", "Noto Sans", sans-serif';
export const BN_FONT_STACK = BN_FONT;

let fontPromise: Promise<void> | null = null;

/** Load the Bengali font for canvas text once. Falls back silently if offline. */
export function ensureBengaliFont(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return Promise.resolve();
  if (fontPromise) return fontPromise;
  fontPromise = (async () => {
    try {
      await Promise.race([
        Promise.all([
          document.fonts.load('600 32px "Noto Sans Bengali"', 'বাংলা গ্রামের গল্প'),
          document.fonts.load('700 56px "Noto Sans Bengali"', 'বাংলা গ্রামের গল্প'),
          document.fonts.load('500 24px "Noto Sans Bengali"', 'বাংলা গ্রামের গল্প'),
        ]),
        new Promise((resolve) => setTimeout(resolve, 2500)),
      ]);
    } catch {
      /* offline: system fallback */
    }
  })();
  return fontPromise;
}

/* --------------------------------- Helpers --------------------------------- */

function ink(ctx: CanvasRenderingContext2D, lw = 5, color = OUT) {
  ctx.lineWidth = lw;
  ctx.strokeStyle = color;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
}

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
}

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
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

function drawTree(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, t: number, dark = '#2F7D4F', light = '#4EA866') {
  const sway = Math.sin(t * 0.9 + x * 0.02) * 2.5 * s;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  // Trunk.
  ctx.fillStyle = '#7A4B32';
  rr(ctx, -11, -74, 22, 86, 8);
  ctx.fill();
  ink(ctx, 4.5);
  // Roots.
  ctx.beginPath();
  ctx.moveTo(-11, 10); ctx.lineTo(-24, 16); ctx.moveTo(11, 10); ctx.lineTo(24, 16);
  ink(ctx, 5);
  // Canopy clusters.
  const blobs: [number, number, number, string][] = [
    [-38 + sway, -92, 40, dark], [36 + sway, -96, 42, dark], [0 + sway, -128, 50, light],
    [-20 + sway, -82, 34, light], [26 + sway, -76, 32, dark], [2 + sway, -162, 34, light],
  ];
  for (const [bx, by, br, col] of blobs) {
    circle(ctx, bx, by, br);
    ctx.fillStyle = col;
    ctx.fill();
    ink(ctx, 4.5);
  }
  // Mango dots.
  ctx.fillStyle = '#F6C453';
  for (const [mx, my] of [[-22, -110], [18, -100], [40, -126], [-42, -82], [2, -140]]) {
    circle(ctx, mx + sway, my, 5);
    ctx.fill();
    ink(ctx, 2.2, OUT);
  }
  ctx.restore();
}

function drawBamboo(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, t: number, count = 3) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  for (let i = 0; i < count; i++) {
    const bx = i * 14 - (count * 14) / 2;
    const sway = Math.sin(t * 1.1 + i * 1.3) * 6;
    ctx.beginPath();
    ctx.moveTo(bx, 0);
    ctx.quadraticCurveTo(bx + sway * 0.4, -100, bx + sway, -195 - i * 12);
    ctx.strokeStyle = OUT;
    ctx.lineWidth = 12;
    ctx.stroke();
    ctx.strokeStyle = i % 2 ? '#6FAF4A' : '#7FBF55';
    ctx.lineWidth = 7;
    ctx.stroke();
    for (let k = 1; k <= 4; k++) {
      const py = -k * 40;
      const px = bx + sway * (k / 5);
      ctx.strokeStyle = OUT; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(px - 6, py); ctx.lineTo(px + 6, py); ctx.stroke();
      // Leaves.
      const dir = k % 2 ? 1 : -1;
      for (const l of [0, 1]) {
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(dir * (0.5 + l * 0.5) + sway * 0.01);
        ctx.beginPath();
        ctx.ellipse(dir * 26, -4, 28, 7, 0, 0, Math.PI * 2);
        ctx.fillStyle = '#4E9A45';
        ctx.fill();
        ink(ctx, 2.6);
        ctx.restore();
      }
    }
  }
  ctx.restore();
}

function drawBanana(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, t: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.strokeStyle = '#4F8F3D';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(6, -58, 0, -104);
  ctx.stroke();
  ink(ctx, 14);
  ctx.strokeStyle = '#5DA447';
  ctx.lineWidth = 8;
  ctx.stroke();
  for (let i = 0; i < 5; i++) {
    const a = -1.35 + i * 0.55 + Math.sin(t * 1.2 + i) * 0.05;
    ctx.save();
    ctx.translate(0, -104);
    ctx.rotate(a);
    ctx.beginPath();
    ctx.ellipse(0, -38, 17, 42, 0, 0, Math.PI * 2);
    ctx.fillStyle = i % 2 ? '#4FA34B' : '#67B85B';
    ctx.fill();
    ink(ctx, 4);
    ctx.strokeStyle = '#2F7D4F';
    ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(0, -4); ctx.lineTo(0, -66); ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

function drawChicken(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, t: number) {
  const peck = Math.max(0, Math.sin(t * 2.6 + x)) * 0.35;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.strokeStyle = '#F4E8D0'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-8, 2); ctx.lineTo(-10, 10); ctx.moveTo(6, 2); ctx.lineTo(8, 10); ctx.stroke();
  circle(ctx, 0, -8, 14); ctx.fillStyle = '#FFF6E6'; ctx.fill(); ink(ctx, 3.5);
  circle(ctx, 12, -18, 8); ctx.fillStyle = '#FFF6E6'; ctx.fill(); ink(ctx, 3.5);
  ctx.fillStyle = '#E2574C'; ctx.beginPath(); ctx.moveTo(9, -26); ctx.lineTo(12, -34); ctx.lineTo(16, -26); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#F2A23B'; ctx.beginPath(); ctx.moveTo(19, -19); ctx.lineTo(27, -16); ctx.lineTo(19, -14); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#2A1F2D'; circle(ctx, 14, -19, 1.6); ctx.fill();
  ctx.restore();
  void peck;
}

function drawDuck(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, t: number) {
  const bob = Math.sin(t * 1.8 + x) * 2.5;
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.scale(s, s);
  // Ripple.
  ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(0, 9, 34, 7, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(0, -6, 24, 12, 0, 0, Math.PI * 2); ctx.fillStyle = '#FFFFFF'; ctx.fill(); ink(ctx, 3.5);
  circle(ctx, 18, -18, 10); ctx.fillStyle = '#FFFFFF'; ctx.fill(); ink(ctx, 3.5);
  ctx.fillStyle = '#F2A23B'; rr(ctx, 26, -19, 12, 5, 2); ctx.fill(); ink(ctx, 2.4);
  ctx.fillStyle = '#2A1F2D'; circle(ctx, 20, -20, 1.8); ctx.fill();
  ctx.beginPath(); ctx.ellipse(-4, -7, 11, 6, -0.3, 0, Math.PI * 2); ctx.fillStyle = '#EFE7D8'; ctx.fill(); ink(ctx, 2.4);
  ctx.restore();
}

function drawPot(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color = '#C96A4B') {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.beginPath();
  ctx.moveTo(-20, 0);
  ctx.bezierCurveTo(-28, -22, -18, -42, -11, -44);
  ctx.lineTo(11, -44);
  ctx.bezierCurveTo(18, -42, 28, -22, 20, 0);
  ctx.closePath();
  ctx.fillStyle = color; ctx.fill(); ink(ctx, 4);
  rr(ctx, -13, -50, 26, 9, 4); ctx.fillStyle = shade(color, -0.15); ctx.fill(); ink(ctx, 4);
  ctx.beginPath(); ctx.ellipse(-9, -28, 4, 10, 0.2, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,255,0.24)'; ctx.fill();
  ctx.restore();
}

function drawGrass(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, col = '#3F9A5A') {
  ctx.strokeStyle = col;
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y); ctx.quadraticCurveTo(x - 6 * s, y - 10 * s, x - 6 * s, y - 18 * s);
  ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 2 * s, y - 12 * s, x + 2 * s, y - 22 * s);
  ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 8 * s, y - 10 * s, x + 10 * s, y - 16 * s);
  ctx.stroke();
}

/* ------------------------------- Locations -------------------------------- */

function drawLocation(ctx: CanvasRenderingContext2D, loc: VillageLocation, t: number) {
  const [sky, ground, accent] = loc.palette;
  const skyGrad = ctx.createLinearGradient(0, 0, 0, 500);
  skyGrad.addColorStop(0, shade(sky, 0.08));
  skyGrad.addColorStop(1, mix(sky, '#FFF6E4', 0.35));
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, VW, VH);

  // Sun + clouds (shared warm daylight).
  const sunG = ctx.createRadialGradient(1080, 120, 20, 1080, 120, 190);
  sunG.addColorStop(0, 'rgba(255,250,214,0.75)');
  sunG.addColorStop(1, 'rgba(255,250,214,0)');
  ctx.fillStyle = sunG;
  ctx.fillRect(880, 0, 400, 320);
  circle(ctx, 1080, 120, 48); ctx.fillStyle = '#FFF3C4'; ctx.fill();
  ink(ctx, 4, 'rgba(255,255,255,0.5)');
  const drift = (t * 7) % 1500;
  cloud(ctx, 190 + drift * 0.35, 100, 1.0, 'rgba(255,255,255,0.82)');
  cloud(ctx, 640 + drift * 0.22, 76, 0.72, 'rgba(255,255,255,0.66)');
  cloud(ctx, 1010 + drift * 0.18, 220, 0.55, 'rgba(255,255,255,0.5)');

  // Distant tree line.
  ctx.fillStyle = mix(ground, '#2F7D4F', 0.45);
  ctx.beginPath();
  ctx.moveTo(0, 470);
  for (let i = 0; i < 10; i++) {
    const x = i * 145 - 20;
    ctx.quadraticCurveTo(x + 72, 410 - (i % 3) * 18, x + 145, 460);
  }
  ctx.lineTo(VW, 520); ctx.lineTo(0, 520); ctx.closePath(); ctx.fill();

  const groundY = 500;

  switch (loc.id) {
    case 'tin-house': {
      ctx.fillStyle = ground; ctx.fillRect(0, groundY, VW, VH - groundY);
      ctx.fillStyle = mix(ground, '#E8D3A8', 0.35); // courtyard
      ctx.beginPath(); ctx.ellipse(560, 640, 520, 92, 0, 0, Math.PI * 2); ctx.fill();
      drawTree(ctx, 1130, 600, 1.55, t);
      // House body.
      ctx.fillStyle = '#F6E3C2';
      rr(ctx, 270, 380, 440, 200, 6); ctx.fill(); ink(ctx, 6);
      // Tin roof (corrugated red).
      ctx.fillStyle = accent;
      ctx.beginPath(); ctx.moveTo(230, 392); ctx.lineTo(365, 280); ctx.lineTo(615, 280); ctx.lineTo(750, 392); ctx.closePath(); ctx.fill(); ink(ctx, 6);
      ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.lineWidth = 4;
      for (let i = 0; i < 9; i++) {
        const x = 262 + i * 56;
        ctx.beginPath(); ctx.moveTo(x, 386); ctx.lineTo(x + 30, 292); ctx.stroke();
      }
      // Door, windows.
      ctx.fillStyle = '#7A4B32'; rr(ctx, 452, 460, 84, 122, 6); ctx.fill(); ink(ctx, 5);
      ctx.fillStyle = '#F4D06F'; circle(ctx, 522, 524, 5); ctx.fill(); ink(ctx, 2.4);
      for (const wx of [318, 606]) {
        ctx.fillStyle = '#BFE8FF'; rr(ctx, wx, 446, 78, 66, 6); ctx.fill(); ink(ctx, 5);
        ctx.beginPath(); ctx.moveTo(wx + 39, 446); ctx.lineTo(wx + 39, 512); ctx.moveTo(wx, 479); ctx.lineTo(wx + 78, 479); ink(ctx, 4);
      }
      // Veranda posts + steps.
      ctx.fillStyle = '#E8D3A8'; rr(ctx, 420, 578, 148, 16, 4); ctx.fill(); ink(ctx, 4.5);
      // Clay pots and chickens.
      drawPot(ctx, 780, 596, 1.1);
      drawPot(ctx, 826, 598, 0.85, '#B9543E');
      drawChicken(ctx, 860, 640, 1.15, t);
      drawChicken(ctx, 912, 664, 0.95, t + 1.3);
      drawGrass(ctx, 80, 690, 1.2); drawGrass(ctx, 122, 704, 1.0); drawGrass(ctx, 1210, 690, 1.2);
      break;
    }
    case 'mud-house': {
      ctx.fillStyle = ground; ctx.fillRect(0, groundY, VW, VH - groundY);
      ctx.fillStyle = mix(ground, '#EAD3AE', 0.3);
      ctx.beginPath(); ctx.ellipse(600, 650, 560, 86, 0, 0, Math.PI * 2); ctx.fill();
      drawBanana(ctx, 1090, 610, 1.5, t);
      drawTree(ctx, 150, 590, 1.25, t);
      // Clay walls.
      ctx.fillStyle = '#DBA36C'; rr(ctx, 290, 390, 430, 190, 8); ctx.fill(); ink(ctx, 6);
      // Texture strokes.
      ctx.strokeStyle = 'rgba(122,75,50,0.28)'; ctx.lineWidth = 3;
      for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.moveTo(320 + i * 65, 420 + (i % 2) * 60); ctx.lineTo(352 + i * 65, 428 + (i % 2) * 60); ctx.stroke(); }
      // Thatched roof.
      ctx.fillStyle = '#C9A15C';
      ctx.beginPath(); ctx.moveTo(240, 404); ctx.lineTo(410, 270); ctx.lineTo(600, 270); ctx.lineTo(770, 404); ctx.closePath(); ctx.fill(); ink(ctx, 6);
      ctx.strokeStyle = '#8B5E3C'; ctx.lineWidth = 3.5;
      for (let i = 0; i < 12; i++) { const x = 276 + i * 42; ctx.beginPath(); ctx.moveTo(x, 396); ctx.lineTo(480 + (i - 6) * 15, 280); ctx.stroke(); }
      // Door + windows.
      ctx.fillStyle = '#7A3F2C'; rr(ctx, 468, 470, 80, 110, 6); ctx.fill(); ink(ctx, 5);
      ctx.beginPath(); ctx.moveTo(508, 470); ctx.lineTo(508, 580); ink(ctx, 3.5);
      ctx.fillStyle = '#FFE3B8'; rr(ctx, 340, 452, 64, 56, 6); ctx.fill(); ink(ctx, 5);
      rr(ctx, 612, 452, 64, 56, 6); ctx.fill(); ink(ctx, 5);
      drawPot(ctx, 800, 600, 1.0, '#C96A4B');
      drawPot(ctx, 770, 612, 0.8, '#8B5E3C');
      drawChicken(ctx, 240, 660, 1.0, t + 0.6);
      drawGrass(ctx, 100, 700, 1.1); drawGrass(ctx, 1160, 700, 1.1);
      break;
    }
    case 'tube-well': {
      ctx.fillStyle = ground; ctx.fillRect(0, groundY, VW, VH - groundY);
      ctx.fillStyle = mix(ground, '#EAD3AE', 0.4);
      ctx.beginPath(); ctx.ellipse(640, 640, 620, 100, 0, 0, Math.PI * 2); ctx.fill();
      // Brick platform.
      ctx.fillStyle = '#CD6B4D'; rr(ctx, 470, 588, 340, 46, 12); ctx.fill(); ink(ctx, 6);
      ctx.strokeStyle = 'rgba(42,31,45,0.25)'; ctx.lineWidth = 2.5;
      for (let i = 0; i < 7; i++) { ctx.beginPath(); ctx.moveTo(492 + i * 46, 592); ctx.lineTo(488 + i * 46, 630); ctx.stroke(); }
      // Pump.
      ctx.fillStyle = '#3F7FBE'; rr(ctx, 622, 360, 30, 230, 10); ctx.fill(); ink(ctx, 6);
      rr(ctx, 606, 560, 62, 34, 8); ctx.fillStyle = '#2F6AA5'; ctx.fill(); ink(ctx, 6);
      // Handle (moves with time).
      const hsw = Math.sin(t * 2.2) * 0.12;
      ctx.save();
      ctx.translate(637, 392);
      ctx.rotate(hsw);
      ctx.fillStyle = '#C96A4B'; rr(ctx, -96, -9, 190, 18, 9); ctx.fill(); ink(ctx, 5.5);
      circle(ctx, -96, 0, 12); ctx.fillStyle = '#E2574C'; ctx.fill(); ink(ctx, 5);
      ctx.restore();
      // Spout + falling water.
      rr(ctx, 652, 430, 56, 20, 8); ctx.fillStyle = '#3F7FBE'; ctx.fill(); ink(ctx, 5);
      ctx.fillStyle = 'rgba(107,183,255,0.85)';
      for (let i = 0; i < 4; i++) {
        const ph = (t * 1.8 + i * 0.25) % 1;
        circle(ctx, 696, 456 + ph * 118, 5);
        ctx.fill();
      }
      drawPot(ctx, 860, 640, 1.35);
      drawPot(ctx, 918, 660, 1.0, '#B9543E');
      drawPot(ctx, 400, 668, 1.15, '#A85A3F');
      drawTree(ctx, 140, 600, 1.35, t);
      drawBamboo(ctx, 1120, 610, 1.25, t, 3);
      drawGrass(ctx, 220, 700, 1.2); drawGrass(ctx, 1080, 704, 1.2);
      break;
    }
    case 'pond': {
      ctx.fillStyle = ground; ctx.fillRect(0, groundY, VW, VH - groundY);
      // Bank grass.
      ctx.fillStyle = mix(ground, '#3F9A5A', 0.35);
      ctx.fillRect(0, groundY, VW, 46);
      // Pond water.
      ctx.fillStyle = accent;
      ctx.beginPath(); ctx.ellipse(640, 618, 560, 116, 0, 0, Math.PI * 2); ctx.fill(); ink(ctx, 6);
      ctx.fillStyle = mix(accent, '#BFEFFF', 0.35);
      ctx.beginPath(); ctx.ellipse(600, 596, 420, 72, 0, 0, Math.PI * 2); ctx.fill();
      // Shimmer lines.
      ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 4;
      for (let i = 0; i < 6; i++) {
        const x = 250 + i * 150 + Math.sin(t * 1.2 + i) * 24;
        const y = 590 + (i % 3) * 34 + Math.cos(t * 0.9 + i) * 4;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 26, y - 7, x + 54, y); ctx.stroke();
      }
      // Ghat steps (brick).
      ctx.fillStyle = '#CD6B4D';
      for (let i = 0; i < 4; i++) { rr(ctx, 120 + i * 26, 560 + i * 22, 250 - i * 20, 22, 5); ctx.fill(); ink(ctx, 5); }
      // Lily pads.
      for (const [px, py] of [[780, 630], [860, 656], [940, 618]]) {
        ctx.beginPath(); ctx.ellipse(px, py, 34, 13, 0, 0, Math.PI * 2); ctx.fillStyle = '#4FA34B'; ctx.fill(); ink(ctx, 4);
        ctx.fillStyle = '#FF9FB8'; circle(ctx, px + 8, py - 4, 8); ctx.fill(); ink(ctx, 2.6);
      }
      drawDuck(ctx, 700, 600, 1.05, t);
      drawDuck(ctx, 790, 570, 0.85, t + 1.2);
      drawBanana(ctx, 1150, 570, 1.35, t);
      drawTree(ctx, 210, 520, 1.15, t);
      drawBamboo(ctx, 60, 580, 1.2, t, 3);
      drawGrass(ctx, 1010, 590, 1.1); drawGrass(ctx, 1120, 650, 1.1);
      break;
    }
    case 'paddy-field': {
      ctx.fillStyle = ground; ctx.fillRect(0, 450, VW, VH - 450);
      // Layers of fields.
      const bands: [number, string][] = [[470, mix(ground, '#C9E67A', 0.3)], [530, ground], [600, mix(ground, '#4FA34B', 0.28)], [668, mix(ground, '#3F9A5A', 0.35)]];
      for (const [by, col] of bands) {
        ctx.fillStyle = col;
        ctx.beginPath(); ctx.moveTo(0, by + 14); ctx.quadraticCurveTo(340, by - 12, 660, by + 8); ctx.quadraticCurveTo(980, by + 26, VW, by - 4); ctx.lineTo(VW, VH); ctx.lineTo(0, VH); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(42,31,45,0.25)'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(0, by + 14); ctx.quadraticCurveTo(340, by - 12, 660, by + 8); ctx.quadraticCurveTo(980, by + 26, VW, by - 4); ctx.stroke();
      }
      // Mud path.
      ctx.fillStyle = '#E4C58D';
      ctx.beginPath(); ctx.moveTo(740, 720); ctx.quadraticCurveTo(700, 560, 660, 470); ctx.lineTo(700, 470); ctx.quadraticCurveTo(760, 560, 840, 720); ctx.closePath(); ctx.fill(); ink(ctx, 4.5);
      // Paddy tufts.
      for (let i = 0; i < 46; i++) {
        const x = (i * 137 + 60) % VW;
        const row = i % 4;
        const y = 520 + row * 46 + ((i * 7) % 14);
        if (x > 650 && x < 860 && y > 520) continue;
        const s = 0.7 + row * 0.16;
        const sway = Math.sin(t * 1.6 + i) * 4;
        ctx.strokeStyle = i % 3 ? '#2F8F45' : '#3FA34D'; ctx.lineWidth = 4 * s; ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x, y); ctx.quadraticCurveTo(x + sway, y - 16 * s, x + sway - 5, y - 32 * s);
        ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 4 + sway, y - 14 * s, x + 8 + sway, y - 28 * s);
        ctx.stroke();
        ctx.fillStyle = '#F2C94C'; circle(ctx, x + 8 + sway, y - 28 * s, 2.6 * s); ctx.fill();
      }
      // Scarecrow.
      ctx.save(); ctx.translate(980, 590); ctx.scale(1.1, 1.1);
      ctx.strokeStyle = '#7A4B32'; ctx.lineWidth = 9; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -120); ctx.moveTo(-46, -84); ctx.lineTo(46, -84); ctx.stroke();
      ctx.fillStyle = '#E2574C'; rr(ctx, -22, -110, 44, 54, 8); ctx.fill(); ink(ctx, 4.5);
      circle(ctx, 0, -126, 22); ctx.fillStyle = '#F2D6A2'; ctx.fill(); ink(ctx, 4.5);
      ctx.fillStyle = '#F4D06F'; ctx.beginPath(); ctx.moveTo(-34, -140); ctx.lineTo(0, -166); ctx.lineTo(34, -140); ctx.closePath(); ctx.fill(); ink(ctx, 4.5);
      ctx.fillStyle = '#2A1F2D'; circle(ctx, -7, -126, 3); ctx.fill(); circle(ctx, 7, -126, 3); ctx.fill();
      ctx.restore();
      // Distant farmers.
      drawTree(ctx, 120, 520, 1.1, t);
      drawTree(ctx, 1180, 520, 1.2, t);
      break;
    }
    case 'bazaar': {
      ctx.fillStyle = ground; ctx.fillRect(0, groundY, VW, VH - groundY);
      ctx.fillStyle = mix(ground, '#EAD3AE', 0.35);
      ctx.beginPath(); ctx.ellipse(640, 672, 600, 72, 0, 0, Math.PI * 2); ctx.fill();
      // Back sheds.
      for (const [sx, col] of [[70, accent], [880, '#B9543E']] as [number, string][]) {
        ctx.fillStyle = '#E9D7B8'; rr(ctx, sx, 400, 330, 150, 6); ctx.fill(); ink(ctx, 5.5);
        ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(sx - 22, 408); ctx.lineTo(sx + 34, 350); ctx.lineTo(sx + 296, 350); ctx.lineTo(sx + 352, 408); ctx.closePath(); ctx.fill(); ink(ctx, 5.5);
        for (let k = 0; k < 3; k++) { ctx.fillStyle = k % 2 ? '#6B4A3A' : '#8A5A44'; rr(ctx, sx + 30 + k * 96, 440, 70, 100, 5); ctx.fill(); ink(ctx, 4.5); }
      }
      // Front stalls with striped awnings.
      const stalls: [number, string, string][] = [[210, '#E2574C', '#FFF3DC'], [520, '#2F8F5B', '#FFF3DC'], [830, '#3C6FD8', '#FFF3DC']];
      stalls.forEach(([sx, c1, c2], i) => {
        // Table.
        ctx.fillStyle = '#8A5A44'; rr(ctx, sx, 520, 250, 34, 6); ctx.fill(); ink(ctx, 5.5);
        ctx.fillStyle = '#6B4A3A'; rr(ctx, sx + 16, 554, 18, 90, 4); ctx.fill(); ink(ctx, 4.5);
        rr(ctx, sx + 216, 554, 18, 90, 4); ctx.fill(); ink(ctx, 4.5);
        // Posts.
        ctx.fillStyle = '#7A4B32'; rr(ctx, sx + 6, 350, 12, 172, 4); ctx.fill(); ink(ctx, 4); rr(ctx, sx + 232, 350, 12, 172, 4); ctx.fill(); ink(ctx, 4);
        // Awning.
        const stripe = 26;
        for (let k = 0; k < 10; k++) {
          ctx.fillStyle = k % 2 ? c2 : c1;
          ctx.beginPath();
          ctx.moveTo(sx - 14 + k * stripe, 372);
          ctx.lineTo(sx - 14 + (k + 1) * stripe, 372);
          ctx.lineTo(sx - 8 + (k + 1) * stripe, 318 + (k % 2 ? 4 : 0));
          ctx.lineTo(sx - 8 + k * stripe, 318);
          ctx.closePath(); ctx.fill(); ink(ctx, 3.5);
          ctx.beginPath(); ctx.arc(sx - 1 + k * stripe + stripe / 2, 374, stripe / 2, 0, Math.PI); ctx.fillStyle = k % 2 ? c2 : c1; ctx.fill(); ink(ctx, 3.5);
        }
        // Produce baskets.
        for (let k = 0; k < 3; k++) {
          const bx = sx + 44 + k * 66;
          ctx.fillStyle = '#C99A5B'; ctx.beginPath(); ctx.ellipse(bx, 516, 28, 16, 0, 0, Math.PI * 2); ctx.fill(); ink(ctx, 4);
          for (let m = 0; m < 5; m++) {
            const cols = i === 0 ? ['#E2574C', '#F2A23B', '#4FA34B'] : i === 1 ? ['#7CCB58', '#F2C94C', '#E2574C'] : ['#FF9FB8', '#FFD166', '#A78BFA'];
            circle(ctx, bx - 16 + m * 8, 506 + (m % 2) * 3, 7); ctx.fillStyle = cols[m % 3]; ctx.fill(); ink(ctx, 2.6);
          }
        }
      });
      // Hanging lanterns / cloth.
      for (let i = 0; i < 7; i++) {
        const x = 100 + i * 170;
        ctx.strokeStyle = OUT; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, 140 + (i % 2) * 16); ctx.lineTo(x, 190 + (i % 2) * 16); ctx.stroke();
        ctx.fillStyle = ['#E2574C', '#F2C94C', '#4FA34B', '#3C6FD8'][i % 4];
        rr(ctx, x - 16, 190 + (i % 2) * 16, 32, 40, 10); ctx.fill(); ink(ctx, 4);
      }
      drawTree(ctx, 1230, 640, 1.05, t);
      break;
    }
    case 'tea-stall': {
      ctx.fillStyle = ground; ctx.fillRect(0, groundY, VW, VH - groundY);
      ctx.fillStyle = mix(ground, '#EAD3AE', 0.35);
      ctx.beginPath(); ctx.ellipse(640, 666, 580, 82, 0, 0, Math.PI * 2); ctx.fill();
      // Stall counter + back wall.
      ctx.fillStyle = '#EAD7B6'; rr(ctx, 300, 400, 560, 150, 6); ctx.fill(); ink(ctx, 6);
      ctx.fillStyle = '#8A5A44'; rr(ctx, 310, 540, 540, 150, 8); ctx.fill(); ink(ctx, 6);
      // Counter top.
      ctx.fillStyle = '#B97A4E'; rr(ctx, 286, 532, 588, 26, 8); ctx.fill(); ink(ctx, 5.5);
      // Shelf with jars.
      ctx.fillStyle = '#7A4B32'; rr(ctx, 380, 442, 400, 10, 4); ctx.fill(); ink(ctx, 3.5);
      for (let i = 0; i < 5; i++) {
        const jx = 404 + i * 76;
        ctx.fillStyle = ['#F2C94C', '#E2574C', '#7CCB58', '#F2A23B', '#A78BFA'][i];
        rr(ctx, jx, 466, 46, 62, 10); ctx.fill(); ink(ctx, 4);
        ctx.fillStyle = '#FFF3DC'; rr(ctx, jx + 6, 456, 34, 14, 5); ctx.fill(); ink(ctx, 3.5);
      }
      // Kettle + steam on the counter.
      ctx.fillStyle = '#5B8FB9'; rr(ctx, 336, 486, 70, 46, 16); ctx.fill(); ink(ctx, 5);
      ctx.beginPath(); ctx.moveTo(400, 500); ctx.quadraticCurveTo(426, 496, 424, 516); ctx.strokeStyle = OUT; ctx.lineWidth = 10; ctx.stroke(); ctx.strokeStyle = '#5B8FB9'; ctx.lineWidth = 5; ctx.stroke();
      ctx.beginPath(); ctx.arc(370, 486, 24, Math.PI, 0); ink(ctx, 6);
      for (let i = 0; i < 4; i++) {
        const ph = (t * 0.5 + i * 0.25) % 1;
        ctx.fillStyle = `rgba(255,255,255,${0.5 * (1 - ph)})`;
        circle(ctx, 380 + Math.sin(ph * 7 + i) * 10, 466 - ph * 74, 7 + ph * 9);
        ctx.fill();
      }
      // Glasses row.
      for (let i = 0; i < 5; i++) {
        const gx = 600 + i * 40;
        ctx.fillStyle = 'rgba(255,255,255,0.8)'; rr(ctx, gx, 494, 24, 38, 5); ctx.fill(); ink(ctx, 3.8);
        ctx.fillStyle = '#C97B4A'; rr(ctx, gx + 4, 512, 16, 17, 3); ctx.fill();
      }
      // Tin canopy on posts.
      ctx.fillStyle = '#7A4B32'; rr(ctx, 250, 250, 18, 330, 6); ctx.fill(); ink(ctx, 5.5); rr(ctx, 892, 250, 18, 330, 6); ctx.fill(); ink(ctx, 5.5);
      ctx.fillStyle = accent;
      ctx.beginPath(); ctx.moveTo(196, 268); ctx.lineTo(260, 190); ctx.lineTo(900, 190); ctx.lineTo(964, 268); ctx.closePath(); ctx.fill(); ink(ctx, 6);
      ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.lineWidth = 4;
      for (let i = 0; i < 10; i++) { const x = 226 + i * 68; ctx.beginPath(); ctx.moveTo(x, 262); ctx.lineTo(x + 34, 198); ctx.stroke(); }
      // Bench.
      ctx.fillStyle = '#A86A42'; rr(ctx, 300, 626, 300, 20, 8); ctx.fill(); ink(ctx, 5.5);
      rr(ctx, 330, 646, 18, 52, 4); ctx.fill(); ink(ctx, 4.5); rr(ctx, 552, 646, 18, 52, 4); ctx.fill(); ink(ctx, 4.5);
      drawTree(ctx, 1130, 600, 1.35, t);
      drawBamboo(ctx, 90, 620, 1.15, t, 2);
      break;
    }
    case 'school': {
      ctx.fillStyle = ground; ctx.fillRect(0, groundY, VW, VH - groundY);
      ctx.fillStyle = mix(ground, '#EAD3AE', 0.35);
      ctx.beginPath(); ctx.ellipse(640, 668, 600, 78, 0, 0, Math.PI * 2); ctx.fill();
      // School building.
      ctx.fillStyle = '#F4D06F'; rr(ctx, 280, 330, 620, 216, 8); ctx.fill(); ink(ctx, 6);
      ctx.fillStyle = accent; ctx.beginPath(); ctx.moveTo(250, 338); ctx.lineTo(300, 270); ctx.lineTo(880, 270); ctx.lineTo(930, 338); ctx.closePath(); ctx.fill(); ink(ctx, 6);
      // Roof stripes.
      ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.lineWidth = 4;
      for (let i = 0; i < 10; i++) { const x = 282 + i * 66; ctx.beginPath(); ctx.moveTo(x, 332); ctx.lineTo(x + 24, 280); ctx.stroke(); }
      // Blackboard veranda.
      ctx.fillStyle = '#2E4A3A'; rr(ctx, 330, 372, 190, 108, 6); ctx.fill(); ink(ctx, 6);
      ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.moveTo(352, 400); ctx.lineTo(450, 400); ctx.moveTo(352, 424); ctx.lineTo(490, 424); ctx.moveTo(352, 448); ctx.lineTo(420, 448); ctx.stroke();
      // Windows + door.
      for (const wx of [560, 690, 790]) {
        ctx.fillStyle = '#BFE8FF'; rr(ctx, wx, 400, 68, 78, 6); ctx.fill(); ink(ctx, 5);
        ctx.beginPath(); ctx.moveTo(wx + 34, 400); ctx.lineTo(wx + 34, 478); ctx.moveTo(wx, 439); ctx.lineTo(wx + 68, 439); ink(ctx, 3.8);
      }
      ctx.fillStyle = '#7A4B32'; rr(ctx, 580, 500, 70, 100, 5); ctx.fill(); ink(ctx, 5);
      // Steps.
      ctx.fillStyle = '#E8D3A8'; rr(ctx, 540, 586, 150, 16, 4); ctx.fill(); ink(ctx, 4.5);
      // Flag pole + waving flag.
      ctx.strokeStyle = OUT; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(1010, 620); ctx.lineTo(1010, 320); ctx.stroke();
      ctx.strokeStyle = '#D9D4C8'; ctx.lineWidth = 4; ctx.stroke();
      circle(ctx, 1010, 316, 8); ctx.fillStyle = '#F4D06F'; ctx.fill(); ink(ctx, 4);
      ctx.beginPath();
      ctx.moveTo(1012, 330);
      ctx.quadraticCurveTo(1060, 322 + Math.sin(t * 3) * 10, 1110, 340 + Math.sin(t * 3 + 1) * 8);
      ctx.quadraticCurveTo(1060, 366 + Math.sin(t * 3 + 1) * 8, 1012, 384);
      ctx.closePath(); ctx.fillStyle = '#2F8F5B'; ctx.fill(); ink(ctx, 4.5);
      circle(ctx, 1052, 354, 14); ctx.fillStyle = '#E2574C'; ctx.fill();
      drawTree(ctx, 140, 610, 1.5, t);
      drawGrass(ctx, 240, 700, 1.2); drawGrass(ctx, 1200, 700, 1.2);
      break;
    }
    case 'mosque': {
      ctx.fillStyle = ground; ctx.fillRect(0, groundY, VW, VH - groundY);
      ctx.fillStyle = mix(ground, '#BFE0D0', 0.25);
      ctx.beginPath(); ctx.ellipse(600, 672, 600, 76, 0, 0, Math.PI * 2); ctx.fill();
      // Pond at right.
      ctx.fillStyle = '#5BB7D9';
      ctx.beginPath(); ctx.ellipse(1100, 640, 160, 44, 0, 0, Math.PI * 2); ctx.fill(); ink(ctx, 5.5);
      ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(1040, 632); ctx.quadraticCurveTo(1070, 624, 1100, 632); ctx.stroke();
      // Mosque body.
      ctx.fillStyle = '#F7F5EC'; rr(ctx, 300, 400, 520, 220, 8); ctx.fill(); ink(ctx, 6);
      ctx.fillStyle = accent; rr(ctx, 300, 592, 520, 28, 6); ctx.fill(); ink(ctx, 5);
      // Arched doors/windows.
      for (const dx of [360, 480, 600, 720]) {
        ctx.beginPath();
        ctx.moveTo(dx, 520); ctx.lineTo(dx, 462);
        ctx.quadraticCurveTo(dx + 28, 420, dx + 56, 462);
        ctx.lineTo(dx + 56, 520); ctx.closePath();
        ctx.fillStyle = dx === 480 || dx === 600 ? '#4CAF88' : '#CDEBFF';
        ctx.fill(); ink(ctx, 5);
      }
      // Dome.
      ctx.beginPath();
      ctx.moveTo(430, 404);
      ctx.quadraticCurveTo(430, 300, 560, 276);
      ctx.quadraticCurveTo(690, 300, 690, 404);
      ctx.closePath(); ctx.fillStyle = accent; ctx.fill(); ink(ctx, 6);
      ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(560, 284); ctx.quadraticCurveTo(540, 340, 540, 396); ctx.stroke();
      // Crescent.
      ctx.strokeStyle = OUT; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(560, 276); ctx.lineTo(560, 240); ctx.stroke();
      ctx.strokeStyle = '#F2C94C'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(560, 226, 13, -2.2, 1.4); ctx.stroke();
      // Minaret.
      ctx.fillStyle = '#F7F5EC'; rr(ctx, 840, 300, 58, 320, 8); ctx.fill(); ink(ctx, 6);
      ctx.fillStyle = accent; rr(ctx, 830, 376, 78, 18, 6); ctx.fill(); ink(ctx, 4.5);
      ctx.beginPath(); ctx.moveTo(838, 302); ctx.lineTo(869, 246); ctx.lineTo(900, 302); ctx.closePath(); ctx.fillStyle = accent; ctx.fill(); ink(ctx, 5.5);
      ctx.strokeStyle = '#F2C94C'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(869, 236, 9, -2.2, 1.4); ctx.stroke();
      // Date palm.
      drawTree(ctx, 150, 610, 1.2, t, '#2F7D4F', '#4EA866');
      drawGrass(ctx, 250, 700, 1.1); drawGrass(ctx, 950, 700, 1.1);
      break;
    }
    case 'brick-road': {
      ctx.fillStyle = ground; ctx.fillRect(0, 450, VW, VH - 450);
      ctx.fillStyle = mix(ground, '#7CCB58', 0.55);
      ctx.fillRect(0, 450, VW, 44);
      // Brick road in perspective.
      ctx.fillStyle = '#C96A4B';
      ctx.beginPath(); ctx.moveTo(430, 470); ctx.lineTo(850, 470); ctx.lineTo(1160, VH); ctx.lineTo(120, VH); ctx.closePath(); ctx.fill(); ink(ctx, 6);
      ctx.fillStyle = '#B9543E';
      ctx.beginPath(); ctx.moveTo(430, 470); ctx.lineTo(850, 470); ctx.lineTo(900, 512); ctx.lineTo(380, 512); ctx.closePath(); ctx.fill();
      // Brick lines.
      ctx.strokeStyle = 'rgba(42,31,45,0.32)'; ctx.lineWidth = 3;
      for (let i = 1; i < 12; i++) {
        const p = Math.pow(i / 12, 1.7);
        const y = 470 + p * (VH - 470);
        ctx.beginPath();
        const halfTop = 210 + p * 520;
        ctx.moveTo(640 - halfTop, y); ctx.lineTo(640 + halfTop, y); ctx.stroke();
      }
      for (let col = -5; col <= 5; col++) {
        ctx.beginPath();
        ctx.moveTo(640 + col * 40, 470);
        ctx.lineTo(640 + col * 108, VH);
        ctx.stroke();
      }
      // Trees along both sides.
      drawTree(ctx, 130, 590, 1.45, t);
      drawTree(ctx, 280, 530, 1.0, t + 2);
      drawTree(ctx, 1150, 600, 1.5, t + 1);
      drawTree(ctx, 990, 530, 1.0, t + 3);
      drawBamboo(ctx, 60, 560, 1.0, t, 2);
      // Small house far.
      ctx.fillStyle = '#F6E3C2'; rr(ctx, 860, 386, 130, 74, 5); ctx.fill(); ink(ctx, 4.5);
      ctx.fillStyle = '#E2574C'; ctx.beginPath(); ctx.moveTo(846, 392); ctx.lineTo(925, 336); ctx.lineTo(1004, 392); ctx.closePath(); ctx.fill(); ink(ctx, 4.5);
      // Rickshaw silhouette far away, slowly moving.
      const rx = 720 + Math.sin(t * 0.25) * 40;
      ctx.save(); ctx.translate(rx, 498); ctx.scale(0.75, 0.75);
      circle(ctx, -30, 0, 22); ctx.fillStyle = '#2A1F2D'; ctx.fill(); circle(ctx, 34, 0, 22); ctx.fill();
      ctx.strokeStyle = '#E2574C'; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(-30, 0); ctx.lineTo(34, 0); ctx.stroke();
      ctx.fillStyle = '#F2C94C'; rr(ctx, -52, -72, 54, 58, 10); ctx.fill(); ink(ctx, 4);
      ctx.fillStyle = '#3C6FD8'; rr(ctx, 8, -64, 40, 42, 8); ctx.fill(); ink(ctx, 4);
      ctx.restore();
      break;
    }
    case 'yard': {
      ctx.fillStyle = ground; ctx.fillRect(0, 440, VW, VH - 440);
      // Swept clay uthon with curving broom lines.
      ctx.fillStyle = mix(ground, '#F3D9A8', 0.4);
      ctx.beginPath(); ctx.ellipse(640, 632, 660, 132, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(122,75,50,0.22)'; ctx.lineWidth = 3;
      for (let i = 0; i < 7; i++) {
        ctx.beginPath();
        ctx.moveTo(150 + i * 20, 560 + i * 20);
        ctx.quadraticCurveTo(640, 520 + i * 24, 1130 - i * 14, 560 + i * 20);
        ctx.stroke();
      }
      // House edge at left.
      ctx.fillStyle = '#F6E3C2'; rr(ctx, -20, 330, 320, 240, 6); ctx.fill(); ink(ctx, 6);
      ctx.fillStyle = accent; ctx.beginPath(); ctx.moveTo(-30, 340); ctx.lineTo(40, 250); ctx.lineTo(310, 250); ctx.lineTo(380, 340); ctx.closePath(); ctx.fill(); ink(ctx, 6);
      ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.lineWidth = 4;
      for (let i = 0; i < 6; i++) { const x = 20 + i * 58; ctx.beginPath(); ctx.moveTo(x, 334); ctx.lineTo(x + 24, 258); ctx.stroke(); }
      ctx.fillStyle = '#7A4B32'; rr(ctx, 150, 440, 76, 120, 6); ctx.fill(); ink(ctx, 5);
      ctx.fillStyle = '#F4D06F'; circle(ctx, 208, 502, 5); ctx.fill(); ink(ctx, 2.4);
      // Dheki (wooden husking pedal).
      ctx.save(); ctx.translate(760, 560);
      ctx.fillStyle = '#8A5A44'; rr(ctx, -110, -8, 240, 26, 12); ctx.fill(); ink(ctx, 5.5);
      rr(ctx, -84, -78, 22, 80, 8); ctx.fill(); ink(ctx, 5);
      rr(ctx, 70, -96, 24, 98, 8); ctx.fill(); ink(ctx, 5);
      circle(ctx, -96, 16, 16); ctx.fillStyle = '#6B4A3A'; ctx.fill(); ink(ctx, 4.5);
      rr(ctx, -70, -104, 54, 30, 10); ctx.fillStyle = '#C99A5B'; ctx.fill(); ink(ctx, 4.5);
      ctx.restore();
      // Rice heap with conical straw top + pots.
      ctx.fillStyle = '#F2DCA6';
      ctx.beginPath(); ctx.moveTo(430, 600); ctx.quadraticCurveTo(500, 470, 570, 470); ctx.quadraticCurveTo(640, 470, 710, 600); ctx.closePath(); ctx.fill(); ink(ctx, 5.5);
      ctx.fillStyle = '#E0B24E'; ctx.beginPath(); ctx.moveTo(500, 478); ctx.quadraticCurveTo(560, 420, 640, 478); ctx.quadraticCurveTo(570, 462, 500, 478); ctx.closePath(); ctx.fill(); ink(ctx, 5);
      drawPot(ctx, 930, 600, 1.15);
      drawPot(ctx, 980, 616, 0.85, '#B9543E');
      // Tulshi tala (little shrine planter).
      ctx.fillStyle = '#CD6B4D'; rr(ctx, 1070, 520, 70, 96, 8); ctx.fill(); ink(ctx, 5.5);
      ctx.fillStyle = '#C99A5B'; rr(ctx, 1058, 506, 94, 22, 8); ctx.fill(); ink(ctx, 5);
      for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i - 2) * 0.36; ctx.beginPath(); ctx.ellipse(1105 + Math.cos(a) * 26, 486 + Math.sin(a) * 20, 16, 8, a, 0, Math.PI * 2); ctx.fillStyle = i % 2 ? '#3F9A5A' : '#4FAF62'; ctx.fill(); ink(ctx, 3.4); }
      // Clothesline with saree / shirt.
      ctx.strokeStyle = OUT; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(330, 470); ctx.lineTo(330, 290); ctx.moveTo(700, 470); ctx.lineTo(700, 290); ctx.stroke();
      ctx.strokeStyle = '#E8D3A8'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(322, 300); ctx.quadraticCurveTo(515, 336, 708, 300); ctx.stroke();
      ctx.fillStyle = '#E2574C'; ctx.beginPath(); ctx.moveTo(380, 314); ctx.lineTo(470, 320); ctx.lineTo(466 + Math.sin(t * 2) * 8, 430); ctx.lineTo(376 + Math.sin(t * 2) * 8, 422); ctx.closePath(); ctx.fill(); ink(ctx, 4.5);
      ctx.fillStyle = '#3C6FD8'; ctx.beginPath(); ctx.moveTo(580, 322); ctx.lineTo(660, 318); ctx.lineTo(672, 380); ctx.lineTo(644, 386); ctx.lineTo(640, 356); ctx.lineTo(636, 388); ctx.lineTo(604, 384); ctx.lineTo(592, 372); ctx.closePath(); ctx.fill(); ink(ctx, 4.5);
      // Clay fence back right.
      ctx.fillStyle = '#C98B5A';
      for (let i = 0; i < 6; i++) { rr(ctx, 1120 + i * 30, 560 - (i % 2) * 4, 24, 70, 10); ctx.fill(); ink(ctx, 4.5); }
      drawChicken(ctx, 260, 650, 1.1, t);
      drawChicken(ctx, 330, 676, 0.9, t + 0.8);
      drawChicken(ctx, 860, 650, 0.95, t + 1.7);
      drawTree(ctx, 1180, 470, 1.25, t);
      drawGrass(ctx, 80, 690, 1.2); drawGrass(ctx, 1210, 690, 1.2);
      break;
    }
    case 'vegetable-garden': {
      ctx.fillStyle = ground; ctx.fillRect(0, 430, VW, VH - 430);
      // Garden beds in perspective bands.
      const beds: [number, number][] = [[500, 0.82], [560, 1.0], [632, 1.22]];
      beds.forEach(([by, sc], bi) => {
        ctx.fillStyle = bi % 2 ? mix(ground, '#B9854F', 0.35) : mix(ground, '#7A4B32', 0.22);
        ctx.beginPath(); ctx.ellipse(640, by + 20, 600 * sc, 42 * sc, 0, 0, Math.PI * 2); ctx.fill(); ink(ctx, 5);
        // Rows of plants.
        for (let i = 0; i < 9; i++) {
          const px = 180 + i * 112 + (bi % 2) * 34;
          const py = by - 4 + Math.sin(i * 1.7 + bi) * 6;
          const sway = Math.sin(t * 1.5 + i + bi) * 3;
          if (bi === 0) {
            // Leafy greens.
            for (let k = 0; k < 5; k++) { const a = -Math.PI / 2 + (k - 2) * 0.5; ctx.beginPath(); ctx.ellipse(px + Math.cos(a) * 20 + sway, py + Math.sin(a) * 18, 20 * sc, 9 * sc, a, 0, Math.PI * 2); ctx.fillStyle = k % 2 ? '#3F9A5A' : '#56B36A'; ctx.fill(); ink(ctx, 3.6); }
          } else if (bi === 1) {
            // Brinjal + tomato bushes with fruit.
            circle(ctx, px + sway, py - 26 * sc, 26 * sc); ctx.fillStyle = '#3F9A5A'; ctx.fill(); ink(ctx, 4.4);
            for (let k = 0; k < 3; k++) { circle(ctx, px - 12 + k * 12 + sway, py - 22 * sc + (k % 2) * 12, 8 * sc); ctx.fillStyle = i % 2 ? '#7C4DBA' : '#E2574C'; ctx.fill(); ink(ctx, 3); }
          } else {
            // Pumpkin / gourd vines along the bed.
            ctx.strokeStyle = '#2F7F45'; ctx.lineWidth = 5 * sc; ctx.beginPath(); ctx.moveTo(px - 46, py); ctx.quadraticCurveTo(px, py - 26 * sc, px + 46, py); ctx.stroke();
            circle(ctx, px - 14 + sway, py - 8 * sc, 22 * sc); ctx.fillStyle = '#F2A23B'; ctx.fill(); ink(ctx, 4.2);
            circle(ctx, px + 22 + sway, py - 4 * sc, 16 * sc); ctx.fillStyle = '#7CCB58'; ctx.fill(); ink(ctx, 4);
          }
        }
      });
      // Bamboo trellis arch with gourds (lao) at right.
      ctx.save(); ctx.translate(1000, 560);
      for (const lx of [-110, 0, 110]) { ctx.strokeStyle = OUT; ctx.lineWidth = 12; ctx.beginPath(); ctx.moveTo(lx, 0); ctx.quadraticCurveTo(lx + 8, -150, 0, -230); ctx.stroke(); ctx.strokeStyle = '#C9A15C'; ctx.lineWidth = 7; ctx.stroke(); }
      for (const ly of [70, 14, 40]) { ctx.strokeStyle = OUT; ctx.lineWidth = 10; ctx.beginPath(); ctx.moveTo(-110 + ly * 0.5, -ly); ctx.lineTo(110 - ly * 0.5, -ly); ctx.stroke(); ctx.strokeStyle = '#C9A15C'; ctx.lineWidth = 5; ctx.stroke(); }
      // Leaves.
      for (let i = 0; i < 12; i++) { const a = i * 2.1; circle(ctx, Math.cos(a) * 86, -170 + Math.sin(a * 1.3) * 52, 20); ctx.fillStyle = i % 2 ? '#3F9A5A' : '#57B56C'; ctx.fill(); ink(ctx, 3.8); }
      // Bottle gourds hanging.
      for (const [gx, gy, gs] of [[-46, -112, 0.9], [42, -86, 1.1], [8, -64, 0.8]] as [number, number, number][]) {
        ctx.beginPath(); ctx.ellipse(gx, gy, 20 * gs, 34 * gs, 0.08, 0, Math.PI * 2); ctx.fillStyle = '#9AD06B'; ctx.fill(); ink(ctx, 4.4);
        ctx.beginPath(); ctx.moveTo(gx, gy - 34 * gs); ctx.lineTo(gx + 2, gy - 46 * gs); ink(ctx, 4);
      }
      ctx.restore();
      // Watering can + basket.
      ctx.fillStyle = '#5B8FB9'; rr(ctx, 300, 606, 84, 58, 10); ctx.fill(); ink(ctx, 5);
      ctx.beginPath(); ctx.moveTo(384, 616); ctx.lineTo(440, 588); ctx.lineTo(452, 604); ctx.lineTo(392, 640); ctx.closePath(); ctx.fillStyle = '#5B8FB9'; ctx.fill(); ink(ctx, 5);
      ctx.beginPath(); ctx.arc(330, 606, 24, Math.PI, 0); ink(ctx, 5);
      ctx.fillStyle = '#C99A5B'; ctx.beginPath(); ctx.ellipse(620, 664, 48, 26, 0, 0, Math.PI * 2); ctx.fill(); ink(ctx, 5);
      for (let i = 0; i < 4; i++) { circle(ctx, 588 + i * 22, 650 - (i % 2) * 6, 11); ctx.fillStyle = i % 2 ? '#E2574C' : '#7CCB58'; ctx.fill(); ink(ctx, 3.2); }
      // Bamboo fence far left + trees.
      for (let i = 0; i < 7; i++) { ctx.strokeStyle = OUT; ctx.lineWidth = 11; ctx.beginPath(); ctx.moveTo(40 + i * 34, 520); ctx.lineTo(44 + i * 34, 410 + (i % 2) * 6); ctx.stroke(); ctx.strokeStyle = '#7FBF55'; ctx.lineWidth = 6; ctx.stroke(); }
      drawTree(ctx, 150, 470, 1.15, t);
      drawTree(ctx, 1210, 500, 1.2, t + 2);
      break;
    }
    case 'bamboo-grove': {
      ctx.fillStyle = ground; ctx.fillRect(0, 430, VW, VH - 430);
      const gGrad = ctx.createLinearGradient(0, 430, 0, VH);
      gGrad.addColorStop(0, mix(ground, '#E9F7C9', 0.3));
      gGrad.addColorStop(1, mix(ground, '#2F7F45', 0.4));
      ctx.fillStyle = gGrad; ctx.fillRect(0, 430, VW, VH - 430);
      // Soft light shafts.
      ctx.fillStyle = 'rgba(255,248,200,0.16)';
      for (let i = 0; i < 4; i++) {
        const sx = 200 + i * 250;
        ctx.beginPath(); ctx.moveTo(sx, 0); ctx.lineTo(sx + 80, 0); ctx.lineTo(sx + 240, VH); ctx.lineTo(sx + 70, VH); ctx.closePath(); ctx.fill();
      }
      // Back bamboo row (pale).
      for (let i = 0; i < 9; i++) {
        const bx = 60 + i * 146;
        ctx.strokeStyle = '#2F6B45'; ctx.lineWidth = 12;
        const sway0 = Math.sin(t * 1.0 + i * 0.8) * 14;
        ctx.beginPath(); ctx.moveTo(bx, 520); ctx.quadraticCurveTo(bx + sway0 * 0.4, 280, bx + sway0, 90); ctx.stroke();
        ctx.strokeStyle = i % 2 ? '#6FAF4A' : '#86C25E'; ctx.lineWidth = 7; ctx.stroke();
      }
      // Narrow winding mud path.
      ctx.fillStyle = '#E4C58D';
      ctx.beginPath(); ctx.moveTo(540, VH); ctx.quadraticCurveTo(620, 620, 690, 520); ctx.quadraticCurveTo(710, 500, 736, 500); ctx.quadraticCurveTo(690, 640, 770, VH); ctx.closePath(); ctx.fill(); ink(ctx, 5);
      // Front bamboo clusters.
      drawBamboo(ctx, 170, 660, 2.1, t, 5);
      drawBamboo(ctx, 410, 610, 1.5, t + 0.6, 4);
      drawBamboo(ctx, 900, 630, 1.8, t + 1.1, 4);
      drawBamboo(ctx, 1130, 670, 2.2, t + 0.3, 5);
      // Fallen bamboo leaves on the path + ground.
      for (let i = 0; i < 16; i++) {
        const lx = (i * 173 + 70) % VW;
        const ly = 560 + ((i * 47) % 140);
        ctx.save(); ctx.translate(lx, ly); ctx.rotate((i % 5) * 0.5);
        ctx.beginPath(); ctx.ellipse(0, 0, 20, 5, 0, 0, Math.PI * 2); ctx.fillStyle = i % 3 ? '#9AD06B' : '#E8D27A'; ctx.fill(); ink(ctx, 2.2);
        ctx.restore();
      }
      // Bushy undergrowth.
      for (const [bx, by, br] of [[80, 640, 52], [620, 690, 40], [1010, 690, 46]] as [number, number, number][]) {
        circle(ctx, bx, by, br); ctx.fillStyle = '#3F9A5A'; ctx.fill(); ink(ctx, 5);
        for (let k = 0; k < 3; k++) { circle(ctx, bx - 24 + k * 24, by - 20 + (k % 2) * 10, 8); ctx.fillStyle = '#57B56C'; ctx.fill(); ink(ctx, 2.6); }
      }
      drawGrass(ctx, 500, 700, 1.2); drawGrass(ctx, 810, 694, 1.2); drawGrass(ctx, 300, 706, 1.1);
      break;
    }
    case 'river': {
      // Water fills the middle; far green bank on the horizon.
      const wGrad = ctx.createLinearGradient(0, 440, 0, 640);
      wGrad.addColorStop(0, mix(accent, '#CDEFFF', 0.45));
      wGrad.addColorStop(1, accent);
      ctx.fillStyle = wGrad; ctx.fillRect(0, 440, VW, 260);
      // Far bank.
      ctx.fillStyle = '#3F9A5A';
      ctx.beginPath(); ctx.moveTo(0, 452); ctx.quadraticCurveTo(240, 410, 480, 440); ctx.quadraticCurveTo(760, 470, 1010, 424); ctx.quadraticCurveTo(1160, 404, VW, 440); ctx.lineTo(VW, 466); ctx.lineTo(0, 466); ctx.closePath(); ctx.fill(); ink(ctx, 4.5);
      // Far bank trees + hut.
      drawTree(ctx, 160, 448, 0.62, t);
      drawTree(ctx, 690, 458, 0.56, t + 1);
      drawTree(ctx, 1090, 440, 0.66, t + 2);
      ctx.fillStyle = '#F6E3C2'; rr(ctx, 900, 404, 62, 36, 4); ctx.fill(); ink(ctx, 3.6);
      ctx.fillStyle = '#E2574C'; ctx.beginPath(); ctx.moveTo(894, 406); ctx.lineTo(931, 380); ctx.lineTo(968, 406); ctx.closePath(); ctx.fill(); ink(ctx, 3.6);
      // Water ripples.
      ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 4;
      for (let i = 0; i < 12; i++) {
        const x = 60 + ((i * 131 + t * 26) % 1180);
        const y = 478 + (i % 5) * 26 + Math.sin(t * 1.4 + i) * 4;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 30, y - 7, x + 62, y); ctx.stroke();
      }
      // Wooden country boat with boatman silhouette + oar.
      const bx = 520 + Math.sin(t * 0.5) * 34;
      const byy = 566 + Math.sin(t * 1.6) * 5;
      ctx.save(); ctx.translate(bx, byy); ctx.rotate(Math.sin(t * 1.6 + 0.6) * 0.03);
      ctx.beginPath(); ctx.moveTo(-150, -18); ctx.quadraticCurveTo(-120, 44, 0, 44); ctx.quadraticCurveTo(120, 44, 160, -24); ctx.lineTo(126, -10); ctx.quadraticCurveTo(60, 16, 0, 16); ctx.quadraticCurveTo(-70, 16, -124, -8); ctx.closePath(); ctx.fillStyle = '#A86A42'; ctx.fill(); ink(ctx, 5.5);
      ctx.fillStyle = '#8A5A44'; rr(ctx, -96, -22, 190, 14, 6); ctx.fill(); ink(ctx, 4.5);
      // Boatman.
      ctx.fillStyle = '#FFF3DC'; rr(ctx, 22, -78, 36, 58, 10); ctx.fill(); ink(ctx, 4.5);
      circle(ctx, 40, -92, 20); ctx.fillStyle = '#C98B5A'; ctx.fill(); ink(ctx, 4.5);
      ctx.fillStyle = '#F4D06F'; ctx.beginPath(); ctx.moveTo(16, -104); ctx.lineTo(40, -126); ctx.lineTo(64, -104); ctx.closePath(); ctx.fill(); ink(ctx, 4);
      // Oar.
      const oarA = Math.sin(t * 2.2) * 0.35;
      ctx.save(); ctx.translate(62, -64); ctx.rotate(0.5 + oarA);
      ctx.strokeStyle = OUT; ctx.lineWidth = 10; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 132); ctx.stroke();
      ctx.strokeStyle = '#C9A15C'; ctx.lineWidth = 6; ctx.stroke();
      ctx.beginPath(); ctx.ellipse(0, 140, 12, 26, 0, 0, Math.PI * 2); ctx.fillStyle = '#C9A15C'; ctx.fill(); ink(ctx, 4);
      ctx.restore();
      ctx.restore();
      // Flying birds.
      ctx.strokeStyle = OUT; ctx.lineWidth = 3.5;
      for (let i = 0; i < 3; i++) {
        const fx = 300 + i * 150 + Math.sin(t * 0.8 + i) * 30;
        const fy = 200 - i * 26 + Math.cos(t * 1.1 + i) * 8;
        const fl = Math.sin(t * 7 + i * 1.4) * 8;
        ctx.beginPath(); ctx.moveTo(fx - 16, fy - fl); ctx.quadraticCurveTo(fx - 6, fy - 4, fx, fy); ctx.quadraticCurveTo(fx + 6, fy - 4, fx + 16, fy - fl); ctx.stroke();
      }
      // Near bank: sand + brick ghat steps + grass.
      ctx.fillStyle = '#E8D3A8'; ctx.beginPath(); ctx.moveTo(0, 640); ctx.quadraticCurveTo(400, 616, 760, 644); ctx.quadraticCurveTo(1040, 664, VW, 634); ctx.lineTo(VW, VH); ctx.lineTo(0, VH); ctx.closePath(); ctx.fill(); ink(ctx, 5.5);
      ctx.fillStyle = '#CD6B4D';
      for (let i = 0; i < 3; i++) { rr(ctx, 120 + i * 24, 606 + i * 24, 260 - i * 22, 24, 5); ctx.fill(); ink(ctx, 5); }
      drawPot(ctx, 1060, 668, 1.1);
      drawBamboo(ctx, 1210, 640, 1.2, t, 2);
      drawGrass(ctx, 460, 700, 1.2); drawGrass(ctx, 880, 700, 1.2); drawGrass(ctx, 60, 700, 1.1);
      break;
    }
    case 'trees':
    default: {
      ctx.fillStyle = ground; ctx.fillRect(0, 470, VW, VH - 470);
      const gGrad = ctx.createLinearGradient(0, 470, 0, VH);
      gGrad.addColorStop(0, mix(ground, '#FFF2AD', 0.25));
      gGrad.addColorStop(1, mix(ground, '#2F7D4F', 0.35));
      ctx.fillStyle = gGrad; ctx.fillRect(0, 470, VW, VH - 470);
      // Winding mud path.
      ctx.fillStyle = '#E4C58D';
      ctx.beginPath();
      ctx.moveTo(520, VH); ctx.quadraticCurveTo(600, 590, 690, 500); ctx.lineTo(742, 500); ctx.quadraticCurveTo(700, 600, 760, VH); ctx.closePath(); ctx.fill(); ink(ctx, 5);
      // Big mango tree left.
      drawTree(ctx, 250, 640, 2.3, t);
      // Bamboo grove right.
      drawBamboo(ctx, 1040, 650, 2.1, t, 4);
      drawBamboo(ctx, 1160, 670, 1.7, t, 3);
      drawBanana(ctx, 880, 650, 1.6, t);
      // Bushes + flowers.
      for (const [bx, by, br] of [[80, 660, 56], [400, 690, 44], [700, 696, 38], [960, 690, 48]] as [number, number, number][]) {
        circle(ctx, bx, by, br); ctx.fillStyle = '#3F9A5A'; ctx.fill(); ink(ctx, 5);
        for (let k = 0; k < 4; k++) {
          circle(ctx, bx - br * 0.5 + k * br * 0.34, by - br * 0.35 + (k % 2) * 12, 6);
          ctx.fillStyle = k % 2 ? '#FF9FB8' : '#FFF2AD'; ctx.fill(); ink(ctx, 2.4);
        }
      }
      drawGrass(ctx, 560, 700, 1.2); drawGrass(ctx, 760, 690, 1.2); drawGrass(ctx, 160, 706, 1.2);
      break;
    }
  }

  // Foreground warm vignette (keeps characters readable, no watermark).
  const vig = ctx.createRadialGradient(640, 380, 300, 640, 380, 820);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(24,16,30,0.22)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, VW, VH);
}

export function drawVillageLocation(ctx: CanvasRenderingContext2D, locationId: string, time = 0) {
  const loc = VILLAGE_LOCATIONS.find((l) => l.id === locationId) || VILLAGE_LOCATIONS[0];
  drawLocation(ctx, loc, time);
}

/* ------------------------------- Character rig ------------------------------ */

export type ActionKind =
  | 'stand' | 'walk' | 'run' | 'sit' | 'sitDown' | 'standUp' | 'eat' | 'drink' | 'gesture' | 'talk'
  | 'farm' | 'cook' | 'carry' | 'work' | 'jump' | 'cry' | 'laugh' | 'sleep' | 'turnHead' | 'wave';

export function normalizeAction(raw: string): ActionKind | null {
  const s = String(raw || '').toLowerCase();
  if (!s) return null;
  if (/হাত নাড়|হাত ঝাঁক|হাত তুলে ডাক|বিদায়|wave|greet|waving/.test(s)) return 'wave';
  if (/দৌড়|run|sprint/.test(s)) return 'run';
  if (/দাঁড়িয়ে ওঠ|উঠে দাঁড়|ওঠে|stand ?up|rise|get up/.test(s)) return 'standUp';
  if (/বসে পড়|বসে যাও|বসে|sit ?down|sits down/.test(s)) return 'sitDown';
  if (/বহন|বয়ে|বয়|কাঁধে|মাথায় নিয়ে|carry|haul|load/.test(s)) return 'carry';
  if (/চাষ|কৃষি|মাটি খোঁড়|ধান কাট|কোদাল|নিড়ানো|farm|dig|plough|plow|harvest|weed/.test(s)) return 'farm';
  if (/রান্না|তরকারি কাট|উনুন|হাঁড়ি|চুলায়|cook|stir|chop/.test(s)) return 'cook';
  if (/হাঁট|walk|step|যায়|come|go/.test(s)) return 'walk';
  if (/বস|sit/.test(s)) return 'sit';
  if (/খাও|eat|খায়|meal|snack/.test(s)) return 'eat';
  if (/পান|চা|drink|sip|water/.test(s)) return 'drink';
  if (/হাত|ইশারা|gesture|point|talk|কথা|বল|speak/.test(s)) return 'gesture';
  if (/কাজ|work|clean|fix|write|read|পড়|লেখ|তৈরি/.test(s)) return 'work';
  if (/লাফ|jump|hop/.test(s)) return 'jump';
  if (/কাঁদ|cry|sob|tear/.test(s)) return 'cry';
  if (/হাস|laugh|giggle|smile/.test(s)) return 'laugh';
  if (/ঘুম|sleep|rest|nap/.test(s)) return 'sleep';
  if (/ঘুর|তাক|মাথা|turn|look|head/.test(s)) return 'turnHead';
  if (/দাঁড়|stand|wait|idle/.test(s)) return 'stand';
  return null;
}

/** Plain-language list of every action the rig can perform (shown in editors and agent prompts). */
export const ACTION_LIBRARY: { kind: ActionKind; bn: string; en: string }[] = [
  { kind: 'stand', bn: 'দাঁড়িয়ে থাকে', en: 'stand with breathing idle' },
  { kind: 'walk', bn: 'হাঁটে', en: 'walk cycle with weight and arm swing' },
  { kind: 'run', bn: 'দৌড়ায়', en: 'run with lean and pumping arms' },
  { kind: 'sitDown', bn: 'বসে পড়ে', en: 'sit down with bent knees' },
  { kind: 'standUp', bn: 'দাঁড়িয়ে ওঠে', en: 'stand up from sitting' },
  { kind: 'sit', bn: 'বসে থাকে', en: 'sit and talk' },
  { kind: 'eat', bn: 'খায়', en: 'eat with hand to mouth' },
  { kind: 'drink', bn: 'চা-পানি পান করে', en: 'drink from a cup' },
  { kind: 'talk', bn: 'কথা বলে হাত নাড়ে', en: 'talk with hand gestures and head bob' },
  { kind: 'wave', bn: 'হাত নেড়ে ডাকে', en: 'wave a hand high' },
  { kind: 'farm', bn: 'চাষের কাজ করে', en: 'farm work with a hoe' },
  { kind: 'cook', bn: 'রান্না করে', en: 'cook and stir a pan' },
  { kind: 'carry', bn: 'মাথায় করে বহন করে', en: 'carry a basket on the head' },
  { kind: 'work', bn: 'হাতের কাজ করে', en: 'work with both hands' },
  { kind: 'jump', bn: 'লাফ দেয়', en: 'jump with bent knees' },
  { kind: 'cry', bn: 'কাঁদে', en: 'cry with tears' },
  { kind: 'laugh', bn: 'হাসে', en: 'laugh with shaking shoulders' },
  { kind: 'sleep', bn: 'ঘুমায়', en: 'sleep with Z marks' },
  { kind: 'turnHead', bn: 'মাথা ঘোরায়', en: 'turn head left and right' },
];

export type FaceKind = 'happy' | 'sad' | 'angry' | 'surprised' | 'scared' | 'neutral';

export function faceFromEmotion(emotion: string): FaceKind {
  const e = String(emotion || '').toLowerCase();
  if (/ভয়|আতঙ্ক|ঘাবড়|কাঁপ|scared|fear|afraid|panic|terrified/.test(e)) return 'scared';
  if (/খুশি|আনন্দ|হাসি|উচ্ছ্বাস|ভালোবাসা|happy|joy|warm|hope|cheer|love/.test(e)) return 'happy';
  if (/দুঃখ|কষ্ট|বিষণ্ন|কাঁদ|sad|sorry|cry|grief|pain/.test(e)) return 'sad';
  if (/রাগ|বিরক্ত|জোর|angry|mad|firm/.test(e)) return 'angry';
  if (/অবাক|আশ্চর্য|surprised|shock|worry|nervous|wonder/.test(e)) return 'surprised';
  return 'neutral';
}

interface LimbPose {
  bob: number; jump: number; lean: number; sit: number; headTilt: number; headTurn: number;
  armL: number; armR: number; elbowL: number; elbowR: number;
  legL: number; legR: number; kneeL: number; kneeR: number; mouthOverride?: number;
}

function baseLimb(): LimbPose {
  return { bob: 0, jump: 0, lean: 0, sit: 0, headTilt: 0, headTurn: 0, armL: -0.08, armR: -0.08, elbowL: 0.16, elbowR: 0.16, legL: 0, legR: 0, kneeL: 0.08, kneeR: 0.08 };
}

function easeRamp(x: number): number {
  const c = clamp(x, 0, 1);
  return c * c * (3 - 2 * c);
}

export function actionLimb(action: ActionKind, t: number, phase = 0): LimbPose {
  const p = baseLimb();
  const w = t * 2 + phase;
  switch (action) {
    case 'walk': {
      // Two beats per cycle: contact (weight drop) and passing (rise). Arms swing opposite to legs.
      const ph = w * 3.4;
      const step = Math.sin(ph);
      p.legL = step * 0.58; p.legR = -step * 0.58;
      p.kneeL = 0.2 + Math.max(0, Math.cos(ph)) * 0.55; p.kneeR = 0.2 + Math.max(0, -Math.cos(ph)) * 0.55;
      p.armL = -0.28 + step * 0.46; p.armR = -0.28 - step * 0.46;
      p.elbowL = 0.24 + Math.max(0, -step) * 0.34; p.elbowR = 0.24 + Math.max(0, step) * 0.34;
      // Weight: body drops a little each time a foot lands, rises on the passing pose.
      p.bob = Math.abs(Math.sin(ph)) * 5 - 1.4 * Math.max(0, Math.cos(ph * 2));
      p.lean = 0.04; p.headTilt = Math.sin(ph * 2 - 0.5) * 0.03; p.headTurn = Math.sin(ph) * 0.1;
      break;
    }
    case 'run': {
      const ph = w * 5.6;
      const step = Math.sin(ph);
      p.legL = step * 0.9; p.legR = -step * 0.9;
      p.kneeL = 0.45 + Math.max(0, Math.cos(ph)) * 0.8; p.kneeR = 0.45 + Math.max(0, -Math.cos(ph)) * 0.8;
      p.armL = 0.55 + step * 0.8; p.armR = 0.55 - step * 0.8;
      p.elbowL = 0.85; p.elbowR = 0.85;
      p.bob = Math.abs(Math.sin(ph)) * 9; p.lean = 0.16; p.headTilt = -0.05; p.headTurn = step * 0.08;
      break;
    }
    case 'sitDown': {
      const k = easeRamp(t / 0.75);
      p.sit = k; p.bob = (1 - k) * 6 + Math.sin(w * 1.2) * 1.5;
      p.armL = 0.35 + (1 - k) * 0.4; p.armR = 0.35 + (1 - k) * 0.4; p.elbowL = 0.35; p.elbowR = 0.35;
      p.lean = (1 - k) * 0.08; p.headTilt = Math.sin(w * 0.8) * 0.03;
      break;
    }
    case 'standUp': {
      const k = 1 - easeRamp(t / 0.8);
      p.sit = k; p.bob = Math.sin(w * 1.2) * 1.5;
      p.armL = 0.3 + k * 0.5; p.armR = 0.3 + k * 0.5; p.elbowL = 0.3 + k * 0.25; p.elbowR = 0.3 + k * 0.25;
      p.lean = k * 0.22; p.headTilt = Math.sin(w * 0.8) * 0.03;
      break;
    }
    case 'sit':
      p.sit = 1; p.bob = Math.sin(w * 1.2) * 1.5; p.armL = 0.35; p.armR = 0.35; p.elbowL = 0.35; p.elbowR = 0.35; p.headTilt = Math.sin(w * 0.8) * 0.03;
      break;
    case 'eat': {
      const c = Math.max(0, Math.sin(w * 2.6));
      p.armR = 1.35 + c * 1.05; p.elbowR = 0.55 + c * 0.8;
      p.armL = 0.25; p.elbowL = 0.3; p.headTilt = 0.04 + c * 0.07; p.bob = c * 1.8;
      break;
    }
    case 'drink': {
      const c = 0.55 + 0.45 * Math.sin(w * 1.6);
      p.armR = 1.9 + c * 0.62; p.elbowR = 0.85 + c * 0.45;
      p.armL = 0.15; p.elbowL = 0.25; p.headTilt = -0.06 - c * 0.09; p.bob = c * 1.2;
      break;
    }
    case 'wave': {
      p.armR = 2.35 + Math.sin(w * 0.8) * 0.08; p.elbowR = 0.35 + Math.sin(w * 6.4) * 0.42;
      p.armL = 0.12 + Math.sin(w * 1.6) * 0.1; p.elbowL = 0.28;
      p.headTilt = -0.05 + Math.sin(w * 1.6) * 0.04; p.bob = Math.abs(Math.sin(w * 1.6)) * 2.2; p.lean = -0.02;
      break;
    }
    case 'gesture':
      p.armR = 1.55 + Math.sin(w * 3.2) * 0.42; p.elbowR = 0.6 + Math.abs(Math.sin(w * 3.2)) * 0.35;
      p.armL = 0.18 + Math.sin(w * 1.6) * 0.12; p.elbowL = 0.3;
      p.headTilt = Math.sin(w * 1.7) * 0.055; p.bob = Math.abs(Math.sin(w * 3.2)) * 2;
      break;
    case 'farm': {
      // Hoeing: bend from the waist, lift, then strike the soil with both hands.
      const ph = w * 2.2;
      const up = 0.5 + 0.5 * Math.sin(ph);
      p.lean = 0.2 + up * 0.12;
      p.armL = 1.15 + up * 0.75; p.armR = 1.0 + up * 0.8;
      p.elbowL = 0.35 + up * 0.35; p.elbowR = 0.45 + up * 0.25;
      p.bob = up * 4; p.headTilt = 0.12 - up * 0.06;
      p.legL = 0.18; p.legR = -0.18; p.kneeL = 0.22; p.kneeR = 0.22;
      break;
    }
    case 'cook': {
      // Stirring a pan in circles with the right hand; left hand steadies the pan.
      const ph = w * 2.6;
      p.lean = 0.07;
      p.armR = 1.25 + Math.sin(ph) * 0.18; p.elbowR = 0.75 + Math.cos(ph) * 0.25;
      p.armL = 0.95 + Math.sin(ph * 0.5) * 0.08; p.elbowL = 0.55;
      p.bob = Math.abs(Math.sin(ph)) * 1.6; p.headTilt = 0.08 + Math.sin(ph) * 0.03;
      break;
    }
    case 'carry': {
      // Walking with a load on the head: both hands reach up, short careful steps.
      const ph = w * 2.9;
      const step = Math.sin(ph);
      p.armL = 2.4; p.armR = 2.5; p.elbowL = 0.95; p.elbowR = 0.9;
      p.legL = step * 0.36; p.legR = -step * 0.36;
      p.kneeL = 0.16 + Math.max(0, Math.cos(ph)) * 0.34; p.kneeR = 0.16 + Math.max(0, -Math.cos(ph)) * 0.34;
      p.bob = Math.abs(Math.sin(ph)) * 3.4; p.lean = -0.02; p.headTilt = -0.04;
      break;
    }
    case 'work': {
      const c = Math.sin(w * 2.8);
      p.armL = 1.55 + c * 0.7; p.armR = 1.55 - c * 0.7; p.elbowL = 0.45; p.elbowR = 0.45;
      p.lean = 0.05 + c * 0.03; p.bob = Math.abs(c) * 3; p.headTilt = 0.05;
      break;
    }
    case 'jump': {
      // Crouch (anticipation), push up, airborne, land with soft knees.
      const cyc = (t * 0.9 + phase * 0.1) % 1;
      const up = Math.sin(clamp((cyc - 0.18) / 0.64, 0, 1) * Math.PI);
      const crouch = Math.max(0, Math.sin(clamp(cyc / 0.18, 0, 1) * Math.PI)) + Math.max(0, Math.sin(clamp((cyc - 0.82) / 0.18, 0, 1) * Math.PI));
      p.jump = up * 58; p.armL = 1.4 + up * 1.2; p.armR = 1.4 + up * 1.2; p.elbowL = 0.3; p.elbowR = 0.3;
      p.legL = -0.2 * up - 0.3 * crouch; p.legR = 0.2 * up + 0.3 * crouch;
      p.kneeL = 0.25 + up * 0.6 + crouch * 0.5; p.kneeR = 0.25 + up * 0.6 + crouch * 0.5;
      p.bob = crouch * 12; p.lean = 0.08 * crouch;
      break;
    }
    case 'cry':
      p.armL = 2.35 + Math.sin(w * 5) * 0.08; p.armR = 2.35 - Math.sin(w * 5) * 0.08; p.elbowL = 0.95; p.elbowR = 0.95;
      p.headTilt = 0.08 + Math.sin(w * 3) * 0.03; p.bob = Math.abs(Math.sin(w * 3)) * 3; p.lean = 0.03;
      break;
    case 'laugh':
      p.armL = 0.5 + Math.sin(w * 6) * 0.18; p.armR = 0.5 - Math.sin(w * 6) * 0.18; p.elbowL = 0.7; p.elbowR = 0.7;
      p.bob = Math.abs(Math.sin(w * 6)) * 6; p.headTilt = -0.07 + Math.sin(w * 6) * 0.035; p.lean = -0.02;
      break;
    case 'sleep':
      p.sit = 1; p.headTilt = 0.22 + Math.sin(w * 0.7) * 0.025; p.armL = 0.3; p.armR = 0.3; p.elbowL = 0.5; p.elbowR = 0.5;
      p.bob = Math.sin(w * 0.8) * 2.5;
      break;
    case 'turnHead':
      p.headTurn = Math.sin(w * 1.3); p.headTilt = Math.sin(w * 1.3) * 0.04; p.armL = -0.05; p.armR = -0.05;
      p.bob = Math.sin(w * 1.1) * 1.2;
      break;
    case 'talk':
      p.armR = 0.85 + Math.sin(w * 2.6) * 0.34; p.elbowR = 0.8 + Math.sin(w * 2.6 + 1) * 0.28;
      p.armL = 0.34 + Math.sin(w * 2.1 + 2) * 0.16; p.elbowL = 0.5 + Math.sin(w * 2.1) * 0.12;
      p.headTilt = Math.sin(w * 1.5) * 0.045; p.bob = Math.abs(Math.sin(w * 2.6)) * 2.2; p.headTurn = Math.sin(w * 0.9) * 0.12;
      break;
    default:
      p.bob = Math.sin(w * 1.05) * 2; p.armL = -0.08 + Math.sin(w * 1.05) * 0.05; p.armR = 0.08 - Math.sin(w * 1.05) * 0.05;
      p.headTilt = Math.sin(w * 0.6 + phase) * 0.025;
  }
  return p;
}

export function blendLimb(a: LimbPose, b: LimbPose, k: number): LimbPose {
  const t = clamp(k, 0, 1);
  const out: LimbPose = { ...a };
  for (const key of Object.keys(b) as (keyof LimbPose)[]) {
    out[key] = (a[key] ?? 0) + ((b[key] ?? 0) - (a[key] ?? 0)) * t;
  }
  return out;
}

export interface CharacterDrawOptions {
  x: number; y: number; scale: number; facing?: 1 | -1;
  action: ActionKind; actionTime: number; phase?: number;
  limb?: LimbPose;
  emotion?: string;
  mouthOpen?: number; mouthShape?: VowelShape | 'closed';
  speaking?: boolean;
  blink?: boolean;
  nameTag?: string;
  dim?: number;
}

export function drawVillageCharacter(ctx: CanvasRenderingContext2D, resident: Resident, opts: CharacterDrawOptions) {
  const look = resident.look;
  const isFemale = resident.gender === 'female';
  const isChild = resident.age < 16;
  const isElder = resident.age >= 58;
  const childScale = isChild ? 0.74 : 1;
  const limb = opts.limb || actionLimb(opts.action, opts.actionTime, opts.phase || 0);
  const face = faceFromEmotion(opts.emotion || 'neutral');
  const joy = face === 'happy' || opts.action === 'laugh';
  const sad = face === 'sad' || opts.action === 'cry' || (face === 'scared' && false);
  const angry = face === 'angry';
  const surprised = face === 'surprised';
  const scared = face === 'scared';
  const sleeping = opts.action === 'sleep';
  const actName = opts.action;
  const skin = look.skin;
  const skinShade = shade(skin, -0.14);
  const primary = look.outfitPrimary;
  const primaryDark = shade(primary, -0.16);
  const accentCol = look.outfitAccent;
  const headCol = isFemale ? accentCol : (look.topiColor || accentCol);
  const S = opts.scale * childScale;
  const R = isChild ? 27 : 31;
  const hashStr = (s: string) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); };
  const lookSeed = hashStr((resident.id || '') + (resident.name || ''));
  const style = look.style ?? (isFemale ? (isChild ? 'frock' : 'saree') : isChild ? 'kurta' : (isElder || lookSeed % 3 === 0 ? 'panjabi' : 'lungi'));
  const hairCol = '#1E1717';
  const torso = isChild ? 50 : 72;
  const legLen = isChild ? 44 : 72;
  const shoulderW = isChild ? 25 : 34;
  const hipW = isChild ? 18 : 25;
  const armLen = isChild ? 46 : 62;
  const hipY = -(legLen - 6);
  const shoulderY = hipY - torso;
  const headY = shoulderY - R * 0.95;
  const sit = limb.sit;
  const sitDrop = sit * (isChild ? 32 : 42);
  const bodyY = limb.bob + sitDrop * 0.5;

  ctx.save();
  ctx.translate(opts.x, opts.y - limb.jump);
  ctx.scale((opts.facing || 1) * S, S);
  if (opts.dim) ctx.globalAlpha = clamp(1 - opts.dim, 0.25, 1);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Ground shadow.
  ctx.beginPath();
  ctx.ellipse(0, 8, (isChild ? 46 : 62) - limb.jump * 0.25, 14, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(24,18,34,0.22)';
  ctx.fill();

  ctx.translate(0, bodyY);
  ctx.rotate(limb.lean + (opts.action === 'walk' ? Math.sin(opts.actionTime * 6.8 + (opts.phase || 0)) * 0.018 : 0));

  const drawLimb = (x0: number, y0: number, rot: number, bend: number, len: number, w: number, col: string, endCol: string, endR: number, outlineW = 5) => {
    ctx.save();
    ctx.translate(x0, y0);
    ctx.rotate(rot);
    // Upper segment.
    rr(ctx, -w / 2, -w * 0.2, w, len * 0.56 + w * 0.2, w / 2);
    ctx.fillStyle = col; ctx.fill(); ink(ctx, outlineW);
    // Lower segment.
    ctx.translate(0, len * 0.52);
    ctx.rotate(bend);
    rr(ctx, -w / 2, -w * 0.2, w, len * 0.56 + w * 0.2, w / 2);
    ctx.fillStyle = col; ctx.fill(); ink(ctx, outlineW);
    // End (hand or shoe).
    ctx.translate(0, len * 0.56 + w * 0.1);
    if (endR > 0) {
      circle(ctx, 0, 0, endR);
      ctx.fillStyle = endCol; ctx.fill(); ink(ctx, outlineW - 0.5);
    }
    ctx.restore();
  };

  // ------- Legs (behind body) -------
  const legW = isChild ? 18 : 22;
  const legCol = style === 'lungi' ? skin : mix(primary, '#2B3350', 0.35);
  // For sitting, legs fold outward and forward in a simple cross-legged shape.
  for (const side of [-1, 1] as const) {
    const legRot = sit > 0.05
      ? side * (Math.PI / 2 - 0.12) * sit + side * 0.08
      : side * 0.07 + (side === -1 ? limb.legL : limb.legR) * 0.55;
    const bend = sit > 0.05
      ? -side * 1.35 * sit
      : side * 0.08 + (side === -1 ? limb.kneeL : limb.kneeR);
    drawLimb(side * hipW, hipY + 4, legRot, bend, legLen, legW, legCol, '#8B5A3C', 11, 4.8);
  }

  // ------- Torso / outfit -------
  const hemY = hipY + (isChild ? 20 : 34) + sitDrop * 0.45;
  const topY = shoulderY - 4;
  const bodyW = isChild ? 40 : 50;
  if (isFemale) {
    // Long tunic / saree drape.
    ctx.beginPath();
    ctx.moveTo(-shoulderW - 8, topY + 16);
    ctx.quadraticCurveTo(-bodyW - 12, topY + 40, -bodyW - 6, hemY);
    ctx.quadraticCurveTo(0, hemY + 14, bodyW + 6, hemY);
    ctx.quadraticCurveTo(bodyW + 12, topY + 40, shoulderW + 8, topY + 16);
    ctx.quadraticCurveTo(0, topY - 10, -shoulderW - 8, topY + 16);
    ctx.closePath();
    ctx.fillStyle = primary; ctx.fill(); ink(ctx, 5.5);
    // Saree / dupatta accent drape.
    ctx.beginPath();
    ctx.moveTo(-shoulderW - 6, topY + 20);
    ctx.quadraticCurveTo(-8, topY + 44, shoulderW + 2, topY + 34);
    ctx.quadraticCurveTo(16, topY + 96, -bodyW + 6, hemY - 6);
    ctx.lineTo(-bodyW - 4, hemY);
    ctx.quadraticCurveTo(-bodyW - 10, topY + 46, -shoulderW - 6, topY + 20);
    ctx.closePath();
    ctx.fillStyle = accentCol; ctx.fill(); ink(ctx, 4.6);
    // Little pattern dots on border.
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    for (let i = 0; i < 4; i++) { circle(ctx, -bodyW + 4 + i * 2, hemY - 16 - i * 14, 2.6); ctx.fill(); }
  } else if (style === 'lungi') {
    // Sleeveless ganjee / vest with a checked lungi wrapped at the waist.
    ctx.beginPath();
    ctx.moveTo(-shoulderW + 4, topY + 8);
    ctx.quadraticCurveTo(0, topY - 6, shoulderW - 4, topY + 8);
    ctx.quadraticCurveTo(bodyW + 6, topY + 34, bodyW + 2, hemY - 8);
    ctx.quadraticCurveTo(0, hemY + 6, -bodyW - 2, hemY - 8);
    ctx.quadraticCurveTo(-bodyW - 6, topY + 34, -shoulderW + 4, topY + 8);
    ctx.closePath();
    ctx.fillStyle = primary; ctx.fill(); ink(ctx, 5.5);
    // Vest neckline.
    ctx.beginPath(); ctx.moveTo(-14, topY + 6); ctx.quadraticCurveTo(0, topY + 28, 14, topY + 6); ink(ctx, 4.2);
    // Lungi wrap over waist and legs.
    ctx.beginPath();
    ctx.moveTo(-bodyW - 6, hemY - 10);
    ctx.quadraticCurveTo(0, hemY - 2, bodyW + 6, hemY - 10);
    ctx.lineTo(bodyW + 12, hipY + legLen * 0.88);
    ctx.quadraticCurveTo(0, hipY + legLen * 0.98, -bodyW - 12, hipY + legLen * 0.88);
    ctx.closePath();
    ctx.fillStyle = accentCol; ctx.fill(); ink(ctx, 5.2);
    // Checked stripes on the lungi.
    ctx.save(); ctx.clip();
    ctx.strokeStyle = alphaInk(accentCol); ctx.lineWidth = 3;
    for (let i = -3; i < 4; i++) { ctx.beginPath(); ctx.moveTo(i * 20, hemY - 24); ctx.lineTo(i * 20 + 12, hipY + legLen + 6); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(-bodyW - 14, hemY + 20); ctx.lineTo(bodyW + 14, hemY + 20); ctx.stroke();
    ctx.restore();
  } else {
    // Panjabi / kurta.
    ctx.beginPath();
    ctx.moveTo(-shoulderW - 8, topY + 14);
    ctx.quadraticCurveTo(-bodyW - 8, topY + 36, -bodyW - 6, hemY);
    ctx.quadraticCurveTo(0, hemY + 12, bodyW + 6, hemY);
    ctx.quadraticCurveTo(bodyW + 8, topY + 36, shoulderW + 8, topY + 14);
    ctx.quadraticCurveTo(0, topY - 8, -shoulderW - 8, topY + 14);
    ctx.closePath();
    ctx.fillStyle = primary; ctx.fill(); ink(ctx, 5.5);
    // Collar / placket.
    ctx.beginPath(); ctx.moveTo(0, topY + 4); ctx.lineTo(0, hemY - 6); ink(ctx, 3.4, alphaInk(accentCol));
    ctx.beginPath(); ctx.moveTo(-11, topY + 6); ctx.quadraticCurveTo(0, topY + 22, 11, topY + 6); ink(ctx, 4.2);
    for (let i = 0; i < 3; i++) { circle(ctx, 0, topY + 34 + i * 22, 3.2); ctx.fillStyle = accentCol; ctx.fill(); ink(ctx, 1.8); }
    // Kurta side slit.
    ctx.beginPath(); ctx.moveTo(-bodyW + 2, hemY - 22); ctx.lineTo(-bodyW + 4, hemY - 2); ink(ctx, 3);
  }
  // Child frock flair (if girl under 10) – small accent ribbon.
  if (isChild && isFemale) {
    ctx.beginPath(); ctx.moveTo(-bodyW, hemY - 8); ctx.quadraticCurveTo(0, hemY + 4, bodyW, hemY - 8); ink(ctx, 6, accentCol);
  }

  // ------- Head -------
  ctx.save();
  ctx.translate(0, shoulderY - 8);
  ctx.rotate(limb.headTilt);
  ctx.translate(0, -(shoulderY - 8));
  // Neck.
  rr(ctx, -R * 0.3, shoulderY - 10, R * 0.6, 20, 8);
  ctx.fillStyle = skinShade; ctx.fill(); ink(ctx, 4.6);
  const hx = limb.headTurn * 5;
  const hy = headY - (sleeping ? 3 : 0);

  if (isFemale) {
    // Black hair: bun behind the head, side locks, then the face on top.
    ctx.beginPath();
    ctx.arc(hx + R * 0.98, hy - R * 0.1, R * 0.44, 0, Math.PI * 2);
    ctx.fillStyle = hairCol; ctx.fill(); ink(ctx, 4.8);
    ctx.beginPath();
    ctx.ellipse(hx, hy - R * 0.34, R * 1.1, R * 0.96, 0, 0, Math.PI * 2);
    ctx.fillStyle = hairCol; ctx.fill(); ink(ctx, 5.2);
    // Face.
    ctx.beginPath();
    ctx.ellipse(hx, hy, R * 0.92, R * 0.98, 0, 0, Math.PI * 2);
    ctx.fillStyle = skin; ctx.fill(); ink(ctx, 5.4);
    // Side-parted hair over the forehead.
    ctx.beginPath();
    ctx.moveTo(hx - R * 0.95, hy - R * 0.16);
    ctx.quadraticCurveTo(hx - R * 0.92, hy - R * 1.14, hx, hy - R * 1.12);
    ctx.quadraticCurveTo(hx + R * 0.92, hy - R * 1.14, hx + R * 0.95, hy - R * 0.16);
    ctx.quadraticCurveTo(hx + R * 0.7, hy - R * 0.6, hx + R * 0.22, hy - R * 0.6);
    ctx.quadraticCurveTo(hx - R * 0.34, hy - R * 0.52, hx - R * 0.66, hy - R * 0.34);
    ctx.closePath();
    ctx.fillStyle = hairCol; ctx.fill(); ink(ctx, 5);
    // Small red bindi.
    circle(ctx, hx, hy - R * 0.42, R * 0.075);
    ctx.fillStyle = '#D9303E'; ctx.fill();
    // Gold nose ring.
    circle(ctx, hx + R * 0.1, hy + R * 0.28, R * 0.08);
    ctx.strokeStyle = '#F2C14E'; ctx.lineWidth = 2.6; ctx.stroke();
  } else {
    // Ears.
    for (const side of [-1, 1]) {
      circle(ctx, hx + side * R * 0.98, hy + 2, R * 0.2); ctx.fillStyle = skin; ctx.fill(); ink(ctx, 4.4);
    }
    // Face.
    ctx.beginPath();
    ctx.ellipse(hx, hy, R * 0.94, R * 1.0, 0, 0, Math.PI * 2);
    ctx.fillStyle = skin; ctx.fill(); ink(ctx, 5.4);
    // Black hair with a side sweep.
    ctx.beginPath();
    ctx.moveTo(hx - R * 0.98, hy - R * 0.16);
    ctx.quadraticCurveTo(hx - R * 0.98, hy - R * 1.24, hx, hy - R * 1.2);
    ctx.quadraticCurveTo(hx + R * 0.98, hy - R * 1.24, hx + R * 0.98, hy - R * 0.16);
    ctx.quadraticCurveTo(hx + R * 0.74, hy - R * 0.6, hx + R * 0.34, hy - R * 0.64);
    ctx.quadraticCurveTo(hx - R * 0.3, hy - R * 0.54, hx - R * 0.6, hy - R * 0.6);
    ctx.quadraticCurveTo(hx - R * 0.84, hy - R * 0.54, hx - R * 0.98, hy - R * 0.16);
    ctx.closePath();
    ctx.fillStyle = hairCol; ctx.fill(); ink(ctx, 5.2);
    if (isElder) {
      ctx.strokeStyle = 'rgba(235,235,235,0.65)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(hx - R * 0.5, hy - R * 0.86); ctx.lineTo(hx - R * 0.26, hy - R * 0.9); ctx.moveTo(hx + R * 0.3, hy - R * 0.9); ctx.lineTo(hx + R * 0.54, hy - R * 0.82); ctx.stroke();
    }
  }

  // Cheeks.
  if (!sleeping) {
    ctx.fillStyle = joy ? 'rgba(232,121,106,0.42)' : 'rgba(232,121,106,0.26)';
    for (const side of [-1, 1]) { ctx.beginPath(); ctx.ellipse(hx + side * R * 0.5, hy + R * 0.32, R * 0.2, R * 0.12, 0, 0, Math.PI * 2); ctx.fill(); }
  }

  // Eyebrows (angry pinches in, sad/scared lift the inner ends, surprise raises both).
  const browY = hy - R * 0.2;
  const browTilt = angry ? 0.42 : sad ? -0.24 : scared ? -0.32 : surprised ? -0.2 : joy ? 0.06 : 0;
  const talkingEmphasis = opts.speaking && (opts.mouthOpen ?? 0) > 0.55 ? -2.5 : 0;
  const browRaise = (surprised ? -6 : scared ? -5 : joy ? -2.5 : 0) + talkingEmphasis;
  ctx.strokeStyle = OUT; ctx.lineWidth = 4.2; ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    const bx = hx + side * R * 0.4;
    ctx.beginPath();
    ctx.moveTo(bx - R * 0.22, browY + browRaise + side * browTilt * 6);
    ctx.quadraticCurveTo(bx, browY + browRaise - 5 - (joy ? 3 : 0), bx + R * 0.22, browY + browRaise - side * browTilt * 6);
    ctx.stroke();
  }

  // Eyes: a deterministic blink every ~3.5 seconds, wide for surprise, tiny pupils for fear.
  const blinkPh = (opts.actionTime * 0.85 + (opts.phase || 0) * 0.41 + 0.6) % 3.6;
  const blink = opts.blink || blinkPh < 0.13;
  for (const side of [-1, 1]) {
    const ex = hx + side * R * 0.4;
    const ey = hy + 0;
    if (sleeping || opts.action === 'laugh' || blink) {
      ctx.beginPath();
      if (sad || sleeping) ctx.moveTo(ex - R * 0.22, ey); else ctx.moveTo(ex - R * 0.22, ey + 2);
      if (joy || blink) ctx.quadraticCurveTo(ex, ey - R * 0.24, ex + R * 0.22, ey + 2);
      else ctx.quadraticCurveTo(ex, ey + R * 0.12, ex + R * 0.22, ey);
      ink(ctx, 4.6);
    } else {
      const wide = surprised ? 1.25 : scared ? 1.32 : joy ? 1.08 : 1.04;
      ctx.beginPath();
      ctx.ellipse(ex, ey, R * 0.22 * wide, R * 0.24 * wide, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF'; ctx.fill(); ink(ctx, 4.6);
      ctx.fillStyle = OUT;
      const pupil = R * (scared ? 0.085 : 0.12) * wide;
      circle(ctx, ex + side * 1.5 + limb.headTurn * 2.5 + (scared ? -side * 1.5 : 0), ey + (sad ? 2 : 0) + (scared ? -1 : 0), pupil);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      circle(ctx, ex + side * 1.5 + limb.headTurn * 2.5 - 2.4, ey - 2.8, R * 0.05);
      ctx.fill();
      // Thick kohl-like upper lash line with an outer wing.
      ctx.strokeStyle = OUT; ctx.lineWidth = 4.2; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ex - side * R * 0.18 * wide, ey - R * 0.22 * wide);
      ctx.quadraticCurveTo(ex + side * R * 0.06, ey - R * 0.33 * wide, ex + side * R * 0.26 * wide, ey - R * 0.18 * wide);
      ctx.stroke();
      if (sad) {
        // Droopy upper lid.
        ctx.beginPath(); ctx.moveTo(ex - R * 0.24, ey - R * 0.12); ctx.lineTo(ex + R * 0.24, ey - R * 0.04); ink(ctx, 3.4);
      }
      if (scared) {
        // Raised lower lid line for fear.
        ctx.beginPath(); ctx.moveTo(ex - R * 0.18, ey + R * 0.26); ctx.quadraticCurveTo(ex, ey + R * 0.18, ex + R * 0.18, ey + R * 0.26); ink(ctx, 2.6);
      }
    }
  }
  // Sweat drop for fear.
  if (scared) {
    const sy2 = hy - R * 0.55 + ((opts.actionTime * 24) % 14);
    ctx.fillStyle = 'rgba(107,183,255,0.9)';
    ctx.beginPath();
    ctx.moveTo(hx + R * 0.95, sy2 - 8);
    ctx.quadraticCurveTo(hx + R * 0.95 + 6, sy2 + 2, hx + R * 0.95, sy2 + 6);
    ctx.quadraticCurveTo(hx + R * 0.95 - 6, sy2 + 2, hx + R * 0.95, sy2 - 8);
    ctx.fill(); ink(ctx, 2.2);
  }

  // Tears for cry / sad.
  if (opts.action === 'cry' || sad) {
    ctx.fillStyle = 'rgba(107,183,255,0.9)';
    for (const side of [-1, 1]) {
      const ty = hy + R * 0.18 + ((opts.actionTime * 46 + (side + 1) * 9) % 26);
      ctx.beginPath();
      ctx.moveTo(hx + side * R * 0.42, ty - 7);
      ctx.quadraticCurveTo(hx + side * R * 0.42 + 5, ty + 2, hx + side * R * 0.42, ty + 5);
      ctx.quadraticCurveTo(hx + side * R * 0.42 - 5, ty + 2, hx + side * R * 0.42, ty - 7);
      ctx.fill(); ink(ctx, 2.2);
    }
  }

  // Nose.
  ctx.strokeStyle = OUT; ctx.lineWidth = 3.2;
  ctx.beginPath(); ctx.moveTo(hx, hy + R * 0.14); ctx.quadraticCurveTo(hx - 4, hy + R * 0.3, hx + 2, hy + R * 0.32); ctx.stroke();

  // Beard.
  if (look.hasBeard && !isFemale) {
    ctx.beginPath();
    ctx.moveTo(hx - R * 0.72, hy + R * 0.36);
    ctx.quadraticCurveTo(hx - R * 0.3, hy + R * 0.8, hx, hy + R * 0.86);
    ctx.quadraticCurveTo(hx + R * 0.3, hy + R * 0.8, hx + R * 0.72, hy + R * 0.36);
    ctx.quadraticCurveTo(hx + R * 0.4, hy + R * 0.64, hx, hy + R * 0.52);
    ctx.quadraticCurveTo(hx - R * 0.4, hy + R * 0.64, hx - R * 0.72, hy + R * 0.36);
    ctx.closePath();
    ctx.fillStyle = look.beardColor || '#EDE8DE'; ctx.fill(); ink(ctx, 3.8);
    // Moustache.
    ctx.beginPath(); ctx.moveTo(hx - R * 0.36, hy + R * 0.46); ctx.quadraticCurveTo(hx, hy + R * 0.34, hx + R * 0.36, hy + R * 0.46); ink(ctx, 6);
  }

  // Mouth.
  const mOpen = clamp(opts.mouthOpen ?? 0, 0, 1);
  const my = hy + R * 0.56;
  const mw = R * 0.36;
  ctx.save();
  if (opts.speaking && mOpen > 0.06) {
    const shape = opts.mouthShape && opts.mouthShape !== 'closed' ? opts.mouthShape : 'A';
    const openH = (4 + mOpen * R * 0.42) * (shape === 'M' ? 0.45 : shape === 'A' || shape === 'O' ? 1.1 : 0.8);
    const openW = mw * (shape === 'O' || shape === 'U' ? 0.72 : shape === 'I' || shape === 'E' ? 0.95 : 1.08);
    ctx.beginPath();
    ctx.ellipse(hx, my + openH * 0.2, openW, openH, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#5A2430'; ctx.fill(); ink(ctx, 3.6);
    // Tongue.
    ctx.beginPath();
    ctx.ellipse(hx, my + openH * 0.66, openW * 0.58, openH * 0.38, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#E56A78'; ctx.fill();
    if (mOpen > 0.4) {
      ctx.fillStyle = '#FFF7EE';
      rr(ctx, hx - openW * 0.55, my + openH * 0.06, openW * 1.1, Math.max(2, openH * 0.26), 2); ctx.fill();
    }
  } else if (opts.speaking && mOpen > 0.01) {
    ctx.beginPath(); ctx.ellipse(hx, my + 1, mw * 0.62, 4, 0, 0, Math.PI * 2); ctx.fillStyle = '#5A2430'; ctx.fill(); ink(ctx, 3);
  } else if (joy) {
    // Big warm smile / laugh.
    ctx.beginPath();
    ctx.moveTo(hx - mw, my - 2);
    ctx.quadraticCurveTo(hx, my + (opts.action === 'laugh' ? R * 0.42 : R * 0.28), hx + mw, my - 2);
    ctx.quadraticCurveTo(hx, my + 3, hx - mw, my - 2);
    ctx.closePath();
    ctx.fillStyle = '#5A2430'; ctx.fill(); ink(ctx, 3.6);
    if (opts.action === 'laugh') {
      ctx.fillStyle = '#FFF7EE'; rr(ctx, hx - mw * 0.7, my - 1, mw * 1.4, 5, 2); ctx.fill();
      ctx.fillStyle = '#E56A78'; ctx.beginPath(); ctx.ellipse(hx, my + R * 0.2, mw * 0.5, R * 0.1, 0, 0, Math.PI * 2); ctx.fill();
    }
  } else if (sad) {
    ctx.beginPath(); ctx.moveTo(hx - mw * 0.8, my + 5); ctx.quadraticCurveTo(hx, my - 5, hx + mw * 0.8, my + 5); ink(ctx, 4);
  } else if (surprised) {
    ctx.beginPath(); ctx.ellipse(hx, my + 2, R * 0.15, R * 0.2, 0, 0, Math.PI * 2); ctx.fillStyle = '#5A2430'; ctx.fill(); ink(ctx, 3.4);
  } else if (scared) {
    // Small shaky open mouth.
    const shake = Math.sin(opts.actionTime * 16) * 2;
    ctx.beginPath(); ctx.ellipse(hx + shake, my + 2, R * 0.17, R * 0.15, 0, 0, Math.PI * 2); ctx.fillStyle = '#5A2430'; ctx.fill(); ink(ctx, 3.4);
    ctx.fillStyle = '#FFF7EE'; rr(ctx, hx + shake - R * 0.1, my - 3, R * 0.2, 4, 1.5); ctx.fill();
  } else {
    ctx.beginPath(); ctx.moveTo(hx - mw * 0.72, my); ctx.quadraticCurveTo(hx, my + (sleeping ? 0 : R * 0.16), hx + mw * 0.72, my); ink(ctx, 3.8);
  }
  ctx.restore();

  // Glasses.
  if (look.hasGlasses) {
    ctx.strokeStyle = OUT; ctx.lineWidth = 3.2;
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.arc(hx + side * R * 0.4, hy, R * 0.3, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.beginPath(); ctx.moveTo(hx - R * 0.1, hy); ctx.lineTo(hx + R * 0.1, hy); ctx.stroke();
  }
  // Age lines.
  if (look.ageLines) {
    ctx.strokeStyle = 'rgba(42,31,45,0.45)'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(hx - R * 0.28, hy - R * 0.4); ctx.lineTo(hx - R * 0.12, hy - R * 0.44); ctx.moveTo(hx + R * 0.28, hy - R * 0.4); ctx.lineTo(hx + R * 0.12, hy - R * 0.44); ctx.stroke();
  }
  ctx.restore(); // head

  // ------- Arms (sleeves; hands in front later) -------
  const sleeveCol = style === 'lungi' ? skin : primary;
  const armW = isChild ? 15 : 18;
  const shoulderX = shoulderW + 2;
  const armRotL = -limb.armL; // left side mirror
  const armRotR = limb.armR;
  // Draw back arm first? Both arms drawn before torso so they tuck behind the tunic edge.

  // Hand positions in character space (used to place props such as cups, rotis and hoes).
  const hands = { L: { x: 0, y: 0 }, R: { x: 0, y: 0 } };
  const armSy = shoulderY + 8;
  for (const side of [-1, 1] as const) {
    const rot = side === -1 ? armRotL : armRotR;
    const elbow = side === -1 ? limb.elbowL : limb.elbowR;
    const sh = side * shoulderX;
    const a = side * rot;
    const b = side * elbow;
    const L1 = armLen * 0.5;
    const L2 = armLen * 0.52 + armW * 0.08;
    const exP = sh - Math.sin(a) * L1;
    const eyP = armSy + Math.cos(a) * L1;
    hands[side === -1 ? 'L' : 'R'] = { x: exP - Math.sin(a + b) * L2, y: eyP + Math.cos(a + b) * L2 };
    ctx.save();
    ctx.translate(sh, armSy);
    ctx.rotate(a); // positive = raise inward/up
    // Upper sleeve.
    rr(ctx, -armW / 2, -armW * 0.3, armW, armLen * 0.55 + armW * 0.3, armW / 2);
    ctx.fillStyle = sleeveCol; ctx.fill(); ink(ctx, 4.8);
    ctx.translate(0, armLen * 0.5);
    ctx.rotate(b);
    rr(ctx, -armW / 2, -armW * 0.3, armW, armLen * 0.52 + armW * 0.3, armW / 2);
    ctx.fillStyle = sleeveCol; ctx.fill(); ink(ctx, 4.8);
    // Hand.
    ctx.translate(0, armLen * 0.52 + armW * 0.08);
    circle(ctx, 0, 0, isChild ? 8.5 : 10);
    ctx.fillStyle = skin; ctx.fill(); ink(ctx, 4.4);
    if (Math.abs(elbow) < 0.5 && Math.abs(rot) < 1.2) {
      // Resting hand: small finger line.
      ctx.beginPath(); ctx.moveTo(-3, 2); ctx.lineTo(-3, 6); ink(ctx, 2.2);
    }
    ctx.restore();
  }

  // ------- Held props (drawn with the hands, in the same body space) -------
  if (actName === 'eat') {
    // Hand-held roti / luchi.
    const rp = hands.R;
    circle(ctx, rp.x, rp.y - 4, 13);
    ctx.fillStyle = '#F2C66B'; ctx.fill(); ink(ctx, 4);
    circle(ctx, rp.x - 4, rp.y - 8, 4); ctx.fillStyle = '#F7DC9A'; ctx.fill();
    if (mOpen < 0.1) { circle(ctx, rp.x + 2, rp.y - 7, 3); ctx.fillStyle = '#B97A3E'; ctx.fill(); }
  } else if (actName === 'drink') {
    // Clay tea cup / glass held to the mouth.
    const rp = hands.R;
    ctx.save();
    ctx.translate(rp.x, rp.y);
    ctx.rotate(-0.5 - Math.min(0.9, Math.max(0, (limb.armR - 1.9) * 0.9)));
    ctx.fillStyle = '#FFF3DC'; rr(ctx, -11, -22, 22, 28, 5); ctx.fill(); ink(ctx, 4);
    ctx.fillStyle = '#C97B4A'; rr(ctx, -8, -14, 16, 14, 3); ctx.fill();
    ctx.restore();
    // Steam wisps from hot tea.
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 2.6;
    for (let i = 0; i < 2; i++) {
      const ph = (opts.actionTime * 1.2 + i * 0.5) % 1;
      ctx.beginPath();
      ctx.moveTo(rp.x - 4 + i * 8, rp.y - 28 - ph * 16);
      ctx.quadraticCurveTo(rp.x + Math.sin(ph * 6 + i) * 5, rp.y - 36 - ph * 16, rp.x - 4 + i * 8, rp.y - 44 - ph * 16);
      ctx.globalAlpha = 1 - ph;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  } else if (actName === 'cook') {
    // Frying pan in the left hand, spatula in the right hand, steam rising.
    const lp = hands.L;
    const rp = hands.R;
    ctx.save();
    ctx.translate(lp.x, lp.y);
    ctx.rotate(0.15 + Math.sin(opts.actionTime * 2.6) * 0.05);
    ctx.strokeStyle = OUT; ctx.lineWidth = 13; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 22); ctx.stroke();
    ctx.strokeStyle = '#7A4B32'; ctx.lineWidth = 8; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0, 24, 46, 15, 0, 0, Math.PI * 2); ctx.fillStyle = '#3A3440'; ctx.fill(); ink(ctx, 4.6);
    ctx.beginPath(); ctx.ellipse(0, 21, 38, 9, 0, 0, Math.PI * 2); ctx.fillStyle = '#E8A23A'; ctx.fill();
    // Vegetable pieces in the pan.
    for (let i = 0; i < 4; i++) { circle(ctx, -22 + i * 14 + Math.sin(opts.actionTime * 3 + i) * 4, 18 + (i % 2) * 3, 4); ctx.fillStyle = i % 2 ? '#E2574C' : '#7CCB58'; ctx.fill(); }
    ctx.restore();
    ctx.save();
    ctx.translate(rp.x, rp.y);
    ctx.rotate(-0.55 + Math.cos(opts.actionTime * 2.6) * 0.16);
    ctx.strokeStyle = OUT; ctx.lineWidth = 9; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(12, 54); ctx.stroke();
    ctx.strokeStyle = '#C9A15C'; ctx.lineWidth = 5; ctx.stroke();
    rr(ctx, 4, 50, 20, 14, 4); ctx.fillStyle = '#B0B6C0'; ctx.fill(); ink(ctx, 3.6);
    ctx.restore();
    // Steam over the pan.
    for (let i = 0; i < 3; i++) {
      const ph = (opts.actionTime * 0.7 + i * 0.33) % 1;
      ctx.fillStyle = `rgba(255,255,255,${0.6 * (1 - ph)})`;
      circle(ctx, lp.x - 18 + i * 18 + Math.sin(ph * 7 + i) * 8, lp.y + 6 - ph * 64, 6 + ph * 9);
      ctx.fill();
    }
  } else if (actName === 'farm') {
    // Hoe (kodal) gripped by both hands: long wooden handle with an iron blade.
    const rp = hands.R;
    const lp = hands.L;
    const rot = 0.42 + Math.sin(opts.actionTime * 4.4) * 0.34 + (limb.lean - 0.2) * 0.6;
    ctx.save();
    ctx.translate(rp.x, rp.y);
    ctx.rotate(rot);
    ctx.strokeStyle = OUT; ctx.lineWidth = 13; ctx.beginPath(); ctx.moveTo(0, 62); ctx.lineTo(0, -108); ctx.stroke();
    ctx.strokeStyle = '#A86A42'; ctx.lineWidth = 8; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-26, -108); ctx.lineTo(8, -108); ctx.lineTo(8, -74); ctx.closePath();
    ctx.fillStyle = '#B0B6C0'; ctx.fill(); ink(ctx, 4.6);
    ctx.restore();
    // Left hand sits on the handle lower down.
    ctx.save();
    ctx.translate(lp.x, lp.y);
    ctx.rotate(rot * 0.6);
    ctx.strokeStyle = OUT; ctx.lineWidth = 11; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -22); ctx.stroke();
    ctx.strokeStyle = '#A86A42'; ctx.lineWidth = 7; ctx.stroke();
    ctx.restore();
    // Soil chips flying on the down stroke.
    const hit = Math.max(0, -Math.sin(opts.actionTime * 4.4 + 0.6));
    if (hit > 0.4) {
      for (let i = 0; i < 4; i++) {
        const d = (hit - 0.4) * 60 + i * 9;
        circle(ctx, hands.R.x - 46 - i * 8 + Math.sin(i * 2) * 12, hipY + 22 - d, 4.5);
        ctx.fillStyle = '#7A4B32'; ctx.fill(); ink(ctx, 2.4);
      }
    }
  } else if (actName === 'carry') {
    // Wicker basket of vegetables balanced on the head; both hands steady it.
    const bY = hy - R * 1.5 - 4;
    ctx.save();
    ctx.translate(hx, bY + Math.sin(opts.actionTime * 5.8) * 1.6);
    ctx.beginPath(); ctx.moveTo(-46, -6); ctx.lineTo(46, -6); ctx.lineTo(34, 34); ctx.lineTo(-34, 34); ctx.closePath();
    ctx.fillStyle = '#C99A5B'; ctx.fill(); ink(ctx, 5.2);
    ctx.strokeStyle = 'rgba(42,31,45,0.3)'; ctx.lineWidth = 2.6;
    for (let i = 1; i < 3; i++) { ctx.beginPath(); ctx.moveTo(-42 + i * 6, -6 + i * 12); ctx.lineTo(42 - i * 6, -6 + i * 12); ctx.stroke(); }
    // Veggies peeking out.
    for (const [vx, col] of [[-26, '#E2574C'], [-6, '#7CCB58'], [14, '#F2A23B'], [30, '#7C4DBA']] as [number, string][]) {
      circle(ctx, vx, -10, 11); ctx.fillStyle = col; ctx.fill(); ink(ctx, 3.6);
    }
    ctx.restore();
  }


  // Sleeping "Z z" marks.
  if (sleeping) {
    ctx.save();
    ctx.scale(opts.facing || 1, 1); // keep text readable
    const zt = (opts.actionTime * 0.55) % 1;
    ctx.fillStyle = `rgba(255,255,255,${0.9 - zt * 0.6})`;
    ctx.font = `700 ${18 + zt * 10}px ${BN_FONT}`;
    ctx.fillText('Z', 42 + zt * 26, headY - 36 - zt * 46);
    ctx.font = `700 ${13 + zt * 8}px ${BN_FONT}`;
    ctx.fillText('z', 74 + zt * 18, headY - 16 - zt * 34);
    ctx.restore();
  }

  // Optional name tag (used only in editor previews).
  if (opts.nameTag) {
    ctx.save();
    ctx.scale(opts.facing || 1, 1);
    ctx.font = `600 20px ${BN_FONT}`;
    ctx.textAlign = 'center';
    const w = ctx.measureText(opts.nameTag).width + 22;
    ctx.fillStyle = 'rgba(12,10,20,0.72)';
    rr(ctx, -w / 2, headY - 82, w, 30, 10); ctx.fill();
    ctx.fillStyle = '#FFF3DC';
    ctx.fillText(opts.nameTag, 0, headY - 61);
    ctx.restore();
  }
  ctx.restore();
}

function alphaInk(col: string) {
  return mix(col, '#2A1F2D', 0.45);
}

/* ------------------------------- Subtitles --------------------------------- */

export function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines = 2): string[] {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(test).width <= maxWidth || !cur) cur = test;
    else {
      lines.push(cur);
      cur = w;
      if (lines.length === maxLines) break;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  if (lines.length === maxLines) {
    // Ellipsis if leftover words.
    const used = lines.join(' ').split(/\s+/).length;
    if (used < words.length) {
      let last = lines[maxLines - 1];
      while (last.length > 4 && ctx.measureText(last + '…').width > maxWidth) last = last.slice(0, -1);
      lines[maxLines - 1] = last + '…';
    }
  }
  return lines;
}

export function drawSubtitle(ctx: CanvasRenderingContext2D, text: string, opts: { speaker?: string; alpha?: number; y?: number } = {}) {
  const clean = correctBengali(String(text || '').trim());
  if (!clean) return;
  const a = clamp(opts.alpha ?? 1, 0, 1);
  if (a <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = a;
  const fontSize = 32;
  ctx.font = `600 ${fontSize}px ${BN_FONT}`;
  const lines = wrapText(ctx, clean, 1060, 2);
  const lineH = 44;
  const padX = 28;
  const boxH = lines.length * lineH + (opts.speaker ? 30 : 0) + 24;
  let maxW = 0;
  for (const l of lines) maxW = Math.max(maxW, ctx.measureText(l).width);
  const boxW = Math.min(1140, maxW + padX * 2);
  const y = opts.y ?? 648;
  const x = (VW - boxW) / 2;
  const top = y - boxH;
  ctx.fillStyle = 'rgba(14,11,22,0.82)';
  rr(ctx, x, top, boxW, boxH, 16); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)'; ctx.lineWidth = 2; ctx.stroke();
  let ty = top + 14;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  if (opts.speaker) {
    ctx.font = `600 20px ${BN_FONT}`;
    ctx.fillStyle = '#FFD166';
    ctx.fillText(correctTitle(opts.speaker), VW / 2, ty);
    ty += 30;
  }
  ctx.font = `600 ${fontSize}px ${BN_FONT}`;
  ctx.fillStyle = '#FFF8EC';
  for (const l of lines) {
    ctx.fillText(l, VW / 2, ty);
    ty += lineH;
  }
  ctx.restore();
}

export function drawTitleCard(ctx: CanvasRenderingContext2D, title: string, logline: string, alpha: number, styleNameBn: string) {
  const a = clamp(alpha, 0, 1);
  if (a <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = a;
  // Warm translucent band over the village scene.
  const grad = ctx.createLinearGradient(0, 120, 0, 620);
  grad.addColorStop(0, 'rgba(14,11,22,0)');
  grad.addColorStop(0.22, 'rgba(14,11,22,0.82)');
  grad.addColorStop(0.78, 'rgba(14,11,22,0.82)');
  grad.addColorStop(1, 'rgba(14,11,22,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 90, VW, 560);

  // Decorative frame lines + marigold dots.
  ctx.strokeStyle = 'rgba(255,209,102,0.8)'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(250, 220); ctx.lineTo(470, 220); ctx.moveTo(810, 220); ctx.lineTo(1030, 220); ctx.stroke();
  for (let i = 0; i < 5; i++) {
    for (const dir of [-1, 1]) {
      const x = 640 + dir * (36 + i * 22);
      ctx.fillStyle = i % 2 ? '#FF9A62' : '#FFD166';
      circle(ctx, x, 220, 7); ctx.fill();
    }
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const cleanTitle = correctTitle(title || 'বাংলা গ্রাম কার্টুন গল্প');
  let size = 68;
  ctx.font = `700 ${size}px ${BN_FONT}`;
  while (ctx.measureText(cleanTitle).width > 1000 && size > 38) {
    size -= 4;
    ctx.font = `700 ${size}px ${BN_FONT}`;
  }
  // Text shadow + fill.
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillText(cleanTitle, 640, 300 + 5, 1040);
  ctx.fillStyle = '#FFF6E4';
  ctx.fillText(cleanTitle, 640, 300, 1040);
  // Divider.
  ctx.fillStyle = '#FF7A66';
  rr(ctx, 590, 348, 100, 6, 3); ctx.fill();
  if (logline) {
    ctx.font = `500 27px ${BN_FONT}`;
    ctx.fillStyle = '#EDE3D2';
    const lines = wrapText(ctx, correctBengali(logline), 880, 2);
    let ly = 394;
    for (const l of lines) { ctx.fillText(l, 640, ly); ly += 38; }
  }
  ctx.font = `600 21px ${BN_FONT}`;
  ctx.fillStyle = '#FFD166';
  ctx.fillText(correctTitle(styleNameBn || 'বাংলা গ্রাম কার্টুন গল্প'), 640, 500);
  ctx.font = `500 18px ${BN_FONT}`;
  ctx.fillStyle = 'rgba(255,255,255,0.62)';
  ctx.fillText('Toonova · original village cartoon story', 640, 534);
  ctx.restore();
}

/* ---------------------------- Scene frame render ---------------------------- */

export interface DialogueSlot {
  index: number;
  lineIndex: number;
  speaker: string;
  residentId?: string;
  text: string;
  emotion: string;
  action?: string;
  start: number;
  duration: number;
  isNarration?: boolean;
}

export interface SceneRenderContext {
  residents: Map<string, Resident>;
  dialogue: DialogueSlot[];
  showTitleCard?: boolean;
  burnSubtitles?: boolean;
  title?: string;
  logline?: string;
  styleNameBn?: string;
  sceneCount?: number;
}

function hashStr(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export function renderPlanSceneFrame(
  ctx: CanvasRenderingContext2D,
  scene: PlanScene,
  localTime: number,
  rc: SceneRenderContext,
) {
  const t = Math.max(0, localTime);
  const loc = VILLAGE_LOCATIONS.find((l) => l.id === scene.locationId) || VILLAGE_LOCATIONS[0];
  drawVillageLocation(ctx, loc.id, t);

  // Cast on screen.
  const cast: Resident[] = [];
  for (const id of scene.characterIds) {
    const r = rc.residents.get(id);
    if (r) cast.push(r);
  }
  if (!cast.length && rc.residents.size) {
    const first = rc.residents.values().next().value as Resident | undefined;
    if (first) cast.push(first);
  }
  const onStage = cast.slice(0, 4);
  const n = onStage.length;
  const positions: Record<number, { xs: number[]; scales: number[] }> = {
    0: { xs: [640], scales: [1.7] },
    1: { xs: [640], scales: [1.85] },
    2: { xs: [455, 825], scales: [1.72, 1.72] },
    3: { xs: [365, 640, 915], scales: [1.6, 1.72, 1.6] },
    4: { xs: [280, 520, 760, 1000], scales: [1.5, 1.62, 1.62, 1.5] },
  };
  const layout = positions[n] || positions[2];
  const sceneActions = (scene.actions || []).map(normalizeAction).filter((a): a is ActionKind => !!a);
  const dialogue = rc.dialogue || [];
  const activeSlot = dialogue.find((d) => !d.isNarration && t >= d.start && t < d.start + d.duration);
  const activeNarration = dialogue.find((d) => d.isNarration && t >= d.start && t < d.start + d.duration);
  const baseFace = faceFromEmotion(scene.emotion);

  // Placement order: farther characters first.
  for (let i = 0; i < n; i++) {
    const r = onStage[i];
    const seed = hashStr(r.id + scene.id);
    const isSpeaker = !!activeSlot && (activeSlot.residentId === r.id || activeSlot.speaker === r.name);
    // Decide the character's action: speaker talks and gestures; others follow scene actions.
    let action: ActionKind;
    let actionIndex = 0;
    if (isSpeaker) {
      // The line's own action (wave, eat, cook, sit down, ...) plays while the character talks.
      const lineAct = activeSlot ? normalizeAction(activeSlot.action || '') : null;
      action = lineAct && lineAct !== 'stand' ? lineAct : 'talk';
    } else if (sceneActions.length) {
      // Rotate actions every ~2.6s with pose blending around the switch.
      const seg = 2.6;
      actionIndex = (Math.floor(t / seg) + i + (seed % 2)) % sceneActions.length;
      action = sceneActions[actionIndex];
    } else {
      action = baseFace === 'happy' ? 'laugh' : baseFace === 'sad' ? 'stand' : 'stand';
    }

    // Pose blending between the previous action and the current one near switch points.
    const seg = 2.6;
    const localSeg = t % seg;
    const blendWin = 0.45;
    let limb = actionLimb(action, t, i * 0.9 + (seed % 7));
    if (!isSpeaker && sceneActions.length > 1 && localSeg < blendWin) {
      const prevIdx = (actionIndex - 1 + sceneActions.length) % sceneActions.length;
      const prevLimb = actionLimb(sceneActions[prevIdx], t, i * 0.9 + (seed % 7));
      limb = blendLimb(prevLimb, limb, localSeg / blendWin);
    } else if (isSpeaker) {
      // Blend from idle stance into the line's action at the beginning of a line.
      const slotT = t - (activeSlot ? activeSlot.start : 0);
      if (slotT < 0.3) limb = blendLimb(actionLimb('stand', t, i * 0.9), limb, slotT / 0.3);
    }

    // Horizontal drift for walk/run actions.
    let x = layout.xs[i] + (seed % 21) - 10;
    let facing: 1 | -1 = 1;
    if (action === 'walk' || action === 'run') {
      const speed = action === 'run' ? 62 : 30;
      const dir = i % 2 === 0 ? 1 : -1;
      const maxDrift = 90;
      x += dir * Math.min(maxDrift, t * speed);
      facing = dir as 1 | -1;
    } else if (isSpeaker && i % 2 === 1) {
      facing = -1;
    } else if (n === 2) {
      facing = i === 0 ? 1 : -1;
    }
    // Keep characters inside frame.
    x = clamp(x, 150, VW - 150);

    // Mouth & emotion.
    let mouthOpen = 0;
    let mouthShape: VowelShape | 'closed' = 'closed';
    let emotion = scene.emotion || '';
    if (isSpeaker && activeSlot) {
      const lt = t - activeSlot.start;
      const lip = lipAt(activeSlot.text, r.voiceTraits, activeSlot.emotion, lt);
      mouthOpen = lip.open;
      mouthShape = lip.shape;
      emotion = activeSlot.emotion || emotion;
      // Happy/sad face still follows the line's emotion.
    } else if (action === 'laugh') {
      mouthOpen = 0.45 + 0.2 * Math.sin(t * 12);
      mouthShape = 'A';
    } else if (action === 'eat' && Math.sin(t * 5.2 + i) > 0.4) {
      mouthOpen = 0.3; mouthShape = 'M';
    } else if (action === 'cry') {
      mouthOpen = 0.35 + 0.15 * Math.sin(t * 6);
      mouthShape = 'O';
    }

    const scale = layout.scales[i] * (0.9 + ((seed % 9) / 9) * 0.16) * (r.age < 16 ? 0.9 : 1);
    drawVillageCharacter(ctx, r, {
      x,
      y: 676 + (i % 2) * 6,
      scale,
      facing,
      action,
      actionTime: t + (seed % 5) * 0.23,
      phase: i * 1.7,
      limb,
      emotion,
      mouthOpen,
      mouthShape,
      speaking: isSpeaker,
    });
  }

  // Burned-in Bangla subtitles.
  if (rc.burnSubtitles) {
    const sub = activeSlot
      ? { text: activeSlot.text, speaker: activeSlot.speaker }
      : activeNarration
        ? { text: activeNarration.text, speaker: '' }
        : null;
    if (sub) drawSubtitle(ctx, sub.text, { speaker: sub.speaker || undefined, alpha: 1, y: 694 });
  }

  // Scene label chip (top-left) helps orientation in both preview and exports; subtle.
  if (rc.sceneCount && rc.sceneCount > 1) {
    ctx.save();
    ctx.font = `600 20px ${BN_FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const label = `${scene.index}/${rc.sceneCount} · ${correctTitle(scene.title || scene.locationNameBn || '')}`.slice(0, 42);
    const w = Math.min(520, ctx.measureText(label).width + 32);
    ctx.fillStyle = 'rgba(14,11,22,0.5)';
    rr(ctx, 26, 24, w, 42, 14); ctx.fill();
    ctx.fillStyle = '#FFF3DC';
    ctx.fillText(label, 42, 46, 490);
    ctx.restore();
  }

  // Title card on the first scene.
  if (rc.showTitleCard) {
    const dur = 2.8;
    if (t < dur) {
      const fadeIn = clamp(t / 0.45, 0, 1);
      const fadeOut = clamp((dur - t) / 0.5, 0, 1);
      drawTitleCard(ctx, rc.title || '', rc.logline || '', Math.min(fadeIn, fadeOut), rc.styleNameBn || 'বাংলা গ্রাম কার্টুন গল্প');
    }
  }
}
