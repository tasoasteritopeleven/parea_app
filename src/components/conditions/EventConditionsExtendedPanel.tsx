import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  CalendarClock,
  Car,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Droplets,
  ExternalLink,
  Footprints,
  LocateFixed,
  Lock,
  Sunrise,
  Sunset,
  Thermometer,
  Users,
  Wind,
} from 'lucide-react';
import { useStore } from '../../store';
import { useChatStore } from '../../store/chatStore';
import { canOpenConversation } from '../../lib/chatPermissions';
import { dateProposalMessage } from '../../lib/conditions/dateProposal';
import { chatSendError } from '../../lib/chatSend';
import { useLanguage } from '../../lib/i18n';
import { cn } from '../../lib/utils';
import { countNoun } from '../../lib/plural';
import { formatPlanWhen } from '../../lib/dateLocale';
import { getEventDateRange } from '../../lib/eventCalendarExport';
import { isLiveCatalogEvent } from '../../lib/eventDisplay';
import { parseDurationHours } from '../../lib/miniOutings';
import { buildAdvice, isWet, rainAdjustedLeaveBy, rainDelayMinutes } from '../../lib/conditions/advice';
import { attendanceChange, eventAttendance, markAttendanceSeen } from '../../lib/conditions/attendance';
import { suggestSlots } from '../../lib/conditions/reschedule';
import { eventSetting, SETTING_LABEL } from '../../lib/conditions/setting';
import { leaveBy, trafficLevel, TRAFFIC_LABEL, type TrafficLevel } from '../../lib/conditions/traffic';
import { assessVenueParking, type ParkingDifficulty } from '../../lib/conditions/transport';
import {
  dayOf,
  daysUntilForecast,
  forecastAt,
  hourKey,
  weatherKind,
  WEATHER_LABEL,
  worstHourBetween,
} from '../../lib/conditions/weather';
import {
  buildExtendedTips,
  computeEventReadiness,
  eventWindowHours,
  trafficWindowPoints,
} from '../../lib/conditions/readiness';
import { useForecast, useMyLocation, useTravelTime } from '../../hooks/useConditions';
import type { CoverTone } from '../../lib/coverTone';
import {
  detectPlanBTrigger,
  type BackupEventSuggestion,
  type PlanBTrigger,
} from '../../lib/conditions/backupPlan';
import type { Event } from '../../types';
import type { ConditionsSectionId } from '../../types/chat';
import { WeatherIcon } from './WeatherIcon';
import { PreEventChecklistCard } from './PreEventChecklistCard';
import { TransportParkingCard } from './TransportParkingCard';
import { OutingCostCard } from './OutingCostCard';
import { VibeEnergyCard } from './VibeEnergyCard';
import { BackupPlanCard } from './BackupPlanCard';

