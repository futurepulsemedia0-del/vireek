/**
 * Horizontal stacked bars for the win/loss page (won / lost / no decision per bucket).
 * Pure CSS, no chart library. Accessible without colour: every bar carries its counts as text, the legend names the
 * three segments, and the figure has a text alternative. Layout uses logical properties, so it mirrors in RTL.
 */
import { barSentence, type Bar } from '@/lib/winLossCharts';

export interface WinLossBarsLabels {
  won: string;
  lost: string;
  noDecision: string;
  lowSample: string;
  empty: string;
}

interface Props {
  title: string;
  note?: string;
  bars: readonly Bar[];
  labels: WinLossBarsLabels;
}

export function WinLossBars({ title, note, bars, labels }: Props) {
  const words = { won: labels.won, lost: labels.lost, noDecision: labels.noDecision };
  return (
    <figure className="space-y-3">
      <figcaption>
        <h3 className="text-sm font-semibold text-text-primary">{title}</h3>
        {note && <p className="mt-1 text-xs text-text-secondary">{note}</p>}
      </figcaption>

      {bars.length === 0 ? (
        <p className="text-sm text-text-secondary">{labels.empty}</p>
      ) : (
        <>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-secondary" aria-hidden="true">
            <li className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-sm bg-success" />{labels.won}</li>
            <li className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-sm bg-danger" />{labels.lost}</li>
            <li className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-sm bg-text-secondary" />{labels.noDecision}</li>
          </ul>
          <ul className="space-y-2">
            {bars.map((b) => (
              <li key={b.bucket} className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] items-center gap-x-3 gap-y-1 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]">
                <span className="truncate text-sm text-text-primary" title={b.label}>{b.label}</span>
                <div className="flex items-center gap-2">
                  {/* Decorative: the sentence below carries the same numbers as text. */}
                  <div className="flex h-3 min-w-0 flex-1 overflow-hidden rounded-sm bg-border/40" aria-hidden="true">
                    <div className="h-full bg-success" style={{ width: `${b.widthPct.wins}%` }} />
                    <div className="h-full bg-danger" style={{ width: `${b.widthPct.losses}%` }} />
                    <div className="h-full bg-text-secondary" style={{ width: `${b.widthPct.noDecisions}%` }} />
                  </div>
                  <span className="shrink-0 text-xs tabular-nums text-text-secondary" aria-hidden="true">
                    {b.wins}/{b.losses}/{b.noDecisions}
                  </span>
                </div>
                <span className="sr-only">
                  {barSentence(b, words)}
                  {b.lowSample ? `. ${labels.lowSample}` : ''}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </figure>
  );
}
