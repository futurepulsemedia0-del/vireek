import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ABOUT_DEEP } from '@/lib/deepContent/about';
import { SHOWCASE_SLIDES } from '@/lib/about/aboutContent';
import { AboutPage } from './AboutPage';

vi.mock('@/lib/seo', () => ({ useSEO: () => {} }));
vi.mock('@/components/Header', () => ({ Header: () => null }));
vi.mock('@/components/Footer', () => ({ Footer: () => null }));
vi.mock('@/components/CookieConsent', () => ({ CookieConsent: () => null }));

const renderAt = (url = '/about') =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <AboutPage />
    </MemoryRouter>,
  );

describe('AboutPage', () => {
  it('has one h1 and keeps all long-form content in the document', () => {
    const { container } = renderAt();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(container.querySelectorAll('details')).toHaveLength(ABOUT_DEEP.sections.length + (ABOUT_DEEP.faqs?.length ?? 0));
  });

  it('moves through the carousel and wraps both ways', () => {
    renderAt();
    const visible = (title: string) => screen.queryByRole('heading', { level: 3, name: title });
    expect(visible(SHOWCASE_SLIDES[0].title)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Previous slide' }));
    expect(visible(SHOWCASE_SLIDES[SHOWCASE_SLIDES.length - 1].title)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next slide' }));
    fireEvent.keyDown(screen.getByRole('button', { name: 'Next slide' }), { key: 'ArrowRight' });
    expect(visible(SHOWCASE_SLIDES[1].title)).toBeInTheDocument();
  });

  it('opens the row targeted by a deep link', () => {
    const { container } = renderAt(`/about#about-${ABOUT_DEEP.sections[1].id}`);
    expect(container.querySelector<HTMLDetailsElement>(`#about-${ABOUT_DEEP.sections[1].id}`)?.open).toBe(true);
  });
});
