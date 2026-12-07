import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  BadgeCheck,
  CalendarDays,
  ChevronDown,
  LifeBuoy,
  ListOrdered,
  Lock,
  MapPin,
  MessageCircle,
  PartyPopper,
  Repeat2,
  Share2,
  Star,
  Tag,
  Users,
  WifiOff,
} from 'lucide-react';
import { toast } from 'sonner';
import { useStore } from '../../store';
import { useUIStore } from '../../store/uiStore';
import { useLanguage } from '../../lib/i18n';
import { APP_TYPO } from '../../lib/typographyTokens';
import { PAGE_FILL } from '../layout/PageShell';
import { cn } from '../../lib/utils';
import { groupStatusLabel, venueById } from '../../lib/outings';
import { formatPlanWhen, formatPlanWhenDay } from '../../lib/dateLocale';
import { coverById, coversFor } from '../../lib/planCovers';
import { eventStartMs, isDoorPerson, LATE_CANCEL_MS } from '../../store/outingsSlice';
import { isFeedbackDue } from '../../lib/feedbackDue';
import { usePublishPageSnapshot } from '../../hooks/usePublishPageSnapshot';
import { Button } from '../common/Button';
import { EmptyState } from '../common/EmptyState';
import { PersonAvatar } from '../wall/PersonAvatar';
import { CheckInTicket } from './CheckInTicket';
import { CheckInPanel } from './CheckInPanel';
import { GroupInsights } from './GroupInsights';
import { HikeRouteCard } from './HikeRouteCard';
import { InvitePanel } from './InvitePanel';
import { GroupTicketsPanel } from './GroupTicketsPanel';
import { PreMeetCard } from './PreMeetCard';
import type { User } from '../../types';
import { formatEur } from '../../lib/money';
import { formatLocationArea } from '../../lib/eventDisplay';
import { countNoun } from '../../lib/plural';

const ShareToWallModal = lazy(() => import('../wall/ShareToWallModal'));

const TIER = {
  '3_high_trust': { el: 'Πλήρως επαληθευμένο', en: 'Fully verified' },
  '2_confirmed': { el: 'Επιβεβαιωμένο', en: 'Confirmed' },
  '1_explorer': { el: 'Εξερευνητής', en: 'Explorer' },
} as const;

function seenKey(groupId: string) {
  return `nakamas-ready-seen:${groupId}`;
}

/**
 * «Η βραδιά μας» — everything a group needs on the night, in one place: the
 * «Η παρέα σου είναι έτοιμη» moment, door ticket / check-in, meeting point
 * and «Συνάντηση πριν», the group code, who is coming, the route, inviting
 * friends, group tickets, the waitlist and safety.
 */
