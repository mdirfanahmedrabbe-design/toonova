// Video Clone: real on-device video analysis. Samples frames with a hidden <video> + canvas,
// finds shot cuts by frame difference, and measures per-shot duration, palette, brightness,
// motion, people estimate (skin-tone blobs) and keyframe thumbnails. No server, no upload.
export interface CloneShot {
  index: number;
  start: number;
  end: number;
  duration: number;
  palette: string[];
  dominant: string;
  hueName: string;
  brightness: number;
  motion: number;
  motionLabel: string;
  people: number;
  shotSize: 'close-up' | 'medium' | 'wide';
  thumbs: string[];
}

export interface CloneAnalysis {
  duration: number;
  rangeStart: number;
  rangeEnd: number;
  width: number;
  height: number;
  aspect: string;
  fps: number;
  sampledFrames: number;
  shots: CloneShot[];
  palette: string[];
  motionLevel: number;
  motionLabel: string;
  method: string;
  sourceLabel: string;
}

export interface CloneAnalyzeOptions {
  rangeStart?: number;
  rangeEnd?: number;
  onProgress?: (msg: string) => void;
  signal?: AbortSignal;
}

const MAX_SAMPLES = 140;
const MAX_FPS = 4;
const MAX_URL_BYTES = 150 * 1024 * 1024;
const GW = 24;
const GH = 14;

