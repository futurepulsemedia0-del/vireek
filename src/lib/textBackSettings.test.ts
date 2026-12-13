import { describe, expect, it, vi } from 'vitest';

const rpc = vi.hoisted(() => vi.fn());
const maybeSingle = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase', () => ({ supabase: { rpc, from: () => ({ select: () => ({ maybeSingle }) }) } }));

import { TEXT_BACK_DEFAULTS, fetchTextBackSettings, fetchTextBackStats, saveTextBackSettings, toRpcPayload, validateTextBackSettings } from './textBackSettings';

describe('validateTextBackSettings', () => {
  it('accepts defaults', () => expect(validateTextBackSettings(TEXT_BACK_DEFAULTS)).toEqual([]));
  it('flags every out-of-range field', () => {
    expect(validateTextBackSettings({ ...TEXT_BACK_DEFAULTS, cooldownMinutes: 0, maxAgeMinutes: 1, body: 'a'.repeat(321) })).toEqual(['cooldown', 'maxAge', 'body']);
    expect(validateTextBackSettings({ ...TEXT_BACK_DEFAULTS, cooldownMinutes: 1.5 })).toEqual(['cooldown']);
    expect(validateTextBackSettings({ ...TEXT_BACK_DEFAULTS, cooldownMinutes: NaN })).toEqual(['cooldown']);
    expect(validateTextBackSettings({ ...TEXT_BACK_DEFAULTS, body: '   ' })).toEqual(['body']);
  });
});

describe('payload + api', () => {
  it('maps to snake_case and clears a null body with an empty string', () => {
    expect(toRpcPayload(TEXT_BACK_DEFAULTS)).toMatchObject({ cooldown_minutes: 60, max_age_minutes: 30, body: '', locale: 'en', append_opt_out: true });
  });
  it('never calls the RPC with invalid settings', async () => {
    rpc.mockReset();
    await expect(saveTextBackSettings({ ...TEXT_BACK_DEFAULTS, cooldownMinutes: 0 })).rejects.toThrow('invalid_settings:cooldown');
    expect(rpc).not.toHaveBeenCalled();
  });
  it('saves through save_text_back_settings and normalises the row', async () => {
    rpc.mockReset();
    rpc.mockResolvedValue({ data: { enabled: false, cooldown_minutes: 90, locale: 'es', body: null }, error: null });
    const out = await saveTextBackSettings({ ...TEXT_BACK_DEFAULTS, enabled: false, cooldownMinutes: 90, locale: 'es' });
    expect(rpc).toHaveBeenCalledWith('save_text_back_settings', { p_settings: expect.objectContaining({ enabled: false, cooldown_minutes: 90, locale: 'es' }) });
    expect(out).toMatchObject({ enabled: false, cooldownMinutes: 90, locale: 'es', body: null });
  });
  it('surfaces database errors', async () => {
    rpc.mockResolvedValue({ data: null, error: new Error('db') });
    await expect(saveTextBackSettings(TEXT_BACK_DEFAULTS)).rejects.toThrow('db');
  });
  it('missing row = defaults; stats keep only numbers', async () => {
    maybeSingle.mockResolvedValue({ data: null, error: null });
    expect(await fetchTextBackSettings()).toEqual(TEXT_BACK_DEFAULTS);
    rpc.mockResolvedValue({ data: { sent: 3, junk: 'x' }, error: null });
    expect(await fetchTextBackStats(7)).toEqual({ sent: 3 });
    expect(rpc).toHaveBeenLastCalledWith('text_back_stats', { p_days: 7 });
  });
});
