import { useEffect, useRef, useState } from 'react';
import type { SoundSource } from '../model/types';
import { sourceKey } from '../model/sound';
import { PEAKS_PER_SECOND } from '../assets/peaks';
import { peaksFor } from '../audio/buffers';
import { useElementSize } from '../ui/useElementSize';

/** A clip's waveform, from `trim` for `length` seconds, repeating every `every` seconds for looping music. */
export function Waveform({ source, trim, length, every }: { source: SoundSource; trim: number; length: number; every: number | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { width, height } = useElementSize(ref);
  const [peaks, setPeaks] = useState<number[]>([]);
  const key = sourceKey(source);
  useEffect(() => {
    let live = true;
    peaksFor(source).then((list) => live && setPeaks(list), () => undefined);
    return () => {
      live = false;
    };
  }, [key]);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !width || !height) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const g = canvas.getContext('2d')!;
    g.scale(ratio, ratio);
    g.clearRect(0, 0, width, height);
    g.fillStyle = 'rgba(255, 255, 255, 0.45)';
    for (let x = 0; x < width; x++) {
      let t = (x / width) * length;
      if (every) t %= every;
      const peak = peaks[Math.floor((trim + t) * PEAKS_PER_SECOND)] ?? 0;
      const h = Math.max(1, peak * height);
      g.fillRect(x, (height - h) / 2, 1, h);
    }
  }, [peaks, width, height, trim, length, every]);
  return <canvas ref={ref} className="tl-wave" />;
}
