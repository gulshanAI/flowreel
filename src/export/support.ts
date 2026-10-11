/** Why this page can't export video, or undefined when it can. */
export function exportProblem(env: { secure: boolean; encoder: boolean }): string | undefined {
  if (!env.secure) {
    return 'Video export needs the editor on a secure https:// address: browsers only allow video encoding there.';
  }
  if (!env.encoder) return 'This browser can’t encode MP4 (H.264) video. Please use Chrome, Edge or Safari.';
  return undefined;
}
