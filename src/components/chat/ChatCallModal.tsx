import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, PhoneOff, Video, VideoOff, Link2 } from 'lucide-react';
import { toast } from 'sonner';
import { useLanguage } from '../../lib/i18n';
import { cn } from '../../lib/utils';
import { MeshCall, type CallSnapshot, type RemotePeer } from '../../lib/calls/meshCall';
import { callSocket, fetchIceServers, waitForSocket, webRtcSupported } from '../../lib/calls/callTransport';
import { countAction } from '../../lib/loyaltyMetrics';
import { prepareRelayAdmission } from '../../store/chatStore';

type Mode = 'video' | 'audio';
/** live: connected to the call server · solo: no call server here, camera/mic check only. */
type Reach = 'starting' | 'live' | 'solo';

/**
 * Φ29 — real group calls. With a call server (server.ts + Socket.IO) people in
 * the same chat see and hear each other (WebRTC, browser to browser). Without
 * one (static hosting), the same screen checks your camera and mic and says
 * plainly that a live connection is not available here.
 */
function useCallSession(open: boolean, mode: Mode, conversationId: string | undefined, selfId: string | undefined) {
  const [local, setLocal] = useState<MediaStream | null>(null);
  const [reach, setReach] = useState<Reach>('starting');
  const [snap, setSnap] = useState<CallSnapshot>({ status: 'joining', peers: [] });

  useEffect(() => {
    if (!open) return;
    let active = true;
    let call: MeshCall | null = null;
    let stream: MediaStream | null = null;
    setReach('starting');
    setSnap({ status: 'joining', peers: [] });

    const run = async () => {
      if (navigator.mediaDevices?.getUserMedia) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: mode === 'video' });
        } catch {
          stream = null; // listen-only: you still see and hear the others
        }
      }
      if (!active) {
        stream?.getTracks().forEach((tr) => tr.stop());
        return;
      }
      setLocal(stream);
      const socket = conversationId && webRtcSupported() ? callSocket(selfId) : null;
      if (!socket || !(await waitForSocket(socket))) {
        if (active) setReach('solo');
        return;
      }
      const iceServers = await fetchIceServers();
      if (!active) return;
      if (selfId && conversationId) await prepareRelayAdmission(conversationId, selfId);
      if (!active) return;
      call = new MeshCall({ socket, conversationId: conversationId!, mode, localStream: stream, iceServers, onUpdate: (s) => active && setSnap(s) });
      call.start();
      setReach('live');
    };
    void run();

    return () => {
      active = false;
      call?.stop();
      stream?.getTracks().forEach((tr) => tr.stop());
      setLocal(null);
    };
  }, [open, mode, conversationId, selfId]);

  return { local, reach, snap };
}

/** Speaking ring: a light level meter on one stream (10 times a second). */
function useSpeaking(stream: MediaStream | null): boolean {
  const [speaking, setSpeaking] = useState(false);
  useEffect(() => {
    if (!stream || stream.getAudioTracks().length === 0) return;
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    let ctx: AudioContext | null = null;
    let timer = 0;
    try {
      ctx = new Ctx();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      timer = window.setInterval(() => {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (const v of data) sum += v;
        setSpeaking(sum / data.length > 18);
      }, 100);
    } catch {
      /* no meter — the call itself is unaffected */
    }
    return () => {
      window.clearInterval(timer);
      void ctx?.close().catch(() => undefined);
      setSpeaking(false);
    };
  }, [stream]);
  return speaking;
}

function StreamVideo({ stream, muted, className }: { stream: MediaStream | null; muted?: boolean; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current && ref.current.srcObject !== stream) ref.current.srcObject = stream;
  }, [stream]);
  // A live call has no caption source; names and «μιλάει» are announced in text instead.
  // eslint-disable-next-line jsx-a11y/media-has-caption
  return <video ref={ref} autoPlay playsInline muted={muted} className={className} />;
}

function PeerTile({ peer, name }: { peer: RemotePeer; name: string }) {
  const { t } = useLanguage();
  const speaking = useSpeaking(peer.stream);
  const hasVideo = Boolean(peer.stream?.getVideoTracks().some((tr) => tr.readyState === 'live'));
  const state =
    peer.state === 'connected'
      ? null
      : peer.state === 'failed'
        ? t('Δεν συνδέθηκε', 'Could not connect')
        : peer.state === 'reconnecting'
          ? t('Επανασύνδεση…', 'Reconnecting…')
          : t('Συνδέεται…', 'Connecting…');
  return (
    <div
      data-testid="call-peer"
      data-state={peer.state}
      className={cn(
        'rounded-2xl bg-white/5 border flex flex-col items-center justify-center overflow-hidden relative min-h-[110px] transition-shadow',
        speaking ? 'border-emerald-400 ring-2 ring-emerald-400/60' : 'border-white/10',
      )}
    >
      {/* Audio plays through this element too, so it stays mounted even without video. */}
      <StreamVideo stream={peer.stream} className={cn('w-full h-full object-cover', !hasVideo && 'absolute h-px w-px opacity-0')} />
      {!hasVideo && (
        <span className="w-12 h-12 rounded-full bg-cyan-600/30 border border-cyan-400/40 flex items-center justify-center text-sm font-extrabold text-cyan-200">
          {name.slice(0, 1).toUpperCase()}
        </span>
      )}
      <span className={cn('text-xs font-semibold truncate max-w-full px-2', hasVideo ? 'absolute bottom-1.5 left-1.5 rounded-full bg-black/55 py-0.5' : 'mt-2')}>
        {name.split(' ')[0]}
        {speaking ? <span className="sr-only">{t(' μιλάει', ' is speaking')}</span> : null}
      </span>
      {state && <span className="text-2xs text-white/70 mt-1">{state}</span>}
    </div>
  );
}