const hm = (d: Date) =>
  `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

const formatClockIso = (iso?: string) => {
  if (!iso || iso.length < 16) return null;
  return iso.slice(11, 16);
};

type ScoreBand = 'high' | 'moderate' | 'low';

const BAND_TEXT: Record<ScoreBand, string> = {
  high: 'text-emerald-700 dark:text-emerald-400',
  moderate: 'text-amber-700 dark:text-amber-400',
  low: 'text-rose-700 dark:text-rose-400',
};

const BAND_DOT: Record<ScoreBand, string> = {
  high: 'bg-emerald-500',
  moderate: 'bg-amber-500',
  low: 'bg-rose-500',
};

const BAND_STROKE: Record<ScoreBand, string> = {
  high: 'stroke-emerald-500',
  moderate: 'stroke-amber-500',
  low: 'stroke-rose-500',
};

const BAND_HERO_SURFACE: Record<ScoreBand, string> = {
  high: 'border-emerald-500/30 bg-surface-raised/85 shadow-soft backdrop-blur-md',
  moderate: 'border-amber-500/30 bg-surface-raised/85 shadow-soft backdrop-blur-md',
  low: 'border-rose-500/30 bg-surface-raised/85 shadow-soft backdrop-blur-md',
};

const TRAFFIC_TEXT: Record<TrafficLevel, string> = {
  light: 'text-emerald-700 dark:text-emerald-400',
  moderate: 'text-amber-700 dark:text-amber-400',
  heavy: 'text-rose-700 dark:text-rose-400',
};

const TRAFFIC_DOT: Record<TrafficLevel, string> = {
  light: 'bg-emerald-500',
  moderate: 'bg-amber-500',
  heavy: 'bg-rose-500',
};

const PARKING_TEXT: Record<ParkingDifficulty, string> = {
  easy: 'text-emerald-700 dark:text-emerald-400',
  moderate: 'text-amber-700 dark:text-amber-400',
  hard: 'text-rose-700 dark:text-rose-400',
};

const FACTOR_SHORT: Record<'weather' | 'access' | 'attendance', { el: string; en: string }> = {
  weather: { el: 'Καιρός', en: 'Weather' },
  access: { el: 'Πρόσβαση', en: 'Access' },
  attendance: { el: 'Παρέα', en: 'Group' },
};

/** Precision circular readiness gauge sized proportionally to card rhythm. */
function ReadinessRing({ score, band }: { score: number; band: ScoreBand }) {
  const radius = 22;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (Math.max(0, Math.min(100, score)) / 100) * circumference;

  return (
    <div
      className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-surface-raised shadow-soft"
      aria-hidden
    >
      <svg className="h-14 w-14 -rotate-90" viewBox="0 0 54 54">
        <circle
          cx="27"
          cy="27"
          r={radius}
          fill="none"
          strokeWidth="4"
          className="stroke-border/80"
        />
        <circle
          cx="27"
          cy="27"
          r={radius}
          fill="none"
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className={cn('transition-all duration-500 ease-out', BAND_STROKE[band])}
        />
      </svg>
      <span className={cn('absolute text-base font-extrabold tabular-nums tracking-tight', BAND_TEXT[band])}>
        {score}%
      </span>
    </div>
  );
}

/**
 * Extended edition of «Πριν πας» — tightly proportioned compact typographic scale
 * (text-2xs → text-2xl) with symmetric centering and balanced visual density.
 */
export function EventConditionsExtendedPanel({
  event,
  compact = false,
  onPhotoFooter = false,
  coverTone,
  focusSection,
  deepLinkNonce,
  onCompareBackups,
}: {
  event: Event;
  compact?: boolean;
  onPhotoFooter?: boolean;
  coverTone?: CoverTone;
  focusSection?: ConditionsSectionId;
  deepLinkNonce?: number;
  onCompareBackups?: (
    backups: BackupEventSuggestion[],
    trigger: PlanBTrigger,
    rainChance?: number | null,
  ) => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [highlightedSection, setHighlightedSection] = useState<ConditionsSectionId | null>(null);
  const { t, language } = useLanguage();
  const me = useStore((s) => s.currentUser);
  const users = useStore((s) => s.users);
  const groups = useStore((s) => s.groups);
  const events = useStore((s) => s.events);
  const userSettings = useStore((s) => s.userSettings);
  const availabilityHere = useStore((s) => s.eventAvailability[event.id]);
  const setEventAvailability = useStore((s) => s.setEventAvailability);
  const rescheduleEvent = useStore((s) => s.rescheduleEvent);
  const companyJoinRequests = useStore((s) => s.companyJoinRequests);
  const blockedUserIds = useStore((s) => s.blockedUserIds);
  const ensureConversation = useChatStore((s) => s.ensureEventGroupConversation);
  const sendRichMessage = useChatStore((s) => s.sendRichMessage);

  const setting = eventSetting(event);
  const { start, end } = useMemo(() => {
    const r = getEventDateRange(event);
    const s = r?.start ?? null;
    const e =
      r?.end ?? (s ? new Date(s.getTime() + parseDurationHours(event.duration) * 3_600_000) : null);
    return { start: s, end: e };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event.date, event.time, event.duration]);
  const coords =
    typeof event.lat === 'number' && typeof event.lng === 'number'
      ? { lat: event.lat, lng: event.lng }
      : null;

  const { forecast, status } = useForecast(coords?.lat, coords?.lng);
  const location = useMyLocation();
  const travel = useTravelTime(location.position, coords, start);
  const { forecast: originForecast } = useForecast(location.position?.lat, location.position?.lng);

  const hour = start && end ? worstHourBetween(forecast, start, end) : null;
  const day = start ? dayOf(forecast, start) : null;
  const waitDays = start ? daysUntilForecast(start) : 0;

  const firstLeave = travel && start ? leaveBy(start, travel.minutes) : null;
  const originHour = firstLeave ? forecastAt(originForecast, firstLeave) : null;
  const rainExtra = rainDelayMinutes(travel, isWet(originHour) || isWet(hour));
  const leave = travel && start ? rainAdjustedLeaveBy(start, travel, hour, originHour) : null;

  const cancelled = !isLiveCatalogEvent(event);
  const attendance = eventAttendance(event, groups);
  const activeGroups = groups.filter((g) => g.eventId === event.id && g.status !== 'cancelled');
  const confirmedGroups = activeGroups.filter((g) => g.status === 'confirmed').length;
  const pendingGroups = activeGroups.filter((g) => g.status === 'pending').length;
  const interestedIds = [...new Set(groups.filter((g) => g.eventId === event.id).flatMap((g) => g.members))];
  const change = useMemo(() => attendanceChange(event.id, attendance.going), [event.id, attendance.going]);
  useEffect(() => () => markAttendanceSeen(event.id, attendance.going), [event.id, attendance.going]);

  const myGroup = me
    ? groups.find(
        (g) =>
          g.eventId === event.id &&
          g.members.includes(me.id) &&
          (cancelled || g.status === 'pending' || g.status === 'confirmed'),
      )
    : undefined;
  const isOrganizer = Boolean(me && event.organizerId === me.id);
  const groupNeeds =
    !cancelled && myGroup && myGroup.status === 'pending'
      ? Math.max(0, myGroup.targetSize - myGroup.members.length)
      : 0;

  const advice = start
    ? buildAdvice({ setting, hour, day, start, end, travel, originHour, leaveAt: leave, groupNeeds })
    : null;
  const readiness = start
    ? computeEventReadiness({ cancelled, setting, hour, originHour, travel, attendance, start })
    : null;
  const timelineHours = useMemo(
    () => (start && end ? eventWindowHours(forecast, start, end) : []),
    [forecast, start, end],
  );
  const trafficPoints = useMemo(
    () => (start ? trafficWindowPoints(start, leave) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [event.date, event.time, leave?.getTime()],
  );
  const extendedTips = useMemo(
    () =>
      start
        ? buildExtendedTips({
            baseTips: advice?.tips ?? [],
            setting,
            hour,
            originHour,
            day,
            travel,
            start,
            end,
          })
        : [],
    [advice, setting, hour, originHour, day, travel, start, end],
  );

  const myDefaultSlots = [...(userSettings.availability ?? []), ...(me?.discoveryPrefs?.schedule ?? [])];
  const mySlots = (me && availabilityHere?.[me.id]) ?? myDefaultSlots;
  const interestedKey = interestedIds.join(',');
  const mySlotsKey = mySlots.join(',');
  const autoOpenReschedule = Boolean(cancelled || advice?.weatherRisk);
  const [rescheduleOpen, setRescheduleOpen] = useState(autoOpenReschedule || focusSection === 'dates');
  useEffect(() => {
    if (autoOpenReschedule || focusSection === 'dates') setRescheduleOpen(true);
  }, [autoOpenReschedule, focusSection, deepLinkNonce]);

  useEffect(() => {
    if (!focusSection || !deepLinkNonce) return;
    setHighlightedSection(focusSection);
    const scrollTimer = window.setTimeout(() => {
      const target = rootRef.current?.querySelector(`[data-conditions-section="${focusSection}"]`);
      if (target instanceof HTMLElement) {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 150);
    const clearTimer = window.setTimeout(() => {
      setHighlightedSection((prev) => (prev === focusSection ? null : prev));
    }, 1900);
    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearTimer);
    };
  }, [focusSection, deepLinkNonce]);

  const alternatives = useMemo(() => {
    if (!start || (!rescheduleOpen && !autoOpenReschedule)) return [];
    const people = interestedIds.map(
      (id) =>
        availabilityHere?.[id] ??
        (id === me?.id ? mySlots : users.find((u) => u.id === id)?.discoveryPrefs?.schedule),
    );
    if (me && !interestedIds.includes(me.id)) people.push(mySlots);
    const busy = me
      ? groups
          .filter((g) => g.members.includes(me.id) && g.eventId !== event.id && g.status !== 'cancelled')
          .map((g) => events.find((e) => e.id === g.eventId))
          .map((e) => (e ? getEventDateRange(e) : null))
          .filter((r): r is { start: Date; end: Date } => Boolean(r))
      : [];
    return suggestSlots({
      start,
      durationHours: parseDurationHours(event.duration),
      setting,
      forecast,
      people,
      busy,
      count: compact ? 3 : 4,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    rescheduleOpen,
    autoOpenReschedule,
    start,
    event.id,
    event.duration,
    compact,
    groups,
    me,
    interestedKey,
    mySlotsKey,
    availabilityHere,
    users,
    events,
    setting,
    forecast,
  ]);

  if (setting === 'online' || !start || !readiness) return null;

  const kind = hour ? weatherKind(hour.code) : null;
  const originKind = originHour ? weatherKind(originHour.code) : null;
  const sunrise = formatClockIso(day?.sunrise);
  const sunset = formatClockIso(day?.sunset);
  const startHourKey = hourKey(start);
  const maxCap = event.maxParticipants || null;
  const fillPct = maxCap ? Math.min(100, Math.round((attendance.going / maxCap) * 100)) : null;
  const maxSlotScore = (setting === 'outdoor' ? 0.45 : 0.15) + 0.4 + 0.15 + 0.05;

  const directionsHref = coords
    ? `https://www.google.com/maps/dir/?api=1&destination=${coords.lat},${coords.lng}${
        travel?.mode === 'walk' ? '&travelmode=walking' : '&travelmode=driving'
      }`
    : null;

  const toggleSlot = (slot: string) => {
    if (!me) return;
    const next = mySlots.includes(slot) ? mySlots.filter((x) => x !== slot) : [...new Set([...mySlots, slot])];
    setEventAvailability(event.id, me.id, next);
  };

  const proposeToGroup = () => {
    if (!me || !myGroup || alternatives.length === 0) return;
    const conversationId = ensureConversation({
      groupId: myGroup.id,
      eventId: event.id,
      title: event.title,
      participantUserIds: myGroup.members,
      selfUserId: me.id,
    });
    const conv = useChatStore.getState().conversations.find((c) => c.id === conversationId);
    if (!conv) return;
    const perm = canOpenConversation(me, conv, { groups, companyJoinRequests, blockedUserIds });
    if (!perm.canSend) {
      toast.error(
        perm.reasonIfLocked
          ? t(perm.reasonIfLocked.el, perm.reasonIfLocked.en)
          : t('Η συνομιλία είναι κλειδωμένη', 'Conversation is locked'),
      );
      return;
    }
    const question = t(`Νέα ημερομηνία για «${event.title}»;`, `New date for “${event.title}”?`);
    const dateLabels = alternatives.map((s) =>
      formatPlanWhen(hourKey(s.start).slice(0, 10), hm(s.start), language),
    );
    const { body, options } = dateProposalMessage(question, dateLabels);
    const sent = sendRichMessage({
      conversationId,
      senderId: me.id,
      body,
      type: 'poll',
      poll: {
        id: `poll_${Date.now()}`,
        question,
        options,
      },
    });
    const sendErr = chatSendError(sent);
    if (sendErr) {
      toast.error(t(sendErr.el, sendErr.en));
      return;
    }
    toast.success(t('Η ψηφοφορία μπήκε στη συνομιλία της παρέας', 'The poll is in your group chat'));
  };

  const moveTo = (when: Date) => {
    rescheduleEvent(event.id, hourKey(when).slice(0, 10), hm(when));
    toast.success(
      t('Η εκδήλωση μεταφέρθηκε. Οι παρέες θα επιβεβαιώσουν ξανά.', 'The event was moved. Groups will confirm again.'),
    );
  };

  const sourceLabel = travel
    ? travel.source === 'live_traffic'
      ? t('ζωντανή κίνηση', 'live traffic')
      : travel.source === 'typical_traffic'
        ? t('τυπική κίνηση ώρας', 'typical hour traffic')
        : t('εκτίμηση απόστασης', 'distance estimate')
    : t('τυπική καμπύλη ώρας', 'typical hour curve');

  const bandTitle =
    readiness.band === 'high'
      ? t('Υψηλή ετοιμότητα', 'High readiness')
      : readiness.band === 'moderate'
        ? t('Μέτρια ετοιμότητα', 'Moderate readiness')
        : t('Αυξημένος κίνδυνος', 'Elevated risk');

  const ringCls = (id: ConditionsSectionId) =>
    highlightedSection === id ? 'rounded-2xl ring-2 ring-accent ring-offset-2 ring-offset-surface transition-shadow duration-300' : '';

  return (
    <div ref={rootRef} className="space-y-3" data-event-conditions-extended="" data-cover-tone={coverTone}>
      {/* 1. Atmospheric Hero Readiness Card */}
      {cancelled ? (
        <div
          data-conditions-section="readiness"
          className={cn(
            'rounded-2xl border border-rose-500/30 bg-surface-raised/85 p-3.5 text-center shadow-soft backdrop-blur-md',
            ringCls('readiness'),
          )}
        >
          <div className="inline-flex items-center justify-center gap-1.5">
            <span className="h-2 w-2 shrink-0 rounded-full bg-rose-500" aria-hidden />
            <p className="text-xs font-bold text-rose-800 dark:text-rose-300">
              {t('Η εκδήλωση ακυρώθηκε', 'This event was cancelled')}
            </p>
          </div>
          <p className="mt-1 text-xs font-medium leading-snug text-ink">
            {t(readiness.summaryEl, readiness.summaryEn)}
          </p>
        </div>
      ) : (
        <div
          data-conditions-section="readiness"
          className={cn('rounded-2xl border p-3.5', BAND_HERO_SURFACE[readiness.band], ringCls('readiness'))}
        >
          <div className="flex items-center gap-3">
            <ReadinessRing score={readiness.overall} band={readiness.band} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                <span className={cn('inline-flex items-center gap-1.5 text-xs font-semibold', BAND_TEXT[readiness.band])}>
                  <span className={cn('h-1.5 w-1.5 rounded-full', BAND_DOT[readiness.band])} aria-hidden />
                  {bandTitle}
                </span>
                <span className="text-2xs font-medium text-ink-muted">
                  {t(SETTING_LABEL[setting].el, SETTING_LABEL[setting].en)}
                </span>
              </div>
              <p className="mt-1 text-xs font-medium leading-snug text-ink">
                {t(readiness.summaryEl, readiness.summaryEn)}
              </p>
            </div>
          </div>

          {/* 3-Pillar Centered Hairline Stack */}
          <div className="mt-3 grid grid-cols-3 divide-x divide-border/80 border-t border-border/80 pt-2.5">
            {readiness.factors.map((f, idx) => {
              const fBand: ScoreBand = f.score >= 75 ? 'high' : f.score >= 50 ? 'moderate' : 'low';
              return (
                <div
                  key={f.id}
                  className={cn(
                    'flex min-w-0 flex-col items-center text-center',
                    idx === 0 ? 'pr-1.5' : idx === 1 ? 'px-1.5' : 'pl-1.5',
                  )}
                >
                  <span className="inline-flex items-center gap-1 text-2xs font-medium text-ink-muted">
                    <span className={cn('h-1.5 w-1.5 rounded-full', BAND_DOT[fBand])} aria-hidden />
                    {t(FACTOR_SHORT[f.id].el, FACTOR_SHORT[f.id].en)}
                  </span>
                  <span className={cn('mt-0.5 text-sm font-bold leading-tight tabular-nums', BAND_TEXT[fBand])}>
                    {f.score}%
                  </span>
                  <p
                    className="mt-0.5 w-full truncate text-2xs font-medium text-ink-muted tabular-nums"
                    title={t(f.detailEl, f.detailEn)}
                  >
                    {t(f.detailEl, f.detailEn)}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 1.5. Urgent Automatic Plan B when cancelled or facing weather risk */}
      {(() => {
        const urgentTrigger = detectPlanBTrigger({
          event,
          setting,
          hour,
          weatherRisk: advice?.weatherRisk,
        });
        if (!urgentTrigger) return null;
        return (
          <div data-conditions-section="plan_b" className={ringCls('plan_b')}>
            <BackupPlanCard
              event={event}
              allEvents={events}
              groups={groups}
              trigger={urgentTrigger}
              origin={location.position}
              rainChance={hour?.rainChance ?? null}
              myGroup={myGroup}
              me={me}
              companyJoinRequests={companyJoinRequests}
              blockedUserIds={blockedUserIds}
              onCompareBackups={onCompareBackups}
              forceOpen={focusSection === 'plan_b'}
            />
          </div>
        );
      })()}

      {/* 2. Contrasting 2-Column Bento: Ambient Weather + Elevated Commute */}
      {!cancelled && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {/* Weather Tile — frosted glass surface */}
          <div
            data-conditions-section="weather"
            className={cn(
              'flex flex-col justify-between gap-3 rounded-2xl border border-border/75 bg-surface-raised/85 p-3.5 shadow-soft backdrop-blur-md',
              ringCls('weather'),
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
                <Thermometer className="h-3.5 w-3.5 text-accent" aria-hidden />
                {t('Καιρός στον χώρο', 'Weather at venue')}
              </h3>
              {day && (
                <span className="text-2xs font-semibold tabular-nums text-ink-muted">
                  {day.minC}° / {day.maxC}°
                </span>
              )}
            </div>

            {hour && kind ? (
              <>
                <div className="flex items-center justify-center gap-3 py-0.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-surface-raised shadow-soft">
                    <WeatherIcon kind={kind} isDay={hour.isDay} className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-2xl font-extrabold leading-none tracking-tight tabular-nums text-ink">
                        {hour.tempC}°
                      </span>
                      <span className="truncate text-sm font-semibold text-ink">
                        {t(WEATHER_LABEL[kind].el, WEATHER_LABEL[kind].en)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-2xs font-medium text-ink-muted tabular-nums">
                      {t('Αίσθηση', 'Feels like')} {hour.feelsC}°C
                    </p>
                  </div>
                </div>

                {/* Centered 3-Stat Strip (uniform text-xs bold values) */}
                <div className="grid grid-cols-3 divide-x divide-border/80 border-t border-border/80 pt-2.5 text-center tabular-nums">
                  <div className="flex flex-col items-center px-1">
                    <span className="inline-flex items-center gap-1 text-2xs font-medium text-ink-muted">
                      <Droplets className="h-3 w-3 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden />
                      {t('Βροχή', 'Rain')}
                    </span>
                    <p className="mt-0.5 text-xs font-bold text-ink">
                      {hour.rainChance}%
                      {hour.rainMm > 0 && (
                        <span className="ml-0.5 text-2xs font-medium text-ink-muted">
                          · {hour.rainMm.toFixed(1)}
                        </span>
                      )}
                    </p>
                  </div>

                  <div className="flex flex-col items-center px-1">
                    <span className="inline-flex items-center gap-1 text-2xs font-medium text-ink-muted">
                      <Wind className="h-3 w-3 shrink-0 text-ink-muted" aria-hidden />
                      {t('Άνεμος', 'Wind')}
                    </span>
                    <p className="mt-0.5 text-xs font-bold text-ink">
                      {hour.windKmh}{' '}
                      <span className="text-2xs font-medium text-ink-muted">km/h</span>
                    </p>
                  </div>

                  <div className="flex flex-col items-center px-1">
                    <span className="inline-flex items-center gap-1 text-2xs font-medium text-ink-muted">
                      <Sunrise className="h-3 w-3 shrink-0 text-amber-500" aria-hidden />
                      {t('Φως', 'Light')}
                    </span>
                    <p className="mt-0.5 truncate text-xs font-bold text-ink">
                      {sunrise && sunset ? (
                        `${sunrise}–${sunset}`
                      ) : sunrise ? (
                        sunrise
                      ) : sunset ? (
                        <span className="inline-flex items-center gap-0.5">
                          <Sunset className="h-3 w-3 text-orange-500" aria-hidden />
                          {sunset}
                        </span>
                      ) : (
                        '—'
                      )}
                    </p>
                  </div>
                </div>

                {/* Origin weather comparison when user enabled location */}
                {originHour && originKind && (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-border/60 bg-surface-raised/90 px-2.5 py-1.5 text-2xs">
                    <span className="font-medium text-ink-muted">
                      {t('Αφετηρία σου', 'Your start')}
                      {leave ? ` (${hm(leave)})` : ''}
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-semibold tabular-nums text-ink">
                      <WeatherIcon kind={originKind} isDay={originHour.isDay} className="h-3.5 w-3.5" />
                      {originHour.tempC}° · {originHour.rainChance}%
                    </span>
                  </div>
                )}
              </>
            ) : waitDays > 0 ? (
              <p className="my-auto text-center text-xs font-medium leading-snug text-ink">
                {t(
                  `Η ωριαία πρόγνωση θα είναι διαθέσιμη σε ${countNoun(waitDays, 'μέρα', 'μέρες')}.`,
                  `Hourly forecast will be ready in ${countNoun(waitDays, 'day', 'days')}.`,
                )}
              </p>
            ) : status === 'loading' ? (
              <div role="status" className="h-20 animate-pulse rounded-xl bg-surface-raised">
                <span className="sr-only">{t('Φόρτωση αναλυτικού καιρού', 'Loading detailed weather')}</span>
              </div>
            ) : (
              <p className="my-auto text-center text-xs font-medium text-ink-muted">
                {t('Η πρόγνωση δεν είναι διαθέσιμη αυτή τη στιγμή.', 'Weather forecast is unavailable right now.')}
              </p>
            )}
          </div>

          {/* Commute & Departure Tile — frosted glass surface */}
          <div
            data-conditions-section="commute"
            className={cn(
              'flex flex-col justify-between gap-3 rounded-2xl border border-border/75 bg-surface-raised/85 p-3.5 shadow-soft backdrop-blur-md',
              ringCls('commute'),
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
                {travel?.mode === 'walk' ? (
                  <Footprints className="h-3.5 w-3.5 text-accent" aria-hidden />
                ) : (
                  <Car className="h-3.5 w-3.5 text-accent" aria-hidden />
                )}
                {t('Διαδρομή', 'Commute')}
              </h3>
              <span className="inline-flex items-center gap-1 text-2xs font-medium text-ink-muted">
                <Lock className="h-3 w-3" aria-hidden />
                {t('Μόνο εσύ', 'Private')}
              </span>
            </div>

            {!coords ? (
              <p className="my-auto text-center text-xs font-medium leading-snug text-ink-muted">
                {t('Το ακριβές σημείο θα εμφανιστεί μόλις επιβεβαιωθεί η παρέα.', 'The exact spot unlocks once the group confirms.')}
              </p>
            ) : location.status === 'on' && travel && leave ? (
              <>
                <div className="text-center">
                  <span className="text-2xs font-medium text-ink-muted">
                    {t('Ιδανική αναχώρηση', 'Recommended leave-by')}
                  </span>
                  <div className="mt-1 flex items-baseline justify-center gap-1.5">
                    <span className="inline-flex items-center gap-1.5 text-2xl font-extrabold leading-none tracking-tight tabular-nums text-ink">
                      <Clock className="h-4 w-4 text-accent" aria-hidden />
                      {hm(leave)}
                    </span>
                    <span className="text-2xs font-medium text-ink-muted">
                      {t('+10′ περιθώριο', '+10m buffer')}
                    </span>
                  </div>
                </div>

                <div className="border-t border-border/80 pt-2 text-center text-xs font-medium text-ink-muted tabular-nums">
                  <p className="font-semibold text-ink">
                    ~{travel.minutes + rainExtra}′ · {travel.mode === 'walk' ? t('Περπάτημα', 'Walking') : t('Οδήγηση', 'Driving')} ({travel.km.toFixed(1)} km)
                  </p>
                  {travel.mode === 'drive' && (() => {
                    const p = assessVenueParking(event, start);
                    return (
                      <p className={cn('mt-0.5 text-2xs font-semibold', PARKING_TEXT[p.difficulty])}>
                        {t(p.labelEl, p.labelEn)} (+{p.extraMinutes}′)
                      </p>
                    );
                  })()}
                  {rainExtra > 0 && (
                    <p className="mt-0.5 text-2xs text-sky-700 dark:text-sky-300">
                      {t(`Περιλαμβάνει +${rainExtra}′ λόγω βροχής`, `Includes +${rainExtra}m rain buffer`)}
                    </p>
                  )}
                </div>

                {directionsHref && (
                  <a
                    href={directionsHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="tap-area inline-flex min-h-8 w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-ink transition-colors hover:border-accent/40 hover:text-accent-strong"
                  >
                    <Compass className="h-3.5 w-3.5 text-accent" aria-hidden />
                    {t('Οδηγίες διαδρομής', 'Get directions')}
                    <ExternalLink className="h-3 w-3 opacity-65" aria-hidden />
                  </a>
                )}
              </>
            ) : (
              <div className="flex flex-1 flex-col justify-between gap-2.5 text-center">
                <div className="px-1">
                  <p className="text-xs font-semibold leading-snug text-ink">
                    {t('Υπολόγισε πότε να φύγεις', 'Know when to leave')}
                  </p>
                  <p className="mt-1 text-2xs font-medium leading-relaxed text-ink-muted">
                    {location.status === 'denied'
                      ? t('Η τοποθεσία είναι αποκλεισμένη στον browser σου.', 'Location access is blocked in your browser.')
                      : t('Ιδιωτικός υπολογισμός από το σημείο σου — δεν φαίνεται σε άλλους.', 'Calculated privately from your spot — never shared.')}
                  </p>
                </div>

                {location.status !== 'unsupported' && (
                  <button
                    type="button"
                    onClick={location.enable}
                    disabled={location.status === 'asking'}
                    className="tap-area inline-flex min-h-8 w-full items-center justify-center gap-1.5 rounded-xl bg-accent px-3 text-xs font-semibold text-accent-fg shadow-soft transition-colors hover:bg-accent-strong disabled:opacity-60"
                  >
                    <LocateFixed className="h-3.5 w-3.5" aria-hidden />
                    {location.status === 'asking'
                      ? t('Περιμένω άδεια…', 'Waiting…')
                      : t('Υπολογισμός από εμένα', 'Calculate from me')}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2.5. Transport Mode & Parking Comparison (Drive vs Transit vs Walk) */}
      {!cancelled && (
        <div data-conditions-section="transport" className={ringCls('transport')}>
          <TransportParkingCard
            event={event}
            origin={location.position}
            travel={travel}
            start={start}
            wet={isWet(originHour) || isWet(hour)}
            locationStatus={location.status}
            onEnableLocation={location.enable}
            myGroup={myGroup}
            me={me}
            groups={groups}
            companyJoinRequests={companyJoinRequests}
            blockedUserIds={blockedUserIds}
          />
        </div>
      )}

      {/* 2.7. Realistic Total Outing Cost Breakdown */}
      {!cancelled && (
        <div data-conditions-section="cost" className={ringCls('cost')}>
          <OutingCostCard
            event={event}
            origin={location.position}
            travel={travel}
            start={start}
            groups={groups}
            users={users}
            selfUserId={me?.id ?? null}
          />
        </div>
      )}

      {/* 3. Visual Timelines: Equal-Height Hourly Ribbon + Aligned 3-Node Traffic Stepper */}
      {!cancelled && (
        <div className="space-y-3.5 rounded-2xl border border-border/75 bg-surface-raised/85 p-3.5 shadow-soft backdrop-blur-md">
          {timelineHours.length > 1 && (
            <div data-conditions-section="hourly" className={cn('space-y-2', ringCls('hourly'))}>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-ink-muted">
                  {t('Ωριαία εξέλιξη καιρού', 'Hourly weather outlook')}
                </h3>
                <span className="text-2xs font-medium text-ink-muted">
                  {t('1 ώρα πριν → λήξη', '1h before → end')}
                </span>
              </div>

              <ol
                // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
                tabIndex={0}
                data-horizontal-scroll=""
                aria-label={t('Ωριαία εξέλιξη καιρού εκδήλωσης', 'Event hourly weather timeline')}
                className="scrollbar-hide -mx-1 flex snap-x items-stretch gap-2 overflow-x-auto px-1 pb-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                {timelineHours.map((h) => {
                  const k = weatherKind(h.code);
                  const isStartHour = h.time === startHourKey;
                  return (
                    <li
                      key={h.time}
                      {...(isStartHour ? { 'data-start-hour': '' } : {})}
                      className={cn(
                        'flex min-w-[4.4rem] flex-1 snap-start flex-col items-center justify-between gap-1 rounded-xl border px-2 py-2 text-center tabular-nums transition-colors',
                        isStartHour
                          ? 'border-accent/60 bg-accent-soft text-ink shadow-soft'
                          : 'border-border/60 bg-surface-raised text-ink',
                      )}
                    >
                      <span
                        className={cn(
                          'text-2xs font-semibold leading-none',
                          isStartHour ? 'text-ink' : 'text-ink-muted',
                        )}
                      >
                        {isStartHour ? t('Έναρξη', 'Start') : h.time.slice(11, 16)}
                      </span>
                      {isStartHour && (
                        <span className="text-2xs font-medium leading-none text-ink">
                          {h.time.slice(11, 16)}
                        </span>
                      )}
                      <WeatherIcon kind={k} isDay={h.isDay} className="my-0.5 h-4 w-4" />
                      <span className="text-sm font-bold leading-none text-ink">{h.tempC}°</span>
                      <span
                        className={cn(
                          'inline-flex items-center gap-0.5 text-2xs font-medium leading-none',
                          h.rainChance >= 35
                            ? 'text-sky-700 dark:text-sky-300'
                            : isStartHour
                              ? 'text-ink'
                              : 'text-ink-muted',
                        )}
                      >
                        <Droplets className="h-2.5 w-2.5 opacity-80" aria-hidden />
                        {h.rainChance}%
                      </span>
                    </li>
                  );
                })}
              </ol>
            </div>
          )}

          {/* 3-Node Connected Traffic Curve (exact dot-center hairline alignment) */}
          <div
            data-conditions-section="traffic"
            className={cn(
              timelineHours.length > 1 && 'border-t border-border/80 pt-3',
              ringCls('traffic'),
            )}
          >
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-ink-muted">
                {t('Κίνηση στους δρόμους', 'Road traffic curve')}
              </h3>
              <span className="text-2xs font-medium text-ink-muted">{sourceLabel}</span>
            </div>

            <div className="relative grid grid-cols-3 gap-2">
              {/* Exactly centered through py-2 (8px) + half of h-2.5 (5px) = 13px */}
              <div
                className="pointer-events-none absolute left-[16.66%] right-[16.66%] top-[13px] h-px bg-border-strong"
                aria-hidden
              />
              {trafficPoints.map((pt) => {
                const isDepart = pt.id === 'depart';
                return (
                  <div
                    key={pt.id}
                    className={cn(
                      'relative flex flex-col items-center rounded-xl px-1 py-2 text-center',
                      isDepart && 'bg-surface-raised/90 shadow-soft',
                    )}
                  >
                    <span
                      className={cn(
                        'relative z-10 h-2.5 w-2.5 rounded-full ring-4',
                        isDepart ? 'ring-surface-raised' : 'ring-surface',
                        TRAFFIC_DOT[pt.level],
                      )}
                      aria-hidden
                    />
                    <span className="mt-1.5 text-xs font-bold tabular-nums text-ink">
                      {hm(pt.time)}
                    </span>
                    <span className="text-2xs font-medium text-ink-muted">
                      {t(pt.labelEl, pt.labelEn)}
                    </span>
                    <span className={cn('mt-0.5 text-2xs font-semibold leading-tight', TRAFFIC_TEXT[pt.level])}>
                      {t(TRAFFIC_LABEL[pt.level].el, TRAFFIC_LABEL[pt.level].en)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 4. Raised Live Attendance & Capacity */}
      <div
        data-conditions-section="attendance"
        className={cn(
          'space-y-2 rounded-2xl border border-border/80 bg-surface-raised/88 p-3.5 shadow-soft backdrop-blur-md',
          ringCls('attendance'),
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
            <Users className="h-3.5 w-3.5 text-accent" aria-hidden />
            {t('Ζωντανή συμμετοχή', 'Live attendance')}
          </h3>
          {!cancelled && change.delta !== 0 && (
            <span
              className={cn(
                'text-2xs font-semibold tabular-nums',
                change.delta > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-ink-muted',
              )}
            >
              {change.delta > 0 ? `+${change.delta}` : change.delta}{' '}
              {t('από την τελευταία επίσκεψη', 'since last visit')}
            </span>
          )}
        </div>

        <div className="flex items-baseline justify-between gap-2 tabular-nums">
          <span className="text-sm font-bold text-ink">
            {cancelled
              ? t(
                  countNoun(interestedIds.length, 'ενδιαφερόμενος', 'ενδιαφερόμενοι'),
                  countNoun(interestedIds.length, 'interested person', 'interested people'),
                )
              : t(
                  countNoun(attendance.going, 'συμμετέχων', 'συμμετέχοντες'),
                  countNoun(attendance.going, 'attendee', 'attendees'),
                )}
          </span>
          {!cancelled && attendance.seatsLeft !== null && (
            <span className="text-xs font-semibold text-accent-strong">
              {t(
                countNoun(attendance.seatsLeft, 'θέση διαθέσιμη', 'θέσεις διαθέσιμες'),
                countNoun(attendance.seatsLeft, 'spot left', 'spots left'),
              )}
            </span>
          )}
        </div>

        {!cancelled && fillPct !== null && (
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface" aria-hidden>
            <div
              className="h-full rounded-full bg-accent transition-all duration-300"
              style={{ width: `${fillPct}%` }}
            />
          </div>
        )}

        {!cancelled && (
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-2xs font-medium text-ink-muted tabular-nums">
            <span>
              {t(
                `${confirmedGroups} επιβεβαιωμένες · ${pendingGroups} σε σχηματισμό`,
                `${confirmedGroups} confirmed · ${pendingGroups} forming`,
              )}
            </span>
            {fillPct !== null && (
              <span>
                {fillPct}% ({attendance.going}/{maxCap})
              </span>
            )}
          </div>
        )}

        {!cancelled && groupNeeds > 0 && (
          <p className="text-2xs font-semibold text-ink">
            {t(
              `Η παρέα σου θέλει ${countNoun(groupNeeds, 'ακόμη άτομο', 'ακόμη άτομα')} για επιβεβαίωση.`,
              `Your group needs ${countNoun(groupNeeds, 'more person', 'more people')} to confirm.`,
            )}
          </p>
        )}
      </div>

      {/* 4.5. Vibe & Social Energy Fit */}
      {!cancelled && (
        <div data-conditions-section="vibe" className={ringCls('vibe')}>
          <VibeEnergyCard event={event} groups={groups} me={me} />
        </div>
      )}

      {/* 5. Interactive Pre-Event Checklist with Reminder & Group Split */}
      {!cancelled && (
        <div data-conditions-section="checklist" className={ringCls('checklist')}>
          <PreEventChecklistCard
            event={event}
            setting={setting}
            hour={hour}
            start={start}
            weatherTips={extendedTips}
            myGroup={myGroup}
            me={me}
            groups={groups}
            companyJoinRequests={companyJoinRequests}
            blockedUserIds={blockedUserIds}
          />
        </div>
      )}

      {/* 5.5. Proactive Plan B Backup Switch (collapsed when conditions are fine) */}
      {!detectPlanBTrigger({ event, setting, hour, weatherRisk: advice?.weatherRisk }) && (
        <div data-conditions-section="plan_b" className={ringCls('plan_b')}>
          <BackupPlanCard
            event={event}
            allEvents={events}
            groups={groups}
            trigger="proactive"
            origin={location.position}
            rainChance={hour?.rainChance ?? null}
            myGroup={myGroup}
            me={me}
            companyJoinRequests={companyJoinRequests}
            blockedUserIds={blockedUserIds}
            onCompareBackups={onCompareBackups}
            forceOpen={focusSection === 'plan_b'}
          />
        </div>
      )}

      {/* 6. Smart Alternative Dates & Hours Advisor */}
      <div
        data-conditions-section="dates"
        className={cn(
          'rounded-2xl border border-border/80 bg-surface-raised/88 p-3.5 shadow-soft backdrop-blur-md',
          ringCls('dates'),
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold text-ink">
            <CalendarClock className="h-3.5 w-3.5 text-accent" aria-hidden />
            {cancelled
              ? t('Βέλτιστες νέες ημερομηνίες', 'Best dates to reschedule')
              : advice?.weatherRisk
                ? t('Εναλλακτικές ημερομηνίες λόγω καιρού', 'Backup dates for better weather')
                : t('Εναλλακτικές ημερομηνίες', 'Alternative dates')}
          </h3>
          {!autoOpenReschedule && (
            <button
              type="button"
              onClick={() => setRescheduleOpen((v) => !v)}
              aria-expanded={rescheduleOpen}
              className="tap-area inline-flex min-h-7 items-center gap-1 rounded-full border border-border bg-surface px-2.5 text-2xs font-semibold text-ink-muted transition-colors hover:border-accent/40 hover:text-ink"
            >
              {rescheduleOpen ? (
                <>
                  {t('Απόκρυψη', 'Hide')}
                  <ChevronUp className="h-3 w-3" aria-hidden />
                </>
              ) : (
                <>
                  {t('Προτάσεις', 'Suggestions')}
                  <ChevronDown className="h-3 w-3" aria-hidden />
                </>
              )}
            </button>
          )}
        </div>

        {rescheduleOpen && (
          <div className="mt-2.5 space-y-3">
            {alternatives.length > 0 ? (
              <ol className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
                {alternatives.map((s, idx) => {
                  const slotScore = Math.min(99, Math.max(40, Math.round((s.score / maxSlotScore) * 100)));
                  const slotTraffic = trafficLevel(s.trafficFactor);
                  const isTop = idx === 0;
                  return (
                    <li
                      key={s.start.toISOString()}
                      className={cn(
                        'flex items-center justify-between gap-2.5 px-3 py-2',
                        isTop && 'bg-accent-soft/45',
                      )}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={cn(
                              'inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded px-1 text-2xs font-bold tabular-nums',
                              isTop ? 'bg-accent text-accent-fg' : 'border border-border/70 bg-surface-raised text-ink-muted',
                            )}
                          >
                            #{idx + 1}
                          </span>
                          <span className="truncate text-xs font-semibold text-ink">
                            {formatPlanWhen(hourKey(s.start).slice(0, 10), hm(s.start), language)}
                          </span>
                        </div>
                        <p className="text-2xs font-medium text-ink-muted tabular-nums">
                          {s.rainChance !== null
                            ? `${t('Βροχή', 'Rain')} ${s.rainChance}%`
                            : t('Εκτός 16ήμερης πρόγνωσης', 'Beyond 16-day forecast')}
                          {' · '}
                          {t(TRAFFIC_LABEL[slotTraffic].el, TRAFFIC_LABEL[slotTraffic].en)}
                          {s.stated > 0
                            ? ` · ${t(`Βολεύει ${s.fits}/${s.stated}`, `Fits ${s.fits}/${s.stated}`)}`
                            : ''}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <span className="text-xs font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                          {slotScore}%
                        </span>
                        {isOrganizer && (
                          <button
                            type="button"
                            onClick={() => moveTo(s.start)}
                            className="tap-area inline-flex min-h-7 items-center rounded-full border border-border bg-surface-raised px-2.5 text-2xs font-semibold text-ink transition-colors hover:border-accent/50"
                          >
                            {t('Μετάθεση', 'Move')}
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="text-center text-xs font-medium text-ink-muted">
                {t('Δεν βρέθηκαν ελεύθερα κενά στις επόμενες 2 εβδομάδες.', 'No conflict-free slots found in the next 2 weeks.')}
              </p>
            )}

            {me && (
              <div className="space-y-1.5 text-center">
                <p className="text-2xs font-semibold text-ink-muted">
                  {t('Πότε σε βολεύει;', 'When are you free?')}
                </p>
                <div
                  className="flex flex-wrap justify-center gap-1.5"
                  role="group"
                  aria-label={t('Διαθεσιμότητα', 'Availability')}
                >
                  {[
                    { id: 'weekday_mornings', el: 'Πρωινά καθημερινών', en: 'Weekday mornings' },
                    { id: 'weekday_evenings', el: 'Βράδια καθημερινών', en: 'Weekday evenings' },
                    { id: 'weekends', el: 'Σαββατοκύριακα', en: 'Weekends' },
                  ].map((slot) => {
                    const on =
                      mySlots.includes(slot.id) ||
                      (slot.id === 'weekday_evenings' && mySlots.includes('weekday_eve')) ||
                      (slot.id === 'weekday_mornings' && mySlots.includes('mornings'));
                    return (
                      <button
                        key={slot.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => toggleSlot(slot.id)}
                        className={cn(
                          'tap-area inline-flex min-h-7 items-center rounded-full border px-2.5 text-2xs font-semibold transition-colors',
                          on
                            ? 'border-accent bg-accent-soft text-accent-strong'
                            : 'border-border bg-surface text-ink-muted hover:bg-surface-raised hover:text-ink',
                        )}
                      >
                        {t(slot.el, slot.en)}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {myGroup && alternatives.length > 0 && (
              <button
                type="button"
                onClick={proposeToGroup}
                className="tap-area inline-flex min-h-8 w-full items-center justify-center rounded-xl bg-accent px-3.5 text-xs font-semibold text-accent-fg shadow-soft transition-colors hover:bg-accent-strong"
              >
                {t('Δημιουργία ψηφοφορίας στο chat της παρέας', 'Create group chat poll')}
              </button>
            )}
          </div>
        )}
      </div>

      {forecast && (
        <p
          className={cn(
            'text-center text-2xs font-medium tabular-nums',
            onPhotoFooter || coverTone === 'dark'
              ? 'text-white/90 drop-shadow-[0_1px_1px_rgba(0,0,0,0.65)]'
              : 'text-ink-muted',
          )}
        >
          {t('Open-Meteo · ενημέρωση', 'Open-Meteo · updated')} {hm(new Date(forecast.fetchedAt))}
        </p>
      )}
    </div>
  );
}
