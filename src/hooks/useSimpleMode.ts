import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useFeatureFlags } from '@/hooks/useFeatureFlag';
import { MENU_PREFS_EVENT, loadMenuPrefs, saveMenuPrefs, toggleModuleIn, type MenuPrefs, type ModuleId } from '@/lib/navModules';
import { isSimpleModeActive } from '@/lib/simpleMode';
import { audienceFor } from '@/lib/surface/surface';

/**
 * The focused menu and the person's optional modules. The sidebar, the area tabs and the home page each mount this
 * hook, so every change is broadcast (same tab) and picked up from `storage` (other tabs).
 */
export function useSimpleMode() {
  const { user, profile, isOwner, permissions } = useAuth();
  const { isEnabled } = useFeatureFlags();
  const userId = user?.id;
  const [prefs, setPrefs] = useState<MenuPrefs>(() => loadMenuPrefs(userId));

  useEffect(() => {
    const sync = () => setPrefs(loadMenuPrefs(userId));
    sync();
    window.addEventListener(MENU_PREFS_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(MENU_PREFS_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, [userId]);

  const commit = useCallback(
    (next: MenuPrefs) => {
      saveMenuPrefs(userId, next);
      setPrefs(next);
      window.dispatchEvent(new Event(MENU_PREFS_EVENT));
    },
    [userId],
  );

  const setShowEverything = useCallback(
    (v: boolean) => commit({ ...loadMenuPrefs(userId), choice: v ? 'full' : 'focused' }),
    [userId, commit],
  );
  const toggleModule = useCallback((id: ModuleId) => commit(toggleModuleIn(loadMenuPrefs(userId), id)), [userId, commit]);

  const fullNavigationFlag = isEnabled('full_navigation');
  const isTechnician = audienceFor(isOwner, Boolean(permissions.can_view_all_jobs)) === 'technician';
  const eligible = !isTechnician && !fullNavigationFlag;
  const active = isSimpleModeActive({ isTechnician, createdAt: profile?.created_at, fullNavigationFlag, choice: prefs.choice });

  return { active, eligible, showEverything: !active, setShowEverything, modules: prefs.modules, toggleModule };
}
