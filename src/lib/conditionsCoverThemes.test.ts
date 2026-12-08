import { describe, expect, it } from 'vitest';
import { useStore } from '../store';
import {
  CONDITIONS_COVER_THEMES,
  DEFAULT_CONDITIONS_COVER_THEME,
  isConditionsCoverTheme,
  nextConditionsCoverTheme,
} from './conditionsCoverThemes';

describe('conditions cover themes', () => {
  it('defaults to sampled full-bleed contrast', () => {
    expect(DEFAULT_CONDITIONS_COVER_THEME).toBe('sampled');
    expect(CONDITIONS_COVER_THEMES.map((theme) => theme.id)).toEqual(['sampled', 'photo-band']);
  });

  it('cycles between both presentations', () => {
    expect(nextConditionsCoverTheme('sampled')).toBe('photo-band');
    expect(nextConditionsCoverTheme('photo-band')).toBe('sampled');
  });

  it('rejects unknown persisted values', () => {
    expect(isConditionsCoverTheme('sampled')).toBe(true);
    expect(isConditionsCoverTheme('photo-band')).toBe(true);
    expect(isConditionsCoverTheme('full')).toBe(false);
    expect(isConditionsCoverTheme(undefined)).toBe(false);
  });

  it('ships bilingual labels for Settings', () => {
    for (const theme of CONDITIONS_COVER_THEMES) {
      expect(theme.labelKey[0].length).toBeGreaterThan(0);
      expect(theme.labelKey[1].length).toBeGreaterThan(0);
      expect(theme.descKey[0].length).toBeGreaterThan(0);
      expect(theme.descKey[1].length).toBeGreaterThan(0);
    }
  });

  it('persists the chosen theme on the app store', () => {
    useStore.getState().setConditionsCoverTheme('photo-band');
    expect(useStore.getState().conditionsCoverTheme).toBe('photo-band');
    useStore.getState().setConditionsCoverTheme('sampled');
    expect(useStore.getState().conditionsCoverTheme).toBe('sampled');
  });
});
