const EXTENSIONS: Record<string, string> = {
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/aac': 'aac',
  'audio/mpeg': 'mp3',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/wave': 'wav',
  'audio/flac': 'flac',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
};

/** The extension for a type like "audio/webm;codecs=opus" ("webm"); "audio" when unknown. */
export function extensionFor(mime: string): string {
  return EXTENSIONS[mime.split(';')[0].trim().toLowerCase()] ?? 'audio';
}

/** A name scene code accepts, made from any file name: "My Voice (take 2).WAV" → "my-voice-take-2.wav". */
export function fileNameFor(raw: string, mime = ''): string {
  const dot = raw.lastIndexOf('.');
  const hasExtension = dot > 0 && /^[A-Za-z0-9]{1,5}$/.test(raw.slice(dot + 1));
  const base =
    (hasExtension ? raw.slice(0, dot) : raw)
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '-')
      .replace(/^[-_]+|[-_]+$/g, '')
      .slice(0, 60) || (mime.startsWith('image/') ? 'image' : 'sound');
  return `${base}.${hasExtension ? raw.slice(dot + 1).toLowerCase() : extensionFor(mime)}`;
}

/** The name with another extension: "logo.jfif" → "logo.jpg" (added when the name has none). */
export function withExtension(name: string, extension: string): string {
  const dot = name.lastIndexOf('.');
  return `${dot > 0 ? name.slice(0, dot) : name}.${extension}`;
}

/** `name`, or name-2, name-3, … (before the extension), whichever isn't taken. */
export function uniqueFileName(name: string, taken: ReadonlySet<string>): string {
  if (!taken.has(name)) return name;
  const dot = name.lastIndexOf('.');
  for (let n = 2; ; n++) {
    const next = `${name.slice(0, dot)}-${n}${name.slice(dot)}`;
    if (!taken.has(next)) return next;
  }
}

/** The next recording's name: voice-1.webm, voice-2.webm, … */
export function recordingName(mime: string, taken: ReadonlySet<string>): string {
  const extension = extensionFor(mime);
  for (let n = 1; ; n++) if (!taken.has(`voice-${n}.${extension}`)) return `voice-${n}.${extension}`;
}

/** A pasted picture's name: paste-1.png, paste-2.png, … */
export function pasteName(mime: string, taken: ReadonlySet<string>): string {
  const extension = extensionFor(mime) === 'audio' ? 'png' : extensionFor(mime);
  for (let n = 1; ; n++) if (!taken.has(`paste-${n}.${extension}`)) return `paste-${n}.${extension}`;
}
