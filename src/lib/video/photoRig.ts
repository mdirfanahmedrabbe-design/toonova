// Stage 4 photo auto-rig: after a photo upload, analyse its pixels and palette and auto-build a
// usable flat-colour animation part sheet (head, eyes, mouth, body, arms, hands, legs) so the new
// character can act in videos with the same village rig. No upload, no server, fully in-browser.
import type { PhotoRig, PhotoRigPart, VillageLook } from '../world/types';
import { clamp, mix, shade } from '../color';

const OUT = '#2A1F2D';
const BN = '"Noto Sans Bengali", "Hind Siliguri", "SolaimanLipi", "Noto Sans", sans-serif';

function hexToRgb(hex: string): [number, number, number] {
  const h = String(hex || '').replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.padEnd(6, '0').slice(0, 6);
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return [128, 128, 128];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

function rgbHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;
}

/** Make sure a foreground colour stays readable against the warm sky/ground. */
function readable(col: string, min = 0.22, max = 0.86): string {
  let out = col;
  let l = luminance(out);
  for (let i = 0; i < 4 && l < min; i++) { out = shade(out, 0.14); l = luminance(out); }
  for (let i = 0; i < 4 && l > max; i++) { out = shade(out, -0.12); l = luminance(out); }
  return out;
}

export interface PhotoRigInput {
  palette: string[];
  gender: 'female' | 'male';
  age: number;
}

interface PhotoSample {
  bg: string | null;
  skin: string | null;
  hair: string | null;
  outfitPrimary: string | null;
  outfitAccent: string | null;
  silhouette: number | null; // bounding box width / height of the foreground
}

/** Read a downscaled copy of the photo and estimate skin, hair, clothes and silhouette shape. */
export function samplePhotoPixels(source: CanvasImageSource, sw: number, sh: number): PhotoSample {
  const empty: PhotoSample = { bg: null, skin: null, hair: null, outfitPrimary: null, outfitAccent: null, silhouette: null };
  try {
    const W = Math.max(24, Math.min(120, Math.round(64 * (sw / Math.max(1, sh)))));
    const H = 64;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) return empty;
    ctx.drawImage(source, 0, 0, W, H);
    const data = ctx.getImageData(0, 0, W, H).data;
    const at = (x: number, y: number) => { const i = (y * W + x) * 4; return [data[i], data[i + 1], data[i + 2]] as [number, number, number]; };
    // Background = average of the four corners.
    const corners: [number, number][] = [[2, 2], [W - 3, 2], [2, H - 3], [W - 3, H - 3], [W >> 1, 1], [W >> 1, H - 2]];
    let br = 0, bgc = 0, bb = 0;
    for (const [x, y] of corners) { const [r, g, b] = at(Math.max(0, Math.min(W - 1, x)), Math.max(0, Math.min(H - 1, y))); br += r; bgc += g; bb += b; }
    br /= corners.length; bgc /= corners.length; bb /= corners.length;
    const bg = rgbHex(br, bgc, bb);
    const dist = (r: number, g: number, b: number) => Math.sqrt((r - br) ** 2 + (g - bgc) ** 2 + (b - bb) ** 2);
    // Foreground bounding box (pixels that differ from the background).
    let minX = W, maxX = -1, minY = H, maxY = -1, fgCount = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const [r, g, b] = at(x, y);
      if (dist(r, g, b) > 56) {
        fgCount++;
        if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
    }
    const hasBox = fgCount > W * H * 0.04 && maxX > minX && maxY > minY;
    if (!hasBox) { minX = 0; maxX = W - 1; minY = 0; maxY = H - 1; }
    const bw = maxX - minX + 1;
    const bh = maxY - minY + 1;
    const silhouette = bw / Math.max(1, bh);
    // Skin: warm mid-bright pixels anywhere above the bottom of the figure.
    let sr = 0, sg = 0, sb = 0, sn = 0;
    for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
      const [r, g, b] = at(x, y);
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      if (r > 85 && r > g + 8 && g > b + 2 && r - b > 22 && r - b < 165 && lum > 70 && lum < 245) { sr += r; sg += g; sb += b; sn++; }
    }
    const skin = sn > W * H * 0.006 ? rgbHex(sr / sn, sg / sn, sb / sn) : null;
    // Hair: dark pixels in the top third of the figure.
    let hr = 0, hg = 0, hb = 0, hn = 0, darkN = 0;
    const topEnd = minY + Math.floor(bh * 0.36);
    for (let y = minY; y <= topEnd; y++) for (let x = minX; x <= maxX; x++) {
      const [r, g, b] = at(x, y);
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      if (lum < 96) { hr += r; hg += g; hb += b; hn++; }
      darkN++;
    }
    const hair = hn > darkN * 0.05 ? rgbHex(hr / hn, hg / hn, hb / hn) : null;
    // Clothes: dominant colours in the lower 60% of the figure, skipping skin-like pixels.
    const buckets = new Map<string, { r: number; g: number; b: number; n: number }>();
    const lowStart = minY + Math.floor(bh * 0.4);
    for (let y = lowStart; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
      const [r, g, b] = at(x, y);
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const skinLike = r > 85 && r > g + 8 && g > b + 2 && r - b > 22 && r - b < 165 && lum > 70;
      if (skinLike) continue;
      if (hasBox && dist(r, g, b) < 42) continue;
      const key = `${r >> 5}-${g >> 5}-${b >> 5}`;
      const cur = buckets.get(key);
      if (cur) { cur.r += r; cur.g += g; cur.b += b; cur.n++; } else buckets.set(key, { r, g, b, n: 1 });
    }
    const sorted = [...buckets.values()].sort((a, b) => b.n - a.n);
    const outfitPrimary = sorted[0] ? rgbHex(sorted[0].r / sorted[0].n, sorted[0].g / sorted[0].n, sorted[0].b / sorted[0].n) : null;
    let outfitAccent: string | null = null;
    if (sorted[1]) outfitAccent = rgbHex(sorted[1].r / sorted[1].n, sorted[1].g / sorted[1].n, sorted[1].b / sorted[1].n);
    return { bg, skin, hair, outfitPrimary, outfitAccent, silhouette };
  } catch {
    return empty;
  }
}

