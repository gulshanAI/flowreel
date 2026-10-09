import { useEffect, useRef, useState } from 'react';
import { useEditor } from '../store/useEditor';
import { downloadBlob, exportMp4 } from './exportMp4';
import { exportFileName, frameCount } from './frameSchedule';

type Phase =
  | { kind: 'idle' }
  | { kind: 'running'; progress: number }
  | { kind: 'done'; fileName: string; sizeMb: number }
  | { kind: 'error'; message: string };

const FPS_OPTIONS = [30, 60];

export function ExportDialog({ onClose }: { onClose: () => void }) {
  const project = useEditor((s) => s.project);
  const [fps, setFps] = useState(30);
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const abortRef = useRef<AbortController | null>(null);
  useEffect(() => () => abortRef.current?.abort(), []);

  const total = frameCount(project.duration, fps);

  const start = async () => {
    const controller = new AbortController();
    abortRef.current = controller;
    useEditor.getState().setPlaying(false);
    setPhase({ kind: 'running', progress: 0 });
    try {
      const blob = await exportMp4(project, {
        fps,
        signal: controller.signal,
        onProgress: (progress) => setPhase({ kind: 'running', progress }),
      });
      const fileName = exportFileName(project.name);
      downloadBlob(blob, fileName);
      setPhase({ kind: 'done', fileName, sizeMb: blob.size / 1_000_000 });
    } catch (error) {
      if (controller.signal.aborted) setPhase({ kind: 'idle' });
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
          <dd>MP4 (H.264)</dd>
        </dl>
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
              Rendering frame {Math.min(total, Math.round(phase.progress * total))} of {total}…
            </p>
          </>
        )}
        {phase.kind === 'done' && (
          <p>
            Saved <strong>{phase.fileName}</strong> ({phase.sizeMb.toFixed(1)} MB).
          </p>
        )}
        {phase.kind === 'error' && <p className="error">{phase.message}</p>}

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
              <button type="button" className="btn primary" onClick={start}>
                {phase.kind === 'done' ? 'Export again' : 'Start export'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
