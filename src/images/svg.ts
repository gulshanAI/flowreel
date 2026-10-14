/** An SVG's size: its width and height (px or plain numbers), else its viewBox, else 512×512. */
export function svgSize(text: string): { width: number; height: number } {
  const tag = /<svg\b[^>]*>/i.exec(text)?.[0] ?? '';
  const attr = (name: string) => new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`, 'i').exec(tag)?.[1];
  const length = (value?: string) => {
    const match = value === undefined ? null : /^\s*([\d.]+)\s*(px)?\s*$/i.exec(value);
    const n = match ? Number(match[1]) : NaN;
    return n > 0 ? n : undefined;
  };
  let width = length(attr('width'));
  let height = length(attr('height'));
  const box = attr('viewBox')?.trim().split(/[\s,]+/).map(Number);
  const view = box && box.length === 4 && box[2] > 0 && box[3] > 0 ? { width: box[2], height: box[3] } : undefined;
  if (width && !height && view) height = (width * view.height) / view.width;
  if (height && !width && view) width = (height * view.width) / view.height;
  if (width && height) return { width, height };
  return view ?? { width: 512, height: 512 };
}
