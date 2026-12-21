import type { WarRoomData } from './data';
export declare function mountWarRoom(
  root: ShadowRoot,
  data: WarRoomData,
  opts: {
    status: 'ok' | 'loading' | 'error' | 'offline';
    lang: 'fa' | 'en';
    onAction: (id: string) => void;
    onLang: (lang: 'fa' | 'en') => void;
    onTheme: () => void;
    onRetry: () => void;
  },
): void;
