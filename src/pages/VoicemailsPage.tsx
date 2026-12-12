import { useEffect, useState, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { SealedAudio, SealedText } from '@/components/trust-pack/SealedContent';
import {
  Voicemail,
  Play,
  Pause,
  Volume2,
  MessageSquare,
  CheckCircle2,
  Circle,
  Phone,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { DashboardLayout } from '@/components/DashboardNav';
import { formatDateTime } from '@/lib/format';
import { VOICEMAILS_NS } from '@/i18n/voicemailsNamespace';
import {
  PAGE_SIZE, formatClock, itemKey, mergePage, nextCursor, setListened, transcriptAvailable,
  type InboxCursor, type VoicemailItem,
} from '@/lib/voicemailInbox';
import {
  errorKind, fetchInboxPage, fetchUnheardCount, loadAudioUrl, loadTranscript, setListenedRemote,
  type VoicemailErrorKind,
} from '@/lib/voicemailInboxApi';

// ============================================================
// HELPERS
// ============================================================


// ============================================================
// AUDIO PLAYER (self-contained — mirrors CallsPage.tsx styling)
// ============================================================

function AudioPlayer({ url, autoPlay = false }: { url: string; autoPlay?: boolean }) {
  const { t } = useTranslation(VOICEMAILS_NS);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onTime = () => {
      setProgress(audio.currentTime);
      setDuration(Number.isFinite(audio.duration) ? audio.duration : 0);
    };
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('loadedmetadata', onTime);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('ended', onPause);
    if (autoPlay) audio.play().catch(() => {});
    return () => {
      audio.removeEventListener('timeupdate', onTime);
      audio.removeEventListener('loadedmetadata', onTime);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('ended', onPause);
    };
  }, [autoPlay]);

  const toggle = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) audio.play().catch(() => {});
    else audio.pause();
  };

  const seek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const audio = audioRef.current;
    if (!audio || !duration) return;
    const to = Number(e.target.value);
    audio.currentTime = to;
    setProgress(to);
  };

  return (
    <div className="flex items-center gap-3 rounded-xl border border-border bg-bg-primary p-3">
      <audio ref={audioRef} src={url} preload="metadata" />
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? t('playerPause') : t('playerPlay')}
        className="focus-ring flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent transition-transform hover:scale-105"
      >
        {playing ? <Pause size={18} /> : <Play size={18} className="ms-0.5" />}
      </button>
      <div className="flex-1">
        <div className="flex items-center gap-2">
          <Volume2 size={14} className="text-text-secondary" aria-hidden="true" />
          <input
            type="range"
            min={0}
            max={duration || 0}
            step={0.1}
            value={Math.min(progress, duration || 0)}
            onChange={seek}
            disabled={!duration}
            aria-label={t('playerSeek')}
            className="h-1.5 flex-1 cursor-pointer accent-accent"
          />
          <span dir="ltr" className="text-xs text-text-secondary tabular-nums">
            {formatClock(Math.floor(progress))} / {formatClock(Math.floor(duration))}
          </span>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// VOICEMAIL CARD
// ============================================================

type MediaState = { status: 'idle' | 'loading' | 'ready' | 'error'; value: string | null; error: VoicemailErrorKind | null };
const IDLE: MediaState = { status: 'idle', value: null, error: null };

