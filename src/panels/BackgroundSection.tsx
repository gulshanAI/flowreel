import type { Pattern, PatternDirection, PatternFade, PatternMotion, PatternType } from '../model/types';
import {
  newPattern,
  PATTERN_LIMITS,
  PATTERN_TYPES,
  usesAngle,
  usesDirection,
  usesEvery,
  usesMajor,
  usesSpeed,
  usesStrength,
  withMotion,
  withType,
} from '../model/pattern';
import { useEditor } from '../store/useEditor';
import { themeOf } from '../model/theme';
import { ColorField, NumberField, Section, SelectField } from './fields';
import { PatternTile } from './PatternTile';

const PATTERN_LABELS: Record<PatternType, string> = {
  grid: 'Grid',
  dots: 'Dots',
  lines: 'Lines',
  plus: 'Plus',
  isometric: 'Isometric',
  hexagons: 'Hexagons',
  rings: 'Rings',
};

const FADE_OPTIONS: { value: PatternFade; label: string }[] = [
  { value: 'none', label: 'No fade' },
  { value: 'center', label: 'Keep the centre' },
  { value: 'top', label: 'Keep the top' },
  { value: 'bottom', label: 'Keep the bottom' },
];

const MOTION_OPTIONS: { value: PatternMotion; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'drift', label: 'Drift' },
  { value: 'breathe', label: 'Breathe' },
  { value: 'wave', label: 'Wave' },
  { value: 'sweep', label: 'Sweep' },
];

const DIRECTION_OPTIONS: { value: PatternDirection; label: string }[] = [
  { value: 'up', label: 'Up' },
  { value: 'down', label: 'Down' },
  { value: 'left', label: 'Left' },
  { value: 'right', label: 'Right' },
  { value: 'up-left', label: 'Up left' },
  { value: 'up-right', label: 'Up right' },
  { value: 'down-left', label: 'Down left' },
  { value: 'down-right', label: 'Down right' },
];

/** The canvas colour and its pattern: shown in Properties when nothing is selected. */
export function BackgroundSection() {
  const project = useEditor((s) => s.project);
  const { updateProject } = useEditor.getState();
  const pattern = project.pattern;
  const setPattern = (patch: Partial<Pattern>) => {
    if (pattern) updateProject({ pattern: { ...pattern, ...patch } });
  };
  // A new type brings its own look; the colour, fade and motion carry over. The current type keeps its settings.
  const chooseType = (type: PatternType | null) => {
    if ((pattern?.type ?? null) === type) return;
    updateProject({ pattern: type ? (pattern ? withType(pattern, type) : { ...newPattern(type), color: themeOf(project).patternColor }) : undefined });
  };
  return (
    <Section title="Background">
      <ColorField label="Canvas" value={project.background} onChange={(background) => updateProject({ background })} />
      <div className="pattern-tiles" role="group" aria-label="Pattern">
        {[null, ...PATTERN_TYPES].map((type) => (
          <PatternTile
            key={type ?? 'none'}
            type={type}
            label={type ? PATTERN_LABELS[type] : 'None'}
            background={project.background}
            color={pattern?.color ?? themeOf(project).patternColor}
            selected={(pattern?.type ?? null) === type}
            onSelect={() => chooseType(type)}
          />
        ))}
      </div>
      {pattern && (
        <>
          <div className="grid2">
            <ColorField label="Colour" value={pattern.color} onChange={(color) => setPattern({ color })} />
            <NumberField label="Opacity" value={pattern.opacity * 100} min={0} max={100} suffix="%" onChange={(percent) => setPattern({ opacity: percent / 100 })} />
            <NumberField label="Spacing" value={pattern.spacing} min={PATTERN_LIMITS.spacing[0]} max={PATTERN_LIMITS.spacing[1]} suffix="px" commitOnBlur onChange={(spacing) => setPattern({ spacing })} />
            <NumberField label="Size" value={pattern.size} min={PATTERN_LIMITS.size[0]} max={PATTERN_LIMITS.size[1]} step={0.5} onChange={(size) => setPattern({ size })} />
            {usesAngle(pattern) && <NumberField label="Angle" value={pattern.angle} min={0} max={180} step={5} suffix="°" onChange={(angle) => setPattern({ angle })} />}
            {usesMajor(pattern) && <NumberField label="Major" value={pattern.major} min={0} max={PATTERN_LIMITS.major[1]} onChange={(major) => setPattern({ major: Math.round(major) })} />}
          </div>
          <SelectField label="Fade" value={pattern.fade} options={FADE_OPTIONS} onChange={(fade) => setPattern({ fade })} />
          <SelectField label="Motion" value={pattern.motion} options={MOTION_OPTIONS} onChange={(motion) => updateProject({ pattern: withMotion(pattern, motion) })} />
          {pattern.motion !== 'none' && (
            <div className="grid2">
              {usesDirection(pattern) && <SelectField label="Direction" value={pattern.direction} options={DIRECTION_OPTIONS} onChange={(direction) => setPattern({ direction })} />}
              {usesSpeed(pattern) && <NumberField label="Speed" value={pattern.speed} min={PATTERN_LIMITS.speed[0]} max={PATTERN_LIMITS.speed[1]} suffix="px/s" commitOnBlur onChange={(speed) => setPattern({ speed })} />}
              {usesEvery(pattern) && <NumberField label="Every" value={pattern.every} min={PATTERN_LIMITS.every[0]} max={PATTERN_LIMITS.every[1]} step={0.5} suffix="s" commitOnBlur onChange={(every) => setPattern({ every })} />}
              {usesStrength(pattern) && <NumberField label="Strength" value={pattern.strength} min={0.1} max={5} step={0.1} onChange={(strength) => setPattern({ strength })} />}
            </div>
          )}
          <p className="hint">{usesMajor(pattern) && 'Major = a brighter line every N cells (0 = none). '}Keep patterns faint so items stand out.</p>
        </>
      )}
    </Section>
  );
}
