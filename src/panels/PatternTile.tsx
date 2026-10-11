import { useEffect, useRef } from 'react';
import type { PatternType } from '../model/types';
import { newPattern } from '../model/pattern';
import { paintPattern, patternMarks } from '../render/pattern';

const WIDTH = 56;
const HEIGHT = 36;

/** A small, brighter version of a pattern, so its look reads at tile size. */
function previewPattern(type: PatternType, color: string) {
  const p = newPattern(type);
  return { ...p, color, spacing: Math.max(6, p.spacing * 0.3), size: Math.max(0.75, p.size * 0.6), opacity: Math.min(1, p.opacity * 2.5) };
}

/** A button showing a pattern (or none) on the canvas colour. */
export function PatternTile({
  type,
  label,
  background,
  color,
  selected,
  onSelect,
}: {
  type: PatternType | null;
  label: string;
  background: string;
  color: string;
  selected: boolean;
  onSelect: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = WIDTH * ratio;
    canvas.height = HEIGHT * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    if (type) {
      const pattern = previewPattern(type, color);
      paintPattern(ctx, pattern, patternMarks(pattern, WIDTH, HEIGHT, 0));
    }
  }, [type, background, color]);
  return (
    <button type="button" className={`pattern-tile${selected ? ' active' : ''}`} aria-label={`${label} pattern`} aria-pressed={selected} title={label} onClick={onSelect}>
      <canvas ref={ref} style={{ width: WIDTH, height: HEIGHT }} />
      <span>{label}</span>
    </button>
  );
}
