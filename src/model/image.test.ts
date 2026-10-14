import { describe, expect, it } from 'vitest';
import { createItem } from './createItem';
import { defaultImageSize, imageMimeFor, imageRadius, isImageFileName, isImageMime, usedImages } from './image';
import { knownImageSize, setImageSizeLookup } from './imageSizes';
import { moveColorKeys } from '../engine/move';
import { isProject } from '../store/persistence';
import { defaultProject } from './defaults';

const base = { center: { x: 500, y: 500 }, time: 0, projectDuration: 10, existing: [] };

describe('image helpers', () => {
  it('knows image file names and types', () => {
    expect(isImageFileName('logo.png')).toBe(true);
    expect(isImageFileName('Photo.JPG')).toBe(true);
    expect(isImageFileName('voice.webm')).toBe(false);
    expect(isImageMime('image/svg+xml')).toBe(true);
    expect(isImageMime('image/heic')).toBe(false);
    expect(imageMimeFor('a.jpeg')).toBe('image/jpeg');
    expect(imageMimeFor('a.SVG')).toBe('image/svg+xml');
    expect(imageMimeFor('a.mp3')).toBe('');
  });

  it('fits a new image in 600×600 at its own shape', () => {
    expect(defaultImageSize({ width: 1920, height: 1080 })).toEqual([600, 337.5]);
    expect(defaultImageSize({ width: 64, height: 128 })).toEqual([300, 600]);
    expect(defaultImageSize(undefined)).toEqual([600, 600]);
  });

  it('creates an image item: transparent, no border, its own shape, a fade', () => {
    const item = createItem('image', { ...base, imageFile: 'shot.png', imageSize: { width: 1200, height: 600 } });
    expect(item.id).toBe('image1');
    expect(item.image).toEqual({ file: 'shot.png', fit: 'cover', shape: 'rect' });
    expect([item.width, item.height]).toEqual([600, 300]);
    expect([item.x, item.y]).toEqual([200, 350]);
    expect(item.style).toEqual({ fill: 'transparent', stroke: '#2c2c31', strokeWidth: 0, cornerRadius: 0 });
    expect(item.animIn.type).toBe('fade');
  });

  it('rounds a circle by half its side, and keeps corners within the frame', () => {
    const item = createItem('image', { ...base, imageFile: 'a.png' });
    expect(imageRadius({ ...item, width: 200, height: 200, image: { ...item.image!, shape: 'circle' } })).toBe(100);
    expect(imageRadius({ ...item, width: 200, height: 40, style: { ...item.style, cornerRadius: 50 } })).toBe(20);
  });

  it('lists the pictures a project uses, once each', () => {
    const a = createItem('image', { ...base, imageFile: 'a.png' });
    const b = { ...createItem('image', { ...base, imageFile: 'a.png' }), id: 'image2' };
    const c = { ...createItem('image', { ...base, imageFile: 'b.gif' }), id: 'image3' };
    expect(usedImages({ items: [a, b, c, createItem('rect', base)] })).toEqual(['a.png', 'b.gif']);
  });

  it('lets moves change an image fill and border', () => {
    expect(moveColorKeys('image')).toEqual(['fill', 'border']);
  });

  it('keeps a saved project with images, and refuses an image without its picture', () => {
    const item = createItem('image', { ...base, imageFile: 'a.png' });
    expect(isProject({ ...defaultProject(), items: [item] })).toBe(true);
    expect(isProject({ ...defaultProject(), items: [{ ...item, image: undefined }] })).toBe(false);
    expect(isProject({ ...defaultProject(), items: [{ ...item, image: { ...item.image, fit: 'stretch' } }] })).toBe(false);
  });

  it('looks picture sizes up through the lookup that is set', () => {
    expect(knownImageSize('a.png')).toBeUndefined();
    setImageSizeLookup((file) => (file === 'a.png' ? { width: 10, height: 20 } : undefined));
    expect(knownImageSize('a.png')).toEqual({ width: 10, height: 20 });
    setImageSizeLookup(() => undefined);
  });
});
