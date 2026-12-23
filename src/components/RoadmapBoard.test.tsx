import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { RoadmapBoard } from '@/components/RoadmapBoard';
import type { RoadmapItem } from '@/lib/roadmap';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

const item = (id: string, status: RoadmapItem['status'], votes: number): RoadmapItem => ({
  id, status, votes_count: votes, title: `Idea ${id}`, description: 'text', category: 'feature',
  submitted_by: null, admin_note: null, created_at: `2026-01-0${votes}`, updated_at: '2026-01-01',
});
const items = [item('a', 'planned', 1), item('b', 'planned', 5), item('c', 'shipped', 2)];
const onVote = vi.fn();
const show = () => render(<RoadmapBoard items={items} votedIds={new Set(['b'])} votingId={null} onVote={onVote} />);
const titles = (column: string) =>
  within(screen.getByRole('region', { name: column })).queryAllByRole('heading', { level: 3 }).map((h) => h.textContent);

describe('RoadmapBoard', () => {
  it('groups by status and sorts by votes', () => {
    show();
    expect(titles('Planned')).toEqual(['Idea b', 'Idea a']);
    expect(titles('Shipped')).toEqual(['Idea c']);
    expect(titles('In Progress')).toEqual([]);
  });

  it('searches and reports votes', () => {
    show();
    const vote = screen.getByRole('button', { name: /vote for idea b/i });
    expect(vote.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(vote);
    expect(onVote).toHaveBeenCalledWith(items[1]);
    fireEvent.change(screen.getByRole('textbox', { name: 'Search ideas' }), { target: { value: 'idea c' } });
    expect(titles('Planned')).toEqual([]);
  });
});
