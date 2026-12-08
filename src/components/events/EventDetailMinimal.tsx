import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bookmark,
  Calendar,
  ChevronDown,
  Crown,
  MapPin,
  ShieldCheck,
  Ticket,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import type { Event, Group, User } from '../../types';
import { useStore } from '../../store';
import { useLanguage } from '../../lib/i18n';
import { cn } from '../../lib/utils';
import { useCategoryLabel } from '../../hooks/useCategoryLabel';
import { formatPlanWhen } from '../../lib/dateLocale';
import { formatLocationArea, isLiveCatalogEvent } from '../../lib/eventDisplay';
import { formatEur } from '../../lib/money';
import { EventCoverImg } from '../common/EventCoverImg';
import { Button } from '../common/Button';
import { AppSelect } from '../common/AppSelect';
import { PersonAvatar } from '../wall/PersonAvatar';
import { APP_TYPO } from '../../lib/typographyTokens';
import { EventDetailActionBar } from './EventDetailActionBar';
import { EventDetailGroupCard } from './EventDetailGroupCard';
import { EventMap, type EventDetailMapAccent } from './EventMap';
import { EventDetailAboutSection } from './EventDetailAboutSection';
import { EventDetailOrganizerSection } from './EventDetailOrganizerSection';
import { EventDetailReliabilityNote } from './EventDetailReliabilityNote';
import { EventDetailAdventureSection } from './EventDetailAdventureSection';
import { EventDetailSafetySection } from './EventDetailSafetySection';
import { EventDetailMetaSection } from './EventDetailMetaSection';
import EventDetailPageContent from './EventDetailPageContent';
import { LookingForCompanyPanel } from '../buddySeek/LookingForCompanyPanel';
import { NakamasGoing } from '../outings/NakamasGoing';
import { EventConditionsSection } from '../conditions/EventConditionsSection';
import { EventConditionsChip } from '../conditions/EventConditionsChip';
import { RelatedEventsCarousel } from '../conditions/RelatedEventsCarousel';
import { HikeRouteCard } from '../outings/HikeRouteCard';
import { SharedInterestsChip } from './SharedInterestsChip';
import { navigateBack } from '../../lib/smartBackNavigation';
import type { EventCalendarAvailability } from '../../lib/eventCalendarExport';

interface EventDetailMinimalProps {
  event: Event;
  eventGroups: Group[];
  allGroupsForEvent: Group[];
  spotsLeftEvent: number;
  myGroupForEvent: Group | undefined;
  isMemberOfEvent: boolean;
  isWaitlistedOnly: boolean;
  organizer: User | null | undefined;
  currentUser: User | null;
  accent: EventDetailMapAccent;
  panelDark: boolean;
  isSaved: boolean;
  onSave: () => void;
  onQr: () => void;
  onShare: () => void;
  onShareToWall: () => void;
  isCopied: boolean;
  onAddToGoogleCalendar: () => void;
  onDownloadIcs: () => void;
  calendarAvailability: EventCalendarAvailability;
  isWaitlisted: boolean;
  onJoinWaitlist: () => void;
  onPrimaryJoin: () => void;
  groupSizeFilter: 'All' | '3' | '4' | '5' | '6+';
  setGroupSizeFilter: (v: 'All' | '3' | '4' | '5' | '6+') => void;
  discountFilter: boolean;
  setDiscountFilter: (v: boolean) => void;
}