function buildParts(rig: Omit<PhotoRig, 'parts' | 'version' | 'builtAt'>): PhotoRigPart[] {
  const { skin, hair, outfitPrimary, outfitAccent } = rig;
  return [
    { id: 'head', labelBn: 'মাথা', labelEn: 'Head', kind: 'head', colors: [skin, hair], x: 40, y: 10, w: 120, h: 120, detail: `${rig.faceShape} face · skin ${skin} · hair ${hair}` },
    { id: 'eye-l', labelBn: 'বাঁ চোখ', labelEn: 'Left eye', kind: 'eye', colors: ['#FFFFFF', OUT], x: 70, y: 52, w: 26, h: 26, detail: 'white + pupil + sparkle, blinkable' },
    { id: 'eye-r', labelBn: 'ডান চোখ', labelEn: 'Right eye', kind: 'eye', colors: ['#FFFFFF', OUT], x: 104, y: 52, w: 26, h: 26, detail: 'white + pupil + sparkle, blinkable' },
    { id: 'mouth-smile', labelBn: 'মুখ · হাসি', labelEn: 'Mouth · smile', kind: 'mouth', colors: ['#5A2430'], x: 78, y: 86, w: 44, h: 16, detail: 'happy smile shape' },
    { id: 'mouth-open', labelBn: 'মুখ · হাসি খোলা', labelEn: 'Mouth · laugh', kind: 'mouth', colors: ['#5A2430', '#FFF7EE', '#E56A78'], x: 74, y: 80, w: 52, h: 30, detail: 'open laugh with teeth + tongue' },
    { id: 'mouth-talk', labelBn: 'মুখ · কথা', labelEn: 'Mouth · talk (lip sync)', kind: 'mouth', colors: ['#5A2430', '#E56A78'], x: 80, y: 82, w: 40, h: 26, detail: 'A / O / E shapes for lip sync' },
    { id: 'body', labelBn: 'শরীর / জামা', labelEn: 'Body / outfit', kind: 'body', colors: [outfitPrimary, outfitAccent], x: 46, y: 112, w: 108, h: 128, detail: `${rig.build} build · ${rig.gender === 'female' ? 'hijab dress' : 'panjabi + topi'}` },
    { id: 'arm-l', labelBn: 'বাঁ হাত (আস্তিন)', labelEn: 'Left arm', kind: 'arm', colors: [outfitPrimary, skin], x: 8, y: 116, w: 42, h: 106, detail: 'sleeve, swings in walk / run / wave' },
    { id: 'arm-r', labelBn: 'ডান হাত (আস্তিন)', labelEn: 'Right arm', kind: 'arm', colors: [outfitPrimary, skin], x: 150, y: 116, w: 42, h: 106, detail: 'sleeve, holds pan / hoe / cup' },
    { id: 'hand-l', labelBn: 'বাঁ হাতের তালু', labelEn: 'Left hand', kind: 'hand', colors: [skin], x: 8, y: 212, w: 40, h: 40, detail: 'skin tone from photo' },
    { id: 'hand-r', labelBn: 'ডান হাতের তালু', labelEn: 'Right hand', kind: 'hand', colors: [skin], x: 152, y: 212, w: 40, h: 40, detail: 'skin tone from photo' },
    { id: 'leg-l', labelBn: 'বাঁ পা', labelEn: 'Left leg', kind: 'leg', colors: [mix(outfitPrimary, '#2B3350', 0.35), '#5A3B2E'], x: 58, y: 232, w: 38, h: 94, detail: 'walk / run / sit / jump joint' },
    { id: 'leg-r', labelBn: 'ডান পা', labelEn: 'Right leg', kind: 'leg', colors: [mix(outfitPrimary, '#2B3350', 0.35), '#5A3B2E'], x: 104, y: 232, w: 38, h: 94, detail: 'walk / run / sit / jump joint' },
  ];
}

