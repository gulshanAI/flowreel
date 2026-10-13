import type { Step } from '../model/types';
import { defaultCaptions, EASING_LABELS, EASINGS, MIN_MOVE_LENGTH, MIN_STEP_HOLD } from '../model/defaults';
import { useEditor } from '../store/useEditor';
import { IconButton } from '../ui/IconButton';
import { ColorField, NumberField, Section, SelectField, useEditGesture } from './fields';
import { changeSummary, pinnedTime, startOf, withoutChange, withoutTime } from './stepEdits';

const EASING_OPTIONS = EASINGS.map((value) => ({ value, label: EASING_LABELS[value] }));

export function StepProperties({ step }: { step: Step }) {
  const project = useEditor((s) => s.project);
  const { updateStep, setSteps, removeStep, moveStep } = useEditor.getState();
  const gesture = useEditGesture();
  const steps = project.steps ?? [];
  const index = steps.findIndex((s) => s.id === step.id);
  const nameOf = (id: string) => project.items.find((i) => i.id === id)?.name ?? id;
  const replace = (next: Step) => setSteps(steps.map((s) => (s.id === step.id ? next : s)));
  const changes = Object.keys(step.move);

  const idRows = (title: string, list: 'add' | 'remove') =>
    step[list].length > 0 && (
      <Section title={title}>
        {step[list].map((id) => (
          <div key={id} className="step-row">
            <span>{nameOf(id)}</span>
            <IconButton icon="x" title="Remove from this list" onClick={() => updateStep(step.id, { [list]: step[list].filter((x) => x !== id) })} />
          </div>
        ))}
      </Section>
    );

  return (
    <>
      <div className="props-head">
        <strong>Step {index + 1}</strong>
      </div>
      <Section title="Step">
        <label className="field">
          <span className="field-label">Caption</span>
          <input
            className="field-text"
            value={step.say}
            placeholder="none"
            aria-label="Caption"
            onChange={(e) => updateStep(step.id, { say: e.target.value })}
            {...gesture}
          />
        </label>
        <div className="grid2">
          <NumberField label="Hold" value={step.hold} min={MIN_STEP_HOLD} step={0.1} suffix="s" onChange={(hold) => updateStep(step.id, { hold })} />
          <NumberField label="Transition" value={step.transition} min={MIN_MOVE_LENGTH} step={0.1} suffix="s" onChange={(transition) => updateStep(step.id, { transition })} />
        </div>
        <SelectField label="Easing" value={step.easing} options={EASING_OPTIONS} onChange={(easing) => updateStep(step.id, { easing })} />
        <label className="toggle-row">
          <input
            type="checkbox"
            checked={step.time !== undefined}
            onChange={(e) => (e.target.checked ? updateStep(step.id, { time: startOf(steps, project.duration, step.id) }) : replace(withoutTime(step)))}
          />
          Pin start time
        </label>
        {step.time !== undefined && <NumberField label="Start" value={step.time} min={0} step={0.1} suffix="s" onChange={(t) => updateStep(step.id, { time: pinnedTime(steps, project.duration, step.id, t) })} />}
      </Section>
      {idRows('Adds', 'add')}
      {idRows('Removes', 'remove')}
      {changes.length > 0 && (
        <Section title="Changes">
          {changes.map((id) => (
            <div key={id} className="step-row">
              <span>
                {nameOf(id)} → {changeSummary(step.move[id])}
              </span>
              <IconButton icon="x" title="Remove this change" onClick={() => replace(withoutChange(step, id))} />
            </div>
          ))}
        </Section>
      )}
      <Section title="Order">
        <div className="step-buttons">
          <button type="button" className="link-btn" disabled={index <= 0} onClick={() => moveStep(step.id, 'earlier')}>
            Move earlier
          </button>
          <button type="button" className="link-btn" disabled={index >= steps.length - 1} onClick={() => moveStep(step.id, 'later')}>
            Move later
          </button>
          <button type="button" className="link-btn" onClick={() => removeStep(step.id)}>
            Delete step
          </button>
        </div>
        <p className="hint">Drag items on the canvas while the playhead is in this step to record where they go.</p>
      </Section>
    </>
  );
}

/** The caption style, shown with nothing selected once the project has steps. */
export function CaptionStyleSection() {
  const project = useEditor((s) => s.project);
  const { updateProject } = useEditor.getState();
  if (!project.steps?.length) return null;
  const captions = project.captions ?? defaultCaptions(project);
  const set = (patch: Partial<typeof captions>) => updateProject({ captions: { ...captions, ...patch } });
  return (
    <Section title="Captions">
      <div className="grid2">
        <NumberField label="Position Y" value={captions.at[1]} onChange={(y) => set({ at: [captions.at[0], y] })} />
        <NumberField label="Size" value={captions.fontSize} min={8} max={400} onChange={(fontSize) => set({ fontSize })} />
        <ColorField label="Color" value={captions.color} onChange={(color) => set({ color })} />
      </div>
      <label className="toggle-row">
        <input type="checkbox" checked={captions.pill} onChange={(e) => set({ pill: e.target.checked })} />
        Pill
      </label>
    </Section>
  );
}
