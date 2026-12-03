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
});
