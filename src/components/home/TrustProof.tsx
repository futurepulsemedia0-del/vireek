import { ArrowRight, Minus, ScrollText, ShieldCheck } from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { useHomeT } from '@/i18n/homeNamespace';
import { trackHomeCta } from '@/lib/homeAnalytics';
import { resolveTrustClaim, type ResolvedTrustClaim } from '@/lib/trust/claimGate';
import type { ClaimStatus } from '@/lib/trust/claims';
import { container, eyebrow, h2, lead, panel, sectionY, textLink } from './sectionStyles';

/**
 * Trust & security section. Every statement is read from the public claims register (src/lib/trust/claims.ts)
 * through the same evidence gate the Trust Center uses (claimGate.resolveTrustClaim), so the homepage can never
 * say more than the register allows:
 *  - a claim is shown as committed only while it is verified, has evidence and is within its review window;
 *  - everything else shows the register's own "in progress / planned / not held" wording;
 *  - certifications we do not hold are stated plainly. No testimonials, counts or uptime figures appear here.
 */

interface Row {
  id: string;
  topic: string;
  href?: string;
}

const COMMITTED: Row[] = [
  { id: 'sla.uptime-commitment', topic: 'Uptime commitment', href: '/sla' }, // claim-ok: label only; the statement shown comes from the claims register
  { id: 'uptime.measured-history', topic: 'Measured uptime', href: '/status' }, // claim-ok: label only; the statement shown comes from the claims register
];

const DOCUMENTING: Row[] = [
  { id: 'security.encryption', topic: 'Encryption', href: '/security' },
  { id: 'security.tenant-isolation', topic: 'Account isolation', href: '/security' },
  { id: 'security.role-based-access', topic: 'Team access', href: '/security' },
  { id: 'security.customer-controls', topic: 'Your controls', href: '/security' },
  { id: 'trust.data-handling-docs', topic: 'Data handling', href: '/privacy' },
  { id: 'security.pentest', topic: 'Penetration testing', href: '/trust' }, // claim-ok: label only; the statement shown comes from the claims register
];

const NOT_HELD: Row[] = [
  { id: 'cert.soc2', topic: 'SOC 2' }, // claim-ok: label only; the statement shown comes from the claims register
  { id: 'cert.iso27001', topic: 'ISO 27001' }, // claim-ok: label only; the statement shown comes from the claims register
  { id: 'cert.hipaa', topic: 'HIPAA' }, // claim-ok: label only; the statement shown comes from the claims register
  { id: 'cert.pci', topic: 'PCI DSS' }, // claim-ok: label only; the statement shown comes from the claims register
  { id: 'security.e2e-encryption', topic: 'End-to-end encryption' }, // claim-ok: label only; the statement shown comes from the claims register
  { id: 'infra.multi-region', topic: 'Data regions' },
  { id: 'customers.counts', topic: 'Customer counts' },
  { id: 'social.review-sites', topic: 'Review ratings' },
];

const CHIP: Record<ClaimStatus, { label: string; cls: string }> = {
  verified: { label: 'Committed', cls: 'border-success-subtle-border bg-success-subtle text-success-text' },
  in_progress: { label: 'In progress', cls: 'border-warning-subtle-border bg-warning-subtle text-warning-text' },
  planned: { label: 'Planned', cls: 'border-info-subtle-border bg-info-subtle text-info-text' },
  not_held: { label: 'Not held', cls: 'border-border bg-bg-tertiary text-text-secondary' },
};

function statementOf(r: ResolvedTrustClaim): string {
  if (r.text !== null) return r.text;
  return r.liveness.live ? r.liveness.claim.statement : '';
}

