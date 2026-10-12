import { useEffect, useRef, useState } from 'react';
import type { SoundSource } from '../model/types';
import { defaultKindFor, sourceFromName, usedSources } from '../model/sound';
import { BUILTIN_SOUNDS, SOUND_CATEGORIES } from '../audio/builtins';
import { audioEngine } from '../audio/engine';
import { RecordButton } from '../audio/RecordButton';
import { useFiles } from '../assets/files';
import { useEditor } from '../store/useEditor';
import { Icon } from '../ui/Icon';
import { IconButton } from '../ui/IconButton';
import { startSoundDrag } from './libraryDrag';

const seconds = (value: number) => (value < 10 ? `${value.toFixed(1)}s` : `${Math.round(value)}s`);

/** The library's sounds: My sounds (uploads and recordings), AI voice (coming soon), and the built-in sounds by category. */
export function SoundsPanel({ draggable = true, onAdded }: { draggable?: boolean; onAdded?: () => void }) {
  const files = useFiles((s) => s.files);
  const fallback = useFiles((s) => s.fallback);
  const mayClear = useFiles((s) => s.mayClear);
  const [playing, setPlaying] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  const uploadRef = useRef<HTMLInputElement>(null);
  useEffect(() => () => stopRef.current?.(), []);

  const listen = (name: string) => {
    stopRef.current?.();
    stopRef.current = null;
    if (playing === name) {
      setPlaying(null);
      return;
    }
    setPlaying(name);
    stopRef.current = audioEngine.preview(sourceFromName(name), () => setPlaying((current) => (current === name ? null : current)));
  };

  const add = (source: SoundSource, info: { category?: string; duration?: number }) => {
    useEditor.getState().addClip(defaultKindFor(source, info), source, undefined, info.duration);
    onAdded?.();
  };

  const upload = async (list: FileList) => {
    setProblem(null);
    for (const file of Array.from(list)) {
      try {
        await useFiles.getState().add(file, file.name);
      } catch (error) {
        setProblem(error instanceof Error ? error.message : String(error));
      }
    }
  };

  const remove = (name: string) => {
    const used = usedSources(useEditor.getState().project).some((source) => 'file' in source && source.file === name);
    const question = used
      ? `Remove ${name} from My sounds? This project uses it; those sounds stay silent until you add the file again.`
      : `Remove ${name} from My sounds?`;
    if (window.confirm(question)) void useFiles.getState().remove(name);
  };

  const megabytes = files.reduce((sum, file) => sum + file.size, 0) / 1_000_000;

  return (
    <div className="sounds">
      <RecordButton onStart={onAdded} />
      <h3 className="panel-title sounds-head">
        My sounds
        <span className="muted">{megabytes.toFixed(1)} MB</span>
      </h3>
      <div className="sounds-actions">
        <button type="button" className="btn" onClick={() => uploadRef.current?.click()}>
          <Icon name="upload" size={14} />
          Upload
        </button>
        <input
          ref={uploadRef}
          type="file"
          accept="audio/*"
          multiple
          hidden
          onChange={(event) => {
            if (event.target.files) void upload(event.target.files);
            event.target.value = '';
          }}
        />
      </div>
      {problem && <p className="hint error">{problem}</p>}
      {fallback && <p className="hint">This browser isn't keeping files: they last until you close the page. Save a project file to keep them.</p>}
      {!fallback && mayClear && <p className="hint">The browser may clear these files. Save a project file to keep a copy.</p>}
      {files.map((file) => (
        <SoundRow
          key={file.name}
          name={file.name}
          detail={seconds(file.duration)}
          playing={playing === file.name}
          draggable={draggable}
          onListen={() => listen(file.name)}
          onAdd={() => add({ file: file.name }, { duration: file.duration })}
          onRemove={() => remove(file.name)}
        />
      ))}
      {files.length === 0 && <p className="hint">Upload a voiceover, music or effects. They stay on this device.</p>}

      <div className="sound-row soon" aria-disabled="true">
        <Icon name="sparkles" size={14} />
        <span>AI voice</span>
        <span className="muted">coming soon</span>
      </div>

      {SOUND_CATEGORIES.map((category) => {
        const sounds = BUILTIN_SOUNDS.filter((sound) => sound.category === category.id);
        if (!sounds.length) return null;
        return (
          <section key={category.id}>
            <h3 className="panel-title">{category.label}</h3>
            {sounds.map((sound) => (
              <SoundRow
                key={sound.name}
                name={sound.name}
                detail={seconds(sound.duration)}
                title={sound.description}
                playing={playing === sound.name}
                draggable={draggable}
                onListen={() => listen(sound.name)}
                onAdd={() => add({ builtin: sound.name }, { category: sound.category, duration: sound.duration })}
              />
            ))}
          </section>
        );
      })}
    </div>
  );
}

interface SoundRowProps {
  name: string;
  detail: string;
  title?: string;
  playing: boolean;
  draggable: boolean;
  onListen: () => void;
  onAdd: () => void;
  onRemove?: () => void;
}

function SoundRow({ name, detail, title, playing, draggable, onListen, onAdd, onRemove }: SoundRowProps) {
  return (
    <div className="sound-row" draggable={draggable} onDragStart={draggable ? (event) => startSoundDrag(event.dataTransfer, name) : undefined}>
      <IconButton icon={playing ? 'square' : 'play'} title={playing ? 'Stop' : `Listen to ${name}`} onClick={onListen} />
      <button type="button" className="sound-name" title={title ? `${title}. Click to add at the playhead` : 'Add at the playhead'} onClick={onAdd}>
        <span>{name}</span>
        <span className="muted">{detail}</span>
      </button>
      {onRemove && <IconButton icon="trash" title={`Remove ${name}`} onClick={onRemove} />}
    </div>
  );
}
