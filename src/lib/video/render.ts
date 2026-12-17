// Stage 3 timeline renderer: frame drawing (scenes, overlays, text, transitions, colour
// filters, zoom/pan), browser audio mix (voice, music, SFX, uploaded audio) and MP4/WebM export.
import type { Resident } from '../world/types';
import { clamp, alpha, hexToRgb } from '../color';
import { correctBengali, correctTitle } from '../spell';
import type { TimelineClip, TimelineDoc } from './timeline';
import { sceneDialogueSchedule, slotLipTraits, defaultTextStyle } from './timeline';
import { BN_FONT, ensureBengaliFont, renderPlanSceneFrame, wrapText } from './villageRender';
import { getVoiceClip, ttsSourcesUsed, type VoiceClipMode } from './voice';
import { EXPORT_FPS, exportOffline, offlineExportAvailable } from './offlineExport';

/* --------------------------------- Caches ---------------------------------- */

const imgCache = new Map<string, HTMLImageElement>();
const imgPending = new Map<string, Promise<HTMLImageElement | null>>();

export function loadImage(src: string): Promise<HTMLImageElement | null> {
  const cached = imgCache.get(src);
  if (cached && cached.complete && cached.naturalWidth > 0) return Promise.resolve(cached);
  const pending = imgPending.get(src);
  if (pending) return pending;
  const p = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      imgCache.set(src, img);
      imgPending.delete(src);
      resolve(img);
    };
    img.onerror = () => {
      imgPending.delete(src);
      resolve(null);
    };
    img.src = src;
  });
  imgPending.set(src, p);
  return p;
}

const videoCache = new Map<string, HTMLVideoElement>();
function getVideoEl(src: string): HTMLVideoElement | null {
  if (typeof document === 'undefined') return null;
  let v = videoCache.get(src);
  if (!v) {
    v = document.createElement('video');
    v.src = src;
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.crossOrigin = 'anonymous';
    v.style.display = 'none';
    videoCache.set(src, v);
  }
  return v;
}

export async function preloadTimelineMedia(doc: TimelineDoc) {
  await ensureBengaliFont();
  const jobs: Promise<unknown>[] = [];
  for (const c of doc.clips) {
    if ((c.kind === 'image' || c.kind === 'video') && c.src) {
      if (c.kind === 'image') jobs.push(loadImage(c.src));
      else {
        const v = getVideoEl(c.src);
        if (v) {
          jobs.push(
            new Promise<void>((resolve) => {
              if (v.readyState >= 1) return resolve();
              let done = false;
              const finish = () => { if (!done) { done = true; resolve(); } };
              v.addEventListener('loadedmetadata', finish, { once: true });
              v.addEventListener('error', finish, { once: true });
              window.setTimeout(finish, 2500);
              try { v.load(); } catch { finish(); }
            }),
          );
        }
      }
    }
  }
  await Promise.all(jobs);
}

/* ------------------------------ Clip evaluation ----------------------------- */

function fadeEnvelope(clip: TimelineClip, time: number): number {
  const local = time - clip.start;
  let a = 1;
  if (clip.fadeIn > 0.01 && local < clip.fadeIn) a = Math.min(a, clamp(local / clip.fadeIn, 0, 1));
  const rem = clip.duration - local;
  if (clip.fadeOut > 0.01 && rem < clip.fadeOut) a = Math.min(a, clamp(rem / clip.fadeOut, 0, 1));
  return clamp(a, 0, 1);
}

function filterString(f: TimelineClip['filter'] | undefined): string {
  if (!f) return 'none';
  const parts: string[] = [];
  if (Math.abs(f.brightness - 1) > 0.001) parts.push(`brightness(${clamp(f.brightness, 0.2, 2.5)})`);
  if (Math.abs(f.contrast - 1) > 0.001) parts.push(`contrast(${clamp(f.contrast, 0.2, 2.5)})`);
  if (Math.abs(f.saturation - 1) > 0.001) parts.push(`saturate(${clamp(f.saturation, 0, 3)})`);
  return parts.length ? parts.join(' ') : 'none';
}

function tintOverlay(ctx: CanvasRenderingContext2D, f: TimelineClip['filter'] | undefined, a = 1) {
  if (!f || f.tintAmount <= 0.001) return;
  ctx.save();
  ctx.globalCompositeOperation = 'soft-light';
  ctx.globalAlpha = clamp(f.tintAmount, 0, 0.6) * a;
  ctx.fillStyle = f.tint;
  ctx.fillRect(0, 0, 1280, 720);
  ctx.restore();
}

function zoomAt(clip: TimelineClip, local: number): { scale: number; x: number; y: number } {
  const keys = clip.zoom && clip.zoom.length ? [...clip.zoom].sort((a, b) => a.t - b.t) : null;
  if (!keys) return { scale: 1, x: 0, y: 0 };
  if (local <= keys[0].t) return { scale: keys[0].scale, x: keys[0].x, y: keys[0].y };
  const last = keys[keys.length - 1];
  if (local >= last.t) return { scale: last.scale, x: last.x, y: last.y };
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (local >= a.t && local <= b.t) {
      const k = b.t - a.t <= 0 ? 1 : (local - a.t) / (b.t - a.t);
      return { scale: a.scale + (b.scale - a.scale) * k, x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
    }
  }
  return { scale: last.scale, x: last.x, y: last.y };
}

/* ------------------------------- Frame render ------------------------------ */

