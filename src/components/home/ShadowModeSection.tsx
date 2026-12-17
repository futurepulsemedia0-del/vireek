import { ArrowRight, Eye, FileText, ShieldCheck } from 'lucide-react';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { TRIAL } from '@/lib/homeContent';
import { trackHomeCta } from '@/lib/homeAnalytics';
import { TONES, container, eyebrow, exampleChip, h2, lead, panel, sectionY, type Tone } from './sectionStyles';

/**
 * "Zero risk" section for Shadow Mode (dashboard: /dashboard/shadow-mode, docs/SHADOW_MODE.md).
 * Every sentence restates what is implemented today:
 *  - 7-day trial (SHADOW_TRIAL_DAYS) in REPLAY mode: Sarah reviews recorded calls and voicemails after the fact.
 *    Live listening is NOT shipped (flag shadow_live_listen is OFF), so this copy never says "live".
 *  - Sarah never speaks, texts, books or dials (DB CHECK: shadow_cards.actions can never be executed).
 *  - The owner confirms consent first (attestation, caller notice, staff notice) before any call is reviewed.
 *  - Owner approves or corrects each card; nothing changes Sarah's knowledge until accepted and applied.
 *  - Day-7 Proof-of-Value report; money figures are labelled "Estimate — not realized revenue".
 *  - All Shadow data can be deleted by the owner.
 * No plan, price or availability claim is made here: no plan gate is wired for Shadow Mode.
 */
const STEPS: ReadonlyArray<{ Icon: typeof Eye; tone: Tone; title: string; body: string }> = [
  {
    Icon: Eye,
    tone: 'info',
    title: 'Sarah only observes',
    body: 'For 7 days she reviews your recorded calls and voicemails. She never speaks to a caller, sends a text, books a job or dials out. Your phones keep working as they do today.',
  },
  {
    Icon: ShieldCheck,
    tone: 'success',
    title: 'You stay in control',
    body: 'You confirm consent and caller notice before any call is reviewed. You approve or correct every card, and nothing changes what Sarah knows until you accept it. You can delete all Shadow data at any time.',
  },
  {
    Icon: FileText,
    tone: 'cta',
    title: 'A proof-of-value report',
    body: 'At day 7 you get a report: missed and after-hours calls, emergencies, and the jobs Sarah would have captured. Money figures are labelled as estimates, not realized revenue.',
  },
];

export function ShadowModeSection() {
  return (
    <section id="shadow-mode" aria-labelledby="shadow-heading" className={`${sectionY} border-t border-border`}>
      <div className={container}>
        <p className={eyebrow}>Shadow Mode</p>
        <h2 id="shadow-heading" className={h2}>Try Sarah with zero risk</h2>
        <p className={lead}>
          Not sure yet? Let Sarah watch for a week before she answers a single call. You see exactly what she would have done,
          next to what actually happened.
        </p>

        <div className="mt-10 grid gap-5 lg:grid-cols-[1.1fr_0.9fr] lg:items-start">
          <ul className="grid gap-4">
            {STEPS.map(({ Icon, tone, title, body }) => (
              <li key={title} className="flex gap-4 rounded-2xl border border-border bg-bg-secondary p-5">
                <span className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${TONES[tone].tile}`}>
                  <Icon size={20} aria-hidden="true" />
                </span>
                <div>
                  <h3 className="font-display text-lg font-semibold text-text-primary">{title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-text-secondary">{body}</p>
                </div>
              </li>
            ))}
          </ul>

          <figure className={`${panel} p-5 sm:p-6`} aria-label="Example Shadow Card">
            <div className="flex items-center justify-between gap-3">
              <figcaption className="text-sm font-semibold text-text-primary">What a Shadow Card shows</figcaption>
              <span className={exampleChip}>Example, not a real call</span>
            </div>
            <dl className="mt-4 divide-y divide-border">
              <div className="py-3">
                <dt className="text-xs font-semibold uppercase tracking-wide text-text-secondary">Caller</dt>
                <dd className="mt-1 text-sm text-text-primary">“There’s water all over the garage floor.” (9:40 PM)</dd>
              </div>
              <div className="py-3">
                <dt className="text-xs font-semibold uppercase tracking-wide text-text-secondary">What Sarah would have done</dt>
                <dd className="mt-1 text-sm text-text-primary">Flag it as an emergency and offer the next available slot.</dd>
              </div>
              <div className="py-3">
                <dt className="text-xs font-semibold uppercase tracking-wide text-text-secondary">What actually happened</dt>
                <dd className="mt-1 text-sm text-text-primary">Went to voicemail.</dd>
              </div>
            </dl>
            <p className="mt-2 text-xs leading-relaxed text-text-secondary">
              Shadow Mode reviews recorded calls and voicemails; live listening is not available. Consent rules vary by state, and this is not legal advice.
            </p>
          </figure>
        </div>

        <div className="mt-8 flex flex-col items-start gap-2">
          <ButtonLink to="/signup" size="lg" onClick={() => trackHomeCta('shadow_primary')}>
            Start free trial
            <ArrowRight size={18} aria-hidden="true" className="rtl:-scale-x-100" />
          </ButtonLink>
          <p className="text-sm text-text-secondary">{TRIAL.short}</p>
        </div>
      </div>
    </section>
  );
}
