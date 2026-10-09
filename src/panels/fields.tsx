import { useEffect, useRef, useState, type ReactNode } from 'react';
import { round2 } from '../model/math';
import { beginGesture, endGesture } from '../store/editorStore';
import { useEditor } from '../store/useEditor';
import { parseNumberInput } from './numberInput';

/** Groups every change made while an input has focus (typing, dragging a color picker) into one undo step. */
export function useEditGesture() {
  const active = useRef(false);
  const end = () => {
    if (!active.current) return;
    active.current = false;
    endGesture(useEditor);
  };
  useEffect(() => end, []);
  return {
    onFocus: () => {
      if (active.current) return;
      active.current = true;
      beginGesture(useEditor);
    },
    onBlur: end,
  };
}

interface NumberFieldProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  step?: number;
  min?: number;
  max?: number;
  suffix?: string;
  /** Apply only on blur/Enter (for values that are expensive or jarring to change per keystroke). */
  commitOnBlur?: boolean;
}

export function NumberField({ label, value, onChange, step = 1, min, max, suffix, commitOnBlur }: NumberFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const gesture = useEditGesture();
  const commit = (raw: string) => {
    const parsed = parseNumberInput(raw, min, max);
    if (parsed !== null) onChange(parsed);
  };
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <input
        type="number"
        value={draft ?? String(round2(value))}
        step={step}
        min={min}
        max={max}
        onChange={(event) => {
          setDraft(event.target.value);
          if (!commitOnBlur) commit(event.target.value);
        }}
        onFocus={gesture.onFocus}
        onBlur={(event) => {
          if (commitOnBlur) commit(event.target.value);
          setDraft(null);
          gesture.onBlur();
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
        }}
      />
      {suffix && <span className="field-suffix">{suffix}</span>}
    </label>
  );
}

interface ColorFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Adds a checkbox that switches the color to 'transparent'. */
  allowNone?: boolean;
  className?: string;
}

export function ColorField({ label, value, onChange, allowNone, className }: ColorFieldProps) {
  const isNone = value === 'transparent';
  const gesture = useEditGesture();
  return (
    <label className={`field${className ? ` ${className}` : ''}`}>
      <span className="field-label">{label}</span>
      {allowNone && (
        <input
          type="checkbox"
          checked={!isNone}
          title={isNone ? 'Enable' : 'Disable'}
          onChange={(event) => onChange(event.target.checked ? '#2c2c31' : 'transparent')}
        />
      )}
      <input
        type="color"
        value={isNone ? '#000000' : value}
        disabled={isNone}
        onChange={(event) => onChange(event.target.value)}
        {...gesture}
      />
    </label>
  );
}

interface SelectFieldProps<T extends string | number> {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}

export function SelectField<T extends string | number>({ label, value, options, onChange }: SelectFieldProps<T>) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <select
        value={String(value)}
        onChange={(event) => {
          const option = options.find((o) => String(o.value) === event.target.value);
          if (option) onChange(option.value);
        }}
      >
        {options.map((option) => (
          <option key={String(option.value)} value={String(option.value)}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Section({ title, actions, children }: { title: string; actions?: ReactNode; children?: ReactNode }) {
  return (
    <section className="section">
      <header className="section-head">
        <h4>{title}</h4>
        {actions}
      </header>
      {children && <div className="section-body">{children}</div>}
    </section>
  );
}
