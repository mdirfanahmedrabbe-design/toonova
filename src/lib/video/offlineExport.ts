// Stage 4 offline export: deterministic frame-by-frame rendering at 30 fps with WebCodecs.
// Time advances by exactly 1/fps every frame, the frame is drawn on an offscreen canvas and
// captured as a VideoFrame, then encoded (H.264/VP9 video + AAC/Opus audio) and muxed into an
// MP4 or WebM file. No real-time recording, so the file gets every frame even when drawing is slow.
import { Muxer as Mp4Muxer, ArrayBufferTarget as Mp4Target } from 'mp4-muxer';
import { Muxer as WebmMuxer, ArrayBufferTarget as WebmTarget } from 'webm-muxer';

export const EXPORT_FPS = 30;
/** Time limit guard: very long timelines are refused instead of running for hours. */
export const MAX_EXPORT_SECONDS = 300;
/** Wall-clock guard: stop an export that takes too long on a very slow device. */
export const MAX_EXPORT_WALL_MS = 45 * 60 * 1000;

export interface OfflineExportOptions {
  format: 'mp4' | 'webm';
  width: number;
  height: number;
  fps?: number;
  duration: number;
  audio: AudioBuffer | null;
  drawFrame: (ctx: CanvasRenderingContext2D, t: number) => void;
  onProgress?: (info: { phase: 'audio' | 'render' | 'finish'; done: number; total: number }) => void;
  onPreviewCanvas?: (canvas: HTMLCanvasElement) => void;
  signal?: AbortSignal;
  videoBitrate?: number;
  maxSeconds?: number;
  maxWallMs?: number;
}

export interface OfflineExportResult {
  blob: Blob;
  frameCount: number;
  audioFrames: number;
  fps: number;
  width: number;
  height: number;
  videoCodec: string;
  audioCodec: string;
  ext: 'mp4' | 'webm';
}

/** True when this browser can encode offline video + audio with WebCodecs. */
export function offlineExportAvailable(): boolean {
  return typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined' && typeof AudioEncoder !== 'undefined' && typeof AudioData !== 'undefined';
}

/**
 * Real capability probe for an audio encoder. `isConfigSupported` can say yes for AAC in Chromium
 * builds that do not ship an AAC encoder, so encode one tiny silent packet and look for output.
 */
async function probeAudioEncoder(codec: 'opus' | 'mp4a.40.2'): Promise<boolean> {
  try {
    let chunks = 0;
    let failed = false;
    const enc = new AudioEncoder({ output: () => { chunks++; }, error: () => { failed = true; } });
    enc.configure({ codec, sampleRate: 48000, numberOfChannels: 2, bitrate: 128_000 });
    const n = codec === 'opus' ? 960 : 1024;
    const ad = new AudioData({ format: 'f32-planar', sampleRate: 48000, numberOfFrames: n, numberOfChannels: 2, timestamp: 0, data: new Float32Array(n * 2) });
    enc.encode(ad);
    ad.close();
    await enc.flush();
    try { enc.close(); } catch { /* noop */ }
    return chunks > 0 && !failed;
  } catch {
    return false;
  }
}

let cachedSupport: { mp4: boolean; webm: boolean } | null = null;

export async function offlineFormatsSupported(): Promise<{ mp4: boolean; webm: boolean }> {
  if (cachedSupport) return cachedSupport;
  const res = { mp4: false, webm: false };
  if (!offlineExportAvailable()) {
    cachedSupport = res;
    return res;
  }
  // Chromium's open-source builds ship an Opus encoder but no AAC encoder, so both containers use
  // Opus audio (Opus inside MP4 is valid and plays in Chrome, Edge, Firefox and VLC).
  try {
    const avc = await VideoEncoder.isConfigSupported({ codec: 'avc1.42001f', width: 1280, height: 720, bitrate: 4_000_000, framerate: 30 });
    const opus = await probeAudioEncoder('opus');
    res.mp4 = !!avc.supported && opus;
  } catch { /* not supported */ }
  try {
    const vp9 = await VideoEncoder.isConfigSupported({ codec: 'vp09.00.10.08', width: 1280, height: 720, bitrate: 4_000_000, framerate: 30 });
    const opus = await probeAudioEncoder('opus');
    res.webm = !!vp9.supported && opus;
  } catch { /* not supported */ }
  cachedSupport = res;
  return res;
}

