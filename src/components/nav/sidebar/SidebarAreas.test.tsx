import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, renderHook, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Phone } from 'lucide-react';
import '@/i18n';
import { SidebarAreas, type SidebarArea } from './SidebarAreas';
import { useSidebarCollapsed } from '@/hooks/useSidebarCollapsed';

const area = (id: string, current = false): SidebarArea => ({
  id, title: id, icon: Phone, home: `/${id}`, current,
  pages: [{ href: `/${id}/a`, name: `${id} A`, active: current }, { href: `/${id}/b`, name: `${id} B`, active: false }],
});
const draw = (rail = false) =>
  render(<MemoryRouter><SidebarAreas areas={[area('Calls', true), area('Money')]} rail={rail} onNavigate={() => {}} /></MemoryRouter>);

afterEach(() => { cleanup(); localStorage.clear(); });

describe('SidebarAreas', () => {
  it('opens only the current area, then only the one asked for', () => {
    draw();
    expect(screen.queryByText('Calls A')).not.toBeNull();
    expect(screen.queryByText('Money A')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show Money pages' }));
    expect(screen.queryByText('Money A')).not.toBeNull();
    expect(screen.queryByText('Calls A')).toBeNull();
  });
  it('keeps every area named in the icon rail', () => {
    draw(true);
    expect(screen.getByRole('link', { name: 'Money' })).not.toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('useSidebarCollapsed', () => {
  it('toggles with "[", publishes the width and remembers it', () => {
    const { result } = renderHook(() => useSidebarCollapsed());
    act(() => { fireEvent.keyDown(window, { key: '[' }); });
    expect(result.current.collapsed).toBe(true);
    expect(document.documentElement.style.getPropertyValue('--vk-sidebar-w')).toBe('4.5rem');
    expect(localStorage.getItem('vk.sidebar.collapsed')).toBe('1');
  });
});
