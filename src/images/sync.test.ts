import { afterEach, describe, expect, it } from 'vitest';
import { sceneToProject } from '../scene';
import { sameProject } from '../scene/compare';
import { setImageSizeLookup } from '../model/imageSizes';
import { createEditorStore } from '../store/editorStore';
import { syncImageSizes } from './sync';

describe('syncImageSizes', () => {
  afterEach(() => setImageSizeLookup(() => undefined));
  // The logo has no size, so it takes its picture's shape; the caption sits below it, the logo below the title.
  const chain = `items:
  - { id: title, text: Title, at: [540, 200] }
  - { id: logo, image: logo.png, below: title }
  - { id: caption, text: Caption, below: logo }
  - { id: box, box: Box, at: [540, 1500], size: [200, 100] }
`;
  const storeFor = (text: string) => createEditorStore(sceneToProject(text).project!, text);
  const logoArrives = () => setImageSizeLookup((file) => (file === 'logo.png' ? { width: 1200, height: 300 } : undefined));

  it('gives a size-less image its picture shape, and the items placed from it the places the code gives them', () => {
    const store = storeFor(chain);
    expect(store.getState().project.items[1]).toMatchObject({ width: 600, height: 600 });
    logoArrives();
    syncImageSizes(store);
    const want = sceneToProject(chain).project!;
    const { project, sceneText } = store.getState();
    expect(sameProject(project, want)).toBe(true);
    expect(project.items[1]).toMatchObject({ width: 600, height: 150, y: want.items[1].y });
    expect(project.items[2].y).toBe(want.items[2].y);
    expect(sceneText).toBe(chain);
    expect(store.temporal.getState().pastStates).toHaveLength(0);
  });

  it('leaves the placement helpers alone when the next edit patches the code', () => {
    const store = storeFor(chain);
    logoArrives();
    syncImageSizes(store);
    const box = store.getState().project.items[3];
    store.getState().updateItem('box', { x: box.x + 50 });
    const { sceneText } = store.getState();
    expect(sceneText).toContain('below: title');
    expect(sceneText).toContain('below: logo');
    expect(sceneText).not.toMatch(/id: (logo|caption)[^\n]*at:/);
  });

  it('keeps the selection when its item is still there, and the playhead within the video', () => {
    const store = storeFor(chain);
    store.setState({ selectedId: 'caption', time: 2 });
    logoArrives();
    syncImageSizes(store);
    expect(store.getState()).toMatchObject({ selectedId: 'caption', time: 2 });
  });

  it('changes nothing when the code already resolves to the project, or is not valid', () => {
    logoArrives();
    const store = storeFor(chain);
    const before = store.getState().project;
    syncImageSizes(store);
    expect(store.getState().project).toBe(before);
    store.setState({ sceneText: 'items: [' });
    setImageSizeLookup(() => undefined);
    syncImageSizes(store);
    expect(store.getState().project).toBe(before);
  });
});
