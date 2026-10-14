import { describe, expect, it } from 'vitest';
import { missingFileWarnings } from './missing';

describe('files not on this device', () => {
  const text = 'sounds:\n  - voice: take.webm\n  - sound: ding\nitems:\n  - box: a\n    sound: bye.mp3\n';

  it('are warned about where they are named', () => {
    const warnings = missingFileWarnings(text, (name) => name === 'bye.mp3');
    expect(warnings).toHaveLength(1);
    expect(warnings[0].line).toBe(2);
    expect(warnings[0].message).toContain("take.webm isn't on this device");
  });

  it('give no warnings when every file is here, or the code has problems', () => {
    expect(missingFileWarnings(text, () => true)).toEqual([]);
    expect(missingFileWarnings('sounds: [', () => false)).toEqual([]);
  });

  it('warns about pictures that are not on this device', () => {
    const warnings = missingFileWarnings('items:\n  - { image: a.png }\n  - { image: b.png }\n', (name) => name === 'b.png');
    expect(warnings.map((w) => w.message)).toEqual(["a.png isn't on this device: add it to My images or open the .flowreel project file"]);
  });
});
