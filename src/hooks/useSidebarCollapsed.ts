import { useCallback, useEffect, useLayoutEffect, useState } from 'react';

const STORAGE_KEY = 'vk.sidebar.collapsed';
const WIDTH_VAR = '--vk-sidebar-w';

function read(): boolean {
  try { return localStorage.getItem(STORAGE_KEY) === '1'; } catch { return false; }
}

/**
 * Desktop sidebar: full (labels) or rail (icons). Remembered per browser. The width is published as a CSS variable so
 * the page padding and every fixed bar beside the sidebar move with it. Press "[" to toggle.
 */
export function useSidebarCollapsed() {
  const [collapsed, setCollapsed] = useState(read);

  const toggle = useCallback(() => {
    setCollapsed((v) => {
      try { localStorage.setItem(STORAGE_KEY, v ? '0' : '1'); } catch { /* storage blocked: lasts for this visit */ }
      return !v;
    });
  }, []);

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.style.setProperty(WIDTH_VAR, collapsed ? '4.5rem' : '15rem');
    return () => { root.style.removeProperty(WIDTH_VAR); };
  }, [collapsed]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '[' || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      if (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return;
      toggle();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle]);

  return { collapsed, toggle };
}