function ClaimList({ rows, now }: { rows: Row[]; now: Date }) {
  return (
    <ul className="mt-5 divide-y divide-border">
      {rows.map((row) => {
        const r = resolveTrustClaim(row.id, now);
        const text = statementOf(r);
        if (!text) return null;
        const chip = CHIP[r.displayStatus];
        return (
          <li key={row.id} className="py-4 first:pt-0 last:pb-0">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-semibold text-text-primary">{row.topic}</p>
              <span className={`inline-flex shrink-0 items-center rounded-full border px-2.5 py-0.5 text-[0.6875rem] font-semibold uppercase tracking-wide ${chip.cls}`}>
                {chip.label}
              </span>
            </div>
            <p className="mt-1.5 text-sm leading-relaxed text-text-secondary">{text}</p>
            {row.href && r.displayStatus !== 'not_held' && (
              <Link to={row.href} className="focus-ring mt-1 inline-flex min-h-[32px] items-center text-sm font-semibold text-text-primary underline decoration-border underline-offset-4 hover:decoration-text-primary">
                {r.liveness.live && r.evidence ? r.evidence.label : 'Learn more'}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function TrustProof() {
  const { t } = useHomeT();
  const now = useMemo(() => new Date(), []);

  const columns = [
    {
      key: 'committed',
      Icon: ShieldCheck,
      title: t('proof.colCommitted', { defaultValue: 'Committed in writing' }),
      note: t('proof.colCommittedNote', { defaultValue: 'A contract promise, not a measured result.' }),
      rows: COMMITTED,
    },
    {
      key: 'documenting',
      Icon: ScrollText,
      title: t('proof.colDocumenting', { defaultValue: 'Being documented' }),
      note: t('proof.colDocumentingNote', { defaultValue: 'We publish each one as fact only once the evidence is on file.' }),
      rows: DOCUMENTING,
    },
    {
      key: 'notHeld',
      Icon: Minus,
      title: t('proof.colNotHeld', { defaultValue: 'What we do not have' }),
      note: t('proof.colNotHeldNote', { defaultValue: 'Stated plainly, so you do not have to ask.' }),
      rows: NOT_HELD,
    },
  ];

  return (
    <section id="trust" aria-labelledby="trust-proof-heading" className={`${sectionY} border-t border-border`}>
      <div className={container}>
        <div className="grid gap-6 md:grid-cols-[1.3fr_0.7fr] md:items-end">
          <div>
            <p className={eyebrow}>{t('proof.eyebrow', { defaultValue: 'Trust and security' })}</p>
            <h2 id="trust-proof-heading" className={h2}>
              {t('proof.title', { defaultValue: 'Security you can check, not just read' })}
            </h2>
            <p className={lead}>
              {t('proof.lead', {
                defaultValue:
                  'Every line below comes from our public claims register. We call something a fact only while evidence for it is on file, and we list what we do not have.',
              })}
            </p>
          </div>
          <div className="flex flex-wrap gap-x-6 md:justify-end">
            <Link to="/trust" className={textLink} onClick={() => trackHomeCta('tour_cta', { target: 'trust_center' })}>
              {t('proof.trustLink', { defaultValue: 'Open the Trust Center' })}
              <ArrowRight size={16} aria-hidden="true" className="rtl:-scale-x-100" />
            </Link>
            <Link to="/security" className={textLink}>
              {t('proof.securityLink', { defaultValue: 'Read about security' })}
            </Link>
          </div>
        </div>

        <div className="mt-10 grid gap-5 lg:grid-cols-3">
          {columns.map(({ key, Icon, title, note, rows }) => (
            <div key={key} className={`${panel} p-6`}>
              <div className="flex items-center gap-3">
                <span aria-hidden="true" className="flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-bg-tertiary text-text-primary">
                  <Icon size={18} />
                </span>
                <h3 className="font-display text-lg font-semibold text-text-primary">{title}</h3>
              </div>
              <p className="mt-3 text-sm text-text-secondary">{note}</p>
              <ClaimList rows={rows} now={now} />
            </div>
          ))}
        </div>

        <div className="mt-8 flex flex-col items-start gap-3 sm:flex-row sm:items-center">
          <ButtonLink to="/signup" size="lg" onClick={() => trackHomeCta('founding_primary', { source: 'trust' })}>
            {t('common.startTrial', { defaultValue: 'Start free trial' })}
            <ArrowRight size={18} aria-hidden="true" className="rtl:-scale-x-100" />
          </ButtonLink>
          <p className="text-sm text-text-secondary">
            {t('proof.ctaNote', { defaultValue: 'Questions from your IT or insurance contact? Send them the Trust Center.' })}
          </p>
        </div>
      </div>
    </section>
  );
}
