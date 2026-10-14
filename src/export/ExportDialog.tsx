import { useEffect, useMemo, useRef, useState } from 'react';
import { useEditor } from '../store/useEditor';
import { useFiles } from '../assets/files';
import { soundPlan } from '../audio/plan';
import { planSources } from '../audio/buffers';
import { sourceName } from '../model/sound';
import { usedImages } from '../model/image';
import { downloadBlob } from './download';
import { NoAacError } from './support';
import { soundSummary } from './soundSummary';
import { exportFileName, frameCount } from './frameSchedule';

type Phase =
  | { kind: 'idle' }
  | { kind: 'running'; progress: number; stage: 'mixing' | 'frames'; frames: number }
  | { kind: 'done'; fileName: string; sizeMb: number; leftOut: string[] }
  | { kind: 'error'; message: string }
  | { kind: 'no-aac'; message: string };

const FPS_OPTIONS = [30, 60];

export function ExportDialog({ onClose }: { onClose: () => void }) {
  const project = useEditor((s) => s.project);
  const [fps, setFps] = useState(30);
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const abortRef = useRef<AbortController | null>(null);
  useEffect(() => () => abortRef.current?.abort(), []);

  const files = useFiles((s) => s.files);
  const missing = useMemo(() => soundPlan(project, planSources(files)).missing.map(sourceName), [project, files]);
  const images = useFiles((s) => s.images);
  const missingImages = useMemo(() => usedImages(project).filter((name) => !images.some((image) => image.name === name)), [project, images]);
  const hasSound = soundSummary(project) !== 'No sound';
  const [withSound, setWithSound] = useState(true);

  const total = frameCount(project.duration, fps);

  const start = async (includeSound = true) => {
    setWithSound(includeSound);
    const controller = new AbortController();
    abortRef.current = controller;
    useEditor.getState().setPlaying(false);
    setPhase({ kind: 'running', progress: 0, stage: 'frames', frames: 0 });
    try {
      const { blob, leftOut, leftOutImages } = await (await import('./exportMp4')).exportMp4(project, {
        fps,
        sound: includeSound,
        signal: controller.signal,
        onProgress: (progress, stage, frames) => setPhase({ kind: 'running', progress, stage, frames }),
      });
      const fileName = exportFileName(project.name);
      downloadBlob(blob, fileName);
      setPhase({ kind: 'done', fileName, sizeMb: blob.size / 1_000_000, leftOut: [...leftOut.map(sourceName), ...leftOutImages] });
    } catch (error) {
      if (controller.signal.aborted) setPhase({ kind: 'idle' });
      else if (error instanceof NoAacError) setPhase({ kind: 'no-aac', message: error.message });
      else setPhase({ kind: 'error', message: error instanceof Error ? error.message : String(error) });
    } finally {
      abortRef.current = null;
    }
  };

  const running = phase.kind === 'running';

  return (
    <div className="overlay" onMouseDown={(event) => event.target === event.currentTarget && !running && onClose()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="export-title">
        <h2 id="export-title">Export video</h2>
        <dl>
          <dt>Resolution</dt>
          <dd>
            {project.width} × {project.height}
          </dd>
          <dt>Duration</dt>
          <dd>{project.duration.toFixed(2)} s</dd>
          <dt>Frames</dt>
          <dd>{total}</dd>
          <dt>Format</dt>
          <dd>MP4 (H.264{hasSound && withSound ? ', AAC' : ''})</dd>
          <dt>Sound</dt>
          <dd>{soundSummary(project)}</dd>
        </dl>
        {missing.length + missingImages.length > 0 && <p className="muted">Left out, not on this device: {[...missing, ...missingImages].join(', ')}</p>}
        <div className="segmented" role="radiogroup" aria-label="Frame rate">
          {FPS_OPTIONS.map((option) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={fps === option}
              className={fps === option ? 'active' : ''}
              disabled={running}
              onClick={() => setFps(option)}
            >
              {option} fps
            </button>
          ))}
        </div>

        {running && (
          <>
            <div className="progress" aria-label="Export progress">
              <div style={{ width: `${Math.round(phase.progress * 100)}%` }} />
            </div>
            <p className="muted">
              {phase.stage === 'mixing'
                ? 'Mixing sound…'
                : `Rendering frame ${Math.min(total, Math.round(phase.frames * total))} of ${total}…`}
            </p>
          </>
        )}
        {phase.kind === 'done' && (
          <p>
            Saved <strong>{phase.fileName}</strong> ({phase.sizeMb.toFixed(1)} MB).{phase.leftOut.length > 0 && ` Left out: ${phase.leftOut.join(', ')}`}
          </p>
        )}
        {(phase.kind === 'error' || phase.kind === 'no-aac') && <p className="error">{phase.message}</p>}

        <div className="dialog-actions">
          {running ? (
            <button type="button" className="btn" onClick={() => abortRef.current?.abort()}>
              Cancel
            </button>
          ) : (
            <>
              <button type="button" className="btn" onClick={onClose}>
                Close
              </button>
              {phase.kind === 'no-aac' ? (
                <button type="button" className="btn primary" onClick={() => start(false)}>
                  Export without sound
                </button>
              ) : (
                <button type="button" className="btn primary" onClick={() => start()}>
                  {phase.kind === 'done' ? 'Export again' : 'Start export'}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
