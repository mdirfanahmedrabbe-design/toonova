import { GIFEncoder, quantize, applyPalette } from 'gifenc';
import type { Project } from '../types';
import { decodeAudioBlob } from './lipsync';
import { STAGE_H, STAGE_W, preloadLayerImages, renderScene } from './stageRender';
import { sceneAt } from './timeline';

export type ExportFormat = 'mp4' | 'webm' | 'gif';
export type ExportResolutionId = '720p' | '1080p' | '4k';

export interface ExportResolution {
  id: ExportResolutionId;
  label: string;
  sub: string;
  width: number;
  height: number;
  pro: boolean;
}

export const EXPORT_RESOLUTIONS: ExportResolution[] = [
  { id: '720p', label: '720p', sub: 'HD · 1280 × 720', width: 1280, height: 720, pro: false },
  { id: '1080p', label: '1080p FHD', sub: 'Full HD · 1920 × 1080', width: 1920, height: 1080, pro: false },
  { id: '4k', label: '4K Ultra', sub: '3840 × 2160 · Pro', width: 3840, height: 2160, pro: true },
];

const MP4_TYPES = [
  'video/mp4;codecs=avc1.640028,mp4a.40.2',
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4;codecs=avc1,mp4a',
  'video/mp4;codecs=avc1',
  'video/mp4',
];
const WEBM_TYPES = [
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
];

export function supportsMediaRecorder(): boolean {
  return typeof window !== 'undefined' && typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement.prototype.captureStream === 'function';
}

export function isMp4Supported(): boolean {
  if (!supportsMediaRecorder()) return false;
  if (typeof MediaRecorder.isTypeSupported !== 'function') return false;
  return MP4_TYPES.some((t) => MediaRecorder.isTypeSupported(t));
}

export function isWebmSupported(): boolean {
  if (!supportsMediaRecorder()) return false;
  if (typeof MediaRecorder.isTypeSupported !== 'function') return false;
  return WEBM_TYPES.some((t) => MediaRecorder.isTypeSupported(t));
}

function pickMime(format: 'mp4' | 'webm'): { mime: string; base: string; ext: string } | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const candidates = format === 'mp4' ? MP4_TYPES : WEBM_TYPES;
  const mime = candidates.find((t) => MediaRecorder.isTypeSupported(t));
  if (!mime) return null;
  return { mime, base: format === 'mp4' ? 'video/mp4' : 'video/webm', ext: format === 'mp4' ? 'mp4' : 'webm' };
}

export function slugify(name: string) {
  return (name || 'scene').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'scene';
}