export function ChatCallModal({
  open,
  mode,
  title,
  participants,
  onClose,
  onEnded,
  conversationId,
  selfId,
}: {
  open: boolean;
  mode: Mode;
  title: string;
  participants: { id: string; name: string }[];
  onClose: () => void;
  onEnded?: (durationSec: number, mode: Mode) => void;
  /** The chat this call belongs to: people in it can join (Φ29). */
  conversationId?: string;
  /** Who I am on the call server (demo id or account id). */
  selfId?: string;
}) {
  const { t } = useLanguage();
  const [micMuted, setMicMuted] = useState(false);
  const [camOn, setCamOn] = useState(mode === 'video');
  const [elapsed, setElapsed] = useState(0);
  const { local, reach, snap } = useCallSession(open, mode, conversationId, selfId);
  const hasLiveVideo = Boolean(local?.getVideoTracks().length);
  // Loyalty metrics: a call counts once, when someone else is actually connected.
  const someoneConnected = snap.peers.some((p) => p.state === 'connected');
  const counted = useRef(false);
  useEffect(() => {
    if (!open) counted.current = false;
    else if (someoneConnected && !counted.current) {
      counted.current = true;
      countAction('call_joined');
    }
  }, [open, someoneConnected]);

  useEffect(() => {
    if (!open) return;
    setElapsed(0);
    setCamOn(mode === 'video');
    setMicMuted(false);
    const id = window.setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [open, mode]);

  // Mute and camera switch tracks on and off: no renegotiation, instant for everyone.
  useEffect(() => {
    local?.getAudioTracks().forEach((tr) => {
      tr.enabled = !micMuted;
    });
    local?.getVideoTracks().forEach((tr) => {
      tr.enabled = camOn;
    });
  }, [micMuted, camOn, local]);

  if (!open) return null;

  const mins = String(Math.floor(elapsed / 60)).padStart(2, '0');
  const secs = String(elapsed % 60).padStart(2, '0');
  const live = reach === 'live' && snap.status !== 'full' && snap.status !== 'not_member';
  const inCall = new Set(snap.peers.map((p) => p.userId));
  const nameOf = (userId: string) => participants.find((p) => p.id === userId)?.name ?? t('Συμμετέχων', 'Participant');
  const waiting = (participants.length > 0 ? participants : [{ id: 'peer', name: title }]).filter((p) => !inCall.has(p.id));
  const shownWaiting = live ? waiting.slice(0, Math.max(0, 5 - snap.peers.length)) : waiting.slice(0, 3);

  const handleEnd = () => {
    onEnded?.(elapsed, mode);
    onClose();
  };

  const note =
    reach === 'starting'
      ? t('Σύνδεση με την κλήση…', 'Connecting to the call…')
      : snap.status === 'full'
        ? t('Η κλήση είναι πλήρης (έως 8 άτομα).', 'The call is full (up to 8 people).')
        : snap.status === 'not_member'
          ? t('Μόνο τα μέλη αυτής της συνομιλίας μπαίνουν στην κλήση.', 'Only members of this chat can join the call.')
          : reach === 'solo'
            ? t(
                'Εδώ δεν υπάρχει σύνδεση με server κλήσεων: ελέγχεις κάμερα και μικρόφωνο, αλλά οι άλλοι δεν σε βλέπουν.',
                'No call server here: you can check your camera and mic, but the others cannot see you.',
              )
            : snap.peers.length === 0
              ? t('Περιμένουμε τους άλλους — βλέπουν στη συνομιλία ότι ξεκίνησε κλήση.', 'Waiting for the others — the chat shows them a call has started.')
              : !local
                ? t('Χωρίς άδεια για κάμερα/μικρόφωνο: βλέπεις και ακούς, αλλά δεν σε ακούν.', 'No camera/mic permission: you see and hear, but they can’t hear you.')
                : null;

  return (
    <div
      className="fixed inset-0 z-fullscreen bg-gray-950/90 backdrop-blur-md flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'video' ? t('Βιντεοκλήση', 'Video call') : t('Φωνητική κλήση', 'Voice call')}
    >
      <div className="w-full max-w-md sm:max-w-lg rounded-3xl border border-white/10 bg-gray-900 text-white shadow-soft-lg overflow-hidden flex flex-col">
        <header className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
          <div>
            <p className="text-xs font-bold">{title}</p>
            <p className="text-2xs text-emerald-400 font-semibold flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              {mode === 'video' ? t('Βιντεοκλήση', 'Video call') : t('Ηχητική κλήση', 'Voice call')} · {mins}:{secs}
              {live && snap.peers.length > 0 ? ` · ${t(`${snap.peers.length + 1} μέσα`, `${snap.peers.length + 1} in`)}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(window.location.href).catch(() => {});
              toast.success(t('Ο σύνδεσμος της συνομιλίας αντιγράφηκε', 'Conversation link copied'));
            }}
            className="px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-2xs font-bold flex items-center gap-1"
          >
            <Link2 className="w-3 h-3" aria-hidden />
            {t('Πρόσκληση', 'Invite')}
          </button>
        </header>

        {/* Stage */}
        <div className="p-4 flex-1 min-h-[260px] flex flex-col justify-between gap-3 bg-gradient-to-b from-gray-900 to-gray-950 relative">
          <div className={cn('grid gap-2.5 flex-1', snap.peers.length >= 3 ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2')} aria-live="polite">
            {live && snap.peers.map((peer) => <PeerTile key={peer.peerId} peer={peer} name={nameOf(peer.userId)} />)}

            {shownWaiting.map((p) => (
              <div
                key={p.id}
                className="rounded-2xl bg-white/5 border border-white/10 flex flex-col items-center justify-center p-3 gap-2 relative"
              >
                <span className="w-12 h-12 rounded-full bg-cyan-600/30 border border-cyan-400/40 flex items-center justify-center text-sm font-extrabold text-cyan-200">
                  {p.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="text-xs font-semibold truncate max-w-full">{p.name.split(' ')[0]}</span>
                <span className="text-2xs text-white/70">{t('Δεν έχει μπει ακόμα', 'Not joined yet')}</span>
              </div>
            ))}

            {/* Local preview tile */}
            <div className="rounded-2xl bg-white/5 border border-cyan-500/30 flex flex-col items-center justify-center overflow-hidden relative min-h-[110px]">
              <StreamVideo stream={local} muted className={cn('w-full h-full object-cover', (!hasLiveVideo || !camOn) && 'hidden')} />
              {(!hasLiveVideo || !camOn) && (
                <div className="flex flex-col items-center justify-center p-3 gap-1.5">
                  <span className="w-10 h-10 rounded-full bg-cyan-600 flex items-center justify-center text-xs font-extrabold">
                    {t('Εσύ', 'You')}
                  </span>
                  <span className="text-2xs text-white/60">
                    {mode === 'audio'
                      ? micMuted
                        ? t('Σίγαση', 'Muted')
                        : t('Μικρόφωνο ανοιχτό', 'Mic on')
                      : camOn
                        ? t('Προεπισκόπηση κάμερας', 'Camera preview')
                        : t('Κάμερα κλειστή', 'Camera off')}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {note && (
          <p role="note" data-testid="call-note" className="px-4 pt-2 text-center text-2xs font-medium text-white/70 bg-gray-950">
            {note}
          </p>
        )}

        {/* Controls */}
        <footer className="px-4 py-3.5 border-t border-white/10 flex items-center justify-center gap-3 bg-gray-900">
          <button
            type="button"
            onClick={() => setMicMuted((m) => !m)}
            aria-pressed={micMuted}
            aria-label={micMuted ? t('Άνοιγμα μικροφώνου', 'Unmute mic') : t('Σίγαση μικροφώνου', 'Mute mic')}
            className={cn(
              'w-10 h-10 rounded-full flex items-center justify-center transition-colors',
              micMuted ? 'bg-red-500/20 text-red-400 border border-red-500/40' : 'bg-white/10 hover:bg-white/20 text-white',
            )}
          >
            {micMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>
          {mode === 'video' && (
            <button
              type="button"
              onClick={() => setCamOn((c) => !c)}
              aria-pressed={!camOn}
              aria-label={camOn ? t('Κλείσιμο κάμερας', 'Turn camera off') : t('Άνοιγμα κάμερας', 'Turn camera on')}
              className={cn(
                'w-10 h-10 rounded-full flex items-center justify-center transition-colors',
                !camOn ? 'bg-red-500/20 text-red-400 border border-red-500/40' : 'bg-white/10 hover:bg-white/20 text-white',
              )}
            >
              {camOn ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
            </button>
          )}
          <button
            type="button"
            onClick={handleEnd}
            aria-label={t('Τερματισμός κλήσης', 'End call')}
            className="px-5 h-10 rounded-full bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-soft"
          >
            <PhoneOff className="w-4 h-4" aria-hidden />
            {t('Τέλος', 'End')}
          </button>
        </footer>
      </div>
    </div>
  );
}
