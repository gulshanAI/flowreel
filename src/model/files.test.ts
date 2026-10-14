import { describe, expect, it } from 'vitest';
import { sceneToProject } from '../scene';
import { usedFileNames } from './files';

describe('usedFileNames', () => {
  it('lists the sound files and pictures a project uses, once each', () => {
    const { project } = sceneToProject(`sounds:
  - music: song.mp3
items:
  - { id: a, image: a.png, sound: pop.wav }
  - { id: b, image: a.png }
  - { id: c, image: b.gif, sound: whoosh }
`);
    expect(usedFileNames(project!)).toEqual(['song.mp3', 'pop.wav', 'a.png', 'b.gif']);
  });
});
