import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Button } from '../common/Button';
import { CheckCircle2, MapPin, Calendar } from 'lucide-react';
import { useLanguage } from '../../lib/i18n';
import { usePageContrast } from '../../hooks/usePageContrast';
import { useContrastTheme } from '../../hooks/useContrastTheme';
import { PAGE_FILL } from '../layout/PageShell';
import { APP_TYPO } from '../../lib/typographyTokens';
import { cn } from '../../lib/utils';
import { useStore } from '../../store';
import type { FeedbackData } from '../../store';
import { FEEDBACK_MOODS, starsForMood } from '../../lib/feedbackDue';
import { PersonAvatar } from '../wall/PersonAvatar';
import { formatLocationArea } from '../../lib/eventDisplay';
import { formatPlanWhen } from '../../lib/dateLocale';
import { EventCoverImg } from '../common/EventCoverImg';
import type { SeeAgainResult } from '../../store/outingsSlice';

const COMMENT_MAX = 280;

export default function PostEventFeedbackPageContent() {
  const { t, tu, language } = useLanguage();
  const navigate = useNavigate();
  const { eventId } = useParams<{ eventId: string }>();
  const p = usePageContrast();
  const c = useContrastTheme();
  const events = useStore((s) => s.events);
  const submitFeedback = useStore((s) => s.submitFeedback);
  const alreadySubmitted = useStore((s) =>
    eventId ? Boolean(s.feedbackSubmitted[eventId]) : false,
  );

  const event = useMemo(
    () => (eventId ? events.find((e) => e.id === eventId) : undefined),
    [events, eventId],
  );

  const [done, setDone] = useState(alreadySubmitted);
  const [mood, setMood] = useState('');
  const [wouldGoAgain, setWouldGoAgain] = useState<boolean | undefined>(undefined);
  const [comment, setComment] = useState('');
  // «Ξανά μαζί»: private marks, revealed only when mutual.
  const seeAgainCandidates = useStore((s) => s.seeAgainCandidates);
  const mySeeAgainPicks = useStore((s) => s.mySeeAgainPicks);
  const pickSeeAgain = useStore((s) => s.pickSeeAgain);
  const users = useStore((s) => s.users);
  const candidates = useMemo(() => (eventId ? seeAgainCandidates(eventId) : []), [eventId, seeAgainCandidates]);
  const [seeAgain, setSeeAgain] = useState<string[]>(() => (eventId ? mySeeAgainPicks(eventId) : []));
  const [matches, setMatches] = useState<SeeAgainResult>({ mutual: [], connected: [], where: 'server' });
  const [sending, setSending] = useState(false);
  const mutualNames = matches.mutual
    .map((id) => users.find((user) => user.id === id)?.name.split(' ')[0])
    .filter(Boolean)
    .join(', ');
  const toggleSeeAgain = (id: string) => setSeeAgain((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  const eventDateLabel = event?.date ? formatPlanWhen(event.date, event.time, language) : null;

  const handleSubmit = async () => {
    if (!eventId || !event || !mood || sending) return;
    const overallRating = starsForMood(mood);
    const payload: FeedbackData = {
      eventId,
      overallRating,
      vibeRating: overallRating,
      mood,
      comment: comment.slice(0, COMMENT_MAX),
      submittedAt: new Date().toISOString(),
      wouldGoAgain,
    };
    submitFeedback(payload);
    if (candidates.length > 0) {
      // The server answers within a few seconds; the button says it is sending.
      setSending(true);
      try {
        setMatches(await pickSeeAgain(eventId, seeAgain));
      } finally {
        setSending(false);
      }
    }
    setDone(true);
  };

  if (!eventId || !event) {
    return (
      <div className={cn(PAGE_FILL, 'py-4 text-center space-y-4')}>
        <p className={cn('text-sm font-medium', p.sub)}>
          {t('Η εκδήλωση δεν βρέθηκε.', 'Event not found.')}
        </p>
        <Button variant={p.isAB ? 'primary' : 'outline'} onClick={() => navigate('/history')}>
          {t('Επιστροφή στο ιστορικό', 'Back to History')}
        </Button>
      </div>
    );
  }

  return (
    <div className={cn(PAGE_FILL, 'space-y-4 md:space-y-5 pb-24 md:pb-6 animate-in slide-in-from-bottom-4 duration-500 fade-in')}>
      <div>
        <h1 className={cn(APP_TYPO.pageTitle, p.head)}>{t('Πώς πέρασες;', 'How was it?')}</h1>
        <p className={cn('text-sm font-medium mt-1', p.sub)}>
          {t('Μια μικρή νότα — αν θες, και αν θα ξαναπήγαινες.', 'One note — and, if you like, whether you’d go again.')}
        </p>
      </div>

      <div
        className={cn(
          'rounded-2xl p-4 md:p-4 shadow-soft flex items-start gap-4 border',
          p.cardSurface,
          p.borderB,
        )}
      >
        <div className="w-12 h-12 rounded-2xl overflow-hidden shrink-0 border border-white/10 hidden sm:block">
          <EventCoverImg event={event} alt="" className="w-full h-full object-cover" />
        </div>
        <div className="min-w-0">
          <h3 className={cn('text-sm md:text-base font-bold truncate', p.head)}>{event.title}</h3>
          <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1.5">
            {eventDateLabel && (
              <span className={cn('text-xs font-bold flex items-center gap-1', p.muted)}>
                <Calendar className="w-3.5 h-3.5 shrink-0" />
                {eventDateLabel}
              </span>
            )}
            {event.locationArea && (
              <span className={cn('text-xs font-bold flex items-center gap-1', p.muted)}>
                <MapPin className="w-3.5 h-3.5 shrink-0" />
                {formatLocationArea(event.locationArea, language)}
              </span>
            )}
          </div>
        </div>
      </div>

      {done ? (
        <div
          className={cn(
            'rounded-2xl shadow-soft border p-5 md:p-4 text-center flex flex-col items-center justify-center',
            p.cardSurface,
            p.borderB,
          )}
        >
          <CheckCircle2
            className={cn('w-10 h-10 mb-3', p.isDark ? 'text-emerald-400' : 'text-emerald-600')}
          />
          <h2 className={cn('text-sm md:text-base font-bold tracking-tight mb-2', p.head)}>
            {t('Ευχαριστούμε.', 'Thank you.')}
          </h2>
          {matches.mutual.length > 0 ? (
            <div className="mb-5 w-full max-w-sm space-y-2" role="status">
              {matches.mutual.map((id) => {
                const u = users.find((x) => x.id === id);
                if (!u) return null;
                const first = u.name.split(' ')[0];
                return (
                  <div key={id} className={cn('flex items-center gap-3 rounded-2xl border p-3 text-left', p.borderB)}>
                    <PersonAvatar user={u} size="sm" />
                    <p className={cn('min-w-0 flex-1 text-sm font-semibold', p.head)}>
                      {matches.connected.includes(id)
                        ? t(`Και ο/η ${first} θέλει να ξαναβγείτε — είστε πλέον Nakamas.`, `${first} wants to meet again too — you are now Nakamas.`)
                        : t(`Και ο/η ${first} θέλει να ξαναβγείτε.`, `${first} wants to meet again too.`)}
                    </p>
                    <Button size="sm" variant="outline" onClick={() => navigate(`/u/${id}`)}>
                      {t('Προφίλ', 'Profile')}
                    </Button>
                  </div>
                );
              })}
              <Button
                size="sm"
                className="w-full"
                onClick={() => {
                  navigate(`/buddy-seek?reconnect=${encodeURIComponent(mutualNames)}`);
                }}
              >
                {t(`Ξανά μαζί με ${mutualNames} — πάμε άλλη βραδιά;`, `Go out again with ${mutualNames} — plan another night?`)}
              </Button>
            </div>
          ) : (
            <p className={cn('text-sm font-medium max-w-sm mx-auto mb-5 leading-relaxed', p.sub)}>
              {seeAgain.length === 0
                ? t('Αυτό ήταν όλο.', 'That’s all.')
                : matches.where === 'server'
                  ? t('Αν το θέλουν κι εκείνοι, θα το μάθετε και οι δύο — ακόμα κι αν το πουν αργότερα.', 'If they want it too, you will both know — even if they say so later.')
                  : t('Η επιλογή σου έμεινε σε αυτή τη συσκευή: εδώ δεν υπάρχει σύνδεση με τον server.', 'Your choice stayed on this device: there is no server connection here.')}
            </p>
          )}
          <Button
            onClick={() => navigate('/history')}
            variant="outline"
            size="md"
            className="rounded-full"
          >
            {t('Επιστροφή στο ιστορικό', 'Back to History')}
          </Button>
        </div>
      ) : (
        <div
          className={cn(
            'rounded-2xl p-4 md:p-5 shadow-soft border space-y-5',
            p.cardSurface,
            p.borderB,
          )}
        >
          <div>
            <h3 className={cn('text-xs font-bold tracking-wide pl-1 mb-4', p.head)}>
              {tu('Πώς νιώθεις;', 'How did it feel?')}
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {FEEDBACK_MOODS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMood(m.id)}
                  aria-pressed={mood === m.id}
                  className={cn(
                    'flex flex-col items-center justify-center gap-1.5 py-3 rounded-xl border text-xs transition-all duration-300 min-h-16',
                    mood === m.id
                      ? p.isDark
                        ? 'border-cyan-500 bg-cyan-900/20 shadow-soft scale-[1.02]'
                        : 'border-cyan-500 bg-cyan-50 shadow-soft scale-[1.02]'
                      : cn(
                          'hover:border-cyan-300',
                          p.isDark ? 'border-gray-800 bg-black/20' : 'border-gray-100 bg-white',
                        ),
                  )}
                >
                  <span className="text-lg drop-shadow-soft">{m.emoji}</span>
                  <span
                    className={cn(
                      'text-xs font-bold',
                      mood === m.id ? (p.isDark ? 'text-cyan-400' : 'text-cyan-700') : p.muted,
                    )}
                  >
                    {t(m.el, m.en)}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <h3 className={cn('text-xs font-bold tracking-wide pl-1 mb-3', p.head)}>
              {tu('Θα ξαναπήγαινες;', 'Would you go again?')}
            </h3>
            <p className={cn('text-xs font-medium pl-1 mb-3', p.sub)}>
              {t('Προαιρετικό.', 'Optional.')}
            </p>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { value: true, el: 'Ναι', en: 'Yes' },
                  { value: false, el: 'Μάλλον όχι', en: 'Probably not' },
                ] as const
              ).map((opt) => (
                <button
                  key={String(opt.value)}
                  type="button"
                  aria-pressed={wouldGoAgain === opt.value}
                  onClick={() =>
                    setWouldGoAgain((prev) => (prev === opt.value ? undefined : opt.value))
                  }
                  className={cn(
                    'min-h-10 px-4 rounded-full border text-xs font-bold transition-colors',
                    wouldGoAgain === opt.value
                      ? p.isDark
                        ? 'border-cyan-500 bg-cyan-900/20 text-cyan-300'
                        : 'border-cyan-500 bg-cyan-50 text-cyan-800'
                      : cn(p.borderB, p.head, p.cardSurface),
                  )}
                >
                  {t(opt.el, opt.en)}
                </button>
              ))}
            </div>
          </div>

          {candidates.length > 0 && (
            <div>
              <h3 className={cn('text-xs font-bold tracking-wide pl-1 mb-1', p.head)}>
                {tu('Ξανά μαζί;', 'Again together?')}
              </h3>
              <p className={cn('text-xs font-medium pl-1 mb-3', p.sub)}>
                {t('Ποιους θα ήθελες να ξαναδείς; Το μαθαίνουν μόνο αν το θέλουν κι εκείνοι.', 'Who would you see again? They only find out if they want it too.')}
              </p>
              <div className="flex flex-wrap gap-2">
                {candidates.map((u) => {
                  const on = seeAgain.includes(u.id);
                  return (
                    <button
                      key={u.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggleSeeAgain(u.id)}
                      className={cn(
                        'inline-flex min-h-10 items-center gap-2 rounded-full border py-1 pl-1 pr-3 text-xs font-bold transition-colors',
                        on
                          ? p.isDark
                            ? 'border-cyan-500 bg-cyan-900/20 text-cyan-300'
                            : 'border-cyan-500 bg-cyan-50 text-cyan-800'
                          : cn(p.borderB, p.head, p.cardSurface),
                      )}
                    >
                      <PersonAvatar user={u} size="sm" className="h-7 w-7" />
                      {u.name.split(' ')[0]}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <h3 className={cn('text-xs font-bold tracking-wide pl-1 mb-3', p.head)}>
              {tu('Κάτι ακόμα;', 'Anything else?')}
            </h3>
            <textarea
              value={comment}
              onChange={(e) => setComment(e.target.value.slice(0, COMMENT_MAX))}
              placeholder={t('Προαιρετικό σημείωμα', 'Optional note')}
              className={cn(
                'w-full px-4 py-3 border rounded-2xl text-base focus:outline-none focus:ring-2 focus:ring-cyan-500 transition-all resize-none shadow-soft',
                c.inputBg,
                c.inputFg,
                c.placeholder,
                p.borderB,
              )}
              rows={3}
            />
            <p className={cn('text-xs font-medium mt-2 flex items-center justify-between', p.muted)}>
              <span>{t('Μόνο για την ομάδα Nakamas — όχι δημόσιο.', 'Only for Nakamas — not public.')}</span>
              <span>
                {comment.length}/{COMMENT_MAX}
              </span>
            </p>
          </div>

          <div className="pt-1">
            <Button
              className="w-full"
              variant={p.isAB ? 'primary' : 'gradient'}
              onClick={() => void handleSubmit()}
              disabled={!mood || sending}
              aria-busy={sending || undefined}
            >
              {sending ? t('Αποστολή…', 'Sending…') : t('Αποστολή', 'Send')}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
