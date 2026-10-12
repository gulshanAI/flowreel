import type { Project, SoundSource } from '../model/types';
import { sameSource } from '../model/sound';
import { soundPlan, type PlanSources } from './plan';
import { loadBuffer, planSources, takeKey } from './buffers';
import { masterChain, scheduleInto } from './schedule';
import { SAMPLE_RATE } from './decode';

export interface Mix {
  /** One 48 kHz stereo track as long as the video; null when the project makes no sound. */
  buffer: AudioBuffer | null;
  /** Sounds left out: not on this device, or unreadable. */
  missing: SoundSource[];
}

/** The project's sounds mixed exactly as the preview plays them. */
export async function renderMix(project: Project, sources: PlanSources = planSources()): Promise<Mix> {
  const plan = soundPlan(project, sources);
  const missing = [...plan.missing];
  if (!plan.events.length) return { buffer: null, missing };
  const buffers = new Map<string, AudioBuffer>();
  const takes = new Map(plan.events.map((event) => [takeKey(event.source, event.take), event]));
  await Promise.all(
    [...takes.values()].map(async ({ source, take }) => {
      try {
        buffers.set(takeKey(source, take), await loadBuffer(source, take));
      } catch {
        if (!missing.some((m) => sameSource(m, source))) missing.push(source);
      }
    }),
  );
  const context = new OfflineAudioContext(2, Math.max(1, Math.ceil(project.duration * SAMPLE_RATE)), SAMPLE_RATE);
  scheduleInto(context, masterChain(context), plan.events, (event) => buffers.get(takeKey(event.source, event.take)), 0, 0);
  return { buffer: await context.startRendering(), missing };
}
