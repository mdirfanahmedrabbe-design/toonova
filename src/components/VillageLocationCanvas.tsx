import { useEffect, useRef } from 'react';
import { drawVillageLocation } from '../lib/video/villageRender';

/** Canvas thumbnail of one of the 15 original village locations. */
export function LocationThumb({
  id,
  width = 320,
  height = 180,
  time = 0.8,
  className = '',
}: {
  id: string;
  width?: number;
  height?: number;
  time?: number;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.save();
    ctx.scale(width / 1280, height / 720);
    drawVillageLocation(ctx, id, time);
    ctx.restore();
  }, [id, width, height, time]);
  return (
    <canvas
      ref={ref}
      className={className}
      style={{ width: '100%', height: 'auto', aspectRatio: `${width} / ${height}`, display: 'block' }}
      aria-label={`Village location: ${id}`}
    />
  );
}
