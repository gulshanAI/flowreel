import type { Item, ItemSound, ItemSoundMoment } from '../model/types';
import { NumberField, Section } from './fields';
import { SoundPicker } from './SoundPicker';

const MOMENTS: { moment: ItemSoundMoment; label: string }[] = [
  { moment: 'in', label: 'Appears' },
  { moment: 'out', label: 'Leaves' },
  { moment: 'loop', label: 'Each loop' },
];

/** Sounds when the item appears, when it leaves and (with a loop) on each loop cycle. */
export function SoundSection({ item, update }: { item: Item; update: (patch: Partial<Item>) => void }) {
  const set = (moment: ItemSoundMoment, sound: ItemSound | undefined) => {
    const sounds = { ...item.sounds };
    if (sound) sounds[moment] = sound;
    else delete sounds[moment];
    update({ sounds: Object.keys(sounds).length ? sounds : undefined });
  };
  return (
    <Section title="Sound">
      {MOMENTS.filter(({ moment }) => moment !== 'loop' || (item.loop && !item.link)).map(({ moment, label }) => {
        const sound = item.sounds?.[moment];
        return (
          <div key={moment} className="sound-moment">
            <SoundPicker label={label} allowNone value={sound?.source ?? null} onChange={(source) => set(moment, source ? { source, volume: sound?.volume ?? 1 } : undefined)} />
            {sound && (
              <NumberField label="Volume" value={Math.round(sound.volume * 100)} min={0} max={200} suffix="%" onChange={(value) => set(moment, { ...sound, volume: value / 100 })} />
            )}
          </div>
        );
      })}
    </Section>
  );
}
