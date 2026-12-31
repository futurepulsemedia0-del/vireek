import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { STUDIO_NS } from './i18n';

/** Entry point shown to staff only. Cosmetic: the route itself is protected by <StaffRoute>. */
export function StaffStudioLink() {
  const { user } = useAuth();
  const { t } = useTranslation(STUDIO_NS);
  const [staffId, setStaffId] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    void supabase.from('profiles').select('is_staff').eq('id', user.id).maybeSingle().then(({ data }) => {
      if (!cancelled && data?.is_staff) setStaffId(user.id);
    });
    return () => { cancelled = true; };
  }, [user]);

  if (!user || staffId !== user.id) return null;
  return (
    <Link to="/dashboard/sarah/studio" className="focus-ring mb-4 inline-flex min-h-[44px] items-center text-sm font-medium text-cta-text underline">
      {t('open')}
    </Link>
  );
}
