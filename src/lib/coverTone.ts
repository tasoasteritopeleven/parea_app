export type CoverTone = 'light' | 'dark';

/** Rec. 709 luma 0–1. Light covers need dark type; dark covers need white type. */
export function lumaToCoverTone(luma: number): CoverTone {
  return luma > 0.58 ? 'light' : 'dark';
}

function pixelLuma(data: ArrayLike<number>, i: number): number | null {
  const a = data[i + 3] / 255;
  if (a < 0.08) return null;
  const r = data[i] / 255;
  const g = data[i + 1] / 255;
  const b = data[i + 2] / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Average relative luminance of packed RGBA pixels (0–255 per channel).
 * When width/height are given, the left content column must also be light
 * before we pick dark type — a bright sky on the right must not hide white
 * text on a dark street.
 */
export function toneFromRgba(
  data: ArrayLike<number>,
  width?: number,
  height?: number,
): CoverTone {
  if (data.length < 4) return 'dark';
  const cols = width && width > 0 ? width : 0;
  let sumAll = 0;
  let nAll = 0;
  let sumLeft = 0;
  let nLeft = 0;
  const pixels = Math.floor(data.length / 4);
  for (let p = 0; p < pixels; p++) {
    const luma = pixelLuma(data, p * 4);
    if (luma == null) continue;
    sumAll += luma;
    nAll += 1;
    if (cols > 0 && p % cols < cols * 0.6) {
      sumLeft += luma;
      nLeft += 1;
    }
  }
  if (nAll === 0) return 'dark';
  const overall = lumaToCoverTone(sumAll / nAll);
  if (nLeft === 0) return overall;
  const left = lumaToCoverTone(sumLeft / nLeft);
  return left === 'dark' || overall === 'dark' ? 'dark' : 'light';
}
