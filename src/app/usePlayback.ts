import { useEffect } from 'react';
import { useEditor } from '../store/useEditor';
import { audioEngine } from '../audio/engine';

/**
 * Advances the playhead while `playing`, stopping at the end, and plays the sounds. The playhead follows the audio
 * clock once sound is running, so picture and sound stay together; until then (or without Web Audio) the frame clock.
 */
export function usePlayback(): void {
  const playing = useEditor((s) => s.playing);
  useEffect(() => {
    if (!playing) return;
    const { project, time, setTime } = useEditor.getState();
    if (time >= project.duration) setTime(0);
    void audioEngine.play(() => useEditor.getState().project, () => useEditor.getState().time);
    // Edits while playing (Properties, code, undo) reschedule the sounds.
    const unsubscribe = useEditor.subscribe((state, previous) => {
      if (state.project !== previous.project) audioEngine.update(state.project);
    });
    let last = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const { time: current, project: currentProject, setTime: set, setPlaying } = useEditor.getState();
      const next = audioEngine.now() ?? current + (now - last) / 1000;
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
    return () => {
      cancelAnimationFrame(frame);
      unsubscribe();
      audioEngine.stop();
    };
  }, [playing]);
}
