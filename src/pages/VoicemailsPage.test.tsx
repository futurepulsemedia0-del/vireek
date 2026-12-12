import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import en from '@/locales/en/voicemails.json';
import { VoicemailsPage } from './VoicemailsPage';
import type { VoicemailItem } from '@/lib/voicemailInbox';

const PBX_ID = '11111111-1111-4111-8111-111111111111';
const LEG_ID = '22222222-2222-4222-8222-222222222222';
const MORE_ID = '33333333-3333-4333-8333-333333333333';

const api = vi.hoisted(() => ({
  fetchInboxPage: vi.fn(),
  fetchUnheardCount: vi.fn(),
  loadAudioUrl: vi.fn(),
  loadTranscript: vi.fn(),
  setListenedRemote: vi.fn(),
}));
const layout = vi.hoisted(() => ({ activeLabel: '' }));

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/components/DashboardNav', () => ({
  DashboardLayout: ({ children, activeLabel }: { children: React.ReactNode; activeLabel: string }) => {
    layout.activeLabel = activeLabel;
    return <div>{children}</div>;
  },
}));
vi.mock('@/components/trust-pack/SealedContent', () => ({
  SealedAudio: ({ url, children }: { url: string; children: (u: string) => React.ReactNode }) => <>{children(url)}</>,
}));
vi.mock('@/i18n/voicemailsNamespace', () => ({ VOICEMAILS_NS: 'voicemails' }));
vi.mock('framer-motion', () => ({
  motion: { div: ({ children }: { children: React.ReactNode }) => <div>{children}</div> },
  AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-i18next')>()),
  useTranslation: () => ({
    t: (key: string, o: Record<string, unknown> = {}) =>
      ((en as Record<string, string>)[key] ?? key).replace(/{{\s*(\w+)\s*}}/g, (_m, k: string) => String(o[k] ?? '')),
    i18n: { language: 'en' },
  }),
}));
vi.mock('@/lib/voicemailInboxApi', async () => {
  const actual = await vi.importActual<typeof import('@/lib/voicemailInboxApi')>('@/lib/voicemailInboxApi');
  return { ...actual, ...api };
});

const item = (over: Partial<VoicemailItem>): VoicemailItem => ({
  id: PBX_ID, source: 'pbx', callerPhone: '+15551234567', callerName: null, receivedAt: '2029-04-10T10:00:00Z',
  durationSeconds: 42, listenedAt: null, transcriptStatus: 'completed', hasAudio: true, ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  layout.activeLabel = '';
  window.HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined);
  window.HTMLMediaElement.prototype.pause = vi.fn();
  api.fetchUnheardCount.mockResolvedValue(2);
  api.fetchInboxPage.mockResolvedValue([
    item({}),
    item({ id: LEG_ID, source: 'legacy', callerName: 'Dana', transcriptStatus: null, hasAudio: null, receivedAt: '2029-04-10T09:00:00Z' }),
  ]);
});

