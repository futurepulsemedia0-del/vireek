import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { searchAcademy } from '@/lib/academyHome';

export function AcademySearch() {
  const [query, setQuery] = useState('');
  const navigate = useNavigate();
  const hits = searchAcademy(query);
  const open = query.trim().length > 2;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (hits[0]) navigate({ search: hits[0].search });
  };

  return (
    <div className="relative mx-auto mt-8 max-w-xl text-start">
      <form role="search" onSubmit={submit} className="flex items-center gap-2 rounded-surface border border-border-strong bg-bg-secondary p-2 shadow-card">
        <Search aria-hidden="true" className="ms-2 icon-sm shrink-0 text-text-muted" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && setQuery('')}
          aria-label="Search lessons and courses"
          placeholder="How do I forward my number?"
          className="focus-ring min-h-11 min-w-0 flex-1 rounded bg-transparent px-2 text-base text-text-primary placeholder:text-text-placeholder"
        />
        <Button type="submit">Search</Button>
      </form>
      <p role="status" className="sr-only">{open ? `${hits.length} results` : ''}</p>
      {open && (
        <ul className="absolute inset-x-0 top-full z-20 mt-2 rounded-surface border border-border bg-bg-secondary p-2 shadow-elevation-3">
          {hits.map((hit) => (
            <li key={hit.id}>
              <Link to={{ search: hit.search }} className="focus-ring block rounded px-3 py-2 !no-underline hover:bg-bg-tertiary">
                <span className="block text-base text-text-primary">{hit.title}</span>
                <span className="block text-xs text-text-muted">{hit.kind}, {hit.minutes} min</span>
              </Link>
            </li>
          ))}
          {hits.length === 0 && <li className="px-3 py-2 text-sm text-text-secondary">No match. Try “dispatch” or “price”.</li>}
        </ul>
      )}
    </div>
  );
}
