import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EarlyAccessForm } from './EarlyAccessForm';
import { WeekCoverage } from './WeekCoverage';

const setup = () => render(<MemoryRouter><EarlyAccessForm /></MemoryRouter>);
const submit = (email: string) => {
  fireEvent.change(screen.getByLabelText(/work email/i), { target: { value: email } });
  fireEvent.click(screen.getByRole('button', { name: /notify me/i }));
};

afterEach(() => vi.unstubAllGlobals());

describe('WeekCoverage', () => {
  it('recounts open hours when the schedule changes', () => {
    const { container } = render(<WeekCoverage />);
    const openCells = () => container.querySelectorAll('[data-open="true"]').length;
    expect(openCells()).toBe(45);
    fireEvent.click(screen.getByRole('button', { name: 'Six days 8–5' }));
    expect(openCells()).toBe(54);
  });
});

describe('EarlyAccessForm', () => {
  it('does not send an invalid email', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    setup();
    submit('nope');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByText(/valid email/i)).toBeTruthy();
  });

  it('sends the trimmed email and confirms', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', fetchMock);
    setup();
    submit('  a@b.co ');
    await waitFor(() => expect(screen.getByText(/on the list/i)).toBeTruthy());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).email).toBe('a@b.co');
  });

  it('keeps the form and reports a server failure', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500 }));
    setup();
    submit('a@b.co');
    await waitFor(() => expect(screen.getByText(/couldn’t sign you up/i)).toBeTruthy());
    expect(screen.getByLabelText(/work email/i)).toBeTruthy();
  });
});