interface EncodedAudio {
  chunk: EncodedAudioChunk;
  meta: EncodedAudioChunkMetadata | undefined;
}

/** Resample the timeline audio mix to 48 kHz stereo for AAC / Opus encoding. */
async function resampleForEncoding(audio: AudioBuffer, sampleRate: number): Promise<AudioBuffer> {
  if (audio.sampleRate === sampleRate && audio.numberOfChannels === 2) return audio;
  const frames = Math.max(1, Math.ceil(audio.duration * sampleRate));
  const OAC: typeof OfflineAudioContext | undefined =
    typeof OfflineAudioContext !== 'undefined'
      ? OfflineAudioContext
      : (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  if (!OAC) return audio;
  const off = new OAC(2, frames, sampleRate);
  const src = off.createBufferSource();
  src.buffer = audio;
  src.connect(off.destination);
  src.start(0);
  return off.startRendering();
}

async function encodeAudioTrack(
  audio: AudioBuffer,
  sampleRate: number,
  codec: 'mp4a.40.2' | 'opus',
): Promise<EncodedAudio[]> {
  const out: EncodedAudio[] = [];
  let encoderError: Error | null = null;
  const encoder = new AudioEncoder({
    output: (chunk, meta) => { out.push({ chunk, meta: (meta || {}) as EncodedAudioChunkMetadata }); },
    error: (e) => { encoderError = e instanceof Error ? e : new Error(String(e)); },
  });
  encoder.configure({ codec, sampleRate, numberOfChannels: 2, bitrate: 128_000 });
  const pcm = await resampleForEncoding(audio, sampleRate);
  const ch0 = pcm.getChannelData(0);
  const ch1 = pcm.numberOfChannels > 1 ? pcm.getChannelData(1) : ch0;
  const total = pcm.length;
  // Opus wants 20 ms frames (960 samples at 48 kHz); AAC (if ever used) wants 1024.
  const block = codec === 'opus' ? 960 : 1024;
  let nextYield = performance.now() + 120;
  for (let start = 0; start < total; start += block) {
    if (encoderError) throw encoderError;
    const n = Math.min(block, total - start);
    const data = new Float32Array(n * 2);
    data.set(ch0.subarray(start, start + n), 0);
    data.set(ch1.subarray(start, start + n), n);
    const ad = new AudioData({
      format: 'f32-planar',
      sampleRate,
      numberOfFrames: n,
      numberOfChannels: 2,
      timestamp: Math.round((start / sampleRate) * 1e6),
      data,
    });
    try {
      encoder.encode(ad);
    } catch (e) {
      ad.close();
      throw new Error(`Audio encoding failed: ${(encoderError as Error | null)?.message || (e instanceof Error ? e.message : String(e))}`);
    }
    ad.close();
    if (performance.now() > nextYield) {
      await new Promise((r) => setTimeout(r, 0));
      nextYield = performance.now() + 120;
    }
  }
  try {
    await encoder.flush();
  } catch (e) {
    throw new Error(`Audio encoding failed: ${(encoderError as Error | null)?.message || (e instanceof Error ? e.message : String(e))}`);
  }
  try { encoder.close(); } catch { /* already closed after an error */ }
  if (encoderError) throw new Error(`Audio encoding failed: ${(encoderError as Error).message}`);
  return out;
}

/**
 * Render the whole timeline frame by frame at `fps` (default 30) and encode it into an MP4 or WebM.
 * Throws when WebCodecs is missing; the caller can then fall back to real-time recording.
 */
export async function exportOffline(opts: OfflineExportOptions): Promise<OfflineExportResult> {
  const fps = opts.fps || EXPORT_FPS;
  const maxSeconds = opts.maxSeconds ?? MAX_EXPORT_SECONDS;
  const maxWallMs = opts.maxWallMs ?? MAX_EXPORT_WALL_MS;
  const duration = Math.max(0.1, opts.duration);
  if (duration > maxSeconds) {
    throw new Error(`This timeline is ${duration.toFixed(0)}s long. Offline export is limited to ${Math.round(maxSeconds / 60)} minutes per file, so split it into shorter timelines.`);
  }
  if (!offlineExportAvailable()) throw new Error('WebCodecs offline export is not available in this browser.');
  const support = await offlineFormatsSupported();
  if (opts.format === 'mp4' && !support.mp4) throw new Error('Offline MP4 encoding is not supported in this browser. Use WebM.');
  if (opts.format === 'webm' && !support.webm) throw new Error('Offline WebM encoding is not supported in this browser. Use MP4.');

  const width = opts.width % 2 === 0 ? opts.width : opts.width + 1;
  const height = opts.height % 2 === 0 ? opts.height : opts.height + 1;
  const totalFrames = Math.max(1, Math.round(duration * fps));
  const sampleRate = 48000;
  const startedAt = performance.now();
  const checkAbort = () => {
    if (opts.signal?.aborted) throw new DOMException('Export cancelled', 'AbortError');
    if (performance.now() - startedAt > maxWallMs) {
      throw new Error('Export took too long and was stopped by the time guard. Try a shorter timeline or 720p.');
    }
  };

  // ---------- Audio: build all encoded audio packets first ----------
  // Opus is used in both containers: Chromium (and most open-source browsers) cannot encode AAC.
  const audioCodec: 'mp4a.40.2' | 'opus' = 'opus';
  let audioPackets: EncodedAudio[] = [];
  if (opts.audio && opts.audio.length > 0) {
    opts.onProgress?.({ phase: 'audio', done: 0, total: totalFrames });
    audioPackets = await encodeAudioTrack(opts.audio, sampleRate, audioCodec);
    checkAbort();
  }
  const audioTrack = audioPackets.length > 0;

  // ---------- Muxer ----------
  type Mux = {
    addVideoChunk: (c: EncodedVideoChunk, m: EncodedVideoChunkMetadata | undefined) => void;
    addAudioChunk: (c: EncodedAudioChunk, m: EncodedAudioChunkMetadata | undefined) => void;
    finalize: () => void;
  };
  let muxer: Mux;
  let getBuffer: () => ArrayBuffer;
  let mime: string;
  if (opts.format === 'mp4') {
    const target = new Mp4Target();
    muxer = new Mp4Muxer({
      target,
      fastStart: 'in-memory',
      video: { codec: 'avc', width, height, frameRate: fps },
      ...(audioTrack ? { audio: { codec: 'opus' as const, numberOfChannels: 2, sampleRate } } : {}),
    }) as unknown as Mux;
    getBuffer = () => target.buffer;
    mime = 'video/mp4';
  } else {
    const target = new WebmTarget();
    muxer = new WebmMuxer({
      target,
      video: { codec: 'V_VP9', width, height, frameRate: fps },
      ...(audioTrack ? { audio: { codec: 'A_OPUS' as const, numberOfChannels: 2, sampleRate } } : {}),
      firstTimestampBehavior: 'offset',
    }) as unknown as Mux;
    getBuffer = () => target.buffer;
    mime = 'video/webm';
  }

  // ---------- Video encoder ----------
  const videoCandidates: { codec: string; label: string }[] = opts.format === 'mp4'
    ? [{ codec: 'avc1.42001f', label: 'H.264' }, { codec: 'avc1.640028', label: 'H.264' }]
    : [{ codec: 'vp09.00.10.08', label: 'VP9' }, { codec: 'vp8', label: 'VP8' }];
  const bitrate = opts.videoBitrate ?? (width >= 1920 ? 10_000_000 : 5_000_000);
  let chosen: { codec: string; label: string } | null = null;
  for (const cand of videoCandidates) {
    try {
      const s = await VideoEncoder.isConfigSupported({ codec: cand.codec, width, height, bitrate, framerate: fps });
      if (s.supported) { chosen = cand; break; }
    } catch { /* next candidate */ }
  }
  if (!chosen) throw new Error('No supported video encoder was found for offline export.');

  let videoError: Error | null = null;
  let encodedFrames = 0;
  let audioCursor = 0;
  const flushAudioUpTo = (timeUs: number) => {
    while (audioCursor < audioPackets.length && audioPackets[audioCursor].chunk.timestamp <= timeUs) {
      const p = audioPackets[audioCursor++];
      muxer.addAudioChunk(p.chunk, p.meta);
    }
  };

  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      encodedFrames++;
      try {
        muxer.addVideoChunk(chunk, meta);
      } catch (e) {
        videoError = videoError || (e instanceof Error ? e : new Error(String(e)));
      }
    },
    error: (e) => { videoError = e instanceof Error ? e : new Error(String(e)); },
  });
  encoder.configure({ codec: chosen.codec, width, height, bitrate, framerate: fps, latencyMode: 'quality' });

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Canvas is not available in this browser.');
  opts.onPreviewCanvas?.(canvas);

  const frameDurUs = 1e6 / fps;
  let nextYield = performance.now() + 120;
  try {
    for (let i = 0; i < totalFrames; i++) {
      checkAbort();
      if (videoError) throw videoError;
      const t = i / fps;
      opts.drawFrame(ctx, t);
      const timestamp = Math.round(i * frameDurUs);
      const frame = new VideoFrame(canvas, { timestamp, duration: Math.round(frameDurUs) });
      // Keep the encoder queue short so memory stays low on long videos.
      let guard = 0;
      while (encoder.encodeQueueSize > 6) {
        checkAbort();
        if (videoError) throw videoError;
        if (++guard > 4000) throw new Error('The video encoder stopped responding.');
        await new Promise((r) => setTimeout(r, 1));
      }
      // A keyframe every 2 seconds keeps the file seekable and robust.
      try {
        encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 });
      } catch (e) {
        frame.close();
        throw new Error(`Video encoding failed: ${e instanceof Error ? e.message : String(e)}`);
      }
      frame.close();
      flushAudioUpTo(timestamp + frameDurUs);
      if (i % 2 === 0 || performance.now() > nextYield) {
        opts.onProgress?.({ phase: 'render', done: i + 1, total: totalFrames });
        await new Promise((r) => setTimeout(r, 0));
        nextYield = performance.now() + 120;
      }
    }
    await encoder.flush();
    if (videoError) throw videoError;
  } finally {
    try { encoder.close(); } catch { /* already closed */ }
  }

  if (videoError) throw videoError;
  if (encodedFrames < totalFrames) {
    throw new Error(`The video encoder produced ${encodedFrames} of ${totalFrames} frames.`);
  }
  opts.onProgress?.({ phase: 'finish', done: totalFrames, total: totalFrames });
  // Append any remaining audio packets (the tail is usually longer than the last video frame).
  flushAudioUpTo(Number.MAX_SAFE_INTEGER);
  muxer.finalize();
  const finalBuffer = getBuffer();
  const blob = new Blob([finalBuffer], { type: mime });
  if (blob.size < 1000) throw new Error('Offline export produced an empty file.');
  return {
    blob,
    frameCount: encodedFrames,
    audioFrames: audioCursor,
    fps,
    width,
    height,
    videoCodec: chosen.label,
    audioCodec: audioCodec === 'opus' ? 'Opus' : 'AAC',
    ext: opts.format,
  };
}
