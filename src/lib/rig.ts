import type { Actor, Expression, MouthShape, OutfitId } from '../types';
import { PROPORTIONS, type Proportions } from './actorData';
import { alpha, clamp, mix, shade } from './color';

export const INK = '#211C33';
const TAU = Math.PI * 2;

export interface RigLook {
  expression: Expression;
  jaw: number;
  mouth: MouthShape;
}

export interface DrawRigOptions {
  shadow?: boolean;
  alpha?: number;
  ghostTint?: string;
}

function stroke(ctx: CanvasRenderingContext2D, lw = 7, color = INK) {
  ctx.lineWidth = lw;
  ctx.strokeStyle = color;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
}

function facePath(ctx: CanvasRenderingContext2D, R: number, cy: number) {
  ctx.beginPath();
  ctx.moveTo(0, cy - R * 1.02);
  ctx.bezierCurveTo(R * 0.72, cy - R * 1.04, R * 0.98, cy - R * 0.62, R * 0.98, cy - R * 0.05);
  ctx.bezierCurveTo(R * 0.98, cy + R * 0.45, R * 0.72, cy + R * 0.86, R * 0.34, cy + R * 0.98);
  ctx.bezierCurveTo(R * 0.16, cy + R * 1.04, -R * 0.16, cy + R * 1.04, -R * 0.34, cy + R * 0.98);
  ctx.bezierCurveTo(-R * 0.72, cy + R * 0.86, -R * 0.98, cy + R * 0.45, -R * 0.98, cy - R * 0.05);
  ctx.bezierCurveTo(-R * 0.98, cy - R * 0.62, -R * 0.72, cy - R * 1.04, 0, cy - R * 1.02);
  ctx.closePath();
}

function hairHighlight(ctx: CanvasRenderingContext2D, R: number, cy: number, x = -0.28, y = -0.88) {
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.34)';
  ctx.lineWidth = R * 0.055;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.ellipse(R * x, cy + R * y, R * 0.22, R * 0.09, -0.45, Math.PI * 0.95, Math.PI * 1.55);
  ctx.stroke();
  ctx.restore();
}

/* ---------------------------------- Hair ---------------------------------- */

function drawHairBack(ctx: CanvasRenderingContext2D, actor: Actor, R: number, cy: number) {
  const hair = actor.hairColor;
  const dark = shade(hair, -0.2);
  ctx.fillStyle = hair;

  if (actor.hair === 'bob') {
    ctx.beginPath();
    ctx.moveTo(-R * 1.12, cy - R * 0.36);
    ctx.bezierCurveTo(-R * 1.16, cy - R * 1.22, R * 1.16, cy - R * 1.22, R * 1.12, cy - R * 0.36);
    ctx.lineTo(R * 1.1, cy + R * 0.58);
    ctx.bezierCurveTo(R * 1.08, cy + R * 0.94, R * 0.82, cy + R * 0.98, R * 0.64, cy + R * 0.84);
    ctx.lineTo(-R * 0.64, cy + R * 0.84);
    ctx.bezierCurveTo(-R * 0.82, cy + R * 0.98, -R * 1.08, cy + R * 0.94, -R * 1.1, cy + R * 0.58);
    ctx.closePath();
    ctx.fill();
    stroke(ctx, 7);
  } else if (actor.hair === 'long') {
    ctx.beginPath();
    ctx.moveTo(-R * 1.12, cy - R * 0.4);
    ctx.bezierCurveTo(-R * 1.18, cy - R * 1.2, R * 1.18, cy - R * 1.2, R * 1.12, cy - R * 0.4);
    ctx.bezierCurveTo(R * 1.3, cy + R * 0.4, R * 1.34, cy + R * 1.45, R * 1.24, cy + R * 2.15);
    ctx.bezierCurveTo(R * 0.8, cy + R * 2.32, -R * 0.8, cy + R * 2.32, -R * 1.24, cy + R * 2.15);
    ctx.bezierCurveTo(-R * 1.34, cy + R * 1.45, -R * 1.3, cy + R * 0.4, -R * 1.12, cy - R * 0.4);
    ctx.closePath();
    ctx.fill();
    stroke(ctx, 7);
    ctx.fillStyle = alpha(dark, 0.5);
    ctx.beginPath();
    ctx.ellipse(R * 0.95, cy + R * 1.3, R * 0.2, R * 0.75, 0.08, 0, TAU);
    ctx.fill();
  } else if (actor.hair === 'curly') {
    const puffs: [number, number, number][] = [
      [-0.84, -0.22, 0.44], [-0.62, -0.72, 0.46], [-0.08, -0.92, 0.48], [0.52, -0.8, 0.46],
      [0.86, -0.3, 0.44], [-0.92, 0.26, 0.36], [0.92, 0.26, 0.36],
    ];
    for (const [x, y, r] of puffs) {
      ctx.beginPath();
      ctx.arc(R * x, cy + R * y, R * r, 0, TAU);
      ctx.fillStyle = hair;
      ctx.fill();
      stroke(ctx, 7);
    }
  } else if (actor.hair === 'bun') {
    ctx.beginPath();
    ctx.arc(R * 0.06, cy - R * 1.36, R * 0.42, 0, TAU);
    ctx.fill();
    stroke(ctx, 7);
    ctx.beginPath();
    ctx.arc(R * 0.06, cy - R * 1.36, R * 0.22, 0.4, Math.PI * 1.5);
    stroke(ctx, 5, alpha(dark, 0.85));
    ctx.beginPath();
    ctx.ellipse(R * 0.04, cy - R * 1.04, R * 0.34, R * 0.12, -0.08, 0, TAU);
    ctx.fillStyle = mix(actor.outfitColor, '#FFFFFF', 0.15);
    ctx.fill();
    stroke(ctx, 6);
  } else if (actor.hair === 'ponytail') {
    ctx.beginPath();
    ctx.moveTo(R * 0.6, cy - R * 0.88);
    ctx.bezierCurveTo(R * 1.3, cy - R * 1.06, R * 1.78, cy - R * 0.5, R * 1.6, cy + R * 0.16);
    ctx.bezierCurveTo(R * 1.52, cy + R * 0.64, R * 1.22, cy + R * 1.0, R * 0.9, cy + R * 0.82);
    ctx.bezierCurveTo(R * 1.1, cy + R * 0.36, R * 1.04, cy - R * 0.12, R * 0.7, cy - R * 0.46);
    ctx.closePath();
    ctx.fill();
    stroke(ctx, 7);
    ctx.beginPath();
    ctx.ellipse(R * 0.72, cy - R * 0.58, R * 0.17, R * 0.24, 0.25, 0, TAU);
    ctx.fillStyle = mix(actor.outfitColor, '#FFFFFF', 0.12);
    ctx.fill();
    stroke(ctx, 6);
  }
}

