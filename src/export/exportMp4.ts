import Konva from 'konva';
import { AudioBufferSource, BufferTarget, CanvasSource, Mp4OutputFormat, Output, QUALITY_HIGH, canEncodeAudio, canEncodeVideo } from 'mediabunny';
import type { Project, SoundSource } from '../model/types';
import { renderMix } from '../audio/mix';
import { soundPlan } from '../audio/plan';
import { planSources } from '../audio/buffers';
import { iconRenderSize } from '../render/describe';
import { ensureFonts } from '../render/fonts';
import { getIconImage, loadIconImage } from '../icons/iconImages';
import { getImage, preloadImages } from '../images/images';
import { drawSceneOnLayer } from './drawScene';
import { frameCount } from './frameSchedule';
import { NoAacError, UnsupportedExportError, exportProblem } from './support';
import { effectiveProject } from '../engine/steps';

const AAC = { numberOfChannels: 2, sampleRate: 48000 };

/** AAC, which video apps need: the browser's encoder, or Mediabunny's (loaded only where needed, e.g. Firefox). */
async function ensureAac(): Promise<void> {
  if (await canEncodeAudio('aac', AAC)) return;
  const { registerAacEncoder } = await import('@mediabunny/aac-encoder');
  registerAacEncoder();
  if (!(await canEncodeAudio('aac', AAC))) throw new NoAacError("This browser can't encode AAC sound, which video apps need.");
}

export interface ExportResult {
  blob: Blob;
  /** Sounds that could not be read during export and were left out. */
  leftOut: SoundSource[];
  /** Pictures not on this device, left out of the video. */
  leftOutImages: string[];
}

export interface ExportOptions {
  fps: number;
  /** Include the sounds (default true). */
  sound?: boolean;
  /** `fraction` is the whole export (0-1); `stage` says what is running; `frames` is the share of frames drawn (0-1). */
  onProgress?: (fraction: number, stage: 'mixing' | 'frames', frames: number) => void;
  signal?: AbortSignal;
}

/** Every icon raster the export draws: each icon in its own colour and in each colour its moves change to. */
export function iconsToPreload(project: Project): { name: string; color: string; strokeWidth: number; size: number }[] {
  return effectiveProject(project).items
    .filter((item) => item.type === 'icon' && item.icon)
    .flatMap((item) =>
      [item.style.stroke, ...(item.moves ?? []).flatMap((m) => (m.color ? [m.color] : []))].map((color) => ({
        name: item.icon!.name,
        color,
        strokeWidth: item.style.strokeWidth,
        size: iconRenderSize(item),
      })),
    );
}

async function preloadIcons(project: Project): Promise<void> {
  await Promise.all(iconsToPreload(project).map((icon) => loadIconImage(icon.name, icon.color, icon.strokeWidth, icon.size)));
}

/** Renders every frame off-screen and encodes an H.264 MP4 exactly project.width × project.height. */
export async function exportMp4(project: Project, { fps, sound = true, onProgress, signal }: ExportOptions): Promise<ExportResult> {
  const { width, height } = project;
  // Browsers only offer video encoding (WebCodecs) on https:// pages and localhost.
  const secure = typeof window === 'undefined' || window.isSecureContext !== false;
  const encoder =
    secure && typeof VideoEncoder !== 'undefined' && (await canEncodeVideo('avc', { width, height, quality: QUALITY_HIGH }));
  const problem = exportProblem({ secure, encoder });
  if (problem) throw new UnsupportedExportError(problem);
  await ensureFonts();
  await preloadIcons(project);
  const leftOutImages = await preloadImages(project);
  // Check AAC first (only when something will play), so a browser without it fails before the mix.
  const sources = planSources();
  const hasEvents = sound && soundPlan(project, sources).events.length > 0;
  if (hasEvents) await ensureAac();
  if (hasEvents) onProgress?.(0, 'mixing', 0);
  const mix = hasEvents ? await renderMix(project, sources) : null;
  if (signal?.aborted) throw new DOMException('Export cancelled', 'AbortError');
  // Mixing is the first tenth of the progress bar when there is sound.
  const mixShare = mix?.buffer ? 0.1 : 0;
  onProgress?.(mixShare, 'frames', 0);

  const stage = new Konva.Stage({ container: document.createElement('div'), width, height });
  const layer = new Konva.Layer({ listening: false });
  stage.add(layer);
  layer.getCanvas().setPixelRatio(1);
  // Copy each frame into a canvas of exact size, whatever pixel ratio Konva used.
  const frame = document.createElement('canvas');
  frame.width = width;
  frame.height = height;
  const context = frame.getContext('2d')!;

  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const source = new CanvasSource(frame, { codec: 'avc', quality: QUALITY_HIGH });
  output.addVideoTrack(source, { frameRate: fps });
  const audio = mix?.buffer ? new AudioBufferSource({ codec: 'aac', quality: QUALITY_HIGH }) : null;
  if (audio) output.addAudioTrack(audio);

  try {
    await output.start();
    if (audio && mix?.buffer) await audio.add(mix.buffer);
    const total = frameCount(project.duration, fps);
    for (let index = 0; index < total; index++) {
      if (signal?.aborted) {
        await output.cancel();
        throw new DOMException('Export cancelled', 'AbortError');
      }
      const t = index / fps;
      drawSceneOnLayer(layer, project, t, getIconImage, getImage);
      context.clearRect(0, 0, width, height);
      context.drawImage(layer.getNativeCanvasElement(), 0, 0, width, height);
      await source.add(t, 1 / fps);
      onProgress?.(mixShare + ((1 - mixShare) * (index + 1)) / total, 'frames', (index + 1) / total);
    }
    await output.finalize();
  } finally {
    stage.destroy();
  }
  return { blob: new Blob([output.target.buffer!], { type: 'video/mp4' }), leftOut: mix?.missing ?? [], leftOutImages };
}
