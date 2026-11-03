import { afterEach, describe, expect, it, vi } from 'vitest';
import { ensureFonts } from './fonts';

describe('ensureFonts', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('loads weights 400 to 800 of Inter, Plus Jakarta Sans and JetBrains Mono', async () => {
    const load = vi.fn().mockResolvedValue([]);
    vi.stubGlobal('document', { fonts: { load } });
    await ensureFonts();
    const asked = load.mock.calls.map((c) => c[0]);
    expect(asked).toHaveLength(15);
    for (const family of ['Inter', 'Plus Jakarta Sans', 'JetBrains Mono']) {
      for (const weight of [400, 500, 600, 700, 800]) expect(asked).toContain(`${weight} 48px ${family}`);
    }
  });
});
