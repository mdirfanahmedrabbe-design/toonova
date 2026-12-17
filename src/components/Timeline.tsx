import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import {
  CircleDot,
  Image as ImageIcon,
  Mic,
  Pause,
  PersonStanding,
  Play,
  Plus,
  SkipBack,
  Smile,
  Trash2,
  ZoomIn,
  ZoomOut,
  type LucideIcon,
} from 'lucide-react';
import type { BackgroundValue, Expression, Keyframe, MouthShape, Pose, Project, SelectedKey, TrackId } from '../types';
import { BG_PRESETS, EXPRESSION_OPTIONS, MOUTH_SHAPES } from '../lib/actorData';
import { clamp } from '../lib/color';
import {
  TRACK_META,
  evalBackground,
  evalNumber,
  evalPose,
  evalStep,
  formatTimecode,
  sceneAt,
  snapTime,
} from '../lib/timeline';
import { backgroundPreset, defaultPose } from '../lib/actorData';

const PAD = 14;
const RULER_H = 32;
const ROW_H = 46;

const ICONS: Record<TrackId, LucideIcon> = {
  pose: PersonStanding,
  expression: Smile,
  jaw: Mic,
  mouth: CircleDot,
  background: ImageIcon,
};

const ORDER: TrackId[] = ['pose', 'expression', 'jaw', 'mouth', 'background'];

function trackValueText(project: Project, track: TrackId, time: number): string {
  switch (track) {
    case 'pose': {
      const p = evalPose(project.tracks.pose, time, defaultPose(project.actor));
      return `x ${Math.round(p.x)} · ${p.scale.toFixed(2)}×`;
    }
    case 'jaw':
      return `${Math.round(evalNumber(project.tracks.jaw, time, 0) * 100)}%`;
    case 'mouth':
      return evalStep(project.tracks.mouth, time, 'closed');
    case 'expression': {
      const ex = evalStep(project.tracks.expression, time, 'neutral');
      return EXPRESSION_OPTIONS.find((o) => o.id === ex)?.label ?? ex;
    }
    case 'background': {
      const bg = evalBackground(project.tracks.background, time, backgroundPreset('golden'));
      return BG_PRESETS.find((b) => b.id === bg.preset)?.label ?? bg.preset;
    }
  }
}

function keyValueText(track: TrackId, key: Keyframe<unknown>): string {
  if (track === 'pose') {
    const p = key.value as Pose;
    return `x ${Math.round(p.x)}, y ${Math.round(p.y)}, tilt ${p.headTilt.toFixed(1)}°`;
  }
  if (track === 'jaw') return `${Math.round((key.value as number) * 100)}% open`;
  if (track === 'mouth') {
    const v = key.value as MouthShape;
    return MOUTH_SHAPES.find((m) => m.id === v)?.label ?? v;
  }
  if (track === 'expression') {
    const v = key.value as Expression;
    return EXPRESSION_OPTIONS.find((e) => e.id === v)?.label ?? v;
  }
  const bg = key.value as BackgroundValue;
  return BG_PRESETS.find((b) => b.id === bg.preset)?.label ?? bg.preset;
}

export interface TimelineProps {
  project: Project;
  currentTime: number;
  isPlaying: boolean;
  selectedKey: SelectedKey | null;
  selectedTrack: TrackId;
  zoom: number;
  onZoomChange: (zoom: number) => void;
  onSelectTrack: (track: TrackId) => void;
  onSelectKey: (key: SelectedKey | null) => void;
  onSeek: (time: number) => void;
  onTogglePlay: () => void;
  onRestart: () => void;
  onAddKey: (track: TrackId, time?: number) => void;
  onDeleteKey: () => void;
  onMoveKey: (track: TrackId, id: string, time: number) => void;
  onFpsChange: (fps: number) => void;
  onDurationChange: (duration: number) => void;
}

