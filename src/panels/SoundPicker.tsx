import { useEffect, useRef, useState } from 'react';
import type { SoundSource } from '../model/types';
import { sourceFromName, sourceName } from '../model/sound';
import { BUILTIN_SOUNDS, builtinSound, SOUND_CATEGORIES } from '../audio/builtins';
import { audioEngine } from '../audio/engine';
import { useFiles } from '../assets/files';
import { IconButton } from '../ui/IconButton';

const canPlay = (): boolean => typeof AudioContext !== 'undefined' || 'webkitAudioContext' in globalThis;

/** Choose a sound: My sounds first, then the built-in sounds by category (and None when `allowNone`), with a listen button. */
export function SoundPicker({
  label,
  value,
  onChange,
  allowNone = false,
}: {
  label: string;
  value: SoundSource | null;
  onChange: (source: SoundSource | null) => void;
  allowNone?: boolean;
}) {
  const files = useFiles((s) => s.files);
  const [playing, setPlaying] = useState(false);
  const stopRef = useRef<(() => void) | null>(null);
  const runRef = useRef(0);
  useEffect(() => () => stopRef.current?.(), []);
  const current = value ? sourceName(value) : '';
  const known = !current || files.some((file) => file.name === current) || !!builtinSound(current);
  const stopListening = () => {
    runRef.current++;
    stopRef.current?.();
    stopRef.current = null;
    setPlaying(false);
  };
  const listen = () => {
    if (playing || !value) {
      stopListening();
      return;
    }
    if (!canPlay()) return;
    stopRef.current?.();
    const run = ++runRef.current;
    setPlaying(true);
    stopRef.current = audioEngine.preview(value, () => {
      if (runRef.current === run) setPlaying(false);
    });
  };
  return (
    <div className="sound-picker">
      <label className="field">
        <span className="field-label">{label}</span>
        <select
          value={current}
          onChange={(event) => {
            stopListening();
            onChange(event.target.value ? sourceFromName(event.target.value) : null);
          }}
        >
          {allowNone && <option value="">None</option>}
          {!known && <option value={current}>{current} (missing)</option>}
          {files.length > 0 && (
            <optgroup label="My sounds">
              {files.map((file) => (
                <option key={file.name} value={file.name}>
                  {file.name}
                </option>
              ))}
            </optgroup>
          )}
          {SOUND_CATEGORIES.map((category) => {
            const sounds = BUILTIN_SOUNDS.filter((sound) => sound.category === category.id);
            return sounds.length ? (
              <optgroup key={category.id} label={category.label}>
                {sounds.map((sound) => (
                  <option key={sound.name} value={sound.name}>
                    {sound.name}
                  </option>
                ))}
              </optgroup>
            ) : null;
          })}
        </select>
      </label>
      {value && <IconButton icon={playing ? 'square' : 'play'} title={playing ? 'Stop' : 'Listen'} onClick={listen} />}
    </div>
  );
}
