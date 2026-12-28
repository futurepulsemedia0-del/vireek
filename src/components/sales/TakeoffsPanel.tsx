import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { listTakeoffs, type TakeoffProject } from '@/lib/takeoff';

export function TakeoffsPanel() {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<TakeoffProject[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let live = true;
    setError(null);
    listTakeoffs()
      .then((data) => live && setRows(data))
      .catch(() => live && setError('Could not load your takeoffs.'));
    return () => {
      live = false;
    };
  }, [open]);

  return (
    <section className="rounded-xl border border-border bg-bg-primary p-4 text-sm">
      <button type="button" aria-expanded={open} className="focus-ring rounded-xl border border-border px-3 py-1.5" onClick={() => setOpen(!open)}>
        Takeoffs
      </button>
      {open && error && <p role="alert" className="mt-3">{error}</p>}
      {open && !error && !rows && <p role="status" className="mt-3">Loading…</p>}
      {open && !error && rows && (
        <div className="mt-3">
          {!rows.length && <p>No takeoffs yet.</p>}
          <ul className="max-h-80 overflow-auto">
            {rows.slice(0, 20).map((r) => (
              <li key={r.id} className="border-t border-border">
                <Link to={`/dashboard/takeoff/${r.id}`} className="focus-ring flex flex-wrap justify-between gap-2 py-2">
                  <span>{r.name} · {r.customer_name}</span>
                  <span className="text-text-secondary">
                    {r.status.replace(/_/g, ' ')}
                    {r.plan_quality && ` · plan ${r.plan_quality}`}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <Link to="/dashboard/takeoff" className="mt-2 inline-block underline">All takeoffs</Link>
        </div>
      )}
    </section>
  );
}
