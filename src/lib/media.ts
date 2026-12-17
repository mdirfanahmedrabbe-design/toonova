// Browser-only photo and video helpers. No upload, no server.
import type { ShotSize, VideoAnalysis, VideoSegment } from './world/types';

/* ---------------------------------- Photo ---------------------------------- */

export const MAX_PHOTO_INPUT_BYTES = 10 * 1024 * 1024;

function loadImageFromUrl(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not read this image.'));
    img.src = url;
  });
}

function rgbToHex(r: number, g: number, b: number) {
  return `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;
}

export function extractPaletteFromCanvas(canvas: HTMLCanvasElement, max = 6): string[] {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [];
  const w = canvas.width;
  const h = canvas.height;
  const data = ctx.getImageData(0, 0, w, h).data;
  const buckets = new Map<string, { r: number; g: number; b: number; n: number }>();
  const step = Math.max(1, Math.floor(Math.sqrt((w * h) / 2500)));
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      const i = (y * w + x) * 4;
      const a = data[i + 3];
      if (a < 120) continue;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const key = `${r >> 5}-${g >> 5}-${b >> 5}`;
      const cur = buckets.get(key);
      if (cur) {
        cur.r += r;
        cur.g += g;
        cur.b += b;
        cur.n++;
      } else {
        buckets.set(key, { r, g, b, n: 1 });
      }
    }
  }
  return [...buckets.values()]
    .sort((a, b) => b.n - a.n)
    .slice(0, max)
    .map((c) => rgbToHex(c.r / c.n, c.g / c.n, c.b / c.n));
}

export interface CompressedPhoto {
  dataUrl: string;
  palette: string[];
  width: number;
  height: number;
}

/** Resize a photo to a small JPEG reference (kept in localStorage with the character sheet). */
export async function compressPhoto(file: File, maxSide = 640, quality = 0.82): Promise<CompressedPhoto> {
  if (!file.type.startsWith('image/')) throw new Error('Choose an image file (JPG, PNG or WebP).');
  if (file.size > MAX_PHOTO_INPUT_BYTES) throw new Error('This photo is larger than 10 MB. Use a smaller photo.');
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImageFromUrl(url);
    const ratio = Math.min(1, maxSide / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const w = Math.max(1, Math.round((img.naturalWidth || 1) * ratio));
    const h = Math.max(1, Math.round((img.naturalHeight || 1) * ratio));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas is not available in this browser.');
    ctx.fillStyle = '#F4EADB';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const palette = extractPaletteFromCanvas(canvas, 6);
    let dataUrl = canvas.toDataURL('image/jpeg', quality);
    if (dataUrl.length > 900000) dataUrl = canvas.toDataURL('image/jpeg', 0.65);
    if (dataUrl.length > 1200000) {
      const small = document.createElement('canvas');
      small.width = Math.round(w * 0.7);
      small.height = Math.round(h * 0.7);
      small.getContext('2d')?.drawImage(canvas, 0, 0, small.width, small.height);
      dataUrl = small.toDataURL('image/jpeg', 0.62);
    }
    return { dataUrl, palette, width: w, height: h };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/* ---------------------------------- Video ---------------------------------- */

export const MAX_VIDEO_BYTES = 80 * 1024 * 1024;

function hueName(r: number, g: number, b: number): string {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;
  if (d < 0.08) return l < 0.22 ? 'গাঢ় ধূসর' : l > 0.82 ? 'উজ্জ্বল সাদাটে' : 'ধূসরাভ';
  const s = d / (1 - Math.abs(2 * l - 1) || 1);
  if (s < 0.14) return l < 0.3 ? 'গাঢ় ধূসর' : 'হালকা ধূসরাভ';
  let h = 0;
  if (max === rn) h = ((gn - bn) / d) % 6;
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  h = (h * 60 + 360) % 360;
  if (h < 15 || h >= 340) return 'লালচে';
  if (h < 40) return 'কমলা';
  if (h < 68) return 'হলুদাভ';
  if (h < 160) return 'সবুজাভ';
  if (h < 195) return 'ফিরোজা';
  if (h < 255) return 'নীলাভ';
  if (h < 295) return 'বেগুনি';
  return 'গোলাপি';
}

interface Sample {
  time: number;
  brightness: number;
  color: string;
  hue: string;
  hist: number[];
  /** 32 x 18 grayscale grid used for motion and detail (shot size) estimates. */
  gray: number[];
  /** Horizontal edge energy: low = smooth close-up, high = busy wide shot. */
  edge: number;
}

const GRAY_W = 32;
const GRAY_H = 18;

function motionLabelBn(m: number): string {
  if (m < 0.012) return 'স্থির';
  if (m < 0.05) return 'ধীর নড়াচড়া';
  if (m < 0.11) return 'চলমান';
  return 'দ্রুত নড়াচড়া';
}

function frameDiff(a: number[], b: number[]): number {
  let d = 0;
  for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i]);
  return d / Math.max(1, a.length);
}

/** Estimate speech-like sound from audio energy (RMS) and zero-crossing rate. No speech-to-text. */
async function analyzeAudioFromSrc(src: string, segments: { start: number; end: number }[]): Promise<VideoAnalysis['audio']> {
  const empty = {
    present: false,
    speechLikely: false,
    speechRatio: 0,
    peak: 0,
    note: 'No audio track could be read in the browser.',
    segmentSpeech: [] as { start: number; end: number; ratio: number }[],
  };
  try {
    const res = await fetch(src);
    const ab = await res.arrayBuffer();
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return empty;
    const ctx = new Ctor();
    let buf: AudioBuffer;
    try {
      buf = await ctx.decodeAudioData(ab.slice(0));
    } finally {
      void ctx.close();
    }
    const sr = buf.sampleRate;
    const ch = buf.getChannelData(0);
    const win = Math.max(1, Math.floor(sr * 0.02));
    const frames = Math.floor(ch.length / win);
    if (!frames) return empty;
    const rms = new Float32Array(frames);
    const zcr = new Float32Array(frames);
    let peak = 0;
    for (let f = 0; f < frames; f++) {
      let sum = 0;
      let z = 0;
      let prev = 0;
      for (let i = 0; i < win; i++) {
        const v = ch[f * win + i] || 0;
        sum += v * v;
        if ((v >= 0) !== (prev >= 0)) z++;
        prev = v;
      }
      rms[f] = Math.sqrt(sum / win);
      if (rms[f] > peak) peak = rms[f];
      zcr[f] = z / win;
    }
    if (peak < 0.004) {
      return { present: true, speechLikely: false, speechRatio: 0, peak, note: 'The video has an audio track but it is almost silent.', segmentSpeech: [] };
    }
    const threshold = Math.max(0.012, peak * 0.2);
    const active = new Uint8Array(frames);
    let activeN = 0;
    for (let f = 0; f < frames; f++) {
      // Speech-like: clear energy with a voice-band zero-crossing rate (not pure tone, not hiss).
      if (rms[f] > threshold && zcr[f] > 0.008 && zcr[f] < 0.4) {
        active[f] = 1;
        activeN++;
      }
    }
    const speechRatio = activeN / frames;
    const segmentSpeech = segments.map((seg) => {
      let n = 0;
      let a = 0;
      for (let f = 0; f < frames; f++) {
        const t = ((f + 0.5) * win) / sr;
        if (t >= seg.start && t < seg.end) {
          n++;
          a += active[f];
        }
      }
      return { start: seg.start, end: seg.end, ratio: n ? a / n : 0 };
    });
    return {
      present: true,
      speechLikely: speechRatio > 0.1,
      speechRatio: Math.round(speechRatio * 100) / 100,
      peak: Math.round(peak * 1000) / 1000,
      note: 'Speech is estimated from voice-band audio energy and zero-crossing rate. Speech-to-text is not available in this browser, so words are not transcribed.',
      segmentSpeech: segmentSpeech.map((s) => ({ ...s, ratio: Math.round(s.ratio * 100) / 100 })),
    };
  } catch {
    return empty;
  }
}

function waitForEvent(target: HTMLVideoElement, event: string, timeoutMs: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (err?: Error) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      target.removeEventListener(event, onOk);
      target.removeEventListener('error', onErr);
      signal?.removeEventListener('abort', onAbort);
      if (err) reject(err);
      else resolve();
    };
    const onOk = () => finish();
    const onErr = () => finish(new Error('The browser could not decode this video.'));
    const onAbort = () => finish(Object.assign(new Error('Cancelled'), { cancelled: true }));
    const timer = setTimeout(() => finish(new Error(`Video ${event} timed out.`)), timeoutMs);
    target.addEventListener(event, onOk, { once: true });
    target.addEventListener('error', onErr, { once: true });
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function analyzeVideoSource(src: string, opts: { onProgress?: (msg: string) => void; signal?: AbortSignal; crossOrigin?: boolean } = {}): Promise<VideoAnalysis> {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  if (opts.crossOrigin) video.crossOrigin = 'anonymous';
  video.src = src;
  try {
    opts.onProgress?.('Reading video metadata…');
    await waitForEvent(video, 'loadedmetadata', 15000, opts.signal);
    let duration = Number(video.duration);
    if (!Number.isFinite(duration) || duration <= 0.2) {
      // Some WebM files (browser recordings, screen captures) have no duration header at first.
      // Seeking past the end makes the browser scan the file and report the real duration.
      opts.onProgress?.('Reading the video length…');
      await new Promise<void>((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          video.removeEventListener('durationchange', onDur);
          video.removeEventListener('seeked', finish);
          window.clearTimeout(timer);
          resolve();
        };
        const onDur = () => { if (Number.isFinite(video.duration)) finish(); };
        const timer = window.setTimeout(finish, 5000);
        video.addEventListener('durationchange', onDur);
        video.addEventListener('seeked', finish);
        try { video.currentTime = 1e7; } catch { finish(); }
      });
      duration = Number(video.duration);
      if ((!Number.isFinite(duration) || duration <= 0.2) && video.seekable && video.seekable.length) {
        duration = video.seekable.end(video.seekable.length - 1);
      }
      try { video.currentTime = 0; } catch { /* noop */ }
    }
    if (!Number.isFinite(duration) || duration <= 0.2) throw new Error('This video has no readable duration.');
    const width = video.videoWidth || 0;
    const height = video.videoHeight || 0;
    const sampleCount = Math.max(4, Math.min(28, Math.ceil(duration / 0.8)));
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 36;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Canvas is not available in this browser.');
    const samples: Sample[] = [];
    for (let i = 0; i < sampleCount; i++) {
      if (opts.signal?.aborted) throw Object.assign(new Error('Cancelled'), { cancelled: true });
      const t = Math.min(duration - 0.05, ((i + 0.5) * duration) / sampleCount);
      opts.onProgress?.(`Sampling frame ${i + 1} of ${sampleCount}…`);
      try {
        video.currentTime = Math.max(0, t);
        await waitForEvent(video, 'seeked', 4000, opts.signal);
      } catch (err) {
        if ((err as { cancelled?: boolean })?.cancelled) throw err;
        continue;
      }
      try {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        let r = 0;
        let g = 0;
        let b = 0;
        let n = 0;
        const hist = new Array(64).fill(0);
        for (let p = 0; p < data.length; p += 16) {
          const pr = data[p];
          const pg = data[p + 1];
          const pb = data[p + 2];
          r += pr;
          g += pg;
          b += pb;
          n++;
          hist[((pr >> 6) << 4) | ((pg >> 6) << 2) | (pb >> 6)]++;
        }
        if (!n) continue;
        r /= n;
        g /= n;
        b /= n;
        for (let k = 0; k < 64; k++) hist[k] /= n;
        // 32 x 18 grayscale grid (each cell = 2 x 2 canvas pixels) for motion + detail.
        const gray = new Array(GRAY_W * GRAY_H).fill(0);
        for (let gy = 0; gy < GRAY_H; gy++) {
          for (let gx = 0; gx < GRAY_W; gx++) {
            let sGray = 0;
            for (let dy = 0; dy < 2; dy++) {
              for (let dx = 0; dx < 2; dx++) {
                const i = (((gy * 2 + dy) * canvas.width) + (gx * 2 + dx)) * 4;
                sGray += (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255;
              }
            }
            gray[gy * GRAY_W + gx] = sGray / 4;
          }
        }
        let edge = 0;
        for (let gy = 0; gy < GRAY_H; gy++) {
          for (let gx = 0; gx < GRAY_W - 1; gx++) edge += Math.abs(gray[gy * GRAY_W + gx + 1] - gray[gy * GRAY_W + gx]);
        }
        edge /= GRAY_H * (GRAY_W - 1);
        samples.push({
          time: t,
          brightness: (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255,
          color: rgbToHex(r, g, b),
          hue: hueName(r, g, b),
          hist,
          gray,
          edge,
        });
      } catch {
        /* frame not ready; skip */
      }
    }
    if (!samples.length) throw new Error('The browser could not read frames from this video.');
    const histDiff = (a: number[], b: number[]) => {
      let d = 0;
      for (let k = 0; k < 64; k++) d += Math.abs(a[k] - b[k]);
      return d / 2;
    };
    const cuts: { time: number; score: number }[] = [];
    let lastCut = 0;
    for (let i = 1; i < samples.length; i++) {
      const diff = histDiff(samples[i - 1].hist, samples[i].hist);
      const gap = samples[i].time - lastCut;
      if ((diff > 0.3 && gap >= 1.2) || gap >= 10) {
        cuts.push({ time: samples[i].time, score: diff });
        lastCut = samples[i].time;
      }
    }
    const boundaries = [0, ...cuts.map((c) => c.time), duration];
    const segments: VideoSegment[] = [];
    for (let i = 0; i < boundaries.length - 1; i++) {
      const start = boundaries[i];
      const end = boundaries[i + 1];
      if (end - start < 0.25) continue;
      const inSeg = samples.filter((s) => s.time >= start - 0.01 && s.time < end + 0.01);
      const use = inSeg.length ? inSeg : samples;
      const brightness = use.reduce((sum, s) => sum + s.brightness, 0) / use.length;
      const hueCounts = new Map<string, number>();
      for (const s of use) hueCounts.set(s.hue, (hueCounts.get(s.hue) || 0) + 1);
      const hue = [...hueCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || 'ধূসরাভ';
      const color = use[Math.floor(use.length / 2)]?.color || '#888888';
      // Motion: average pixel change between neighbouring samples inside this segment.
      const segIdx = samples.map((s, k) => ({ s, k })).filter(({ s }) => s.time >= start - 0.01 && s.time < end + 0.01);
      let motionSum = 0;
      let motionN = 0;
      for (let k = 1; k < samples.length; k++) {
        if (samples[k].time >= start && samples[k].time < end) {
          motionSum += frameDiff(samples[k - 1].gray, samples[k].gray);
          motionN++;
        }
      }
      const motion = motionN ? motionSum / motionN : 0;
      // Shot size heuristic: low edge density = large smooth areas (close-up); high = busy wide shot.
      const edgeAvg = use.reduce((sum, s) => sum + s.edge, 0) / Math.max(1, use.length);
      const shotSize: ShotSize = edgeAvg < 0.028 ? 'close-up' : edgeAvg < 0.055 ? 'medium' : 'wide';
      void segIdx;
      segments.push({
        index: segments.length + 1,
        start: Math.round(start * 100) / 100,
        end: Math.round(end * 100) / 100,
        duration: Math.round((end - start) * 100) / 100,
        brightness: Math.round(brightness * 100) / 100,
        hueName: hue,
        color,
        cutScore: Math.round((cuts[i - 1]?.score || 0) * 100) / 100,
        motion: Math.round(motion * 1000) / 1000,
        motionLabel: motionLabelBn(motion),
        shotSize,
        shotSizeBn: shotSize === 'close-up' ? 'কাছের শট' : shotSize === 'wide' ? 'দূরের শট' : 'মাঝারি শট',
      });
    }
    if (!segments.length) {
      segments.push({ index: 1, start: 0, end: Math.round(duration * 100) / 100, duration: Math.round(duration * 100) / 100, brightness: 0.5, hueName: 'ধূসরাভ', color: '#888888', cutScore: 0, motion: 0, motionLabel: 'স্থির', shotSize: 'medium', shotSizeBn: 'মাঝারি শট' });
    }
    // Global motion + palette.
    let gMotionSum = 0;
    let gMotionN = 0;
    for (let k = 1; k < samples.length; k++) {
      gMotionSum += frameDiff(samples[k - 1].gray, samples[k].gray) / Math.max(0.25, samples[k].time - samples[k - 1].time);
      gMotionN++;
    }
    const motionLevel = gMotionN ? Math.round((gMotionSum / gMotionN) * 1000) / 1000 : 0;
    const palette = [...new Set(segments.map((sg) => sg.color))].slice(0, 6);
    // Speech estimate from the audio track (energy + zero-crossing rate).
    opts.onProgress?.('Estimating speech and sound from the audio track…');
    const audio = await analyzeAudioFromSrc(src, segments.map((sg) => ({ start: sg.start, end: sg.end })));
    if (audio && audio.present) {
      for (const sg of segments) {
        const info = audio.segmentSpeech.find((x) => Math.abs(x.start - (sg.start || 0)) < 0.02);
        sg.speechRatio = info?.ratio ?? 0;
        sg.speechLikely = (info?.ratio ?? 0) > 0.15;
      }
    }
    return {
      duration: Math.round(duration * 100) / 100,
      width,
      height,
      segments,
      sampled: samples.length,
      method: 'Browser sampled low-resolution frames with a hidden video element and canvas: shot cuts from colour-histogram difference, colours/brightness from pixel averages, shot size from a frame-detail heuristic (edge density), motion from frame-to-frame pixel change, and speech-likely segments from audio energy + zero-crossing rate. It does not recognise faces, objects or words.',
      palette,
      motionLevel,
      motionLabel: motionLabelBn(motionLevel),
      audio,
    };
  } finally {
    try {
      video.pause();
      video.removeAttribute('src');
      video.load();
    } catch {
      /* ignore */
    }
  }
}

export async function analyzeVideoFile(file: File, opts: { onProgress?: (msg: string) => void; signal?: AbortSignal } = {}): Promise<VideoAnalysis> {
  const okType = file.type.startsWith('video/') || /\.(mp4|webm|mov|m4v|ogv|mkv)$/i.test(file.name);
  if (!okType) throw new Error('Choose a video file such as MP4, WebM or MOV.');
  if (file.size > MAX_VIDEO_BYTES) throw new Error('This video is larger than 80 MB. Use a shorter clip.');
  const url = URL.createObjectURL(file);
  try {
    return await analyzeVideoSource(url, opts);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export interface VideoUrlResult {
  analysis: VideoAnalysis | null;
  note: string;
}

/** Try to read a direct video URL in the browser. Many hosts block this (CORS / login wall). */
export async function analyzeVideoUrl(url: string, opts: { onProgress?: (msg: string) => void; signal?: AbortSignal } = {}): Promise<VideoUrlResult> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { analysis: null, note: 'That is not a valid link. Paste a direct video file link or upload the video.' };
  }
  if (!/^https?:$/.test(parsed.protocol)) return { analysis: null, note: 'Only http and https links are supported.' };
  const looksLikePage = /(youtube\.com|youtu\.be|tiktok\.com|facebook\.com|instagram\.com|vimeo\.com\/\d+\/?$)/i.test(parsed.hostname + parsed.pathname);
  if (looksLikePage) {
    return {
      analysis: null,
      note: 'This is a video page, not a direct video file. A browser cannot open YouTube, TikTok, Facebook or Instagram pages directly. Upload the video file to read its timings. The agents can still make an original village plan from your note and link.',
    };
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  const onAbort = () => ctrl.abort();
  opts.signal?.addEventListener('abort', onAbort, { once: true });
  let objectUrl = '';
  try {
    opts.onProgress?.('Trying to fetch the video link…');
    const res = await fetch(url, { method: 'GET', signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const type = res.headers.get('content-type') || '';
    if (!type.startsWith('video/') && !/\.(mp4|webm|mov|m4v|ogv)(\?|$)/i.test(parsed.pathname + parsed.search)) {
      return {
        analysis: null,
        note: 'The link returned a web page, not a video file. Upload the video file to read its timings. The agents can still make an original village plan from your note and link.',
      };
    }
    const blob = await res.blob();
    if (blob.size > MAX_VIDEO_BYTES) {
      return { analysis: null, note: 'The linked video is larger than 80 MB. Upload a shorter clip to read its timings.' };
    }
    objectUrl = URL.createObjectURL(blob);
    const analysis = await analyzeVideoSource(objectUrl, { ...opts, crossOrigin: false });
    return { analysis, note: 'The browser read the direct video file from this link.' };
  } catch (err) {
    if ((err as { cancelled?: boolean })?.cancelled) throw err;
    return {
      analysis: null,
      note: 'The browser could not read the video at this link (the site blocks cross-origin access, needs a login, or the network failed). Upload the video file to read its timings. The agents can still make an original village plan from your note and link.',
    };
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener('abort', onAbort);
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}
