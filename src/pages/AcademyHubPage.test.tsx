import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AcademyHubPage } from './AcademyHubPage';

const auth = vi.hoisted(() => ({ user: null as { id: string } | null }));
const db = vi.hoisted(() => ({ eq: vi.fn(), upsert: vi.fn(), rpc: vi.fn() }));

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: auth.user, loading: false }) }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/lib/supabase', () => ({
  supabase: { from: () => ({ select: () => ({ eq: db.eq }), upsert: db.upsert }), rpc: db.rpc },
}));
vi.mock('@/lib/seo', () => ({ useSEO: () => undefined }));
vi.mock('@/components/Header', () => ({ Header: () => null }));
vi.mock('@/components/Footer', () => ({ Footer: () => null }));
vi.mock('@/components/academy/AcademyFooter', () => ({ AcademyFooter: () => null }));
vi.mock('@/components/CookieConsent', () => ({ CookieConsent: () => null }));
vi.mock('@/components/ui/BackButton', () => ({ BackButton: () => null }));
vi.mock('@/components/ui/Button', () => ({
  Button: ({ children, onClick }: { children: React.ReactNode; onClick?: () => void }) => (
    <button type="button" onClick={onClick}>
      {children}
    </button>
  ),
}));

const open = (path = '/academy') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AcademyHubPage />
    </MemoryRouter>,
  );
const lessonTitle = (name: string) => screen.findByRole('heading', { level: 2, name });

beforeEach(() => {
  auth.user = null;
  db.eq.mockResolvedValue({ data: [{ lesson_id: 'welcome' }], error: null });
  db.upsert.mockResolvedValue({ error: null });
});

describe('AcademyHubPage', () => {
  it('shows visitors the syllabus', () => {
    open();
    expect(screen.getByRole('heading', { level: 1, name: /one short lesson/i })).toBeInTheDocument();
  });

  it('opens a deep-linked lesson and ignores an unknown id', async () => {
    const view = open('/academy?lesson=price-book');
    expect(await lessonTitle('Setting up your Live Price Book')).toBeInTheDocument();
    view.unmount();
    open('/academy?lesson=nope');
    expect(screen.getByRole('heading', { level: 1, name: /one short lesson/i })).toBeInTheDocument();
  });
  it('shows a public course outline from ?course= and ignores an unknown one', () => {
    const view = open('/academy?course=dispatcher');
    expect(screen.getByRole('heading', { level: 1, name: 'Dispatcher course' })).toBeInTheDocument();
    view.unmount();
    open('/academy?course=nope');
    expect(screen.getByRole('heading', { level: 1, name: /one short lesson/i })).toBeInTheDocument();
  });

  it('finds a lesson from a full question', () => {
    open();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'How do I forward my business number?' } });
    expect(screen.getAllByRole('link', { name: /forwarding your business number/i }).length).toBeGreaterThan(1);
  });
  it('resumes a learner and stays on the lesson after completing it', async () => {
    auth.user = { id: 'u1' };
    open();
    expect(await lessonTitle('Setting up your Business Profile')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /mark lesson complete/i }));
    await waitFor(() => expect(screen.getByText('Completed')).toBeInTheDocument());
    expect(await lessonTitle('Setting up your Business Profile')).toBeInTheDocument();
  });
});
