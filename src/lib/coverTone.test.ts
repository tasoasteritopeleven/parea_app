import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { lumaToCoverTone, toneFromRgba } from './coverTone';

const indexCss = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '../index.css'),
  'utf8',
);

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

  it('remaps status hues on sampled covers so amber labels stay readable', () => {
    expect(indexCss).toContain('--cover-status-amber: #ffe08a');
    expect(indexCss).toContain('--cover-status-orange: #ffc078');
    expect(indexCss).toContain('--cover-status-emerald: #a7f3d0');
    expect(indexCss).toContain('--cover-status-accent: #ffffff');
    expect(indexCss).toContain('.text-amber-700');
    expect(indexCss).toContain('.stroke-amber-500');
    expect(indexCss).toContain('.text-teal-500');
    expect(indexCss).toContain('.bg-accent-soft');
  });
});
