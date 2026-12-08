import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  Car,
  Check,
  ExternalLink,
  Footprints,
  LocateFixed,
  ParkingCircle,
  Plus,
  Send,
  TrainFront,
  Users,
  X,
} from 'lucide-react';
import { useStore } from '../../store';
import { useChatStore } from '../../store/chatStore';
import { useLanguage } from '../../lib/i18n';
import { cn } from '../../lib/utils';
import { countNoun } from '../../lib/plural';
import { canOpenConversation } from '../../lib/chatPermissions';
import {
  formatCarpoolChatAnnouncement,
  removeMyCarpoolOffer,
  toggleCarpoolSeat,
  upsertMyCarpoolOffer,
  type CarpoolOffer,
} from '../../lib/conditions/carpool';
import type { TravelEstimate } from '../../lib/conditions/traffic';
import {
  compareTransportModes,
  type ParkingDifficulty,
  type TransportChoiceMode,
} from '../../lib/conditions/transport';
import { useEventCarpool } from '../../hooks/useEventCarpool';
import type { LocationStatus } from '../../hooks/useConditions';
import type { Event, Group, User } from '../../types';
import type { CompanyJoinRequest } from '../../types/companyRequest';

const PARKING_TONE: Record<ParkingDifficulty, string> = {
  easy: 'text-emerald-700 dark:text-emerald-400',
  moderate: 'text-amber-700 dark:text-amber-400',
  hard: 'text-rose-700 dark:text-rose-400',
};

const MODE_META: Record<
  TransportChoiceMode,
  { el: string; en: string; Icon: typeof Car }
> = {
  drive: { el: 'Αυτοκίνητο', en: 'Drive', Icon: Car },
  transit: { el: 'ΜΜΜ', en: 'Transit', Icon: TrainFront },
  walk: { el: 'Περπάτημα', en: 'Walk', Icon: Footprints },
};

const SEAT_CHOICES = [1, 2, 3, 4] as const;

interface TransportParkingCardProps {
  event: Event;
  origin: { lat: number; lng: number } | null;
  travel: TravelEstimate | null;
  start: Date | null;
  wet?: boolean;
  locationStatus: LocationStatus;
  onEnableLocation: () => void;
  myGroup?: Group;
  me: User | null;
  groups: Group[];
  companyJoinRequests: CompanyJoinRequest[];
  blockedUserIds: string[];
}

/**
 * Side-by-side comparison of Driving (+ parking difficulty & cushion),
 * Public Transit (ΜΜΜ), and Walking — paired with a live interactive
 * group carpool roster (who has a car, free seats, pickup area, 1-tap seat claim).
 */
