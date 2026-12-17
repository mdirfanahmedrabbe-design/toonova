// Stage 4 voice engine: real Bengali voices (free Google Translate Bengali voice via the project's
// same-origin /api/tts proxy, then a public relay), shaped into male / female / child / elder
// characters with emotion variation. Generated line audio is cached in this browser so re-renders
// are fast. If no network voice is reachable, a deterministic cartoon-voice synth is used so every
// line still has audio + jaw/mouth timing.
import type { DialogueLine, PlanScene, Resident, ScenePlan, VoiceTraits } from '../world/types';
import { correctBengali } from '../spell';

export type VowelShape = 'A' | 'E' | 'I' | 'O' | 'U' | 'M';

export interface SpeechSyllable {
  t: number;
  dur: number;
  vowel: VowelShape;
  f0Scale: number;
}

export interface SpeechPlan {
  syllables: SpeechSyllable[];
  duration: number;
  rate: number;
  pitch: number;
  text: string;
}

export type VoiceClipMode = 'http-tts' | 'synth-voice';

export interface VoiceClip {
  pcm: Float32Array;
  sampleRate: number;
  duration: number;
  mode: VoiceClipMode;
  text: string;
}

export const VOICE_FALLBACK_NOTE =
  'Real Bengali TTS could not be reached (the /api/tts proxy route and the public relay both failed). Export uses an original synthetic cartoon voice per character with lip sync; browser speech synthesis is used for live preview only.';

export const VOICE_REAL_NOTE =
  'Voice audio: real Bengali speech (free Google Translate Bengali voice through the project TTS proxy, or a public relay), shaped per character (male, female, child, elder) with emotion speed and pitch. Each line is cached in this browser, so re-renders are fast.';

const DEFAULT_TRAITS: VoiceTraits = {
  presetId: 'meye',
  pitch: 1,
  rate: 0.95,
  timbre: 'warm',
  tone: 'warm',
  descriptionBn: 'উষ্ণ বাংলা কণ্ঠ',
};

export function emotionVoiceMod(emotion: string): { pitch: number; rate: number; energy: number } {
  const e = (emotion || '').toLowerCase();
  if (/খুশি|আনন্দ|হাসি|উচ্ছ্বাস|happy|joy|laugh|cheer/.test(e)) return { pitch: 1.08, rate: 1.05, energy: 1.08 };
  if (/দুঃখ|কষ্ট|বিষণ্ন|কাঁদ|sad|sorry|cry|grief/.test(e)) return { pitch: 0.92, rate: 0.86, energy: 0.86 };
  if (/রাগ|বিরক্ত|জোর|angry|mad|firm/.test(e)) return { pitch: 1.04, rate: 1.06, energy: 1.16 };
  if (/অবাক|আশ্চর্য|ভয়|surprise|shock|fear|worry/.test(e)) return { pitch: 1.16, rate: 1.08, energy: 0.98 };
  if (/শান্ত|উষ্ণ|ভালোবাসা|calm|warm|gentle|hope/.test(e)) return { pitch: 0.98, rate: 0.94, energy: 0.95 };
  return { pitch: 1, rate: 1, energy: 1 };
}

