import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { LOGO_ASSETS, SECTIONS } from '@/components/brand/guide/content';
import { channelsToHex, pngSize } from '@/components/brand/guide/files';
import { BrandPage } from './BrandPage';

vi.mock('@/lib/seo', () => ({ useSEO: () => {} }));
vi.mock('@/components/Header', () => ({ Header: () => null }));
vi.mock('@/components/Footer', () => ({ Footer: () => null }));
vi.mock('@/components/CookieConsent', () => ({ CookieConsent: () => null }));
vi.mock('@/components/brand/VireekMark', () => ({ VireekMark: () => null }));

describe('brand page', () => {
  it('only offers logo files that exist in public/', () => {
    for (const { file } of LOGO_ASSETS) expect(existsSync(resolve(process.cwd(), `public${file}`)), file).toBe(true);
  });

  it('has one h1, a target for every nav link and an SVG download per logo', () => {
    const { container } = render(
      <MemoryRouter>
        <BrandPage />
      </MemoryRouter>,
    );
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    for (const { id } of SECTIONS) expect(container.querySelector(`section#${id}`)).not.toBeNull();
    expect(screen.getAllByRole('link', { name: /as SVG$/ })).toHaveLength(LOGO_ASSETS.length);
  });

  it('keeps the artwork ratio in PNG exports', () => {
    expect(pngSize(560, 120, 2048)).toEqual({ width: 2048, height: 439 });
  });

  it('converts token channels and rejects anything else', () => {
    expect(channelsToHex(' 250 249 245 ')).toBe('#FAF9F5');
    expect(channelsToHex('#fff')).toBeNull();
    expect(channelsToHex('1 2 999')).toBeNull();
  });
});
