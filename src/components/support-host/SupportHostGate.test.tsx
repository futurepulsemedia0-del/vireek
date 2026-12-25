import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { parseEnabledHosts } from '@/lib/hosts';
import { SupportHostGate } from './SupportHostGate';

const show = (hostname: string, path: string, go = vi.fn(), enabled = 'support') => {
  render(
    <MemoryRouter initialEntries={[path]}>
      <SupportHostGate hostname={hostname} enabled={parseEnabledHosts(enabled)} go={go}>
        <p>main app</p>
      </SupportHostGate>
    </MemoryRouter>,
  );
  return go;
};

describe('SupportHostGate', () => {
  it('is transparent when switched off', () => {
    const go = show('support.vireek.com', '/help', vi.fn(), '');
    expect(screen.getByText('main app')).toBeTruthy();
    expect(go).not.toHaveBeenCalled();
  });
  it('sends apex help links to the support host', async () => {
    const go = show('vireek.com', '/help/x');
    await waitFor(() => expect(go).toHaveBeenCalledWith('https://support.vireek.com/x'));
    expect(screen.queryByText('main app')).toBeNull();
  });
});