export function downloadBlob(blob: Blob, filename: string) {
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

export function renderProjectFrame(ctx: CanvasRenderingContext2D, project: Project, time: number, width = STAGE_W, height = STAGE_H) {
  const state = sceneAt(project, time);
  renderScene(ctx, state, project.layers, { width, height });
}

export interface ExportProgress {
  (info: { phase: 'prepare' | 'render' | 'finish'; progress: number; frame?: number; totalFrames?: number }): void;
}

export interface ExportOptions {
  project: Project;
  format: ExportFormat;
  resolution: ExportResolution;
  onProgress: ExportProgress;
  signal?: AbortSignal;
  onPreviewCanvas?: (canvas: HTMLCanvasElement) => void;
}

export interface ExportResult {
  blob: Blob;
  filename: string;
  format: ExportFormat;
  width: number;
  height: number;
  note?: string;
}

function abortError() {
  return new DOMException('Export cancelled', 'AbortError');
}

async function exportGif(options: ExportOptions): Promise<ExportResult> {
  const { project, resolution, onProgress, signal } = options;
  onProgress({ phase: 'prepare', progress: 0.02 });
  await preloadLayerImages(project.layers);
  const gifFps = 12;
  const width = resolution.width >= 3840 ? 800 : resolution.width >= 1920 ? 640 : 480;
  const height = Math.round((width * STAGE_H) / STAGE_W);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas is not available in this browser.');
  options.onPreviewCanvas?.(canvas);
  const totalFrames = Math.max(1, Math.round(project.duration * gifFps));
  const gif = GIFEncoder();
  const delay = Math.round(1000 / gifFps);

  for (let i = 0; i < totalFrames; i++) {
    if (signal?.aborted) throw abortError();
    const time = Math.min(project.duration, i / gifFps);
    renderProjectFrame(ctx, project, time, width, height);
    const data = ctx.getImageData(0, 0, width, height).data;
    const palette = quantize(data, 256, { format: 'rgb565' });
    const index = applyPalette(data, palette, 'rgb565');
    gif.writeFrame(index, width, height, { palette, delay });
    onProgress({ phase: 'render', progress: 0.05 + 0.9 * ((i + 1) / totalFrames), frame: i + 1, totalFrames });
    if (i % 2 === 0) await new Promise((r) => window.setTimeout(r, 0));
  }
  gif.finish();
  const bytes = gif.bytes();
  const blob = new Blob([bytes.slice().buffer as ArrayBuffer], { type: 'image/gif' });
  onProgress({ phase: 'finish', progress: 1 });
  return {
    blob,
    filename: `toonova-${slugify(project.name)}-${width}p.gif`,
    format: 'gif',
    width,
    height,
    note: 'GIF exports at 12 fps and has no audio.',
  };
}

async function exportVideo(options: ExportOptions): Promise<ExportResult> {
  const { project, format, resolution, onProgress, signal } = options;
  if (format === 'gif') return exportGif(options);
  if (typeof MediaRecorder === 'undefined' || typeof HTMLCanvasElement.prototype.captureStream !== 'function') {
    throw new Error('This browser cannot record video from a canvas. Try GIF export or a current version of Chrome, Edge, Firefox or Safari.');
  }
  const mimeInfo = pickMime(format);
  if (!mimeInfo) {
    const fallback = format === 'mp4' ? 'WebM' : 'MP4';
    throw new Error(`${format.toUpperCase()} recording is not supported in this browser. Choose ${fallback} or GIF instead.`);
  }

  onProgress({ phase: 'prepare', progress: 0.02 });
  await preloadLayerImages(project.layers);

  const width = resolution.width;
  const height = resolution.height;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available in this browser.');
  options.onPreviewCanvas?.(canvas);
  renderProjectFrame(ctx, project, 0, width, height);

  // Audio (optional).
  let audioCtx: AudioContext | null = null;
  let audioSource: AudioBufferSourceNode | null = null;
  let audioDestination: MediaStreamAudioDestinationNode | null = null;
  let decoded: AudioBuffer | null = null;
  if (project.audio) {
    try {
      decoded = await decodeAudioBlob(dataUrlToBlob(project.audio.dataUrl));
    } catch {
      decoded = null;
    }
  }
  if (decoded) {
    const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioCtor) {
      audioCtx = new AudioCtor();
      audioDestination = audioCtx.createMediaStreamDestination();
      audioSource = audioCtx.createBufferSource();
      audioSource.buffer = decoded;
      audioSource.connect(audioDestination);
      await audioCtx.resume().catch(() => undefined);
    }
  }

  const stream = canvas.captureStream(project.fps);
  if (audioDestination) {
    for (const track of audioDestination.stream.getAudioTracks()) stream.addTrack(track);
  }

  const videoBitsPerSecond = width >= 3840 ? 28_000_000 : width >= 1920 ? 12_000_000 : 6_000_000;
  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(stream, {
      mimeType: mimeInfo.mime,
      videoBitsPerSecond,
      audioBitsPerSecond: 160_000,
    });
  } catch {
    try {
      recorder = new MediaRecorder(stream, { mimeType: mimeInfo.base });
    } catch {
      stream.getTracks().forEach((t) => t.stop());
      if (audioCtx) void audioCtx.close();
      throw new Error('The browser refused to start the recorder. Try WebM or GIF instead.');
    }
  }

  const chunks: BlobPart[] = [];
  const cleanup = () => {
    try { audioSource?.stop(); } catch { /* already stopped */ }
    stream.getTracks().forEach((t) => t.stop());
    if (audioCtx && audioCtx.state !== 'closed') void audioCtx.close();
  };

  const blob = await new Promise<Blob>((resolve, reject) => {
    let finished = false;
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };
    recorder.onerror = () => {
      if (!finished) {
        finished = true;
        cleanup();
        reject(new Error('Recording failed in this browser. Try WebM or GIF instead.'));
      }
    };
    recorder.onstop = () => {
      if (finished) return;
      finished = true;
      cleanup();
      resolve(new Blob(chunks, { type: mimeInfo.base }));
    };

    recorder.start(250);
    onProgress({ phase: 'render', progress: 0, frame: 0, totalFrames: Math.round(project.duration * project.fps) });

    const startedAt = performance.now();
    let raf = 0;
    const loop = () => {
      if (finished) return;
      if (signal?.aborted) {
        finished = true;
        try { recorder.stop(); } catch { /* noop */ }
        cleanup();
        reject(abortError());
        return;
      }
      const elapsed = (performance.now() - startedAt) / 1000;
      const t = Math.min(elapsed, project.duration);
      renderProjectFrame(ctx, project, t, width, height);
      onProgress({
        phase: 'render',
        progress: Math.min(0.97, 0.03 + 0.94 * (t / project.duration)),
        frame: Math.min(Math.round(project.duration * project.fps), Math.round(t * project.fps)),
        totalFrames: Math.round(project.duration * project.fps),
      });
      if (elapsed >= project.duration) {
        renderProjectFrame(ctx, project, project.duration, width, height);
        window.setTimeout(() => {
          if (!finished && recorder.state !== 'inactive') {
            try { recorder.stop(); } catch { /* noop */ }
          }
        }, 180);
        return;
      }
      raf = requestAnimationFrame(loop);
    };

    // Start audio and the clock together.
    try {
      audioSource?.start();
    } catch { /* optional */ }
    raf = requestAnimationFrame(loop);
    // Keep a reference to cancel the loop on unmount-like aborts.
    void raf;
  });

  onProgress({ phase: 'finish', progress: 1 });
  return {
    blob,
    filename: `toonova-${slugify(project.name)}-${resolution.id}.${mimeInfo.ext}`,
    format,
    width,
    height,
    note: decoded ? undefined : project.audio ? 'The audio clip could not be recorded; this file is silent.' : undefined,
  };
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const [head, body] = dataUrl.split(',');
  const mime = /data:([^;]+)/.exec(head)?.[1] ?? 'application/octet-stream';
  if (head.includes(';base64')) {
    const bin = atob(body);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  }
  return new Blob([decodeURIComponent(body)], { type: mime });
}

export async function exportToonova(options: ExportOptions): Promise<ExportResult> {
  if (options.format === 'gif') return exportGif(options);
  return exportVideo(options);
}
