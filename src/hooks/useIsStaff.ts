import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

/** Navigation hint only. StaffRoute and RLS remain the security boundary. */
export function useIsStaff(userId: string | undefined): boolean {
  const [staffId, setStaffId] = useState<string | null>(null);
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    void supabase
      .from('profiles')
      .select('is_staff')
      .eq('id', userId)
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled) setStaffId(data?.is_staff ? userId : null);
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);
  return !!userId && staffId === userId;
}
