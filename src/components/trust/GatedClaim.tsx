import { StatusBadge } from '@/components/trust/ClaimBadge';
import { PILLAR_CLAIMS, resolveTrustClaim } from '@/lib/trust/claimGate';
import type { Claim } from '@/lib/trust/claims';

type Registry = Readonly<Record<string, Claim>>;

const BODY = 'mt-2 text-sm leading-relaxed text-text-secondary';

function Evidence({ href, label }: { href: string; label: string }) {
  return (
    <a href={href} className="mt-3 inline-block text-xs font-semibold text-accent hover:underline">
      {label}
    </a>
  );
}

/**
 * Pillar heading + body for /trust and /security. Shows the approved copy only while the claim is LIVE in the register
 * (evidence link, owner, not expired); otherwise a neutral topic heading and the register's "in progress" wording.
 * A title with no register mapping fails closed.
 */
export function GatedPillar({ title, body, now, claims }: { title: string; body: string; now?: Date; claims?: Registry }) {
  const map = Object.prototype.hasOwnProperty.call(PILLAR_CLAIMS, title) ? PILLAR_CLAIMS[title] : undefined;
  const r = resolveTrustClaim(map?.claimId ?? `unmapped:${title}`, now ?? new Date(), claims);
  return (
    <>
      <h3 className="mt-4 text-lg font-semibold text-text-primary">{r.live ? title : (map?.topic ?? 'Security practice')}</h3>
      <p className={BODY} data-claim-id={map?.claimId} data-claim-state={r.live ? 'live' : 'not-live'}>
        {r.live ? body : r.text}
      </p>
      {r.live && r.evidence ? <Evidence href={r.evidence.href} label={r.evidence.label} /> : null}
      {r.live ? null : <div className="mt-3"><StatusBadge status={r.displayStatus} /></div>}
    </>
  );
}

/** A single claim paragraph. `live` defaults to the register statement itself. */
export function GatedClaimText({ id, live, className = BODY, now, claims }: { id: string; live?: string; className?: string; now?: Date; claims?: Registry }) {
  const r = resolveTrustClaim(id, now ?? new Date(), claims);
  const liveText = live ?? (r.liveness.live ? r.liveness.claim.statement : '');
  return (
    <>
      <p className={className} data-claim-id={id} data-claim-state={r.live ? 'live' : 'not-live'}>
        {r.live ? liveText : r.text}
      </p>
      {r.live && r.evidence ? <Evidence href={r.evidence.href} label={r.evidence.label} /> : null}
      {r.live ? null : <div className="mt-3"><StatusBadge status={r.displayStatus} /></div>}
    </>
  );
}
