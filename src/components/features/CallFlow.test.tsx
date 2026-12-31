import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CallFlow } from './CallFlow';
import { mountCallFlow } from './callFlowEngine';

vi.mock('./callFlowEngine', () => ({ mountCallFlow: vi.fn() }));

const mount = vi.mocked(mountCallFlow);
const handle = () => ({ setPaused: vi.fn(), destroy: vi.fn() });

afterEach(() => {
  cleanup();
  mount.mockReset();
});

describe('CallFlow', () => {
  it('explains the three stages in text', () => {
    mount.mockReturnValue(null);
    render(<CallFlow />);
    for (const title of ['Calls come in', 'Sarah answers', 'Work gets booked']) {
      expect(screen.getByText(title)).toBeTruthy();
    }
  });

  it('offers no motion control without WebGL', () => {
    mount.mockReturnValue(null);
    render(<CallFlow />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('pauses, resumes and cleans up', () => {
    const live = handle();
    mount.mockReturnValue(live);
    const view = render(<CallFlow />);
    fireEvent.click(screen.getByRole('button', { name: 'Pause animation' }));
    expect(live.setPaused).toHaveBeenLastCalledWith(true);
    fireEvent.click(screen.getByRole('button', { name: 'Play animation' }));
    expect(live.setPaused).toHaveBeenLastCalledWith(false);
    view.unmount();
    expect(live.destroy).toHaveBeenCalledOnce();
  });
});