function drawHairFront(ctx: CanvasRenderingContext2D, actor: Actor, R: number, cy: number) {
  const hair = actor.hairColor;
  ctx.fillStyle = hair;

  switch (actor.hair) {
    case 'short':
    case 'ponytail':
    case 'bun': {
      ctx.beginPath();
      ctx.moveTo(-R * 0.99, cy - R * 0.12);
      ctx.bezierCurveTo(-R * 1.05, cy - R * 0.86, -R * 0.56, cy - R * 1.17, 0, cy - R * 1.15);
      ctx.bezierCurveTo(R * 0.58, cy - R * 1.17, R * 1.05, cy - R * 0.86, R * 0.99, cy - R * 0.12);
      ctx.bezierCurveTo(R * 0.9, cy - R * 0.44, R * 0.72, cy - R * 0.64, R * 0.42, cy - R * 0.64);
      ctx.bezierCurveTo(R * 0.22, cy - R * 0.48, -R * 0.08, cy - R * 0.46, -R * 0.36, cy - R * 0.6);
      ctx.bezierCurveTo(-R * 0.6, cy - R * 0.64, -R * 0.84, cy - R * 0.44, -R * 0.99, cy - R * 0.12);
      ctx.closePath();
      ctx.fill();
      stroke(ctx, 7);
      hairHighlight(ctx, R, cy);
      if (actor.hair === 'ponytail') hairHighlight(ctx, R, cy, 0.22, -0.9);
      break;
    }
    case 'buzz': {
      ctx.beginPath();
      ctx.moveTo(-R * 0.98, cy - R * 0.22);
      ctx.bezierCurveTo(-R * 1.02, cy - R * 0.82, -R * 0.55, cy - R * 1.12, 0, cy - R * 1.11);
      ctx.bezierCurveTo(R * 0.55, cy - R * 1.12, R * 1.02, cy - R * 0.82, R * 0.98, cy - R * 0.22);
      ctx.bezierCurveTo(R * 0.86, cy - R * 0.44, R * 0.64, cy - R * 0.58, R * 0.4, cy - R * 0.58);
      ctx.bezierCurveTo(R * 0.15, cy - R * 0.5, -R * 0.15, cy - R * 0.5, -R * 0.4, cy - R * 0.58);
      ctx.bezierCurveTo(-R * 0.64, cy - R * 0.58, -R * 0.86, cy - R * 0.44, -R * 0.98, cy - R * 0.22);
      ctx.closePath();
      ctx.fill();
      stroke(ctx, 7);
      hairHighlight(ctx, R, cy, -0.3, -0.86);
      break;
    }
    case 'bob': {
      ctx.beginPath();
      ctx.moveTo(-R * 1.02, cy - R * 0.1);
      ctx.bezierCurveTo(-R * 1.08, cy - R * 0.86, -R * 0.55, cy - R * 1.18, 0, cy - R * 1.16);
      ctx.bezierCurveTo(R * 0.55, cy - R * 1.18, R * 1.08, cy - R * 0.86, R * 1.02, cy - R * 0.1);
      ctx.bezierCurveTo(R * 0.96, cy - R * 0.34, R * 0.9, cy - R * 0.44, R * 0.82, cy - R * 0.5);
      ctx.quadraticCurveTo(0, cy - R * 0.28, -R * 0.82, cy - R * 0.5);
      ctx.bezierCurveTo(-R * 0.9, cy - R * 0.44, -R * 0.96, cy - R * 0.34, -R * 1.02, cy - R * 0.1);
      ctx.closePath();
      ctx.fill();
      stroke(ctx, 7);
      hairHighlight(ctx, R, cy, -0.22, -0.86);
      break;
    }
    case 'long': {
      ctx.beginPath();
      ctx.moveTo(-R * 0.99, cy - R * 0.12);
      ctx.bezierCurveTo(-R * 1.05, cy - R * 0.92, -R * 0.5, cy - R * 1.18, 0, cy - R * 1.15);
      ctx.bezierCurveTo(R * 0.55, cy - R * 1.18, R * 1.05, cy - R * 0.92, R * 0.99, cy - R * 0.12);
      ctx.bezierCurveTo(R * 0.9, cy - R * 0.42, R * 0.64, cy - R * 0.62, R * 0.3, cy - R * 0.62);
      ctx.bezierCurveTo(R * 0.08, cy - R * 0.52, -R * 0.3, cy - R * 0.46, -R * 0.58, cy - R * 0.64);
      ctx.bezierCurveTo(-R * 0.76, cy - R * 0.54, -R * 0.9, cy - R * 0.36, -R * 0.99, cy - R * 0.12);
      ctx.closePath();
      ctx.fill();
      stroke(ctx, 7);
      const lock = (side: number) => {
        ctx.beginPath();
        ctx.moveTo(side * R * 0.94, cy - R * 0.5);
        ctx.bezierCurveTo(side * R * 1.2, cy - R * 0.08, side * R * 1.12, cy + R * 0.78, side * R * 0.92, cy + R * 1.14);
        ctx.bezierCurveTo(side * R * 0.68, cy + R * 0.86, side * R * 0.7, cy + R * 0.16, side * R * 0.76, cy - R * 0.32);
        ctx.closePath();
        ctx.fillStyle = hair;
        ctx.fill();
        stroke(ctx, 7);
      };
      lock(-1);
      lock(1);
      hairHighlight(ctx, R, cy, -0.24, -0.86);
      break;
    }
    case 'curly': {
      const curls: [number, number, number][] = [
        [-0.62, -0.68, 0.36], [-0.16, -0.8, 0.38], [0.32, -0.78, 0.36], [0.72, -0.62, 0.34],
        [-1.0, -0.16, 0.26], [1.0, -0.16, 0.26],
      ];
      for (const [x, y, r] of curls) {
        ctx.beginPath();
        ctx.arc(R * x, cy + R * y, R * r, 0, TAU);
        ctx.fillStyle = hair;
        ctx.fill();
        stroke(ctx, 6.5);
        ctx.beginPath();
        ctx.arc(R * x, cy + R * y, R * r * 0.5, Math.PI * 0.15, Math.PI * 0.9);
        stroke(ctx, 4.5, alpha(shade(hair, -0.28), 0.7));
      }
      break;
    }
    case 'spiky': {
      ctx.beginPath();
      ctx.moveTo(-R * 0.99, cy - R * 0.12);
      ctx.bezierCurveTo(-R * 1.04, cy - R * 0.48, -R * 0.94, cy - R * 0.8, -R * 0.74, cy - R * 0.94);
      ctx.lineTo(-R * 1.08, cy - R * 1.24);
      ctx.quadraticCurveTo(-R * 0.72, cy - R * 1.1, -R * 0.5, cy - R * 0.98);
      ctx.lineTo(-R * 0.42, cy - R * 1.44);
      ctx.quadraticCurveTo(-R * 0.2, cy - R * 1.14, -R * 0.04, cy - R * 1.02);
      ctx.lineTo(R * 0.18, cy - R * 1.48);
      ctx.quadraticCurveTo(R * 0.34, cy - R * 1.14, R * 0.5, cy - R * 1.0);
      ctx.lineTo(R * 0.88, cy - R * 1.34);
      ctx.quadraticCurveTo(R * 0.78, cy - R * 0.96, R * 0.8, cy - R * 0.82);
      ctx.lineTo(R * 1.12, cy - R * 0.94);
      ctx.quadraticCurveTo(R * 1.03, cy - R * 0.52, R * 0.99, cy - R * 0.12);
      ctx.bezierCurveTo(R * 0.86, cy - R * 0.5, R * 0.62, cy - R * 0.64, R * 0.36, cy - R * 0.62);
      ctx.bezierCurveTo(R * 0.12, cy - R * 0.5, -R * 0.12, cy - R * 0.5, -R * 0.36, cy - R * 0.64);
      ctx.bezierCurveTo(-R * 0.64, cy - R * 0.64, -R * 0.86, cy - R * 0.48, -R * 0.99, cy - R * 0.12);
      ctx.closePath();
      ctx.fill();
      stroke(ctx, 7);
      hairHighlight(ctx, R, cy, -0.3, -0.92);
      break;
    }
  }
}

