import { memo, type DragEvent, PointerEvent as ReactPointerEvent } from 'react';
import type { SoundClip, SoundKind } from '../model/types';
import { defaultKindFor, sourceFromName, sourceName } from '../model/sound';
import { DURATION_MAX } from '../model/defaults';
import { builtinSound } from '../audio/builtins';
import { planSources } from '../audio/buffers';
import { useFiles } from '../assets/files';
import { beginGesture, endGesture } from '../store/editorStore';
import { useEditor } from '../store/useEditor';
import { Icon } from '../ui/Icon';
import { hasSoundDrag, readSoundDrag } from '../panels/libraryDrag';
import { dragClip, shownLength, voiceEnd, type ClipDragMode } from './soundTimeline';
import { trackPointer } from './pointer';
import { Waveform } from './Waveform';

const LANES: { kind: SoundKind; label: string; icon: string }[] = [
  { kind: 'voice', label: 'Voice', icon: 'mic' },
  { kind: 'music', label: 'Music', icon: 'music' },
  { kind: 'effect', label: 'Effects', icon: 'audio-lines' },
];

/** The sound rows' labels: one collapsed "Sounds" row until there are sounds, then Voice, Music and Effects. */
export function SoundLabels() {
  const project = useEditor((s) => s.project);
  const files = useFiles((s) => s.files);
  const { updateProject } = useEditor.getState();
  if (!project.sounds?.length) {
    return (
      <div className="tl-label tl-sound-label muted">
        <Icon name="volume-2" size={13} />
        <span>Sounds</span>
      </div>
    );
  }
  const sources = planSources(files);
  const end = voiceEnd(project, (source) => sources.durationOf(source, 0));
  const over = end > project.duration + 0.01;
  return (
    <>
      {LANES.map((lane) => (
        <div key={lane.kind} className="tl-label tl-sound-label">
          <Icon name={lane.icon} size={13} />
          <span>{lane.label}</span>
          {lane.kind === 'voice' && over && (
            end <= DURATION_MAX ? (
              <button type="button" className="link-btn" title="Lengthen video to fit: the voice runs past the end" onClick={() => updateProject({ duration: Math.min(DURATION_MAX, Math.ceil(end * 10) / 10) })}>
                <span className="fit-long">Lengthen video to fit</span>
                <span className="fit-short">Fit</span>
              </button>
            ) : (
              <span className="muted" title={`The voice ends at ${end}s, past the 120 s limit`}>past 120 s</span>
            )
          )}
        </div>
      ))}
    </>
  );
}

/** The sound rows' tracks, under the item rows. `timeAt` turns a pointer x into video time. */
export const SoundTracks = memo(function SoundTracks({ pps, timeAt, onScrub }: { pps: number; timeAt: (clientX: number) => number; onScrub: (event: ReactPointerEvent<HTMLElement>) => void }) {
  const project = useEditor((s) => s.project);
  const selectedId = useEditor((s) => s.selectedId);
  const files = useFiles((s) => s.files);
  const sources = planSources(files);
  const { addClip, updateClip, select, setPlaying } = useEditor.getState();

  const drop = (kind: SoundKind | null) => ({
    onDragOver: (event: DragEvent) => {
      if (hasSoundDrag(event.dataTransfer)) event.preventDefault();
    },
    onDrop: (event: DragEvent) => {
      const name = readSoundDrag(event.dataTransfer);
      if (!name) return;
      event.preventDefault();
      const source = sourceFromName(name);
      const info = 'file' in source ? { duration: sources.durationOf(source, 0) } : { category: builtinSound(source.builtin)?.category };
      addClip(kind ?? defaultKindFor(source, info), source, timeAt(event.clientX));
    },
  });

  const startDrag = (event: ReactPointerEvent<HTMLElement>, clip: SoundClip, mode: ClipDragMode) => {
    event.stopPropagation();
    if (pps <= 0) return;
    select(clip.id);
    setPlaying(false);
    const originX = event.clientX;
    const duration = sources.durationOf(clip.source, 0);
    beginGesture(useEditor);
    trackPointer(
      event,
      (move) => updateClip(clip.id, dragClip(clip, mode, (move.clientX - originX) / pps, duration, project.duration)),
      () => endGesture(useEditor),
    );
  };

  if (!project.sounds?.length) {
    return (
      <div className="tl-row tl-sound-row" onPointerDown={onScrub} {...drop(null)}>
        <span className="tl-sound-hint">Add sounds from the library, or drop one here</span>
      </div>
    );
  }
  return (
    <>
      {LANES.map((lane) => (
        <div key={lane.kind} className={`tl-row tl-sound-row ${lane.kind}`} onPointerDown={onScrub} {...drop(lane.kind)}>
          {project.sounds!
            .filter((clip) => clip.kind === lane.kind)
            .map((clip) => {
              const duration = sources.durationOf(clip.source, 0);
              const missing = duration === undefined;
              const length = shownLength(clip, duration, project.duration);
              const playable = duration === undefined ? null : duration - clip.trim;
              const name = sourceName(clip.source);
              return (
                <div
                  key={clip.id}
                  className={`tl-bar tl-clip ${clip.kind}${clip.id === selectedId ? ' selected' : ''}${missing ? ' missing' : ''}`}
                  style={{ left: clip.at * pps, width: Math.max(2, length * pps) }}
                  title={missing ? `${name}: missing on this device` : `${name}: ${clip.at.toFixed(2)}s – ${(clip.at + length).toFixed(2)}s`}
                  onPointerDown={(event) => startDrag(event, clip, 'move')}
                >
                  {!missing && <Waveform source={clip.source} trim={clip.trim} length={length} every={clip.kind === 'music' && clip.loop ? playable : null} />}
                  <div className="tl-clip-fade in" style={{ width: Math.min(clip.fadeIn, length) * pps }} />
                  <div className="tl-clip-fade out" style={{ width: Math.min(clip.fadeOut, length) * pps }} />
                  <span className="tl-bar-label">{name}</span>
                  <div className="tl-edge left" onPointerDown={(event) => startDrag(event, clip, 'start')} />
                  <div className="tl-edge right" onPointerDown={(event) => startDrag(event, clip, 'end')} />
                </div>
              );
            })}
        </div>
      ))}
    </>
  );
});
