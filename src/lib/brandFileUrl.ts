// src/lib/brandFileUrl.ts
// Display-time brand link for public storage objects. Never persist the result: rows keep the Supabase URL,
// so switching "files" off needs no data change.
import { toFilesUrl } from '@/lib/filesHost';
import { parseEnabledHosts } from '@/lib/hosts';

export function brandPublicUrl(url: string): string {
  return toFilesUrl(
    url,
    {
      supabaseUrl: import.meta.env.VITE_SUPABASE_URL as string | undefined,
      enabled: parseEnabledHosts(import.meta.env.VITE_ENABLED_HOSTS as string | undefined).has('files'),
      hostname: typeof window === 'undefined' ? '' : window.location.hostname,
    },
    'public',
  );
}
