import Konva from 'konva';
import { AudioBufferSource, BufferTarget, CanvasSource, Mp4OutputFormat, Output, QUALITY_HIGH, canEncodeAudio, canEncodeVideo } from 'mediabunny';
import type { Project } from '../model/types';
import { renderMix } from '../audio/mix';
import { iconRenderSize } from '../render/describe';
import { ensureFonts } from '../render/fonts';
import { getIconImage, loadIconImage } from '../icons/iconImages';
import { drawSceneOnLayer } from './drawScene';
import { frameCount } from './frameSchedule';
import { exportProblem } from './support';

export class UnsupportedExportError extends Error {}

/** The browser can't encode AAC, even with Mediabunny's encoder: export without sound instead. */
export class NoAacError extends Error {}

const AAC = { numberOfChannels: 2, sampleRate: 48000 };

/** AAC, which video apps need: the browser's encoder, or Mediabunny's (loaded only where needed, e.g. Firefox). */
async function ensureAac(): Promise<void> {
  if (await canEncodeAudio('aac', AAC)) return;
  const { registerAacEncoder } = await import('@mediabunny/aac-encoder');
  registerAacEncoder();
  if (!(await canEncodeAudio('aac', AAC))) throw new NoAacError("This browser can't encode AAC sound, which video apps need.");
}

export interface ExportOptions {
  fps: number;
  /** Include the sounds (default true). */
  sound?: boolean;
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

async function preloadIcons(project: Project): Promise<void> {
  await Promise.all(
    project.items
      .filter((item) => item.type === 'icon' && item.icon)
      .map((item) => loadIconImage(item.icon!.name, item.style.stroke, item.style.strokeWidth, iconRenderSize(item))),
  );
}

/** Renders every frame off-screen and encodes an H.264 MP4 exactly project.width × project.height. */
export async function exportMp4(project: Project, { fps, sound = true, onProgress, signal }: ExportOptions): Promise<Blob> {
  const { width, height } = project;
  // Browsers only offer video encoding (WebCodecs) on https:// pages and localhost.
  const secure = typeof window === 'undefined' || window.isSecureContext !== false;
  const encoder =
    secure && typeof VideoEncoder !== 'undefined' && (await canEncodeVideo('avc', { width, height, quality: QUALITY_HIGH }));
  const problem = exportProblem({ secure, encoder });
  if (problem) throw new UnsupportedExportError(problem);
  await ensureFonts();
  await preloadIcons(project);
  const mix = sound ? await renderMix(project) : null;
  if (mix?.buffer) await ensureAac();
  if (signal?.aborted) throw new DOMException('Export cancelled', 'AbortError');
  // Mixing is the first tenth of the progress bar when there is sound.
  const mixShare = mix?.buffer ? 0.1 : 0;
  onProgress?.(mixShare);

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
      drawSceneOnLayer(layer, project, t, getIconImage);
      context.clearRect(0, 0, width, height);
      context.drawImage(layer.getNativeCanvasElement(), 0, 0, width, height);
      await source.add(t, 1 / fps);
      onProgress?.(mixShare + ((1 - mixShare) * (index + 1)) / total);
    }
    await output.finalize();
  } finally {
    stage.destroy();
  }
  return new Blob([output.target.buffer!], { type: 'video/mp4' });
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
