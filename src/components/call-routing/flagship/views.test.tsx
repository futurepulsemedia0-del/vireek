import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

import { createStarterConfig, simulateCall, type RoutingContext } from '@/lib/callRouting';
import { CallTestCard } from './CallTestCard';
import { DayStrip } from './DayStrip';
import { PublishReview } from './PublishReview';
import { RulesTable } from './RulesTable';

const config = createStarterConfig('America/Chicago');
const ctx: RoutingContext = { assistantName: 'Assistant', businessHours: null, holidays: [], members: [] };
const at = { date: '2027-01-04', time: '10:00' };
const input = { at, language: '', departmentId: null, emergency: false, ringOutcome: 'answered' as const };

afterEach(cleanup);

describe('phone flagship views', () => {
  it('shows the destination of a test call', () => {
    render(
      <CallTestCard config={config} ctx={ctx} input={input} result={simulateCall(config, ctx, input)} published={null} publishedResult={null} publishedVersion={0} languageOptions={[]} onChange={() => {}} />,
    );
    expect(screen.getByText('Test a call')).toBeTruthy();
    expect(screen.getByText('Goes to')).toBeTruthy();
  });

  it('moves and toggles rules from the table', () => {
    const onMove = vi.fn();
    const onToggle = vi.fn();
    render(<RulesTable config={config} ctx={ctx} selectedId={null} matchedRuleId={null} issues={[]} onSelect={() => {}} onMove={onMove} onToggle={onToggle} onTarget={() => {}} />);
    const name = config.rules[0].name;
    fireEvent.click(screen.getByLabelText(`Move ${name} down`));
    fireEvent.click(screen.getByLabelText(`Use rule ${name}`));
    expect(onMove).toHaveBeenCalledWith(config.rules[0].id, 1);
    expect(onToggle).toHaveBeenCalledWith(config.rules[0].id);
  });

  it('blocks publishing when there is nothing new or there are errors', () => {
    const props = { config, ctx, publishedVersion: 2, busy: false, onPublish: () => {} };
    const { rerender } = render(<PublishReview {...props} published={config} errorCount={0} />);
    const button = () => screen.getByRole('button', { name: /Publish v3/ }) as HTMLButtonElement;
    expect(button().disabled).toBe(true);
    rerender(<PublishReview {...props} published={null} errorCount={1} />);
    expect(button().disabled).toBe(true);
    rerender(<PublishReview {...props} published={null} errorCount={0} />);
    expect(button().disabled).toBe(false);
  });

  it('says so when business hours are not set', () => {
    render(<MemoryRouter><DayStrip hours={null} at={at} /></MemoryRouter>);
    expect(screen.getByText(/Business hours are not set/)).toBeTruthy();
    expect(screen.queryByRole('img')).toBeNull();
  });
});
