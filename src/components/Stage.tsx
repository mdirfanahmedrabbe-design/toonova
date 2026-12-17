import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Expand, Eye, EyeOff, Hand, Maximize, MousePointer2, Pause, Play, Repeat, SkipBack, ZoomIn, ZoomOut } from 'lucide-react';
import type { Pose, Project } from '../types';
import { clamp } from '../lib/color';
import { actorBounds, boundsHit, ensureImage, getLoadedImage, propBounds, renderScene, STAGE_H, STAGE_W, type GhostFrame } from '../lib/stageRender';
import { formatTimecode, sceneAt } from '../lib/timeline';

export interface StageSelection {
  actor: boolean;
  propId: string | null;
}

export interface StageProps {
  project: Project;
  currentTime: number;
  isPlaying: boolean;
  onionSkin: boolean;
  loop: boolean;
  selected: StageSelection;
  onTogglePlay: () => void;
  onRestart: () => void;
  onToggleOnion: () => void;
  onLoopChange: (value: boolean) => void;
  onSelect: (selection: StageSelection) => void;
  onActorPose: (pose: Pose) => void;
  onMoveProp: (id: string, x: number, y: number) => void;
  onNotice?: (text: string) => void;
}

type DragState =
  | { kind: 'pan'; startX: number; startY: number; panX: number; panY: number }
  | { kind: 'actor'; startX: number; startY: number; pose: Pose }
  | { kind: 'prop'; startX: number; startY: number; id: string; x: number; y: number };

