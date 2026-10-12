import { Icon } from '../ui/Icon';
import { useRecorder } from './useRecorder';

/** Record a voiceover over the playing video. `onStart` lets the phone's sheet close so the canvas shows. */
export function RecordButton({ onStart }: { onStart?: () => void }) {
  const phase = useRecorder((s) => s.phase);
  const error = useRecorder((s) => s.error);
  const noiseSuppression = useRecorder((s) => s.noiseSuppression);
  const { start, stop, setNoiseSuppression } = useRecorder.getState();
  return (
    <div className="record">
      {phase.kind === 'recording' ? (
        <button key="stop" type="button" className="btn danger" onClick={() => void stop()}>
          <Icon name="square" size={14} />
          Stop recording
        </button>
      ) : (
        <button
          key="record"
          type="button"
          className="btn"
          disabled={phase.kind !== 'idle'}
          onClick={() => {
            onStart?.();
            void start();
          }}
        >
          <Icon name="mic" size={14} />
          Record voice
        </button>
      )}
      <label className="toggle-row">
        <input type="checkbox" checked={noiseSuppression} onChange={(event) => setNoiseSuppression(event.target.checked)} />
        Reduce background noise
      </label>
      {error && <p className="hint error">{error}</p>}
    </div>
  );
}
