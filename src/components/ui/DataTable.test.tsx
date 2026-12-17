import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { DataTable, type DataTableColumn, type SortState } from './DataTable';

vi.mock('react-i18next', async () => (await import('@/test/i18nMock')).reactI18nextMock);

interface Row {
  id: string;
  name: string;
  phone: string;
  total: number;
}

const ROWS: Row[] = [
  { id: 'a', name: 'Ada Plumbing', phone: '+1 555 0100', total: 1200 },
  { id: 'b', name: 'Birch HVAC', phone: '+1 555 0101', total: 340 },
];

const COLUMNS: DataTableColumn<Row>[] = [
  { key: 'name', header: 'Customer', cell: (r) => r.name, sortable: true },
  { key: 'phone', header: 'Phone', cell: (r) => r.phone, mono: true, hideBelow: 'md' },
  { key: 'total', header: 'Total', cell: (r) => String(r.total), numeric: true, sortable: true },
];

const base = { caption: 'Customers', columns: COLUMNS, rows: ROWS, getRowId: (r: Row) => r.id };

describe('DataTable', () => {
  it('exposes a caption and real column headers', () => {
    render(<DataTable {...base} />);
    expect(screen.getByRole('table', { name: 'Customers' })).toBeInTheDocument();
    expect(screen.getAllByRole('columnheader')).toHaveLength(3);
    expect(screen.getByText('Ada Plumbing')).toBeInTheDocument();
  });

  it('marks numeric cells tabular and end-aligned, mono cells monospace', () => {
    render(<DataTable {...base} />);
    expect(screen.getByText('1200').closest('td')).toHaveClass('tabular-nums', 'text-end');
    expect(screen.getByText('+1 555 0100').closest('td')).toHaveClass('font-mono');
  });

  it('reports aria-sort and cycles asc → desc → none', () => {
    const onSortChange = vi.fn();
    const { rerender } = render(<DataTable {...base} sort={null} onSortChange={onSortChange} />);
    const nameTh = screen.getByRole('columnheader', { name: /Customer/ });
    expect(nameTh).toHaveAttribute('aria-sort', 'none');
    expect(screen.getByRole('columnheader', { name: 'Phone' })).not.toHaveAttribute('aria-sort');

    fireEvent.click(within(nameTh).getByRole('button'));
    expect(onSortChange).toHaveBeenLastCalledWith({ key: 'name', dir: 'asc' });

    let sort: SortState = { key: 'name', dir: 'asc' };
    rerender(<DataTable {...base} sort={sort} onSortChange={onSortChange} />);
    expect(screen.getByRole('columnheader', { name: /Customer/ })).toHaveAttribute('aria-sort', 'ascending');
    fireEvent.click(within(screen.getByRole('columnheader', { name: /Customer/ })).getByRole('button'));
    expect(onSortChange).toHaveBeenLastCalledWith({ key: 'name', dir: 'desc' });

    sort = { key: 'name', dir: 'desc' };
    rerender(<DataTable {...base} sort={sort} onSortChange={onSortChange} />);
    expect(screen.getByRole('columnheader', { name: /Customer/ })).toHaveAttribute('aria-sort', 'descending');
    fireEvent.click(within(screen.getByRole('columnheader', { name: /Customer/ })).getByRole('button'));
    expect(onSortChange).toHaveBeenLastCalledWith(null);
  });

  it('activates a row by click and by Enter / Space on the focused row', () => {
    const onRowActivate = vi.fn();
    render(<DataTable {...base} onRowActivate={onRowActivate} />);
    const row = screen.getByText('Ada Plumbing').closest('tr') as HTMLElement;
    expect(row).toHaveAttribute('tabindex', '0');

    fireEvent.click(row);
    expect(onRowActivate).toHaveBeenCalledTimes(1);
    expect(onRowActivate).toHaveBeenLastCalledWith(ROWS[0]);

    fireEvent.keyDown(row, { key: 'Enter' });
    fireEvent.keyDown(row, { key: ' ' });
    expect(onRowActivate).toHaveBeenCalledTimes(3);

    fireEvent.keyDown(row, { key: 'a' });
    expect(onRowActivate).toHaveBeenCalledTimes(3);
  });

  it('does not activate the row when an inner control is used (selection checkbox)', () => {
    const onRowActivate = vi.fn();
    render(
      <DataTable
        {...base}
        onRowActivate={onRowActivate}
        selection={{
          header: <input type="checkbox" aria-label="Select all" />,
          cell: (r) => <input type="checkbox" aria-label={`Select ${r.name}`} />,
        }}
      />,
    );
    fireEvent.click(screen.getByLabelText('Select Ada Plumbing'));
    expect(onRowActivate).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByLabelText('Select Ada Plumbing'), { key: 'Enter' });
    expect(onRowActivate).not.toHaveBeenCalled();
  });

  it('is not focusable or clickable-looking without onRowActivate', () => {
    render(<DataTable {...base} />);
    const row = screen.getByText('Ada Plumbing').closest('tr') as HTMLElement;
    expect(row).not.toHaveAttribute('tabindex');
    expect(row).not.toHaveClass('cursor-pointer');
  });

  it('marks selected rows', () => {
    render(<DataTable {...base} selectedIds={new Set(['b'])} />);
    expect(screen.getByText('Birch HVAC').closest('tr')).toHaveAttribute('data-selected', 'true');
    expect(screen.getByText('Ada Plumbing').closest('tr')).not.toHaveAttribute('data-selected');
  });

  it('renders shaped, hidden-from-AT skeleton rows while loading and announces once', () => {
    render(<DataTable {...base} rows={[]} loading skeletonRows={3} />);
    expect(screen.getByRole('table', { hidden: true })).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByText('Ada Plumbing')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
    expect(document.querySelectorAll('tbody tr[aria-hidden="true"]')).toHaveLength(3);
  });

  it('renders the empty node instead of the table when there are no rows', () => {
    render(<DataTable {...base} rows={[]} empty={<p>No customers yet</p>} />);
    expect(screen.getByText('No customers yet')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('keeps the table (header only) when empty is not provided', () => {
    render(<DataTable {...base} rows={[]} />);
    expect(screen.getByRole('table', { name: 'Customers' })).toBeInTheDocument();
  });

  it('sticks the header only when a max height is given', () => {
    const { rerender } = render(<DataTable {...base} />);
    expect(screen.getAllByRole('columnheader')[0]).not.toHaveClass('sticky');
    rerender(<DataTable {...base} maxHeightClass="max-h-[70vh]" />);
    expect(screen.getAllByRole('columnheader')[0]).toHaveClass('sticky');
  });
});