export default function OurNightPageContent() {
  const { groupId = '' } = useParams();
  const navigate = useNavigate();
  const { t, language } = useLanguage();
  const me = useStore((s) => s.currentUser);
  const groups = useStore((s) => s.groups);
  const events = useStore((s) => s.events);
  const users = useStore((s) => s.users);
  const invites = useStore((s) => s.planInvites);
  const leaveGroup = useStore((s) => s.leaveGroup);
  const joinGroup = useStore((s) => s.joinGroup);
  const leaveGroupWaitlist = useStore((s) => s.leaveGroupWaitlist);
  const joinGroupWaitlist = useStore((s) => s.joinGroupWaitlist);
  const feedbackSubmitted = useStore((s) => s.feedbackSubmitted);
  const minimalMode = useUIStore((s) => s.minimalMode);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [shareWallOpen, setShareWallOpen] = useState(false);
  const [minimalMoreOpen, setMinimalMoreOpen] = useState(false);
  const [isOnline, setIsOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const updateOnline = () => setIsOnline(navigator.onLine);
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    window.addEventListener('online', updateOnline);
    window.addEventListener('offline', updateOnline);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('online', updateOnline);
      window.removeEventListener('offline', updateOnline);
    };
  }, []);

  const group = groups.find((g) => g.id === groupId);
  const event = group ? events.find((e) => e.id === group.eventId) : undefined;
  const members = useMemo(
    () => (group ? group.members.map((id) => users.find((u) => u.id === id)).filter((u): u is User => Boolean(u)) : []),
    [group, users],
  );

  const isMember = Boolean(me && group?.members.includes(me.id));
  const onWaitlist = Boolean(me && group?.waitlist?.includes(me.id));
  const isHost = Boolean(group && isDoorPerson(group, me?.id));
  const revealed = group?.status === 'confirmed' || group?.status === 'completed';
  const host = users.find((u) => u.id === (group?.hostId ?? group?.members[0]));

  // «Η παρέα σου είναι έτοιμη» — shown big the first time, then as a banner.
  const [firstReady] = useState(() => {
    if (!group || !revealed) return false;
    try {
      return !localStorage.getItem(seenKey(group.id));
    } catch {
      return false;
    }
  });
  useEffect(() => {
    if (!group || !revealed || !isMember) return;
    try {
      localStorage.setItem(seenKey(group.id), new Date().toISOString());
    } catch {
      /* storage unavailable — the moment just shows again next time */
    }
  }, [group, revealed, isMember]);

  usePublishPageSnapshot({
    titleEl: 'Η βραδιά μας',
    titleEn: 'Our night',
    summaryEl: event ? `${event.title} · ${members.length}/${group?.targetSize} μέλη` : 'Η ομάδα δεν βρέθηκε',
    summaryEn: event ? `${event.title} · ${members.length}/${group?.targetSize} members` : 'Group not found',
  });

  if (!me) return null;
  if (!group || !event) {
    return (
      <div className={cn(PAGE_FILL, 'py-6')}>
        <EmptyState
          character="helper"
          title={t('Η ομάδα δεν βρέθηκε', 'Group not found')}
          description={t('Ίσως διαγράφηκε ή ο σύνδεσμος είναι λάθος.', 'It may have been removed, or the link is wrong.')}
          actionLabel={t('Τα σχέδιά μου', 'My plans')}
          onAction={() => navigate('/plans')}
          secondaryLabel={t('Βρες Nakamas', 'Find Nakamas')}
          onSecondary={() => navigate('/buddy-seek')}
        />
      </div>
    );
  }

  if (!isMember) {
    return (
      <div className={cn(PAGE_FILL, 'space-y-4 py-4')}>
        <h1 className={cn(APP_TYPO.pageTitle, 'text-ink')}>{t('Η βραδιά μας', 'Our night')}</h1>
        <div className="rounded-2xl border border-border bg-surface-raised p-4">
          <p className="flex items-center gap-2 text-sm font-bold text-ink">
            <Lock className="h-4 w-4" aria-hidden /> {t('Αυτή η σελίδα είναι για τα μέλη της ομάδας.', 'This page is for group members.')}
          </p>
          {onWaitlist && (
            <p className="mt-2 text-xs font-medium text-ink">
              {t(
                `Είσαι ${(group.waitlist ?? []).indexOf(me.id) + 1}ος/η στη λίστα αναμονής. Αν ελευθερωθεί θέση, περνά σε σένα στην ίδια τιμή.`,
                `You are #${(group.waitlist ?? []).indexOf(me.id) + 1} on the waitlist. If a seat frees up, it passes to you at the same price.`,
              )}
            </p>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={() => navigate(`/events/${event.id}`)}>
              {t('Δες την εκδήλωση', 'See the event')}
            </Button>
            <button
              type="button"
              onClick={() => navigate('/buddy-seek')}
              className="text-xs font-bold text-ink underline underline-offset-2"
            >
              {t('Βρες Nakamas', 'Find Nakamas')}
            </button>
            {onWaitlist && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  const gid = group.id;
                  leaveGroupWaitlist(gid);
                  toast.message(t('Αποχώρησες από τη λίστα αναμονής.', 'You left the waitlist.'), {
                    action: {
                      label: t('Αναίρεση', 'Undo'),
                      onClick: () => {
                        joinGroupWaitlist(gid);
                      },
                    },
                  });
                }}
              >
                {t('Αποχώρηση από τη λίστα', 'Leave the waitlist')}
              </Button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const myInvite = invites.find((i) => i.groupId === group.id);
  const cover = coverById(myInvite?.coverId, event.category) ?? coversFor(event.category)[0];
  const start = eventStartMs(event);
  const preMeetStart = start !== null && group.preMeet
    ? start - group.preMeet.minutesBefore * 60_000
    : null;
  const checkInStart = start !== null ? start - 2 * 60 * 60_000 : null;
  const showPreMeet = isHost || Boolean(venueById(group.preMeet?.venueId));
  const activeStep = start === null
    ? 2
    : preMeetStart !== null && now < preMeetStart
      ? 1
      : checkInStart !== null && now >= checkInStart
        ? 3
        : 2;
  const lateIfLeaving =
    group.status === 'confirmed' && start !== null && start > now && start - now < LATE_CANCEL_MS && !(group.waitlist?.length && group.members.length >= group.targetSize);
  const handsOver = group.members.length >= group.targetSize && Boolean(group.waitlist?.length);
  const closed = Boolean(group.checkInClosedAt);
  const myRecord = group.checkIns?.[me.id];
  const skippedDoor = Boolean(closed && !myRecord);
  const canGiveFeedback =
    Boolean(me) && !skippedDoor && !feedbackSubmitted[event.id] && isFeedbackDue(event);
  const spotsLeft = Math.max(0, group.targetSize - group.members.length);

  const myTicketUnpaid = Boolean(
    event.isPaid && group.tickets && group.tickets.status !== 'cancelled' && group.tickets.payments[me.id] !== 'paid',
  );

  return (
    <div className={cn(minimalMode ? 'mx-auto max-w-2xl space-y-6 pb-24 md:pb-10' : cn(PAGE_FILL, 'space-y-4 pb-20 md:pb-6'), 'animate-in fade-in duration-300')}>
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => navigate('/plans')}
          className="inline-flex min-h-9 items-center gap-1.5 text-xs font-bold text-ink-muted hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> {t('Τα σχέδιά μου', 'My plans')}
        </button>
        {minimalMode && (
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => navigate(`/chat/${group.id}`)}
              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-accent px-3 text-xs font-semibold text-accent-fg hover:bg-accent-strong transition-colors"
            >
              <MessageCircle className="h-3.5 w-3.5" aria-hidden />
              {t('Συνομιλία', 'Chat')}
            </button>
            {revealed && (
              <button
                type="button"
                onClick={() => setShareWallOpen(true)}
                aria-label={t('Μοιράσου στον τοίχο', 'Share to wall')}
                title={t('Μοιράσου στον τοίχο', 'Share to wall')}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border bg-surface-raised text-ink hover:bg-ink/[0.04] transition-colors"
              >
                <Share2 className="h-3.5 w-3.5" aria-hidden />
              </button>
            )}
          </div>
        )}
      </div>

      {/* The moment */}
      {minimalMode ? (
        <header className="rounded-3xl border border-border/80 bg-surface-raised p-5 sm:p-6 shadow-soft space-y-3.5">
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent-strong">
            {revealed ? <PartyPopper className="h-3.5 w-3.5" aria-hidden /> : <Users className="h-3.5 w-3.5" aria-hidden />}
            {groupStatusLabel(group, t)}
          </p>
          <div>
            <h1 className={cn(APP_TYPO.pageTitle, 'text-ink')}>{event.title}</h1>
            <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs font-medium text-ink-muted">
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="h-3.5 w-3.5" aria-hidden /> {formatPlanWhen(event.date, event.time, language)}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5" aria-hidden /> {formatLocationArea(event.locationArea, language)}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2.5 pt-1">
            <div className="flex -space-x-1.5 shrink-0">
              {members.slice(0, 6).map((m) => (
                <PersonAvatar key={m.id} user={m} size="sm" className="h-7 w-7 ring-2 ring-surface-raised" />
              ))}
            </div>
            <span className="text-xs font-medium text-ink">
              {t(`${members.length}/${group.targetSize} μέλη`, `${members.length}/${group.targetSize} members`)}
              {spotsLeft > 0 ? t(` · ${countNoun(spotsLeft, 'θέση', 'θέσεις')} ακόμη`, ` · ${countNoun(spotsLeft, 'seat', 'seats')} left`) : t(' · πλήρης', ' · full')}
            </span>
          </div>
        </header>
      ) : (
        <header
          className={cn('relative overflow-hidden rounded-3xl p-5 shadow-soft', firstReady && 'animate-in zoom-in-95 duration-500')}
          style={{ backgroundImage: `linear-gradient(135deg, ${cover.from}, ${cover.to})`, color: cover.ink }}
        >
          <p className="flex items-center gap-1.5 text-xs font-bold">
            {revealed ? <PartyPopper className="h-4 w-4" aria-hidden /> : <Users className="h-4 w-4" aria-hidden />}
            {groupStatusLabel(group, t)}
          </p>
          <h1 className={cn('mt-1', APP_TYPO.pageTitle)}>{t('Η βραδιά μας', 'Our night')}</h1>
          <p className="mt-0.5 text-sm font-bold">{event.title}</p>
          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold">
            <li className="flex items-center gap-1.5">
              <CalendarDays className="h-4 w-4" aria-hidden /> {formatPlanWhen(event.date, event.time, language)}
            </li>
            <li className="flex items-center gap-1.5">
              <MapPin className="h-4 w-4" aria-hidden /> {formatLocationArea(event.locationArea, language)}
            </li>
          </ul>
          <div className="mt-4 flex items-center gap-2">
            <div className="flex -space-x-1.5">
              {members.slice(0, 6).map((m) => (
                <PersonAvatar key={m.id} user={m} size="sm" className="ring-2 ring-white" />
              ))}
            </div>
            <span className="text-xs font-bold">
              {t(`${members.length}/${group.targetSize} μέλη`, `${members.length}/${group.targetSize} members`)}
              {spotsLeft > 0 ? t(` · ${countNoun(spotsLeft, 'θέση', 'θέσεις')} ακόμη`, ` · ${countNoun(spotsLeft, 'seat', 'seats')} left`) : t(' · πλήρης', ' · full')}
            </span>
          </div>
          {firstReady && revealed && (
            <p className="mt-3 text-sm font-semibold">
              {group.discountUnlocked && group.code
                ? t('Όλα είναι έτοιμα: σημείο συνάντησης, κωδικός ομάδας και εισιτήριο πόρτας είναι παρακάτω.', 'All set: the meeting point, group code and door ticket are below.')
                : t('Όλα είναι έτοιμα: σημείο συνάντησης και εισιτήριο πόρτας είναι παρακάτω.', 'All set: the meeting point and door ticket are below.')}
            </p>
          )}
          {revealed && (
            <button
              type="button"
              onClick={() => setShareWallOpen(true)}
              className="mt-3 inline-flex min-h-9 items-center gap-1.5 rounded-full border border-current/30 bg-white/15 px-3 text-xs font-bold backdrop-blur-sm"
            >
              <Share2 className="h-3.5 w-3.5" aria-hidden /> {t('Μοιράσου στον τοίχο', 'Share to wall')}
            </button>
          )}
        </header>
      )}

      {!isOnline && (
        <p role="status" className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-raised px-3 py-1.5 text-xs font-medium text-ink-muted">
          <WifiOff className="h-3.5 w-3.5" aria-hidden />
          {t('Εκτός σύνδεσης — βλέπεις την αποθηκευμένη εκδοχή', 'Offline — you are viewing the saved version')}
        </p>
      )}

      {canGiveFeedback && (
        <div
          role="region"
          aria-labelledby="night-feedback-title"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-surface-raised p-4"
        >
          <p id="night-feedback-title" className="flex items-center gap-2 text-sm font-bold text-ink">
            <Star className="h-4 w-4" aria-hidden /> {t('Πώς πέρασες;', 'How was it?')}
          </p>
          <Button size="sm" onClick={() => navigate(`/history/feedback/${event.id}`)}>
            {t('Αξιολόγηση', 'Feedback')}
          </Button>
        </div>
      )}

      <ol className={cn('relative before:absolute before:bottom-8 before:left-[1.125rem] before:top-8 before:w-px before:bg-border', minimalMode ? 'space-y-4' : 'space-y-3')} aria-label={t('Χρονοδιάγραμμα βραδιάς', 'Night timeline')}>
        {([
          {
            step: 1,
            title: t('Συνάντηση πριν', 'Meet before'),
            content: <PreMeetCard group={group} event={event} isHost={isHost} revealed={revealed} showTitle={false} />,
          },
          {
            step: 2,
            title: t('Σημείο συνάντησης', 'Meeting point'),
            content: (
              <section className="rounded-2xl border border-border bg-surface-raised p-4" aria-label={t('Σημείο συνάντησης', 'Meeting point')}>
                {revealed ? (
                  <p className="flex items-start gap-1.5 text-sm font-medium text-ink">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />{group.meetingPoint || event.exactLocation || event.locationArea}</p>
                ) : (
                  <p className="flex items-start gap-1.5 text-xs font-medium text-ink-muted">
                    <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                    {t('Το ακριβές σημείο φαίνεται όταν επιβεβαιωθεί η ομάδα.', 'The exact spot shows once the group is confirmed.')}
                  </p>
                )}
              </section>
            ),
          },
          {
            step: 3,
            title: t('Check-in στην πόρτα', 'Door check-in'),
            content: (
              <div className="space-y-3">
                {!closed && !isHost && <CheckInTicket groupId={group.id} userId={me.id} record={myRecord} hostName={host?.name.split(' ')[0]} />}
                {isHost && <CheckInPanel group={group} members={members} />}
              </div>
            ),
          },
        ])
          // A guest sees «Meet before» only once the host has picked a place: no empty step.
          .filter(({ step }) => step !== 1 || showPreMeet)
          .map(({ step, title, content }, index) => (
          <li key={step} className="relative pl-10">
            <span aria-hidden className="absolute left-0 top-1 flex h-9 w-9 items-center justify-center rounded-full border border-border bg-surface-raised text-sm font-bold text-ink">
              {index + 1}
            </span>
            <details open={activeStep === step} className="group">
              <summary className="flex min-h-11 cursor-pointer list-none items-center rounded-xl border border-border bg-surface-raised px-3 text-sm font-bold text-ink [&::-webkit-details-marker]:hidden">
                {title}
              </summary>
              <div className="pt-2">{content}</div>
            </details>
          </li>
        ))}
      </ol>

      {group.discountUnlocked && group.code && (
        <section className="rounded-2xl border border-border bg-surface-raised p-4" aria-labelledby="code-title">
          <h3 id="code-title" className="flex items-center gap-2 text-sm font-bold text-ink">
            <Tag className="h-4 w-4" aria-hidden /> {t('Κωδικός ομάδας', 'Group code')}
          </h3>
          <p className="mt-2 font-mono text-base font-black tracking-widest text-ink" data-testid="group-code">
            {group.code}
          </p>
          <p className="mt-1 text-xs font-medium text-ink-muted">
            {event.groupDiscount
              ? t(`−${event.groupDiscount.percentage}% στο ταμείο και στη «Συνάντηση πριν».`, `−${event.groupDiscount.percentage}% at the door and at the «meet before».`)
              : t('Δείξ’ τον στο ταμείο.', 'Show it at the door.')}
          </p>
        </section>
      )}

      {minimalMode && (
        <div className="rounded-2xl border border-border/80 bg-surface-raised overflow-hidden">
          <button
            type="button"
            onClick={() => setMinimalMoreOpen((v) => !v)}
            aria-expanded={minimalMoreOpen}
            className="flex w-full items-center justify-between gap-3 px-4 py-3.5 min-h-[52px] text-left text-sm font-semibold text-ink hover:bg-ink/[0.03] transition-colors"
          >
            <span className="min-w-0 truncate">
              {t('Μέλη, προσκλήσεις, εισιτήρια & ασφάλεια', 'Members, invites, tickets & safety')}
              {myTicketUnpaid ? ` · ${t('Εκκρεμεί πληρωμή', 'Payment due')}` : ''}
            </span>
            <ChevronDown
              className={cn('h-4 w-4 shrink-0 text-ink-muted transition-transform duration-200', minimalMoreOpen && 'rotate-180')}
              aria-hidden
            />
          </button>
        </div>
      )}

      {(!minimalMode || minimalMoreOpen) && (
        <div className="space-y-4">
      <section className="rounded-2xl border border-border bg-surface-raised p-4" aria-labelledby="who-title">
        <h3 id="who-title" className="flex items-center gap-2 text-sm font-bold text-ink">
          <Users className="h-4 w-4" aria-hidden /> {t('Ποιοι έρχονται', 'Who is coming')}
        </h3>
        <ul className="mt-2 divide-y divide-border">
          {members.map((m) => (
            <li key={m.id} className="flex items-center gap-3 py-2">
              <PersonAvatar user={m} size="sm" />
              <span className="min-w-0 flex-1">
                <Link to={m.id === me.id ? '/profile' : `/u/${m.id}`} className="-my-1 block truncate py-1 text-sm font-bold text-ink hover:underline">
                  {m.name}
                  {m.id === me.id ? t(' (εσύ)', ' (you)') : ''}
                  {m.id === group.hostId ? t(' · οικοδεσπότης', ' · host') : ''}
                </Link>
                <span className="flex flex-wrap items-center gap-x-2 text-xs font-medium text-ink-muted">
                  <span>{t(TIER[m.trustTier].el, TIER[m.trustTier].en)}</span>
                  {m.selfieVerified && (
                    <span className="inline-flex items-center gap-0.5">
                      <BadgeCheck className="h-3 w-3" aria-hidden /> {t('Selfie', 'Selfie')}
                    </span>
                  )}
                  {m.idVerified && (
                    <span className="inline-flex items-center gap-0.5">
                      <BadgeCheck className="h-3 w-3" aria-hidden /> {t('Ταυτότητα', 'ID')}
                    </span>
                  )}
                </span>
              </span>
            </li>
          ))}
        </ul>
        <GroupInsights group={group} className="mt-2" />
      </section>

      {event.route && <HikeRouteCard route={event.route} revealStart={revealed} />}

      {spotsLeft > 0 && <InvitePanel group={group} event={event} />}

      <GroupTicketsPanel group={group} event={event} members={members} isHost={isHost} />

      {(group.waitlist?.length || group.lastTransfer) && (
        <section className="rounded-2xl border border-border bg-surface-raised p-4" aria-labelledby="waitlist-title">
          <h3 id="waitlist-title" className="flex items-center gap-2 text-sm font-bold text-ink">
            <ListOrdered className="h-4 w-4" aria-hidden /> {t('Λίστα αναμονής', 'Waitlist')}
          </h3>
          {group.waitlist?.length ? (
            <p className="mt-1 text-xs font-medium text-ink">
              {t(
                `${group.waitlist.length} ${group.waitlist.length === 1 ? 'άτομο περιμένει' : 'άτομα περιμένουν'}. Αν κάποιος αποχωρήσει, η θέση περνά αυτόματα στο πρώτο, στην ίδια τιμή, και η ομάδα κρατά την έκπτωση.`,
                `${group.waitlist.length} waiting. If someone leaves, the seat passes to the first one automatically, at the same price, and the group keeps its discount.`,
              )}
            </p>
          ) : null}
          {group.lastTransfer && (
            <p className="mt-1 flex items-center gap-1.5 text-xs font-medium text-ink-muted">
              <Repeat2 className="h-3.5 w-3.5" aria-hidden />
              {t('Τελευταία μεταβίβαση θέσης: ', 'Last seat hand-over: ')}
              {formatPlanWhenDay(group.lastTransfer.at, language)}
              {group.lastTransfer.price ? ` · ${formatEur(group.lastTransfer.price, language)}` : ''}
            </p>
          )}
        </section>
      )}

      <section className="rounded-2xl border border-border bg-surface-raised p-4" aria-labelledby="safety-title">
        <h3 id="safety-title" className="flex items-center gap-2 text-sm font-bold text-ink">
          <LifeBuoy className="h-4 w-4" aria-hidden /> {t('Ομάδα & βοήθεια', 'Group & help')}
        </h3>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => navigate(`/chat/${group.id}`)}>
            <MessageCircle className="mr-1.5 h-4 w-4" aria-hidden /> {t('Συνομιλία ομάδας', 'Group chat')}
          </Button>
          <Button size="sm" variant="outline" onClick={() => navigate('/trust')}>
            {t('Αξιοπιστία', 'Reliability')}
          </Button>
          <Button size="sm" variant="outline" onClick={() => navigate('/report')}>
            {t('Αναφορά', 'Report')}
          </Button>
        </div>
        <p className="mt-2 text-xs font-medium text-ink-muted">
          {t('Συναντιέστε πρώτα σε δημόσιο χώρο. Ενημέρωσε κάποιον δικό σου πού θα είσαι.', 'Meet in a public place first. Tell someone you trust where you will be.')}
        </p>
      </section>

      {!closed && (
        <section className="rounded-2xl border border-border p-4" aria-labelledby="leave-title">
          <h3 id="leave-title" className="text-sm font-bold text-ink">
            {t('Δεν μπορείς τελικά;', 'Can’t make it?')}
          </h3>
          <p className="mt-1 text-xs font-medium text-ink-muted">
            {handsOver
              ? t('Η θέση σου θα περάσει στο πρώτο άτομο της λίστας αναμονής — χωρίς καμία επίπτωση για σένα.', 'Your seat will pass to the first person on the waitlist — with no consequence for you.')
              : lateIfLeaving
                ? t('Λιγότερο από 24 ώρες πριν: αν η θέση μείνει κενή, καταγράφεται αργή ακύρωση (−8 αξιοπιστία), με δυνατότητα ένστασης.', 'Less than 24 hours before: if the seat stays empty, a late cancel is recorded (−8 reliability), and you can appeal.')
                : t('Πες το νωρίς στη συνομιλία.', 'Say it early in the chat.')}
          </p>
          {confirmLeave ? (
            <div className="mt-2 flex gap-2">
              <Button
                size="sm"
                variant="danger"
                onClick={() => {
                  const willHandOver = handsOver;
                  const gid = group.id;
                  leaveGroup(gid);
                  toast.info(
                    willHandOver
                      ? t('Αποχώρησες — η θέση πέρασε στη λίστα αναμονής.', 'You left — your seat passed to the waitlist.')
                      : t('Αποχώρησες από την ομάδα.', 'You have left the group.'),
                    {
                      action: willHandOver
                        ? {
                            label: t('Βρες Nakamas', 'Find Nakamas'),
                            onClick: () => navigate('/buddy-seek'),
                          }
                        : {
                            label: t('Αναίρεση', 'Undo'),
                            onClick: () => joinGroup(gid),
                          },
                    },
                  );
                  navigate('/plans');
                }}
              >
                {t('Ναι, αποχώρηση', 'Yes, leave')}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirmLeave(false)}>
                {t('Μένω', 'I’ll stay')}
              </Button>
            </div>
          ) : (
            <Button size="sm" variant="ghost" className="mt-2" onClick={() => setConfirmLeave(true)}>
              {t('Αποχώρηση από την ομάδα', 'Leave the group')}
            </Button>
          )}
        </section>
      )}
        </div>
      )}

      {shareWallOpen && (
        <Suspense fallback={null}>
          <ShareToWallModal
            eventId={event.id}
            eventTitle={event.title}
            open={shareWallOpen}
            onClose={() => setShareWallOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