function drawMediaClip(ctx: CanvasRenderingContext2D, clip: TimelineClip, time: number, residents: Map<string, Resident>, alphaMul: number, offsetX = 0) {
  const local = time - clip.start;
  const localScene = clip.inPoint + Math.max(0, local);
  const a = clamp(clip.opacity, 0, 1) * fadeEnvelope(clip, time) * alphaMul;
  if (a <= 0.005) return;

  ctx.save();
  ctx.globalAlpha = a;
  if (offsetX) ctx.translate(offsetX, 0);

  if (clip.kind === 'scene' && clip.scene) {
    const z = zoomAt(clip, Math.max(0, local));
    ctx.save();
    ctx.translate(640 + z.x, 360 + z.y);
    ctx.scale(Math.max(0.5, z.scale), Math.max(0.5, z.scale));
    ctx.translate(-640, -360);
    const fs = filterString(clip.filter);
    if (fs !== 'none') {
      try { ctx.filter = fs; } catch { /* older browsers */ }
    }
    const dialogue = sceneDialogueSchedule(clip.scene, residents);
    renderPlanSceneFrame(ctx, clip.scene, localScene, {
      residents,
      dialogue,
      burnSubtitles: !!clip.burnSubtitles,
      sceneCount: 0,
    });
    ctx.filter = 'none';
    ctx.restore();
    tintOverlay(ctx, clip.filter, a);
  } else if (clip.kind === 'image' && clip.src) {
    const img = imgCache.get(clip.src);
    if (img && img.complete && img.naturalWidth > 0) {
      const isOverlay = clip.track === 'overlay';
      const z = zoomAt(clip, Math.max(0, local));
      ctx.save();
      ctx.translate(((clip.x ?? 0.5) * 1280) + (isOverlay ? 0 : (1 - z.scale) * 0), ((clip.y ?? (isOverlay ? 0.3 : 0.5)) * 720));
      ctx.rotate(((clip.rotation ?? 0) * Math.PI) / 180);
      ctx.scale(z.scale, z.scale);
      const fs = filterString(clip.filter);
      if (fs !== 'none') { try { ctx.filter = fs; } catch { /* noop */ } }
      if (isOverlay) {
        const w = 1280 * 0.3 * (clip.scale ?? 1);
        const h = (w * img.naturalHeight) / img.naturalWidth;
        ctx.drawImage(img, -w / 2, -h / 2, w, h);
      } else {
        // Cover the frame for full-screen images.
        const r = Math.max(1280 / img.naturalWidth, 720 / img.naturalHeight);
        const w = img.naturalWidth * r;
        const h = img.naturalHeight * r;
        ctx.drawImage(img, -w / 2, -h / 2, w, h);
      }
      ctx.filter = 'none';
      ctx.restore();
      tintOverlay(ctx, clip.filter, a);
    } else {
      ctx.fillStyle = '#12101A';
      ctx.fillRect(0, 0, 1280, 720);
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.font = `600 28px ${BN_FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText('Image could not be loaded', 640, 360);
    }
  } else if (clip.kind === 'video' && clip.src) {
    const v = getVideoEl(clip.src);
    if (v && v.readyState >= 2) {
      const target = localScene % Math.max(0.1, v.duration || 999);
      if (Math.abs(v.currentTime - target) > 0.35) {
        try { v.currentTime = target; } catch { /* noop */ }
      }
      const isOverlay = clip.track === 'overlay';
      const fs = filterString(clip.filter);
      if (fs !== 'none') { try { ctx.filter = fs; } catch { /* noop */ } }
      if (isOverlay) {
        const w = 1280 * 0.34 * (clip.scale ?? 1);
        const h = (w * (v.videoHeight || 9)) / (v.videoWidth || 16);
        ctx.drawImage(v, ((clip.x ?? 0.5) * 1280) - w / 2, ((clip.y ?? 0.3) * 720) - h / 2, w, h);
      } else {
        const r = Math.max(1280 / (v.videoWidth || 1280), 720 / (v.videoHeight || 720));
        const w = (v.videoWidth || 1280) * r;
        const h = (v.videoHeight || 720) * r;
        ctx.drawImage(v, (1280 - w) / 2, (720 - h) / 2, w, h);
      }
      ctx.filter = 'none';
    } else {
      ctx.fillStyle = '#12101A';
      ctx.fillRect(0, 0, 1280, 720);
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.font = `600 26px ${BN_FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText('Video clip is loading…', 640, 360);
    }
  }
  ctx.restore();
}

function drawTextClip(ctx: CanvasRenderingContext2D, clip: TimelineClip, time: number) {
  const style = clip.textStyle || defaultTextStyle();
  const raw = correctBengali(String(clip.text || ''));
  if (!raw) return;
  const local = Math.max(0, time - clip.start);
  const a = clamp(clip.opacity, 0, 1) * fadeEnvelope(clip, time);
  if (a <= 0.005) return;
  const isCenterTitle = style.position === 'center';
  const isCaption = !!clip.speaker && style.position === 'bottom';
  const size = clamp(style.fontSize || 32, 14, 120);
  const weight = style.bold ? 700 : 500;
  const fontFamily = style.fontFamily === 'display' ? '"Bricolage Grotesque Variable", "Bricolage Grotesque", system-ui, sans-serif' : BN_FONT;
  const maxW = isCenterTitle ? 1000 : 1080;

  ctx.save();
  ctx.globalAlpha = a;
  // Subtle zoom-in for centered title cards.
  if (isCenterTitle) {
    const k = 1 + Math.min(0.05, local * 0.02);
    ctx.translate(640, 360);
    ctx.scale(k, k);
    ctx.translate(-640, -360);
  }
  ctx.font = `${weight} ${size}px ${fontFamily}`;
  ctx.textBaseline = 'middle';
  const lines = wrapText(ctx, raw, maxW, isCenterTitle ? 3 : 2);
  const lineH = size * 1.38;
  let maxLineW = 0;
  for (const l of lines) maxLineW = Math.max(maxLineW, ctx.measureText(l).width);
  const padX = isCenterTitle ? 52 : 26;
  const padY = isCenterTitle ? 34 : 14;
  const speakerH = isCaption ? 28 : 0;
  const boxW = Math.min(1140, maxLineW + padX * 2 + (isCaption ? 12 : 0));
  const boxH = lines.length * lineH + padY * 2 + speakerH;
  const cy = style.position === 'top' ? 96 + boxH / 2 : style.position === 'center' ? 356 : 622 - boxH / 2;
  const cx = style.align === 'left' ? 46 + boxW / 2 : style.align === 'right' ? 1280 - 46 - boxW / 2 : 640;

  if (isCenterTitle) {
    // Decorative warm band behind the title card.
    const grad = ctx.createLinearGradient(0, cy - boxH / 2 - 40, 0, cy + boxH / 2 + 40);
    grad.addColorStop(0, `rgba(14,11,22,0)`);
    grad.addColorStop(0.22, `rgba(14,11,22,${0.72 * (style.bgOpacity || 0.55) + 0.14})`);
    grad.addColorStop(0.78, `rgba(14,11,22,${0.72 * (style.bgOpacity || 0.55) + 0.14})`);
    grad.addColorStop(1, `rgba(14,11,22,0)`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, cy - boxH / 2 - 50, 1280, boxH + 100);
    // Marigold dots + lines.
    ctx.strokeStyle = 'rgba(255,209,102,0.8)'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(280, cy - boxH / 2 - 6); ctx.lineTo(490, cy - boxH / 2 - 6); ctx.moveTo(790, cy - boxH / 2 - 6); ctx.lineTo(1000, cy - boxH / 2 - 6); ctx.stroke();
    for (let i = 0; i < 5; i++) {
      for (const dir of [-1, 1] as const) {
        ctx.fillStyle = i % 2 ? '#FF9A62' : '#FFD166';
        ctx.beginPath(); ctx.arc(640 + dir * (26 + i * 22), cy - boxH / 2 - 6, 6.5, 0, Math.PI * 2); ctx.fill();
      }
    }
  } else if ((style.bgOpacity ?? 0.7) > 0.01) {
    const rgb = hexToRgb(style.bg || '#0E0B16');
    ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},${clamp(style.bgOpacity, 0, 1)})`;
    ctx.beginPath();
    ctx.roundRect(cx - boxW / 2, cy - boxH / 2, boxW, boxH, 16);
    ctx.fill();
    if (!isCaption) {
      ctx.strokeStyle = 'rgba(255,255,255,0.16)'; ctx.lineWidth = 2; ctx.stroke();
    }
  }
  ctx.textAlign = 'center';
  let ty = cy - boxH / 2 + padY + lineH / 2;
  if (isCaption && clip.speaker) {
    ctx.font = `600 ${Math.max(16, size * 0.62)}px ${BN_FONT}`;
    ctx.fillStyle = '#FFD166';
    ctx.fillText(correctTitle(clip.speaker), cx, ty - lineH * 0.34);
  }
  ctx.font = `${weight} ${size}px ${fontFamily}`;
  ctx.fillStyle = style.color || '#FFF8EC';
  for (const line of lines) {
    // Soft shadow improves readability over bright scenes.
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillText(line, cx, ty + 2);
    ctx.fillStyle = style.color || '#FFF8EC';
    ctx.fillText(line, cx, ty);
    ty += lineH;
  }
  ctx.restore();
}

export function renderTimelineFrame(
  ctx: CanvasRenderingContext2D,
  doc: TimelineDoc,
  time: number,
  residents: Map<string, Resident>,
  opts: { width?: number; height?: number } = {},
) {
  const outW = opts.width ?? doc.width ?? 1280;
  const outH = opts.height ?? doc.height ?? 720;
  ctx.save();
  ctx.setTransform(outW / 1280, 0, 0, outH / 720, 0, 0);
  // Base background.
  const grad = ctx.createLinearGradient(0, 0, 0, 720);
  grad.addColorStop(0, '#14111F');
  grad.addColorStop(1, doc.background || '#0E0B16');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1280, 720);

  const active = doc.clips.filter((c) => time >= c.start - 0.0005 && time < c.start + c.duration + 0.0005);
  const t = clamp(time, 0, doc.duration);

  // Video track (scene/image/video clips) with incoming transitions.
  const videoClips = doc.clips.filter((c) => c.track === 'video').sort((a, b) => a.start - b.start);
  const currentVideo = videoClips.find((c) => t >= c.start && t < c.start + c.duration) || null;
  const activeVideo = active.filter((c) => c.track === 'video');
  if (activeVideo.length) {
    for (const clip of activeVideo) {
      const local = t - clip.start;
      const tDur = clip.transition === 'fade' ? 0.4 : clip.transition === 'slide' ? 0.45 : 0;
      let alphaMul = 1;
      let offsetX = 0;
      if (tDur > 0 && local < tDur && clip.kind === 'scene') {
        const prev = videoClips.filter((c) => c !== clip && c.start + c.duration <= clip.start + 0.02).sort((a, b) => b.start - a.start)[0];
        if (prev) {
          // Freeze the last frame of the previous clip underneath the transition.
          const saved = { ...prev, start: Math.max(0, clip.start - prev.duration), duration: prev.duration, fadeIn: 0, fadeOut: 0 };
          drawMediaClip(ctx, { ...saved, transition: 'cut' }, clip.start, residents, 1);
        }
        const p = clamp(local / tDur, 0, 1);
        if (clip.transition === 'fade') alphaMul = p;
        else {
          alphaMul = Math.min(1, p * 1.5);
          offsetX = (1 - Math.pow(p, 2.2)) * 1280;
        }
      }
      drawMediaClip(ctx, clip, t, residents, alphaMul, offsetX);
      void currentVideo;
      break;
    }
  }

  // Overlay track.
  for (const clip of active.filter((c) => c.track === 'overlay')) {
    const local = t - clip.start;
    const tDur = clip.transition === 'fade' ? 0.35 : clip.transition === 'slide' ? 0.4 : 0;
    let alphaMul = 1;
    let offsetX = 0;
    if (tDur > 0 && local < tDur) {
      const p = clamp(local / tDur, 0, 1);
      if (clip.transition === 'fade') alphaMul = p;
      else { alphaMul = Math.min(1, p * 1.5); offsetX = (1 - Math.pow(p, 2.2)) * 1280; }
    }
    drawMediaClip(ctx, clip, t, residents, alphaMul, offsetX);
  }

  // Text track (title cards and captions).
  for (const clip of active.filter((c) => c.track === 'text')) drawTextClip(ctx, clip, t);
  for (const clip of active.filter((c) => c.track === 'overlay' && c.kind === 'text')) drawTextClip(ctx, clip, t);

  // Fade through black at the very end of the timeline.
  const endFade = 0.25;
  if (t > doc.duration - endFade) {
    ctx.fillStyle = `rgba(10,8,16,${clamp((t - (doc.duration - endFade)) / endFade, 0, 1) * 0.85})`;
    ctx.fillRect(0, 0, 1280, 720);
  }
  ctx.restore();
}

/* -------------------------------- Audio mix -------------------------------- */

let mixCtx: AudioContext | null = null;
function getMixCtx(): AudioContext {
  if (!mixCtx) {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) throw new Error('Audio is not supported in this browser.');
    mixCtx = new Ctor();
  }
  return mixCtx;
}

function pcmToBuffer(pcm: Float32Array, sampleRate: number): AudioBuffer {
  const ctx = getMixCtx();
  const buf = ctx.createBuffer(1, Math.max(1, pcm.length), sampleRate);
  buf.copyToChannel(pcm as Float32Array<ArrayBuffer>, 0);
  return buf;
}

/* --- Original browser-synth music bed (gentle flute + tanpura-style pad) --- */

const musicCache = new Map<string, { pcm: Float32Array; sampleRate: number }>();

function synthMusicPcm(duration: number, mood = 'warm'): { pcm: Float32Array; sampleRate: number } {
  const key = `${Math.round(duration * 2)}|${mood}`;
  const cached = musicCache.get(key);
  if (cached) return cached;
  const sr = 44100;
  const total = Math.max(1, Math.floor(duration * sr));
  const out = new Float32Array(total);
  // Sa-re-ga-ma pentatonic-ish scale for a warm Bengali folk feel (C# major-ish: C# D# F# G# A#).
  const scale = [277.18, 311.13, 369.99, 415.3, 466.16, 554.37, 622.25];
  // Slow tanpura-like drone on Sa + Pa.
  for (const [freq, amp] of [[138.59, 0.06], [207.65, 0.045], [277.18, 0.035]] as [number, number][]) {
    for (let i = 0; i < total; i++) {
      const t = i / sr;
      const swell = 0.72 + 0.28 * Math.sin(2 * Math.PI * 0.11 * t + freq);
      out[i] += Math.sin(2 * Math.PI * freq * t) * amp * swell + Math.sin(2 * Math.PI * freq * 2 * t + 0.5) * amp * 0.22 * swell;
    }
  }
  // Melody: one gentle note every 0.9s with soft flute envelope + vibrato.
  const noteLen = 1.35;
  const step = 0.9;
  const melody = [2, 4, 5, 4, 2, 1, 0, 2, 4, 6, 5, 4, 2, 4, 3, 2, 0, 1, 2, 4, 5, 4, 2, 0];
  const notes = Math.ceil(duration / step);
  for (let n = 0; n < notes; n++) {
    const freq = scale[melody[n % melody.length] % scale.length];
    if (n % 7 === 6) continue; // tiny breath pause
    const start = n * step + 0.04;
    const s0 = Math.floor(start * sr);
    const len = Math.floor(noteLen * sr);
    for (let i = 0; i < len; i++) {
      const idx = s0 + i;
      if (idx >= total) break;
      const p = i / len;
      const env = Math.min(1, p / 0.12) * Math.pow(1 - p, 1.4);
      const t = i / sr;
      const vib = 1 + 0.006 * Math.sin(2 * Math.PI * 5.1 * t);
      const phase = 2 * Math.PI * freq * vib * t;
      const s = Math.sin(phase) + 0.32 * Math.sin(2 * phase) + 0.12 * Math.sin(3 * phase) + 0.05 * Math.sin(4 * phase);
      out[idx] += s * env * 0.11;
    }
  }
  // Soft clip + edge fades.
  const fade = Math.floor(sr * 0.8);
  for (let i = 0; i < total; i++) out[i] = Math.tanh(out[i] * 1.15);
  for (let i = 0; i < Math.min(fade, total); i++) {
    out[i] *= i / fade;
    out[total - 1 - i] *= i / fade;
  }
  const res = { pcm: out, sampleRate: sr };
  musicCache.set(key, res);
  return res;
}

/* --- Original browser-synth sound effects --- */

const sfxCache = new Map<string, { pcm: Float32Array; sampleRate: number }>();

function hashSeed(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function synthSfxPcm(cue: string): { pcm: Float32Array; sampleRate: number } {
  const cached = sfxCache.get(cue);
  if (cached) return cached;
  const sr = 44100;
  const dur = cue === 'birds' ? 2.2 : cue === 'chime' ? 1.7 : cue === 'whoosh' ? 0.85 : cue === 'splash' ? 1.0 : 1.2;
  const total = Math.floor(dur * sr);
  const out = new Float32Array(total);
  let seed = hashSeed(cue);
  const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  if (cue === 'whoosh') {
    let lp = 0;
    for (let i = 0; i < total; i++) {
      const p = i / total;
      const env = Math.pow(Math.sin(Math.PI * p), 1.6);
      const cutoff = 0.04 + 0.3 * Math.sin(Math.PI * p);
      lp += (rand() * 2 - 1 - lp) * cutoff;
      out[i] = lp * env * 0.55;
    }
  } else if (cue === 'birds') {
    const chirps: [number, number, number][] = [];
    for (let k = 0; k < 7; k++) chirps.push([0.08 + k * 0.29 + rand() * 0.08, 1.15 + rand() * 0.55, 0.62 + rand() * 0.25]);
    for (const [start, base, amp] of chirps) {
      const c0 = Math.floor(start * sr);
      const len = Math.floor(0.16 * sr);
      for (let i = 0; i < len; i++) {
        const idx = c0 + i;
        if (idx >= total) break;
        const p = i / len;
        const env = Math.sin(Math.PI * p) ** 0.8;
        const f = base * 1500 * (1 + 0.35 * Math.sin(Math.PI * p * 2) + 0.1 * p);
        out[idx] += Math.sin(2 * Math.PI * f * (i / sr)) * env * amp * 0.16;
      }
    }
  } else if (cue === 'chime' || cue === 'bell') {
    const partials = [1, 2.01, 2.99, 4.2, 5.4];
    const base = cue === 'bell' ? 392 : 523.25;
    for (let i = 0; i < total; i++) {
      const t = i / sr;
      let s = 0;
      partials.forEach((p, k) => {
        s += Math.sin(2 * Math.PI * base * p * t + k) * Math.exp(-t * (2.1 + k * 1.5)) * (1 / (k + 1.3));
      });
      out[i] = s * 0.19 * Math.min(1, t / 0.01);
    }
  } else if (cue === 'splash') {
    let lp = 0;
    for (let i = 0; i < total; i++) {
      const t = i / sr;
      const env = Math.min(1, t / 0.02) * Math.exp(-t * 4.2);
      lp += (rand() * 2 - 1 - lp) * 0.25;
      out[i] = (lp * 0.6 + Math.sin(2 * Math.PI * 180 * t * Math.exp(-t * 2)) * 0.25) * env * 0.5;
    }
  } else {
    // Soft thump.
    for (let i = 0; i < total; i++) {
      const t = i / sr;
      out[i] = Math.sin(2 * Math.PI * 92 * t * Math.exp(-t * 3.5)) * Math.exp(-t * 7) * 0.55;
    }
  }
  const fade = Math.floor(sr * 0.02);
  for (let i = 0; i < Math.min(fade, total); i++) { out[i] *= i / fade; out[total - 1 - i] *= i / fade; }
  const res = { pcm: out, sampleRate: sr };
  sfxCache.set(cue, res);
  return res;
}

export interface TimelineAudioResult {
  buffer: AudioBuffer;
  voiceMode: VoiceClipMode | 'none' | 'mixed';
  duration: number;
  missingUploaded: number;
  voiceCount: number;
}

const uploadedDecodeCache = new Map<string, AudioBuffer>();

async function decodeDataUrlAudio(src: string): Promise<AudioBuffer | null> {
  const cached = uploadedDecodeCache.get(src);
  if (cached) return cached;
  try {
    const res = await fetch(src);
    const ab = await res.arrayBuffer();
    const buf = await getMixCtx().decodeAudioData(ab);
    uploadedDecodeCache.set(src, buf);
    return buf;
  } catch {
    return null;
  }
}

export function voiceTraitsForClip(clip: TimelineClip, residents: Map<string, Resident>): { presetId: Resident['voiceTraits']['presetId']; pitch: number; rate: number } {
  const r = clip.residentId ? residents.get(clip.residentId) : undefined;
  if (clip.voicePresetId || clip.voicePitch || clip.voiceRate) {
    return {
      presetId: (clip.voicePresetId || r?.voiceTraits.presetId || 'meye') as Resident['voiceTraits']['presetId'],
      pitch: clip.voicePitch ?? r?.voiceTraits.pitch ?? 1,
      rate: clip.voiceRate ?? r?.voiceTraits.rate ?? 0.95,
    };
  }
  if (r) return r.voiceTraits;
  return { presetId: 'gram-golpo', pitch: 1.02, rate: 0.92 };
}

function scheduleClip(
  ctx: BaseAudioContext,
  dest: AudioNode,
  buffer: AudioBuffer,
  clipStart: number,
  clipDuration: number,
  inPoint: number,
  volume: number,
  fadeIn: number,
  fadeOut: number,
) {
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const gain = ctx.createGain();
  const v = clamp(volume, 0, 2);
  const start = Math.max(0, clipStart);
  const maxDur = Math.max(0.02, Math.min(clipDuration, (buffer.duration - inPoint) / Math.max(0.5, Math.min(1, 1))));
  const srcOffset = clamp(inPoint, 0, Math.max(0, buffer.duration - 0.02));
  const playDur = Math.min(maxDur, buffer.duration - srcOffset);
  if (playDur <= 0.02) return;
  const fi = clamp(fadeIn, 0, playDur * 0.45);
  const fo = clamp(fadeOut, 0, playDur * 0.45);
  gain.gain.setValueAtTime(fi > 0 ? 0.0001 : v, start);
  if (fi > 0) gain.gain.linearRampToValueAtTime(v, start + fi);
  if (fo > 0) {
    gain.gain.setValueAtTime(v, Math.max(start + fi, start + playDur - fo));
    gain.gain.linearRampToValueAtTime(0.0001, start + playDur);
  }
  src.connect(gain);
  gain.connect(dest);
  try {
    src.start(start, srcOffset, playDur);
  } catch {
    /* scheduling error for empty buffer */
  }
}

export async function buildTimelineAudio(
  doc: TimelineDoc,
  residents: Map<string, Resident>,
  opts: { muteVoice?: boolean } = {},
): Promise<TimelineAudioResult> {
  const ctx = getMixCtx();
  await ctx.resume().catch(() => undefined);
  const duration = Math.max(0.5, doc.duration);
  const sr = 44100;
  const offline = new OfflineAudioContext(2, Math.ceil(duration * sr), sr);
  const voiceClips = opts.muteVoice ? [] : doc.clips.filter((c) => c.track === 'voice' && c.text);
  let voiceCount = 0;
  const modes = new Set<string>();
  let missingUploaded = 0;

  // Voice clips.
  for (const clip of voiceClips) {
    const traits = voiceTraitsForClip(clip, residents);
    const voiceId = clip.residentId || 'narrator';
    try {
      const vc = await getVoiceClip(clip.text || '', traits, clip.emotion || '', voiceId);
      modes.add(vc.mode);
      const buf = pcmToBuffer(vc.pcm, vc.sampleRate);
      scheduleClip(offline, offline.destination, buf, clip.start, clip.duration, 0, clip.volume, clip.fadeIn, clip.fadeOut);
      voiceCount++;
    } catch {
      /* skip this line */
    }
  }

  // Music and SFX.
  for (const clip of doc.clips) {
    if (clip.track === 'music') {
      if (clip.src) {
        const buf = await decodeDataUrlAudio(clip.src);
        if (buf) scheduleClip(offline, offline.destination, buf, clip.start, clip.duration, clip.inPoint, clip.volume, clip.fadeIn, clip.fadeOut);
        else missingUploaded++;
      } else {
        const m = synthMusicPcm(clip.inPoint + clip.duration, 'warm');
        const buf = pcmToBuffer(m.pcm, m.sampleRate);
        scheduleClip(offline, offline.destination, buf, clip.start, clip.duration, clip.inPoint, clip.volume, clip.fadeIn, clip.fadeOut);
      }
    } else if (clip.track === 'sfx') {
      if (clip.src) {
        const buf = await decodeDataUrlAudio(clip.src);
        if (buf) scheduleClip(offline, offline.destination, buf, clip.start, clip.duration, clip.inPoint, clip.volume, clip.fadeIn, clip.fadeOut);
        else missingUploaded++;
      } else if (clip.sfxId) {
        const s = synthSfxPcm(clip.sfxId);
        const buf = pcmToBuffer(s.pcm, s.sampleRate);
        scheduleClip(offline, offline.destination, buf, clip.start, clip.duration, 0, clip.volume, clip.fadeIn, clip.fadeOut);
      }
    } else if (clip.track === 'voice' && clip.src && !opts.muteVoice) {
      const buf = await decodeDataUrlAudio(clip.src);
      if (buf) scheduleClip(offline, offline.destination, buf, clip.start, clip.duration, clip.inPoint, clip.volume, clip.fadeIn, clip.fadeOut);
      else missingUploaded++;
    }
  }

  const buffer = await offline.startRendering();
  let voiceMode: TimelineAudioResult['voiceMode'] = 'none';
  if (voiceCount > 0) {
    if (modes.has('http-tts') && modes.has('synth-voice')) voiceMode = 'mixed';
    else if (modes.has('http-tts')) voiceMode = 'http-tts';
    else voiceMode = 'synth-voice';
  }
  return { buffer, voiceMode, duration, missingUploaded, voiceCount };
}

/* --------------------------------- Export ---------------------------------- */

const MP4_TYPES = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a', 'video/mp4;codecs=avc1', 'video/mp4'];
const WEBM_TYPES = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];

function recorderCandidates(format: 'mp4' | 'webm'): { mime: string; base: string; ext: string }[] {
  if (typeof MediaRecorder === 'undefined') return [];
  const list = format === 'mp4' ? MP4_TYPES : WEBM_TYPES;
  const base = format === 'mp4' ? 'video/mp4' : 'video/webm';
  const ext = format === 'mp4' ? 'mp4' : 'webm';
  return list.filter((t) => MediaRecorder.isTypeSupported(t)).map((mime) => ({ mime, base, ext }));
}

/** Some browsers report a codec string as supported but throw when a recorder is constructed. Test the constructor. */
function canConstructRecorder(mimes: string[]): boolean {
  if (typeof MediaRecorder === 'undefined' || typeof HTMLCanvasElement.prototype.captureStream !== 'function') return false;
  try {
    const c = document.createElement('canvas');
    c.width = 32;
    c.height = 18;
    const stream = c.captureStream(1);
    try {
      return mimes.some((m) => {
        if (!MediaRecorder.isTypeSupported(m)) return false;
        try {
          const r = new MediaRecorder(stream, { mimeType: m });
          return !!r;
        } catch {
          return false;
        }
      });
    } finally {
      stream.getTracks().forEach((t) => t.stop());
    }
  } catch {
    return false;
  }
}

export function timelineMp4Supported(): boolean {
  return canConstructRecorder(MP4_TYPES);
}

export function timelineWebmSupported(): boolean {
  return canConstructRecorder(WEBM_TYPES);
}

function probeVideoBlob(blob: Blob): Promise<{ width: number; height: number; duration: number }> {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    v.muted = true;
    v.preload = 'metadata';
    const url = URL.createObjectURL(blob);
    let done = false;
    const finish = (r: { width: number; height: number; duration: number }) => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      URL.revokeObjectURL(url);
      v.removeAttribute('src');
      resolve(r);
    };
    const timer = window.setTimeout(() => finish({ width: v.videoWidth, height: v.videoHeight, duration: 0 }), 6000);
    v.onloadedmetadata = () => finish({ width: v.videoWidth, height: v.videoHeight, duration: Number.isFinite(v.duration) ? v.duration : 0 });
    v.onerror = () => finish({ width: 0, height: 0, duration: 0 });
    v.src = url;
  });
}

export interface TimelineExportOptions {
  format: 'mp4' | 'webm';
  resolution?: '720p' | '1080p';
  onProgress?: (info: { phase: 'prepare' | 'audio' | 'render' | 'finish'; progress: number; time?: number }) => void;
  onPreviewCanvas?: (canvas: HTMLCanvasElement) => void;
  signal?: AbortSignal;
  muteVoice?: boolean;
}

export interface TimelineExportResult {
  blob: Blob;
  filename: string;
  format: 'mp4' | 'webm';
  width: number;
  height: number;
  notes: string[];
  /** Frames actually encoded into the file (offline WebCodecs export). */
  frames?: number;
  fps?: number;
  mode?: 'offline' | 'realtime';
  hasAudio?: boolean;
}

function timelineSlug(s: string) {
  return (s || 'timeline').toLowerCase().trim().replace(/[^a-z0-9\u0980-\u09FF]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'toonova';
}

function buildAudioNotes(audio: TimelineAudioResult, muteVoice?: boolean): string[] {
  const notes: string[] = [];
  if (audio.voiceCount > 0 && !muteVoice) {
    const sources = ttsSourcesUsed();
    if (audio.voiceMode === 'http-tts') {
      const via = sources.includes('proxy') ? 'project /api/tts proxy' : sources.includes('relay') ? 'public relay' : 'cached line audio';
      notes.push(`Voice audio: real Bengali TTS (free Google Bengali voice via ${via}), shaped per character (male, female, child, elder + mood) and mixed in.`);
    } else if (audio.voiceMode === 'synth-voice') {
      notes.push('Voice audio: original synthetic cartoon voice per character (real Bengali TTS was not reachable here).');
    } else if (audio.voiceMode === 'mixed') {
      notes.push('Voice audio: real Bengali TTS where reachable, synthetic cartoon voice for the rest.');
    }
  }
  if (muteVoice) notes.push('Voice track was muted in this export.');
  if (audio.missingUploaded) notes.push(`${audio.missingUploaded} uploaded audio clip(s) could not be decoded and were skipped.`);
  return notes;
}

/**
 * Stage 4 export: render every frame offline at 30 fps (WebCodecs + muxer) so the file always has
 * the full frame count. Falls back to the Stage 3 real-time recorder when WebCodecs is missing.
 */
export async function exportTimeline(doc: TimelineDoc, residents: Map<string, Resident>, opts: TimelineExportOptions): Promise<TimelineExportResult> {
  const { format, onProgress, signal } = opts;
  const width = opts.resolution === '1080p' ? 1920 : 1280;
  const height = opts.resolution === '1080p' ? 1080 : 720;
  const filename = `toonova-${timelineSlug(doc.planTitle || doc.name)}-${opts.resolution || '720p'}.${format}`;
  if (offlineExportAvailable()) {
    let audio: TimelineAudioResult | null = null;
    try {
      onProgress?.({ phase: 'prepare', progress: 0.02 });
      await preloadTimelineMedia(doc);
      onProgress?.({ phase: 'audio', progress: 0.06 });
      audio = await buildTimelineAudio(doc, residents, { muteVoice: opts.muteVoice });
      const duration = Math.max(0.5, doc.duration);
      const res = await exportOffline({
        format,
        width,
        height,
        fps: EXPORT_FPS,
        duration,
        audio: audio.buffer,
        drawFrame: (ctx, t) => { renderTimelineFrame(ctx, doc, t, residents, { width, height }); },
        onPreviewCanvas: opts.onPreviewCanvas,
        signal,
        onProgress: (info) => {
          if (info.phase === 'render') onProgress?.({ phase: 'render', progress: 0.12 + 0.85 * (info.done / info.total), time: info.done / EXPORT_FPS });
          else if (info.phase === 'finish') onProgress?.({ phase: 'finish', progress: 0.99 });
        },
      });
      const notes = buildAudioNotes(audio, opts.muteVoice);
      notes.unshift(`Offline render: ${EXPORT_FPS} fps frame by frame, ${res.frameCount} video frames (${(duration * EXPORT_FPS).toFixed(0)} planned), ${res.videoCodec} video + ${res.audioCodec} audio.`);
      onProgress?.({ phase: 'finish', progress: 1 });
      return { blob: res.blob, filename, format, width, height, notes, frames: res.frameCount, fps: res.fps, mode: 'offline', hasAudio: res.audioFrames > 0 };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
      // Offline path not usable here (unsupported codec, guard trip, ...): try the real-time recorder.
      const fallback = await exportTimelineRealtime(doc, residents, opts, audio || undefined).catch((e2) => {
        const msg = err instanceof Error ? err.message : String(err);
        if (e2 instanceof DOMException && e2.name === 'AbortError') throw e2;
        throw new Error(`Offline export failed (${msg}) and the real-time fallback also failed (${e2 instanceof Error ? e2.message : String(e2)}).`);
      });
      fallback.notes.unshift(`Offline export was not possible here (${err instanceof Error ? err.message : String(err)}); used real-time recording instead.`);
      return fallback;
    }
  }
  return exportTimelineRealtime(doc, residents, opts);
}

async function exportTimelineRealtime(doc: TimelineDoc, residents: Map<string, Resident>, opts: TimelineExportOptions, prebuiltAudio?: TimelineAudioResult): Promise<TimelineExportResult> {
  const { format, onProgress, signal } = opts;
  if (typeof MediaRecorder === 'undefined' || typeof HTMLCanvasElement.prototype.captureStream !== 'function') {
    throw new Error('This browser cannot record video from a canvas. Use a current Chrome, Edge, Firefox or Safari.');
  }
  const candidates = recorderCandidates(format);
  if (!candidates.length) {
    throw new Error(`${format.toUpperCase()} recording is not supported in this browser. ${format === 'mp4' ? 'Choose WebM instead.' : 'Choose MP4 instead.'}`);
  }
  onProgress?.({ phase: 'prepare', progress: 0.02 });
  await preloadTimelineMedia(doc);

  const width = opts.resolution === '1080p' ? 1920 : 1280;
  const height = opts.resolution === '1080p' ? 1080 : 720;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available in this browser.');
  // Draw every frame on a separate offscreen canvas, then copy the finished picture to the recorded canvas.
  // This keeps the recorded canvas fed with one plain blit per frame.
  const drawCanvas = document.createElement('canvas');
  drawCanvas.width = width;
  drawCanvas.height = height;
  const drawCtx = drawCanvas.getContext('2d');
  if (!drawCtx) throw new Error('Canvas is not available in this browser.');
  const blitToRecorded = () => {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(drawCanvas, 0, 0);
    ctx.restore();
  };
  opts.onPreviewCanvas?.(canvas);
  renderTimelineFrame(drawCtx, doc, 0, residents, { width, height });
  blitToRecorded();

  // Build the full audio mix before recording starts so audio and video stay in sync.
  onProgress?.({ phase: 'audio', progress: 0.06 });
  const audio = prebuiltAudio || await buildTimelineAudio(doc, residents, { muteVoice: opts.muteVoice });
  const audioCtx = new AudioContext();
  const dest = audioCtx.createMediaStreamDestination();
  const source = audioCtx.createBufferSource();
  source.buffer = audio.buffer;
  source.connect(dest);
  await audioCtx.resume().catch(() => undefined);

  // Capture frames manually after every draw. Automatic captureStream(fps) can miss frames when a frame takes long to render,
  // which makes some browsers drop the video track from the recording.
  let stream = canvas.captureStream(0);
  let videoTrack = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack | undefined;
  if (!videoTrack || typeof videoTrack.requestFrame !== 'function') {
    stream = canvas.captureStream(doc.fps || 24);
    videoTrack = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack | undefined;
  }
  for (const track of dest.stream.getAudioTracks()) stream.addTrack(track);
  const requestFrame = () => {
    if (videoTrack && typeof videoTrack.requestFrame === 'function') {
      try { videoTrack.requestFrame(); } catch { /* noop */ }
    }
  };

  const videoBitsPerSecond = width >= 1920 ? 12_000_000 : 7_000_000;
  let recorder: MediaRecorder | null = null;
  let chosen = candidates[0];
  for (const cand of candidates) {
    try {
      recorder = new MediaRecorder(stream, { mimeType: cand.mime, videoBitsPerSecond, audioBitsPerSecond: 160_000 });
      chosen = cand;
      break;
    } catch {
      /* try the next codec string */
    }
  }
  if (!recorder) {
    for (const cand of candidates) {
      try {
        recorder = new MediaRecorder(stream, { mimeType: cand.mime });
        chosen = cand;
        break;
      } catch {
        /* try the next codec string */
      }
    }
  }
  if (!recorder) {
    stream.getTracks().forEach((t) => t.stop());
    void audioCtx.close();
    throw new Error('The browser refused to start the recorder. Try the other format.');
  }
  const activeRecorder = recorder;

  const chunks: BlobPart[] = [];
  const cleanup = () => {
    try { source.stop(); } catch { /* already stopped */ }
    stream.getTracks().forEach((t) => t.stop());
    if (audioCtx.state !== 'closed') void audioCtx.close();
  };

  const duration = Math.max(0.5, doc.duration);
  const blob = await new Promise<Blob>((resolve, reject) => {
    let finished = false;
    activeRecorder.ondataavailable = (ev) => { if (ev.data && ev.data.size > 0) chunks.push(ev.data); };
    activeRecorder.onerror = () => {
      if (finished) return;
      finished = true;
      cleanup();
      reject(new Error('Recording failed in this browser. Try the other format.'));
    };
    activeRecorder.onstop = () => {
      if (finished) return;
      finished = true;
      cleanup();
      resolve(new Blob(chunks, { type: chosen.base }));
    };

    activeRecorder.start(250);
    onProgress?.({ phase: 'render', progress: 0.12, time: 0 });
    requestFrame();
    const startedAt = performance.now();
    let raf = 0;
    const loop = () => {
      if (finished) return;
      if (signal?.aborted) {
        finished = true;
        try { activeRecorder.stop(); } catch { /* noop */ }
        cleanup();
        reject(new DOMException('Export cancelled', 'AbortError'));
        return;
      }
      const elapsed = (performance.now() - startedAt) / 1000;
      const t = Math.min(elapsed, duration);
      try {
        renderTimelineFrame(drawCtx, doc, t, residents, { width, height });
        blitToRecorded();
        requestFrame();
      } catch { /* keep the last good frame on screen */ }
      onProgress?.({ phase: 'render', progress: 0.12 + 0.85 * (t / duration), time: t });
      if (elapsed >= duration) {
        try {
          renderTimelineFrame(drawCtx, doc, duration, residents, { width, height });
          blitToRecorded();
          requestFrame();
        } catch { /* keep the last good frame */ }
        window.setTimeout(() => {
          if (!finished && activeRecorder.state !== 'inactive') {
            try { activeRecorder.stop(); } catch { /* noop */ }
          }
        }, 300);
        return;
      }
      raf = requestAnimationFrame(loop);
    };
    try { source.start(); } catch { /* noop */ }
    raf = requestAnimationFrame(loop);
  });

  onProgress?.({ phase: 'finish', progress: 1 });
  // Guard against a silent audio-only recording (some browsers can drop the video track).
  const probe = await probeVideoBlob(blob);
  if (probe.width === 0) {
    throw new Error(`The recorder saved no video track (${format.toUpperCase()} ${chosen.mime}). Choose ${format === 'mp4' ? 'WebM' : 'MP4'} and try again.`);
  }
  const notes: string[] = buildAudioNotes(audio, opts.muteVoice);
  notes.unshift('Real-time recording fallback: this browser has no WebCodecs offline encoder, so frames may drop on slow devices.');
  return {
    blob,
    filename: `toonova-${timelineSlug(doc.planTitle || doc.name)}-${opts.resolution || '720p'}.${chosen.ext}`,
    format,
    width,
    height,
    notes,
    mode: 'realtime',
    hasAudio: true,
  };
}

export function downloadExport(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export { alpha };
