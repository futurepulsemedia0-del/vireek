import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { searchTenants } from '@/lib/featureFlagsApi';
import { tenantLabel, type TenantHit } from '@/lib/featureFlags';

interface Props {
  picked: TenantHit | null;
  onPick: (tenant: TenantHit) => void;
  onClear: () => void;
  label?: string;
  required?: boolean;
  error?: string;
  helperText?: string;
}

/** Staff-only account search (staff_search_tenants). Debounced; a newer keystroke cancels the older result. */
export function StaffTenantPicker({ picked, onPick, onClear, label = 'Account', required = false, error, helperText }: Props) {
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<TenantHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');

  useEffect(() => {
    const q = query.trim();
    if (picked || q.length < 2) { setHits([]); setSearching(false); setSearchError(''); return; }
    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const result = await searchTenants(q);
        if (!cancelled) { setHits(result); setSearchError(''); }
      } catch (e) {
        if (!cancelled) setSearchError(e instanceof Error ? e.message : 'Search failed.');
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 300);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [query, picked]);

  if (picked) {
    return (
      <div>
        <p className="mb-1.5 text-sm font-medium text-text-primary">{label}</p>
        <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-bg-primary px-4 py-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-text-primary">{tenantLabel(picked)}</p>
            <p className="truncate text-xs text-text-secondary">{picked.email}{picked.plan ? ` · ${picked.plan}` : ''}</p>
          </div>
          <Button type="button" size="sm" variant="ghost" onClick={() => { setQuery(''); onClear(); }} aria-label="Choose a different account"><X size={16} /></Button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <Input
        label={label}
        required={required}
        placeholder="Company, name or email (2+ characters)"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        autoComplete="off"
        error={error || searchError || undefined}
        helperText={helperText}
      />
      <div aria-live="polite" className="mt-2">
        {searching && <p className="text-xs text-text-secondary">Searching…</p>}
        {!searching && query.trim().length >= 2 && !searchError && hits.length === 0 && <p className="text-xs text-text-secondary">No accounts match “{query.trim()}”.</p>}
        {hits.length > 0 && (
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
            {hits.map((h) => (
              <li key={h.id}>
                <button type="button" onClick={() => { setHits([]); onPick(h); }} className="focus-ring w-full px-4 py-2.5 text-start hover:bg-bg-tertiary">
                  <span className="block truncate text-sm font-medium text-text-primary">{tenantLabel(h)}</span>
                  <span className="block truncate text-xs text-text-secondary">{h.email}{h.plan ? ` · ${h.plan}` : ''}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