/** Build the animation rig from the photo's palette and shape (pixels optional, palette always used). */
export function buildPhotoRig(input: PhotoRigInput, sample?: PhotoSample | null): PhotoRig {
  const palette = input.palette.length ? input.palette : ['#E8C39E', '#7A4B32', '#2F8F5B', '#E2574C', '#F4D06F', '#BFE8FF'];
  const sm = sample || { bg: null, skin: null, hair: null, outfitPrimary: null, outfitAccent: null, silhouette: null };
  const isChild = input.age < 16;
  const skin = readable(sm.skin || palette.find((c) => { const [r, g, b] = hexToRgb(c); return r > 120 && r > g && g > b && r - b > 25 && r - b < 150; }) || '#E3B48C', 0.35, 0.9);
  const hair = readable(sm.hair || [...palette].sort((a, b) => luminance(a) - luminance(b))[0] || '#2A1F2D', 0.06, 0.32);
  const nonSkin = palette.filter((c) => { const [r, g, b] = hexToRgb(c); return !(r > 110 && r > g + 6 && g > b + 2 && r - b > 20); });
  const outfitPrimary = readable(sm.outfitPrimary || nonSkin[0] || palette[2] || '#2F8F5B', 0.2, 0.82);
  const outfitAccent = readable(sm.outfitAccent || nonSkin[1] || palette[3] || palette[4] || '#E2574C', 0.2, 0.88);
  const sil = sm.silhouette;
  const faceShape: PhotoRig['faceShape'] = sil == null ? 'oval' : sil >= 0.82 ? 'round' : sil <= 0.52 ? 'oval' : 'soft-square';
  const build: PhotoRig['build'] = sil == null ? 'average' : sil >= 0.64 ? 'sturdy' : sil <= 0.42 ? 'slim' : 'average';
  const base: Omit<PhotoRig, 'parts' | 'version' | 'builtAt'> = {
    palette: [...new Set([skin, hair, outfitPrimary, outfitAccent, ...palette])].slice(0, 8),
    skin,
    hair,
    outfitPrimary,
    outfitAccent,
    outline: OUT,
    faceShape,
    build,
    gender: input.gender,
    noteBn: `ছবির রঙ ও আকার থেকে তৈরি: ত্বক ${skin}, চুল ${hair}, পোশাক ${outfitPrimary} ও ${outfitAccent}, মুখ ${faceShape === 'round' ? 'গোল' : faceShape === 'oval' ? 'ডিম্বাকৃতি' : 'নরম চৌকো'}, গড়ন ${build === 'slim' ? 'ছিপছিপে' : build === 'sturdy' ? 'হৃষ্টপুষ্ট' : 'মাঝারি'}।${isChild ? ' শিশু গড়ন।' : ''}`,
    noteEn: `Auto-rig from the photo: skin ${skin}, hair ${hair}, outfit ${outfitPrimary} + ${outfitAccent}, ${faceShape} face, ${build} build${isChild ? ', child proportions' : ''}. 13 parts ready: head, 2 eyes, 3 mouths, body, 2 arms, 2 hands, 2 legs.`,
  };
  return { version: 1, builtAt: Date.now(), ...base, parts: buildParts(base) };
}

