import { useEffect, useState } from 'react';
import { Copy, CreditCard, Send, Store, Ticket, X } from 'lucide-react';
import { toast } from 'sonner';
import { useStore } from '../../store';
import { useLanguage } from '../../lib/i18n';
import { activeTicketPartner } from '../../services/ticketPartner';
import { Button } from '../common/Button';
import type { Event, Group, User } from '../../types';
import { formatEur } from '../../lib/money';
import { countNoun } from '../../lib/plural';

/**
 * Group tickets (more.com-style, adapted). Φ29: with the app's server the host
 * asks the venue itself — a link the box office confirms without an account —
 * and the group tracks who paid. Without a server the demo hold stays, and the
 * panel says so.
 */
export function GroupTicketsPanel({ group, event, members, isHost }: { group: Group; event: Event; members: User[]; isHost: boolean }) {
  const { t } = useLanguage();
  const me = useStore((s) => s.currentUser);
  const reserve = useStore((s) => s.reserveGroupTickets);
  const requestVenueHold = useStore((s) => s.requestVenueHold);
  const pullVenueHold = useStore((s) => s.pullVenueHold);
  const venueHoldLink = useStore((s) => s.venueHoldLink);
  const pay = useStore((s) => s.payTicketShare);
  const cancel = useStore((s) => s.cancelGroupTickets);
  const [asking, setAsking] = useState(false);

  const r = group.tickets && group.tickets.status !== 'cancelled' ? group.tickets : null;
  const awaitingVenue = r?.status === 'awaiting_venue';
  const watchingHold = Boolean(me) && event.isPaid && (awaitingVenue || r?.provider === 'venue' || !r);
  // Members (not only the host) pull the group's hold so confirmation and
  // payments show up on every device. Keep polling while we wait on the venue
  // or on others paying.
  useEffect(() => {
    if (!watchingHold) return;
    const pull = () => {
      if (document.visibilityState === 'visible') void pullVenueHold(group.id);
    };
    pull();
    const timer = window.setInterval(pull, 30_000);
    document.addEventListener('visibilitychange', pull);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', pull);
    };
  }, [watchingHold, group.id, pullVenueHold]);

  if (!event.isPaid) return null;
  const partner = activeTicketPartner();
  const viaVenue = r?.provider === 'venue';
  const paidCount = r ? Object.values(r.payments).filter((p) => p === 'paid').length : 0;
  const myShare = r && me ? r.payments[me.id] : undefined;
  const pct = group.discountUnlocked && event.groupDiscount ? event.groupDiscount.percentage : 0;
  const unit = r?.unitPrice ?? Math.round(event.price * (1 - pct / 100) * 100) / 100;
  const link = isHost ? venueHoldLink(group.id, window.location.origin) : null;

  const hold = async () => {
    setAsking(true);
    try {
      // The venue itself when the server is there; otherwise the demo hold, as before.
      const asked = await requestVenueHold(group.id);
      if (asked === 'created') {
        toast.success(t('Έτοιμο το αίτημα — στείλ’ το στον χώρο.', 'Request ready — send it to the venue.'));
      } else if (asked === 'offline' && reserve(group.id)) {
        toast.success(t('Κρατήθηκαν θέσεις για την ομάδα.', 'Seats held for the group.'));
      } else if (asked === 'denied') {
        toast.error(t('Δεν έχεις δικαίωμα για κράτηση σε αυτή την ομάδα.', 'You cannot request a hold for this group.'));
      } else if (asked === 'conflict') {
        toast.error(t('Ο αριθμός θέσεων άλλαξε — επιβεβαίωσε ξανά.', 'Seat count updated — confirm again.'));
      } else {
        toast.error(t('Δεν έγινε η κράτηση.', 'Could not hold seats.'));
      }
    } finally {
      setAsking(false);
    }
  };
  const copyLink = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      toast.success(t('Ο σύνδεσμος για τον χώρο αντιγράφηκε', 'Venue link copied'));
    } catch {
      toast.error(t('Δεν έγινε αντιγραφή — δοκίμασε ξανά', 'Copy failed — try again'));
    }
  };
  const shareLink = async () => {
    const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void> };
    if (link && nav.share) {
      await nav
        .share({ title: event.title, text: t(`Κράτηση ${group.members.length} ${group.members.length === 1 ? 'θέσης' : 'θέσεων'} για «${event.title}»`, `Hold ${countNoun(group.members.length, 'seat', 'seats')} for «${event.title}»`), url: link })
        .catch(() => undefined);
    } else void copyLink();
  };

  const cancelButton = isHost && (r?.status === 'awaiting_payments' || awaitingVenue) && (
    <Button
      size="sm"
      variant="ghost"
      onClick={() => {
        void (async () => {
          if (!(await cancel(group.id))) {
            toast.error(t('Δεν ακυρώθηκε — δοκίμασε ξανά.', 'Could not cancel — try again.'));
            return;
          }
          toast.message(t('Η κράτηση ακυρώθηκε.', 'The hold was cancelled.'), {
            action: { label: t('Ξανά κράτηση', 'Hold again'), onClick: () => void hold() },
          });
        })();
      }}
    >
      <X className="mr-1.5 h-4 w-4" aria-hidden /> {t('Ακύρωση κράτησης', 'Cancel hold')}
    </Button>
  );

  return (
    <section className="rounded-2xl border border-border bg-surface-raised p-4" aria-labelledby="tickets-title">
      <h3 id="tickets-title" className="flex items-center gap-2 text-sm font-bold text-ink">
        <Ticket className="h-4 w-4" aria-hidden /> {t('Εισιτήρια ομάδας', 'Group tickets')}
      </h3>
      <p className="mt-1 text-xs font-medium text-ink-muted">
        {t(`${formatEur(unit, 'el')} το άτομο${pct ? ` (με −${pct}% ομαδική έκπτωση)` : ''}. Ο καθένας πληρώνει μόνο το δικό του.`, `${formatEur(unit, 'en')} per person${pct ? ` (with −${pct}% group discount)` : ''}. Everyone pays only their own share.`)}
      </p>

      {awaitingVenue ? (
        <div className="mt-3 space-y-2">
          <p className="flex items-center gap-1.5 text-sm font-bold text-ink" role="status">
            <Store className="h-4 w-4" aria-hidden />
            {t(`Περιμένουμε τον χώρο να επιβεβαιώσει ${countNoun(Object.keys(r!.payments).length, 'θέση', 'θέσεις')}`, `Waiting for the venue to confirm ${countNoun(Object.keys(r!.payments).length, 'seat', 'seats')}`)}
          </p>
          {isHost && link ? (
            <>
              <p className="text-xs font-medium text-ink-muted">
                {t('Στείλε αυτόν τον σύνδεσμο στο ταμείο του χώρου (email ή μήνυμα). Επιβεβαιώνουν χωρίς λογαριασμό· θα το δεις εδώ.', 'Send this link to the venue’s box office (email or message). They confirm without an account; you will see it here.')}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => void shareLink()}>
                  <Send className="mr-1.5 h-4 w-4" aria-hidden /> {t('Στείλε στον χώρο', 'Send to the venue')}
                </Button>
                <Button size="sm" variant="outline" onClick={() => void copyLink()}>
                  <Copy className="mr-1.5 h-4 w-4" aria-hidden /> {t('Αντιγραφή', 'Copy')}
                </Button>
                {cancelButton}
              </div>
            </>
          ) : (
            <div className="space-y-2">
              <p className="text-xs font-medium text-ink-muted">{t('Ο/Η οικοδεσπότης ζήτησε θέσεις από τον χώρο.', 'The host asked the venue for seats.')}</p>
              {isHost && cancelButton}
            </div>
          )}
        </div>
      ) : r?.status === 'declined' ? (
        <div className="mt-3 space-y-2">
          <p className="text-sm font-bold text-ink" role="status">
            {t('Ο χώρος δεν μπορεί να κρατήσει θέσεις.', 'The venue cannot hold seats.')}
            {r.venue?.note ? ` «${r.venue.note}»` : ''}
          </p>
          {isHost && (
            <Button size="sm" onClick={() => void hold()} disabled={asking}>
              <Ticket className="mr-1.5 h-4 w-4" aria-hidden /> {t('Ζήτα ξανά', 'Ask again')}
            </Button>
          )}
        </div>
      ) : r ? (
        <>
          {viaVenue && r.venue?.decidedAt && (
            <p className="mt-3 flex items-start gap-1.5 text-xs font-semibold text-ink">
              <Store className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              {t('Ο χώρος επιβεβαίωσε τις θέσεις.', 'The venue confirmed the seats.')}
              {r.venue.note ? ` «${r.venue.note}»` : ''}
            </p>
          )}
          <p className="mt-3 text-sm font-bold text-ink" role="status">
            {r.status === 'issued'
              ? viaVenue
                ? t('Όλοι πλήρωσαν — οι θέσεις σας περιμένουν.', 'Everyone has paid — your seats are waiting.')
                : t('Τα εισιτήρια εκδόθηκαν για όλη την ομάδα.', 'Tickets were issued for the whole group.')
              : t(`Πλήρωσαν ${paidCount} από ${Object.keys(r.payments).length}`, `${paidCount} of ${Object.keys(r.payments).length} have paid`)}
          </p>
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {members.map((m) => (
              <li key={m.id} className="rounded-full border border-border px-2.5 py-1 text-xs font-semibold text-ink">
                {m.name.split(' ')[0]} · {r.payments[m.id] === 'paid' ? t('πλήρωσε', 'paid') : t('εκκρεμεί', 'pending')}
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap gap-2">
            {myShare === 'pending' && r.status === 'awaiting_payments' && (
              <Button
                size="sm"
                onClick={() => {
                  void (async () => {
                    if (!(await pay(group.id))) {
                      toast.error(t('Δεν σημειώθηκε η πληρωμή — δοκίμασε ξανά.', 'Payment was not marked — try again.'));
                      return;
                    }
                    toast.success(viaVenue ? t('Σημειώθηκε ότι πλήρωσες.', 'Marked as paid.') : t('Το μερίδιό σου πληρώθηκε.', 'Your share was paid.'));
                  })();
                }}
              >
                <CreditCard className="mr-1.5 h-4 w-4" aria-hidden />
                {viaVenue
                  ? t(`Πλήρωσα το μερίδιό μου (${formatEur(unit, 'el')})`, `I paid my share (${formatEur(unit, 'en')})`)
                  : t(`Πλήρωσε το μερίδιό σου (${formatEur(unit, 'el')})`, `Pay your share (${formatEur(unit, 'en')})`)}
              </Button>
            )}
            {cancelButton}
          </div>
        </>
      ) : isHost ? (
        <div className="mt-3">
          <Button size="sm" onClick={() => void hold()} disabled={asking} aria-busy={asking || undefined}>
            <Ticket className="mr-1.5 h-4 w-4" aria-hidden /> {t(`Κράτησε ${countNoun(group.members.length, 'θέση', 'θέσεις')} μαζί`, `Hold ${countNoun(group.members.length, 'seat', 'seats')} together`)}
          </Button>
        </div>
      ) : (
        <p className="mt-3 text-xs font-medium text-ink-muted">{t('Ο/Η οικοδεσπότης μπορεί να κρατήσει θέσεις για όλους μαζί.', 'The host can hold seats for everyone together.')}</p>
      )}

      {/* One line on how payment works here — never a partner negotiation note. */}
      <p className="mt-3 text-xs font-medium text-ink-muted">
        {viaVenue
          ? t('Οι θέσεις κρατιούνται απευθείας από τον χώρο· πληρωμή στην είσοδο ή στον/στην οικοδεσπότη.', 'Seats are held by the venue itself; pay at the door or to the host.')
          : t(partner.noteEl, partner.noteEn)}
      </p>
    </section>
  );
}
