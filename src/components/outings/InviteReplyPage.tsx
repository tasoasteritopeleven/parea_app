import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { CheckCircle2, Info } from 'lucide-react';
import { useStore } from '../../store';
import { useLanguage } from '../../lib/i18n';
import type { InviteReplyOutcome } from '../../store/outingsSlice';

/**
 * Φ29 — a guest's answer that came back as a link (no server). Opened on the
 * inviting device it counts at once; anywhere else it says where to open it.
 */
export default function InviteReplyPage() {
  const { inviteId = '' } = useParams();
  const { hash } = useLocation();
  const { t } = useLanguage();
  const receive = useStore((s) => s.receiveInviteReply);
  const signedIn = useStore((s) => Boolean(s.currentUser));
  const [outcome, setOutcome] = useState<InviteReplyOutcome | null>(null);
  // Applied once per page, also under React's development double-mount.
  const applied = useRef(false);
  useEffect(() => {
    if (applied.current) return;
    applied.current = true;
    setOutcome(receive(inviteId, hash));
  }, [inviteId, hash, receive]);

  const statusLabel = (s?: string) =>
    s === 'going' ? t('έρχεται', 'is coming') : s === 'maybe' ? t('ίσως', 'maybe') : t('δεν μπορεί', 'can’t make it');

  const shell = (icon: ReactNode, title: string, body: string, actions?: ReactNode) => (
    <main id="main-content" className="min-h-screen bg-surface px-4 py-6 text-ink">
      <div className="mx-auto max-w-md space-y-4">
        <Link to="/" className="tap-area-y text-sm font-black text-ink">
          Nakamas
        </Link>
        <section role="status" className="rounded-2xl border border-border bg-surface-raised p-5">
          <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight text-ink">
            {icon}
            {title}
          </h1>
          <p className="mt-1 text-sm font-medium text-ink-muted">{body}</p>
          {actions && <div className="mt-4 flex flex-wrap gap-2">{actions}</div>}
        </section>
      </div>
    </main>
  );
  const primary = (to: string, label: string) => (
    <Link to={to} className="inline-flex min-h-9 items-center rounded-full bg-accent px-4 text-xs font-bold text-accent-fg">
      {label}
    </Link>
  );

  if (!outcome) return shell(null, t('Ανοίγει η απάντηση…', 'Opening the answer…'), '');
  const name = outcome.reply?.name ?? '';

  switch (outcome.result) {
    case 'recorded':
    case 'updated':
      return shell(
        <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden />,
        outcome.result === 'recorded'
          ? t(`Η απάντηση της/του ${name} καταχωρήθηκε`, `${name}’s answer is in`)
          : t(`Η απάντηση της/του ${name} άλλαξε`, `${name}’s answer changed`),
        t(`${name}: ${statusLabel(outcome.reply?.status)}.`, `${name} ${statusLabel(outcome.reply?.status)}.`),
        outcome.groupId ? primary(`/night/${outcome.groupId}`, t('Δες όλες τις απαντήσεις', 'See all answers')) : null,
      );
    case 'closed':
      return shell(
        <Info className="h-5 w-5 shrink-0" aria-hidden />,
        t('Η έξοδος δεν δέχεται πια απαντήσεις', 'This outing no longer takes answers'),
        t(`Η απάντηση της/του ${name} δεν καταχωρήθηκε.`, `${name}’s answer was not added.`),
        outcome.groupId ? primary(`/night/${outcome.groupId}`, t('Η βραδιά μας', 'Our night')) : null,
      );
    case 'not_here':
      return shell(
        <Info className="h-5 w-5 shrink-0" aria-hidden />,
        t('Αυτή η απάντηση είναι για όποιον έστειλε την πρόσκληση', 'This answer is for whoever sent the invite'),
        signedIn
          ? t(
              'Άνοιξέ τη στο κινητό από το οποίο στάλθηκε η πρόσκληση· εκεί καταχωρείται με ένα άγγιγμα.',
              'Open it on the phone the invite was sent from; it counts there in one tap.',
            )
          : t(
              'Αν την έστειλες εσύ, συνδέσου στη συσκευή από την οποία τη μοιράστηκες και άνοιξε ξανά τον σύνδεσμο.',
              'If you sent it, sign in on the device you shared it from and open the link again.',
            ),
        signedIn ? null : primary('/login', t('Σύνδεση', 'Sign in')),
      );
    default:
      return shell(
        <Info className="h-5 w-5 shrink-0" aria-hidden />,
        t('Ο σύνδεσμος απάντησης δεν ισχύει', 'This reply link is not valid'),
        t('Ίσως κόπηκε κατά την αντιγραφή ή αφορά άλλη πρόσκληση. Ζήτα να σου τον ξαναστείλουν.', 'It may have been cut when copied, or it is for another invite. Ask for it again.'),
        primary(signedIn ? '/plans' : '/', signedIn ? t('Τα σχέδιά μου', 'My plans') : t('Άνοιγμα Nakamas', 'Open Nakamas')),
      );
  }
}
