import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import en from '@/locales/en/home.json';
import { STACK_CARDS, StackingShowcase, stackImage } from './StackingShowcase';

vi.mock('@/i18n/homeNamespace', async (load) => {
  const actual = await load<typeof import('@/i18n/homeNamespace')>();
  const i18next = (await import('i18next')).default;
  const resources = (await import('@/locales/en/home.json')).default;
  const inst = i18next.createInstance();
  await inst.init({ lng: 'en', resources: { en: { home: resources } }, ns: ['home'], defaultNS: 'home' });
  const t = inst.getFixedT('en', 'home');
  return { ...actual, useHomeT: () => ({ t, language: 'en' }) };
});

const ui = () => render(<MemoryRouter><StackingShowcase /></MemoryRouter>);

describe('StackingShowcase', () => {
  it('has one text entry per card', () => {
    expect(en.stack.items).toHaveLength(STACK_CARDS.length);
  });

  it('renders the cards in order, each offset below the previous one', () => {
    ui();
    expect(screen.getAllByRole('article')).toHaveLength(STACK_CARDS.length);
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(en.stack.items.map((i) => i.title));
    const cards = screen.getAllByRole('listitem').filter((li) => li.classList.contains('sticky'));
    expect(cards[0].style.top).toContain('0px');
    expect(cards[1].style.top).toContain('28px');
    expect(cards[0].style.marginBottom).toBe(`${(STACK_CARDS.length - 1) * 28}px`);
  });

  it('swaps a missing photo for a placeholder', () => {
    ui();
    const img = screen.getByAltText(en.stack.items[0].alt);
    expect(img.getAttribute('src')).toBe(stackImage('answering'));
    fireEvent.error(img);
    expect(screen.queryByAltText(en.stack.items[0].alt)).toBeNull();
    expect(screen.getByTestId('stack-placeholder')).toBeTruthy();
  });
});