describe('VoicemailsPage', () => {
  it('renders without crashing, passes activeLabel and shows the unheard count', async () => {
    render(<VoicemailsPage />);
    expect(await screen.findByText('2 unheard')).toBeInTheDocument();
    expect(layout.activeLabel).toBe('Voicemails');
    expect(screen.getByText('Dana')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: en.playAudio })).toHaveLength(2);
  });

  it('never reads audio or transcripts until the user asks', async () => {
    render(<VoicemailsPage />);
    await screen.findByText('Dana');
    expect(api.loadAudioUrl).not.toHaveBeenCalled();
    expect(api.loadTranscript).not.toHaveBeenCalled();
  });

  it('playing a PBX voicemail loads audio and marks it heard locally without a second write', async () => {
    api.loadAudioUrl.mockResolvedValue('https://example.test/a.mp3');
    render(<VoicemailsPage />);
    await screen.findByText('Dana');
    fireEvent.click(screen.getAllByRole('button', { name: en.playAudio })[0]);
    await waitFor(() => expect(screen.getByRole('button', { name: en.playerPlay })).toBeInTheDocument());
    expect(api.loadAudioUrl).toHaveBeenCalledWith(expect.objectContaining({ id: PBX_ID, source: 'pbx' }));
    expect(api.setListenedRemote).not.toHaveBeenCalled();
    await screen.findByText('1 unheard');
  });

  it('playing a legacy voicemail marks it heard through the API', async () => {
    api.loadAudioUrl.mockResolvedValue('https://example.test/b.mp3');
    api.setListenedRemote.mockResolvedValue('2029-04-10T12:00:00Z');
    render(<VoicemailsPage />);
    await screen.findByText('Dana');
    fireEvent.click(screen.getAllByRole('button', { name: en.playAudio })[1]);
    await waitFor(() => expect(api.setListenedRemote).toHaveBeenCalledWith(expect.objectContaining({ id: LEG_ID, source: 'legacy' }), true));
  });

  it('shows a specific message when audio access is forbidden', async () => {
    const { VoicemailError } = await vi.importActual<typeof import('@/lib/voicemailInboxApi')>('@/lib/voicemailInboxApi');
    api.loadAudioUrl.mockRejectedValue(new VoicemailError('forbidden'));
    render(<VoicemailsPage />);
    await screen.findByText('Dana');
    fireEvent.click(screen.getAllByRole('button', { name: en.playAudio })[0]);
    expect(await screen.findByText(en.audioForbidden)).toBeInTheDocument();
  });

  it('toggles heard / unheard and keeps the counter in step', async () => {
    api.setListenedRemote.mockResolvedValueOnce('2029-04-10T12:00:00Z').mockResolvedValueOnce(null);
    render(<VoicemailsPage />);
    await screen.findByText('2 unheard');
    fireEvent.click(screen.getAllByRole('button', { name: en.markListened })[0]);
    await screen.findByText('1 unheard');
    fireEvent.click(screen.getByRole('button', { name: en.markUnheard }));
    await screen.findByText('2 unheard');
  });

  it('loads the next page with the cursor and appends without duplicates', async () => {
    const page1 = Array.from({ length: 30 }, (_, i) =>
      item({ id: i === 29 ? PBX_ID : `aaaaaaaa-aaaa-4aaa-8aaa-${String(i).padStart(12, '0')}`, receivedAt: `2029-04-10T10:00:${String(59 - i).padStart(2, '0')}Z` }),
    );
    api.fetchInboxPage.mockResolvedValueOnce(page1).mockResolvedValueOnce([page1[29], item({ id: MORE_ID, callerName: 'Late one', receivedAt: '2029-04-09T10:00:00Z' })]);
    render(<VoicemailsPage />);
    fireEvent.click(await screen.findByRole('button', { name: en.loadMore }));
    expect(await screen.findByText('Late one')).toBeInTheDocument();
    expect(api.fetchInboxPage).toHaveBeenLastCalledWith({ before: page1[29].receivedAt, beforeId: PBX_ID }, false);
    expect(screen.getAllByRole('button', { name: en.playAudio })).toHaveLength(31);
    expect(screen.queryByRole('button', { name: en.loadMore })).not.toBeInTheDocument();
  });

  it('shows an error state with retry when the list fails', async () => {
    api.fetchInboxPage.mockRejectedValueOnce(new Error('boom'));
    render(<VoicemailsPage />);
    expect(await screen.findByText(en.loadError)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: en.retry }));
    expect(await screen.findByText('Dana')).toBeInTheDocument();
  });

  it('filter "unheard" requests only unheard rows from the server', async () => {
    render(<VoicemailsPage />);
    await screen.findByText('Dana');
    fireEvent.click(screen.getByRole('button', { name: en.filterUnheard }));
    await waitFor(() => expect(api.fetchInboxPage).toHaveBeenLastCalledWith(null, true));
  });

  it('shows the transcript only after the user opens it', async () => {
    api.loadTranscript.mockResolvedValue('Please call me back.');
    render(<VoicemailsPage />);
    await screen.findByText('Dana');
    fireEvent.click(screen.getAllByRole('button', { name: en.showTranscript })[0]);
    expect(await screen.findByText('Please call me back.')).toBeInTheDocument();
    expect(api.loadTranscript).toHaveBeenCalledTimes(1);
  });
});
