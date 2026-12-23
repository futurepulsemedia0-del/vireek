import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MenuModulesDialog } from './MenuModulesDialog';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ i18n: { language: 'en' } }) }));

const props = () => ({
  open: true,
  selected: [] as const,
  available: new Set(['/dashboard/reports']),
  onToggle: vi.fn(),
  onShowEverything: vi.fn(),
  onClose: vi.fn(),
});

describe('MenuModulesDialog', () => {
  it('offers only modules the person can open, and toggles them', () => {
    const p = props();
    render(<MenuModulesDialog {...p} />);
    expect(screen.getAllByRole('switch')).toHaveLength(1);
    fireEvent.click(screen.getByRole('switch'));
    expect(p.onToggle).toHaveBeenCalledWith('reports');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(p.onClose).toHaveBeenCalled();
  });
  it('renders nothing while closed', () => {
    render(<MenuModulesDialog {...props()} open={false} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
