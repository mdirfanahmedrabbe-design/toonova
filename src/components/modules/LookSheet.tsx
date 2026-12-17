import { useEffect, useRef } from 'react';
import type { Resident } from '../../lib/world/types';
import { VILLAGE_LOCATIONS } from '../../lib/villageStyle';
import {
  BN_FONT,
  actionLimb,
  drawVillageCharacter,
  drawVillageLocation,
  ensureBengaliFont,
  faceFromEmotion,
  normalizeAction,
  type ActionKind,
} from '../../lib/video/villageRender';

/**
 * Stage 4 village-style look sheet drawn on a canvas with the real story rig: flat colours, thick
 * outlines, expressive face, village clothes and a small village backdrop. One figure in compact
 * mode (resident cards), three figures (hero pose + two action poses) and palette swatches in full mode.
 */
export function LookSheet({ resident, compact = false, width, height, className }: { resident: Resident; compact?: boolean; width?: number; height?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const w = width ?? (compact ? 124 : 660);
  const h = height ?? (compact ? 132 : 392);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let cancelled = false;
    const paint = () => {
      if (cancelled || !ref.current) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      drawLookSheet(ctx, resident, w, h, compact);
    };
    paint();
    // Redraw once the Bengali font is ready so names render correctly.
    ensureBengaliFont().then(paint).catch(() => undefined);
    return () => { cancelled = true; };
  }, [resident, w, h, compact]);

  return <canvas ref={ref} width={w} height={h} className={className} style={{ width: '100%', height: 'auto', display: 'block', borderRadius: compact ? 10 : 16 }} aria-label={`Village look sheet for ${resident.name}`} />;
}