export function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return [128, 128, 128];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex(r: number, g: number, b: number) {
  return `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;
}

export function colorDistance(a: string, b: string): number {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  return Math.sqrt((r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2);
}

function hueName(r: number, g: number, b: number): string {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;
  if (d < 0.08) return l < 0.22 ? 'গাঢ় ধূসর' : l > 0.82 ? 'উজ্জ্বল সাদাটে' : 'ধূসরাভ';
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

function motionLabelBn(m: number): string {
  if (m < 0.012) return 'স্থির';
  if (m < 0.05) return 'ধীর নড়াচড়া';
  if (m < 0.11) return 'চলমান';
  return 'দ্রুত নড়াচড়া';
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
    const onErr = () => finish(new Error('The browser could not decode this video. Try an MP4 (H.264) file.'));
    const onAbort = () => finish(Object.assign(new Error('Cancelled'), { cancelled: true }));
    const timer = setTimeout(() => finish(new Error(`Video ${event} timed out.`)), timeoutMs);
    target.addEventListener(event, onOk, { once: true });
    target.addEventListener('error', onErr, { once: true });
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

interface Sample {
  time: number;
  r: number;
  g: number;
  b: number;
  brightness: number;
  hist: number[];
  gray: number[];
  edge: number;
  palette: string[];
  people: number;
  thumb: string;
}

function frameDiff(a: number[], b: number[]): number {
  let d = 0;
  for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i]);
  return d / Math.max(1, a.length);
}

function histDiff(a: number[], b: number[]): number {
  let d = 0;
  for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i]);
  return d / 2;
}

/** Skin-tone blob count on a small grid: simple people estimate (0..4). */
function countPeople(data: Uint8ClampedArray, w: number, h: number): number {
  const cw = 16;
  const ch = 9;
  const mask = new Uint8Array(cw * ch);
  for (let cy = 0; cy < ch; cy++) {
    for (let cx = 0; cx < cw; cx++) {
      let skin = 0;
      let n = 0;
      const x0 = Math.floor((cx * w) / cw);
      const x1 = Math.max(x0 + 1, Math.floor(((cx + 1) * w) / cw));
      const y0 = Math.floor((cy * h) / ch);
      const y1 = Math.max(y0 + 1, Math.floor(((cy + 1) * h) / ch));
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = (y * w + x) * 4;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          // Common RGB skin rule (works for light to brown skin, excludes most green/blue scenery).
          if (r > 80 && g > 35 && b > 15 && max - min > 14 && Math.abs(r - g) > 10 && r > g && r > b) skin++;
          n++;
        }
      }
      mask[cy * cw + cx] = n && skin / n > 0.42 ? 1 : 0;
    }
  }
  const seen = new Uint8Array(cw * ch);
  let blobs = 0;
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i] || seen[i]) continue;
    let area = 0;
    const stack = [i];
    seen[i] = 1;
    while (stack.length) {
      const p = stack.pop() as number;
      area++;
      const px = p % cw;
      const py = Math.floor(p / cw);
      const nb = [p - 1, p + 1, p - cw, p + cw];
      for (const q of nb) {
        if (q < 0 || q >= mask.length) continue;
        const qx = q % cw;
        const qy = Math.floor(q / cw);
        if (Math.abs(qx - px) + Math.abs(qy - py) !== 1) continue;
        if (mask[q] && !seen[q]) {
          seen[q] = 1;
          stack.push(q);
        }
      }
    }
    if (area >= 2) blobs++;
  }
  return Math.min(4, blobs);
}

async function analyzeSource(src: string, opts: CloneAnalyzeOptions & { crossOrigin?: boolean; sourceLabel: string }): Promise<CloneAnalysis> {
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
      opts.onProgress?.('Reading the video length…');
      await new Promise<void>((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          resolve();
        };
        const onDur = () => { if (Number.isFinite(video.duration) && video.duration > 0.2) finish(); };
        const timer = window.setTimeout(finish, 5000);
        video.addEventListener('durationchange', onDur);
        video.addEventListener('seeked', finish);
        video.currentTime = 1e7;
      });
      duration = Number(video.duration);
      if ((!Number.isFinite(duration) || duration <= 0.2) && video.seekable && video.seekable.length) {
        duration = video.seekable.end(video.seekable.length - 1);
      }
      try { video.currentTime = 0; } catch { /* noop */ }
    }
    if (!Number.isFinite(duration) || duration <= 0.2) throw new Error('This video has no readable length.');
    const width = video.videoWidth || 0;
    const height = video.videoHeight || 0;
    const rangeStart = Math.max(0, Math.min(Number(opts.rangeStart) || 0, duration - 0.4));
    const rangeEnd = Math.max(rangeStart + 0.4, Math.min(Number(opts.rangeEnd) || duration, duration));
    const rangeDur = rangeEnd - rangeStart;
    // Sample rate: up to 4 fps, capped so a 2 GB phone stays fast.
    const step = Math.max(1 / MAX_FPS, rangeDur / MAX_SAMPLES);
    const sampleCount = Math.max(2, Math.min(MAX_SAMPLES, Math.ceil(rangeDur / step)));

    const canvas = document.createElement('canvas');
    canvas.width = 96;
    canvas.height = 54;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Canvas is not available in this browser.');
    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = 160;
    thumbCanvas.height = 90;
    const tctx = thumbCanvas.getContext('2d');
    const samples: Sample[] = [];

    for (let i = 0; i < sampleCount; i++) {
      if (opts.signal?.aborted) throw Object.assign(new Error('Cancelled'), { cancelled: true });
      const t = Math.min(rangeEnd - 0.02, rangeStart + (i + 0.5) * step);
      opts.onProgress?.(`Watching frame ${i + 1} of ${sampleCount}…`);
      try {
        video.currentTime = Math.max(0, t);
        await waitForEvent(video, 'seeked', 4000, opts.signal);
      } catch (err) {
        if ((err as { cancelled?: boolean })?.cancelled) throw err;
        continue;
      }
      try {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const data = img.data;
        let r = 0;
        let g = 0;
        let b = 0;
        let n = 0;
        const hist = new Array(64).fill(0);
        const buckets = new Map<number, { r: number; g: number; b: number; n: number }>();
        for (let p = 0; p < data.length; p += 16) {
          const pr = data[p];
          const pg = data[p + 1];
          const pb = data[p + 2];
          r += pr; g += pg; b += pb; n++;
          hist[((pr >> 6) << 4) | ((pg >> 6) << 2) | (pb >> 6)]++;
          const key = ((pr >> 4) << 8) | ((pg >> 4) << 4) | (pb >> 4);
          const cur = buckets.get(key);
          if (cur) { cur.r += pr; cur.g += pg; cur.b += pb; cur.n++; }
          else buckets.set(key, { r: pr, g: pg, b: pb, n: 1 });
        }
        if (!n) continue;
        r /= n; g /= n; b /= n;
        for (let k = 0; k < 64; k++) hist[k] /= n;
        const palette = [...buckets.values()]
          .sort((a, b2) => b2.n - a.n)
          .slice(0, 4)
          .map((c) => rgbToHex(c.r / c.n, c.g / c.n, c.b / c.n));
        // Grayscale grid for motion and shot-size estimate.
        const gray = new Array(GW * GH).fill(0);
        for (let gy = 0; gy < GH; gy++) {
          for (let gx = 0; gx < GW; gx++) {
            const i2 = (Math.floor(((gy + 0.5) * canvas.height) / GH) * canvas.width + Math.floor(((gx + 0.5) * canvas.width) / GW)) * 4;
            gray[gy * GW + gx] = (0.299 * data[i2] + 0.587 * data[i2 + 1] + 0.114 * data[i2 + 2]) / 255;
          }
        }
        let edge = 0;
        for (let gy = 0; gy < GH; gy++) {
          for (let gx = 0; gx < GW - 1; gx++) edge += Math.abs(gray[gy * GW + gx + 1] - gray[gy * GW + gx]);
        }
        edge /= GH * (GW - 1);
        // Keyframe thumbnail (cover crop to 16:9 so nothing looks squeezed).
        let thumb = '';
        if (tctx) {
          const vw = video.videoWidth || 16;
          const vh = video.videoHeight || 9;
          const want = 160 / 90;
          const have = vw / vh;
          let sx = 0, sy = 0, sw = vw, sh = vh;
          if (have > want) { sw = vh * want; sx = (vw - sw) / 2; }
          else { sh = vw / want; sy = (vh - sh) / 2; }
          try {
            tctx.drawImage(video, sx, sy, sw, sh, 0, 0, 160, 90);
            thumb = thumbCanvas.toDataURL('image/jpeg', 0.55);
          } catch { thumb = ''; }
        }
        samples.push({
          time: t,
          r, g, b,
          brightness: (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255,
          hist, gray, edge, palette,
          people: countPeople(data, canvas.width, canvas.height),
          thumb,
        });
      } catch {
        /* frame not ready; skip */
      }
    }
    if (!samples.length) throw new Error('The browser could not read frames from this video.');

    // Shot cuts: colour-histogram + brightness-grid difference between back-to-back samples.
    const cutTimes: number[] = [];
    let lastCut = rangeStart;
    for (let i = 1; i < samples.length; i++) {
      const hd = histDiff(samples[i - 1].hist, samples[i].hist);
      const gd = frameDiff(samples[i - 1].gray, samples[i].gray);
      const gap = samples[i].time - lastCut;
      if (((hd > 0.26 || gd > 0.16) && gap >= 0.45) || gap >= 12) {
        cutTimes.push(samples[i].time);
        lastCut = samples[i].time;
      }
    }
    const boundaries = [rangeStart, ...cutTimes, rangeEnd].filter((t, i, a) => i === 0 || t - a[i - 1] >= 0.3);
    if (boundaries[boundaries.length - 1] < rangeEnd - 0.05) boundaries.push(rangeEnd);

    const shots: CloneShot[] = [];
    for (let i = 0; i < boundaries.length - 1; i++) {
      const b0 = boundaries[i];
      const b1 = boundaries[i + 1];
      if (b1 - b0 < 0.25) continue;
      const inShot = samples.filter((s) => s.time >= b0 - 0.01 && s.time < b1 - 0.01);
      const use = inShot.length ? inShot : samples;
      const brightness = use.reduce((sum, s) => sum + s.brightness, 0) / use.length;
      // Shot palette: aggregate bucket votes across the shot.
      const votes = new Map<string, number>();
      for (const s of use) s.palette.forEach((c, k) => votes.set(c, (votes.get(c) || 0) + (4 - k)));
      const palette = [...votes.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([c]) => c);
      const dominant = palette[0] || rgbToHex(use[0].r, use[0].g, use[0].b);
      const [dr, dg, db] = hexToRgb(dominant);
      let motionSum = 0;
      let motionN = 0;
      for (let k = 1; k < samples.length; k++) {
        if (samples[k].time >= b0 && samples[k].time < b1) {
          const dt = Math.max(0.05, samples[k].time - samples[k - 1].time);
          motionSum += frameDiff(samples[k - 1].gray, samples[k].gray) / Math.max(0.25, dt * 4);
          motionN++;
        }
      }
      const motion = motionN ? motionSum / motionN : 0;
      const edgeAvg = use.reduce((sum, s) => sum + s.edge, 0) / use.length;
      const shotSize: CloneShot['shotSize'] = edgeAvg < 0.028 ? 'close-up' : edgeAvg < 0.055 ? 'medium' : 'wide';
      const peopleSorted = use.map((s) => s.people).sort((a, b) => a - b);
      const people = peopleSorted[Math.floor(peopleSorted.length / 2)] || 0;
      // 1 to 3 keyframe thumbnails across the shot.
      const withThumbs = use.filter((s) => s.thumb);
      const picks: Sample[] = [];
      const wantThumbs = b1 - b0 < 1.6 ? 1 : b1 - b0 < 3.6 ? 2 : 3;
      for (let k = 0; k < wantThumbs && withThumbs.length; k++) {
        const idx = wantThumbs === 1 ? Math.floor(withThumbs.length / 2) : Math.round((k / (wantThumbs - 1)) * (withThumbs.length - 1));
        const pick = withThumbs[Math.min(withThumbs.length - 1, Math.max(0, idx))];
        if (pick && !picks.includes(pick)) picks.push(pick);
      }
      shots.push({
        index: shots.length + 1,
        start: Math.round((b0 - rangeStart) * 100) / 100,
        end: Math.round((b1 - rangeStart) * 100) / 100,
        duration: Math.round((b1 - b0) * 100) / 100,
        palette,
        dominant,
        hueName: hueName(dr, dg, db),
        brightness: Math.round(brightness * 100) / 100,
        motion: Math.round(motion * 1000) / 1000,
        motionLabel: motionLabelBn(motion),
        people,
        shotSize,
        thumbs: picks.map((s) => s.thumb),
      });
    }
    if (!shots.length) {
      shots.push({
        index: 1, start: 0, end: Math.round(rangeDur * 100) / 100, duration: Math.round(rangeDur * 100) / 100,
        palette: ['#888888'], dominant: '#888888', hueName: 'ধূসরাভ', brightness: 0.5, motion: 0, motionLabel: 'স্থির',
        people: 0, shotSize: 'medium', thumbs: samples[samples.length - 1]?.thumb ? [samples[samples.length - 1].thumb] : [],
      });
    }
    let gMotionSum = 0;
    let gMotionN = 0;
    for (let k = 1; k < samples.length; k++) {
      gMotionSum += frameDiff(samples[k - 1].gray, samples[k].gray) / Math.max(0.25, (samples[k].time - samples[k - 1].time) * 4);
      gMotionN++;
    }
    const motionLevel = gMotionN ? Math.round((gMotionSum / gMotionN) * 1000) / 1000 : 0;
    const palette = [...new Set(shots.flatMap((s) => s.palette))].slice(0, 6);
    const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
    const g = width && height ? gcd(width, height) : 0;
    const aspect = width && height ? `${width / g}:${height / g}` : '—';
    return {
      duration: Math.round(rangeDur * 100) / 100,
      rangeStart: Math.round(rangeStart * 100) / 100,
      rangeEnd: Math.round(rangeEnd * 100) / 100,
      width, height, aspect,
      fps: Math.round((1 / step) * 100) / 100,
      sampledFrames: samples.length,
      shots,
      palette,
      motionLevel,
      motionLabel: motionLabelBn(motionLevel),
      method: `Watched ${samples.length} frames at up to ${MAX_FPS} fps in this browser. Shot cuts come from colour-histogram and brightness-grid changes between frames. Each shot has start/end time, length, palette, brightness, motion amount, a people estimate from skin-tone blobs (approximate) and 1–3 keyframe thumbnails. It does not recognise faces, objects or words.`,
      sourceLabel: opts.sourceLabel,
    };
  } finally {
    try {
      video.pause();
      video.removeAttribute('src');
      video.load();
    } catch { /* noop */ }
  }
}

export async function analyzeCloneFile(file: File, opts: CloneAnalyzeOptions = {}): Promise<CloneAnalysis> {
  const okType = file.type.startsWith('video/') || /\.(mp4|webm|mov|m4v|mkv|ogv)$/i.test(file.name);
  if (!okType) throw new Error('Choose a video file (MP4, WebM or MOV).');
  const url = URL.createObjectURL(file);
  try {
    return await analyzeSource(url, { ...opts, sourceLabel: file.name });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function isVideoPageLink(raw: string): boolean {
  try {
    const u = new URL(raw);
    return /(youtube\.com|youtu\.be|facebook\.com|fb\.watch|tiktok\.com|instagram\.com|vimeo\.com|twitter\.com|x\.com)/i.test(u.hostname);
  } catch {
    return false;
  }
}

const URL_MESSAGE_BN = 'এটি YouTube/Facebook/অন্য ভিডিও পেজের লিংক। ব্রাউজার এই পেজ থেকে ভিডিও নামাতে পারে না। সরাসরি ভিডিও ফাইল লিংক (.mp4 / .webm) দিন, অথবা ফোন থেকে ভিডিও ফাইল আপলোড করুন।';
const URL_MESSAGE_EN = 'This is a YouTube/Facebook/other video page link. A browser cannot download the video from these pages. Paste a direct video file link (.mp4 / .webm), or upload the video file from your phone.';

export async function analyzeCloneUrl(rawUrl: string, opts: CloneAnalyzeOptions = {}): Promise<CloneAnalysis> {
  const input = String(rawUrl || '').trim();
  let parsed: URL;
  try {
    parsed = new URL(input);
  } catch {
    throw new Error('That is not a valid link. Paste a direct video file link (.mp4 / .webm) or upload the video.');
  }
  if (!/^https?:$/.test(parsed.protocol)) throw new Error('Only http and https links are supported.');
  if (isVideoPageLink(input)) throw new Error(`${URL_MESSAGE_BN} ${URL_MESSAGE_EN}`);

  // Direct fetch first; then public CORS relays as fallback.
  const attempts: { label: string; url: string }[] = [
    { label: 'direct', url: parsed.toString() },
    { label: 'relay 1', url: `https://api.allorigins.win/raw?url=${encodeURIComponent(parsed.toString())}` },
    { label: 'relay 2', url: `https://corsproxy.io/?url=${encodeURIComponent(parsed.toString())}` },
  ];
  const errors: string[] = [];
  for (let i = 0; i < attempts.length; i++) {
    const a = attempts[i];
    if (opts.signal?.aborted) throw Object.assign(new Error('Cancelled'), { cancelled: true });
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 20000);
    const onAbort = () => ctrl.abort();
    opts.signal?.addEventListener('abort', onAbort, { once: true });
    try {
      opts.onProgress?.(i === 0 ? 'Fetching the video link…' : `Direct fetch was blocked; trying a relay (${a.label})…`);
      const res = await fetch(a.url, { method: 'GET', signal: ctrl.signal, cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const type = (res.headers.get('content-type') || '').toLowerCase();
      if (type.includes('text/html') || type.includes('application/json')) {
        throw new Error('the link returned a web page, not a video file');
      }
      const blob = await res.blob();
      if (blob.size > MAX_URL_BYTES) throw new Error('the linked video is larger than 150 MB');
      if (!blob.size) throw new Error('empty file');
      // Quick magic-byte check so an HTML error page is never treated as video.
      const head = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
      const isHtml = head[0] === 0x3c && /[a-z!]/i.test(String.fromCharCode(head[1] || 32));
      if (isHtml && !/ftyp|webm|EBML/i.test(String.fromCharCode(...Array.from(head)))) {
        throw new Error('the link returned a web page, not a video file');
      }
      const objectUrl = URL.createObjectURL(blob);
      try {
        return await analyzeSource(objectUrl, { ...opts, sourceLabel: input });
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    } catch (err) {
      if ((err as { cancelled?: boolean })?.cancelled) throw err;
      errors.push(a.label + ': ' + (err instanceof Error ? err.message : String(err)));
    } finally {
      clearTimeout(timer);
      opts.signal?.removeEventListener('abort', onAbort);
    }
  }
  throw new Error(`The browser could not read a video from this link (CORS blocked, login wall, or network failed). ${URL_MESSAGE_BN} Technical: ${errors.slice(0, 2).join(' · ')}`);
}
