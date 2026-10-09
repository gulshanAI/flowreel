import { useEffect } from 'react';
import { useEditor } from '../store/useEditor';

/** Advances the playhead in real time while `playing`, stopping at the end. */
export function usePlayback(): void {
  const playing = useEditor((s) => s.playing);
  useEffect(() => {
    if (!playing) return;
    const { project, time, setTime } = useEditor.getState();
    if (time >= project.duration) setTime(0);
    let last = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const { time: current, project: currentProject, setTime: set, setPlaying } = useEditor.getState();
      const next = current + (now - last) / 1000;
      last = now;
      if (next >= currentProject.duration) {
        set(currentProject.duration);
        setPlaying(false);
        return;
      }
      set(next);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing]);
}