function seedFromText(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function prng(seed: number) {
  let a = seed || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function vowelOfChar(ch: string): VowelShape | null {
  if ('অআা'.includes(ch)) return 'A';
  if ('ইঈিী'.includes(ch)) return 'I';
  if ('উঊুূ'.includes(ch)) return 'U';
  if ('এঐেৈ'.includes(ch)) return 'E';
  if ('ওঔোৌ'.includes(ch)) return 'O';
  return null;
}

/** Deterministic syllable plan for a Bengali line. Used for both audio synth and lip sync. */
export function speechPlan(text: string, traits?: Partial<VoiceTraits>, emotion = ''): SpeechPlan {
  const t = traits || DEFAULT_TRAITS;
  const mod = emotionVoiceMod(emotion);
  const rate = Math.max(0.55, Math.min(1.8, (t.rate || 0.95) * mod.rate));
  const pitch = Math.max(0.5, Math.min(2.2, (t.pitch || 1) * mod.pitch));
  const clean = correctBengali(String(text || '').trim()).slice(0, 240) || 'হুম';
  const rand = prng(seedFromText(clean + '|' + (t.presetId || '') + '|' + emotion));
  const syllables: SpeechSyllable[] = [];
  let cursor = 0.12;
  let i = 0;
  const chars = Array.from(clean);
  let pendingVowel: VowelShape | null = null;

  const pushPause = (p: number) => {
    cursor += p / rate;
  };

  while (i < chars.length) {
    const ch = chars[i];
    if (ch === ' ') { pushPause(0.055); i++; continue; }
    if ('।.!?'.includes(ch)) { pushPause(0.3); i++; continue; }
    if (',;:—-'.includes(ch) || ch === '\n') { pushPause(0.17); i++; continue; }
    if (ch === '্') { i++; continue; } // virama: joins consonants, no new vowel
    const v = vowelOfChar(ch);
    if (v) {
      pendingVowel = v;
      // Pool a vowel sign onto the current syllable if it directly follows a consonant syllable.
      if (syllables.length && Math.abs(cursor - (syllables[syllables.length - 1].t + syllables[syllables.length - 1].dur)) < 0.02 && syllables[syllables.length - 1].dur < 0.12) {
        syllables[syllables.length - 1].vowel = v;
        syllables[syllables.length - 1].dur += (0.035 + rand() * 0.05) / rate;
        cursor += (0.035 + rand() * 0.05) / rate;
      } else {
        const dur = (0.1 + rand() * 0.06) / rate;
        syllables.push({ t: cursor, dur, vowel: v, f0Scale: 0.96 + rand() * 0.12 });
        cursor += dur;
      }
      pendingVowel = null;
      i++;
      continue;
    }
    // Consonant or Latin letter: makes a short syllable, vowel filled by the next matra if any.
    const base = pendingVowel || (vowelOfChar(chars[i + 1] || '') ?? (['A', 'O', 'E', 'A', 'I'][Math.floor(rand() * 5)] as VowelShape));
    const isLatin = /[a-zA-Z]/.test(ch);
    if (isLatin) {
      // Collapse runs of Latin letters into syllables of ~2-3 chars.
      let j = i;
      while (j < chars.length && /[a-zA-Z]/.test(chars[j])) j++;
      const run = chars.slice(i, j).join('');
      for (let k = 0; k < run.length; k += 2) {
        const dur = (0.085 + rand() * 0.045) / rate;
        syllables.push({ t: cursor, dur, vowel: (vowelOfChar(run[k]) ?? 'A') as VowelShape, f0Scale: 0.96 + rand() * 0.1 });
        cursor += dur;
      }
      i = j;
      continue;
    }
    const dur = (0.09 + rand() * 0.05) / rate;
    syllables.push({ t: cursor, dur, vowel: base, f0Scale: 0.95 + rand() * 0.14 });
    cursor += dur;
    pendingVowel = null;
    i++;
  }

  // Add a little natural energy arc: slight pitch rise in the middle, fall at the end.
  const n = Math.max(1, syllables.length);
  for (let k = 0; k < syllables.length; k++) {
    const p = k / n;
    syllables[k].f0Scale *= 1 + 0.07 * Math.sin(Math.PI * p) - 0.05 * p;
  }
  const duration = Math.max(0.7, Math.min(16, cursor + 0.12));
  return { syllables, duration, rate, pitch, text: clean };
}

export function estimateSpeechDuration(text: string, traits?: Partial<VoiceTraits>, emotion = ''): number {
  const plan = speechPlan(text, traits, emotion);
  // When real TTS audio for this line is already cached, use its true length so captions and
  // timeline slots match the recorded voice exactly.
  const meta = ttsMeta.get(voiceCacheKey(text, traits, emotion));
  if (meta && meta.duration > 0.2) return meta.duration;
  return plan.duration;
}

/** Jaw + mouth shape at local time `t` (seconds) from the same plan that drives the voice audio. */
export function lipAt(text: string, traits: Partial<VoiceTraits> | undefined, emotion: string, t: number): { open: number; shape: VowelShape | 'closed' } {
  const plan = speechPlan(text, traits, emotion);
  // If the real TTS audio is shorter or longer than the text estimate, stretch the lip timing to
  // match the audio clip that actually plays.
  const meta = ttsMeta.get(voiceCacheKey(text, traits, emotion));
  let tt = t;
  if (meta && meta.duration > 0.15) {
    if (t < 0 || t > meta.duration + 0.08) return { open: 0, shape: 'closed' };
    tt = (Math.min(t, meta.duration) / meta.duration) * plan.duration;
  }
  for (const s of plan.syllables) {
    if (tt >= s.t && tt < s.t + s.dur) {
      const p = (tt - s.t) / s.dur;
      const open = Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, p))), 0.62) * (0.62 + 0.32 * (s.f0Scale - 0.95) * 3);
      return { open: Math.max(0.08, Math.min(1, open)), shape: s.vowel };
    }
  }
  return { open: 0, shape: 'closed' };
}

