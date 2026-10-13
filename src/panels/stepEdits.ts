import type { Step, StepChange } from '../model/types';
import { changeValue } from '../scene/serialize';

/** What a step changes about an item, in words: "place (x, y)" or the keys, e.g. "scale 1.1, fill". */
export function changeSummary(change: StepChange): string {
  const value = changeValue(change);
  if (Array.isArray(value)) return `place (${value[0]}, ${value[1]})`;
  return Object.entries(value as Record<string, unknown>)
    .map(([key, v]) => (typeof v === 'number' ? `${key} ${v}` : key))
    .join(', ');
}

/** Takes `id` out of every step's `list`, then puts it in the step `stepId` (none = just takes it out). */
export function placeId(steps: readonly Step[], list: 'add' | 'remove', id: string, stepId: string | null): Step[] {
  return steps.map((s) => {
    const without = s[list].filter((x) => x !== id);
    return { ...s, [list]: s.id === stepId ? [...without, id] : without };
  });
}

/** A copy of the step without its pinned time. */
export function withoutTime(step: Step): Step {
  const { time: _time, ...rest } = step;
  return rest;
}

/** A copy of the step without the change for `id`. */
export function withoutChange(step: Step, id: string): Step {
  const { [id]: _gone, ...move } = step.move;
  return { ...step, move };
}
