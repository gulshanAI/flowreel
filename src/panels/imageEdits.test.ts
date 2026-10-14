import { describe, expect, it } from 'vitest';
import { createItem } from '../model/createItem';
import { withImage } from './imageEdits';

const image = () => ({ ...createItem('image', { center: { x: 300, y: 300 }, time: 0, projectDuration: 10, existing: [], imageFile: 'a.png' }), width: 400, height: 200, x: 100, y: 200 });

describe('withImage', () => {
  it('changes the picture props', () => {
    expect(withImage(image(), { fit: 'contain' }).image).toEqual({ file: 'a.png', fit: 'contain', shape: 'rect' });
  });

  it('drops zoom and pan when they are turned off', () => {
    const item = { ...image(), image: { file: 'a.png', fit: 'cover' as const, shape: 'rect' as const, zoom: { direction: 'in' as const, amount: 0.2 }, pan: 'up' as const } };
    const patch = withImage(item, { zoom: undefined, pan: undefined });
    expect(patch.image).toEqual({ file: 'a.png', fit: 'cover', shape: 'rect' });
    expect('zoom' in patch.image!).toBe(false);
  });

  it('squares the frame about its centre when it becomes a circle', () => {
    expect(withImage(image(), { shape: 'circle' })).toMatchObject({ width: 200, height: 200, x: 200, y: 200 });
  });
});
