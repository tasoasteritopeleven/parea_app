import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { CheckCircle2, Info, Store } from 'lucide-react';
import { useLanguage } from '../../lib/i18n';
import { formatEur } from '../../lib/money';
import { decideAsVenue, readHoldAsVenue, type HoldViewDto, type VenueRead } from '../../services/ticketHoldsApi';

/**
 * Φ29 — the venue's side of a group seat hold: opened from the link the host
 * sent, no account. The box office sees the request and confirms or declines,
 * with an optional note for the group. Nothing personal is shown: the event,
 * the number of seats, the price and the host's first name.
 */
export default function VenueHoldPage() {
  const { holdId = '' } = useParams();
  const { hash } = useLocation();
  const { t, language, setLanguage } = useLanguage();
  const venueKey = new URLSearchParams(hash.replace(/^#/, '')).get('k') ?? '';
  const [hold, setHold] = useState<VenueRead | undefined>(undefined);
  const [note, setNote] = useState('');
  const [sending, setSending] = useState<'confirmed' | 'declined' | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    if (!venueKey) {
      setHold('forbidden');
      return;
    }
    void readHoldAsVenue(holdId, venueKey).then((r) => alive && setHold(r));
    return () => {
      alive = false;
    };
  }, [holdId, venueKey]);

  const decide = async (decision: 'confirmed' | 'declined') => {
    setSending(decision);
    setError('');
    const r = await decideAsVenue(holdId, venueKey, decision, note);
    setSending(null);
    if (r === 'error') {
      setError(t('Δεν στάλθηκε. Έλεγξε τη σύνδεση και δοκίμασε ξανά.', 'Not sent. Check your connection and try again.'));
      return;
    }
    // Already answered (e.g. from another computer): show the current answer.
    setHold(r === 'already_decided' ? await readHoldAsVenue(holdId, venueKey) : r);
  };

  const shell = (children: ReactNode) => (
    <main id="main-content" className="min-h-screen bg-surface px-4 py-6 text-ink">
      <div className="mx-auto max-w-md space-y-4">
        <div className="flex items-center justify-between">
          <Link to="/" className="tap-area-y text-sm font-black text-ink">
            Nakamas
          </Link>
          <button
            type="button"
            onClick={() => setLanguage(language === 'el' ? 'en' : 'el')}
            className="min-h-9 rounded-full border border-border px-3 text-xs font-bold text-ink"
          >
            {language === 'el' ? 'English' : 'Ελληνικά'}
          </button>
        </div>
        {children}
      </div>
    </main>
  );

  if (hold === undefined) {
    return shell(
      <p role="status" className="rounded-2xl border border-border bg-surface-raised p-5 text-sm font-bold">
        {t('Ανοίγει το αίτημα…', 'Opening the request…')}
      </p>,
    );
  }
  if (typeof hold === 'string') {
    return shell(
      <section role="status" className="rounded-2xl border border-border bg-surface-raised p-5">
        <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight">
          <Info className="h-5 w-5 shrink-0" aria-hidden />
          {hold === 'unavailable' ? t('Δεν υπάρχει σύνδεση με τον server', 'No connection to the server') : t('Ο σύνδεσμος δεν ισχύει', 'This link is not valid')}
        </h1>
        <p className="mt-1 text-sm font-medium text-ink-muted">
          {hold === 'unavailable'
            ? t('Δοκίμασε ξανά σε λίγο.', 'Try again in a moment.')
            : t('Ίσως κόπηκε κατά την αντιγραφή. Ζήτα από την ομάδα να σου τον ξαναστείλει.', 'It may have been cut when copied. Ask the group to send it again.')}
        </p>
      </section>,
    );
  }

  const h: HoldViewDto = hold;
  const total = Math.round(h.card.seats * h.card.unitPrice * 100) / 100;
  const decided = h.status !== 'pending';

  return shell(
    <>
      <section className="rounded-2xl border border-border bg-surface-raised p-5" aria-labelledby="hold-title">
        <p className="flex items-center gap-1.5 text-xs font-bold text-ink-muted">
          <Store className="h-4 w-4" aria-hidden /> {t('Αίτημα κράτησης θέσεων', 'Seat hold request')}
        </p>
        <h1 id="hold-title" className="mt-1 text-lg font-bold tracking-tight">
          {h.card.eventTitle}
        </h1>
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          <dt className="font-medium text-ink-muted">{t('Πότε', 'When')}</dt>
          <dd className="font-bold">
            {h.card.date} · {h.card.time}
          </dd>
          <dt className="font-medium text-ink-muted">{t('Θέσεις', 'Seats')}</dt>
          <dd className="font-bold">{h.card.seats}</dd>
          <dt className="font-medium text-ink-muted">{t('Τιμή / άτομο', 'Price / person')}</dt>
          <dd className="font-bold">{formatEur(h.card.unitPrice, language === 'el' ? 'el' : 'en')}</dd>
          <dt className="font-medium text-ink-muted">{t('Σύνολο', 'Total')}</dt>
          <dd className="font-bold">{formatEur(total, language === 'el' ? 'el' : 'en')}</dd>
          <dt className="font-medium text-ink-muted">{t('Στο όνομα', 'Name')}</dt>
          <dd className="font-bold">{h.card.hostFirstName || '—'}</dd>
        </dl>
      </section>

      {decided ? (
        <section role="status" className="rounded-2xl border border-border bg-surface-raised p-5">
          <p className="flex items-center gap-2 text-sm font-bold">
            {h.status === 'confirmed' ? <CheckCircle2 className="h-5 w-5" aria-hidden /> : <Info className="h-5 w-5" aria-hidden />}
            {h.status === 'confirmed'
              ? t('Επιβεβαιώθηκε — η ομάδα το είδε.', 'Confirmed — the group can see it.')
              : h.status === 'declined'
                ? t('Απορρίφθηκε — η ομάδα ενημερώθηκε.', 'Declined — the group was told.')
                : t('Η ομάδα ακύρωσε το αίτημα.', 'The group cancelled the request.')}
          </p>
          {h.note && <p className="mt-1 text-sm font-medium text-ink-muted">«{h.note}»</p>}
        </section>
      ) : (
        <section className="space-y-3 rounded-2xl border border-border bg-surface-raised p-5">
          <div>
            <label htmlFor="hold-note" className="text-xs font-bold">
              {t('Σημείωση για την ομάδα (προαιρετικό)', 'Note for the group (optional)')}
            </label>
            <input
              id="hold-note"
              value={note}
              maxLength={200}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t('π.χ. Στο όνομα Αλέξης · κωδικός 4821', 'e.g. On Alex’s name · code 4821')}
              className="mt-1 min-h-9 w-full rounded-xl border border-border bg-surface px-3 text-sm font-medium"
            />
          </div>
          {error && (
            <p role="alert" className="text-xs font-bold text-red-700 dark:text-red-300">
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={sending !== null}
              onClick={() => void decide('confirmed')}
              className="min-h-9 flex-1 rounded-full bg-accent px-4 text-xs font-bold text-accent-fg disabled:opacity-60"
            >
              {sending === 'confirmed' ? t('Στέλνεται…', 'Sending…') : t('Επιβεβαίωση θέσεων', 'Confirm seats')}
            </button>
            <button
              type="button"
              disabled={sending !== null}
              onClick={() => void decide('declined')}
              className="min-h-9 rounded-full border border-border px-4 text-xs font-bold disabled:opacity-60"
            >
              {sending === 'declined' ? t('Στέλνεται…', 'Sending…') : t('Δεν γίνεται', 'Not possible')}
            </button>
          </div>
          <p className="text-xs font-medium text-ink-muted">
            {t('Η πληρωμή γίνεται στην είσοδο. Δεν χρειάζεται λογαριασμός.', 'Payment is at the door. No account needed.')}
          </p>
        </section>
      )}
    </>,
  );
}
