import type { Keyframe, MouthShape } from '../types';
import { clamp } from './color';
import { uid } from './timeline';

export interface LipSyncResult {
  jaw: Keyframe<number>[];
  mouth: Keyframe<MouthShape>[];
  duration: number;
  frameCount: number;
  peak: number;
  fps: number;
}

export async function decodeAudioBlob(blob: Blob): Promise<AudioBuffer> {
  const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtor) throw new Error('This browser does not support audio analysis.');
  const ctx = new AudioCtor();
  try {
    const data = await blob.arrayBuffer();
    return await ctx.decodeAudioData(data);
  } finally {
    if (ctx.state !== 'closed') void ctx.close();
  }
}

/* ------------------------------- Tiny FFT --------------------------------- */

function fft(re: Float32Array, im: Float32Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wRe = Math.cos(ang);
    const wIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let curRe = 1;
      let curIm = 0;
      for (let k = 0; k < len / 2; k++) {
        const uRe = re[i + k];
        const uIm = im[i + k];
        const vRe = re[i + k + len / 2] * curRe - im[i + k + len / 2] * curIm;
        const vIm = re[i + k + len / 2] * curIm + im[i + k + len / 2] * curRe;
        re[i + k] = uRe + vRe;
        im[i + k] = uIm + vIm;
        re[i + k + len / 2] = uRe - vRe;
        im[i + k + len / 2] = uIm - vIm;
        const nextRe = curRe * wRe - curIm * wIm;
        curIm = curRe * wIm + curIm * wRe;
        curRe = nextRe;
      }
    }
  }
}

function spectralCentroid(mono: Float32Array, center: number, sampleRate: number): number {
  const N = 1024;
  const re = new Float32Array(N);
  const im = new Float32Array(N);
  const start = center - N / 2;
  for (let i = 0; i < N; i++) {
    const idx = start + i;
    const s = idx >= 0 && idx < mono.length ? mono[idx] : 0;
    const win = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1));
    re[i] = s * win;
  }
  fft(re, im);
  let weighted = 0;
  let total = 0;
  const binHz = sampleRate / N;
  for (let k = 2; k < N / 2; k++) {
    const f = k * binHz;
    if (f < 70 || f > 4200) continue;
    const mag = Math.sqrt(re[k] * re[k] + im[k] * im[k]);
    weighted += mag * f;
    total += mag;
  }
  return total > 1e-6 ? weighted / total : 1200;
}

/* ----------------------------- Analysis ----------------------------------- */

export function analyzeAudioBuffer(buffer: AudioBuffer, fps = 24): LipSyncResult {
  const sr = buffer.sampleRate;
  const duration = Math.min(buffer.duration, 120);
  const frameCount = Math.max(1, Math.floor(duration * fps));
  const channels = buffer.numberOfChannels;
  const length = Math.min(buffer.length, Math.floor(duration * sr));
  const mono = new Float32Array(length);
  for (let ch = 0; ch < channels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < length; i++) mono[i] += data[i] / channels;
  }

  const rmsWindow = Math.max(256, Math.floor(sr * 0.04));
  const energies = new Float32Array(frameCount);
  for (let f = 0; f < frameCount; f++) {
    const center = Math.floor(((f + 0.5) / fps) * sr);
    let sum = 0;
    let count = 0;
    for (let i = center - rmsWindow / 2; i < center + rmsWindow / 2; i++) {
      if (i < 0 || i >= length) continue;
      sum += mono[i] * mono[i];
      count++;
    }
    energies[f] = count > 0 ? Math.sqrt(sum / count) : 0;
  }

  let peak = 0;
  for (let i = 0; i < frameCount; i++) peak = Math.max(peak, energies[i]);
  if (peak < 0.002) {
    return {
      jaw: [
        { id: uid('jaw'), time: 0, value: 0 },
        { id: uid('jaw'), time: Math.round((duration - 1 / fps) * fps) / fps, value: 0 },
      ],
      mouth: [{ id: uid('mo'), time: 0, value: 'closed' }],
      duration,
      frameCount,
      peak,
      fps,
    };
  }

  const sortedE = Array.from(energies).sort((a, b) => a - b);
  const ref = Math.max(sortedE[Math.floor(sortedE.length * 0.93)] ?? peak, peak * 0.55, 0.02);
  const gate = Math.max(0.006, ref * 0.09);

  const jaw: Keyframe<number>[] = [];
  // Always start closed so the mouth rests before the first syllable.
  const mouth: Keyframe<MouthShape>[] = [{ id: uid('mo'), time: 0, value: 'closed' }];
  let prevJaw = 0;
  let lastShape: MouthShape = 'closed';

  for (let f = 0; f < frameCount; f++) {
    const time = Math.round((f / fps) * fps) / fps;
    const raw = clamp((energies[f] - gate) / Math.max(0.0001, ref - gate), 0, 1);
    const target = Math.pow(raw, 0.68);
    let jawValue: number;
    if (target >= prevJaw) jawValue = target;
    else jawValue = Math.max(target, prevJaw * 0.38);
    jawValue = Math.round(clamp(jawValue, 0, 1) * 1000) / 1000;
    jaw.push({ id: uid('jaw'), time, value: jawValue });
    prevJaw = jawValue;

    let shape: MouthShape = 'closed';
    if (jawValue > 0.1) {
      const center = Math.floor(((f + 0.5) / fps) * sr);
      const centroid = spectralCentroid(mono, center, sr);
      if (centroid < 760) shape = 'U';
      else if (centroid < 1120) shape = 'O';
      else if (centroid < 1640) shape = 'A';
      else if (centroid < 2350) shape = 'E';
      else shape = 'I';
    } else if (jawValue > 0.04 && energies[f] > gate) {
      shape = 'M';
    }
    if (shape !== lastShape) {
      if (f === 0) mouth[0].value = shape;
      else mouth.push({ id: uid('mo'), time, value: shape });
      lastShape = shape;
    }
  }

  // Make sure the mouth ends closed.
  const endTime = Math.round(Math.max(0, duration - 1 / fps) * fps) / fps;
  if (lastShape !== 'closed' && !mouth.some((k) => Math.abs(k.time - endTime) < 0.0008)) {
    mouth.push({ id: uid('mo'), time: endTime, value: 'closed' });
  }

  return { jaw, mouth, duration, frameCount, peak, fps };
}

