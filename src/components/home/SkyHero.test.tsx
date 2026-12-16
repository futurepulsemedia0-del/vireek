import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SkyHero } from './SkyHero';

describe('SkyHero', () => {
  it('renders without WebGL, toggles pause and unmounts cleanly', () => {
    const { unmount } = render(<SkyHero />);
    fireEvent.click(screen.getByRole('button', { name: 'Pause example call' }));
    expect(screen.getByRole('button', { name: 'Play example call' })).toBeInTheDocument();
    expect(() => unmount()).not.toThrow();
  });
});
