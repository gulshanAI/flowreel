import { describe, expect, it } from 'vitest';
import root from '../THIRD_PARTY_NOTICES.md?raw';
import served from '../public/THIRD_PARTY_NOTICES.md?raw';

describe('third-party notices', () => {
  it('the copy the site serves is identical to the one at the repo root', () => {
    expect(served).toBe(root);
  });

  it('name the AAC encoder and its LGPL licence', () => {
    expect(root).toContain('@mediabunny/aac-encoder');
    expect(root).toContain('LGPL-2.1-or-later');
    expect(root).toContain('--enable-encoder=aac');
    expect(root).toContain('public/sounds/LICENSES.md');
  });

  it('name the bundled fonts and their licence', () => {
    for (const name of ['Inter', 'Plus Jakarta Sans', 'JetBrains Mono', 'SIL Open Font License']) expect(root).toContain(name);
  });
});
