import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { defaultProject } from '../model/defaults';
import { createItem } from '../model/createItem';
import { newClip } from '../model/sound';
import { MAX_FILE_BYTES } from '../model/sound';
import { MAX_PROJECT_BYTES, packProject, renamedScene, renameFiles, unpackProject } from './projectFile';

const bytes = (text: string) => strToU8(text);

/** True when `needle` appears as a contiguous run of bytes in `haystack`. */
function containsBytes(haystack: Uint8Array, needle: Uint8Array): boolean {
  for (let i = 0; i + needle.length <= haystack.length; i++) {
    let j = 0;
    while (j < needle.length && haystack[i + j] === needle[j]) j++;
    if (j === needle.length) return true;
  }
  return false;
}

describe('project files', () => {
  it('carry the scene code and the project\'s own sound files', () => {
    const packed = packProject('name: Demo\n', [{ name: 'take.webm', mime: 'audio/webm', bytes: bytes('RIFF-take') }]);
    const { sceneText, files } = unpackProject(packed);
    expect(sceneText).toBe('name: Demo\n');
    expect(files).toEqual([{ name: 'take.webm', mime: 'audio/webm', bytes: bytes('RIFF-take') }]);
  });

  it('store sound files without compressing them', () => {
    const packed = packProject('', [{ name: 'take.webm', mime: 'audio/webm', bytes: bytes('UNCOMPRESSED-AUDIO-BYTES') }]);
    expect(containsBytes(packed, bytes('UNCOMPRESSED-AUDIO-BYTES'))).toBe(true);
  });

  it('refuse anything that isn\'t a Flowreel project file', () => {
    expect(() => unpackProject(bytes('not a zip'))).toThrow("isn't a Flowreel project file");
    expect(() => unpackProject(zipSync({ 'scene.yaml': bytes('') }))).toThrow("isn't a Flowreel project file");
    expect(() => unpackProject(zipSync({ 'flowreel.json': bytes('{"version":2}'), 'scene.yaml': bytes('') }))).toThrow('newer Flowreel');
  });

  it('call odd manifests damaged, never crash', () => {
    const withManifest = (manifest: string) => zipSync({ 'flowreel.json': bytes(manifest), 'scene.yaml': bytes('') });
    for (const manifest of ['null', '[]', '"x"', '{}', '{"version":"1"}', '{bad']) {
      expect(() => unpackProject(withManifest(manifest))).toThrow('damaged');
    }
    expect(() => unpackProject(withManifest('{"version":2}'))).toThrow('newer Flowreel');
    expect(unpackProject(withManifest('{"version":1,"files":[null,5,{"name":3}]}')).files).toEqual([]);
  });

  it('skip listed files that are missing or have names scene code would refuse', () => {
    const zip = zipSync({
      'flowreel.json': bytes(JSON.stringify({ version: 1, files: [{ name: 'ok.mp3', mime: 'audio/mpeg' }, { name: 'Bad Name.mp3', mime: 'audio/mpeg' }, { name: 'gone.mp3', mime: 'audio/mpeg' }] })),
      'scene.yaml': bytes(''),
      'files/ok.mp3': bytes('a'),
      'files/Bad Name.mp3': bytes('b'),
    });
    expect(unpackProject(zip).files.map((file) => file.name)).toEqual(['ok.mp3']);
  });

  it('rename the project\'s file sounds when opening renamed them', () => {
    const item = { ...createItem('rect', { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [] }), sounds: { in: { source: { file: 'take.webm' }, volume: 1 } } };
    const project = { ...defaultProject(), items: [item], sounds: [newClip('voice1', 'voice', { file: 'take.webm' }), newClip('sound1', 'effect', { builtin: 'ding' })] };
    const renamed = renameFiles(project, new Map([['take.webm', 'take-2.webm']]));
    expect(renamed.sounds!.map((clip) => clip.source)).toEqual([{ file: 'take-2.webm' }, { builtin: 'ding' }]);
    expect(renamed.items[0].sounds!.in!.source).toEqual({ file: 'take-2.webm' });
  });

  it('only reads the entries it uses', () => {
    const zip = zipSync({
      'flowreel.json': bytes(JSON.stringify({ version: 1, files: [{ name: 'a.webm', mime: '' }] })),
      'scene.yaml': bytes('x'),
      'files/a.webm': [bytes('A'), { level: 0 }],
      'files/../evil.sh': bytes('boom'),
      'other/readme.txt': bytes('hi'),
    });
    expect(unpackProject(zip).files.map((file) => file.name)).toEqual(['a.webm']);
  });

  it('refuses a sound file bigger than 50 MB without inflating it', () => {
    const zip = zipSync({
      'flowreel.json': bytes(JSON.stringify({ version: 1, files: [{ name: 'big.wav', mime: '' }] })),
      'scene.yaml': bytes('x'),
      'files/big.wav': new Uint8Array(MAX_FILE_BYTES + 1),
    });
    expect(() => unpackProject(zip)).toThrow('This project file is too large');
  });

  it('refuses bytes over the total cap before reading them', () => {
    expect(() => unpackProject({ length: MAX_PROJECT_BYTES + 1 } as Uint8Array)).toThrow('This project file is too large');
  });
});

import { sceneToProject } from '../scene';

describe('pictures in project files', () => {
  it('renames pictures whose names were taken', () => {
    const project = sceneToProject('items:\n  - { id: a, image: a.png }\n  - { id: b, image: c.png }\n').project!;
    const renamed = renameFiles(project, new Map([['a.png', 'a-2.png']]));
    expect(renamed.items.map((item) => item.image?.file)).toEqual(['a-2.png', 'c.png']);
  });

  it('packs and unpacks a picture like a sound', () => {
    const bytes = new Uint8Array([137, 80, 78, 71]);
    const { files } = unpackProject(packProject('items: []\n', [{ name: 'a.png', mime: 'image/png', bytes }]));
    expect(files).toEqual([{ name: 'a.png', mime: 'image/png', bytes }]);
  });
});

describe('opening a project file whose pictures were renamed', () => {
  const text = 'items:\n  - { id: a, image: logo.png, at: [500, 500] }\n  - { id: b, box: B, below: a }\n';
  // This device has its own logo.png (tall); the file's logo.png (wide) came in as logo-2.png.
  const sizes = (file: string) => (file === 'logo.png' ? { width: 300, height: 1200 } : file === 'logo-2.png' ? { width: 1200, height: 300 } : undefined);

  it('names the picture as it now is, and shapes the image by the picture that came in the file', () => {
    const next = renamedScene(text, new Map([['logo.png', 'logo-2.png']]), sizes);
    expect(next).toContain('image: logo-2.png');
    expect(next).not.toContain('size:');
    expect(next).toContain('below: a');
    expect(sceneToProject(next, undefined, sizes).project!.items[0]).toMatchObject({ width: 600, height: 150 });
  });

  it('leaves the code as it is when nothing was renamed, or the code is not valid', () => {
    expect(renamedScene(text, new Map(), sizes)).toBe(text);
    expect(renamedScene('items: [', new Map([['logo.png', 'logo-2.png']]), sizes)).toBe('items: [');
  });
});
