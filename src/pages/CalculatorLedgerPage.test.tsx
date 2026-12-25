// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { CalculatorLedgerPage } from './CalculatorLedgerPage';

const pdf = vi.hoisted(() => ({ downloadRoiCalculatorPdf: vi.fn(), downloadEstimateRoiCalculatorPdf: vi.fn() }));
vi.mock('@/lib/pdf', () => pdf);
vi.mock('@/components/Header', () => ({ Header: () => null }));
vi.mock('@/components/Footer', () => ({ Footer: () => null }));
vi.mock('@/components/CookieConsent', () => ({ CookieConsent: () => null }));
vi.mock('@/components/ui/BackButton', () => ({ BackButton: () => null }));
vi.mock('@/lib/seo', () => ({ useSEO: () => undefined }));

afterEach(cleanup);

const open = (url = '/calculator') =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <CalculatorLedgerPage />
    </MemoryRouter>,
  );
const box = (name: string) => screen.getByRole('textbox', { name }) as HTMLInputElement;
const headline = () => screen.getByRole('status').textContent;

describe('CalculatorLedgerPage', () => {
  it('shows the default annual figure', () => {
    open();
    expect(headline()).toContain('$54,600');
  });

  it('clamps typed values only after typing ends', () => {
    open();
    const job = box('Average job value');
    fireEvent.change(job, { target: { value: '7' } });
    expect(job.value).toBe('7');
    fireEvent.blur(job);
    expect(job.value).toBe('50');
  });

  it('lowers missed calls with total calls', () => {
    open();
    const total = box('Total calls per week');
    fireEvent.change(total, { target: { value: '10' } });
    fireEvent.blur(total);
    fireEvent.change(box('Missed calls per week'), { target: { value: '80' } });
    fireEvent.blur(box('Missed calls per week'));
    expect(box('Missed calls per week').value).toBe('10');
  });

  it('switches tool and hides the PDF for the snapshot', () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Revenue at risk' }));
    expect(headline()).toContain('$15,900');
    expect(screen.queryByRole('button', { name: /PDF/ })).toBeNull();
  });

  it('opens a shared link and sends the same figures to the PDF', () => {
    open('/calculator?tool=estimates&monthlyEstimates=100');
    fireEvent.click(screen.getByRole('button', { name: /PDF/ }));
    expect(pdf.downloadEstimateRoiCalculatorPdf).toHaveBeenCalledWith(
      expect.objectContaining({ monthlyEstimates: 100 }),
      expect.objectContaining({ recoveredJobsPerMonth: 11 }),
    );
  });
});