/** Load the preview image and build the rig from its pixels + palette. Never throws. */
export async function buildPhotoRigFromDataUrl(dataUrl: string, palette: string[], gender: 'female' | 'male', age: number): Promise<PhotoRig> {
  let sample: PhotoSample | null = null;
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('image load failed'));
      el.src = dataUrl;
    });
    sample = samplePhotoPixels(img, img.naturalWidth || 640, img.naturalHeight || 640);
  } catch { /* palette-only rig */ }
  return buildPhotoRig({ palette, gender, age }, sample);
}

/** Override the permanent village look colours with the photo colours so the resident looks like the photo. */
export function photoRigLookPatch(rig: PhotoRig, current: VillageLook): Partial<VillageLook> {
  return {
    skin: rig.skin,
    outfitPrimary: rig.outfitPrimary,
    outfitAccent: rig.outfitAccent,
    topiColor: rig.hair,
    palette: rig.palette,
    build: rig.build,
    faceShape: rig.faceShape,
  };
}

/* ------------------------------ Part drawing ------------------------------- */

function outline(ctx: CanvasRenderingContext2D, lw = 4) {
  ctx.lineWidth = lw;
  ctx.strokeStyle = OUT;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
}

/** Draw one rig part centred on (0,0) in rig units (about 90–130 units tall). */
export function drawPhotoRigPart(ctx: CanvasRenderingContext2D, rig: PhotoRig, partId: string) {
  const { skin, hair, outfitPrimary, outfitAccent } = rig;
  const skinDark = shade(skin, -0.14);
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  switch (partId) {
    case 'head': {
      // Neck.
      ctx.beginPath(); ctx.roundRect(-11, 32, 22, 22, 8); ctx.fillStyle = skinDark; ctx.fill(); outline(ctx, 4);
      const rx = rig.faceShape === 'round' ? 40 : rig.faceShape === 'oval' ? 35 : 38;
      const ry = rig.faceShape === 'round' ? 38 : rig.faceShape === 'oval' ? 43 : 40;
      if (rig.gender === 'female') {
        // Headscarf / hijab drape with face opening, coloured from the hair tone of the photo.
        ctx.beginPath();
        ctx.moveTo(-rx - 8, 4);
        ctx.quadraticCurveTo(-rx - 10, -ry - 12, 0, -ry - 14);
        ctx.quadraticCurveTo(rx + 10, -ry - 12, rx + 8, 4);
        ctx.quadraticCurveTo(rx + 12, 40, rx * 0.7, 48);
        ctx.lineTo(-rx * 0.7, 48);
        ctx.quadraticCurveTo(-rx - 12, 40, -rx - 8, 4);
        ctx.closePath(); ctx.fillStyle = hair; ctx.fill(); outline(ctx, 4.5);
        ctx.beginPath(); ctx.ellipse(0, 0, rx * 0.8, ry * 0.88, 0, 0, Math.PI * 2); ctx.fillStyle = skin; ctx.fill(); outline(ctx, 3.8);
      } else {
        // Ears + face.
        for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(s * (rx - 1), 2, 8, 0, Math.PI * 2); ctx.fillStyle = skin; ctx.fill(); outline(ctx, 3.6); }
        ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2); ctx.fillStyle = skin; ctx.fill(); outline(ctx, 4.5);
        // Hair cap.
        ctx.beginPath();
        ctx.moveTo(-rx, -ry * 0.3);
        ctx.quadraticCurveTo(-rx, -ry - 8, 0, -ry - 8);
        ctx.quadraticCurveTo(rx, -ry - 8, rx, -ry * 0.3);
        ctx.quadraticCurveTo(0, -ry * 0.6, -rx, -ry * 0.3);
        ctx.closePath(); ctx.fillStyle = hair; ctx.fill(); outline(ctx, 4);
      }
      break;
    }
    case 'eye-l':
    case 'eye-r': {
      const dir = partId === 'eye-l' ? -1 : 1;
      ctx.beginPath(); ctx.ellipse(0, 0, 9, 10.5, 0, 0, Math.PI * 2); ctx.fillStyle = '#FFFFFF'; ctx.fill(); outline(ctx, 3.2);
      ctx.beginPath(); ctx.arc(dir * 1.2, 0.5, 4.6, 0, Math.PI * 2); ctx.fillStyle = OUT; ctx.fill();
      ctx.beginPath(); ctx.arc(dir * 1.2 - 1.6, -1.8, 1.7, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.fill();
      break;
    }
    case 'mouth-smile': {
      ctx.beginPath();
      ctx.moveTo(-16, -4); ctx.quadraticCurveTo(0, 11, 16, -4); ctx.quadraticCurveTo(0, 1, -16, -4); ctx.closePath();
      ctx.fillStyle = '#5A2430'; ctx.fill(); outline(ctx, 3.2);
      break;
    }
    case 'mouth-open': {
      ctx.beginPath(); ctx.ellipse(0, 0, 17, 12, 0, 0, Math.PI * 2); ctx.fillStyle = '#5A2430'; ctx.fill(); outline(ctx, 3.2);
      ctx.beginPath(); ctx.roundRect(-11, -9, 22, 5, 2); ctx.fillStyle = '#FFF7EE'; ctx.fill();
      ctx.beginPath(); ctx.ellipse(0, 5, 9, 5, 0, 0, Math.PI * 2); ctx.fillStyle = '#E56A78'; ctx.fill();
      break;
    }
    case 'mouth-talk': {
      ctx.beginPath(); ctx.ellipse(0, 0, 12, 9, 0, 0, Math.PI * 2); ctx.fillStyle = '#5A2430'; ctx.fill(); outline(ctx, 3.2);
      ctx.beginPath(); ctx.ellipse(0, 4, 7, 4, 0, 0, Math.PI * 2); ctx.fillStyle = '#E56A78'; ctx.fill();
      break;
    }
    case 'body': {
      const hem = 24;
      ctx.beginPath();
      ctx.moveTo(-32, -40);
      ctx.quadraticCurveTo(-40, -20, -42, hem);
      ctx.quadraticCurveTo(0, hem + 12, 42, hem);
      ctx.quadraticCurveTo(40, -20, 32, -40);
      ctx.quadraticCurveTo(0, -52, -32, -40);
      ctx.closePath(); ctx.fillStyle = outfitPrimary; ctx.fill(); outline(ctx, 4.5);
      if (rig.gender === 'female') {
        // Dupatta / saree drape.
        ctx.beginPath();
        ctx.moveTo(-30, -36); ctx.quadraticCurveTo(-4, -14, 30, -26);
        ctx.quadraticCurveTo(8, 8, -36, hem - 6); ctx.lineTo(-44, hem);
        ctx.quadraticCurveTo(-38, -10, -30, -36); ctx.closePath();
        ctx.fillStyle = outfitAccent; ctx.fill(); outline(ctx, 3.6);
      } else {
        // Collar + placket + buttons.
        ctx.beginPath(); ctx.moveTo(0, -42); ctx.lineTo(0, hem - 2); outline(ctx, 2.8);
        ctx.beginPath(); ctx.moveTo(-11, -40); ctx.quadraticCurveTo(0, -26, 11, -40); outline(ctx, 3.4);
        for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(0, -16 + i * 14, 2.6, 0, Math.PI * 2); ctx.fillStyle = outfitAccent; ctx.fill(); outline(ctx, 1.5); }
      }
      break;
    }
    case 'arm-l':
    case 'arm-r': {
      const dir = partId === 'arm-l' ? 1 : -1;
      ctx.beginPath(); ctx.roundRect(-10, -36, 20, 72, 10); ctx.fillStyle = outfitPrimary; ctx.fill(); outline(ctx, 4);
      ctx.beginPath(); ctx.roundRect(-10, 22, 20, 12, 5); ctx.fillStyle = outfitAccent; ctx.fill(); outline(ctx, 3.2);
      ctx.beginPath(); ctx.arc(dir * 2, 42, 8, 0, Math.PI * 2); ctx.fillStyle = skin; ctx.fill(); outline(ctx, 3.4);
      break;
    }
    case 'hand-l':
    case 'hand-r': {
      ctx.beginPath(); ctx.arc(0, 0, 15, 0, Math.PI * 2); ctx.fillStyle = skin; ctx.fill(); outline(ctx, 4);
      ctx.beginPath(); ctx.moveTo(-6, 2); ctx.lineTo(-6, 9); ctx.moveTo(0, 3); ctx.lineTo(0, 11); ctx.moveTo(6, 2); ctx.lineTo(6, 9); outline(ctx, 2.2);
      break;
    }
    case 'leg-l':
    case 'leg-r': {
      const legCol = mix(outfitPrimary, '#2B3350', 0.35);
      ctx.beginPath(); ctx.roundRect(-11, -38, 22, 68, 9); ctx.fillStyle = legCol; ctx.fill(); outline(ctx, 4);
      ctx.beginPath(); ctx.ellipse(0, 38, 17, 11, 0, 0, Math.PI * 2); ctx.fillStyle = '#5A3B2E'; ctx.fill(); outline(ctx, 3.8);
      break;
    }
    default:
      break;
  }
  ctx.restore();
}

