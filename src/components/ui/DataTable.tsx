import { type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react';
import { DENSITY_CELL, type Density } from '@/lib/tablePrefs';

/**
 * The one table for the dashboard. Hairline border, no shadow, sticky header (optional), real <th scope="col">,
 * aria-sort, keyboard-activatable rows, tabular numerals, logical (RTL-safe) alignment, shaped loading rows.
 * Density classes come from lib/tablePrefs so saved per-user density keeps working.
 */

export type SortState = { key: string; dir: 'asc' | 'desc' } | null;

type Breakpoint = 'sm' | 'md' | 'lg';
// Whole class strings on purpose: Tailwind only generates classes it can read.
const HIDE_BELOW: Record<Breakpoint, string> = {
  sm: 'hidden sm:table-cell',
  md: 'hidden md:table-cell',
  lg: 'hidden lg:table-cell',
};

export interface DataTableColumn<T> {
  key: string;
  /** Already-translated header content. */
  header: ReactNode;
  cell: (row: T) => ReactNode;
  /** Right-aligned (end), tabular-nums. Use for money, counts, durations. */
  numeric?: boolean;
  /** Monospace: phone numbers, IDs, references. */
  mono?: boolean;
  sortable?: boolean;
  /** Extra classes applied to both <th> and <td> (width, truncation). */
  className?: string;
  /** Hide the column below this breakpoint (keep the primary column visible on phones). */
  hideBelow?: Breakpoint;
}

export interface DataTableProps<T> {
  /** Screen-reader name of the table (rendered as a visually hidden <caption>). Required. */
  caption: string;
  columns: readonly DataTableColumn<T>[];
  rows: readonly T[];
  getRowId: (row: T) => string;
  density?: Density;
  sort?: SortState;
  /** Called with the next state when a sortable header is activated: asc → desc → none. */
  onSortChange?: (next: SortState) => void;
  /** Makes rows keyboard- and pointer-activatable (open drawer / detail). Clicks on inner controls are ignored. */
  onRowActivate?: (row: T) => void;
  /** Optional leading column, e.g. bulk-selection checkboxes. */
  selection?: { header: ReactNode; cell: (row: T) => ReactNode };
  selectedIds?: ReadonlySet<string>;
  loading?: boolean;
  skeletonRows?: number;
  /** Rendered instead of the table when there are no rows and nothing is loading. */
  empty?: ReactNode;
  /** px; below this width the table scrolls horizontally inside its own container. */
  minWidth?: number;
  /** e.g. 'max-h-[70vh]'. Only when set does the header stick (inside this scroll area). */
  maxHeightClass?: string;
  className?: string;
}

const INNER_CONTROL = 'a,button,input,select,textarea,label,summary,[role="button"],[data-no-row-activate]';

function nextSort(current: SortState, key: string): SortState {
  if (!current || current.key !== key) return { key, dir: 'asc' };
  if (current.dir === 'asc') return { key, dir: 'desc' };
  return null;
}

export function DataTable<T>({
  caption,
  columns,
  rows,
  getRowId,
  density = 'comfortable',
  sort = null,
  onSortChange,
  onRowActivate,
  selection,
  selectedIds,
  loading = false,
  skeletonRows = 6,
  empty,
  minWidth = 640,
  maxHeightClass,
  className = '',
}: DataTableProps<T>) {
  const { t } = useTranslation();
  const cell = DENSITY_CELL[density];

  if (!loading && rows.length === 0 && empty) return <>{empty}</>;

  const sticky = maxHeightClass ? 'sticky top-0 z-10' : '';

  const onRowClick = (e: MouseEvent<HTMLTableRowElement>, row: T) => {
    if (!onRowActivate) return;
    const target = e.target as HTMLElement;
    const inner = target.closest(INNER_CONTROL);
    if (inner && inner !== e.currentTarget && e.currentTarget.contains(inner)) return;
    onRowActivate(row);
  };

  const onRowKeyDown = (e: KeyboardEvent<HTMLTableRowElement>, row: T) => {
    if (!onRowActivate || e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onRowActivate(row);
    }
  };

  return (
    <div
      className={`overflow-x-auto rounded-lg border border-border bg-bg-secondary ${maxHeightClass ? `overflow-y-auto ${maxHeightClass}` : ''} ${className}`}
    >
      <table aria-busy={loading || undefined} className="w-full border-collapse text-start text-sm" style={{ minWidth }}>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {selection && (
              <th scope="col" className={`w-10 border-b border-border bg-bg-secondary ${cell} ${sticky}`}>
                {selection.header}
              </th>
            )}
            {columns.map((col) => {
              const active = sort?.key === col.key ? sort.dir : null;
              const ariaSort = col.sortable ? (active === 'asc' ? 'ascending' : active === 'desc' ? 'descending' : 'none') : undefined;
              const SortIcon = active === 'asc' ? ArrowUp : active === 'desc' ? ArrowDown : ChevronsUpDown;
              return (
                <th
                  key={col.key}
                  scope="col"
                  aria-sort={ariaSort}
                  className={`border-b border-border bg-bg-secondary text-xs font-medium text-text-secondary ${cell} ${
                    col.numeric ? 'text-end' : 'text-start'
                  } ${col.hideBelow ? HIDE_BELOW[col.hideBelow] : ''} ${sticky} ${col.className ?? ''}`}
                >
                  {col.sortable && onSortChange ? (
                    <button
                      type="button"
                      onClick={() => onSortChange(nextSort(sort, col.key))}
                      className={`focus-ring -mx-1.5 inline-flex min-h-[24px] items-center gap-1 rounded px-1.5 transition-colors hover:text-text-primary [@media(pointer:coarse)]:min-h-[44px] ${
                        active ? 'text-text-primary' : ''
                      } ${col.numeric ? 'flex-row-reverse' : ''}`}
                    >
                      {col.header}
                      <SortIcon size={12} aria-hidden="true" className={active ? '' : 'opacity-50'} />
                    </button>
                  ) : (
                    col.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {loading
            ? Array.from({ length: skeletonRows }, (_, i) => (
                <tr key={`sk-${i}`} aria-hidden="true" className="border-b border-border last:border-0">
                  {selection && (
                    <td className={cell}>
                      <div className="size-4 rounded-sm bg-bg-tertiary" />
                    </td>
                  )}
                  {columns.map((col, c) => (
                    <td key={col.key} className={`${cell} ${col.hideBelow ? HIDE_BELOW[col.hideBelow] : ''}`}>
                      <div className={`h-3 rounded-sm bg-bg-tertiary ${col.numeric ? 'ms-auto' : ''} ${c === 0 ? 'w-2/3' : 'w-1/2'}`} />
                    </td>
                  ))}
                </tr>
              ))
            : rows.map((row) => {
                const id = getRowId(row);
                const selected = selectedIds?.has(id) ?? false;
                return (
                  <tr
                    key={id}
                    data-selected={selected || undefined}
                    tabIndex={onRowActivate ? 0 : undefined}
                    onClick={onRowActivate ? (e) => onRowClick(e, row) : undefined}
                    onKeyDown={onRowActivate ? (e) => onRowKeyDown(e, row) : undefined}
                    className={`border-b border-border last:border-0 data-[selected=true]:bg-accent/10 ${
                      onRowActivate ? 'focus-ring cursor-pointer hover:bg-bg-tertiary focus-visible:bg-bg-tertiary' : ''
                    }`}
                  >
                    {selection && <td className={`w-10 ${cell}`}>{selection.cell(row)}</td>}
                    {columns.map((col) => (
                      <td
                        key={col.key}
                        className={`${cell} text-text-primary ${col.numeric ? 'text-end tabular-nums' : ''} ${
                          col.mono ? 'font-mono text-[13px]' : ''
                        } ${col.hideBelow ? HIDE_BELOW[col.hideBelow] : ''} ${col.className ?? ''}`}
                      >
                        {col.cell(row)}
                      </td>
                    ))}
                  </tr>
                );
              })}
        </tbody>
      </table>
      {loading && (
        <p role="status" className="sr-only">
          {t('ui.loading', { defaultValue: 'Loading…' })}
        </p>
      )}
    </div>
  );
}