export function TransportParkingCard({
  event,
  origin,
  travel,
  start,
  wet = false,
  locationStatus,
  onEnableLocation,
  myGroup,
  me,
  groups,
  companyJoinRequests,
  blockedUserIds,
}: TransportParkingCardProps) {
  const { t, language } = useLanguage();
  const isGreek = language === 'el';
  const users = useStore((s) => s.users);
  const ensureConversation = useChatStore((s) => s.ensureEventGroupConversation);
  const sendRichMessage = useChatStore((s) => s.sendRichMessage);

  const selfId = me?.id ?? 'guest_self';
  const selfName = me?.name?.split(' ')[0] || t('Εσύ', 'You');

  const [offeringFormOpen, setOfferingFormOpen] = useState(false);
  const [seatsDraft, setSeatsDraft] = useState<number>(3);
  const [pickupDraft, setPickupDraft] = useState('');
  const [chatShared, setChatShared] = useState(false);

  const comparison = useMemo(
    () => compareTransportModes({ event, origin, travel, start, wet }),
    [event, origin, travel, start, wet],
  );

  const { offers, driverCount, totalFreeSeats } = useEventCarpool({
    event,
    groups,
    users,
    selfUserId: selfId,
  });

  const myOffer = useMemo(
    () => offers.find((o) => o.driverId === selfId) ?? null,
    [offers, selfId],
  );

  const handleSaveMyOffer = (e: React.FormEvent) => {
    e.preventDefault();
    upsertMyCarpoolOffer({
      eventId: event.id,
      driverId: selfId,
      driverName: selfName,
      driverPhotoUrl: me?.photoUrl,
      seatsTotal: seatsDraft,
      pickupArea: pickupDraft,
      groupId: myGroup?.id,
    });
    setOfferingFormOpen(false);
    setPickupDraft('');
    setChatShared(false);
    toast.success(
      t(
        `Δήλωσες carpool με ${countNoun(seatsDraft, 'ελεύθερη θέση', 'ελεύθερες θέσεις')}`,
        `Carpool listed with ${countNoun(seatsDraft, 'free seat', 'free seats')}`,
      ),
    );
  };

  const handleRemoveMyOffer = () => {
    removeMyCarpoolOffer(event.id, selfId);
    setChatShared(false);
    toast(t('Αφαίρεσες το αυτοκίνητό σου από το carpool', 'Removed your carpool offer'));
  };

  const handleToggleSeat = (offer: CarpoolOffer) => {
    const res = toggleCarpoolSeat({
      eventId: event.id,
      offer,
      riderId: selfId,
    });
    if (res.reserved) {
      toast.success(
        t(
          `Κράτησες θέση στο αυτοκίνητο του/της ${offer.driverName}`,
          `Seat reserved in ${offer.driverName}’s car`,
        ),
      );
    } else {
      toast(
        t(
          `Ακύρωσες τη θέση σου από το carpool του/της ${offer.driverName}`,
          `Released your seat in ${offer.driverName}’s car`,
        ),
      );
    }
  };

  const announceCarpoolInChat = (offer: CarpoolOffer) => {
    if (!me || !myGroup) return;
    const conversationId = ensureConversation({
      groupId: myGroup.id,
      eventId: event.id,
      title: event.title,
      participantUserIds: myGroup.members,
      selfUserId: me.id,
    });
    const conv = useChatStore.getState().conversations.find((c) => c.id === conversationId);
    if (!conv) return;
    const perm = canOpenConversation(me, conv, {
      groups,
      companyJoinRequests,
      blockedUserIds,
    });
    if (!perm.canSend) {
      toast.error(
        perm.reasonIfLocked
          ? t(perm.reasonIfLocked.el, perm.reasonIfLocked.en)
          : t('Η συνομιλία είναι κλειδωμένη', 'Conversation is locked'),
      );
      return;
    }

    const freeSeats = Math.max(1, offer.seatsTotal - offer.riderIds.length);
    const body = formatCarpoolChatAnnouncement({
      eventTitle: event.title,
      locationArea: event.locationArea,
      seatsTotal: freeSeats,
      pickupArea: offer.pickupArea,
      isGreek,
    });

    sendRichMessage({
      conversationId,
      senderId: me.id,
      body,
      type: 'text',
    });

    setChatShared(true);
    toast.success(t('Η πρόταση carpool στάλθηκε στο chat της παρέας', 'Carpool shared in group chat'));
  };

  return (
    <div
      className="space-y-3 rounded-2xl border border-border/80 bg-surface-raised/88 p-3.5 shadow-soft backdrop-blur-md"
      data-transport-parking=""
    >
      {/* 1. Header: Title + Unboxed Semantic Parking Clarity */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-xs font-semibold text-ink">
          <ParkingCircle className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden />
          {t('Μέσο μετακίνησης & Πάρκινγκ', 'Transport & Parking')}
        </h3>
        <span
          className={cn(
            'text-2xs font-bold whitespace-nowrap',
            PARKING_TONE[comparison.parking.difficulty],
          )}
          data-parking-difficulty={comparison.parking.difficulty}
        >
          {t(comparison.parking.labelEl, comparison.parking.labelEn)}
        </span>
      </div>

      {/* 2. Crisp 1-line recommendation + parking context */}
      <div className="space-y-0.5">
        <p className="text-xs font-semibold leading-snug text-ink">
          {t(comparison.verdictEl, comparison.verdictEn)}
        </p>
        <p className="text-2xs font-medium leading-snug text-ink-muted">
          {t(comparison.parking.noteEl, comparison.parking.noteEn)}
        </p>
      </div>

      {/* 3. 3-Mode Comparison Grid when location is available */}
      {comparison.options.length > 0 ? (
        <div className="grid grid-cols-3 gap-2">
          {comparison.options.map((opt) => {
            const meta = MODE_META[opt.mode];
            const Icon = meta.Icon;
            const tileClass = cn(
              'flex flex-col justify-between gap-1 rounded-xl border p-2.5 text-left transition-colors',
              opt.recommended
                ? 'border-emerald-500/45 bg-emerald-500/10'
                : opt.available
                  ? 'border-border/70 bg-surface/85 hover:border-accent/45'
                  : 'border-border/50 bg-surface/45 opacity-60',
            );

            const content = (
              <>
                <div className="flex items-center justify-between gap-1">
                  <span className="inline-flex min-w-0 items-center gap-1 text-2xs font-semibold text-ink-muted">
                    <Icon
                      className={cn(
                        'h-3 w-3 shrink-0',
                        opt.recommended ? 'text-emerald-600 dark:text-emerald-400' : 'text-accent',
                      )}
                      aria-hidden
                    />
                    <span className="truncate">{t(meta.el, meta.en)}</span>
                  </span>
                  {opt.available && opt.directionsHref && (
                    <ExternalLink className="h-2.5 w-2.5 shrink-0 text-ink-muted opacity-65" aria-hidden />
                  )}
                </div>

                <div className="flex items-baseline gap-1 tabular-nums">
                  <span className="text-base font-extrabold leading-tight text-ink">
                    {opt.available ? `~${opt.minutes}′` : '—'}
                  </span>
                  {opt.recommended && (
                    <span className="text-2xs font-bold text-emerald-700 dark:text-emerald-400">
                      {t('Ιδανικό', 'Best')}
                    </span>
                  )}
                </div>

                <p className="truncate text-2xs font-medium text-ink-muted" title={t(opt.noteEl, opt.noteEn)}>
                  {t(opt.noteEl, opt.noteEn)}
                </p>
              </>
            );

            if (opt.available && opt.directionsHref) {
              return (
                <a
                  key={opt.mode}
                  href={opt.directionsHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-transport-mode={opt.mode}
                  className={tileClass}
                >
                  {content}
                </a>
              );
            }

            return (
              <div key={opt.mode} data-transport-mode={opt.mode} className={tileClass}>
                {content}
              </div>
            );
          })}
        </div>
      ) : (
        locationStatus !== 'unsupported' && (
          <button
            type="button"
            onClick={onEnableLocation}
            disabled={locationStatus === 'asking'}
            className="tap-area inline-flex min-h-7 items-center gap-1.5 text-xs font-semibold text-accent-strong transition-colors hover:underline disabled:opacity-60"
          >
            <LocateFixed className="h-3.5 w-3.5 shrink-0" aria-hidden />
            {locationStatus === 'asking'
              ? t('Αναμονή άδειας…', 'Waiting for location…')
              : t(
                  'Σύγκρινε χρόνους Αυτοκίνητο / ΜΜΜ / Περπάτημα',
                  'Compare Drive / Transit / Walk times',
                )}
          </button>
        )
      )}

      {/* 4. Group Carpool Roster (Μοιρασμένη διαδρομή) */}
      <div className="space-y-2 border-t border-border/75 pt-2.5" data-carpool-section="">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden />
            <h4 className="text-xs font-semibold text-ink">
              {t('Carpool παρέας', 'Group carpool')}
            </h4>
          </div>
          <span
            className={cn(
              'text-2xs font-semibold tabular-nums',
              totalFreeSeats > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-ink-muted',
            )}
          >
            {driverCount > 0
              ? t(
                  `${countNoun(driverCount, 'όχημα', 'οχήματα')} · ${countNoun(totalFreeSeats, 'θέση ελεύθερη', 'θέσεις ελεύθερες')}`,
                  `${countNoun(driverCount, 'car', 'cars')} · ${countNoun(totalFreeSeats, 'seat open', 'seats open')}`,
                )
              : t('Κανένα όχημα ακόμα', 'No rides listed yet')}
          </span>
        </div>

        {/* Active drivers list */}
        {offers.length > 0 && (
          <ul className="divide-y divide-border/55">
            {offers.map((offer) => {
              const isMine = offer.driverId === selfId;
              const freeSeats = Math.max(0, offer.seatsTotal - offer.riderIds.length);
              const joinedByMe = offer.riderIds.includes(selfId);
              const initial = (offer.driverName.trim()[0] || '?').toUpperCase();

              return (
                <li
                  key={offer.driverId}
                  data-carpool-offer={offer.driverId}
                  className="flex items-center justify-between gap-2 py-1.5"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-surface text-2xs font-bold text-ink">
                      {offer.driverPhotoUrl ? (
                        <img
                          src={offer.driverPhotoUrl}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        initial
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-ink">
                        {isMine ? t('Εσύ (οδηγός)', 'You (driver)') : offer.driverName}
                        {offer.pickupArea && (
                          <span className="font-medium text-ink-muted">
                            {' · '}
                            {t(`από ${offer.pickupArea}`, `from ${offer.pickupArea}`)}
                          </span>
                        )}
                      </p>
                      <p className="text-2xs font-medium tabular-nums text-ink-muted">
                        {freeSeats > 0
                          ? t(
                              `${freeSeats}/${offer.seatsTotal} θέσεις ελεύθερες`,
                              `${freeSeats}/${offer.seatsTotal} seats free`,
                            )
                          : t('Όλες οι θέσεις κατειλημμένες', 'All seats taken')}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    {isMine ? (
                      <>
                        {myGroup && me && (
                          <button
                            type="button"
                            onClick={() => announceCarpoolInChat(offer)}
                            className={cn(
                              'tap-area inline-flex min-h-7 items-center gap-1 whitespace-nowrap rounded-lg border px-2 text-2xs font-semibold transition-colors',
                              chatShared
                                ? 'border-emerald-500/45 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                                : 'border-border bg-surface text-ink hover:border-accent/45',
                            )}
                          >
                            {chatShared ? (
                              <>
                                <Check className="h-3 w-3 shrink-0" aria-hidden />
                                {t('Στάλθηκε', 'Sent')}
                              </>
                            ) : (
                              <>
                                <Send className="h-3 w-3 shrink-0 text-accent" aria-hidden />
                                {t('Στο chat', 'To chat')}
                              </>
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleRemoveMyOffer}
                          aria-label={t('Αφαίρεση carpool', 'Remove my carpool')}
                          className="tap-area flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface text-ink-muted transition-colors hover:text-ink"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        aria-pressed={joinedByMe}
                        disabled={!joinedByMe && freeSeats === 0}
                        onClick={() => handleToggleSeat(offer)}
                        data-carpool-claim={offer.driverId}
                        className={cn(
                          'tap-area inline-flex min-h-7 items-center gap-1 whitespace-nowrap rounded-lg border px-2.5 text-2xs font-semibold transition-colors disabled:opacity-50',
                          joinedByMe
                            ? 'border-emerald-500/45 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                            : 'border-border bg-surface text-ink hover:border-accent/45 hover:text-accent-strong',
                        )}
                      >
                        {joinedByMe ? (
                          <>
                            <Check className="h-3 w-3 shrink-0" aria-hidden />
                            {t('Κρατήθηκε', 'Reserved')}
                          </>
                        ) : freeSeats === 0 ? (
                          t('Γεμάτο', 'Full')
                        ) : (
                          t('Κράτηση θέσης', 'Claim seat')
                        )}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {/* 1-tap inline carpool offer form for the current user */}
        {!myOffer && (
          offeringFormOpen ? (
            <form onSubmit={handleSaveMyOffer} className="space-y-2 rounded-xl border border-border/75 bg-surface/80 p-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-2xs font-semibold text-ink-muted">
                  {t('Ελεύθερες θέσεις:', 'Free seats:')}
                </span>
                <div className="flex items-center gap-1" role="group" aria-label={t('Θέσεις carpool', 'Carpool seats')}>
                  {SEAT_CHOICES.map((n) => (
                    <button
                      key={n}
                      type="button"
                      aria-pressed={seatsDraft === n}
                      onClick={() => setSeatsDraft(n)}
                      className={cn(
                        'tap-area inline-flex h-7 w-7 items-center justify-center rounded-lg border text-2xs font-bold tabular-nums transition-colors',
                        seatsDraft === n
                          ? 'border-accent bg-accent text-accent-fg'
                          : 'border-border bg-surface-raised text-ink-muted hover:text-ink',
                      )}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={pickupDraft}
                  onChange={(e) => setPickupDraft(e.target.value)}
                  placeholder={t('Αφετηρία (π.χ. Παγκράτι)', 'Pickup (e.g. Pangrati)')}
                  maxLength={40}
                  className="min-h-8 min-w-0 flex-1 rounded-xl border border-border bg-surface-raised px-2.5 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
                />
                <button
                  type="submit"
                  className="tap-area inline-flex min-h-8 shrink-0 items-center rounded-xl bg-accent px-3 text-xs font-semibold text-accent-fg transition-colors hover:bg-accent-strong"
                >
                  {t('Δήλωση', 'Offer')}
                </button>
                <button
                  type="button"
                  onClick={() => setOfferingFormOpen(false)}
                  aria-label={t('Ακύρωση', 'Cancel')}
                  className="tap-area flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-raised text-ink-muted hover:text-ink"
                >
                  <X className="h-3.5 w-3.5" aria-hidden />
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setOfferingFormOpen(true)}
              data-carpool-offer-trigger=""
              className="tap-area inline-flex min-h-8 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-border bg-surface/65 px-3 text-xs font-semibold text-ink transition-colors hover:border-accent/50 hover:bg-surface"
            >
              <Plus className="h-3.5 w-3.5 text-accent" aria-hidden />
              {t('Έχω αυτοκίνητο — πρόσφερε carpool', 'I have a car — offer carpool')}
            </button>
          )
        )}
      </div>
    </div>
  );
}
