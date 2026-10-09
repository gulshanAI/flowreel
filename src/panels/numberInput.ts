import { clamp } from '../model/math';

/** Parses a number field's raw text; null while the text isn't a number yet (e.g. "" or "-"). */
export function parseNumberInput(raw: string, min = -Infinity, max = Infinity): number | null {
  const trimmed = raw.trim();
  if (trimmed === '' || trimmed === '-' || trimmed === '.') return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? clamp(value, min, max) : null;
}