export function Timeline({
  project,
  currentTime,
  isPlaying,
  selectedKey,
  selectedTrack,
  zoom,
  onZoomChange,
  onSelectTrack,
  onSelectKey,
  onSeek,
  onTogglePlay,
  onRestart,
  onAddKey,
  onDeleteKey,
  onMoveKey,
  onFpsChange,
  onDurationChange,
}: TimelineProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [viewW, setViewW] = useState(900);
  const { fps, duration } = project;

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w && w > 100) setViewW(w);
    });
    ro.observe(el);
    setViewW(el.clientWidth || 900);
    return () => ro.disconnect();
  }, []);

  const pps = Math.max(16, ((viewW - PAD * 2 - 2) / duration) * zoom);
  const contentW = Math.max(viewW, duration * pps + PAD * 2);
  const xOf = (time: number) => PAD + time * pps;
  const totalFrames = Math.round(duration * fps);
  const currentFrame = Math.min(totalFrames, Math.round(currentTime * fps));
  const scene = useMemo(() => sceneAt(project, currentTime), [project, currentTime]);

  // Keep the playhead in view when zoomed in and playing.
  useEffect(() => {
    if (!isPlaying) return;
    const sc = scrollRef.current;
    if (!sc) return;
    const x = xOf(currentTime);
    if (x > sc.scrollLeft + sc.clientWidth - 36) sc.scrollLeft = x - sc.clientWidth + 120;
    else if (x < sc.scrollLeft + 8) sc.scrollLeft = Math.max(0, x - 24);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTime, isPlaying, pps]);

  const rulerTicks = useMemo(() => {
    const spacing = pps;
    const majorStep = spacing < 42 ? (spacing < 22 ? 5 : 2) : 1;
    const ticks: { t: number; major: boolean; label?: string }[] = [];
    const half = spacing >= 58;
    for (let t = 0; t <= duration + 0.0001; t += half ? 0.5 : 1) {
      const isInt = Math.abs(t - Math.round(t)) < 0.001;
      if (!isInt) {
        ticks.push({ t, major: false });
        continue;
      }
      const sec = Math.round(t);
      const major = sec % majorStep === 0;
      ticks.push({ t, major, label: major ? `${sec}s` : undefined });
    }
    // Always label the final second.
    if (!ticks.some((tk) => tk.major && Math.abs(tk.t - duration) < 0.001)) {
      ticks.push({ t: duration, major: true, label: `${duration}s` });
    }
    return ticks;
  }, [duration, pps]);

  const scrubAt = (clientX: number, el: HTMLElement) => {
    const rect = el.getBoundingClientRect();
    const raw = (clientX - rect.left - PAD) / pps;
    const t = clamp(raw, 0, duration);
    onSeek(Math.min(duration, snapTime(t, fps)));
  };

  const beginScrub = (track: TrackId) => (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('[data-keyframe]')) return;
    onSelectTrack(track);
    const el = e.currentTarget;
    scrubAt(e.clientX, el);
    const move = (ev: PointerEvent) => scrubAt(ev.clientX, el);
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const beginRulerScrub = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const el = e.currentTarget;
    scrubAt(e.clientX, el);
    const move = (ev: PointerEvent) => scrubAt(ev.clientX, el);
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const beginKeyDrag = (track: TrackId, key: { id: string }, e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    onSelectTrack(track);
    onSelectKey({ track, id: key.id });
    const lane = e.currentTarget.closest('.tl-lane') as HTMLElement | null;
    if (!lane) return;
    const rect = lane.getBoundingClientRect();
    const move = (ev: PointerEvent) => {
      const raw = (ev.clientX - rect.left - PAD) / pps;
      const t = Math.min(duration, snapTime(clamp(raw, 0, duration), fps));
      onMoveKey(track, key.id, t);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const addAtLane = (track: TrackId) => (e: ReactMouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[data-keyframe]')) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const raw = (e.clientX - rect.left - PAD) / pps;
    const t = Math.min(duration, snapTime(clamp(raw, 0, duration), fps));
    onSelectTrack(track);
    onAddKey(track, t);
  };

  const jawPoints = useMemo(() => {
    const count = Math.max(40, Math.round(duration * 12));
    const pts: string[] = [];
    for (let i = 0; i <= count; i++) {
      const t = (i / count) * duration;
      const v = clamp(evalNumber(project.tracks.jaw, t, 0), 0, 1);
      pts.push(`${xOf(t).toFixed(1)},${(ROW_H - 9 - v * 27).toFixed(1)}`);
    }
    return pts.join(' ');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.tracks.jaw, duration, pps]);

  const jawArea = jawPoints ? `${xOf(0)},${ROW_H} ${jawPoints} ${xOf(duration)},${ROW_H}` : '';
  const playheadX = xOf(currentTime);
  const selectedMeta = TRACK_META.find((m) => m.id === selectedTrack) ?? TRACK_META[0];
  const fpsOptions = [12, 24, 30, 60].includes(project.fps) ? [12, 24, 30, 60] : [...[12, 24, 30, 60], project.fps].sort((a, b) => a - b);

  return (
    <section className="tl-root" aria-label="Timeline">
      <div className="tl-toolbar">
        <div className="tl-toolbar-group">
          <button type="button" className="tl-play" onClick={onTogglePlay} aria-label={isPlaying ? 'Pause' : 'Play'} title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}>
            {isPlaying ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
          </button>
          <button type="button" className="icon-btn" onClick={onRestart} aria-label="Go to start" title="Go to start">
            <SkipBack size={17} />
          </button>
          <div className="tl-time">
            <span className="tl-timecode">{formatTimecode(currentTime, fps)}</span>
            <span className="tl-frames">Frame {currentFrame} / {totalFrames}</span>
          </div>
        </div>

        <div className="tl-toolbar-group tl-key-tools">
          <span className="tl-track-chip" style={{ '--track-color': selectedMeta.color } as CSSProperties}>
            <span className="dot" /> {selectedMeta.label}
          </span>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => onAddKey(selectedTrack, currentTime)} title="Add a keyframe at the playhead">
            <Plus size={15} /> Add key
          </button>
          <button type="button" className="btn btn-sm btn-ghost" onClick={onDeleteKey} disabled={!selectedKey} title="Delete the selected keyframe">
            <Trash2 size={15} /> Delete
          </button>
        </div>

        <div className="tl-toolbar-group tl-settings">
          <label className="tl-field">
            <span>FPS</span>
            <select value={project.fps} onChange={(e) => onFpsChange(Number(e.target.value))} aria-label="Frame rate">
              {fpsOptions.map((f) => (
                <option key={f} value={f}>{f}</option>
              ))}
            </select>
          </label>
          <label className="tl-field">
            <span>Length</span>
            <input
              type="number"
              min={1}
              max={120}
              step={0.5}
              value={project.duration}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                if (Number.isFinite(v)) onDurationChange(clamp(v, 1, 120));
              }}
              aria-label="Scene duration in seconds"
            />
            <span>s</span>
          </label>
          <div className="tl-zoom">
            <button type="button" className="icon-btn" onClick={() => onZoomChange(clamp(zoom - 0.25, 1, 4))} disabled={zoom <= 1} aria-label="Zoom timeline out" title="Zoom out">
              <ZoomOut size={16} />
            </button>
            <span className="tl-zoom-val">{Math.round(zoom * 100)}%</span>
            <button type="button" className="icon-btn" onClick={() => onZoomChange(clamp(zoom + 0.25, 1, 4))} disabled={zoom >= 4} aria-label="Zoom timeline in" title="Zoom in">
              <ZoomIn size={16} />
            </button>
          </div>
        </div>
      </div>

      <div className="tl-body">
        <div className="tl-labels">
          <div className="tl-label-ruler">TRACKS</div>
          {ORDER.map((trackId) => {
            const meta = TRACK_META.find((m) => m.id === trackId)!;
            const Icon = ICONS[trackId];
            const active = selectedTrack === trackId;
            return (
              <button
                key={trackId}
                type="button"
                className={`tl-label ${active ? 'is-active' : ''}`}
                style={{ '--track-color': meta.color } as CSSProperties}
                onClick={() => onSelectTrack(trackId)}
                title={meta.hint}
                aria-pressed={active}
              >
                <span className="tl-label-icon"><Icon size={15} /></span>
                <span className="tl-label-text">
                  <span className="tl-label-name">{meta.label}</span>
                  <span className="tl-label-value">{trackValueText(project, trackId, currentTime)}</span>
                </span>
              </button>
            );
          })}
        </div>

        <div className="tl-scroll" ref={scrollRef}>
          <div className="tl-content" style={{ width: contentW }}>
            <div className="tl-ruler" style={{ height: RULER_H }} onPointerDown={beginRulerScrub}>
              {rulerTicks.map((tick, i) => (
                <span key={i} className={`tl-tick ${tick.major ? 'is-major' : ''} ${Math.abs(tick.t - duration) < 0.001 ? 'is-last' : ''}`} style={{ left: xOf(tick.t) }}>
                  {tick.label && <em>{tick.label}</em>}
                </span>
              ))}
            </div>

            {ORDER.map((trackId) => {
              const meta = TRACK_META.find((m) => m.id === trackId)!;
              const keys = project.tracks[trackId] as Keyframe<unknown>[];
              const isJaw = trackId === 'jaw';
              return (
                <div
                  key={trackId}
                  className={`tl-lane ${selectedTrack === trackId ? 'is-active' : ''}`}
                  style={{ height: ROW_H, '--track-color': meta.color } as CSSProperties}
                  onPointerDown={beginScrub(trackId)}
                  onDoubleClick={addAtLane(trackId)}
                  title="Click to move the playhead. Double-click to add a key."
                >
                  {isJaw && (
                    <svg className="tl-jaw-graph" width={contentW} height={ROW_H} aria-hidden="true">
                      <polygon points={jawArea} fill="var(--track-color)" opacity="0.13" />
                      <polyline points={jawPoints} fill="none" stroke="var(--track-color)" strokeWidth="2" strokeLinejoin="round" opacity="0.85" />
                    </svg>
                  )}
                  {keys.map((key) => {
                    const selected = selectedKey?.track === trackId && selectedKey.id === key.id;
                    const left = xOf(key.time);
                    return (
                      <button
                        key={key.id}
                        type="button"
                        data-keyframe="true"
                        className={`tl-key ${isJaw ? 'is-dot' : ''} ${selected ? 'is-selected' : ''} ${trackId === 'jaw' ? 'is-jaw' : ''}`}
                        style={{
                          left,
                          top: isJaw ? 38 - clamp(key.value as number, 0, 1) * 27 : '50%',
                        }}
                        onPointerDown={(e) => beginKeyDrag(trackId, key, e)}
                        title={`${meta.label} · ${key.time.toFixed(2)}s · ${keyValueText(trackId, key)}`}
                        aria-label={`${meta.label} keyframe at ${key.time.toFixed(2)} seconds: ${keyValueText(trackId, key)}`}
                        aria-pressed={selected}
                      />
                    );
                  })}
                </div>
              );
            })}

            <div className="tl-playhead" style={{ left: playheadX, height: RULER_H + ORDER.length * ROW_H }} aria-hidden="true">
              <span className="tl-playhead-head" />
            </div>
          </div>
        </div>
      </div>
      <div className="tl-footer-hint">
        <span>Double-click a lane to add a key.</span>
        <span>Drag keys to move them.</span>
        <span>Press Delete to remove the selected key.</span>
        {scene.expression && <span className="tl-footer-current">Now: {EXPRESSION_OPTIONS.find((e) => e.id === scene.expression)?.label} · mouth {scene.mouth} · jaw {Math.round(scene.jaw * 100)}%</span>}
      </div>
    </section>
  );
}
