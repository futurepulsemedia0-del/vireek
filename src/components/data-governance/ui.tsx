import { useCallback, useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { useDataGovernanceT } from '@/i18n/dataGovernanceNamespace';

export const inputClass = 'focus-ring min-h-touch w-full rounded-lg border border-border bg-bg-primary px-3 text-sm text-text-primary';

export function Card({ title, action, children, className = '' }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-border bg-bg-secondary p-4 shadow-card dark:shadow-card-dark ${className}`}>
      {(title || action) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-text-primary">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

const TONES = {
  ok: 'bg-success-subtle text-success',
  warn: 'bg-warning-subtle text-warning',
  danger: 'bg-danger/10 text-danger',
  neutral: 'bg-bg-tertiary text-text-secondary',
} as const;
export type Tone = keyof typeof TONES;

export function Chip({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${TONES[tone]}`}>{children}</span>;
}

type Variant = 'primary' | 'secondary' | 'danger';
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent text-on-accent border-transparent',
  secondary: 'bg-bg-secondary text-text-primary border-border',
  danger: 'bg-bg-secondary text-danger border-danger',
};

export function Btn({ variant = 'secondary', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type="button"
      {...props}
      className={`focus-ring min-h-touch rounded-lg border px-4 text-sm font-medium transition-opacity duration-fast hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-50 ${VARIANTS[variant]} ${className}`}
    />
  );
}

/** In-page two-step confirmation. Disarms itself when focus leaves the button. */
export function ConfirmBtn({ label, confirmLabel, onConfirm, variant = 'danger', disabled }: { label: string; confirmLabel: string; onConfirm: () => void; variant?: Variant; disabled?: boolean }) {
  const [armed, setArmed] = useState(false);
  return (
    <Btn
      variant={armed ? 'danger' : variant}
      disabled={disabled}
      onBlur={() => setArmed(false)}
      onClick={() => {
        setArmed(!armed);
        if (armed) onConfirm();
      }}
    >
      {armed ? confirmLabel : label}
    </Btn>
  );
}

export function Table({ caption, head, children }: { caption: string; head: string[]; children: ReactNode }) {
  return (
    <div className="max-w-full overflow-x-auto">
      <table className="w-full border-collapse text-sm text-text-primary [&_td]:border-t [&_td]:border-border [&_td]:px-3 [&_td]:py-2.5 [&_td]:align-top">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className="bg-bg-tertiary px-3 py-2 text-start text-xs font-medium">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

/** Loads data once per key change; stale responses are ignored. */
export function useLoad<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState(false);
  const run = useRef(0);
  const reload = useCallback(async () => {
    const id = ++run.current;
    setError(false);
    try {
      const value = await load();
      if (id === run.current) setData(() => value);
    } catch {
      if (id === run.current) setError(true);
    }
  }, [load]);
  useEffect(() => {
    void reload();
    return () => {
      run.current += 1;
    };
  }, [reload]);
  return { data, error, reload };
}

export function Loadable<T>({ state, children }: { state: { data: T | null; error: boolean; reload: () => void }; children: (data: T) => ReactNode }) {
  const t = useDataGovernanceT();
  if (state.error) {
    return (
      <Card>
        <p role="alert" className="mb-3 text-sm text-text-secondary">{t('state.error')}</p>
        <Btn variant="primary" onClick={state.reload}>{t('state.retry')}</Btn>
      </Card>
    );
  }
  if (state.data === null) {
    return (
      <Card>
        <div role="status" aria-label={t('state.loading')} className="space-y-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-11 animate-pulse rounded-lg bg-bg-tertiary motion-reduce:animate-none" />
          ))}
        </div>
      </Card>
    );
  }
  return <>{children(state.data)}</>;
}
