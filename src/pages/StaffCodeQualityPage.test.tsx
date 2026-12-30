import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { StaffCodeQualityPage } from './StaffCodeQualityPage';

describe('StaffCodeQualityPage', () => {
  it('switches area and lists all 18 gates', () => {
    render(<StaffCodeQualityPage />);
    const tab = screen.getByRole('button', { name: 'Accessibility' });
    fireEvent.click(tab);
    expect(tab.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Images without alt')).toBeTruthy();
    expect(screen.getAllByText(/^G\d+ /)).toHaveLength(18);
  });
});
