import type { SoundClip, SoundKind } from '../model/types';
import { sourceName } from '../model/sound';
import { planSources } from '../audio/buffers';
import { useFiles } from '../assets/files';
import { shownLength } from '../timeline/soundTimeline';
import { useEditor } from '../store/useEditor';
import { Icon } from '../ui/Icon';
import { IconButton } from '../ui/IconButton';
import { NumberField, Section, SelectField } from './fields';
import { SoundPicker } from './SoundPicker';

const ROWS: { value: SoundKind; label: string }[] = [
  { value: 'voice', label: 'Voice' },
  { value: 'music', label: 'Music' },
  { value: 'effect', label: 'Effects' },
];
const ROW_ICON: Record<SoundKind, string> = { voice: 'mic', music: 'music', effect: 'audio-lines' };

/** A selected sound on the timeline: its row and source, when and how much of it plays, and how loud. */
export function ClipProperties({ clip }: { clip: SoundClip }) {
  const duration = useEditor((s) => s.project.duration);
  const files = useFiles((s) => s.files);
  const { updateClip, removeClip, duplicateClip } = useEditor.getState();
  const update = (patch: Partial<Omit<SoundClip, 'id'>>) => updateClip(clip.id, patch);
  const sourceDuration = planSources(files).durationOf(clip.source, 0);
  const length = shownLength(clip, sourceDuration, duration);
  return (
    <>
      <div className="props-head">
        <span className="clip-title">
          <Icon name={ROW_ICON[clip.kind]} size={14} />
          {clip.id}
        </span>
        <div className="icon-actions">
          <IconButton icon="copy" title="Duplicate (⌘D)" onClick={() => duplicateClip(clip.id)} />
          <IconButton icon="trash" title="Delete (⌫)" onClick={() => removeClip(clip.id)} />
        </div>
      </div>
      <Section title="Sound">
        <SelectField label="Row" value={clip.kind} options={ROWS} onChange={(kind) => update({ kind })} />
        <SoundPicker label="Sound" value={clip.source} onChange={(source) => source && update({ source })} />
        {sourceDuration === undefined && (
          <p className="hint warn">{sourceName(clip.source)} isn't on this device: add it to My sounds or open the .flowreel project file.</p>
        )}
      </Section>
      <Section title="Timing">
        <div className="grid2">
          <NumberField label="Start" value={clip.at} step={0.1} min={0} suffix="s" onChange={(at) => update({ at })} />
          <NumberField label="Trim" value={clip.trim} step={0.1} min={0} suffix="s" onChange={(trim) => update({ trim })} />
          <NumberField label="Length" value={length} step={0.1} min={0.05} suffix="s" onChange={(value) => update({ length: value })} />
          <button type="button" className="link-btn" disabled={clip.length === null} onClick={() => update({ length: null })}>
            To the end
          </button>
        </div>
      </Section>
      <Section title="Volume">
        <div className="grid2">
          <NumberField label="Volume" value={Math.round(clip.volume * 100)} min={0} max={200} suffix="%" onChange={(value) => update({ volume: value / 100 })} />
          <span />
          <NumberField label="Fade in" value={clip.fadeIn} step={0.1} min={0} max={10} suffix="s" onChange={(fadeIn) => update({ fadeIn })} />
          <NumberField label="Fade out" value={clip.fadeOut} step={0.1} min={0} max={10} suffix="s" onChange={(fadeOut) => update({ fadeOut })} />
        </div>
        {clip.kind === 'music' && (
          <>
            <label className="toggle-row">
              <input type="checkbox" checked={clip.loop} onChange={(event) => update({ loop: event.target.checked })} />
              Loop to fill
            </label>
            <label className="toggle-row">
              <input type="checkbox" checked={clip.duck} onChange={(event) => update({ duck: event.target.checked })} />
              Lower under voice
            </label>
          </>
        )}
      </Section>
    </>
  );
}
