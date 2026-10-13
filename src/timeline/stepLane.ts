import type { Project, Step } from '../model/types';
import { MIN_STEP_HOLD } from '../model/defaults';
import { round2 } from '../model/math';
import { stepSpans } from '../engine/steps';

/** One block per step for the Steps lane: its label and when it starts, settles and ends. */
export function stepBlocks(project: Project): { id: string; index: number; label: string; start: number; settled: number; end: number }[] {
  const steps = project.steps ?? [];
  return stepSpans(steps, project.duration).map((span, index) => ({
    id: span.id,
    index,
    label: steps[index].say ? `${index + 1} · ${steps[index].say}` : `Step ${index + 1}`,
    start: span.start,
    settled: span.settled,
    end: span.end,
  }));
}

/** A step's hold after dragging its block's right edge by `delta` seconds. */
export const holdAfterDrag = (step: Step, delta: number): number => round2(Math.max(MIN_STEP_HOLD, step.hold + delta));
