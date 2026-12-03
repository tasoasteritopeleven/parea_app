import { describe, expect, it } from 'vitest';
import { lumaToCoverTone, toneFromRgba } from './coverTone';

describe('coverTone', () => {
  it('classifies dark photos for white type and light photos for dark type', () => {
    expect(lumaToCoverTone(0.12)).toBe('dark');
    expect(lumaToCoverTone(0.82)).toBe('light');
  });

  it('reads packed RGBA samples', () => {
    const black = new Uint8ClampedArray([0, 0, 0, 255, 10, 10, 10, 255]);
    const white = new Uint8ClampedArray([250, 248, 240, 255, 255, 255, 255, 255]);
    expect(toneFromRgba(black)).toBe('dark');
    expect(toneFromRgba(white)).toBe('light');
  });

  it('keeps white type when the content column is a dark street under a bright sky', () => {
    const width = 4;
    const height = 2;
    const row = (left: number[], right: number[]) =>
      Uint8ClampedArray.from([...left, ...left, ...right, ...right]);
    const dark = [18, 16, 22, 255];
    const bright = [250, 210, 120, 255];
    const data = Uint8ClampedArray.from([...row(dark, bright), ...row(dark, bright)]);
    expect(toneFromRgba(data, width, height)).toBe('dark');
    const allBright = new Uint8ClampedArray(width * height * 4).map((_, i) =>
      i % 4 === 3 ? 255 : 250,
    );
    expect(toneFromRgba(allBright, width, height)).toBe('light');
  });
});
