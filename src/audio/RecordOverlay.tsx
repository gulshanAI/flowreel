import { useEffect, useState } from 'react';
import { formatTime } from '../timeline/formatTime';
import { useRecorder } from './useRecorder';

/** Over the canvas: the 3-2-1 countdown, then a red dot, the time recorded and Stop. */
export function RecordOverlay() {
  const phase = useRecorder((s) => s.phase);
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (phase.kind !== 'recording') return;
    const timer = window.setInterval(() => setNow(performance.now()), 200);
    return () => window.clearInterval(timer);
  }, [phase.kind]);
  if (phase.kind === 'countdown') {
    return (
      <div className="record-overlay countdown" role="status" aria-live="assertive">
        <span className="record-count">{phase.left}</span>
        <button type="button" className="btn" onClick={() => useRecorder.getState().cancel()}>
          Cancel
        </button>
      </div>
    );
  }
  if (phase.kind !== 'recording' && phase.kind !== 'saving') return null;
  return (
    <div className="record-overlay" role="status">
      <span className="record-dot" />
      {phase.kind === 'saving' ? 'Saving…' : `Recording ${formatTime(Math.max(0, now - phase.since) / 1000)}`}
      {phase.kind === 'recording' && (
        <button type="button" className="btn danger" onClick={() => void useRecorder.getState().stop()}>
          Stop
        </button>
      )}
    </div>
  );
}
