import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight, ChevronLeft, CheckCircle2 } from 'lucide-react';
import { useStore } from '../store';
import { useLanguage } from '../lib/i18n';
import {
  buildPostOnboardingHomePath,
  markOnboardingWelcomeSession,
} from '../lib/onboardingHomeBridge';
import { INTERESTS } from '../lib/interests';
import { motion, AnimatePresence } from 'motion/react';
import { NakamasCast } from '../components/illustrations/NakamasCast';
import { ONBOARDING_TYPO } from '../lib/typographyTokens';
import { cn } from '../lib/utils';
import { useUIStore } from '../store/uiStore';

const GROUP_SIZES = [
  { id: 'tiny', gr: '2–3 άτομα', en: '2–3 people', emoji: '👥' },
  { id: 'small', gr: '3–6 άτομα (συνιστάται)', en: '3–6 people (recommended)', emoji: '👨‍👩‍👦' },
  { id: 'medium', gr: '6–10 άτομα', en: '6–10 people', emoji: '👨‍👩‍👧‍👦' },
  { id: 'any', gr: 'Δεν με πειράζει', en: 'No preference', emoji: '🤝' },
];

const ACTIVITY_LEVELS = [
  { id: 'low', gr: 'Χαλαρό', en: 'Relaxed', emoji: '😌', dgr: 'Καφέ, ταινίες, βόλτες', den: 'Coffee, movies, strolls' },
  { id: 'medium', gr: 'Μέτριο', en: 'Moderate', emoji: '🚶', dgr: 'Πεζοπορία, αθλητισμός, εκδρομές', den: 'Hiking, sports, day trips' },
  { id: 'high', gr: 'Έντονο', en: 'Active', emoji: '🏃', dgr: 'Αγώνες, αναρρίχηση, extreme', den: 'Races, climbing, extreme' },
];

const SCHEDULES = [
  { id: 'weekends', gr: 'Σαββατοκύριακα', en: 'Weekends', emoji: '🌅' },
  { id: 'weekday_eve', gr: 'Βραδιές εργάσιμων', en: 'Weekday Evenings', emoji: '🌆' },
  { id: 'flexible', gr: 'Ελεύθερο πρόγραμμα', en: 'Flexible schedule', emoji: '🔄' },
  { id: 'mornings', gr: 'Πρωινά', en: 'Morning hours', emoji: '☀️' },
];

const LOCATION_PREFS = [
  { id: 'local', gr: 'Κοντά μου (< 10χλμ)', en: 'Near me (< 10km)', emoji: '📍' },
  { id: 'city', gr: 'Παντού στην πόλη', en: 'Anywhere in the city', emoji: '🏙️' },
  { id: 'anywhere', gr: 'Οπουδήποτε', en: 'Anywhere', emoji: '🌍' },
];

const TOTAL_STEPS = 3;

const STORAGE_KEY = 'nakamas_onboarding_progress';

type OnboardingProgress = {
  step: number;
  interests: string[];
  schedule: string[];
  groupSize: string;
  activity: string;
  location: string;
};

function readProgress(): OnboardingProgress | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<OnboardingProgress>;
    if (typeof p.step !== 'number') return null;
    return {
      step: Math.min(Math.max(0, p.step), TOTAL_STEPS - 1),
      interests: Array.isArray(p.interests) ? p.interests : [],
      schedule: Array.isArray(p.schedule) ? p.schedule : ['weekends'],
      groupSize: typeof p.groupSize === 'string' ? p.groupSize : 'small',
      activity: typeof p.activity === 'string' ? p.activity : 'medium',
      location: typeof p.location === 'string' ? p.location : 'city',
    };
  } catch {
    return null;
  }
}

