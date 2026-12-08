import { useEffect, useMemo } from 'react';
import { toast } from 'sonner';
import { CalendarClock, Car, ChevronRight, Footprints, LocateFixed, Lightbulb, Scale, ShieldCheck, Users } from 'lucide-react';
import { useStore } from '../../store';
import { useChatStore } from '../../store/chatStore';
import { useLanguage } from '../../lib/i18n';
import { cn } from '../../lib/utils';
import { countNoun } from '../../lib/plural';
import { formatPlanWhenDay } from '../../lib/dateLocale';
import { getEventDateRange } from '../../lib/eventCalendarExport';
import { isLiveCatalogEvent } from '../../lib/eventDisplay';
import { parseDurationHours } from '../../lib/miniOutings';
import { buildAdvice, isWet, rainAdjustedLeaveBy, type ConditionLevel } from '../../lib/conditions/advice';
import { attendanceChange, eventAttendance, markAttendanceSeen } from '../../lib/conditions/attendance';
import {
  detectPlanBTrigger,
  findBackupEvents,
  type BackupEventSuggestion,
  type PlanBTrigger,
} from '../../lib/conditions/backupPlan';
import { buildEventChecklist, loadEventChecklistState } from '../../lib/conditions/checklist';
import { suggestSlots } from '../../lib/conditions/reschedule';
import { eventSetting, SETTING_LABEL } from '../../lib/conditions/setting';
import { leaveBy, trafficLevel, TRAFFIC_LABEL } from '../../lib/conditions/traffic';
import {
  compareTransportModes,
  pickNonCarAlternative,
  type ParkingDifficulty,
} from '../../lib/conditions/transport';
import { dayOf, daysUntilForecast, forecastAt, hourKey, weatherKind, WEATHER_LABEL, worstHourBetween } from '../../lib/conditions/weather';
import { useForecast, useMyLocation, useTravelTime } from '../../hooks/useConditions';
import { useEventCarpool } from '../../hooks/useEventCarpool';
import { canOpenConversation } from '../../lib/chatPermissions';
import { chatSendError } from '../../lib/chatSend';
import { DATE_PROPOSAL_CHAT_TOAST, dateProposalMessage } from '../../lib/conditions/dateProposal';
import type { CoverTone } from '../../lib/coverTone';
import type { Event } from '../../types';
import { WeatherIcon } from './WeatherIcon';

const LEVEL_DOT: Record<ConditionLevel, string> = {
  good: 'bg-emerald-500',
  watch: 'bg-amber-500',
  risk: 'bg-rose-500',
};

const PARKING_TONE: Record<ParkingDifficulty, string> = {
  easy: 'text-emerald-700 dark:text-emerald-400',
  moderate: 'text-amber-700 dark:text-amber-400',
  hard: 'text-rose-700 dark:text-rose-400',
};

const hm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const slotWhen = (start: Date, language: string) => `${formatPlanWhenDay(start, language)} · ${hm(start)}`;

function Row({ icon, children, className }: { icon: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <li className={cn('flex items-start gap-3', className)}>
      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface">{icon}</span>
      <div className="min-w-0 flex-1 text-sm">{children}</div>
    </li>
  );
}

/**
 * «Πριν πας»: weather at the event's hour, the trip from where you are, who is
 * going right now, what to watch for, and better dates when it is cancelled or
 * likely rained off. Everything comes from live sources or says it is an estimate.
 */
