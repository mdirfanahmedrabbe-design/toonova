import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Resident } from '../../lib/world/types';
import type { TimelineDoc } from '../../lib/video/timeline';
import { buildTimelineAudio, voiceTraitsForClip, type TimelineAudioResult } from '../../lib/video/render';
import { browserSpeechSupported, findBengaliVoice, speakBrowserLine, stopBrowserSpeech, type VoiceClipMode } from '../../lib/video/voice';

export type AudioStatus = 'idle' | 'building' | 'ready' | 'error';

export interface TimelinePlayer {
  time: number;
  duration: number;
  playing: boolean;
  audioStatus: AudioStatus;
  voiceMode: TimelineAudioResult['voiceMode'];
  audioNote: string;
  browserVoice: boolean;
  setBrowserVoice: (v: boolean) => void;
  bengaliVoiceAvailable: boolean;
  browserSpeechOk: boolean;
  mute: boolean;
  setMute: (v: boolean) => void;
  play: () => void;
  pause: () => void;
  toggle: () => void;
  stop: () => void;
  seek: (t: number) => void;
  audioReady: boolean;
}

export function useTimelinePlayer(doc: TimelineDoc | null, residents: Resident[]): TimelinePlayer {
  const residentsMap = useMemo(() => new Map(residents.map((r) => [r.id, r])), [residents]);
  const duration = Math.max(0.5, doc?.duration || 1);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [audioStatus, setAudioStatus] = useState<AudioStatus>('idle');
  const [voiceMode, setVoiceMode] = useState<TimelineAudioResult['voiceMode']>('none');
  const [audioNote, setAudioNote] = useState('');
  const [browserVoice, setBrowserVoice] = useState(false);
  const [mute, setMute] = useState(false);
  const [bengaliVoiceAvailable, setBengaliVoiceAvailable] = useState(false);

  const docRef = useRef<TimelineDoc | null>(doc);
  docRef.current = doc;
  const residentsRef = useRef(residentsMap);
  residentsRef.current = residentsMap;
  const timeRef = useRef(0);
  timeRef.current = time;
  const playingRef = useRef(false);
  playingRef.current = playing;
  const browserVoiceRef = useRef(browserVoice);
  browserVoiceRef.current = browserVoice;
  const muteRef = useRef(mute);
  muteRef.current = mute;
  const durationRef = useRef(duration);
  durationRef.current = duration;

  const audioCacheRef = useRef<{ key: string; buffer: AudioBuffer; result: TimelineAudioResult } | null>(null);
  const audioStatusRef = useRef<AudioStatus>('idle');
  audioStatusRef.current = audioStatus;
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const rafRef = useRef(0);
  const startedAtRef = useRef(0);
  const offsetRef = useRef(0);
  const speechTimersRef = useRef<number[]>([]);

  const browserSpeechOk = browserSpeechSupported();

  useEffect(() => {
    if (!browserSpeechSupported()) return;
    const update = () => setBengaliVoiceAvailable(!!findBengaliVoice());
    update();
    window.speechSynthesis.addEventListener?.('voiceschanged', update);
    return () => window.speechSynthesis.removeEventListener?.('voiceschanged', update);
  }, []);

  const clearSpeechTimers = useCallback(() => {
    for (const id of speechTimersRef.current) window.clearTimeout(id);
    speechTimersRef.current = [];
    stopBrowserSpeech();
  }, []);

  const stopAudio = useCallback(() => {
    try { sourceRef.current?.stop(); } catch { /* already stopped */ }
    try { sourceRef.current?.disconnect(); } catch { /* noop */ }
    sourceRef.current = null;
    if (gainRef.current) {
      try { gainRef.current.disconnect(); } catch { /* noop */ }
      gainRef.current = null;
    }
    clearSpeechTimers();
  }, [clearSpeechTimers]);

  const stopAll = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    stopAudio();
  }, [stopAudio]);

  // Build the audio mix whenever the timeline changes (or browser-voice mode toggles).
  useEffect(() => {
    if (!doc) {
      setAudioStatus('idle');
      setAudioNote('');
      setVoiceMode('none');
      audioCacheRef.current = null;
      return;
    }
    const d = doc;
    const wantBrowserVoice = browserVoice;
    const key = `${d.updatedAt}|${d.clips.length}|${wantBrowserVoice ? 'bv' : 'mix'}`;
    if (audioCacheRef.current?.key === key) {
      setAudioStatus('ready');
      return;
    }
    let cancelled = false;
    setAudioStatus('building');
    setAudioNote('Building audio mix (voice lines, music and SFX)…');
    const buildTimer = window.setTimeout(() => {
      (async () => {
        try {
          const result = await buildTimelineAudio(d, residentsRef.current, { muteVoice: wantBrowserVoice });
          if (cancelled) return;
          audioCacheRef.current = { key, buffer: result.buffer, result };
          setVoiceMode(result.voiceMode);
          setAudioStatus('ready');
          const bits: string[] = [];
          if (result.voiceCount === 0) bits.push('No voice clips in this timeline yet.');
          else if (wantBrowserVoice) bits.push('Preview uses your browser Bengali voice; the export uses the generated voice track.');
          else if (result.voiceMode === 'http-tts') bits.push('Voice: real Bengali TTS (Google bn via proxy/relay), shaped per character.');
          else if (result.voiceMode === 'mixed') bits.push('Voice: free HTTP TTS where reachable, synthetic cartoon voice for the rest.');
          else bits.push('Voice: original synthetic cartoon voice per character — no free recording TTS was reachable from this browser (CORS).');
          if (result.missingUploaded) bits.push(`${result.missingUploaded} uploaded audio clip(s) could not be decoded.`);
          setAudioNote(bits.join(' '));
        } catch (err) {
          if (cancelled) return;
          setAudioStatus('error');
          setAudioNote(`Audio mix failed: ${err instanceof Error ? err.message : 'unknown error'}. Video preview still works.`);
        }
      })();
    }, 380);
    return () => { cancelled = true; window.clearTimeout(buildTimer); };
  }, [doc, browserVoice]);

  const scheduleBrowserSpeech = useCallback((offset: number) => {
    clearSpeechTimers();
    const d = docRef.current;
    if (!d || !browserVoiceRef.current) return;
    for (const clip of d.clips) {
      if (clip.track !== 'voice' || !clip.text) continue;
      const end = clip.start + clip.duration;
      if (end <= offset + 0.05) continue;
      const delayMs = Math.max(0, (clip.start - offset) * 1000);
      const text = clip.text;
      const traits = voiceTraitsForClip(clip, residentsRef.current);
      const emotion = clip.emotion || '';
      const id = window.setTimeout(() => speakBrowserLine(text, traits, emotion), delayMs);
      speechTimersRef.current.push(id);
    }
  }, [clearSpeechTimers]);

  const startPlayback = useCallback((offset: number) => {
    const d = docRef.current;
    if (!d) return;
    stopAudio();
    offsetRef.current = offset;
    startedAtRef.current = performance.now();
    const cache = audioCacheRef.current;
    if (cache) {
      try {
        let ctx = audioCtxRef.current;
        if (!ctx) {
          const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
          if (Ctor) { ctx = new Ctor(); audioCtxRef.current = ctx; }
        }
        if (ctx) {
          void ctx.resume().catch(() => undefined);
          const src = ctx.createBufferSource();
          src.buffer = cache.buffer;
          const gain = ctx.createGain();
          gain.gain.value = muteRef.current ? 0 : 1;
          src.connect(gain);
          gain.connect(ctx.destination);
          const clamped = Math.min(offset, Math.max(0, cache.buffer.duration - 0.01));
          src.start(0, clamped);
          sourceRef.current = src;
          gainRef.current = gain;
        }
      } catch {
        /* video still plays silently */
      }
    }
    scheduleBrowserSpeech(offset);
    const loop = () => {
      if (!playingRef.current) return;
      const t = offsetRef.current + (performance.now() - startedAtRef.current) / 1000;
      if (t >= durationRef.current) {
        setTime(durationRef.current);
        playingRef.current = false;
        setPlaying(false);
        stopAll();
        return;
      }
      setTime(t);
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
  }, [scheduleBrowserSpeech, stopAll, stopAudio]);

  const play = useCallback(() => {
    if (!docRef.current) return;
    let from = timeRef.current;
    if (from >= durationRef.current - 0.03) {
      from = 0;
      setTime(0);
    }
    playingRef.current = true;
    setPlaying(true);
    startPlayback(from);
  }, [startPlayback]);

  const pause = useCallback(() => {
    if (!playingRef.current) return;
    const t = Math.min(durationRef.current, offsetRef.current + (performance.now() - startedAtRef.current) / 1000);
    playingRef.current = false;
    setPlaying(false);
    stopAll();
    setTime(t);
  }, [stopAll]);

  const toggle = useCallback(() => {
    if (playingRef.current) pause();
    else play();
  }, [pause, play]);

  const stop = useCallback(() => {
    playingRef.current = false;
    setPlaying(false);
    stopAll();
    setTime(0);
  }, [stopAll]);

  const seek = useCallback((t: number) => {
    const clamped = Math.max(0, Math.min(durationRef.current, t));
    setTime(clamped);
    if (playingRef.current) {
      stopAll();
      startPlayback(clamped);
    }
  }, [startPlayback, stopAll]);

  // Pause when the timeline changes while playing.
  useEffect(() => {
    if (playingRef.current) {
      const t = Math.min(durationRef.current, offsetRef.current + (performance.now() - startedAtRef.current) / 1000);
      playingRef.current = false;
      setPlaying(false);
      stopAll();
      setTime(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc?.updatedAt]);

  // Clamp time when duration shrinks or doc switches.
  useEffect(() => {
    setTime((t) => Math.max(0, Math.min(duration, t)));
    playingRef.current = false;
    setPlaying(false);
    stopAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc?.projectId]);

  // Mute toggle affects running playback.
  useEffect(() => {
    if (gainRef.current) gainRef.current.gain.value = mute ? 0 : 1;
    if (browserVoice && mute && 'speechSynthesis' in window) stopBrowserSpeech();
  }, [mute, browserVoice]);

  useEffect(() => {
    return () => {
      playingRef.current = false;
      stopAll();
      try { void audioCtxRef.current?.close(); } catch { /* noop */ }
    };
  }, [stopAll]);

  return {
    time,
    duration,
    playing,
    audioStatus,
    voiceMode,
    audioNote,
    browserVoice,
    setBrowserVoice,
    bengaliVoiceAvailable,
    browserSpeechOk,
    mute,
    setMute,
    play,
    pause,
    toggle,
    stop,
    seek,
    audioReady: audioStatus === 'ready',
  };
}

export function formatClock(t: number): string {
  const s = Math.max(0, t);
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return `${String(m).padStart(2, '0')}:${r.toFixed(1).padStart(4, '0')}`;
}

export type { VoiceClipMode };
