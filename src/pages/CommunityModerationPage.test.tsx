import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';

const rpc = vi.fn();
const toast = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ toast }) }));
vi.mock('@/components/DashboardNav', () => ({ DashboardLayout: ({ children }: { children: ReactNode }) => <div>{children}</div> }));

import { CommunityModerationPage } from './CommunityModerationPage';

const item = (over: Record<string, unknown>) => ({
  id: 'rep-1', target_type: 'reply', target_id: 'reply-1', thread_id: 'thr-1', reason: 'spam', details: 'casino link', status: 'open',
  created_at: '2026-11-20T10:00:00Z', resolved_at: null, resolution_note: null, open_reports_on_target: 1,
  thread_title: null, excerpt: 'Buy cheap followers now', author_name: 'Spammy', is_hidden: false, ...over,
});
const METRICS = { days: 30, open_reports: 3, oldest_open_hours: 52, reports_in_window: 9, actioned_in_window: 4, dismissed_in_window: 2, median_hours_to_resolve: 6.5, hidden_items: 4, posts_in_window: 120 };

let queue: ReturnType<typeof item>[];
const wire = () =>
  rpc.mockImplementation(async (fn: string) => {
    if (fn === 'community_moderation_queue') return { data: queue, error: null };
    if (fn === 'community_moderation_metrics') return { data: METRICS, error: null };
    if (fn === 'resolve_community_report') return { data: null, error: null };
    return { data: null, error: { message: 'unexpected ' + fn } };
  });
const renderPage = () => render(<MemoryRouter><CommunityModerationPage /></MemoryRouter>);

beforeEach(() => {
  rpc.mockReset();
  toast.mockReset();
  queue = [item({}), item({ id: 'rep-2', target_id: 'reply-1', reason: 'harassment', open_reports_on_target: 2 }), item({ id: 'rep-3', target_id: 'reply-9', excerpt: 'Other post' })];
  wire();
});

describe('CommunityModerationPage', () => {
  it('shows loading, then metrics and the queue', async () => {
    renderPage();
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(await screen.findByText('Buy cheap followers now')).toBeInTheDocument();
    expect(screen.getByText('Open reports').nextSibling).toHaveTextContent('3');
    expect(screen.getByText(/52h|2.2d/)).toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(3);
  });

  it('shows an error state with retry, then recovers', async () => {
    rpc.mockImplementationOnce(async () => ({ data: null, error: { code: '42501', message: 'forbidden' } })).mockImplementationOnce(async () => ({ data: METRICS, error: null }));
    renderPage();
    expect(await screen.findByText(/couldn't load the moderation queue/i)).toBeInTheDocument();
    wire();
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByText('Other post')).toBeInTheDocument();
  });

  it('shows the empty state', async () => {
    queue = [];
    renderPage();
    expect(await screen.findByText(/queue is clear/i)).toBeInTheDocument();
  });

  it('still shows the queue when only the metrics call fails', async () => {
    rpc.mockImplementation(async (fn: string) => (fn === 'community_moderation_metrics' ? { data: null, error: { message: 'x' } } : { data: queue, error: null }));
    renderPage();
    expect(await screen.findByText('Other post')).toBeInTheDocument();
    expect(screen.queryByText('Open reports')).not.toBeInTheDocument();
  });

  it('Hide content calls the RPC with hide=true and removes every report on that item', async () => {
    renderPage();
    const first = (await screen.findAllByRole('article'))[0];
    fireEvent.change(within(first).getByLabelText(/moderator note/i), { target: { value: 'spam link' } });
    fireEvent.click(within(first).getByRole('button', { name: /hide content/i }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('resolve_community_report', { p_report_id: 'rep-1', p_resolution: 'actioned', p_hide: true, p_note: 'spam link' }));
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(1)); // rep-1 and rep-2 share reply-1
    expect(screen.getByText('Other post')).toBeInTheDocument();
    expect(toast).toHaveBeenCalledWith(expect.stringMatching(/hidden/i), 'success');
  });

  it('Dismiss removes only that report and sends hide=false', async () => {
    renderPage();
    const first = (await screen.findAllByRole('article'))[0];
    fireEvent.click(within(first).getByRole('button', { name: /dismiss report/i }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('resolve_community_report', { p_report_id: 'rep-1', p_resolution: 'dismissed', p_hide: false, p_note: null }));
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(2));
  });

  it('keeps the item and toasts an error when resolving fails', async () => {
    renderPage();
    const first = (await screen.findAllByRole('article'))[0];
    rpc.mockImplementation(async (fn: string) => (fn === 'resolve_community_report' ? { data: null, error: { message: 'Report already resolved' } } : { data: queue, error: null }));
    fireEvent.click(within(first).getByRole('button', { name: /hide content/i }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.stringMatching(/could not update/i), 'error'));
    expect(screen.getAllByRole('article')).toHaveLength(3);
  });

  it('labels repeated reports on one item and links to the thread', async () => {
    renderPage();
    expect(await screen.findByText(/2 open reports on this item/i)).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /view in thread/i })[0]).toHaveAttribute('href', '/dashboard/community/thr-1');
  });
});
