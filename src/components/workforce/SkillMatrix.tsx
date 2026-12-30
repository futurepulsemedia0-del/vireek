import { useCallback, useEffect, useState } from 'react';
import { Pill, type Tone } from '@/components/hr/HrUi';
import { useWorkforceT } from '@/i18n/workforceNamespace';
import { supabase, type Job, type ReviewRequest, type TeamMember } from '@/lib/supabase';
import { computeSkillGraph, type SkillGraph, type SkillLevel } from '@/lib/technicianSkillGraph';

const TONE: Record<SkillLevel, Tone> = { expert: 'success', proficient: 'accent', developing: 'warning', novice: 'neutral', no_data: 'neutral' };
const ROW_CAP = 1000; // PostgREST default page size
const MAX_COLUMNS = 8;

export function SkillMatrix() {
  const { t } = useWorkforceT();
  const [view, setView] = useState<{ graph: SkillGraph; techs: TeamMember[]; capped: boolean } | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const [techs, jobs, reviews] = await Promise.all([
        supabase.from('team_members').select('*').eq('role', 'technician').eq('invite_status', 'active'),
        supabase.from('jobs').select('*').not('assigned_technician_id', 'is', null).order('created_at', { ascending: false }).limit(ROW_CAP),
        supabase.from('review_requests').select('*').not('rating', 'is', null).order('created_at', { ascending: false }).limit(ROW_CAP),
      ]);
      const error = techs.error ?? jobs.error ?? reviews.error;
      if (error) throw error;
      const members = (techs.data ?? []) as TeamMember[];
      setView({
        techs: members,
        graph: computeSkillGraph((jobs.data ?? []) as Job[], (reviews.data ?? []) as ReviewRequest[], members),
        capped: jobs.data?.length === ROW_CAP,
      });
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const columns = view?.graph.serviceTypes.slice(0, MAX_COLUMNS) ?? [];
  const rows = view ? [...view.graph.nodesByTechnician.entries()].filter(([, n]) => n.length > 0) : [];

  return (
    <section className="space-y-3" aria-labelledby="wf-skills">
      <h2 id="wf-skills" className="text-lg font-semibold text-text-primary">{t('skills.title')}</h2>
      {failed ? (
        <button type="button" onClick={() => void load()} className="focus-ring min-h-[44px] rounded text-sm font-semibold text-accent underline">{t('retry')}</button>
      ) : !view ? (
        <p role="status" className="text-sm text-text-secondary">{t('loading')}</p>
      ) : rows.length === 0 || columns.length === 0 ? (
        <p className="text-sm text-text-secondary">{t('skills.empty')}</p>
      ) : (
        <>
          <div className="focus-ring overflow-x-auto rounded-2xl border border-border" tabIndex={0} role="region" aria-labelledby="wf-skills">
            <table className="w-full min-w-[36rem] text-sm">
              <thead className="bg-bg-tertiary text-text-secondary">
                <tr>
                  <th scope="col" className="px-4 py-3 text-start font-semibold">{t('employee')}</th>
                  {columns.map((c) => <th key={c} scope="col" className="px-4 py-3 text-start font-semibold">{c}</th>)}
                </tr>
              </thead>
              <tbody>
                {rows.map(([id, nodes]) => (
                  <tr key={id} className="border-t border-border">
                    <th scope="row" className="px-4 py-3 text-start font-semibold text-text-primary">{nodes[0].technicianName}</th>
                    {columns.map((c) => {
                      const level = nodes.find((n) => n.serviceType === c)?.level ?? 'no_data';
                      return <td key={c} className="px-4 py-3"><Pill tone={TONE[level]}>{t(`skills.level.${level}`)}</Pill></td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {view.capped && <p className="text-xs text-text-secondary">{t('capped')}</p>}
        </>
      )}
    </section>
  );
}