/* ---------------------------------- Eyes ---------------------------------- */

const EYE_DIMS: Record<Actor['eyes'], { rx: number; ry: number; almond?: boolean }> = {
  round: { rx: 0.2, ry: 0.24 },
  almond: { rx: 0.23, ry: 0.17, almond: true },
  wide: { rx: 0.22, ry: 0.28 },
  sleepy: { rx: 0.21, ry: 0.18 },
  sparkle: { rx: 0.22, ry: 0.26 },
};

function eyePath(ctx: CanvasRenderingContext2D, rx: number, ry: number, almond?: boolean) {
  ctx.beginPath();
  if (almond) {
    ctx.moveTo(-rx, 0);
    ctx.quadraticCurveTo(0, -ry * 1.35, rx, 0);
    ctx.quadraticCurveTo(0, ry * 1.25, -rx, 0);
    ctx.closePath();
  } else {
    ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
  }
}

function drawEye(ctx: CanvasRenderingContext2D, actor: Actor, expression: Expression, side: number, R: number, cy: number) {
  const dims = EYE_DIMS[actor.eyes] ?? EYE_DIMS.round;
  const rx = dims.rx * R;
  const ry = dims.ry * R;
  const ex = side * R * 0.4;
  const ey = cy - R * 0.06 + (expression === 'sad' ? R * 0.015 : 0);

  if (expression === 'blink') {
    ctx.beginPath();
    ctx.moveTo(ex - rx * 0.95, ey + ry * 0.05);
    ctx.quadraticCurveTo(ex, ey + ry * 0.5, ex + rx * 0.95, ey + ry * 0.05);
    stroke(ctx, 6.5);
    ctx.beginPath();
    ctx.moveTo(ex + side * rx * 0.92, ey + ry * 0.05);
    ctx.lineTo(ex + side * rx * 1.16, ey - ry * 0.12);
    stroke(ctx, 4.5);
    return;
  }

  let sy = 1;
  if (expression === 'happy') sy = 0.86;
  else if (expression === 'angry') sy = 0.8;
  else if (expression === 'surprised') sy = 1.14;
  else if (expression === 'browsUp') sy = 1.06;
  else if (actor.eyes === 'sleepy') sy = 0.82;
  const sx = expression === 'surprised' ? 1.04 : 1;

  ctx.save();
  ctx.translate(ex, ey);
  ctx.scale(sx, sy);
  eyePath(ctx, rx, ry, dims.almond);
  ctx.fillStyle = '#FFFCF5';
  ctx.fill();
  ctx.save();
  ctx.clip();
  const irisK = expression === 'surprised' ? 0.47 : dims.almond ? 0.56 : 0.62;
  const irisR = Math.min(rx, ry * 1.08) * irisK * 1.35;
  const lookX = expression === 'angry' ? side * -rx * 0.07 : 0;
  const lookY = expression === 'sad' ? ry * 0.12 : expression === 'happy' ? -ry * 0.04 : 0;
  ctx.beginPath();
  ctx.arc(lookX, lookY, irisR, 0, TAU);
  ctx.fillStyle = actor.eyeColor;
  ctx.fill();
  stroke(ctx, 4.2);
  ctx.beginPath();
  ctx.arc(lookX, lookY, irisR * 0.52, 0, TAU);
  ctx.fillStyle = '#1B1628';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(lookX - irisR * 0.34, lookY - irisR * 0.38, irisR * 0.3, 0, TAU);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  if (actor.eyes === 'sparkle' || expression === 'happy') {
    ctx.beginPath();
    ctx.arc(lookX + irisR * 0.32, lookY + irisR * 0.28, irisR * 0.14, 0, TAU);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fill();
  }
  ctx.restore();
  eyePath(ctx, rx, ry, dims.almond);
  stroke(ctx, 5.5);

  if (actor.eyes === 'sleepy' && expression !== 'surprised' && expression !== 'browsUp') {
    ctx.beginPath();
    ctx.moveTo(-rx * 0.92, -ry * 0.36);
    ctx.quadraticCurveTo(0, -ry * 0.68, rx * 0.92, -ry * 0.36);
    stroke(ctx, 5.5);
  }
  ctx.restore();
}

