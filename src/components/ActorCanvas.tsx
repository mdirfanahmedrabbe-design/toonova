import { useEffect, useRef } from 'react';
import type { Actor, Expression, MouthShape } from '../types';
import { BUILTIN_ACTORS, actorHeight, defaultPose, villageBackground } from '../lib/actorData';
import { clamp } from '../lib/color';
import { drawAvatar, drawCharacter, type RigLook } from '../lib/rig';
import { renderScene, type GhostFrame } from '../lib/stageRender';
import { drawVillageLocation } from '../lib/video/villageRender';

export function ActorAvatar({
  actor,
  size = 56,
  look,
  className = '',
}: {
  actor: Actor;
  size?: number;
  look?: RigLook;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const expression = look?.expression ?? 'neutral';
  const jaw = look?.jaw ?? 0;
  const mouth = look?.mouth ?? 'closed';

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawAvatar(ctx, actor, size, { expression, jaw, mouth });
  }, [actor, size, expression, jaw, mouth]);

  return <canvas ref={ref} className={`actor-avatar ${className}`} style={{ width: size, height: size }} aria-hidden="true" />;
}

export function CharacterPreview({
  actor,
  expression,
  jaw,
  mouth,
  width = 380,
  height = 460,
}: {
  actor: Actor;
  expression: Expression;
  jaw: number;
  mouth: MouthShape;
  width?: number;
  height?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = 2;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    // Village backdrop for the actor preview.
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(0, 0, width, height, 18);
    ctx.clip();
    ctx.scale(width / 1280, height / 720);
    drawVillageLocation(ctx, 'yard', 0.9);
    ctx.restore();
    const worldH = actorHeight(actor) + 36;
    const s = Math.min((width * 0.62) / 190, (height * 0.84) / worldH);
    ctx.save();
    ctx.translate(width / 2, height * 0.92);
    ctx.scale(s, s);
    drawCharacter(ctx, actor, { expression, jaw, mouth });
    ctx.restore();
  }, [actor, expression, jaw, mouth, width, height]);
  return <canvas ref={ref} className="character-preview" style={{ width: '100%', height: 'auto', aspectRatio: `${width} / ${height}` }} aria-label={`Preview of ${actor.name}`} />;
}

const SHAPES: MouthShape[] = ['A', 'E', 'O', 'A', 'I', 'M', 'E', 'U', 'A', 'O', 'I', 'M'];

export function HeroDemo({ className = '' }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    canvas.width = 1280;
    canvas.height = 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const actor = BUILTIN_ACTORS[0];
    const base = defaultPose(actor);
    const bg = villageBackground('yard');
    const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const draw = (t: number) => {
      const local = t % 6.4;
      const speaking = (local > 0.6 && local < 2.65) || (local > 3.25 && local < 4.95);
      const gate = speaking
        ? clamp(Math.abs(Math.sin((local - 0.6) * 11.4)) * (0.52 + 0.48 * Math.abs(Math.sin(local * 3.2))), 0, 1)
        : 0;
      const jaw = speaking ? clamp(gate * 0.95, 0, 1) : 0;
      const mouth: MouthShape = jaw > 0.11 ? SHAPES[Math.floor(local * 7.8) % SHAPES.length] : 'closed';
      let expression: Expression = 'neutral';
      if (local >= 0.55 && local < 2.55) expression = 'happy';
      else if (local >= 2.55 && local < 3.25) expression = 'surprised';
      else if (local >= 3.25 && local < 4.95) expression = 'happy';
      const pose = {
        ...base,
        x: 640 + Math.sin(local * 0.95) * 8,
        y: base.y + Math.sin(local * 2.1) * 4,
        rotation: Math.sin(local * 0.8) * 1.3,
        headTilt: Math.sin(local * 1.55) * 3.6 + (expression === 'happy' ? -1.5 : 0),
      };
      renderScene(ctx, { background: bg, actor, pose, jaw, mouth, expression }, [], { time: local });
    };

    if (reduced) {
      draw(1.25);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const loop = () => {
      draw((performance.now() - start) / 1000);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    const onVisibility = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) raf = requestAnimationFrame(loop);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return <canvas ref={ref} className={`hero-demo-canvas ${className}`} aria-label="Animated village character demo in a village courtyard" />;
}

export function BackgroundThumb({ preset, selected, onClick }: { preset: string; selected: boolean; onClick: () => void }) {
  return (
    <button type="button" className={`bg-thumb ${selected ? 'is-active' : ''}`} onClick={onClick} aria-pressed={selected}>
      <span className={`bg-thumb-art bg-${preset}`} />
      <span className="bg-thumb-label">{preset}</span>
    </button>
  );
}

export type { GhostFrame };