export function Stage({
  project,
  currentTime,
  isPlaying,
  onionSkin,
  loop,
  selected,
  onTogglePlay,
  onRestart,
  onToggleOnion,
  onLoopChange,
  onSelect,
  onActorPose,
  onMoveProp,
}: StageProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const [vp, setVp] = useState({ w: 800, h: 430 });
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [tool, setTool] = useState<'select' | 'hand'>('select');
  const [dragging, setDragging] = useState(false);
  const [imageTick, setImageTick] = useState(0);
  const failedImagesRef = useRef<Set<string>>(new Set());

  const fit = useMemo(() => {
    const scale = Math.min((vp.w - 48) / STAGE_W, (vp.h - 40) / STAGE_H);
    const s = Math.max(0.1, scale);
    return { w: Math.round(STAGE_W * s), h: Math.round(STAGE_H * s) };
  }, [vp]);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect;
      if (r && r.width > 50 && r.height > 50) setVp({ w: r.width, h: r.height });
    });
    ro.observe(el);
    setVp({ w: el.clientWidth || 800, h: el.clientHeight || 430 });
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    dragRef.current = null;
    setDragging(false);
  }, [project.id]);

  // Wheel zoom (non-passive so the page does not scroll).
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.09 : 0.92;
      setZoom((z) => clamp(Math.round(z * factor * 100) / 100, 0.5, 3));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const state = useMemo(() => sceneAt(project, currentTime), [project, currentTime]);

  // Draw the stage. Export uses the same renderScene function with output size scaling.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const missing = project.layers.filter((l) => !getLoadedImage(l.src) && !failedImagesRef.current.has(l.src));
    const cur = state;
    const showGhost = onionSkin && !isPlaying;
    const step = 2 / project.fps;
    let ghostPrev: GhostFrame | undefined;
    let ghostNext: GhostFrame | undefined;
    if (showGhost) {
      if (currentTime - step >= 0) {
        const s = sceneAt(project, currentTime - step);
        ghostPrev = { pose: s.pose, look: { expression: s.expression, jaw: s.jaw, mouth: s.mouth } };
      }
      if (currentTime + step <= project.duration) {
        const s = sceneAt(project, currentTime + step);
        ghostNext = { pose: s.pose, look: { expression: s.expression, jaw: s.jaw, mouth: s.mouth } };
      }
    }
    renderScene(ctx, cur, project.layers, {
      time: currentTime,
      ghostPrev,
      ghostNext,
      selectedActor: selected.actor,
      selectedLayerId: selected.propId,
    });
    if (missing.length) {
      let cancelled = false;
      Promise.all(
        missing.map((l) =>
          ensureImage(l.src).catch(() => {
            failedImagesRef.current.add(l.src);
            return null;
          }),
        ),
      ).then(() => {
        if (!cancelled) setImageTick((t) => t + 1);
      });
      return () => { cancelled = true; };
    }
  }, [project, currentTime, state, onionSkin, isPlaying, selected, imageTick]);

  const toStage = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * STAGE_W,
      y: ((clientY - rect.top) / rect.height) * STAGE_H,
    };
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 && e.button !== 1) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    if (e.button === 1 || tool === 'hand') {
      dragRef.current = { kind: 'pan', startX: e.clientX, startY: e.clientY, panX: pan.x, panY: pan.y };
      setDragging(true);
      return;
    }
    const pt = toStage(e.clientX, e.clientY);
    // Front layers first (topmost first).
    const front = project.layers.filter((l) => l.type === 'front');
    for (let i = front.length - 1; i >= 0; i--) {
      const layer = front[i];
      if (boundsHit(propBounds(layer), pt.x, pt.y)) {
        onSelect({ actor: false, propId: layer.id });
        dragRef.current = { kind: 'prop', startX: pt.x, startY: pt.y, id: layer.id, x: layer.x, y: layer.y };
        setDragging(true);
        return;
      }
    }
    if (boundsHit(actorBounds(state.pose, project.actor), pt.x, pt.y)) {
      onSelect({ actor: true, propId: null });
      dragRef.current = { kind: 'actor', startX: pt.x, startY: pt.y, pose: { ...state.pose } };
      setDragging(true);
      return;
    }
    onSelect({ actor: false, propId: null });
    if (zoom > 1) {
      dragRef.current = { kind: 'pan', startX: e.clientX, startY: e.clientY, panX: pan.x, panY: pan.y };
      setDragging(true);
    }
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    if (drag.kind === 'pan') {
      setPan({ x: drag.panX + (e.clientX - drag.startX), y: drag.panY + (e.clientY - drag.startY) });
      return;
    }
    const pt = toStage(e.clientX, e.clientY);
    const dx = pt.x - drag.startX;
    const dy = pt.y - drag.startY;
    if (drag.kind === 'actor') {
      onActorPose({ ...drag.pose, x: Math.round(drag.pose.x + dx), y: Math.round(drag.pose.y + dy) });
    } else {
      onMoveProp(drag.id, Math.round(drag.x + dx), Math.round(drag.y + dy));
    }
  };

  const endDrag = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (dragRef.current) {
      dragRef.current = null;
      setDragging(false);
    }
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* noop */ }
  };

  const stepZoom = (dir: number) => {
    setZoom((z) => clamp(Math.round((z + dir * 0.15) * 100) / 100, 0.5, 3));
  };
  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };
  const totalFrames = Math.round(project.duration * project.fps);
  const currentFrame = Math.min(totalFrames, Math.round(currentTime * project.fps));
  const cursorClass = tool === 'hand' ? (dragging ? 'is-grabbing' : 'is-grab') : dragging ? 'is-dragging' : '';

  return (
    <section className="stage-panel" aria-label="Stage">
      <div className="stage-toolbar">
        <div className="stage-toolbar-group">
          <button type="button" className="stage-play-btn" onClick={onTogglePlay} aria-label={isPlaying ? 'Pause preview' : 'Play preview'} title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}>
            {isPlaying ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
          </button>
          <button type="button" className="icon-btn" onClick={onRestart} aria-label="Back to start" title="Back to start">
            <SkipBack size={17} />
          </button>
          <button type="button" className={`icon-btn ${loop ? 'is-on' : ''}`} onClick={() => onLoopChange(!loop)} aria-label="Loop playback" aria-pressed={loop} title={loop ? 'Loop is on' : 'Loop is off'}>
            <Repeat size={16} />
          </button>
          <div className="stage-time">
            <span className="stage-timecode">{formatTimecode(currentTime, project.fps)}</span>
            <span className="stage-framecount">Frame {currentFrame} / {totalFrames}</span>
          </div>
        </div>

        <div className="stage-toolbar-group">
          <button type="button" className={`tool-toggle ${onionSkin ? 'is-on' : ''}`} onClick={onToggleOnion} aria-pressed={onionSkin} title="Show ghost frames before and after the playhead">
            {onionSkin ? <Eye size={16} /> : <EyeOff size={16} />}
            <span>Onion skin</span>
          </button>
          <div className="tool-seg" role="group" aria-label="Stage tool">
            <button type="button" className={tool === 'select' ? 'is-on' : ''} onClick={() => setTool('select')} aria-pressed={tool === 'select'} title="Select and drag on the stage">
              <MousePointer2 size={15} />
            </button>
            <button type="button" className={tool === 'hand' ? 'is-on' : ''} onClick={() => setTool('hand')} aria-pressed={tool === 'hand'} title="Hand tool: drag to pan">
              <Hand size={15} />
            </button>
          </div>
          <div className="stage-zoom">
            <button type="button" className="icon-btn" onClick={() => stepZoom(-1)} disabled={zoom <= 0.5} aria-label="Zoom out" title="Zoom out">
              <ZoomOut size={16} />
            </button>
            <span className="stage-zoom-val">{Math.round(zoom * 100)}%</span>
            <button type="button" className="icon-btn" onClick={() => stepZoom(1)} disabled={zoom >= 3} aria-label="Zoom in" title="Zoom in">
              <ZoomIn size={16} />
            </button>
            <button type="button" className="btn btn-sm btn-ghost stage-fit-btn" onClick={resetView} title="Fit the stage to the window">
              <Maximize size={14} /> Fit
            </button>
          </div>
        </div>
      </div>

      <div className={`stage-viewport ${cursorClass}`} ref={viewportRef}>
        <div className="stage-zoom-wrap" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}>
          <div className="stage-canvas-holder" style={{ width: fit.w, height: fit.h }}>
            <canvas
              ref={canvasRef}
              width={STAGE_W}
              height={STAGE_H}
              className="stage-canvas"
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onContextMenu={(e) => e.preventDefault()}
            />
          </div>
        </div>
        <div className="stage-badge stage-badge-left">
          <span className="live-dot" /> {STAGE_W} × {STAGE_H} · {project.fps} fps
        </div>
        {onionSkin && <div className="stage-badge stage-badge-right"><span className="onion-dot prev" /> −2 frames <span className="onion-dot next" /> +2 frames</div>}
        <div className="stage-help">
          <Expand size={13} /> Drag the actor or a front layer. Use the hand tool to pan and the mouse wheel to zoom.
        </div>
      </div>
    </section>
  );
}
