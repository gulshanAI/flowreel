import { afterEach, describe, expect, it } from 'vitest';
import { sceneToProject } from '../scene';
import { setImageSizeLookup } from '../model/imageSizes';
import { sizedImages } from './sync';

describe('sizedImages', () => {
  afterEach(() => setImageSizeLookup(() => undefined));
  const text = 'items:\n  - { id: a, image: a.png, at: [500, 500] }\n  - { id: b, image: b.png, at: [500, 500], size: [100, 100] }\n';

  it('gives images without a written size their picture shape once the picture is known, keeping their centre', () => {
    const project = sceneToProject(text).project!;
    expect(project.items[0]).toMatchObject({ width: 600, height: 600 });
    setImageSizeLookup((file) => (file === 'a.png' || file === 'b.png' ? { width: 1200, height: 600 } : undefined));
    const next = sizedImages(project, text)!;
    expect(next.items[0]).toMatchObject({ width: 600, height: 300, x: 200, y: 350 });
    expect(next.items[1]).toBe(project.items[1]);
  });

  it('changes nothing when every image already has its size', () => {
    setImageSizeLookup(() => ({ width: 1200, height: 600 }));
    const project = sceneToProject(text).project!;
    expect(sizedImages(project, text)).toBeNull();
  });
});