/* ------------------------------ PCM synthesis ------------------------------ */

const FORMANT_SCALE: Record<VoiceTraits['presetId'], number> = {
  'gram-golpo': 1.06,
  meye: 1.1,
  chele: 0.98,
  baccha: 1.24,
  buro: 0.9,
};

const VOWEL_FORMANTS: Record<VowelShape, [number, number, number]> = {
  A: [780, 1250, 2550],
  E: [530, 1850, 2600],
  I: [320, 2250, 2950],
  O: [520, 920, 2450],
  U: [360, 760, 2300],
  M: [280, 1100, 2300],
};

function synthVoicePcm(plan: SpeechPlan, traits: Partial<VoiceTraits>): { pcm: Float32Array; sampleRate: number } {
  const sr = 22050;
  const total = Math.max(1, Math.floor(plan.duration * sr));
  const out = new Float32Array(total);
  const preset = traits.presetId || 'meye';
  const fscale = FORMANT_SCALE[preset] || 1.05;
  const baseF0 = 152 * plan.pitch;
  const mod = emotionVoiceMod('');
  const rand = prng(seedFromText(plan.text + '|voice'));

  plan.syllables.forEach((syl, si) => {
    const f = VOWEL_FORMANTS[syl.vowel];
    const s0 = Math.floor(syl.t * sr);
    const n = Math.max(1, Math.floor(syl.dur * sr));
    const f0Base = baseF0 * syl.f0Scale;
    const amp = 0.3 * (syl.vowel === 'M' ? 0.55 : 1);
    for (let i = 0; i < n; i++) {
      const idx = s0 + i;
      if (idx >= total) break;
      const p = i / n;
      // Soft attack, longer decay: sounds like a spoken syllable, not a beep.
      const env = Math.pow(Math.sin(Math.PI * Math.min(1, p * 0.92 + 0.04)), 0.55) * (1 - p * 0.22);
      const vibrato = 1 + 0.012 * Math.sin(2 * Math.PI * 5.6 * (idx / sr) + si);
      const glide = 1 + 0.05 * (1 - p) + 0.02 * Math.sin(2 * Math.PI * 3.1 * (idx / sr));
      const f0 = f0Base * vibrato * glide;
      let sample = 0;
      for (let h = 1; h <= 18; h++) {
        const freq = f0 * h;
        if (freq > sr * 0.44) break;
        const g1 = Math.exp(-Math.pow((freq - f[0] * fscale) / (170 * fscale), 2));
        const g2 = Math.exp(-Math.pow((freq - f[1] * fscale) / (230 * fscale), 2)) * 0.7;
        const g3 = Math.exp(-Math.pow((freq - f[2] * fscale) / (320 * fscale), 2)) * 0.36;
        const gain = ((1 / Math.pow(h, 0.78)) * (0.1 + g1 + g2 + g3)) / (1 + h * 0.09);
        sample += Math.sin(2 * Math.PI * freq * (idx / sr) + h * 0.35 + si) * gain;
      }
      // Tiny breath noise at the start of each syllable for articulation.
      const noise = i < n * 0.18 ? (rand() * 2 - 1) * 0.035 * (1 - i / (n * 0.18)) : 0;
      out[idx] += sample * env * amp + noise * env;
    }
  });

  // Gentle soft clip and edge fades.
  const fade = Math.floor(sr * 0.025);
  for (let i = 0; i < total; i++) out[i] = Math.tanh(out[i] * 1.35) * 0.92 * (mod.energy || 1);
  for (let i = 0; i < Math.min(fade, total); i++) {
    out[i] *= i / fade;
    out[total - 1 - i] *= i / fade;
  }
  return { pcm: out, sampleRate: sr };
}