function drawBrows(ctx: CanvasRenderingContext2D, actor: Actor, expression: Expression, side: number, R: number, cy: number) {
  const browColor = shade(actor.hairColor, -0.12);
  const ex = side * R * 0.41;
  const baseY = cy - R * 0.48;
  const shape = actor.brows;
  let inner = 0;
  let outer = 0;
  let raise = 0;

  if (expression === 'sad') { inner = -R * 0.1; outer = R * 0.075; }
  else if (expression === 'angry') { inner = R * 0.12; outer = -R * 0.055; }
  else if (expression === 'surprised') raise = -R * 0.17;
  else if (expression === 'happy') raise = -R * 0.06;
  else if (expression === 'browsUp') raise = -R * 0.2;
  else if (expression === 'blink') raise = R * 0.025;

  const half = R * (shape === 'straight' ? 0.15 : shape === 'bold' ? 0.19 : 0.17);
  const ix = ex - side * half;
  const ox = ex + side * half;
  const iy = baseY + raise + inner;
  const oy = baseY + raise + outer;
  const mx = (ix + ox) / 2;
  const arch = shape === 'arched' ? -R * 0.13 : shape === 'soft' ? -R * 0.05 : shape === 'express' ? -R * 0.085 : 0;
  const my = (iy + oy) / 2 + arch + (expression === 'angry' || expression === 'sad' ? R * 0.02 : 0);

  const lw = shape === 'bold' ? 14 : shape === 'straight' ? 11 : shape === 'express' ? 11 : 10;
  ctx.beginPath();
  ctx.moveTo(ix, iy);
  ctx.quadraticCurveTo(mx, my, ox, oy);
  stroke(ctx, lw, browColor);
}