export async function analyzeAudioBlob(blob: Blob, fps = 24): Promise<LipSyncResult> {
  const buffer = await decodeAudioBlob(blob);
  return analyzeAudioBuffer(buffer, fps);
}

/* --------------------------- Original demo voice --------------------------- */

function writeAscii(view: DataView, offset: number, text: string) {
  for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
}

function encodeWav(samples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = clamp(samples[i], -1, 1);
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

const VOWEL_FORMANTS: Record<string, [number, number, number]> = {
  A: [780, 1250, 2550],
  E: [530, 1850, 2600],
  I: [320, 2250, 2950],
  O: [520, 920, 2450],
  U: [360, 760, 2300],
  M: [280, 1100, 2300],
};

/** Builds a short, original gibberish "toon voice" clip so lip sync can be tried without a recording. */
export function createDemoVoiceWav(): Blob {
  const sr = 22050;
  const duration = 4.2;
  const total = Math.floor(sr * duration);
  const out = new Float32Array(total);

  const script: [string, number, number, number][] = [
    // vowel, start, length, pitch (Hz)
    ['M', 0.18, 0.12, 235], ['A', 0.32, 0.2, 240], ['E', 0.54, 0.15, 250], ['M', 0.71, 0.1, 235],
    ['O', 0.86, 0.2, 215], ['U', 1.08, 0.16, 205], ['M', 1.26, 0.12, 225], ['I', 1.42, 0.16, 270],
    ['A', 1.6, 0.22, 245], ['M', 1.84, 0.11, 230], ['E', 2.02, 0.15, 260], ['O', 2.2, 0.2, 220],
    ['A', 2.42, 0.17, 240], ['I', 2.62, 0.16, 275], ['M', 2.8, 0.14, 230],
    // small pause, then a brighter question-like phrase
    ['U', 3.18, 0.15, 230], ['A', 3.35, 0.19, 255], ['E', 3.56, 0.15, 275], ['I', 3.73, 0.14, 290],
    ['O', 3.89, 0.16, 240], ['M', 4.07, 0.1, 235],
  ];

  for (const [vowel, start, len, pitch] of script) {
    const formants = VOWEL_FORMANTS[vowel] ?? VOWEL_FORMANTS.A;
    const s0 = Math.floor(start * sr);
    const n = Math.floor(len * sr);
    // Smooth pitch glide across each syllable.
    const bend = vowel === 'I' || vowel === 'E' ? 1.08 : vowel === 'O' || vowel === 'U' ? 0.94 : 1.0;
    for (let i = 0; i < n; i++) {
      const idx = s0 + i;
      if (idx >= total) break;
      const p = i / n;
      const env = Math.pow(Math.sin(Math.PI * Math.min(1, p * 1.06)), 0.72);
      const f0 = pitch * (1 + (bend - 1) * p + 0.018 * Math.sin(2 * Math.PI * 5.5 * (idx / sr)));
      let sample = 0;
      for (let h = 1; h <= 18; h++) {
        const freq = f0 * h;
        if (freq > sr * 0.45) break;
        const g1 = Math.exp(-Math.pow((freq - formants[0]) / 170, 2));
        const g2 = Math.exp(-Math.pow((freq - formants[1]) / 230, 2)) * 0.7;
        const g3 = Math.exp(-Math.pow((freq - formants[2]) / 320, 2)) * 0.38;
        const amp = ((1 / Math.pow(h, 0.75)) * (0.12 + g1 + g2 + g3)) / (1 + h * 0.08);
        sample += Math.sin(2 * Math.PI * freq * (idx / sr) + h * 0.3) * amp;
      }
      out[idx] += sample * env * 0.34;
    }
  }

  // Gentle fade in/out and soft clip.
  const fade = Math.floor(sr * 0.03);
  for (let i = 0; i < fade; i++) {
    out[i] *= i / fade;
    out[total - 1 - i] *= i / fade;
  }
  for (let i = 0; i < total; i++) out[i] = Math.tanh(out[i] * 1.4) * 0.9;
  return encodeWav(out, sr);
}