/* ------------------------------ Real Bengali TTS ---------------------------- */

let decodeCtx: AudioContext | null = null;
function getDecodeCtx(): AudioContext {
  if (!decodeCtx) {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) throw new Error('Audio is not supported in this browser.');
    decodeCtx = new Ctor();
  }
  return decodeCtx;
}

export type TtsSource = 'proxy' | 'relay' | 'cache';

/** Real audio length (seconds) for a line+voice, filled when the TTS clip is ready. */
const ttsMeta = new Map<string, { duration: number; source: TtsSource }>();

let proxyBlocked = false;
let relayBlocked = false;
let lastTtsFailure = '';
const ttsSourceUsed = new Set<TtsSource>();

export function getHttpTtsNote(): string {
  if (ttsSourceUsed.size > 0) return '';
  return lastTtsFailure ? `Real TTS unavailable here (${lastTtsFailure}); using synthetic cartoon voices.` : '';
}

/** Which real-TTS route produced audio so far (for honest export notes). */
export function ttsSourcesUsed(): TtsSource[] {
  return Array.from(ttsSourceUsed);
}

/* Persistent line cache: generated TTS audio is kept in this browser so re-renders are fast. */
const VOICE_STORE_KEY = 'toonova.voicecache.v1';
const VOICE_STORE_MAX = 60;
let voiceStore: Record<string, string> | null = null;

function loadVoiceStore(): Record<string, string> {
  if (voiceStore) return voiceStore;
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(VOICE_STORE_KEY) : null;
    const parsed = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    voiceStore = parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    voiceStore = {};
  }
  return voiceStore;
}

function readStoredAudio(key: string): string | null {
  return loadVoiceStore()[key] || null;
}

