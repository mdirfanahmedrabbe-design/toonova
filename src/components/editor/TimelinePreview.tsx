import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Loader2, Pause, Play, RotateCcw, Square, Volume2, VolumeX } from 'lucide-react';
import type { Resident } from '../../lib/world/types';
import type { TimelineDoc } from '../../lib/video/timeline';
import { renderTimelineFrame } from '../../lib/video/render';
import { ensureBengaliFont } from '../../lib/video/villageRender';
import { formatClock, type TimelinePlayer } from './useTimelinePlayer';

export function TimelinePreview({
  doc,
  residents,
  player,
  compact,
}: {
  doc: TimelineDoc;
  residents: Resident[];
  player: TimelinePlayer;
  compact?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const map = useMemo(() => new Map(residents.map((r) => [r.id, r])), [residents]);
  const [fontTick, setFontTick] = useState(0);

  useEffect(() => {
    let live = true;
    void ensureBengaliFont().then(() => { if (live) setFontTick((v) => v + 1); });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    try {
      renderTimelineFrame(ctx, doc, player.time, map, { width: canvas.width, height: canvas.height });
    } catch (err) {
      console.error('Preview render failed', err);
    }
  }, [doc, map, player.time, fontTick]);

  const statusText =
    player.audioStatus === 'building'
      ? 'Building audio mix…'
      : player.audioStatus === 'error'
        ? 'Audio mix failed — preview is silent'
        : player.audioStatus === 'ready'
          ? player.browserVoice
            ? 'Preview audio ready (browser voice)'
            : 'Preview audio ready'
          : 'Audio not built yet';

  return (
    <div className={`ed-preview ${compact ? 'is-compact' : ''}`}>
      <div className="ed-stage-wrap">
        <canvas
          ref={canvasRef}
          className="ed-stage"
          width={1280}
          height={720}
          onClick={() => player.toggle()}
          aria-label="Timeline preview. Click to play or pause."
        />
        <div className="ed-stage-badge">{player.playing ? 'Playing' : 'Paused'} · {formatClock(player.time)}</div>
      </div>
      <div className="ed-transport">
        <button type="button" className="btn btn-primary btn-sm" onClick={() => player.toggle()} aria-label={player.playing ? 'Pause preview' : 'Play preview'}>
          {player.playing ? <Pause size={15} /> : <Play size={15} />} {player.playing ? 'Pause' : 'Play'}
        </button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => player.stop()} aria-label="Stop and go to start"><Square size={13} /> Stop</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => player.seek(0)} aria-label="Restart from zero"><RotateCcw size={13} /></button>
        <span className="ed-clock">{formatClock(player.time)} <small>/ {formatClock(doc.duration)}</small></span>
        <input
          type="range"
          className="ed-scrub"
          min={0}
          max={Math.max(0.1, doc.duration)}
          step={0.02}
          value={Math.min(doc.duration, player.time)}
          onChange={(e) => player.seek(Number(e.target.value))}
          aria-label="Preview position"
        />
        <button type="button" className="icon-btn icon-btn-sm" onClick={() => player.setMute(!player.mute)} aria-label={player.mute ? 'Unmute preview' : 'Mute preview'} title={player.mute ? 'Unmute' : 'Mute'}>
          {player.mute ? <VolumeX size={15} /> : <Volume2 size={15} />}
        </button>
      </div>
      <div className="ed-preview-foot">
        <span className={`ed-audio-chip ${player.audioStatus === 'ready' ? 'is-ok' : player.audioStatus === 'error' ? 'is-bad' : ''}`}>
          {player.audioStatus === 'building' ? <Loader2 size={12} className="spin" /> : player.audioStatus === 'ready' ? <Check size={12} /> : null}
          {statusText}
        </span>
        <label className="ed-voice-toggle" title="Uses the device browser Bengali voice for live preview only. Export uses the generated voice track.">
          <input
            type="checkbox"
            checked={player.browserVoice}
            disabled={!player.browserSpeechOk}
            onChange={(e) => player.setBrowserVoice(e.target.checked)}
          />
          Natural browser voice (preview only){!player.browserSpeechOk ? ' · not supported here' : !player.bengaliVoiceAvailable ? ' · no Bengali browser voice on this device' : ''}
        </label>
      </div>
      {player.audioNote && <p className="ed-audio-note">{player.audioNote}</p>}
    </div>
  );
}
