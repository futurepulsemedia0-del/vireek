import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { ThemeWaveToggle } from '@/components/ThemeWaveToggle';
import { SiteHeader } from '@/components/header/SiteHeader';
import { isOnPortalHost } from '@/lib/portalHost';

/** portal.vireek.com is white-label: language and theme controls only, no marketing navigation. */
export function Header() {
  if (!isOnPortalHost()) return <SiteHeader />;
  return (
    <header className="flex items-center justify-end gap-2 px-4 py-2">
      <LanguageSwitcher />
      <ThemeWaveToggle />
    </header>
  );
}