export interface PartCell {
  id: string;
  labelBn: string;
  labelEn: string;
  scale: number;
}

/** All cells shown in the part sheet, in reading order (head → eyes → mouths → body → arms → hands → legs). */
export const RIG_SHEET_CELLS: PartCell[] = [
  { id: 'head', labelBn: 'মাথা', labelEn: 'Head', scale: 0.92 },
  { id: 'eye-l', labelBn: 'বাঁ চোখ', labelEn: 'Eye L', scale: 2.1 },
  { id: 'eye-r', labelBn: 'ডান চোখ', labelEn: 'Eye R', scale: 2.1 },
  { id: 'mouth-smile', labelBn: 'মুখ · হাসি', labelEn: 'Smile', scale: 2.2 },
  { id: 'mouth-open', labelBn: 'মুখ · খোলা', labelEn: 'Laugh', scale: 2.0 },
  { id: 'mouth-talk', labelBn: 'মুখ · কথা', labelEn: 'Talk', scale: 2.1 },
  { id: 'body', labelBn: 'শরীর', labelEn: 'Body', scale: 0.95 },
  { id: 'arm-l', labelBn: 'বাঁ হাত', labelEn: 'Arm L', scale: 0.95 },
  { id: 'arm-r', labelBn: 'ডান হাত', labelEn: 'Arm R', scale: 0.95 },
  { id: 'hand-l', labelBn: 'বাঁ তালু', labelEn: 'Hand L', scale: 1.5 },
  { id: 'hand-r', labelBn: 'ডান তালু', labelEn: 'Hand R', scale: 1.5 },
  { id: 'leg-l', labelBn: 'বাঁ পা', labelEn: 'Leg L', scale: 0.9 },
  { id: 'leg-r', labelBn: 'ডান পা', labelEn: 'Leg R', scale: 0.9 },
];

