import type { HomeRecordData } from './data';
export declare function mountHomeRecord(root: ShadowRoot, data: HomeRecordData, opts: {
  status: 'ok' | 'loading' | 'error' | 'offline'; lang: 'fa' | 'en'; theme: 'auto' | 'light' | 'dark';
  role: 'owner' | 'technician' | 'csr'; signal: AbortSignal;
  onOpen: (customerId: string) => void; onLang: (lang: 'fa' | 'en') => void;
  onTheme: (theme: 'auto' | 'light' | 'dark') => void; onRetry: () => void;
}): void;
