import { ONE_HOST } from '@/lib/hosts';

/** The console serves staff tools without the /staff prefix. */
export const toConsoleAwarePath = (path: string, host: string = window.location.hostname): string =>
  host === ONE_HOST ? path.replace(/^\/staff/, '') : path;