function VoicemailCard({
  item,
  onToggleListened,
  onPlayed,
}: {
  item: VoicemailItem;
  onToggleListened: (item: VoicemailItem) => void;
  onPlayed: (item: VoicemailItem) => void;
}) {
  const { t, i18n } = useTranslation(VOICEMAILS_NS);
  const [audio, setAudio] = useState<MediaState>(IDLE);
  const [transcript, setTranscript] = useState<MediaState>(IDLE);
  const [showTranscript, setShowTranscript] = useState(false);
  const listened = item.listenedAt !== null;

  const playLabelMissing = item.hasAudio === false;

  const fetchAudio = async () => {
    setAudio({ status: 'loading', value: null, error: null });
    try {
      const url = await loadAudioUrl(item);
      setAudio({ status: 'ready', value: url, error: null });
      onPlayed(item);
    } catch (e) {
      setAudio({ status: 'error', value: null, error: errorKind(e) });
    }
  };

  const toggleTranscript = async () => {
    if (showTranscript) {
      setShowTranscript(false);
      return;
    }
    setShowTranscript(true);
    if (transcript.status === 'ready' || transcript.status === 'loading') return;
    setTranscript({ status: 'loading', value: null, error: null });
    try {
      setTranscript({ status: 'ready', value: await loadTranscript(item), error: null });
    } catch (e) {
      setTranscript({ status: 'error', value: null, error: errorKind(e) });
    }
  };

  const audioError = audio.error === 'forbidden' ? t('audioForbidden')
    : audio.error === 'rate_limited' ? t('audioRateLimited')
    : audio.error === 'unavailable' ? t('audioUnavailable')
    : t('audioError');
  const transcriptError = transcript.error === 'forbidden' ? t('transcriptForbidden')
    : transcript.error === 'rate_limited' ? t('transcriptRateLimited')
    : transcript.error === 'unavailable' ? t('transcriptUnavailable')
    : t('transcriptError');

  const pending = item.source === 'pbx' && item.transcriptStatus === 'pending';
  const failed = item.source === 'pbx' && (item.transcriptStatus === 'failed' || item.transcriptStatus === 'unavailable');

  return (
    <div
      className={`rounded-2xl border p-5 transition-colors ${
        listened ? 'border-border bg-bg-secondary' : 'border-accent/40 bg-accent/5'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent">
            <Voicemail size={20} aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-semibold text-text-primary">
              <bdi dir="auto">{item.callerName || t('unknownCaller')}</bdi>
            </p>
            <p className="flex items-center gap-1 text-xs text-text-secondary">
              <Phone size={11} aria-hidden="true" />
              {item.callerPhone ? <bdi dir="ltr">{item.callerPhone}</bdi> : t('noPhone')}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onToggleListened(item)}
          className={`focus-ring flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
            listened
              ? 'bg-success-subtle text-success hover:bg-bg-tertiary'
              : 'bg-bg-tertiary text-text-secondary hover:bg-accent/10 hover:text-accent'
          }`}
        >
          {listened ? <CheckCircle2 size={13} aria-hidden="true" /> : <Circle size={13} aria-hidden="true" />}
          {listened ? t('markUnheard') : t('markListened')}
        </button>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-text-secondary">
        <span>{formatDateTime(item.receivedAt, undefined, i18n.language)}</span>
        <span dir="ltr">{formatClock(item.durationSeconds)}</span>
      </div>

      <div className="mt-4">
        {audio.status === 'ready' && audio.value ? (
          <SealedAudio url={audio.value}>{(u) => <AudioPlayer url={u} autoPlay />}</SealedAudio>
        ) : playLabelMissing ? (
          <p className="text-xs text-text-secondary">{t('audioUnavailable')}</p>
        ) : (
          <button
            type="button"
            onClick={fetchAudio}
            disabled={audio.status === 'loading'}
            className="focus-ring inline-flex items-center gap-2 rounded-full bg-accent px-4 py-2 text-sm font-medium text-on-accent disabled:opacity-60"
          >
            <Play size={14} aria-hidden="true" />
            {audio.status === 'loading' ? t('loadingAudio') : t('playAudio')}
          </button>
        )}
        {audio.status === 'error' && (
          <p role="alert" className="mt-2 text-xs text-danger">{audioError}</p>
        )}
      </div>

      <div className="mt-3">
        {pending ? (
          <p className="text-xs text-text-secondary">{t('transcriptPending')}</p>
        ) : failed ? (
          <p className="text-xs text-text-secondary">{item.transcriptStatus === 'failed' ? t('transcriptFailed') : t('transcriptUnavailable')}</p>
        ) : transcriptAvailable(item) ? (
          <button
            type="button"
            onClick={toggleTranscript}
            aria-expanded={showTranscript}
            className="focus-ring inline-flex items-center gap-1.5 text-xs font-medium text-text-secondary hover:text-accent"
          >
            <MessageSquare size={12} aria-hidden="true" />
            {showTranscript ? t('hideTranscript') : t('showTranscript')}
          </button>
        ) : null}

        {showTranscript && (
          <div className="mt-2 max-h-48 overflow-y-auto rounded-xl border border-border bg-bg-primary p-4" aria-live="polite">
            {transcript.status === 'loading' && <p className="text-sm text-text-secondary">{t('loadingTranscript')}</p>}
            {transcript.status === 'error' && <p role="alert" className="text-sm text-danger">{transcriptError}</p>}
            {transcript.status === 'ready' && transcript.value !== null && (
              <SealedText value={transcript.value}>
                {(text) => (
                  <p dir="auto" className="whitespace-pre-wrap text-sm leading-relaxed text-text-primary">{text}</p>
                )}
              </SealedText>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================
// PAGE
// ============================================================

export function VoicemailsPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const { t } = useTranslation(VOICEMAILS_NS);
  const [items, setItems] = useState<VoicemailItem[]>([]);
  const [cursor, setCursor] = useState<InboxCursor | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<'all' | 'unheard'>('all');
  const [unheard, setUnheard] = useState<number | null>(null);
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    setFailed(false);
    try {
      const [page, count] = await Promise.all([
        fetchInboxPage(null, filter === 'unheard'),
        fetchUnheardCount().catch(() => null),
      ]);
      if (id !== requestId.current) return;
      setItems(page);
      setCursor(nextCursor(page, PAGE_SIZE));
      setUnheard(count);
    } catch {
      if (id === requestId.current) setFailed(true);
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [filter]);

  const userId = user?.id;
  useEffect(() => {
    if (userId) void load();
  }, [userId, load]);

  const loadMore = async () => {
    if (!cursor || loadingMore) return;
    const id = requestId.current;
    setLoadingMore(true);
    try {
      const page = await fetchInboxPage(cursor, filter === 'unheard');
      if (id !== requestId.current) return;
      setItems((prev) => mergePage(prev, page));
      setCursor(nextCursor(page, PAGE_SIZE));
    } catch {
      toast(t('loadError'), 'error');
    } finally {
      setLoadingMore(false);
    }
  };

  const applyListened = (item: VoicemailItem, stamp: string | null) => {
    const wasHeard = item.listenedAt !== null;
    setItems((prev) => setListened(prev, itemKey(item), stamp));
    if (wasHeard !== (stamp !== null)) {
      setUnheard((c) => (c === null ? c : Math.max(0, c + (stamp !== null ? -1 : 1))));
    }
  };

  const handleToggleListened = async (item: VoicemailItem) => {
    try {
      const stamp = await setListenedRemote(item, item.listenedAt === null);
      applyListened(item, stamp);
    } catch {
      toast(t('updateError'), 'error');
    }
  };

  const handlePlayed = async (item: VoicemailItem) => {
    if (item.listenedAt !== null) return;
    try {
      // pbx voicemails are marked heard on the server when playback is authorised.
      const stamp = item.source === 'pbx' ? new Date().toISOString() : await setListenedRemote(item, true);
      applyListened(item, stamp);
    } catch {
      /* playback already works; the manual toggle remains available */
    }
  };

  return (
    <DashboardLayout activeLabel="Voicemails">
      <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <div className="mb-6 flex items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-text-primary">{t('title')}</h1>
            <p className="mt-1 text-sm text-text-secondary" aria-live="polite">
              {unheard === null ? '' : unheard > 0 ? t('unheardCount', { count: unheard }) : t('allCaughtUp')}
            </p>
          </div>
          <div className="flex gap-2" role="group" aria-label={t('filterLabel')}>
            {(['all', 'unheard'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                aria-pressed={filter === f}
                className={`focus-ring rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
                  filter === f
                    ? 'bg-accent text-on-accent'
                    : 'bg-bg-tertiary text-text-secondary hover:text-text-primary'
                }`}
              >
                {f === 'all' ? t('filterAll') : t('filterUnheard')}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="space-y-3" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-32 animate-pulse rounded-2xl bg-bg-tertiary" />
            ))}
          </div>
        ) : failed ? (
          <div role="alert" className="rounded-2xl border border-dashed border-border py-16 text-center">
            <p className="text-sm text-text-secondary">{t('loadError')}</p>
            <button
              type="button"
              onClick={() => void load()}
              className="focus-ring mt-3 rounded-full bg-bg-tertiary px-4 py-1.5 text-sm font-medium text-text-primary"
            >
              {t('retry')}
            </button>
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border py-16 text-center">
            <Voicemail size={32} className="mx-auto mb-3 text-text-secondary" aria-hidden="true" />
            <p className="text-sm text-text-secondary">{filter === 'unheard' ? t('emptyUnheard') : t('empty')}</p>
          </div>
        ) : (
          <>
            <AnimatePresence mode="popLayout">
              <div className="space-y-3">
                {items.map((item) => (
                  <motion.div
                    key={itemKey(item)}
                    layout
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                  >
                    <VoicemailCard item={item} onToggleListened={handleToggleListened} onPlayed={handlePlayed} />
                  </motion.div>
                ))}
              </div>
            </AnimatePresence>
            {cursor && (
              <div className="mt-4 text-center">
                <button
                  type="button"
                  onClick={() => void loadMore()}
                  disabled={loadingMore}
                  className="focus-ring rounded-full bg-bg-tertiary px-5 py-2 text-sm font-medium text-text-primary disabled:opacity-60"
                >
                  {loadingMore ? t('loadingMore') : t('loadMore')}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