/* ---------------------------------- Mouth --------------------------------- */

const MOUTH_SPEC: Record<MouthShape, { w: number; open: number; round?: boolean }> = {
  closed: { w: 0.34, open: 0 },
  M: { w: 0.38, open: 0.04 },
  A: { w: 0.46, open: 0.68 },
  E: { w: 0.46, open: 0.32 },
  I: { w: 0.34, open: 0.26 },
  O: { w: 0.32, open: 0.56, round: true },
  U: { w: 0.26, open: 0.34, round: true },
};

function drawMouth(ctx: CanvasRenderingContext2D, actor: Actor, look: RigLook, R: number, cy: number) {
  const { expression, jaw } = look;
  const mouth = look.mouth in MOUTH_SPEC ? look.mouth : 'closed';
  const spec = MOUTH_SPEC[mouth];
  const y = cy + R * 0.5;
  let open = clamp(spec.open + clamp(jaw, 0, 1) * 0.85 * (1 - spec.open * 0.55), 0, 1);

  if (expression === 'surprised' && (mouth === 'closed' || mouth === 'M') && open < 0.16) {
    open = 0.3;
    ctx.beginPath();
    ctx.ellipse(0, y + R * 0.02, R * 0.13, R * 0.16, 0, 0, TAU);
    ctx.fillStyle = '#3B1B2B';
    ctx.fill();
    stroke(ctx, 6.5);
    return;
  }

  if (open <= 0.09) {
    const baseW = mouth === 'M' ? 0.35 : actor.mouth === 'grin' ? 0.34 : actor.mouth === 'pout' ? 0.2 : actor.mouth === 'neutral' ? 0.26 : 0.3;
    let mw = R * baseW;
    let lift = R * (actor.mouth === 'smile' ? 0.04 : actor.mouth === 'grin' ? 0.06 : actor.mouth === 'pout' ? -0.015 : 0.015);
    let dip = R * (actor.mouth === 'smile' ? 0.075 : actor.mouth === 'grin' ? 0.1 : actor.mouth === 'pout' ? 0.04 : 0.035);

    if (expression === 'happy') { lift = R * 0.085; dip = R * 0.075; mw = R * (baseW + 0.02); }
    else if (expression === 'sad') { lift = -R * 0.06; dip = -R * 0.045; mw = R * 0.25; }
    else if (expression === 'angry') { lift = -R * 0.05; dip = -R * 0.03; mw = R * 0.29; }
    else if (expression === 'surprised') { lift = R * 0.005; dip = R * 0.03; mw = R * 0.2; }

    ctx.beginPath();
    if (mouth === 'M' && jaw < 0.05) {
      mw = R * 0.36;
      ctx.moveTo(-mw, y);
      ctx.quadraticCurveTo(-mw * 0.45, y + R * 0.05, 0, y);
      ctx.quadraticCurveTo(mw * 0.45, y + R * 0.05, mw, y);
    } else {
      ctx.moveTo(-mw, y - lift);
      ctx.quadraticCurveTo(0, y + dip, mw, y - lift);
    }
    stroke(ctx, 7.5);

    if (expression === 'happy' || expression === 'surprised') {
      ctx.beginPath();
      ctx.ellipse(-mw - R * 0.045, y - lift - R * 0.005, R * 0.055, R * 0.032, -0.3, 0, TAU);
      ctx.fillStyle = INK;
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(mw + R * 0.045, y - lift - R * 0.005, R * 0.055, R * 0.032, 0.3, 0, TAU);
      ctx.fillStyle = INK;
      ctx.fill();
    }
    return;
  }

  const round = !!spec.round;
  let mw = R * (spec.w + 0.05 * open);
  let mh = Math.max(R * 0.07, open * R * 0.46);
  if (round) mw = R * (spec.w - 0.02 * open);
  if (mouth === 'M') mw = R * (0.35 + 0.08 * open);

  const buildPath = () => {
    ctx.beginPath();
    if (round) {
      ctx.ellipse(0, y, mw, mh / 2, 0, 0, TAU);
    } else {
      ctx.roundRect(-mw, y - mh / 2, mw * 2, mh, Math.min(mw * 0.5, mh * 0.44));
    }
  };

  buildPath();
  ctx.fillStyle = '#3B1B2B';
  ctx.fill();
  ctx.save();
  ctx.clip();
  const teethH = Math.min(mh * 0.34, R * 0.105);
  if (mh > R * 0.1) {
    ctx.fillStyle = '#FFF9F0';
    ctx.beginPath();
    ctx.roundRect(-mw, y - mh / 2, mw * 2, teethH, 4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(33,28,51,0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-mw, y - mh / 2 + teethH);
    ctx.lineTo(mw, y - mh / 2 + teethH);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.ellipse(0, y + mh * 0.48, mw * 0.58, mh * 0.34, 0, 0, TAU);
  ctx.fillStyle = '#F07E92';
  ctx.fill();
  ctx.restore();
  buildPath();
  stroke(ctx, 6.5);
}

/* ---------------------------------- Rig ----------------------------------- */

function drawArm(
  ctx: CanvasRenderingContext2D,
  actor: Actor,
  p: Proportions,
  expression: Expression,
  shoulderY: number,
  side: number,
  layer: 'sleeve' | 'hand',
) {
  const lift = expression === 'happy' ? 34 : expression === 'surprised' ? 14 : 0;
  const sx = side * p.shoulder * 0.9;
  const sy = shoulderY + 38;
  const ex = side * (p.shoulder + p.armW * 0.85 + lift * 0.28);
  const ey = shoulderY + p.torso * 0.52 - lift * 0.45;
  const hx = side * (p.shoulder + p.armW * 0.95 + lift * 0.72);
  const hy = shoulderY + p.torso * 0.93 - lift;
  const sleeveless = actor.outfit === 'tee';

  if (layer === 'hand') {
    ctx.beginPath();
    ctx.arc(hx, hy, p.armW * 0.62, 0, TAU);
    ctx.fillStyle = actor.skin;
    ctx.fill();
    stroke(ctx, 6);
    return;
  }

  const line = () => {
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.lineTo(hx, hy);
  };
  const baseColor = sleeveless ? actor.skin : actor.outfitColor;
  line();
  stroke(ctx, p.armW + 13);
  line();
  stroke(ctx, p.armW, baseColor);

  if (sleeveless) {
    // Short sleeve over the shoulder.
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + (ex - sx) * 0.44, sy + (ey - sy) * 0.44);
    stroke(ctx, p.armW + 18);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + (ex - sx) * 0.44, sy + (ey - sy) * 0.44);
    stroke(ctx, p.armW + 5, actor.outfitColor);
  }
}

