import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import { FONT_FAMILY } from '../model/textFit';

/** Canvas text only uses a web font once it's loaded, so load every weight before drawing or measuring. */
export async function ensureFonts(): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  await Promise.all([400, 500, 600, 700].map((weight) => document.fonts.load(`${weight} 48px ${FONT_FAMILY}`)));
}
