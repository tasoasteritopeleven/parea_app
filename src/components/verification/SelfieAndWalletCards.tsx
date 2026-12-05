import { useEffect, useRef, useState } from 'react';
import { BadgeCheck, Camera, Landmark, RotateCcw, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { useStore } from '../../store';
import { useLanguage } from '../../lib/i18n';
import { Button } from '../common/Button';
import { cn } from '../../lib/utils';
import { LivenessCheck, pickChallenges, type Challenge, type LivenessHint, type LivenessState } from '../../lib/liveness';
import type { FaceDetectorAdapter } from '../../lib/faceDetect';

const PROMPTS: Record<Challenge, { el: string; en: string }> = {
  center: { el: 'Κοίτα την κάμερα', en: 'Look at the camera' },
  left: { el: 'Γύρνα λίγο το κεφάλι αριστερά', en: 'Turn your head slightly left' },
  right: { el: 'Γύρνα λίγο το κεφάλι δεξιά', en: 'Turn your head slightly right' },
  closer: { el: 'Πλησίασε λίγο την κάμερα', en: 'Move a little closer' },
};

const HINTS: Record<Exclude<LivenessHint, null>, { el: string; en: string }> = {
  no_face: { el: 'Δεν σε βλέπω — μπες στο κάδρο', en: 'I can’t see you — step into the frame' },
  many_faces: { el: 'Μόνο ένα πρόσωπο στο κάδρο', en: 'Only one face in the frame' },
  too_far: { el: 'Λίγο πιο κοντά', en: 'A little closer' },
  hold: { el: 'Μείνε έτσι…', en: 'Hold it…' },
};

type Phase = 'idle' | 'loading' | 'checking' | 'failed' | 'nocamera' | 'nodetector';

/**
 * Selfie check (Bumble BFF, adapted; Φ29 makes it real): a short live check,
 * on this phone, that a real person is behind the profile — «look at the
 * camera», then two random moves. Nothing is uploaded or kept — only the
 * result, the method and the date.
 */
export function SelfieCheckCard() {
  const { t } = useLanguage();
  const me = useStore((s) => s.currentUser);
  const demoMode = useStore((s) => s.demoMode);
  const complete = useStore((s) => s.completeSelfieCheck);
  const [phase, setPhase] = useState<Phase>('idle');
  const [live, setLive] = useState<LivenessState | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectorRef = useRef<FaceDetectorAdapter | null>(null);
  const loopRef = useRef(0);

  const stop = () => {
    window.clearTimeout(loopRef.current);
    loopRef.current = 0;
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    detectorRef.current?.close();
    detectorRef.current = null;
  };
  useEffect(() => stop, []);

  const finish = () => {
    stop();
    complete();
    setPhase('idle');
    toast.success(t('Το selfie επαληθεύτηκε — η εικόνα δεν αποθηκεύτηκε.', 'Selfie verified — the image was not stored.'));
  };

  const start = async () => {
    stop();
    setLive(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setPhase('nocamera');
      return;
    }
    setPhase('loading');
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } } });
    } catch {
      setPhase('nocamera');
      return;
    }
    streamRef.current = stream;
    // The detector's code loads only now; a failed download reads as «did not load», never a stuck screen.
    const detector = await import('../../lib/faceDetect').then((m) => m.createFaceDetector()).catch(() => null);
    if (!streamRef.current) {
      detector?.close();
      return; // cancelled while loading
    }
    if (!detector) {
      stop();
      setPhase('nodetector');
      return;
    }
    detectorRef.current = detector;
    const video = videoRef.current;
    if (!video) return;
    video.srcObject = stream;
    await video.play().catch(() => undefined);
    const check = new LivenessCheck(pickChallenges());
    setLive(check.current);
    setPhase('checking');

    const tick = async () => {
      if (!detectorRef.current || !streamRef.current) return;
      if (video.readyState >= 2) {
        try {
          const state = check.feed(await detectorRef.current.sample(video, performance.now()));
          setLive(state);
          if (state.done) return finish();
          if (state.failed) {
            stop();
            setPhase('failed');
            return;
          }
        } catch {
          /* a dropped frame — try the next one */
        }
      }
      loopRef.current = window.setTimeout(() => void tick(), 100);
    };
    void tick();
  };

  if (!me) return null;
  const done = Boolean(me.selfieVerified);
  const challenge = live ? live.challenges[Math.min(live.index, live.challenges.length - 1)] : 'center';
  const hint = live?.hint ? HINTS[live.hint] : null;
  const cancel = () => {
    stop();
    setPhase('idle');
  };

  return (
    <section id="verify-selfie" className="rounded-2xl border border-border bg-surface-raised p-5" aria-labelledby="selfie-title">
      <div className="flex items-start justify-between gap-2">
        <h3 id="selfie-title" className="flex items-center gap-2 text-sm font-bold text-ink">
          <Camera className="h-5 w-5" aria-hidden /> {t('Selfie επαλήθευση', 'Selfie check')}
        </h3>
        <span className="rounded-full border border-border px-2 py-0.5 text-2xs font-bold text-ink">
          {done ? t('Ολοκληρώθηκε', 'Completed') : t('Προαιρετικό', 'Optional')}
        </span>
      </div>
      <p className="mt-2 text-xs font-medium text-ink-muted">
        {t(
          'Δείχνει στις ομάδες ότι πίσω από το προφίλ υπάρχει αληθινός άνθρωπος — όχι φωτογραφία ή bot. Παίρνεις το σήμα «Selfie».',
          'Shows groups a real person is behind the profile — not a photo or a bot. You get the “Selfie” badge.',
        )}
      </p>
      {done ? (
        <p className="mt-3 flex items-center gap-1.5 text-sm font-bold text-ink">
          <BadgeCheck className="h-4 w-4" aria-hidden />
          {t(`Επαληθεύτηκε στις ${me.verifiedVia?.selfie ?? ''}`, `Verified on ${me.verifiedVia?.selfie ?? ''}`)}
        </p>
      ) : phase === 'loading' || phase === 'checking' ? (
        <div className="mt-3 space-y-2">
          <div className="relative w-full max-w-xs overflow-hidden rounded-xl border border-border bg-black">
            <video ref={videoRef} muted playsInline className="block w-full -scale-x-100" aria-label={t('Η κάμερά σου (μόνο σε αυτή τη συσκευή)', 'Your camera (this device only)')} />
            {/* Framing guide */}
            <span aria-hidden className="pointer-events-none absolute inset-x-[22%] inset-y-[10%] rounded-[50%] border-2 border-white/70" />
          </div>
          {phase === 'loading' ? (
            <p className="text-sm font-bold text-ink" role="status">
              {t('Ετοιμάζεται ο έλεγχος…', 'Getting the check ready…')}
            </p>
          ) : (
            <div role="status" aria-live="polite" className="space-y-1.5">
              <p className="text-sm font-bold text-ink" data-testid="selfie-prompt">
                {t(PROMPTS[challenge].el, PROMPTS[challenge].en)} ({Math.min((live?.index ?? 0) + 1, 3)}/3)
              </p>
              <div className="flex gap-1.5" aria-hidden>
                {(live?.challenges ?? []).map((c, i) => (
                  <span
                    key={c}
                    className={cn(
                      'h-1.5 flex-1 rounded-full',
                      i < (live?.index ?? 0) ? 'bg-emerald-500' : i === live?.index ? 'bg-ink/30' : 'bg-ink/10',
                    )}
                  >
                    {i === live?.index && <span className="block h-full rounded-full bg-emerald-500 transition-[width]" style={{ width: `${Math.round((live?.hold ?? 0) * 100)}%` }} />}
                  </span>
                ))}
              </div>
              {hint && <p className="text-xs font-semibold text-ink-muted">{t(hint.el, hint.en)}</p>}
            </div>
          )}
          <Button size="sm" variant="ghost" onClick={cancel}>
            {t('Άκυρο', 'Cancel')}
          </Button>
        </div>
      ) : phase === 'failed' ? (
        <div className="mt-3 space-y-2">
          <p className="text-xs font-medium text-ink" role="status">
            {t('Δεν ολοκληρώθηκε στον χρόνο. Με καλό φως και το πρόσωπο στο κέντρο πάει πιο γρήγορα.', 'Not finished in time. Good light and your face in the middle make it quicker.')}
          </p>
          <Button size="sm" onClick={() => void start()}>
            <RotateCcw className="mr-1.5 h-4 w-4" aria-hidden /> {t('Ξανά', 'Try again')}
          </Button>
        </div>
      ) : phase === 'nocamera' || phase === 'nodetector' ? (
        <div className="mt-3 space-y-2">
          <p className="text-xs font-medium text-ink" role="status">
            {phase === 'nocamera'
              ? t('Δεν υπάρχει πρόσβαση στην κάμερα. Επίτρεψέ τη από τις ρυθμίσεις του browser και δοκίμασε ξανά.', 'No camera access. Allow it in your browser settings and try again.')
              : t('Ο έλεγχος δεν φόρτωσε σε αυτή τη συσκευή (ίσως χωρίς σύνδεση). Δοκίμασε ξανά σε λίγο.', 'The check did not load on this device (maybe offline). Try again in a moment.')}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => void start()}>
              <RotateCcw className="mr-1.5 h-4 w-4" aria-hidden /> {t('Ξανά', 'Try again')}
            </Button>
            {/* The demo keeps its no-camera path, clearly labelled; real accounts never get the badge without the check. */}
            {demoMode && (
              <Button size="sm" variant="outline" onClick={finish}>
                {t('Ολοκλήρωση (demo)', 'Finish (demo)')}
              </Button>
            )}
          </div>
        </div>
      ) : (
        <Button size="sm" className="mt-3" onClick={() => void start()}>
          {t('Ξεκίνα (30″)', 'Start (30s)')}
        </Button>
      )}
      <p className="mt-3 flex items-start gap-1.5 text-xs font-medium text-ink-muted">
        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
        {t(
          'Ο έλεγχος γίνεται πάνω στη συσκευή σου. Δεν ανεβαίνει και δεν κρατιέται καμία εικόνα. Κρατάμε μόνο: αποτέλεσμα, μέθοδο, ημερομηνία.',
          'The check runs on your device. No image is uploaded or kept. We keep only: result, method, date.',
        )}
      </p>
    </section>
  );
}