/** Draw the full animation part sheet for a photo rig on a canvas. Returns the canvas. */
export function drawPhotoRigSheet(rig: PhotoRig, width = 940, opts: { name?: string; compact?: boolean } = {}): HTMLCanvasElement {
  const cols = 5;
  const rows = 3;
  const cellW = Math.floor((width - 24) / cols);
  const cellH = 150;
  const header = 62;
  const height = header + rows * cellH + 14;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  // Warm paper background.
  const g = ctx.createLinearGradient(0, 0, width, height);
  g.addColorStop(0, '#FFF6E4');
  g.addColorStop(1, '#F3E2C6');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, width, height);
  // Header.
  ctx.fillStyle = '#2A1F2D';
  ctx.font = `700 24px ${BN}`;
  ctx.textBaseline = 'middle';
  ctx.fillText(opts.name ? `${opts.name} — অ্যানিমেশন পার্ট শিট` : 'অ্যানিমেশন পার্ট শিট (Photo Auto-Rig)', 18, 26);
  ctx.font = `500 14px ${BN}`;
  ctx.fillStyle = '#6B5A4A';
  ctx.fillText(`Auto-built from the photo · ${rig.faceShape} face · ${rig.build} build · ${rig.parts.length} parts`, 18, 48);
  // Swatches at right of header.
  rig.palette.slice(0, 6).forEach((c, i) => {
    ctx.beginPath(); ctx.arc(width - 26 - i * 26, 30, 10, 0, Math.PI * 2);
    ctx.fillStyle = c; ctx.fill(); outline(ctx, 2.4);
  });
  RIG_SHEET_CELLS.forEach((cell, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = 12 + col * cellW;
    const y = header + row * cellH;
    // Cell card.
    ctx.beginPath(); ctx.roundRect(x + 4, y + 4, cellW - 8, cellH - 8, 14);
    ctx.fillStyle = '#FFFDF7'; ctx.fill(); outline(ctx, 2.4);
    const cx = x + cellW / 2;
    const cy = y + cellH / 2 - 12;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(cell.scale, cell.scale);
    drawPhotoRigPart(ctx, rig, cell.id);
    ctx.restore();
    // Label.
    ctx.textAlign = 'center';
    ctx.fillStyle = '#2A1F2D';
    ctx.font = `600 14px ${BN}`;
    ctx.fillText(cell.labelBn, cx, y + cellH - 28);
    ctx.fillStyle = '#8A7460';
    ctx.font = `500 11px ${BN}`;
    ctx.fillText(cell.labelEn, cx, y + cellH - 13);
    ctx.textAlign = 'left';
  });
  return canvas;
}
