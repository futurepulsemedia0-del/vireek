/**
 * Community thread detail — /dashboard/community/:threadId
 */

import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { CheckCircle2, Eye, EyeOff, ThumbsUp } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { DashboardLayout } from '@/components/DashboardNav';
import { ReportContentButton } from '@/components/ReportContentButton';
import {
  acceptCommunityReply,
  createCommunityReply,
  fetchCommunityReplies,
  fetchCommunityThread,
  fetchMyCommunityVotes,
  incrementCommunityThreadViews,
  toggleCommunityVote,
  type CommunityReply,
  type CommunityThread,
} from '@/lib/community';
import { fetchIsCommunityModerator, reportCommunityContent, setCommunityContentHidden } from '@/lib/communityModerationApi';
import { ReportButton, ReportContentDialog } from '@/components/community/ReportContentDialog';

function VoteButton({ active, count, onToggle }: { active: boolean; count: number; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className={`focus-ring flex flex-col items-center gap-1 rounded-xl border px-3 py-2 text-xs font-semibold ${
        active ? 'border-accent bg-accent/10 text-accent' : 'border-border text-text-secondary hover:text-accent'
      }`}
    >
      <ThumbsUp size={14} />
      {count}
    </button>
  );
}

function ReplyCard({
  reply,
  isThreadAuthor,
  voted,
  onVote,
  onAccept,
  canReport,
  onReport,
  isModerator,
  onToggleHidden,
}: {
  reply: CommunityReply;
  isThreadAuthor: boolean;
  voted: boolean;
  onVote: () => void;
  onAccept: () => void;
  canReport: boolean;
  reportPath: string;
  canReport: boolean;
  onReport: () => void;
  isModerator: boolean;
  onToggleHidden: () => void;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      className={`flex gap-3 rounded-2xl border p-4 ${reply.is_accepted ? 'border-success/40 bg-success-subtle' : 'border-border bg-bg-secondary'}`}
    >
      <VoteButton active={voted} count={reply.upvote_count} onToggle={onVote} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-medium text-text-secondary">{reply.author_name}</p>
          {reply.is_accepted && (
            <span className="flex items-center gap-1 rounded-full border border-success/25 bg-success-subtle px-2 py-0.5 text-[11px] font-semibold text-success">
              <CheckCircle2 size={11} /> Accepted answer
            </span>
          )}
        </div>
        {reply.is_hidden && (
          <p className="mt-2 flex items-center gap-1 text-xs font-medium text-warning"><EyeOff size={12} aria-hidden="true" /> Hidden by moderators{reply.hidden_reason ? `: ${reply.hidden_reason}` : ''}. Only you and staff can see this.</p>
        )}
        <p className="mt-2 whitespace-pre-wrap text-sm text-text-primary">{reply.body}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {canReport && !reply.is_hidden && <ReportButton label="Report this reply" onClick={onReport} />}
          {isModerator && (
            <button type="button" onClick={onToggleHidden} className="focus-ring inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-xs font-medium text-text-secondary hover:text-accent">
              {reply.is_hidden ? <Eye size={12} aria-hidden="true" /> : <EyeOff size={12} aria-hidden="true" />} {reply.is_hidden ? 'Unhide' : 'Hide'}
            </button>
          )}
        </div>
        {isThreadAuthor && !reply.is_accepted && (
          <button type="button" onClick={onAccept} className="focus-ring mt-2 rounded-lg border border-border px-2.5 py-1 text-xs font-medium text-text-secondary hover:text-accent">
            Mark as accepted answer
          </button>
        )}
      </div>
    </motion.div>
  );
}

