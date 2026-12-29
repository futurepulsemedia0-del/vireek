// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CallPathSection } from './CallPathSection';

afterEach(cleanup);

describe('CallPathSection', () => {
  it('reports no problem when every step is operational', () => {
    render(<CallPathSection systems={[{ id: 'voice-ai', status: 'operational' }]} />);
    expect(screen.getByText('No problem is reported on any step.')).toBeTruthy();
  });
  it('names the affected step', () => {
    render(<CallPathSection systems={[{ id: 'notifications', status: 'degraded' }]} />);
    expect(screen.getByText('Affected right now: you get a message.')).toBeTruthy();
    expect(screen.getByText('Degraded')).toBeTruthy();
  });
});
