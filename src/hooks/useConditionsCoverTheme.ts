import { useStore } from '../store';
import {
  nextConditionsCoverTheme,
  type ConditionsCoverTheme,
} from '../lib/conditionsCoverThemes';

export function useConditionsCoverTheme(): {
  theme: ConditionsCoverTheme;
  isPhotoBand: boolean;
  setTheme: (theme: ConditionsCoverTheme) => void;
  cycle: () => void;
} {
  const theme = useStore((s) => s.conditionsCoverTheme);
  const setTheme = useStore((s) => s.setConditionsCoverTheme);
  return {
    theme,
    isPhotoBand: theme === 'photo-band',
    setTheme,
    cycle: () => setTheme(nextConditionsCoverTheme(theme)),
  };
}
