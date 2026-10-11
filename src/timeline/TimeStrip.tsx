import { useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { clamp, round2 } from '../model/math';
import { useEditor } from '../store/useEditor';
import { IconButton } from '../ui/IconButton';
import { formatTime } from './formatTime';
import { trackPointer } from './pointer';

/** Phones: play/pause, the time, and a bar to scrub with a finger, always under the canvas. */
export function TimeStrip() {
  const duration = useEditor((s) => s.project.duration);
  const time = useEditor((s) => s.time);
  const playing = useEditor((s) => s.playing);
  const { setTime, setPlaying, togglePlaying } = useEditor.getState();
  const trackRef = useRef<HTMLDivElement>(null);

  const timeAt = (clientX: number) => {
    const rect = trackRef.current!.getBoundingClientRect();
    return rect.width > 0 ? clamp(((clientX - rect.left) / rect.width) * duration, 0, duration) : 0;
  };

  const scrub = (event: ReactPointerEvent<HTMLElement>) => {
    setPlaying(false);
    setTime(timeAt(event.clientX));
    trackPointer(event, (move) => setTime(timeAt(move.clientX)));
  };

  const progress = duration > 0 ? (clamp(time, 0, duration) / duration) * 100 : 0;
  return (
    <div className="time-strip">
      <IconButton icon={playing ? 'pause' : 'play'} title={playing ? 'Pause' : 'Play'} onClick={togglePlaying} />
      <span className="tl-time">{formatTime(time)}</span>
      <div
        className="strip-track"
        ref={trackRef}
        role="slider"
        aria-label="Playhead"
        aria-valuemin={0}
        aria-valuemax={duration}
        aria-valuenow={round2(time)}
        onPointerDown={scrub}
      >
        <div className="strip-fill" style={{ width: `${progress}%` }} />
        <div className="strip-head" style={{ left: `${progress}%` }} />
      </div>
      <span className="strip-length muted">{formatTime(duration)}</span>
    </div>
  );
}