export default function OnboardingClassic() {
  const { t, tu } = useLanguage();
  const navigate = useNavigate();
  const currentUser = useStore((s) => s.currentUser);
  const updateUser = useStore((s) => s.updateUser);
  const completeOnboarding = useStore((s) => s.completeOnboarding);
  const minimalMode = useUIStore((s) => s.minimalMode);
  const setMinimalMode = useUIStore((s) => s.setMinimalMode);

  const saved = useRef(readProgress());

  const [step, setStep] = useState(saved.current?.step ?? 0);
  const [dir, setDir] = useState(1);

  const [selectedInterests, setSelectedInterests] = useState<string[]>(
    saved.current?.interests.length ? saved.current.interests : currentUser?.interests ?? [],
  );
  const [selectedSchedule, setSelectedSchedule] = useState<string[]>(saved.current?.schedule ?? ['weekends']);
  const [selectedGroupSize, setSelectedGroupSize] = useState<string>(saved.current?.groupSize ?? 'small');
  const [selectedActivity, setSelectedActivity] = useState<string>(saved.current?.activity ?? 'medium');
  const [selectedLocation, setSelectedLocation] = useState<string>(saved.current?.location ?? 'city');
  const [bio, setBio] = useState(currentUser?.bio ?? '');
  const [name, setName] = useState(currentUser?.name ?? '');

  const goNext = () => { setDir(1); setStep((s) => Math.min(s + 1, TOTAL_STEPS - 1)); };
  const goPrev = () => { setDir(-1); setStep((s) => Math.max(s - 1, 0)); };

  const toggleInterest = (id: string) =>
    setSelectedInterests((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  const toggleSchedule = (id: string) =>
    setSelectedSchedule((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );

  const handleComplete = () => {
    if (currentUser) {
      updateUser(currentUser.id, {
        interests: selectedInterests,
        bio: bio || currentUser.bio,
        name: name || currentUser.name,
        discoveryPrefs: {
          groupSize: selectedGroupSize,
          activityLevel: selectedActivity,
          schedule: selectedSchedule,
          locationPref: selectedLocation,
        },
      });
    }
    completeOnboarding();
    try { localStorage.removeItem(STORAGE_KEY); } catch { /* private mode */ }
    markOnboardingWelcomeSession();
    navigate(
      buildPostOnboardingHomePath({
        interests: selectedInterests,
        locationPref: selectedLocation,
      }),
    );
  };

  const handleSkip = () => {
    completeOnboarding();
    try { localStorage.removeItem(STORAGE_KEY); } catch { /* private mode */ }
    navigate('/');
  };

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          step,
          interests: selectedInterests,
          schedule: selectedSchedule,
          groupSize: selectedGroupSize,
          activity: selectedActivity,
          location: selectedLocation,
        } satisfies OnboardingProgress),
      );
    } catch { /* private mode */ }
  }, [step, selectedInterests, selectedSchedule, selectedGroupSize, selectedActivity, selectedLocation]);


  // Three short steps; group size and activity level stay one tap away as optional extras.
  const stepTitles = [
    { gr: 'Καλώς ήρθες! Τι σε ενδιαφέρει;', en: 'Welcome! What are you into?' },
    { gr: 'Πότε και πού;', en: 'When and where?' },
    { gr: 'Σχεδόν έτοιμος/η!', en: 'Almost done!' },
  ];
  const stepSubs = [
    { gr: 'Διάλεξε τουλάχιστον 3.', en: 'Pick at least 3.' },
    { gr: 'Πότε είσαι συνήθως διαθέσιμος/η και πόσο μακριά πας;', en: 'When are you usually free and how far will you go?' },
    { gr: 'Το όνομά σου και, αν θέλεις, λίγα λόγια για σένα.', en: 'Your name and, if you like, a few words about you.' },
  ];

  return (
    <div className="flex flex-col items-center px-4 py-5 pb-28 md:min-h-[80vh] md:justify-center md:pb-5">
      <h1 className="sr-only">{tu('Ρύθμιση προφίλ', 'Profile setup')}</h1>
      <div className="w-full max-w-lg">
        {/* Progress: one label and one segmented bar */}
        <div className="mb-4">
          <span className="block mb-2 text-xs font-semibold text-ink-muted">
            {t('Βήμα', 'Step')} {step + 1} {t('από', 'of')} {TOTAL_STEPS}
          </span>
          <div className="flex gap-1.5" aria-hidden>
            {Array.from({ length: TOTAL_STEPS }).map((_, i) => (
              <div
                key={i}
                className={`h-1.5 flex-1 rounded-full transition-all duration-300 ${
                  i <= step ? 'bg-accent' : 'bg-gray-100 dark:bg-white/10'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Step content */}
        <AnimatePresence mode="wait" custom={dir}>
          <motion.div
            key={step}
            custom={dir}
            initial={{ opacity: 0, x: dir * 40 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: dir * -40 }}
            transition={{ duration: 0.25 }}
            className="bg-white dark:bg-surface-raised rounded-2xl p-4 shadow-soft border border-gray-100 dark:border-border flex flex-col gap-4"
          >
            <div>
              <h2 className={cn(ONBOARDING_TYPO.title, 'text-ink')}>
                {t(stepTitles[step].gr, stepTitles[step].en)}
              </h2>
              <p className={cn(ONBOARDING_TYPO.subtitle, 'text-gray-500 mt-1')}>
                {t(stepSubs[step].gr, stepSubs[step].en)}
              </p>
            </div>

            {/* Step 0 — Welcome */}
            {step === 0 && <NakamasCast className="hidden sm:block" />}

            {/* Step 1 — Interests (gate: ≥3, matches subtitle) */}
            {step === 0 && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  {INTERESTS.map((item) => {
                    const sel = selectedInterests.includes(item.id);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => toggleInterest(item.id)}
                        aria-pressed={sel}
                        className={`flex items-center gap-2 px-3 py-1.5 min-h-8 rounded-xl text-xs font-semibold border transition-all duration-200 text-left ${
                          sel
                            ? 'bg-ink text-white border-ink'
                            : 'bg-white dark:bg-surface-raised border-gray-200 dark:border-border text-gray-600 hover:border-gray-300 dark:hover:border-border-strong hover:text-ink'
                        }`}
                      >
                        <span className="text-lg leading-none shrink-0" aria-hidden>{item.emoji}</span>
                        <span className="leading-snug line-clamp-2">{t(item.gr, item.en)}</span>
                        {sel && <CheckCircle2 className="w-3.5 h-3.5 ml-auto shrink-0 text-accent" aria-hidden />}
                      </button>
                    );
                  })}
                </div>
                <p
                  className={`text-xs font-semibold ${
                    selectedInterests.length >= 3 ? 'text-emerald-600' : 'text-amber-600'
                  }`}
                  aria-live="polite"
                >
                  {selectedInterests.length >= 3
                    ? t(
                        `${selectedInterests.length} επιλεγμένα`,
                        `${selectedInterests.length} selected`,
                      )
                    : t(
                        `${selectedInterests.length}/3 τουλάχιστον — επιλέξτε ακόμα ${3 - selectedInterests.length}`,
                        `${selectedInterests.length}/3 minimum — pick ${3 - selectedInterests.length} more`,
                      )}
                </p>
              </div>
            )}

            {/* Step 2 — Group size */}
            {step === 2 && (
              <details className="order-last group rounded-xl border border-gray-100 dark:border-border px-3 py-2">
                <summary className="cursor-pointer list-none text-xs font-semibold text-ink-muted min-h-8 flex items-center justify-between">
                  {t('Μέγεθος παρέας (προαιρετικό)', 'Group size (optional)')}
                  <ChevronRight className="w-3.5 h-3.5 transition-transform group-open:rotate-90" aria-hidden />
                </summary>
                <div className="mt-2">
              <div className="space-y-2">
                {GROUP_SIZES.map((gs) => (
                  <button
                    key={gs.id}
                    type="button"
                    onClick={() => setSelectedGroupSize(gs.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-1.5 min-h-8 rounded-xl border transition-all duration-200 ${
                      selectedGroupSize === gs.id
                        ? 'bg-ink text-white border-ink'
                        : 'bg-white dark:bg-surface-raised border-gray-200 dark:border-border text-gray-600 hover:border-gray-300 dark:hover:border-border-strong hover:text-ink'
                    }`}
                  >
                    <span className="text-base leading-none" aria-hidden>{gs.emoji}</span>
                    <span className={ONBOARDING_TYPO.optionTitle}>{t(gs.gr, gs.en)}</span>
                    {selectedGroupSize === gs.id && (
                      <CheckCircle2 className="w-3.5 h-3.5 ml-auto text-accent" aria-hidden />
                    )}
                  </button>
                ))}
              </div>
                </div>
              </details>
            )}

            {/* Step 3 — Activity level */}
            {step === 2 && (
              <details className="order-last group rounded-xl border border-gray-100 dark:border-border px-3 py-2">
                <summary className="cursor-pointer list-none text-xs font-semibold text-ink-muted min-h-8 flex items-center justify-between">
                  {t('Επίπεδο δραστηριότητας (προαιρετικό)', 'Activity level (optional)')}
                  <ChevronRight className="w-3.5 h-3.5 transition-transform group-open:rotate-90" aria-hidden />
                </summary>
                <div className="mt-2">
              <div className="space-y-2">
                {ACTIVITY_LEVELS.map((al) => (
                    <button
                    key={al.id}
                    type="button"
                    onClick={() => setSelectedActivity(al.id)}
                    className={`w-full flex items-start gap-2.5 px-3 py-2 min-h-8 rounded-xl border transition-all duration-200 ${
                      selectedActivity === al.id
                        ? 'bg-ink text-white border-ink'
                        : 'bg-white dark:bg-surface-raised border-gray-200 dark:border-border text-gray-600 hover:border-gray-300 dark:hover:border-border-strong hover:text-ink'
                    }`}
                  >
                    <span className="text-base leading-none mt-0.5" aria-hidden>{al.emoji}</span>
                    <div className="text-left">
                      <p className={ONBOARDING_TYPO.optionTitle}>{t(al.gr, al.en)}</p>
                      <p
                        className={cn(
                          ONBOARDING_TYPO.optionBody,
                          'mt-0.5',
                          selectedActivity === al.id ? 'text-gray-300' : 'text-gray-400',
                        )}
                      >
                        {t(al.dgr, al.den)}
                      </p>
                    </div>
                    {selectedActivity === al.id && (
                      <CheckCircle2 className="w-3.5 h-3.5 ml-auto text-accent shrink-0 mt-0.5" aria-hidden />
                    )}
                  </button>
                ))}
              </div>
                </div>
              </details>
            )}

            {/* Step 4 — Schedule */}
            {step === 1 && (
              <div className="grid grid-cols-2 gap-2">
                {SCHEDULES.map((sc) => {
                  const sel = selectedSchedule.includes(sc.id);
                  return (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={() => toggleSchedule(sc.id)}
                      className={`flex items-center gap-2 px-3 py-1.5 min-h-8 rounded-xl border transition-all duration-200 ${
                        sel
                          ? 'bg-ink text-white border-ink'
                          : 'bg-white dark:bg-surface-raised border-gray-200 dark:border-border text-gray-600 hover:border-gray-300 dark:hover:border-border-strong hover:text-ink'
                      }`}
                    >
                      <span className="text-base leading-none" aria-hidden>{sc.emoji}</span>
                      <span className={cn(ONBOARDING_TYPO.optionTitle, 'text-left leading-snug')}>
                        {t(sc.gr, sc.en)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Step 5 — Location */}
            {step === 1 && (
              <div className="space-y-2">
                {LOCATION_PREFS.map((lp) => (
                    <button
                    key={lp.id}
                    type="button"
                    onClick={() => setSelectedLocation(lp.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-1.5 min-h-8 rounded-xl border transition-all duration-200 ${
                      selectedLocation === lp.id
                        ? 'bg-ink text-white border-ink'
                        : 'bg-white dark:bg-surface-raised border-gray-200 dark:border-border text-gray-600 hover:border-gray-300 dark:hover:border-border-strong hover:text-ink'
                    }`}
                  >
                    <span className="text-base leading-none" aria-hidden>{lp.emoji}</span>
                    <span className={ONBOARDING_TYPO.optionTitle}>{t(lp.gr, lp.en)}</span>
                    {selectedLocation === lp.id && (
                      <CheckCircle2 className="w-3.5 h-3.5 ml-auto text-accent" aria-hidden />
                    )}
                  </button>
                ))}
              </div>
            )}

            {/* Step 6 — Bio & name */}
            {step === 2 && (
              <div className="space-y-4">
                <div>
                  <label className="text-2xs font-bold text-gray-500 tracking-widest block mb-1.5">
                    {tu('Όνομα', 'Name')}
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={t('Το όνομά σου...', 'Your name...')}
                    className="field-control w-full h-9 px-3 rounded-xl border border-gray-200 dark:border-border bg-gray-50 dark:bg-white/5 text-ink focus:outline-none focus:ring-2 focus:ring-accent/50 focus:bg-white dark:focus:bg-surface-raised transition-all"
                  />
                </div>
                <div>
                  <label className="text-2xs font-bold text-gray-500 tracking-widest block mb-1.5">
                    {tu('Σύντομο Bio', 'Short Bio')}
                  </label>
                  <textarea
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder={t(
                      'Πες μας λίγα πράγματα για σένα...',
                      'Tell us a bit about yourself...',
                    )}
                    rows={3}
                    className="field-control w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-border bg-gray-50 dark:bg-white/5 text-ink focus:outline-none focus:ring-2 focus:ring-accent/50 focus:bg-white dark:focus:bg-surface-raised transition-all resize-none"
                  />
                  <p className="text-2xs text-gray-400 font-medium mt-1">
                    {bio.length}/160 {t('χαρακτήρες', 'characters')}
                  </p>
                </div>
                {/* View density preference — Day 1 clarity without losing any features */}
                <div className="space-y-2 pt-1">
                  <p className="text-2xs font-bold text-gray-500 tracking-widest">
                    {tu('Τρόπος προβολής', 'View preference')}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" role="radiogroup" aria-label={t('Τρόπος προβολής', 'View preference')}>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={minimalMode}
                      onClick={() => setMinimalMode(true)}
                      className={cn(
                        'rounded-xl border px-3 py-2.5 text-left transition-all',
                        minimalMode
                          ? 'bg-ink text-white border-ink'
                          : 'bg-white dark:bg-surface-raised border-gray-200 dark:border-border text-gray-700 dark:text-gray-200 hover:border-gray-300',
                      )}
                    >
                      <p className={ONBOARDING_TYPO.optionTitle}>
                        {t('Ήρεμη (Απλή)', 'Calm (Simple)')}
                      </p>
                      <p className={cn(ONBOARDING_TYPO.optionBody, 'mt-0.5', minimalMode ? 'text-gray-300' : 'text-gray-500')}>
                        {t('Καθαρή εστίαση χωρίς διάσπαση', 'Clean focus, zero clutter')}
                      </p>
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={!minimalMode}
                      onClick={() => setMinimalMode(false)}
                      className={cn(
                        'rounded-xl border px-3 py-2.5 text-left transition-all',
                        !minimalMode
                          ? 'bg-ink text-white border-ink'
                          : 'bg-white dark:bg-surface-raised border-gray-200 dark:border-border text-gray-700 dark:text-gray-200 hover:border-gray-300',
                      )}
                    >
                      <p className={ONBOARDING_TYPO.optionTitle}>
                        {t('Πλήρης (Αναλυτική)', 'Full (Detailed)')}
                      </p>
                      <p className={cn(ONBOARDING_TYPO.optionBody, 'mt-0.5', !minimalMode ? 'text-gray-300' : 'text-gray-500')}>
                        {t('Όλα τα εργαλεία ανοιχτά μαζί', 'All panels open at once')}
                      </p>
                    </button>
                  </div>
                </div>

                {/* Summary */}
                <div className="bg-gray-50 dark:bg-white/5 rounded-2xl p-3 space-y-1.5 border border-gray-100 dark:border-border">
                  <p className="text-xs font-bold text-gray-400 tracking-widest">
                    {tu('Σύνοψη επιλογών', 'Your selections')}
                  </p>
                  <p className="text-sm text-gray-600 font-medium">
                    🎯 {selectedInterests.length} {t('ενδιαφέροντα', 'interests')}
                  </p>
                  <p className="text-sm text-gray-600 font-medium">
                    👥 {t(GROUP_SIZES.find((g) => g.id === selectedGroupSize)?.gr ?? '', GROUP_SIZES.find((g) => g.id === selectedGroupSize)?.en ?? '')}
                  </p>
                  <p className="text-sm text-gray-600 font-medium">
                    📅 {selectedSchedule.length} {t('διαθεσιμότητες', 'schedule slots')}
                  </p>
                  <p className="text-sm text-gray-600 font-medium">
                    📍 {t(LOCATION_PREFS.find((l) => l.id === selectedLocation)?.gr ?? '', LOCATION_PREFS.find((l) => l.id === selectedLocation)?.en ?? '')}
                  </p>
                </div>
              </div>
            )}
          </motion.div>
        </AnimatePresence>

        {/* Navigation buttons */}
        <div className="flex items-center justify-between mt-4">
          <button
            type="button"
            onClick={step === 0 ? handleSkip : goPrev}
            className="inline-flex items-center gap-1.5 px-3.5 min-h-8 rounded-full border border-gray-200 dark:border-border text-xs font-semibold text-gray-500 hover:text-ink hover:border-gray-300 dark:hover:border-border-strong transition-colors"
          >
            <ChevronLeft className="w-3.5 h-3.5" aria-hidden />
            {step === 0 ? t('Παράλειψη', 'Skip') : t('Πίσω', 'Back')}
          </button>

          {step < TOTAL_STEPS - 1 ? (
            <button
              type="button"
              onClick={goNext}
              disabled={step === 0 && selectedInterests.length < 3}
              className="inline-flex items-center gap-1.5 px-4 min-h-8 rounded-full bg-ink text-white text-xs font-semibold hover:bg-black transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {t('Επόμενο', 'Next')}
              <ChevronRight className="w-3.5 h-3.5" aria-hidden />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleComplete}
              className="inline-flex items-center gap-1.5 px-4 min-h-8 rounded-full bg-ink text-white text-xs font-semibold hover:bg-black transition-colors"
            >
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden />
              {t('Ολοκλήρωση!', 'Complete!')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