/**
 * Gov.gr Wallet (under study): honest status, an opt-in to hear when it is
 * ready, and the promise of what would be stored. No ID data, ever.
 */
export function GovWalletCard() {
  const { t } = useLanguage();
  const interested = useStore((s) => s.govWalletInterest);
  const setInterest = useStore((s) => s.setGovWalletInterest);
  return (
    <section id="verify-govgr" className="rounded-2xl border border-dashed border-border bg-surface-raised p-5" aria-labelledby="govgr-title">
      <div className="flex items-start justify-between gap-2">
        <h3 id="govgr-title" className="flex items-center gap-2 text-sm font-bold text-ink">
          <Landmark className="h-5 w-5" aria-hidden /> Gov.gr Wallet
        </h3>
        <span className="rounded-full border border-border px-2 py-0.5 text-2xs font-bold text-ink">{t('Υπό διερεύνηση', 'Under study')}</span>
      </div>
      <p className="mt-2 text-xs font-medium text-ink-muted">
        {t(
          'Εξετάζουμε επαλήθευση ηλικίας και ταυτότητας μέσω Gov.gr Wallet, χωρίς να βλέπουμε τα στοιχεία σου. Δεν είναι ακόμη διαθέσιμη.',
          'We are looking into age and identity checks through Gov.gr Wallet, without seeing your details. It is not available yet.',
        )}
      </p>
      <ul className="mt-2 list-disc space-y-0.5 pl-5 text-xs font-medium text-ink-muted">
        <li>{t('Θα κρατάμε μόνο: αποτέλεσμα (ναι/όχι), μέθοδο, ημερομηνία.', 'We would keep only: result (yes/no), method, date.')}</li>
        <li>{t('Ποτέ αριθμό ταυτότητας, ΑΦΜ, διεύθυνση ή φωτογραφία εγγράφου.', 'Never an ID number, tax number, address or document photo.')}</li>
      </ul>
      <Button
        size="sm"
        variant={interested ? 'outline' : 'primary'}
        className="mt-3"
        aria-pressed={interested}
        onClick={() => {
          const next = !interested;
          setInterest(next);
          toast.message(
            next
              ? t('Θα σε ενημερώσουμε όταν είναι έτοιμο.', 'We will let you know when it is ready.')
              : t('Αφαιρέθηκε το ενδιαφέρον.', 'Interest removed.'),
          );
        }}
      >
        {interested ? t('Θα σε ενημερώσουμε ✓', 'We will let you know ✓') : t('Ενημέρωσέ με', 'Let me know')}
      </Button>
    </section>
  );
}
