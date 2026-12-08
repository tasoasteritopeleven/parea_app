import { useMemo } from 'react';
import { Activity, Flame, UserCheck, Users } from 'lucide-react';
import { useLanguage } from '../../lib/i18n';
import { cn } from '../../lib/utils';
import {
  inferEventVibeEnergy,
  matchUserVibeProfile,
  type SoloFriendliness,
} from '../../lib/conditions/vibeFit';
import type { Event, Group, User } from '../../types';

const SOLO_TONE: Record<SoloFriendliness, string> = {
  ideal: 'text-emerald-700 dark:text-emerald-400',
  easy: 'text-ink-muted',
  better_with_group: 'text-amber-700 dark:text-amber-400',
};

const MATCH_TONE: Record<'great' | 'good' | 'stretch', string> = {
  great: 'text-emerald-700 dark:text-emerald-400',
  good: 'text-ink',
  stretch: 'text-amber-700 dark:text-amber-400',
};

function LevelBars({ level, tone }: { level: 1 | 2 | 3; tone: 'social' | 'physical' }) {
  const activeClass =
    level === 1
      ? 'bg-emerald-500'
      : level === 2
        ? tone === 'social'
          ? 'bg-accent'
          : 'bg-amber-500'
        : 'bg-rose-500';

  return (
    <span className="inline-flex items-center gap-1" aria-hidden>
      {[1, 2, 3].map((idx) => (
        <span
          key={idx}
          className={cn(
            'h-1.5 w-4 rounded-full transition-colors',
            idx <= level ? activeClass : 'bg-border/80',
          )}
        />
      ))}
    </span>
  );
}

interface VibeEnergyCardProps {
  event: Event;
  groups: Group[];
  me: User | null;
}

/**
 * Minimalist Vibe & Energy Fit card inside «Πριν πας»: shows social/crowd
 * intensity, physical effort, solo/first-timer friendliness, and optional
 * personal match against the member's saved vibe profile.
 */
export function VibeEnergyCard({ event, groups, me }: VibeEnergyCardProps) {
  const { t } = useLanguage();

  const vibe = useMemo(() => inferEventVibeEnergy(event, groups), [event, groups]);
  const personalMatch = useMemo(
    () => matchUserVibeProfile(vibe, me?.vibe),
    [vibe, me?.vibe],
  );

  return (
    <div
      className="space-y-2.5 rounded-2xl border border-border/80 bg-surface-raised/88 p-3.5 shadow-soft backdrop-blur-md"
      data-vibe-energy=""
    >
      {/* Header + crisp solo/first-timer fit line */}
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold text-ink">
            <Activity className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden />
            {t('Κοινωνική ενέργεια & Ύφος', 'Vibe & Energy')}
          </h3>
          <span
            className={cn(
              'inline-flex shrink-0 items-center gap-1 text-2xs font-bold whitespace-nowrap',
              SOLO_TONE[vibe.soloFit],
            )}
            data-solo-fit={vibe.soloFit}
          >
            <UserCheck className="h-3 w-3 shrink-0" aria-hidden />
            {vibe.soloFit === 'ideal'
              ? t('Ιδανικό για σόλο', 'Great for solo')
              : vibe.soloFit === 'easy'
                ? t('Άνετο και σόλο', 'Easy solo')
                : t('Καλύτερα παρέα', 'Best in group')}
          </span>
        </div>
      </div>

      {/* Compact 2-Column Hairline Grid (eliminates card-inside-card clutter) */}
      <div className="grid grid-cols-2 divide-x divide-border/75 border-t border-border/75 pt-2.5">
        <div className="min-w-0 pr-2.5">
          <div className="flex items-center justify-between gap-1.5">
            <span className="inline-flex min-w-0 items-center gap-1 truncate text-2xs font-semibold text-ink-muted">
              <Users className="h-3 w-3 shrink-0 text-accent" aria-hidden />
              <span className="truncate">{t('Κλίμα', 'Social')}</span>
            </span>
            <LevelBars level={vibe.socialLevel} tone="social" />
          </div>
          <p className="mt-1 truncate text-xs font-bold text-ink">
            {t(vibe.socialLabelEl, vibe.socialLabelEn)}
          </p>
          <p className="mt-0.5 line-clamp-2 text-2xs font-medium leading-snug text-ink-muted">
            {t(vibe.crowdNoteEl, vibe.crowdNoteEn)}
          </p>
        </div>

        <div className="min-w-0 pl-2.5">
          <div className="flex items-center justify-between gap-1.5">
            <span className="inline-flex min-w-0 items-center gap-1 truncate text-2xs font-semibold text-ink-muted">
              <Flame className="h-3 w-3 shrink-0 text-accent" aria-hidden />
              <span className="truncate">{t('Κούραση', 'Effort')}</span>
            </span>
            <LevelBars level={vibe.physicalLevel} tone="physical" />
          </div>
          <p className="mt-1 truncate text-xs font-bold text-ink">
            {t(vibe.physicalLabelEl, vibe.physicalLabelEn)}
          </p>
          <p className="mt-0.5 line-clamp-2 text-2xs font-medium leading-snug text-ink-muted">
            {vibe.physicalLevel === 1
              ? t('Καθιστό · χαλαρός ρυθμός', 'Seated · relaxed pace')
              : vibe.physicalLevel === 2
                ? t('Ήπια κίνηση · άνετα παπούτσια', 'Light movement · comfy shoes')
                : t('Απαιτεί αντοχή & ενέργεια', 'Requires stamina & energy')}
          </p>
        </div>
      </div>

      {/* Optional transparent personal vibe match line */}
      {personalMatch && (
        <p
          className={cn(
            'border-t border-border/70 pt-2 text-2xs font-semibold',
            MATCH_TONE[personalMatch.fit],
          )}
          data-personal-vibe-fit={personalMatch.fit}
        >
          {t(personalMatch.labelEl, personalMatch.labelEn)}
        </p>
      )}
    </div>
  );
}