export function EventConditionsPanel({
  event,
  compact = false,
  onPhotoFooter = false,
  coverTone,
  onOpenExtended,
  onCompareBackups,
}: {
  event: Event;
  compact?: boolean;
  onPhotoFooter?: boolean;
  coverTone?: CoverTone;
  onOpenExtended?: () => void;
  onCompareBackups?: (
    backups: BackupEventSuggestion[],
    trigger: PlanBTrigger,
    rainChance?: number | null,
  ) => void;
}) {
  const { t, language } = useLanguage();
  const me = useStore((s) => s.currentUser);
  const users = useStore((s) => s.users);
  const groups = useStore((s) => s.groups);
  const events = useStore((s) => s.events);
  const userSettings = useStore((s) => s.userSettings);
  const availabilityHere = useStore((s) => s.eventAvailability[event.id]);
  const setEventAvailability = useStore((s) => s.setEventAvailability);
  const rescheduleEvent = useStore((s) => s.rescheduleEvent);
  const acceptRescheduledDate = useStore((s) => s.acceptRescheduledDate);
  const companyJoinRequests = useStore((s) => s.companyJoinRequests);
  const blockedUserIds = useStore((s) => s.blockedUserIds);
  const ensureConversation = useChatStore((s) => s.ensureEventGroupConversation);
  const sendRichMessage = useChatStore((s) => s.sendRichMessage);

  const setting = eventSetting(event);
  const range = getEventDateRange(event);
  const start = range?.start ?? null;
  const end = range?.end ?? (start ? new Date(start.getTime() + parseDurationHours(event.duration) * 3_600_000) : null);
  const coords = typeof event.lat === 'number' && typeof event.lng === 'number' ? { lat: event.lat, lng: event.lng } : null;
  const { forecast, status } = useForecast(coords?.lat, coords?.lng);
  const location = useMyLocation();
  const travel = useTravelTime(location.position, coords, start);
  // Weather where the person starts, only once they have shared where that is.
  const { forecast: originForecast } = useForecast(location.position?.lat, location.position?.lng);

  const hour = start && end ? worstHourBetween(forecast, start, end) : null;
  const day = start ? dayOf(forecast, start) : null;
  const waitDays = start ? daysUntilForecast(start) : 0;

  const firstLeave = travel && start ? leaveBy(start, travel.minutes) : null;
  const originHour = firstLeave ? forecastAt(originForecast, firstLeave) : null;
  const leave = travel && start ? rainAdjustedLeaveBy(start, travel, hour, originHour) : null;

  const transportSummary = useMemo(
    () =>
      compareTransportModes({
        event,
        origin: location.position,
        travel,
        start,
        wet: isWet(originHour) || isWet(hour),
      }),
    [event, location.position, travel, start, originHour, hour],
  );
  const nonCarAlt = useMemo(() => pickNonCarAlternative(transportSummary), [transportSummary]);
  const carpool = useEventCarpool({
    event,
    groups,
    users,
    selfUserId: me?.id ?? 'guest_self',
  });

  const cancelled = !isLiveCatalogEvent(event);
  const attendance = eventAttendance(event, groups);
  // A cancelled event's groups are cancelled with it; who was interested still counts.
  const interestedIds = [...new Set(groups.filter((g) => g.eventId === event.id).flatMap((g) => g.members))];
  const change = useMemo(() => attendanceChange(event.id, attendance.going), [event.id, attendance.going]);
  useEffect(() => () => markAttendanceSeen(event.id, attendance.going), [event.id, attendance.going]);

  const myGroup = me
    ? groups.find(
        (g) => g.eventId === event.id && g.members.includes(me.id) && (cancelled || g.status === 'pending' || g.status === 'confirmed'),
      )
    : undefined;
  const isOrganizer = Boolean(me && event.organizerId === me.id);
  const groupNeeds = !cancelled && myGroup && myGroup.status === 'pending' ? Math.max(0, myGroup.targetSize - myGroup.members.length) : 0;
  const advice = start ? buildAdvice({ setting, hour, day, start, end, travel, originHour, leaveAt: leave, groupNeeds }) : null;
  const myDefaultSlots = [...(userSettings.availability ?? []), ...(me?.discoveryPrefs?.schedule ?? [])];
  const mySlots = (me && availabilityHere?.[me.id]) ?? myDefaultSlots;

  const showAlternatives = Boolean(start && (cancelled || advice?.weatherRisk));
  const planBTrigger = detectPlanBTrigger({
    event,
    setting,
    hour,
    weatherRisk: advice?.weatherRisk,
  });
  const planBBackups = useMemo(
    () =>
      planBTrigger
        ? findBackupEvents({
            anchor: event,
            allEvents: events,
            groups,
            origin: location.position,
            limit: 3,
          })
        : [],
    [planBTrigger, event, events, groups, location.position],
  );
  const alternatives = useMemo(() => {
    if (!showAlternatives || !start) return [];
    // What each person said for this event first, then their general availability.
    const people = interestedIds.map((id) =>
      availabilityHere?.[id] ?? (id === me?.id ? mySlots : users.find((u) => u.id === id)?.discoveryPrefs?.schedule),
    );
    if (me && !interestedIds.includes(me.id)) people.push(mySlots);
    const busy = me
      ? groups
          .filter((g) => g.members.includes(me.id) && g.eventId !== event.id && g.status !== 'cancelled')
          .map((g) => events.find((e) => e.id === g.eventId))
          .map((e) => (e ? getEventDateRange(e) : null))
          .filter((r): r is { start: Date; end: Date } => Boolean(r))
      : [];
    return suggestSlots({ start, durationHours: parseDurationHours(event.duration), setting, forecast, people, busy });
    // `start` is rebuilt each render from the event's date and time, which the deps already cover.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showAlternatives, event.date, event.time, groups, event.id, event.duration, me, interestedIds.join(','), mySlots.join(','), availabilityHere, users, events, setting, forecast]);

  if (setting === 'online' || !start) return null;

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
    const dateLabels = alternatives.map((s) => slotWhen(s.start, language));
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
    toast.success(t(DATE_PROPOSAL_CHAT_TOAST.el, DATE_PROPOSAL_CHAT_TOAST.en));
  };

  const kind = hour ? weatherKind(hour.code) : null;
  const toggleSlot = (slot: string) => {
    if (!me) return;
    const next = mySlots.includes(slot) ? mySlots.filter((x) => x !== slot) : [...new Set([...mySlots, slot])];
    setEventAvailability(event.id, me.id, next);
  };
  const moveTo = (when: Date) => {
    rescheduleEvent(event.id, hourKey(when).slice(0, 10), hm(when));
    toast.success(t('Η εκδήλωση μεταφέρθηκε. Οι παρέες θα επιβεβαιώσουν ξανά.', 'The event was moved. Groups will confirm again.'));
  };
  const sourceLabel = travel
    ? travel.source === 'live_traffic'
      ? t('με την τρέχουσα κίνηση', 'with current traffic')
      : travel.source === 'typical_traffic'
        ? t('με τη συνηθισμένη κίνηση εκείνης της ώρας', 'with the usual traffic at that hour')
        : t('εκτίμηση από την απόσταση', 'estimated from the distance')
    : '';

  return (
    <div className="space-y-3" data-event-conditions="" data-cover-tone={coverTone}>
      <div className="space-y-3.5 rounded-2xl border border-border/75 bg-surface-raised/88 p-3.5 shadow-soft backdrop-blur-md">
        {cancelled ? (
          <p className="flex items-center gap-2 text-xs font-bold text-ink">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-rose-500" aria-hidden />
            {t('Η εκδήλωση ακυρώθηκε', 'This event was cancelled')}
          </p>
        ) : advice && (
          <p className="flex items-center gap-2 text-xs font-bold text-ink">
            <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full', LEVEL_DOT[advice.level])} aria-hidden />
            {advice.level === 'good'
              ? t('Όλα δείχνουν καλά', 'All looks good')
              : advice.level === 'watch'
                ? t('Χρειάζεται λίγη προσοχή', 'Worth a little care')
                : t('Υπάρχει κίνδυνος να χαλάσει', 'At risk of falling through')}
          </p>
        )}

        <ul className="space-y-3">
          {/* Weather at the event's hour (moot once it is cancelled) */}
          {!cancelled && (
            <Row icon={kind ? <WeatherIcon kind={kind} isDay={hour?.isDay} className="h-4 w-4" /> : <WeatherIcon kind="partly" className="h-4 w-4" />}>
              {hour && kind ? (
                <>
                  <p className="font-bold text-ink">
                    {hour.tempC}° · {t(WEATHER_LABEL[kind].el, WEATHER_LABEL[kind].en)} · {t('Βροχή', 'Rain')} {hour.rainChance}%
                  </p>
                  <p className="text-xs font-medium text-ink-muted">
                    {t(SETTING_LABEL[setting].el, SETTING_LABEL[setting].en)}
                    {hour.windKmh >= 25 ? ` · ${t('αέρας', 'wind')} ${hour.windKmh} km/h` : ''}
                  </p>
                </>
              ) : waitDays > 0 ? (
                <p className="font-medium text-ink">
                  {t(
                    `Η πρόγνωση για εκείνη τη μέρα θα βγει σε ${countNoun(waitDays, 'μέρα', 'μέρες')}`,
                    `The forecast for that day arrives in ${countNoun(waitDays, 'day', 'days')}`,
                  )}
                </p>
              ) : status === 'loading' ? (
                <p role="status" className="h-4 w-40 animate-pulse rounded bg-surface">
                  <span className="sr-only">{t('Φόρτωση πρόγνωσης', 'Loading forecast')}</span>
                </p>
              ) : (
                <p className="font-medium text-ink-muted">{t('Η πρόγνωση δεν είναι διαθέσιμη αυτή τη στιγμή', 'The forecast is unavailable right now')}</p>
              )}
            </Row>
          )}

          {/* The trip, only with the person's own permission */}
          {!cancelled && (
            <Row icon={travel?.mode === 'walk' ? <Footprints className="h-4 w-4 text-ink-muted" aria-hidden /> : <Car className="h-4 w-4 text-ink-muted" aria-hidden />}>
              {!coords ? (
                <p className="font-medium text-ink-muted">{t('Το ακριβές σημείο ανακοινώνεται στην παρέα', 'The exact spot is shared with the group')}</p>
              ) : location.status === 'on' && travel && leave ? (
                <>
                  <p className="flex flex-wrap items-baseline gap-x-1.5 font-bold text-ink">
                    <span>
                      ~{travel.minutes}′ {travel.mode === 'walk' ? t('με τα πόδια', 'on foot') : t('με αυτοκίνητο', 'by car')} · {t('φύγε', 'leave')} {hm(leave)}
                    </span>
                    {travel.mode === 'drive' && (
                      <span
                        className={cn('text-xs font-semibold', PARKING_TONE[transportSummary.parking.difficulty])}
                        data-summary-parking={transportSummary.parking.difficulty}
                      >
                        · {t(transportSummary.parking.labelEl, transportSummary.parking.labelEn)}
                      </span>
                    )}
                  </p>
                  <p className="text-xs font-medium text-ink-muted">
                    {travel.mode === 'drive' ? `${t(TRAFFIC_LABEL[trafficLevel(travel.trafficFactor)].el, TRAFFIC_LABEL[trafficLevel(travel.trafficFactor)].en)} · ` : ''}
                    {sourceLabel} · {t('το βλέπεις μόνο εσύ', 'only you see this')}
                  </p>
                  {((travel.mode === 'drive' && nonCarAlt) || carpool.driverCount > 0) && (
                    <div
                      className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-2xs font-semibold"
                      data-summary-commute-extras=""
                    >
                      {travel.mode === 'drive' && nonCarAlt && (
                        <span className="tabular-nums text-ink-muted">
                          {nonCarAlt.mode === 'walk'
                            ? t(`ή περπάτημα ~${nonCarAlt.minutes}′`, `or walk ~${nonCarAlt.minutes}m`)
                            : t(`ή ΜΜΜ ~${nonCarAlt.minutes}′`, `or transit ~${nonCarAlt.minutes}m`)}
                        </span>
                      )}
                      {travel.mode === 'drive' && nonCarAlt && carpool.driverCount > 0 && (
                        <span className="text-ink-muted" aria-hidden>·</span>
                      )}
                      {carpool.driverCount > 0 && (
                        onOpenExtended ? (
                          <button
                            type="button"
                            onClick={onOpenExtended}
                            className="text-left text-emerald-700 hover:underline dark:text-emerald-400"
                          >
                            {t(
                              `Carpool στην παρέα (${countNoun(carpool.totalFreeSeats, 'θέση', 'θέσεις')}${carpool.firstDriverName ? ` · ${carpool.firstDriverName}` : ''})`,
                              `Group carpool (${countNoun(carpool.totalFreeSeats, 'seat', 'seats')}${carpool.firstDriverName ? ` · ${carpool.firstDriverName}` : ''})`,
                            )}
                          </button>
                        ) : (
                          <span className="text-emerald-700 dark:text-emerald-400">
                            {t(
                              `Carpool στην παρέα (${countNoun(carpool.totalFreeSeats, 'θέση', 'θέσεις')})`,
                              `Group carpool (${countNoun(carpool.totalFreeSeats, 'seat', 'seats')})`,
                            )}
                          </span>
                        )
                      )}
                    </div>
                  )}
                </>
              ) : location.status === 'unsupported' ? (
                <p className="font-medium text-ink-muted">{t('Η συσκευή δεν δίνει τοποθεσία', 'This device cannot share a location')}</p>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={location.enable}
                    disabled={location.status === 'asking'}
                    className="tap-area inline-flex min-h-8 items-center gap-1.5 rounded-full border border-border bg-surface-raised px-3 text-xs font-bold text-ink hover:bg-surface disabled:opacity-60"
                  >
                    <LocateFixed className="h-3.5 w-3.5" aria-hidden />
                    {location.status === 'asking' ? t('Περιμένω την άδεια…', 'Waiting for permission…') : t('Πόσο θα κάνω να πάω;', 'How long will it take me?')}
                  </button>
                  <p className="mt-1 text-xs font-medium text-ink-muted">
                    {location.status === 'denied'
                      ? t('Δεν δόθηκε άδεια τοποθεσίας. Μπορείς να την αλλάξεις από τον browser.', 'Location was not allowed. You can change it in your browser.')
                      : t(
                          'Με την άδειά σου. Στέλνουμε μια στρογγυλεμένη θέση για την εκτίμηση διαδρομής.',
                          'With your permission. We send a rounded position for the travel estimate.',
                        )}
                  </p>
                  <div
                    className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-2xs font-semibold"
                    data-summary-commute-extras=""
                  >
                    <span
                      className={PARKING_TONE[transportSummary.parking.difficulty]}
                      data-summary-parking={transportSummary.parking.difficulty}
                    >
                      {t(transportSummary.parking.labelEl, transportSummary.parking.labelEn)}
                    </span>
                    {carpool.driverCount > 0 && (
                      <>
                        <span className="text-ink-muted" aria-hidden>·</span>
                        {onOpenExtended ? (
                          <button
                            type="button"
                            onClick={onOpenExtended}
                            className="text-left text-emerald-700 hover:underline dark:text-emerald-400"
                          >
                            {t(
                              `Carpool στην παρέα (${countNoun(carpool.totalFreeSeats, 'θέση', 'θέσεις')})`,
                              `Group carpool (${countNoun(carpool.totalFreeSeats, 'seat', 'seats')})`,
                            )}
                          </button>
                        ) : (
                          <span className="text-emerald-700 dark:text-emerald-400">
                            {t(
                              `Carpool στην παρέα (${countNoun(carpool.totalFreeSeats, 'θέση', 'θέσεις')})`,
                              `Group carpool (${countNoun(carpool.totalFreeSeats, 'seat', 'seats')})`,
                            )}
                          </span>
                        )}
                      </>
                    )}
                  </div>
                </>
              )}
            </Row>
          )}

          {/* Who is going, live */}
          <Row icon={<Users className="h-4 w-4 text-ink-muted" aria-hidden />}>
            <p className="font-bold text-ink" aria-live="polite">
              {(cancelled ? interestedIds.length : attendance.going) > 0
                ? cancelled
                  ? t(
                      countNoun(interestedIds.length, 'άτομο ενδιαφέρθηκε', 'άτομα ενδιαφέρθηκαν'),
                      countNoun(interestedIds.length, 'person was interested', 'people were interested'),
                    )
                  : t(
                      `${countNoun(attendance.going, 'άτομο πάει', 'άτομα πάνε')} σε ${countNoun(attendance.groups, 'παρέα', 'παρέες')}`,
                      `${countNoun(attendance.going, 'person going', 'people going')} in ${countNoun(attendance.groups, 'group', 'groups')}`,
                    )
                : t('Δεν έχει μπει κανείς ακόμη', 'Nobody has joined yet')}
              {!cancelled && change.delta !== 0 && (
                <span className={cn('ml-1.5 text-xs', change.delta > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-ink-muted')}>
                  {change.delta > 0 ? `+${change.delta}` : change.delta} {t('από την τελευταία σου ματιά', 'since you last looked')}
                </span>
              )}
            </p>
            {attendance.seatsLeft !== null && !cancelled && (
              <p className="text-xs font-medium text-ink-muted">
                {t(countNoun(attendance.seatsLeft, 'θέση έμεινε', 'θέσεις έμειναν'), countNoun(attendance.seatsLeft, 'seat left', 'seats left'))}
              </p>
            )}
          </Row>
        </ul>

        {!cancelled && myGroup?.status === 'pending' && myGroup.dateAcceptedBy && me && (
          myGroup.dateAcceptedBy.includes(me.id) ? (
            <p className="text-xs font-medium text-ink-muted">
              {t('Περιμένουμε τους υπόλοιπους για τη νέα ημερομηνία', 'Waiting for the others on the new date')}
            </p>
          ) : (
            <button
              type="button"
              onClick={() => acceptRescheduledDate(myGroup.id)}
              className="tap-area inline-flex min-h-8 items-center rounded-full bg-accent px-3 text-xs font-bold text-accent-fg hover:bg-accent-strong"
            >
              {t('Ναι, μπορώ αυτή την ημερομηνία', 'Yes, I can make this date')}
            </button>
          )
        )}

        {!cancelled && advice && advice.tips.length > 0 && (
          <ul className="flex flex-wrap gap-1.5 border-t border-border/75 pt-2.5" aria-label={t('Συμβουλές', 'Tips')}>
            {advice.tips.map((tip) => (
              <li key={tip.id} className="inline-flex min-h-7 items-center gap-1 rounded-full bg-surface px-2.5 text-xs font-bold text-ink">
                <Lightbulb className="h-3 w-3 text-amber-600 dark:text-amber-400" aria-hidden />
                {t(tip.el, tip.en)}
              </li>
            ))}
          </ul>
        )}

        {!cancelled && onOpenExtended && (() => {
          const saved = loadEventChecklistState(event.id);
          const list = buildEventChecklist(event, setting, hour, saved.customItems);
          const done = list.filter((i) => saved.checkedIds.includes(i.id)).length;
          return (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/75 pt-2.5 text-2xs">
              <span className="font-semibold tabular-nums text-ink-muted">
                {t(`Λίστα προετοιμασίας ${done}/${list.length}`, `Prep checklist ${done}/${list.length}`)}
              </span>
              <button
                type="button"
                onClick={onOpenExtended}
                className="tap-area inline-flex min-h-7 shrink-0 items-center gap-0.5 whitespace-nowrap font-bold text-accent-strong transition-colors hover:underline"
              >
                {t('Λίστα, ΜΜΜ & Carpool', 'Checklist, Transit & Carpool')}
                <ChevronRight className="h-3.5 w-3.5" aria-hidden />
              </button>
            </div>
          );
        })()}
      </div>

      {planBTrigger && planBBackups.length > 0 && onCompareBackups && (
        <div
          className={cn(
            'flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border bg-surface-raised/90 p-3 shadow-soft backdrop-blur-md',
            planBTrigger === 'cancelled' ? 'border-rose-500/35' : 'border-amber-500/35',
          )}
          data-summary-planb-card=""
        >
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-xs font-bold text-ink">
              <ShieldCheck
                className={cn(
                  'h-3.5 w-3.5 shrink-0',
                  planBTrigger === 'cancelled'
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-amber-600 dark:text-amber-400',
                )}
                aria-hidden
              />
              {planBTrigger === 'cancelled'
                ? t('Έτοιμο Πλάνο Β', 'Instant Plan B ready')
                : t('Κίνδυνος βροχής · Πλάνο Β', 'Rain risk · Plan B ready')}
            </p>
            <p className="mt-0.5 truncate text-2xs font-medium text-ink-muted">
              {t(
                `${countNoun(planBBackups.length, 'εναλλακτική', 'εναλλακτικές')} (κλειστός χώρος / κοντά σας)`,
                `${countNoun(planBBackups.length, 'backup', 'backups')} (indoor / nearby)`,
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onCompareBackups(planBBackups, planBTrigger, hour?.rainChance ?? null)}
            className="tap-area inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-xl bg-accent px-3 text-xs font-bold text-accent-fg shadow-soft transition-colors hover:bg-accent-strong"
          >
            <Scale className="h-3.5 w-3.5 shrink-0" aria-hidden />
            {t('Σύγκριση & Ψηφοφορία', 'Compare & Poll')}
          </button>
        </div>
      )}

      {showAlternatives && alternatives.length > 0 && (
        <div className="rounded-2xl border border-border/80 bg-surface-raised/90 p-3.5 shadow-soft backdrop-blur-md" data-reschedule="">
          <p className="mb-2 flex items-center gap-1.5 text-xs font-bold text-ink">
            <CalendarClock className="h-3.5 w-3.5" aria-hidden />
            {cancelled ? t('Καλύτερες νέες ημερομηνίες', 'Best new dates') : t('Αν χαλάσει ο καιρός, καλύτερες ημερομηνίες', 'If the weather turns, better dates')}
          </p>
          <ol className="space-y-1.5">
            {alternatives.map((s) => (
              <li key={s.start.toISOString()} className="flex flex-wrap items-center gap-x-2 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="font-bold text-ink">{slotWhen(s.start, language)}</span>
                  {s.reasons.length > 0 && (
                    <span className="text-xs font-medium text-ink-muted"> · {s.reasons.map((r) => t(r.el, r.en)).join(' · ')}</span>
                  )}
                </span>
                {isOrganizer && (
                  <button
                    type="button"
                    onClick={() => moveTo(s.start)}
                    className="tap-area inline-flex min-h-7 items-center rounded-full border border-border bg-surface-raised px-2.5 text-xs font-bold text-ink hover:bg-surface"
                  >
                    {t('Μετάθεση εδώ', 'Move here')}
                  </button>
                )}
              </li>
            ))}
          </ol>
          {me && (
            <div className="mt-3">
              <p className="mb-1.5 text-xs font-bold text-ink">{t('Πότε μπορείς εσύ;', 'When can you make it?')}</p>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('Πότε μπορείς εσύ;', 'When can you make it?')}>
                {[
                  { id: 'weekday_mornings', el: 'Πρωινά καθημερινών', en: 'Weekday mornings' },
                  { id: 'weekday_evenings', el: 'Βράδια καθημερινών', en: 'Weekday evenings' },
                  { id: 'weekends', el: 'Σαββατοκύριακα', en: 'Weekends' },
                ].map((slot) => {
                  const on = mySlots.includes(slot.id) || (slot.id === 'weekday_evenings' && mySlots.includes('weekday_eve')) || (slot.id === 'weekday_mornings' && mySlots.includes('mornings'));
                  return (
                    <button
                      key={slot.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggleSlot(slot.id)}
                      className={cn(
                        'tap-area inline-flex min-h-7 items-center rounded-full border px-2.5 text-xs font-bold',
                        on ? 'border-accent bg-accent-soft text-accent-strong' : 'border-border bg-surface-raised text-ink hover:bg-surface',
                      )}
                    >
                      {t(slot.el, slot.en)}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {myGroup && (
            <button
              type="button"
              onClick={proposeToGroup}
              className="tap-area mt-2.5 inline-flex min-h-8 items-center rounded-full bg-accent px-3 text-xs font-bold text-accent-fg hover:bg-accent-strong"
            >
              {t('Πρότεινέ τες στην παρέα', 'Suggest them to the group')}
            </button>
          )}
          {!compact && (
            <p className="mt-2 text-xs font-medium text-ink-muted">
              {t(
                'Με βάση την πρόγνωση, τη συνηθισμένη κίνηση και το πότε είπαν ότι μπορούν όσοι ενδιαφέρονται.',
                'Based on the forecast, usual traffic and when the interested people said they are free.',
              )}
            </p>
          )}
        </div>
      )}

      {forecast && (
        <p
          className={cn(
            'text-center text-2xs font-medium tabular-nums',
            onPhotoFooter || coverTone === 'dark'
              ? 'text-white/90 drop-shadow-[0_1px_1px_rgba(0,0,0,0.65)]'
              : 'text-ink-muted',
          )}
        >
          {t('Καιρός: Open-Meteo · ενημέρωση', 'Weather: Open-Meteo · updated')} {hm(new Date(forecast.fetchedAt))}
        </p>
      )}
    </div>
  );
}
