import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';
import { INDUSTRIES } from '@/lib/industries';
import { CITIES, locationPath, type City } from '@/lib/locations';
import { MONTHS, monthsToPeak, peakMonths, seasonStatus } from '@/lib/locationSeason';

export function SeasonBar({ season, month = new Date().getMonth() }: { season: string; month?: number }) {
  const peak = peakMonths(season);
  return (
    <span role="img" aria-label={`Peak season: ${season}`} className="grid w-full grid-cols-12 gap-0.5">
      {MONTHS.map((m, i) => (
        <span key={m} aria-hidden="true" className="text-center text-[0.65rem] text-text-secondary">
          <span className={`block h-5 rounded-sm ${peak[i] ? 'bg-accent' : 'bg-bg-tertiary'} ${i === month ? 'ring-2 ring-text-primary' : ''}`} />
          {m[0]}
        </span>
      ))}
    </span>
  );
}

const matches = (c: City, q: string) =>
  [c.name, c.state, c.stateCode, ...c.suburbs].some((v) => v.toLowerCase().startsWith(q));

export function SeasonBoard({ month = new Date().getMonth() }: { month?: number }) {
  const [query, setQuery] = useState('');
  const [trade, setTrade] = useState('');
  const [busyFirst, setBusyFirst] = useState(false);
  const q = query.trim().toLowerCase();
  const industry = INDUSTRIES.find((i) => i.slug === trade);
  const rows = CITIES.filter((c) => !q || matches(c, q)).sort((a, b) =>
    busyFirst
      ? (monthsToPeak(a.peakSeason, month) ?? 12) - (monthsToPeak(b.peakSeason, month) ?? 12) || a.name.localeCompare(b.name)
      : a.name.localeCompare(b.name),
  );
  const field = 'focus-ring min-h-12 rounded-xl border border-border bg-bg-secondary px-4 text-text-primary';

  return (
    <div className="mx-auto max-w-5xl">
      <h2 className="font-display text-3xl text-text-primary">When does your city get busy?</h2>
      <p className="mt-2 text-text-secondary">Coloured months are peak season. The outlined one is this month.</p>
      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <label className={`${field} flex flex-1 items-center gap-2`}>
          <Search aria-hidden className="h-4 w-4 shrink-0 text-accent" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search city, state or suburb" placeholder="City, state or suburb" className="w-full bg-transparent focus:outline-none" />
        </label>
        <select value={trade} onChange={(e) => setTrade(e.target.value)} aria-label="Trade" className={field}>
          <option value="">All trades</option>
          {INDUSTRIES.map((i) => <option key={i.slug} value={i.slug}>{i.name}</option>)}
        </select>
        <button type="button" aria-pressed={busyFirst} onClick={() => setBusyFirst((v) => !v)} className={`${field} aria-pressed:border-accent aria-pressed:text-accent`}>
          Busy soonest
        </button>
      </div>
      <p role="status" className="mt-4 text-sm text-text-secondary">{rows.length} of {CITIES.length} cities</p>
      {rows.length === 0 && (
        <p className="mt-3 text-text-primary">
          No city matches yet. Vireek answers calls beyond this list, so <Link to="/contact" className="font-semibold text-accent underline">ask us about yours</Link>.
        </p>
      )}
      <ul aria-label="Cities" className="mt-3 border-t border-border">
        {rows.map((c) => (
          <li key={c.slug} className="border-b border-border">
            <Link to={locationPath(c, industry)} className="focus-ring grid gap-3 py-4 hover:bg-bg-secondary sm:grid-cols-[1fr_18rem] sm:items-center sm:px-3">
              <span>
                <span className="block font-semibold text-text-primary">
                  {industry ? `${industry.name} in ` : ''}{c.name}, {c.stateCode}
                </span>
                <span className="block text-sm text-text-secondary">{seasonStatus(c.peakSeason, month)}</span>
              </span>
              <SeasonBar season={c.peakSeason} month={month} />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
