import type { Project, SoundKind } from '../model/types';

/** What the export dialog says about sound: "Voice, music and 12 effects", "2 voice clips and 1 effect", "No sound". */
export function soundSummary(project: Project): string {
  const clips = project.sounds ?? [];
  const count = (kind: SoundKind) => clips.filter((clip) => clip.kind === kind).length;
  const voices = count('voice');
  const music = count('music');
  const effects = count('effect') + project.items.reduce((sum, item) => sum + Object.values(item.sounds ?? {}).filter(Boolean).length, 0);
  const parts = [
    voices === 1 ? 'voice' : voices > 1 ? `${voices} voice clips` : '',
    music === 1 ? 'music' : music > 1 ? `${music} music clips` : '',
    effects === 1 ? '1 effect' : effects > 1 ? `${effects} effects` : '',
  ].filter(Boolean);
  if (!parts.length) return 'No sound';
  const text = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
  return text[0].toUpperCase() + text.slice(1);
}
