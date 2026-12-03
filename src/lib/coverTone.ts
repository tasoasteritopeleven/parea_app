export type CoverTone = 'light' | 'dark';

/** Rec. 709 luma 0–1. Light covers need dark type; dark covers need white type. */
export function lumaToCoverTone(luma: number): CoverTone {
  return luma > 0.58 ? 'light' : 'dark';
}

/** Average relative luminance of packed RGBA pixels (0–255 per channel). */
export function toneFromRgba(data: ArrayLike<number>): CoverTone {
  if (data.length < 4) return 'dark';
  let sum = 0;
  let n = 0;
  for (let i = 0; i + 3 < data.length; i += 4) {
    const a = data[i + 3] / 255;
    if (a < 0.08) continue;
    const r = data[i] / 255;
    const g = data[i + 1] / 255;
    const b = data[i + 2] / 255;
    sum += 0.2126 * r + 0.7152 * g + 0.0722 * b;
    n += 1;
  }
  if (n === 0) return 'dark';
  return lumaToCoverTone(sum / n);
}
