import type { Item } from '../model/types';
import { useEditor } from '../store/useEditor';
import { IconButton } from '../ui/IconButton';
import { Section, SelectField } from './fields';
import { changeSummary, placeId, withoutChange } from './stepEdits';

const NONE = '';

/** For an item: which step it appears and leaves at, and the steps that change it. */
export function StepsSection({ item }: { item: Item }) {
  const steps = useEditor((s) => s.project.steps);
  const { setSteps } = useEditor.getState();
  if (!steps?.length) return null;
  const label = (i: number) => `Step ${i + 1}${steps[i].say ? ` · ${steps[i].say}` : ''}`;
  const addIndex = steps.findIndex((s) => s.add.includes(item.id));
  const removeIndex = steps.findIndex((s) => s.remove.includes(item.id));
  const appearOptions = [{ value: NONE, label: 'Not in steps' }, ...steps.map((s, i) => ({ value: s.id, label: label(i) }))];
  const leaveOptions = [
    { value: NONE, label: 'Stays to the end' },
    ...steps.flatMap((s, i) => (i > addIndex ? [{ value: s.id, label: label(i) }] : [])),
  ];
  const changed = steps.flatMap((s, i) => (s.move[item.id] ? [{ step: s, number: i + 1 }] : []));
  return (
    <Section title="Steps">
      <SelectField
        label="Appears at"
        value={addIndex >= 0 ? steps[addIndex].id : NONE}
        options={appearOptions}
        onChange={(id) => setSteps(placeId(steps, 'add', item.id, id || null))}
      />
      {addIndex >= 0 && (
        <SelectField
          label="Leaves at"
          value={removeIndex > addIndex ? steps[removeIndex].id : NONE}
          options={leaveOptions}
          onChange={(id) => setSteps(placeId(steps, 'remove', item.id, id || null))}
        />
      )}
      {changed.map(({ step, number }) => (
        <div key={step.id} className="step-row">
          <span>
            Step {number}: {changeSummary(step.move[item.id])}
          </span>
          <IconButton icon="x" title="Remove this change" onClick={() => setSteps(steps.map((s) => (s.id === step.id ? withoutChange(s, item.id) : s)))} />
        </div>
      ))}
      <p className="hint">Steps time this item. Drag it on the canvas in a later step to move it there.</p>
    </Section>
  );
}
