import { useState } from 'react';
import { ChevronUp, Search } from 'lucide-react';
import { ROADMAP_CATEGORY_META, ROADMAP_STATUS_META, type RoadmapItem } from '@/lib/roadmap';

const COLUMNS = ['under_review', 'planned', 'in_progress', 'shipped'] as const;

interface Props {
  items: RoadmapItem[];
  votedIds: Set<string>;
  votingId: string | null;
  onVote: (item: RoadmapItem) => void;
}

export function RoadmapBoard({ items, votedIds, votingId, onVote }: Props) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [newest, setNewest] = useState(false);
  const q = query.trim().toLowerCase();
  const shown = items
    .filter((i) => (!category || i.category === category) && (!q || `${i.title} ${i.description}`.toLowerCase().includes(q)))
    .sort((a, b) => (newest ? b.created_at.localeCompare(a.created_at) : b.votes_count - a.votes_count));
  const field = 'focus-ring min-h-12 rounded-xl border border-border bg-bg-secondary px-4 text-text-primary';

  return (
    <div className="mx-auto max-w-7xl">
      <div className="flex flex-col gap-3 sm:flex-row">
        <label className={`${field} flex flex-1 items-center gap-2`}>
          <Search aria-hidden className="h-4 w-4 shrink-0 text-accent" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search ideas" placeholder="Search ideas" className="w-full bg-transparent focus:outline-none" />
        </label>
        <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category" className={field}>
          <option value="">All categories</option>
          {Object.entries(ROADMAP_CATEGORY_META).map(([value, meta]) => <option key={value} value={value}>{meta.label}</option>)}
        </select>
        <select value={newest ? 'new' : 'top'} onChange={(e) => setNewest(e.target.value === 'new')} aria-label="Sort" className={field}>
          <option value="top">Most votes</option>
          <option value="new">Newest</option>
        </select>
      </div>

      <div className="mt-10 grid gap-8 md:grid-cols-2 xl:grid-cols-4">
        {COLUMNS.map((status) => {
          const list = shown.filter((i) => i.status === status);
          const { label } = ROADMAP_STATUS_META[status];
          return (
            <section key={status} aria-label={label}>
              <h2 className="flex items-baseline justify-between border-b-2 border-text-primary pb-3 font-display text-2xl text-text-primary">
                {label}
                <span className="font-sans text-sm text-text-secondary">{list.length}</span>
              </h2>
              {list.length === 0 && <p className="py-6 text-sm text-text-secondary">{q || category ? 'No matches here.' : 'Nothing here yet.'}</p>}
              <ul className="mt-3 space-y-3">
                {list.map((item) => {
                  const voted = votedIds.has(item.id);
                  return (
                    <li key={item.id} className="rounded-2xl border border-border bg-bg-secondary p-4">
                      <h3 className="break-words font-semibold text-text-primary">{item.title}</h3>
                      <p className="mt-1.5 break-words text-sm leading-6 text-text-secondary">{item.description}</p>
                      <div className="mt-4 flex items-center justify-between gap-2">
                        <span className="text-xs text-text-secondary">{ROADMAP_CATEGORY_META[item.category].label}</span>
                        <button
                          type="button"
                          onClick={() => onVote(item)}
                          disabled={votingId === item.id}
                          aria-pressed={voted}
                          aria-label={`Vote for ${item.title}, ${item.votes_count} votes`}
                          className="focus-ring flex min-h-11 items-center gap-1 rounded-xl border border-border px-3 text-sm font-bold text-text-primary hover:border-accent disabled:opacity-50 aria-pressed:border-accent aria-pressed:bg-accent/10 aria-pressed:text-accent"
                        >
                          <ChevronUp aria-hidden className="h-4 w-4" />
                          {item.votes_count}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