export function EventDetailMinimal({
  event,
  eventGroups,
  allGroupsForEvent,
  spotsLeftEvent,
  myGroupForEvent,
  isMemberOfEvent,
  isWaitlistedOnly,
  organizer,
  currentUser,
  accent,
  panelDark,
  isSaved,
  onSave,
  onQr,
  onShare,
  onShareToWall,
  isCopied,
  onAddToGoogleCalendar,
  onDownloadIcs,
  calendarAvailability,
  isWaitlisted,
  onJoinWaitlist,
  onPrimaryJoin,
  groupSizeFilter,
  setGroupSizeFilter,
  discountFilter,
  setDiscountFilter,
}: EventDetailMinimalProps) {
  const { t, language } = useLanguage();
  const navigate = useNavigate();
  const categoryLabel = useCategoryLabel();
  const users = useStore((s) => s.users);
  const becomeEventHost = useStore((s) => s.becomeEventHost);
  const [detailsOpen, setDetailsOpen] = useState(false);

  const live = isLiveCatalogEvent(event);
  const seeksHost = live && !!event.isPlatformEvent && !allGroupsForEvent.some((g) => Boolean(g.hostId));
  const handleBecomeHost = () => {
    if (!currentUser) {
      navigate('/login');
      return;
    }
    becomeEventHost(event.id);
    const hosted = useStore
      .getState()
      .groups.find((g) => g.eventId === event.id && g.hostId === currentUser.id);
    toast.success(t('Έγινες ο διοργανωτής της ομάδας!', "You're now the group's organizer!"), {
      action: hosted
        ? {
            label: t('Η βραδιά μας', 'Our night'),
            onClick: () => navigate(`/night/${hosted.id}`),
          }
        : undefined,
    });
  };
  const isFull = spotsLeftEvent <= 0;
  const priceText = event.isPaid ? formatEur(event.price, language) : t('Δωρεάν', 'Free');
  const metaParts = [
    categoryLabel(event.category),
    priceText,
    event.groupDiscount
      ? `-${event.groupDiscount.percentage}% (${event.groupDiscount.minSize}+)`
      : null,
  ].filter(Boolean);

  // Privacy-safe attendee preview across active groups
  const attendees = useMemo(() => {
    const ids = Array.from(
      new Set(allGroupsForEvent.filter((g) => g.status !== 'cancelled').flatMap((g) => g.members)),
    );
    return ids
      .map((id) => users.find((u) => u.id === id))
      .filter((u): u is User => Boolean(u));
  }, [allGroupsForEvent, users]);

  const showWaitlistPrimary = live && !myGroupForEvent && (isFull || isWaitlisted);

  return (
    <div className="mx-auto max-w-4xl space-y-6 sm:space-y-7 pb-24 md:pb-10">
      {/* Top Action Row */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => navigateBack(navigate)}
          aria-label={t('Επιστροφή στην ανακάλυψη', 'Back to Discover')}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl px-2 text-xs font-semibold text-ink-muted hover:text-ink"
        >
          <span aria-hidden>&larr;</span> {t('Πίσω', 'Back')}
        </button>

        <EventDetailActionBar
          accent={accent}
          darkSurface={panelDark}
          isSaved={isSaved}
          onSave={onSave}
          onQr={onQr}
          onShare={onShare}
          onShareToWall={onShareToWall}
          isCopied={isCopied}
          onAddToGoogleCalendar={onAddToGoogleCalendar}
          onDownloadIcs={onDownloadIcs}
          calendarAvailability={calendarAvailability}
          minimal
        />
      </div>

      {/* Focused Hero Decision Card */}
      <article className="overflow-hidden rounded-3xl border border-border/80 bg-surface-raised shadow-soft">
        <div className="relative aspect-[16/9] max-h-[340px] w-full overflow-hidden bg-surface">
          <EventCoverImg event={event} className="h-full w-full object-cover" />
          <button
            type="button"
            onClick={onSave}
            aria-label={isSaved ? t('Αφαίρεση από αποθηκευμένα', 'Remove bookmark') : t('Αποθήκευση', 'Save event')}
            aria-pressed={isSaved}
            className="md:hidden absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-sm transition-colors hover:bg-black/65"
          >
            <Bookmark className={cn('h-4 w-4', isSaved && 'fill-white')} aria-hidden />
          </button>
        </div>

        <div className="space-y-5 p-5 sm:p-6">
          {/* Unboxed quiet metadata line */}
          <p className="text-xs font-medium text-ink-muted tabular-nums">
            {metaParts.join(' · ')}
          </p>

          <h1 className={cn(APP_TYPO.pageTitle, 'text-ink')}>
            {event.title}
          </h1>

          {/* Essential When / Where / Before you go + Shared interests */}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5 text-sm text-ink-muted">
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="h-4 w-4 text-ink-muted shrink-0" aria-hidden />
              <span className="text-ink font-medium">{formatPlanWhen(event.date, event.time, language)}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="h-4 w-4 text-ink-muted shrink-0" aria-hidden />
              <span className="text-ink font-medium">{formatLocationArea(event.locationArea, language)}</span>
            </span>
            <EventConditionsChip event={event} labelled inPage />
            {currentUser && <SharedInterestsChip user={currentUser} event={event} />}
          </div>

          {(organizer || event.minTrustTierAccess === '3_high_trust' || seeksHost) && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {organizer && (
                  <span className="inline-flex items-center gap-1.5">
                    <PersonAvatar user={organizer} size="sm" className="h-5 w-5 text-2xs" />
                    <span>
                      {t('Από', 'By')}{' '}
                      <strong className="font-semibold text-ink">{organizer.name}</strong>
                      {' · '}
                      <span className="tabular-nums">{organizer.reliabilityScore}%</span>
                    </span>
                  </span>
                )}
                {event.minTrustTierAccess === '3_high_trust' && (
                  <span className="inline-flex items-center gap-1 font-medium text-ink">
                    <ShieldCheck className="h-3.5 w-3.5 text-accent" aria-hidden />
                    {t('Πρόσβαση με επαλήθευση', 'Verified Access')}
                  </span>
                )}
                {seeksHost && (
                  <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                    <Crown className="h-3.5 w-3.5 text-amber-600" aria-hidden />
                    {t('Προτεινόμενη από Nakamas · Αναζητείται διοργανωτής', 'Curated by Nakamas · Host needed')}
                  </span>
                )}
              </div>
              {seeksHost && (
                <button
                  type="button"
                  onClick={handleBecomeHost}
                  className="inline-flex min-h-8 items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-3 text-xs font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200 transition-colors"
                >
                  <Crown className="h-3.5 w-3.5" aria-hidden />
                  {t('Ανάλαβε τη διοργάνωση', 'Become organizer')}
                </button>
              )}
            </div>
          )}

          {/* Immediate Attendee Warmth & Social Proof */}
          <div className="flex items-center gap-3 rounded-2xl bg-surface px-3.5 py-2.5 border border-border/60">
            {attendees.length > 0 ? (
              <div className="flex -space-x-2 shrink-0">
                {attendees.slice(0, 4).map((u) => (
                  <PersonAvatar
                    key={u.id}
                    user={u}
                    size="sm"
                    className="h-7 w-7 text-2xs ring-2 ring-surface"
                  />
                ))}
              </div>
            ) : (
              <Users className="h-4 w-4 shrink-0 text-accent" aria-hidden />
            )}
            <p className="min-w-0 flex-1 text-xs font-medium text-ink">
              {attendees.length > 0
                ? t(
                    `${attendees.length} Nakamas πάνε · ${allGroupsForEvent.length} ${allGroupsForEvent.length === 1 ? 'παρέα' : 'παρέες'}${!isFull ? ` · ${spotsLeftEvent} θέσεις ανοιχτές` : ' · Πλήρης'}`,
                    `${attendees.length} Nakamas going · ${allGroupsForEvent.length} ${allGroupsForEvent.length === 1 ? 'group' : 'groups'}${!isFull ? ` · ${spotsLeftEvent} spots open` : ' · Full'}`,
                  )
                : t(
                    `Ανοιχτή για 1η παρέα · ${Math.max(0, spotsLeftEvent)} θέσεις διαθέσιμες`,
                    `Open for 1st group · ${Math.max(0, spotsLeftEvent)} spots available`,
                  )}
            </p>
          </div>

          <NakamasGoing eventId={event.id} className="pt-0.5" />

          {/* Von Restorff Effect: ONE unmistakable primary CTA */}
          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-border/70">
            {!live ? (
              <p className="text-sm font-medium text-ink-muted">
                {t('Η εκδήλωση ακυρώθηκε.', 'This event was cancelled.')}
              </p>
            ) : showWaitlistPrimary ? (
              <Button
                size="lg"
                variant={isWaitlisted ? 'outline' : 'primary'}
                disabled={isWaitlisted}
                onClick={onJoinWaitlist}
                className="w-full sm:w-auto sm:min-w-[240px] min-h-10 rounded-2xl font-semibold"
              >
                {isWaitlisted ? t('Στη λίστα αναμονής ✓', 'On waitlist ✓') : t('Μπες στη λίστα αναμονής', 'Join waitlist')}
              </Button>
            ) : (
              <>
                <Button
                  size="lg"
                  onClick={onPrimaryJoin}
                  className="w-full sm:w-auto sm:min-w-[240px] min-h-10 bg-accent text-accent-fg hover:bg-accent-strong flex items-center justify-center gap-2 rounded-2xl font-semibold shadow-soft"
                >
                  <Users className="h-4 w-4" aria-hidden />
                  {isMemberOfEvent ? t('Η βραδιά μας', 'Our night') : t('Μπες σε παρέα', 'Join a group')}
                </Button>
                {myGroupForEvent && isWaitlistedOnly && (
                  <Button
                    variant="outline"
                    size="lg"
                    onClick={() => navigate(`/events/${event.id}/join`)}
                    className="min-h-10 rounded-2xl font-semibold"
                  >
                    {t('Δημιουργία ομάδας', 'Create group')}
                  </Button>
                )}
              </>
            )}
          </div>
        </div>
      </article>

      {/* Progressive Disclosure Accordion: preserves 100% of maps, conditions, groups, descriptions & secondary waitlist */}
      <section className="rounded-2xl border border-border/80 bg-surface-raised overflow-hidden">
        <button
          type="button"
          onClick={() => setDetailsOpen((v) => !v)}
          aria-expanded={detailsOpen}
          className="flex w-full items-center justify-between gap-3 px-5 py-4 min-h-[52px] text-left text-sm font-semibold text-ink hover:bg-ink/[0.03] transition-colors"
        >
          <span>
            {t('Λεπτομέρειες, χάρτης, συνθήκες & παρέες', 'Details, map, conditions & groups')}
            {allGroupsForEvent.length > 0 ? ` (${allGroupsForEvent.length})` : ''}
          </span>
          <ChevronDown
            className={cn('h-4 w-4 shrink-0 text-ink-muted transition-transform duration-200', detailsOpen && 'rotate-180')}
            aria-hidden
          />
        </button>

        {detailsOpen && (
          <div className="space-y-6 border-t border-border/70 p-5">
            <EventDetailPageContent event={event} accent={accent} darkSurface={panelDark} />

            <div className="space-y-4">
              <EventDetailMetaSection event={event} accent={accent} darkSurface={panelDark} />
              <EventMap event={event} accent={accent} darkSurface={panelDark} />
              <EventDetailAboutSection event={event} accent={accent} darkSurface={panelDark} />
              <EventDetailOrganizerSection organizer={organizer} accent={accent} darkSurface={panelDark} />
              <EventDetailSafetySection event={event} accent={accent} darkSurface={panelDark} />
              <EventDetailAdventureSection event={event} accent={accent} darkSurface={panelDark} />
            </div>

            <EventConditionsSection event={event} />

            {event.route && (
              <HikeRouteCard
                route={event.route}
                revealStart={Boolean(
                  currentUser &&
                    allGroupsForEvent.some(
                      (g) => g.members.includes(currentUser.id) && (g.status === 'confirmed' || g.status === 'completed'),
                    ),
                )}
              />
            )}

            {live && (
              <div className="space-y-4 border-t border-border/70 pt-5">
                <LookingForCompanyPanel event={event} accent={accent} darkSurface={panelDark} />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-xs font-bold text-ink-muted tracking-wide">
                    {t('Ομάδες για αυτή την εκδήλωση', 'Groups for this event')}
                  </h2>
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted tabular-nums">
                    <Ticket className="h-3.5 w-3.5" aria-hidden />
                    {Math.max(0, spotsLeftEvent)} {t('θέσεις έμειναν', 'spots left')}
                  </span>
                </div>

                {(eventGroups.length > 0 || groupSizeFilter !== 'All' || discountFilter) && (
                  <div className="flex flex-wrap gap-2">
                    <AppSelect
                      ariaLabel={t('Μέγεθος ομάδας', 'Group size')}
                      value={groupSizeFilter}
                      onValueChange={(v) => setGroupSizeFilter(v as typeof groupSizeFilter)}
                      className="filter-select bg-surface border border-border"
                      options={[
                        { value: 'All', label: t('Όλα τα μεγέθη', 'Any Size') },
                        { value: '3', label: t('3 Μέλη', '3 Members') },
                        { value: '4', label: t('4 Μέλη', '4 Members') },
                        { value: '5', label: t('5 Μέλη', '5 Members') },
                        { value: '6+', label: t('6+ Μέλη', '6+ Members') },
                      ]}
                    />
                    {event.isPaid && event.groupDiscount && (
                      <button
                        type="button"
                        onClick={() => setDiscountFilter(!discountFilter)}
                        className={cn(
                          'text-xs px-3 py-1.5 rounded-lg border font-medium transition-colors',
                          discountFilter
                            ? 'bg-emerald-100 border-emerald-300 text-emerald-800 dark:bg-emerald-900/40 dark:border-emerald-700 dark:text-emerald-300'
                            : 'bg-surface border-border text-ink-muted hover:bg-ink/5',
                        )}
                      >
                        {t('Μόνο με έκπτωση', 'Discount Only')}
                      </button>
                    )}
                  </div>
                )}

                {eventGroups.length === 0 ? (
                  <div className="text-xs text-ink-muted bg-surface p-4 rounded-2xl text-center border border-dashed border-border font-medium">
                    {t('Δεν υπάρχουν ομάδες ακόμα. Ξεκίνα εσύ την πρώτη!', 'No groups forming yet. Be the first to start one!')}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    {eventGroups.map((group) => (
                      <EventDetailGroupCard
                        key={group.id}
                        group={group}
                        event={event}
                        navigate={navigate}
                        accent={accent}
                        darkSurface={panelDark}
                      />
                    ))}
                  </div>
                )}

                {!myGroupForEvent && !isFull && !isWaitlisted && (
                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={onJoinWaitlist}
                      className="text-xs font-medium text-ink-muted underline underline-offset-2 hover:text-ink"
                    >
                      {t('Ή μπες στη λίστα αναμονής για επόμενη ημερομηνία', 'Or join the waitlist for future slots')}
                    </button>
                  </div>
                )}
              </div>
            )}

            <EventDetailReliabilityNote accent={accent} darkSurface={panelDark} />
            <RelatedEventsCarousel event={event} />
          </div>
        )}
      </section>
    </div>
  );
}
