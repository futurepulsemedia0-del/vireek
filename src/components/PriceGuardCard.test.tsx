import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/i18n/priceGuardNamespace', () => ({
  usePriceGuardT: () => ({ t: (k: string) => k, language: 'en' }),
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'owner-1' } }) }));
const db = vi.hoisted(() => ({
  settings: { data: { mode: 'enforce', correction_message: null } as unknown, error: null as unknown },
  events: { data: [] as unknown[], error: null as unknown },
  upsert: vi.fn(async () => ({ error: null as unknown })),
}));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) =>
      table === 'price_guard_settings'
        ? { select: () => ({ maybeSingle: async () => db.settings }), upsert: db.upsert }
        : { select: () => ({ order: () => ({ limit: async () => db.events }) }) },
  },
}));

import { PriceGuardCard } from './PriceGuardCard';

beforeEach(() => {
  db.settings = { data: { mode: 'enforce', correction_message: null }, error: null };
  db.events = { data: [], error: null };
  db.upsert.mockClear();
});
afterEach(cleanup);

describe('PriceGuardCard', () => {
  it('shows the saved mode, the empty state, and saves a changed mode for the owner', async () => {
    render(<PriceGuardCard canEdit />);
    await waitFor(() => expect(screen.getByLabelText('mode.enforce')).toBeChecked());
    expect(screen.getByText('empty')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('mode.shadow'));
    fireEvent.click(screen.getByText('save'));
    await waitFor(() => expect(db.upsert).toHaveBeenCalledWith(
      { user_id: 'owner-1', mode: 'shadow', correction_message: null }, { onConflict: 'user_id' }));
    expect(await screen.findByText('saved')).toBeInTheDocument();
  });
  it('blocks a correction sentence with digits and disables save', async () => {
    render(<PriceGuardCard canEdit />);
    await waitFor(() => screen.getByLabelText('messageLabel'));
    fireEvent.change(screen.getByLabelText('messageLabel'), { target: { value: 'The price is 99 dollars okay' } });
    expect(screen.getByText('messageInvalid')).toBeInTheDocument();
    expect(screen.getByText('save')).toBeDisabled();
  });
  it('is read-only for non-owners', async () => {
    render(<PriceGuardCard canEdit={false} />);
    await waitFor(() => screen.getByText('ownerOnly'));
    expect(screen.getByLabelText('mode.off')).toBeDisabled();
    expect(screen.queryByText('save')).toBeNull();
  });
  it('offers a retry when loading fails', async () => {
    db.settings = { data: null, error: { message: 'x' } };
    render(<PriceGuardCard canEdit />);
    expect(await screen.findByRole('alert')).toHaveTextContent('loadError');
    expect(screen.getByText('retry')).toBeInTheDocument();
  });
});
