import type { WarRoomData } from './data';
export declare function mountWarRoom(
  root: ShadowRoot,
  data: WarRoomData,
  opts: {
    status: 'ok' | 'loading' | 'error' | 'offline' | 'stale' | 'timeout';
    lang: 'fa' | 'en';
    onAction: (id: string) => void;
    onTest: (id: string, status: 'confirmed' | 'rolled_back') => void;
    onLang: (lang: 'fa' | 'en') => void;
    onTheme: () => void;
    onRetry: () => void;
  },
): void;
