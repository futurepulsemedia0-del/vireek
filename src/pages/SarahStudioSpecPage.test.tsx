import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';
import '@/i18n';

vi.mock('@/components/DashboardNav', () => ({ DashboardLayout: ({ children }: { children: ReactNode }) => <main>{children}</main> }));
vi.mock('@/components/ThemeSegmentedControl', () => ({ ThemeSegmentedControl: () => null }));
vi.mock('@/contexts/ThemeContext', () => ({ useTheme: () => ({ theme: 'light' }) }));
vi.mock('@/contexts/AccessibilityContext', () => ({ useAccessibility: () => ({ language: 'en', setLanguage: vi.fn() }) }));

import { SarahStudioSpecPage } from './SarahStudioSpecPage';

describe('SarahStudioSpecPage', () => {
  it('renders all nine sections', () => {
    render(<MemoryRouter><SarahStudioSpecPage /></MemoryRouter>);
    for (const name of ['Overview', 'Components', 'Content system', 'Analytics', 'AI trust', 'Motion', 'Performance', 'Decisions (ADR)', 'Checks']) {
      expect(screen.getByRole('heading', { level: 2, name })).toBeTruthy();
    }
  });
});
