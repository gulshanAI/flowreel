import { describe, expect, it } from 'vitest';
import { FILE_NAME } from '../model/sound';
import { extensionFor, fileNameFor, pasteName, recordingName, uniqueFileName, withExtension } from './names';

describe('file names', () => {
  it('turn any name into one scene code accepts', () => {
    expect(fileNameFor('My Voice (take 2).WAV')).toBe('my-voice-take-2.wav');
    expect(fileNameFor('Café intro.mp3')).toBe('cafe-intro.mp3');
    expect(fileNameFor('___.mp3')).toBe('sound.mp3');
    expect(fileNameFor('blob', 'audio/webm;codecs=opus')).toBe('blob.webm');
    for (const raw of ['My Voice (take 2).WAV', 'Café intro.mp3', '-x-.ogg', 'a.b.c.m4a']) expect(fileNameFor(raw)).toMatch(FILE_NAME);
  });

  it('take the extension from the type when the name has none', () => {
    expect(extensionFor('audio/mp4')).toBe('m4a');
    expect(extensionFor('audio/ogg;codecs=opus')).toBe('ogg');
    expect(extensionFor('application/x-unknown')).toBe('audio');
  });

  it('add -2, -3, … before the extension when a name is taken', () => {
    expect(uniqueFileName('take.webm', new Set())).toBe('take.webm');
    expect(uniqueFileName('take.webm', new Set(['take.webm', 'take-2.webm']))).toBe('take-3.webm');
  });

  it('number recordings voice-1, voice-2, …', () => {
    expect(recordingName('audio/webm', new Set(['voice-1.webm']))).toBe('voice-2.webm');
    expect(recordingName('audio/mp4', new Set())).toBe('voice-1.m4a');
  });
});

describe('image names', () => {
  it('names images from their file names and types', () => {
    expect(fileNameFor('My Logo (final).PNG')).toBe('my-logo-final.png');
    expect(fileNameFor('', 'image/jpeg')).toBe('image.jpg');
    expect(fileNameFor('shot', 'image/svg+xml')).toBe('shot.svg');
  });

  it('swaps an extension, or adds one', () => {
    expect(withExtension(fileNameFor('Logo.JFIF', 'image/jpeg'), 'jpg')).toBe('logo.jpg');
    expect(withExtension('a.b.jpe', 'jpg')).toBe('a.b.jpg');
    expect(withExtension('shot', 'png')).toBe('shot.png');
  });

  it('names pastes paste-1, paste-2, … by type', () => {
    expect(pasteName('image/png', new Set())).toBe('paste-1.png');
    expect(pasteName('image/png', new Set(['paste-1.png']))).toBe('paste-2.png');
    expect(pasteName('image/jpeg', new Set())).toBe('paste-1.jpg');
  });
});
