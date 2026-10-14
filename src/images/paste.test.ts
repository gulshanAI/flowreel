import { describe, expect, it } from 'vitest';
import { isEditable, pastedImages } from './paste';

const file = (name: string, type: string) => new File(['x'], name, { type });

describe('pasting pictures', () => {
  it('takes pasted pictures when the paste lands outside a text field', () => {
    const files = [file('image.png', 'image/png'), file('notes.txt', 'text/plain')];
    expect(pastedImages(files, { tagName: 'BODY', closest: () => null }).map((f) => f.name)).toEqual(['image.png']);
  });

  it('leaves pastes into the code editor, inputs and editable text alone', () => {
    expect(isEditable({ tagName: 'TEXTAREA' })).toBe(true);
    expect(isEditable({ tagName: 'INPUT' })).toBe(true);
    expect(isEditable({ isContentEditable: true })).toBe(true);
    expect(isEditable({ tagName: 'SPAN', closest: (s: string) => (s.includes('.cm-editor') ? {} : null) })).toBe(true);
    expect(pastedImages([file('image.png', 'image/png')], { tagName: 'TEXTAREA' })).toEqual([]);
    expect(isEditable(null)).toBe(false);
  });

  it('adds nothing for a paste without pictures', () => {
    expect(pastedImages([], { tagName: 'BODY' })).toEqual([]);
  });
});
