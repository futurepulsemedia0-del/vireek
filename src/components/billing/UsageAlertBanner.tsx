import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { TriangleAlert as AlertTriangle, ArrowUpRight, Check, X } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';

export function UsageAlertBanner({ onUpgrade }: { onUpgrade?: () => void }) {
  const { user, profile } = useAuth();
  const [dismissed, setDismissed] = useState(false);
  const [insightId, setInsightId] = useState<string | null>(null);

  const usagePercent = profile
    ? profile.minutes_included > 0
      ? Math.min(100, (profile.minutes_used_this_month / profile.minutes_included) * 100)
      : 0
    : 0;

  const shouldShow = usagePercent >= 80 && !dismissed;

  // Check for existing usage alert insight
  useEffect(() => {
    if (!user || !shouldShow) return;
    (async () => {
      const { data } = await supabase
        .from('ai_insights')
        .select('id')
        .eq('user_id', user.id)
        .eq('is_dismissed', false)
        .ilike('title', '%included minutes%')
        .order('created_at', { ascending: false })
        .limit(1);
      if (data && data.length > 0) {
        setInsightId(data[0].id);
      }
    })();
  }, [user, shouldShow]);

  const handleDismiss = async () => {
    setDismissed(true);
    if (insightId) {
      await supabase.from('ai_insights').update({ is_dismissed: true }).eq('id', insightId);
    }
  };

  if (!shouldShow) return null;

  return (
    <motion.div
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
      className="mb-6 flex items-center gap-4 rounded-xl border border-warning/30 bg-warning-subtle p-4"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-warning-subtle text-warning">
        <AlertTriangle size={20} />
      </span>
      <div className="flex-1">
        <p className="text-sm font-semibold text-text-primary">
          You've used {Math.round(usagePercent)}% of your included minutes this month.
        </p>
        <p className="text-xs text-text-secondary">
          Consider upgrading to avoid overage charges.
        </p>
      </div>
      {onUpgrade && (
        <button
          type="button"
          onClick={onUpgrade}
          className="focus-ring flex shrink-0 items-center gap-1.5 rounded-xl bg-cta px-4 py-2 text-sm font-semibold text-on-cta transition-interactive hover:brightness-110"
        >
          Upgrade Now <ArrowUpRight size={14} />
        </button>
      )}
      <button
        type="button"
        onClick={handleDismiss}
        className="focus-ring flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-text-secondary transition-colors hover:bg-bg-tertiary hover:text-text-primary"
        aria-label="Dismiss"
      >
        <X size={16} />
      </button>
    </motion.div>
  );
}