function hashStr(s: string) {
  let x = 0;
  for (let i = 0; i < s.length; i++) x = (x * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(x);
}

function firstAction(r: Resident): { kind: ActionKind; time: number } {
  for (const a of r.defaultActions || []) {
    const k = normalizeAction(a);
    if (k && k !== 'stand') return { kind: k, time: 0.42 };
  }
  return { kind: 'stand', time: 0.4 };
}

export function drawLookSheet(ctx: CanvasRenderingContext2D, resident: Resident, w: number, h: number, compact: boolean) {
  const seed = hashStr(resident.id || resident.name);
  const loc = VILLAGE_LOCATIONS[seed % VILLAGE_LOCATIONS.length];
  // Village backdrop (full scene for the big sheet, simple palette wash for cards).
  ctx.save();
  if (compact) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, loc.palette[0]);
    g.addColorStop(0.62, loc.palette[0]);
    g.addColorStop(0.62, loc.palette[1]);
    g.addColorStop(1, loc.palette[1]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // Sun + far tree line.
    ctx.beginPath(); ctx.arc(w * 0.82, h * 0.18, h * 0.1, 0, Math.PI * 2); ctx.fillStyle = '#FFF3C4'; ctx.fill();
    ctx.fillStyle = loc.palette[2];
    ctx.beginPath();
    ctx.moveTo(0, h * 0.62);
    for (let i = 0; i < 4; i++) ctx.quadraticCurveTo((i + 0.5) * (w / 4), h * 0.5, (i + 1) * (w / 4), h * 0.61);
    ctx.lineTo(w, h * 0.7); ctx.lineTo(0, h * 0.7); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.ellipse(w * 0.5, h * 0.94, w * 0.42, h * 0.1, 0, 0, Math.PI * 2); ctx.fillStyle = 'rgba(24,18,34,0.18)'; ctx.fill();
    ctx.restore();
    ctx.save();
    drawVillageCharacter(ctx, resident, {
      x: w * 0.5, y: h * 0.94, scale: h / 285, facing: 1, action: 'stand', actionTime: 0.3 + (seed % 5) * 0.2, phase: (seed % 7) * 0.4, emotion: 'খুশি',
    });
    ctx.restore();
    return;
  }
  ctx.translate(0, 0);
  drawVillageLocation(ctx, loc.id, 0.8 + (seed % 3) * 0.5);
  // Soft paper strip at top-left for the name.
  ctx.fillStyle = 'rgba(14,11,22,0.82)';
  ctx.beginPath(); ctx.roundRect(20, 18, Math.min(w - 40, 380), 74, 16); ctx.fill();
  ctx.fillStyle = '#FFD166';
  ctx.font = `600 15px ${BN_FONT}`;
  ctx.textBaseline = 'top';
  ctx.fillText(`চরিত্র শিট · ${resident.sheetNo}`, 36, 27);
  ctx.fillStyle = '#FFF8EC';
  ctx.font = `700 28px ${BN_FONT}`;
  ctx.fillText(resident.name, 36, 48, w - 90);
  // Location chip at top-right.
  ctx.font = `600 15px ${BN_FONT}`;
  const chip = loc.nameBn;
  const cw = ctx.measureText(chip).width + 28;
  ctx.fillStyle = 'rgba(14,11,22,0.62)';
  ctx.beginPath(); ctx.roundRect(w - cw - 20, 24, cw, 32, 12); ctx.fill();
  ctx.fillStyle = '#FFF3DC';
  ctx.fillText(chip, w - cw - 6, 31);

  // Hero figure + two action poses (model-sheet style).
  const opts = (x: number, y: number, scale: number, facing: 1 | -1, action: ActionKind, t: number, phase: number) =>
    drawVillageCharacter(ctx, resident, { x, y, scale, facing, action, actionTime: t, phase, emotion: action === 'cry' ? 'দুঃখ' : action === 'laugh' || action === 'wave' ? 'খুশি' : 'উষ্ণ', limb: actionLimb(action, t, phase), speaking: false });
  const primary = firstAction(resident);
  // Small action poses in the back, hero in front.
  opts(w * 0.78, h * 0.9, h / 400, -1, primary.kind, primary.time, 0.6);
  opts(w * 0.9, h * 0.92, h / 440, -1, 'talk', 0.5, 1.4);
  opts(w * 0.34, h * 0.955, h / 330, 1, 'stand', 0.4, 0.2);

  // Face-expression strip at bottom-right (happy / sad / angry / surprised / scared).
  const faces: string[] = ['খুশি', 'দুঃখ', 'রাগ', 'অবাক', 'ভয়'];
  const stripW = 264;
  const sx = w - stripW - 18;
  const sy = h - 84;
  ctx.fillStyle = 'rgba(14,11,22,0.72)';
  ctx.beginPath(); ctx.roundRect(sx, sy, stripW, 68, 14); ctx.fill();
  faces.forEach((em, i) => {
    // Tiny head portraits using the rig at small scale, clipped to the strip cell.
    const cx = sx + 28 + i * 52;
    const cy = sy + 36;
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, 21, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = '#FFF3DC'; ctx.fillRect(cx - 22, cy - 22, 44, 44);
    // Scale 0.44 puts the head (about 172 rig units above the feet) in the middle of the circle.
    ctx.translate(cx, cy + 77);
    drawVillageCharacter(ctx, resident, { x: 0, y: 0, scale: 0.44, facing: 1, action: 'stand', actionTime: 0.3 + i * 0.05, phase: i * 0.3, emotion: em, limb: actionLimb('stand', 0.3, 0), speaking: false });
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(cx, cy, 21, 0, Math.PI * 2); ctx.stroke();
  });

  // Palette swatches + facts strip at bottom-left.
  const l = resident.look;
  ctx.fillStyle = 'rgba(14,11,22,0.72)';
  ctx.beginPath(); ctx.roundRect(18, h - 96, 300, 78, 14); ctx.fill();
  l.palette.slice(0, 6).forEach((c, i) => {
    ctx.beginPath(); ctx.arc(40 + i * 26, h - 74, 9, 0, Math.PI * 2);
    ctx.fillStyle = c; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 2; ctx.stroke();
  });
  ctx.fillStyle = '#FFF3DC';
  ctx.font = `600 15px ${BN_FONT}`;
  ctx.fillText(`${resident.age} বছর · ${resident.role}`, 28, h - 56, 270);
  ctx.fillStyle = '#C9BBA6';
  ctx.font = `500 13px ${BN_FONT}`;
  ctx.fillText(`${l.headwear === 'hijab' ? 'হিজাব' : 'টুপি'} · ${l.outfitType.replace(/-/g, ' ')} · ফ্ল্যাট রঙ, মোটা আউটলাইন`, 28, h - 36, 280);
  ctx.restore();
}

/** Small helper: the face vars are kept exported so story code and look sheets share one truth. */
export { faceFromEmotion };
