import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import { LESSON_IDS, knownLessonIds } from '@/lib/academyProgress';

export type ProgressStatus = 'loading' | 'ready' | 'error';

interface ProgressState {
  /** Owner of this state; `null` is a signed-out visitor. Guards against showing another account's data. */
  owner: string | null;
  status: ProgressStatus;
  saved: ReadonlySet<string>;
  pending: ReadonlySet<string>;
}

const emptyState = (owner: string | null, status: ProgressStatus): ProgressState => ({
  owner,
  status,
  saved: new Set(),
  pending: new Set(),
});

const without = (set: ReadonlySet<string>, id: string) => new Set([...set].filter((value) => value !== id));

export function useAcademyProgress(userId: string | null) {
  const { toast } = useToast();
  const [state, setState] = useState<ProgressState>(() => emptyState(userId, userId ? 'loading' : 'ready'));
  const [attempt, setAttempt] = useState(0);
  const inFlight = useRef(new Set<string>());
  const badgeRequestedFor = useRef<string | null>(null);

  const current = state.owner === userId ? state : emptyState(userId, userId ? 'loading' : 'ready');

  useEffect(() => {
    if (!userId) {
      setState(emptyState(null, 'ready'));
      return;
    }
    let cancelled = false;
    setState(emptyState(userId, 'loading'));

    void (async () => {
      try {
        const { data, error } = await supabase.from('academy_progress').select('lesson_id').eq('user_id', userId);
        if (error) throw error;
        if (cancelled) return;
        const saved = knownLessonIds((data ?? []).map((row) => row.lesson_id as string));
        setState({ owner: userId, status: 'ready', saved, pending: new Set() });
      } catch {
        if (!cancelled) setState(emptyState(userId, 'error'));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [userId, attempt]);

  // The badge is requested only for rows the database has confirmed, never for optimistic ones.
  const allSaved = current.saved.size === LESSON_IDS.length;
  useEffect(() => {
    if (!userId || !allSaved || badgeRequestedFor.current === userId) return;
    badgeRequestedFor.current = userId;
    void (async () => {
      try {
        const { data, error } = await supabase.rpc('award_academy_badge_if_complete', {
          p_total_lessons: LESSON_IDS.length,
        });
        if (error) throw error;
        if (data) toast('You completed Vireek Academy. Your certificate is ready.', 'success');
      } catch {
        // Harmless to retry on the next visit: the function is idempotent.
        badgeRequestedFor.current = null;
      }
    })();
  }, [userId, allSaved, toast]);

  const markComplete = useCallback(
    async (lessonId: string) => {
      const key = `${userId ?? 'guest'}:${lessonId}`;
      if (inFlight.current.has(key)) return;

      if (!userId) {
        setState((s) => ({ ...s, saved: new Set(s.saved).add(lessonId) }));
        return;
      }

      inFlight.current.add(key);
      setState((s) => (s.owner === userId ? { ...s, pending: new Set(s.pending).add(lessonId) } : s));
      try {
        // ignoreDuplicates: the table has no UPDATE policy, so a conflict must do nothing.
        const { error } = await supabase
          .from('academy_progress')
          .upsert({ user_id: userId, lesson_id: lessonId }, { onConflict: 'user_id,lesson_id', ignoreDuplicates: true });
        if (error) throw error;
        setState((s) =>
          s.owner === userId
            ? { ...s, saved: new Set(s.saved).add(lessonId), pending: without(s.pending, lessonId) }
            : s,
        );
      } catch {
        setState((s) => (s.owner === userId ? { ...s, pending: without(s.pending, lessonId) } : s));
        toast('We could not save that lesson. Check your connection and try again.', 'error');
      } finally {
        inFlight.current.delete(key);
      }
    },
    [userId, toast],
  );

  const completed = useMemo(() => new Set([...current.saved, ...current.pending]), [current.saved, current.pending]);

  return {
    status: current.status,
    completed: completed as ReadonlySet<string>,
    isSaving: (lessonId: string) => current.pending.has(lessonId),
    markComplete,
    retry: () => setAttempt((n) => n + 1),
  };
}