function storeAudio(key: string, b64: string) {
  try {
    const store = loadVoiceStore();
    store[key] = b64;
    const keys = Object.keys(store);
    if (keys.length > VOICE_STORE_MAX) {
      for (const k of keys.slice(0, keys.length - VOICE_STORE_MAX)) delete store[k];
    }
    localStorage.setItem(VOICE_STORE_KEY, JSON.stringify(store));
  } catch {
    try {
      voiceStore = {};
    } catch { /* noop */ }
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    const part = bytes.subarray(i, i + chunk);
    let sPart = '';
    for (let k = 0; k < part.length; k++) sPart += String.fromCharCode(part[k]);
    bin += sPart;
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function clearVoiceCache() {
  try {
    localStorage.removeItem(VOICE_STORE_KEY);
  } catch { /* noop */ }
  voiceStore = {};
  clipCache.clear();
  ttsMeta.clear();
  ttsSourceUsed.clear();
}

export function voiceCacheStats(): { cachedLines: number } {
  return { cachedLines: Object.keys(loadVoiceStore()).length };
}

/** Optional TTS API base for static-only hosts (build with VITE_API_BASE=https://your-server.example). */
function ttsApiBase(): string {
  try {
    const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
    return String(env?.VITE_API_BASE || '').replace(/\/+$/, '');
  } catch {
    return '';
  }
}

function googleTtsUrl(clean: string): string {
  return `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=gtx&tl=bn&q=${encodeURIComponent(clean)}`;
}

async function fetchAudioBytes(url: string, timeoutMs: number): Promise<Uint8Array | null> {
  if (typeof fetch === 'undefined') return null;
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    const ab = await res.arrayBuffer();
    const bytes = new Uint8Array(ab);
    // A static host without the proxy route answers with index.html; reject non-audio payloads.
    if (ct.includes('text/html') || ct.includes('json')) throw new Error('not audio');
    const head = String.fromCharCode.apply(null, Array.from(bytes.subarray(0, 4)) as unknown as number[]);
    if (head === '<!DO' || head === '{') throw new Error('not audio');
    if (bytes.byteLength < 800) throw new Error('empty audio');
    return bytes;
  } catch (err) {
    lastTtsFailure = err instanceof Error ? err.message : 'network';
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

/** Fetch raw MP3 bytes for a Bengali line: project proxy first, then a public relay. */
async function fetchTtsBytes(clean: string): Promise<{ bytes: Uint8Array; source: TtsSource } | null> {
  const g = googleTtsUrl(clean);
  // 1) Same-origin proxy route (vite dev + preview).
  if (!proxyBlocked) {
    // Same-origin /api/tts (server.mjs or the vite dev proxy). On a static-only host the build can
    // set VITE_API_BASE to a deployed server.mjs URL, e.g. https://toonova-server.onrender.com.
    const bytes = await fetchAudioBytes(`${ttsApiBase()}/api/tts?lang=bn&text=${encodeURIComponent(clean)}`, 6000);
    if (bytes) return { bytes, source: 'proxy' };
    proxyBlocked = true;
  }
  // 2) Public CORS relay to the same free Google Bengali voice (works on static hosts when up).
  if (!relayBlocked) {
    const bytes = await fetchAudioBytes(`https://api.allorigins.win/raw?url=${encodeURIComponent(g)}`, 7000);
    if (bytes) return { bytes, source: 'relay' };
    relayBlocked = true;
  }
  return null;
}

async function decodeMp3(bytes: Uint8Array): Promise<{ pcm: Float32Array; sampleRate: number }> {
  const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const buf = await getDecodeCtx().decodeAudioData(ab);
  const len = buf.length;
  const mono = new Float32Array(len);
  for (let ch = 0; ch < buf.numberOfChannels; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) mono[i] += d[i] / buf.numberOfChannels;
  }
  return { pcm: mono, sampleRate: buf.sampleRate };
}

/* ---------------------- Voice character shaping (real TTS) ------------------ */

/** Pitch/speed factor per permanent voice preset. >1 = higher + faster (child), <1 = deeper + slower (male, elder). */
function presetShape(preset: VoiceTraits['presetId'] | undefined): { ratio: number; gain: number } {
  switch (preset) {
    case 'chele': return { ratio: 0.82, gain: 1.04 };
    case 'baccha': return { ratio: 1.24, gain: 1.02 };
    case 'buro': return { ratio: 0.75, gain: 0.96 };
    case 'gram-golpo': return { ratio: 1.0, gain: 1.0 };
    case 'meye':
    default: return { ratio: 1.0, gain: 1.0 };
  }
}

/** Resample PCM to change pitch + tempo together (linear interpolation, deterministic). */
function resamplePcm(pcm: Float32Array, ratio: number): Float32Array {
  if (Math.abs(ratio - 1) < 0.01) return pcm;
  const outLen = Math.max(1, Math.floor(pcm.length / ratio));
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const src = i * ratio;
    const i0 = Math.floor(src);
    const frac = src - i0;
    const a = pcm[i0] ?? 0;
    const b = pcm[i0 + 1] ?? a;
    out[i] = a + (b - a) * frac;
  }
  return out;
}

/** Shape the shared Bengali TTS voice into the resident's permanent voice + current mood. */
function shapeRealTts(pcm: Float32Array, sampleRate: number, traits: Partial<VoiceTraits>, emotion: string): { pcm: Float32Array; sampleRate: number } {
  const preset = presetShape(traits.presetId);
  const mod = emotionVoiceMod(emotion);
  const pace = (mod.rate + mod.pitch) / 2; // mood drives both speed and brightness
  const fine = Math.max(0.92, Math.min(1.08, ((traits.pitch || 1) - 1) * 0.5 + ((traits.rate || 1) - 1) * 0.5 + 1));
  const ratio = Math.max(0.55, Math.min(1.6, preset.ratio * pace * fine));
  const out = resamplePcm(pcm, ratio);
  const gain = preset.gain * Math.max(0.8, Math.min(1.22, mod.energy));
  if (Math.abs(gain - 1) > 0.01) {
    for (let i = 0; i < out.length; i++) out[i] = Math.tanh(out[i] * gain * 1.08) * 0.95;
  }
  const fade = Math.min(Math.floor(sampleRate * 0.015), Math.floor(out.length / 4));
  for (let i = 0; i < fade; i++) {
    out[i] *= i / fade;
    out[out.length - 1 - i] *= i / fade;
  }
  return { pcm: out, sampleRate };
}

/* --------------------------------- Cache ---------------------------------- */

const clipCache = new Map<string, Promise<VoiceClip>>();

export function voiceCacheKey(text: string, traits: Partial<VoiceTraits> | undefined, emotion: string, _voiceId = ''): string {
  const t = traits || DEFAULT_TRAITS;
  return `${t.presetId || 'meye'}|${(t.pitch ?? 1).toFixed(2)}|${(t.rate ?? 0.95).toFixed(2)}|${emotion}|${String(text || '').trim().slice(0, 190)}`;
}

async function synthFallback(text: string, traits: Partial<VoiceTraits> | undefined, emotion: string): Promise<VoiceClip> {
  const plan = speechPlan(text, traits, emotion);
  const synth = synthVoicePcm(plan, traits || DEFAULT_TRAITS);
  return { pcm: synth.pcm, sampleRate: synth.sampleRate, duration: synth.pcm.length / synth.sampleRate, mode: 'synth-voice', text: plan.text };
}

export function getVoiceClip(text: string, traits: Partial<VoiceTraits> | undefined, emotion: string, voiceId = '', opts: { allowHttp?: boolean } = {}): Promise<VoiceClip> {
  const key = voiceCacheKey(text, traits, emotion, voiceId);
  const cached = clipCache.get(key);
  if (cached) return cached;
  const job = (async (): Promise<VoiceClip> => {
    const plan = speechPlan(text, traits, emotion);
    const clean = plan.text;
    const allowHttp = opts.allowHttp !== false;
    if (allowHttp) {
      try {
        // 1) Persistent line cache (fast re-renders).
        let bytes: Uint8Array | null = null;
        let source: TtsSource = 'cache';
        const stored = readStoredAudio(key);
        if (stored) {
          try { bytes = base64ToBytes(stored); } catch { bytes = null; }
        }
        if (!bytes) {
          const fetched = await fetchTtsBytes(clean);
          if (fetched) {
            bytes = fetched.bytes;
            source = fetched.source;
            storeAudio(key, bytesToBase64(bytes));
          }
        }
        if (bytes) {
          const decoded = await decodeMp3(bytes);
          const shaped = shapeRealTts(decoded.pcm, decoded.sampleRate, traits || DEFAULT_TRAITS, emotion);
          const duration = shaped.pcm.length / shaped.sampleRate;
          ttsSourceUsed.add(source);
          ttsMeta.set(key, { duration, source });
          return { pcm: shaped.pcm, sampleRate: shaped.sampleRate, duration, mode: 'http-tts', text: clean };
        }
      } catch (err) {
        lastTtsFailure = err instanceof Error ? err.message : 'decode failed';
      }
    }
    return synthFallback(text, traits, emotion);
  })();
  clipCache.set(key, job);
  return job;
}

/* ------------------------- Pre-prime voices for a plan ----------------------- */

const NARRATOR_VOICE: VoiceTraits = { presetId: 'gram-golpo', pitch: 1.02, rate: 0.92, timbre: 'warm', tone: 'warm', descriptionBn: 'উষ্ণ বাংলা গল্প-বলার কণ্ঠ' };

function findResidentForLine(line: DialogueLine, scene: PlanScene, residents: Map<string, Resident>): Resident | undefined {
  if (line.characterId) {
    const byId = residents.get(line.characterId);
    if (byId) return byId;
  }
  const name = (line.speaker || '').trim();
  if (name) {
    for (const r of residents.values()) if (r.name === name) return r;
    for (const r of residents.values()) if (r.name.includes(name) || name.includes(r.name)) return r;
    const idx = scene.characterNames.findIndex((n) => n === name || n.includes(name) || name.includes(n));
    if (idx >= 0 && scene.characterIds[idx]) return residents.get(scene.characterIds[idx]);
  }
  return undefined;
}

export interface PrimeVoicesResult {
  total: number;
  real: number;
  synth: number;
  cached: number;
}

/**
 * Fetch + cache the real TTS audio for every line of a plan before the timeline is built, so
 * caption and voice clip lengths match the real recorded audio and re-renders are instant.
 */
export async function primeVoicesForPlan(plan: ScenePlan, residentsArg?: Map<string, Resident>): Promise<PrimeVoicesResult> {
  const residents = residentsArg || new Map<string, Resident>();
  if (!residentsArg) {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('toonova.world.v1') : null;
      const world = raw ? (JSON.parse(raw) as { residents?: Resident[] }) : null;
      for (const r of world?.residents || []) residents.set(r.id, r);
    } catch { /* ignore */ }
  }
  const jobs: Promise<{ real: boolean; cached: boolean }>[] = [];
  for (const scene of plan.scenes || []) {
    const lines = scene.dialogue || [];
    if (!lines.length) {
      const narration = correctBengali(String(scene.narration || scene.summary || '').trim());
      if (narration) jobs.push(runPrime(narration, NARRATOR_VOICE, scene.emotion || '', 'narrator'));
      continue;
    }
    for (const line of lines) {
      const res = findResidentForLine(line, scene, residents);
      const traits = res?.voiceTraits || NARRATOR_VOICE;
      const emotion = line.emotion || scene.emotion || '';
      jobs.push(runPrime(correctBengali(line.text), traits, emotion, res?.voiceId || 'narrator'));
    }
  }
  const results: { real: boolean; cached: boolean }[] = [];
  let cursor = 0;
  const worker = async () => {
    while (cursor < jobs.length) {
      const idx = cursor++;
      results[idx] = await jobs[idx];
    }
  };
  await Promise.all(Array.from({ length: Math.min(3, jobs.length) }, worker));
  const real = results.filter((r) => r.real).length;
  return { total: results.length, real, synth: results.length - real, cached: results.filter((r) => r.cached).length };
}