export function CommunityThreadPage() {
  const { threadId } = useParams<{ threadId: string }>();
  const { user, profile } = useAuth();
  const { toast } = useToast();

  const [thread, setThread] = useState<CommunityThread | null>(null);
  const [replies, setReplies] = useState<CommunityReply[]>([]);
  const [votedIds, setVotedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [replyBody, setReplyBody] = useState('');
  const [posting, setPosting] = useState(false);
  const [isModerator, setIsModerator] = useState(false);
  const [reportTarget, setReportTarget] = useState<{ type: 'thread' | 'reply'; id: string; subject: string } | null>(null);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    void fetchIsCommunityModerator(user.id).then((v) => { if (!cancelled) setIsModerator(v); });
    return () => { cancelled = true; };
  }, [user]);

  const load = useCallback(async () => {
    if (!threadId || !user) return;
    setLoading(true);
    try {
      const [t, r] = await Promise.all([fetchCommunityThread(threadId), fetchCommunityReplies(threadId)]);
      setThread(t);
      setReplies(r);
      const ids = [threadId, ...r.map((x) => x.id)];
      setVotedIds(await fetchMyCommunityVotes('thread', [threadId]).then(async (tv) => {
        const rv = await fetchMyCommunityVotes('reply', r.map((x) => x.id));
        return new Set([...tv, ...rv]);
      }));
      void ids; // ids only used to build the two vote lookups above
      incrementCommunityThreadViews(threadId);
    } catch {
      toast('Could not load this thread', 'error');
    }
    setLoading(false);
  }, [threadId, user, toast]);

  useEffect(() => { void load(); }, [load]);

  const handleVote = async (targetType: 'thread' | 'reply', targetId: string) => {
    try {
      const nowVoted = await toggleCommunityVote(targetType, targetId);
      setVotedIds((prev) => {
        const next = new Set(prev);
        if (nowVoted) next.add(targetId); else next.delete(targetId);
        return next;
      });
      if (targetType === 'thread') {
        setThread((t) => (t ? { ...t, upvote_count: t.upvote_count + (nowVoted ? 1 : -1) } : t));
      } else {
        setReplies((prev) => prev.map((r) => (r.id === targetId ? { ...r, upvote_count: r.upvote_count + (nowVoted ? 1 : -1) } : r)));
      }
    } catch {
      toast('Could not register your vote', 'error');
    }
  };
  const handleReport = async (reason: string, details: string) => {
    if (!reportTarget) return;
    await reportCommunityContent({ targetType: reportTarget.type, targetId: reportTarget.id, reason, details });
    setReportTarget(null);
    toast('Thanks — a moderator will review your report', 'success');
  };

  const handleToggleHidden = async (type: 'thread' | 'reply', id: string, hidden: boolean) => {
    try {
      await setCommunityContentHidden(type, id, hidden, hidden ? 'Hidden by a moderator' : undefined);
      if (type === 'thread') setThread((t) => (t ? { ...t, is_hidden: hidden } : t));
      else setReplies((prev) => prev.map((r) => (r.id === id ? { ...r, is_hidden: hidden } : r)));
      toast(hidden ? 'Content hidden' : 'Content visible again', 'success');
    } catch {
      toast('Could not change visibility', 'error');
    }
  };
  const handleAccept = async (replyId: string) => {
    try {
      await acceptCommunityReply(replyId);
      setReplies((prev) => prev.map((r) => ({ ...r, is_accepted: r.id === replyId })));
      setThread((t) => (t ? { ...t, status: 'answered', accepted_reply_id: replyId } : t));
      toast('Marked as the accepted answer', 'success');
    } catch {
      toast('Only the thread author can accept an answer', 'error');
    }
  };

  const handleReply = async () => {
    if (!threadId || replyBody.trim().length < 1) return;
    setPosting(true);
    try {
      const authorName = profile?.full_name || profile?.company_name || 'A Vireek customer';
      const reply = await createCommunityReply(threadId, replyBody.trim(), authorName);
      setReplies((prev) => [...prev, reply]);
      setThread((t) => (t ? { ...t, reply_count: t.reply_count + 1 } : t));
      setReplyBody('');
    } catch {
      toast('Could not post your reply', 'error');
    }
    setPosting(false);
  };
  if (!loading && !thread) {
    return (
      <DashboardLayout activeLabel="Community">
        <div role="status" className="mx-auto max-w-3xl rounded-2xl border border-dashed border-border py-12 text-center">
          <p className="text-sm text-text-secondary">This question isn't available. It may have been removed.</p>
          <Link to="/dashboard/community" className="focus-ring mt-3 inline-block text-sm font-medium text-accent underline">Back to the community</Link>
        </div>
      </DashboardLayout>
    );
  }
  if (loading || !thread) {
    return (
      <DashboardLayout activeLabel="Community">
        <div className="mx-auto max-w-3xl space-y-3">
          <div className="h-24 animate-pulse rounded-2xl bg-bg-tertiary" />
          <div className="h-40 animate-pulse rounded-2xl bg-bg-tertiary" />
        </div>
      </DashboardLayout>
    );
  }

  const isThreadAuthor = Boolean(user && thread.author_id === user.id);
  const reportPath = `/dashboard/community/${thread.id}`;

  return (
    <DashboardLayout activeLabel="Community">
      <div className="mx-auto max-w-3xl">
        <div className="flex gap-4 rounded-2xl border border-border bg-bg-secondary p-5">
          <VoteButton active={votedIds.has(thread.id)} count={thread.upvote_count} onToggle={() => handleVote('thread', thread.id)} />
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-bold text-text-primary">{thread.title}</h1>
            <p className="mt-1 text-xs text-text-secondary">{thread.author_name} · {thread.view_count} views · {thread.reply_count} replies</p>
            {thread.is_hidden && (
              <p className="mt-2 flex items-center gap-1 text-xs font-medium text-warning"><EyeOff size={12} aria-hidden="true" /> Hidden by moderators{thread.hidden_reason ? `: ${thread.hidden_reason}` : ''}. Only you and staff can see this.</p>
            )}
            <p className="mt-3 whitespace-pre-wrap text-sm text-text-primary">{thread.body}</p>
            {user && thread.author_id !== user.id && <ReportContentButton className="mt-3" targetType="community_thread" targetRef={thread.id} path={reportPath} />}
            <div className="mt-3 flex flex-wrap gap-2">
              {!isThreadAuthor && !thread.is_hidden && <ReportButton label="Report this question" onClick={() => setReportTarget({ type: 'thread', id: thread.id, subject: 'this question' })} />}
              {isModerator && (
                <button type="button" onClick={() => handleToggleHidden('thread', thread.id, !thread.is_hidden)} className="focus-ring inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-xs font-medium text-text-secondary hover:text-accent">
                  {thread.is_hidden ? <Eye size={12} aria-hidden="true" /> : <EyeOff size={12} aria-hidden="true" />} {thread.is_hidden ? 'Unhide' : 'Hide'}
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="mt-6 space-y-3">
          {replies.map((r) => (
            <ReplyCard
              key={r.id}
              reply={r}
              isThreadAuthor={isThreadAuthor}
              voted={votedIds.has(r.id)}
              onVote={() => handleVote('reply', r.id)}
              onAccept={() => handleAccept(r.id)}
              canReport={Boolean(user && r.author_id !== user.id)}
              reportPath={reportPath}
              canReport={Boolean(user && r.author_id !== user.id)}
              onReport={() => setReportTarget({ type: 'reply', id: r.id, subject: 'this reply' })}
              isModerator={isModerator}
              onToggleHidden={() => handleToggleHidden('reply', r.id, !r.is_hidden)}
            />
          ))}
        </div>

        <div className="mt-6 rounded-2xl border border-border bg-bg-secondary p-4">
          <p className="mb-2 text-sm font-semibold text-text-primary">Write a reply</p>
          <textarea
            value={replyBody}
            onChange={(e) => setReplyBody(e.target.value)}
            rows={4}
            placeholder="Share what worked for you…"
            className="focus-ring w-full rounded-xl border border-border bg-bg-primary px-3 py-2 text-sm text-text-primary"
          />
          <div className="mt-2 flex justify-end">
            <button
              type="button"
              disabled={posting || !replyBody.trim()}
              onClick={handleReply}
              className="focus-ring rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-on-accent disabled:opacity-40"
            >
              {posting ? 'Posting…' : 'Post reply'}
            </button>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
