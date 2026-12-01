import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
const maybeSingle = vi.fn();
const eq = vi.fn(() => ({ maybeSingle }));
const select = vi.fn(() => ({ eq }));
const from = vi.fn(() => ({ select }));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a), from: (...a: unknown[]) => from(...a) } }));

import {
  fetchIsCommunityModerator,
  fetchModerationMetrics,
  fetchModerationQueue,
  reportCommunityContent,
  resolveCommunityReport,
  setCommunityContentHidden,
} from './communityModerationApi';

beforeEach(() => {
  rpc.mockReset();
  maybeSingle.mockReset();
  from.mockClear();
});

describe('community moderation API', () => {
  it('reportCommunityContent sends the RPC with trimmed details and returns the id', async () => {
    rpc.mockResolvedValue({ data: 'report-1', error: null });
    await expect(reportCommunityContent({ targetType: 'reply', targetId: 'r1', reason: 'spam', details: '  buy now  ' })).resolves.toBe('report-1');
    expect(rpc).toHaveBeenCalledWith('report_community_content', { p_target_type: 'reply', p_target_id: 'r1', p_reason: 'spam', p_details: 'buy now' });
  });

  it('reportCommunityContent sends null for blank details and surfaces errors', async () => {
    rpc.mockResolvedValueOnce({ data: 'x', error: null });
    await reportCommunityContent({ targetType: 'thread', targetId: 't1', reason: 'spam', details: '   ' });
    expect(rpc).toHaveBeenLastCalledWith('report_community_content', expect.objectContaining({ p_details: null }));
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'Too many reports' } });
    await expect(reportCommunityContent({ targetType: 'thread', targetId: 't1', reason: 'spam' })).rejects.toMatchObject({ message: 'Too many reports' });
  });

  it('fetchModerationQueue defaults to open/50 and tolerates null data', async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    await expect(fetchModerationQueue()).resolves.toEqual([]);
    expect(rpc).toHaveBeenCalledWith('community_moderation_queue', { p_status: 'open', p_limit: 50 });
  });

  it('fetchModerationQueue rejects when the server says forbidden', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'forbidden' } });
    await expect(fetchModerationQueue()).rejects.toMatchObject({ code: '42501' });
  });

  it('resolveCommunityReport maps arguments', async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    await resolveCommunityReport({ reportId: 'rep1', resolution: 'actioned', hide: true, note: ' removed ' });
    expect(rpc).toHaveBeenCalledWith('resolve_community_report', { p_report_id: 'rep1', p_resolution: 'actioned', p_hide: true, p_note: 'removed' });
    await resolveCommunityReport({ reportId: 'rep2', resolution: 'dismissed' });
    expect(rpc).toHaveBeenLastCalledWith('resolve_community_report', { p_report_id: 'rep2', p_resolution: 'dismissed', p_hide: false, p_note: null });
  });

  it('setCommunityContentHidden and metrics call the right RPCs', async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    await setCommunityContentHidden('thread', 't1', true, 'spam');
    expect(rpc).toHaveBeenCalledWith('set_community_content_hidden', { p_target_type: 'thread', p_target_id: 't1', p_hidden: true, p_reason: 'spam' });
    rpc.mockResolvedValue({ data: { open_reports: 2 }, error: null });
    await expect(fetchModerationMetrics(7)).resolves.toEqual({ open_reports: 2 });
    expect(rpc).toHaveBeenLastCalledWith('community_moderation_metrics', { p_days: 7 });
  });

  it('fetchIsCommunityModerator reads profiles.is_staff and fails closed', async () => {
    maybeSingle.mockResolvedValueOnce({ data: { is_staff: true }, error: null });
    await expect(fetchIsCommunityModerator('u1')).resolves.toBe(true);
    expect(from).toHaveBeenCalledWith('profiles');
    maybeSingle.mockResolvedValueOnce({ data: { is_staff: false }, error: null });
    await expect(fetchIsCommunityModerator('u1')).resolves.toBe(false);
    maybeSingle.mockResolvedValueOnce({ data: null, error: { message: 'x' } });
    await expect(fetchIsCommunityModerator('u1')).resolves.toBe(false);
  });
});