function drawTorsoPath(ctx: CanvasRenderingContext2D, p: Proportions, topY: number, hemY: number, hipY: number) {
  const sh = p.shoulder;
  ctx.beginPath();
  ctx.moveTo(-sh, topY + 30);
  ctx.quadraticCurveTo(-sh - 2, topY, -sh + 30, topY);
  ctx.lineTo(sh - 30, topY);
  ctx.quadraticCurveTo(sh + 2, topY, sh, topY + 30);
  ctx.bezierCurveTo(sh + 8, topY + p.torso * 0.45, p.hip + 4, hipY - 40, p.hip + 2, hemY - 26);
  ctx.quadraticCurveTo(p.hip + 2, hemY, p.hip - 24, hemY);
  ctx.lineTo(-p.hip + 24, hemY);
  ctx.quadraticCurveTo(-p.hip - 2, hemY, -p.hip - 2, hemY - 26);
  ctx.bezierCurveTo(-p.hip - 4, hipY - 40, -sh - 8, topY + p.torso * 0.45, -sh, topY + 30);
  ctx.closePath();
}

function drawOutfitDetail(
  ctx: CanvasRenderingContext2D,
  actor: Actor,
  p: Proportions,
  shoulderY: number,
  hipY: number,
  hemY: number,
  hemW: number,
  R: number,
) {
  const outfit: OutfitId = actor.outfit;
  const color = actor.outfitColor;
  const dark = shade(color, -0.2);
  const light = shade(color, 0.25);

  if (outfit === 'hoodie') {
    ctx.beginPath();
    ctx.roundRect(-p.waist * 0.62, hipY - 40, p.waist * 1.24, 62, 22);
    ctx.fillStyle = shade(color, -0.09);
    ctx.fill();
    stroke(ctx, 5.5);
    ctx.beginPath();
    ctx.moveTo(-p.waist * 0.62, hipY); ctx.lineTo(p.waist * 0.62, hipY);
    stroke(ctx, 4.5, alpha(INK, 0.55));
  } else if (outfit === 'tee') {
    // Simple chest emblem.
    const ex = R * 0.36;
    const ey = shoulderY + p.torso * 0.42;
    ctx.beginPath();
    ctx.arc(ex, ey, R * 0.22, 0, TAU);
    ctx.fillStyle = alpha(light, 0.95);
    ctx.fill();
    stroke(ctx, 5);
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * TAU - Math.PI / 2;
      const rad = i % 2 === 0 ? R * 0.13 : R * 0.055;
      const x = ex + Math.cos(ang) * rad;
      const y = ey + Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  } else if (outfit === 'jacket') {
    const panelW = R * 0.4;
    ctx.beginPath();
    ctx.moveTo(-panelW, shoulderY + 2);
    ctx.lineTo(panelW, shoulderY + 2);
    ctx.bezierCurveTo(panelW + 6, shoulderY + p.torso * 0.5, panelW + 12, hemY - 30, panelW + 8, hemY);
    ctx.lineTo(-panelW - 8, hemY);
    ctx.bezierCurveTo(-panelW - 12, hemY - 30, -panelW - 6, shoulderY + p.torso * 0.5, -panelW, shoulderY + 2);
    ctx.closePath();
    ctx.fillStyle = '#FFF6EA';
    ctx.fill();
    stroke(ctx, 5.5);
    ctx.beginPath();
    ctx.moveTo(0, shoulderY + 20); ctx.lineTo(0, hemY);
    stroke(ctx, 4, alpha(INK, 0.35));
    // Lapels.
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * (panelW + 2), shoulderY + 35);
      ctx.lineTo(side * (panelW + R * 0.3), shoulderY + 58);
      ctx.lineTo(side * (panelW - 4), shoulderY + 118);
      ctx.closePath();
      ctx.fillStyle = dark;
      ctx.fill();
      stroke(ctx, 5);
    }
    // Buttons.
    for (let i = 0; i < 2; i++) {
      ctx.beginPath();
      ctx.arc(panelW + 24, shoulderY + p.torso * (0.52 + i * 0.22), 7, 0, TAU);
      ctx.fillStyle = light;
      ctx.fill();
      stroke(ctx, 4);
    }
  } else if (outfit === 'sweater') {
    ctx.save();
    drawTorsoPath(ctx, p, shoulderY, hemY, hipY);
    ctx.clip();
    ctx.fillStyle = alpha(light, 0.6);
    ctx.fillRect(-hemW - 20, hipY - 72, (hemW + 20) * 2, 20);
    ctx.fillStyle = alpha(dark, 0.45);
    ctx.fillRect(-hemW - 20, hipY - 42, (hemW + 20) * 2, 10);
    ctx.restore();
    // Ribbed collar.
    ctx.beginPath();
    ctx.moveTo(-R * 0.46, shoulderY + 10);
    ctx.quadraticCurveTo(0, shoulderY + 54, R * 0.46, shoulderY + 10);
    stroke(ctx, 12, dark);
    stroke(ctx, 4, alpha(INK, 0.55));
  }
}

