import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('@/lib/a11y/focusTrap', () => ({ useFocusTrap: () => ({ current: null }), useEscapeToClose: vi.fn() }));

import { ReportButton, ReportContentDialog } from './ReportContentDialog';

describe('ReportContentDialog', () => {
  it('renders nothing when closed', () => {
    const { container } = render(<ReportContentDialog open={false} subject="this reply" onSubmit={vi.fn()} onClose={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('is an accessible modal dialog with a labelled radio group', () => {
    render(<ReportContentDialog open subject="this reply" onSubmit={vi.fn()} onClose={vi.fn()} />);
    const dialog = screen.getByRole('dialog', { name: /report this reply/i });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getAllByRole('radio')).toHaveLength(5);
    expect(screen.getByLabelText(/details/i)).toBeInTheDocument();
  });

  it('blocks sending without a reason (no onSubmit call)', () => {
    const onSubmit = vi.fn();
    render(<ReportContentDialog open subject="this reply" onSubmit={onSubmit} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /send report/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/choose a reason/i);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('requires a few words when the reason is "Something else"', () => {
    const onSubmit = vi.fn();
    render(<ReportContentDialog open subject="this question" onSubmit={onSubmit} onClose={vi.fn()} />);
    fireEvent.click(screen.getByLabelText(/something else/i));
    fireEvent.click(screen.getByRole('button', { name: /send report/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/a little about/i);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('submits reason and trimmed details', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<ReportContentDialog open subject="this reply" onSubmit={onSubmit} onClose={vi.fn()} />);
    fireEvent.click(screen.getByLabelText(/spam or advertising/i));
    fireEvent.change(screen.getByLabelText(/details/i), { target: { value: '  link to a casino  ' } });
    fireEvent.click(screen.getByRole('button', { name: /send report/i }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith('spam', 'link to a casino'));
  });

  it('shows an error and re-enables the button when sending fails', async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error('boom'));
    render(<ReportContentDialog open subject="this reply" onSubmit={onSubmit} onClose={vi.fn()} />);
    fireEvent.click(screen.getByLabelText(/off topic/i));
    fireEvent.click(screen.getByRole('button', { name: /send report/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not send/i);
    expect(screen.getByRole('button', { name: /send report/i })).toBeEnabled();
  });

  it('Cancel closes without sending', () => {
    const onClose = vi.fn();
    const onSubmit = vi.fn();
    render(<ReportContentDialog open subject="this reply" onSubmit={onSubmit} onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: /^cancel$/i }));
    expect(onClose).toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe('ReportButton', () => {
  it('has an accessible name and fires onClick', () => {
    const onClick = vi.fn();
    render(<ReportButton label="Report this reply" onClick={onClick} />);
    fireEvent.click(screen.getByRole('button', { name: 'Report this reply' }));
    expect(onClick).toHaveBeenCalled();
  });
});
