// Optional speech capture from the video's audio using the phone browser's Web Speech API.
// Many browsers listen to the phone microphone (not the tab audio), so this is an optional helper
// and never required for the clone pipeline. Nothing is uploaded by this file.

type RecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>; resultIndex: number }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
};

export function speechCaptureSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as { SpeechRecognition?: new () => RecognitionLike; webkitSpeechRecognition?: new () => RecognitionLike };
  return !!(w.SpeechRecognition || w.webkitSpeechRecognition);
}

export interface SpeechCaptureResult {
  text: string;
  seconds: number;
  note: string;
}

/**
 * Play the source video and listen through the browser's speech recognition (bn-BD).
 * Resolves with whatever final words were heard. Rejects with a clear message if unsupported/denied.
 */
export async function listenFromVideo(video: HTMLVideoElement, onInterim?: (text: string) => void): Promise<SpeechCaptureResult> {
  const w = window as unknown as { SpeechRecognition?: new () => RecognitionLike; webkitSpeechRecognition?: new () => RecognitionLike };
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!Ctor) throw new Error('This browser does not support speech recognition. Please type the story or dialogue in the text box instead.');
  const rec = new Ctor();
  rec.lang = 'bn-BD';
  rec.continuous = true;
  rec.interimResults = true;
  rec.maxAlternatives = 1;
  const startedAt = performance.now();
  let finalText = '';
  let interimText = '';
  let stopped = false;

  const result = new Promise<string>((resolve, reject) => {
    let settled = false;
    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (err) reject(err);
      else resolve((finalText + ' ' + interimText).trim());
    };
    const onResult: NonNullable<RecognitionLike['onresult']> = (ev) => {
      interimText = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        const txt = res[0]?.transcript || '';
        if (res.isFinal) finalText += (finalText ? ' ' : '') + txt.trim();
        else interimText += txt;
      }
      onInterim?.((finalText + ' ' + interimText).trim());
    };
    const onError = (ev: { error?: string }) => {
      const code = ev.error || 'unknown';
      if (code === 'not-allowed' || code === 'service-not-allowed') finish(new Error('Microphone permission is blocked. Allow the microphone in the browser, or type the story in the text box.'));
      else if (code === 'no-speech') finish();
      else finish(new Error(`Speech recognition stopped (${code}). Type the story or dialogue in the text box instead.`));
    };
    const onEnd = () => finish();
    const cleanup = () => {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      stopped = true;
      try { rec.stop(); } catch { /* noop */ }
      try { video.pause(); } catch { /* noop */ }
      video.removeEventListener('ended', onEnd);
      window.clearTimeout(timer);
    };
    const timer = window.setTimeout(() => finish(), 60000);
    rec.onresult = onResult;
    rec.onerror = onError;
    rec.onend = onEnd;
    video.addEventListener('ended', () => { try { rec.stop(); } catch { /* noop */ } finish(); }, { once: true });
    try {
      rec.start();
    } catch (err) {
      finish(err instanceof Error ? err : new Error('Speech recognition could not start.'));
      return;
    }
    try {
      video.currentTime = 0;
      video.muted = false;
      void video.play().catch(() => { /* user can press play */ });
    } catch { /* noop */ }
  });

  const text = await result;
  const seconds = Math.round((performance.now() - startedAt) / 100) / 10;
  if (!text) throw new Error('No clear speech was heard. Play the video loudly near the phone, or type the story or dialogue in the text box.');
  if (stopped && !text) throw new Error('No speech was heard.');
  return {
    text,
    seconds,
    note: 'Captured with the browser speech recogniser while the video played. The browser listens to the phone microphone, so the video sound must be audible near the phone. Words are approximate; please check and fix them in the text box.',
  };
}
