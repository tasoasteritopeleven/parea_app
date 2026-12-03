export type ConditionsCoverTheme = 'sampled' | 'photo-band';

export const DEFAULT_CONDITIONS_COVER_THEME: ConditionsCoverTheme = 'sampled';

export const CONDITIONS_COVER_THEMES: {
  id: ConditionsCoverTheme;
  labelKey: [string, string];
  descKey: [string, string];
}[] = [
  {
    id: 'sampled',
    labelKey: ['Πλήρες κάδρο · αντίθεση φωτογραφίας', 'Full-bleed · sampled contrast'],
    descKey: [
      'Η φωτογραφία γεμίζει το greeting και το «Πριν πας». Το κείμενο ακολουθεί φωτεινή ή σκούρα φωτογραφία.',
      'The photo fills the greeting and Before you go. Type follows a light or dark cover.',
    ],
  },
  {
    id: 'photo-band',
    labelKey: ['Ζώνη φωτογραφίας · σκούρο πέπλο', 'Photo band · dark veil'],
    descKey: [
      'Η φωτογραφία μένει ζώνη στην κορυφή με σταθερό σκούρο πέπλο και λευκό τίτλο.',
      'The photo stays a top band with a fixed dark veil and white title.',
    ],
  },
];

export function isConditionsCoverTheme(value: unknown): value is ConditionsCoverTheme {
  return value === 'sampled' || value === 'photo-band';
}

export function nextConditionsCoverTheme(current: ConditionsCoverTheme): ConditionsCoverTheme {
  return current === 'sampled' ? 'photo-band' : 'sampled';
}

export function conditionsCoverThemeLabel(id: ConditionsCoverTheme): [string, string] {
  return CONDITIONS_COVER_THEMES.find((theme) => theme.id === id)?.labelKey ?? CONDITIONS_COVER_THEMES[0].labelKey;
}