export function drawCharacter(ctx: CanvasRenderingContext2D, actor: Actor, look: RigLook, options: DrawRigOptions = {}) {
  const p = PROPORTIONS[actor.body] ?? PROPORTIONS.average;
  const R = p.headR;
  const hipY = -p.leg;
  const shoulderY = hipY - p.torso;
  const headCY = shoulderY - R;
  const hemY = hipY + 22;
  const skin = actor.skin;
  const skinShade = shade(skin, -0.16);
  const blush = mix(shade(skin, -0.08), '#FF5D73', 0.55);
  const pants = mix('#2B3350', actor.outfitColor, 0.14);
  const shoe = mix('#FFF7EE', actor.outfitColor, 0.08);

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Ground shadow.
  if (options.shadow !== false) {
    ctx.beginPath();
    ctx.ellipse(0, 6, p.shoulder * 1.15, 24, 0, 0, TAU);
    ctx.fillStyle = 'rgba(20, 16, 36, 0.18)';
    ctx.fill();
  }

  // Arms (sleeves behind torso, hands in front).
  drawArm(ctx, actor, p, look.expression, shoulderY, -1, 'sleeve');
  drawArm(ctx, actor, p, look.expression, shoulderY, 1, 'sleeve');

  // Legs.
  const legTop = hipY - 16;
  const legBottom = -20;
  const legW = p.hip * 0.56;
  for (const side of [-1, 1]) {
    const cx = side * p.hip * 0.46;
    ctx.beginPath();
    ctx.roundRect(cx - legW / 2, legTop, legW, legBottom - legTop + 24, 22);
    ctx.fillStyle = pants;
    ctx.fill();
    stroke(ctx, 7);
    // Shoe.
    const sx = cx + side * 12;
    ctx.beginPath();
    ctx.roundRect(sx - legW * 0.64, -25, legW * 1.28, 33, 15);
    ctx.fillStyle = shoe;
    ctx.fill();
    stroke(ctx, 7);
    ctx.beginPath();
    ctx.moveTo(sx - legW * 0.44, 1);
    ctx.lineTo(sx + legW * 0.44, 1);
    stroke(ctx, 5, mix(shoe, actor.outfitColor, 0.75));
  }

  // Torso.
  drawTorsoPath(ctx, p, shoulderY, hemY, hipY);
  ctx.fillStyle = actor.outfitColor;
  ctx.fill();
  ctx.save();
  drawTorsoPath(ctx, p, shoulderY, hemY, hipY);
  ctx.clip();
  ctx.fillStyle = alpha(shade(actor.outfitColor, -0.25), 0.45);
  ctx.beginPath();
  ctx.ellipse(p.shoulder * 0.95, shoulderY + p.torso * 0.62, p.shoulder * 0.55, p.torso * 0.62, -0.1, 0, TAU);
  ctx.fill();
  ctx.fillStyle = alpha('#FFFFFF', 0.12);
  ctx.beginPath();
  ctx.ellipse(-p.shoulder * 0.55, shoulderY + p.torso * 0.3, p.shoulder * 0.3, p.torso * 0.32, 0.2, 0, TAU);
  ctx.fill();
  ctx.restore();
  drawTorsoPath(ctx, p, shoulderY, hemY, hipY);
  stroke(ctx, 7);

  drawOutfitDetail(ctx, actor, p, shoulderY, hipY, hemY, p.hip, R);

  // Hood behind neck.
  if (actor.outfit === 'hoodie') {
    ctx.beginPath();
    ctx.ellipse(0, shoulderY + 20, R * 0.84, R * 0.36, 0, 0, TAU);
    ctx.fillStyle = shade(actor.outfitColor, -0.16);
    ctx.fill();
    stroke(ctx, 7);
  }

  // Neck.
  ctx.beginPath();
  ctx.roundRect(-R * 0.27, shoulderY - R * 0.25, R * 0.54, R * 0.25 + 34, 16);
  ctx.fillStyle = skinShade;
  ctx.fill();
  stroke(ctx, 6.5);

  // Hoodie strings before head.
  if (actor.outfit === 'hoodie') {
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * R * 0.26, shoulderY + 40);
      ctx.quadraticCurveTo(side * R * 0.3, shoulderY + 72, side * R * 0.25, shoulderY + 98);
      stroke(ctx, 6, alpha('#FFF9F0', 0.95));
      stroke(ctx, 2.2, alpha(INK, 0.45));
      ctx.beginPath();
      ctx.arc(side * R * 0.25, shoulderY + 104, 7, 0, TAU);
      ctx.fillStyle = '#FFF9F0';
      ctx.fill();
      stroke(ctx, 3.5);
    }
  } else if (actor.outfit === 'tee') {
    ctx.beginPath();
    ctx.moveTo(-R * 0.38, shoulderY + 8);
    ctx.quadraticCurveTo(0, shoulderY + 48, R * 0.38, shoulderY + 8);
    stroke(ctx, 9, shade(actor.outfitColor, -0.18));
  }

  // Hands.
  drawArm(ctx, actor, p, look.expression, shoulderY, -1, 'hand');
  drawArm(ctx, actor, p, look.expression, shoulderY, 1, 'hand');

  // ---------------- Head ----------------
  ctx.save();
  const pivotY = shoulderY + 8;
  ctx.translate(0, pivotY);
  ctx.rotate((look.expression === 'sad' ? 0.035 : 0));
  ctx.translate(0, -pivotY);

  drawHairBack(ctx, actor, R, headCY);

  // Ears.
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(side * R * 0.96, headCY + R * 0.1, R * 0.2, 0, TAU);
    ctx.fillStyle = skin;
    ctx.fill();
    stroke(ctx, 7);
    ctx.beginPath();
    ctx.arc(side * R * 0.97, headCY + R * 0.1, R * 0.09, side > 0 ? -1.2 : Math.PI - 0.9, side > 0 ? 1.0 : Math.PI + 0.6);
    stroke(ctx, 4.5, alpha(skinShade, 0.9));
  }

  // Face.
  facePath(ctx, R, headCY);
  ctx.fillStyle = skin;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = alpha(skinShade, 0.42);
  ctx.beginPath();
  ctx.ellipse(R * 0.62, headCY + R * 0.55, R * 0.6, R * 0.7, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = alpha('#FFFFFF', 0.16);
  ctx.beginPath();
  ctx.ellipse(-R * 0.38, headCY - R * 0.36, R * 0.3, R * 0.42, -0.45, 0, TAU);
  ctx.fill();
  const cheekAlpha = look.expression === 'happy' ? 0.55 : look.expression === 'sad' || look.expression === 'angry' ? 0.16 : 0.3;
  ctx.fillStyle = alpha(blush, cheekAlpha);
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(side * R * 0.55, headCY + R * 0.3, R * 0.19, R * 0.105, 0, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
  facePath(ctx, R, headCY);
  stroke(ctx, 7.5);

  // Hair on top of face.
  drawHairFront(ctx, actor, R, headCY);

  // Features.
  drawEye(ctx, actor, look.expression, -1, R, headCY);
  drawEye(ctx, actor, look.expression, 1, R, headCY);
  drawBrows(ctx, actor, look.expression, -1, R, headCY);
  drawBrows(ctx, actor, look.expression, 1, R, headCY);

  // Nose.
  ctx.beginPath();
  ctx.moveTo(-R * 0.055, headCY + R * 0.2);
  ctx.quadraticCurveTo(R * 0.01, headCY + R * 0.3, R * 0.085, headCY + R * 0.22);
  stroke(ctx, 5.5);

  drawMouth(ctx, actor, look, R, headCY);
  ctx.restore();

  ctx.restore();
}

export function drawAvatar(
  ctx: CanvasRenderingContext2D,
  actor: Actor,
  size: number,
  look: RigLook = { expression: 'neutral', jaw: 0, mouth: 'closed' },
) {
  const p = PROPORTIONS[actor.body] ?? PROPORTIONS.average;
  const headWorld = -(p.leg + p.torso + p.headR);
  const s = size / 350;
  ctx.save();
  ctx.clearRect(0, 0, size, size);
  ctx.translate(size / 2, size * 0.47 - headWorld * s);
  ctx.scale(s, s);
  drawCharacter(ctx, actor, look, { shadow: false });
  ctx.restore();
}