async function runPrime(text: string, traits: Partial<VoiceTraits>, emotion: string, voiceId: string): Promise<{ real: boolean; cached: boolean }> {
  const key = voiceCacheKey(text, traits, emotion, voiceId);
  const cached = !!readStoredAudio(key);
  try {
    const clip = await getVoiceClip(text, traits, emotion, voiceId);
    return { real: clip.mode === 'http-tts', cached };
  } catch {
    return { real: false, cached };
  }
}

/* --------------------------- Browser TTS preview --------------------------- */

export function browserSpeechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
}

export function findBengaliVoice(): SpeechSynthesisVoice | null {
  if (!browserSpeechSupported()) return null;
  const voices = window.speechSynthesis.getVoices();
  return voices.find((v) => /^bn([-_]|$)/i.test(v.lang)) || voices.find((v) => /bengali|bangla/i.test(v.name)) || null;
}

/** Natural browser voice for live preview only (cannot be recorded to a file). */
export function speakBrowserLine(text: string, traits?: Partial<VoiceTraits>, emotion = ''): boolean {
  if (!browserSpeechSupported()) return false;
  const clean = correctBengali(String(text || '').trim());
  if (!clean) return false;
  const t = traits || DEFAULT_TRAITS;
  const mod = emotionVoiceMod(emotion);
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(clean);
    const voice = findBengaliVoice();
    if (voice) u.voice = voice;
    u.lang = voice?.lang || 'bn-BD';
    u.pitch = Math.max(0.4, Math.min(2, (t.pitch || 1) * mod.pitch));
    u.rate = Math.max(0.5, Math.min(1.6, (t.rate || 0.95) * mod.rate));
    u.volume = 1;
    window.speechSynthesis.speak(u);
    return true;
  } catch {
    return false;
  }
}

export function stopBrowserSpeech() {
  if (!browserSpeechSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    /* noop */
  }
}

export function voiceLabel(mode: VoiceClipMode): string {
  return mode === 'http-tts' ? 'Real Bengali voice (Google bn)' : 'Synthetic cartoon voice';
}
