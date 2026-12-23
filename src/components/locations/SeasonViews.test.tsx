import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { SeasonBoard } from '@/components/locations/SeasonViews';
import { CITIES } from '@/lib/locations';
import { monthsToPeak, peakMonths, seasonStatus } from '@/lib/locationSeason';

const links = () => within(screen.getByRole('list', { name: 'Cities' })).queryAllByRole('link');
const show = () => render(<MemoryRouter><SeasonBoard month={11} /></MemoryRouter>);
const search = (value: string) => fireEvent.change(screen.getByRole('textbox'), { target: { value } });

describe('location seasons', () => {
  it('parses every city, including ranges that wrap the new year', () => {
    for (const c of CITIES) expect(peakMonths(c.peakSeason)).toContain(true);
    expect(monthsToPeak('November through March', 0)).toBe(0);
    expect(seasonStatus('May through September', 3)).toBe('Peak starts next month');
    expect(monthsToPeak('all year', 3)).toBeNull();
  });

  it('keeps a crawlable link to every city', () => {
    show();
    expect(links()).toHaveLength(CITIES.length);
  });

  it('finds a city by suburb and links straight to the chosen trade', () => {
    show();
    search('scotts');
    fireEvent.change(screen.getByRole('combobox', { name: 'Trade' }), { target: { value: 'hvac' } });
    expect(links()).toHaveLength(1);
    expect(links()[0].getAttribute('href')).toBe('/locations/phoenix/hvac');
  });

  it('offers contact when nothing matches', () => {
    show();
    search('zzzz');
    expect(links()).toHaveLength(0);
    expect(screen.getByRole('link', { name: /ask us/i })).toBeTruthy();
  });
});
