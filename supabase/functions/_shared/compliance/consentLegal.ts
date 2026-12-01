// supabase/functions/_shared/compliance/consentLegal.ts
//
// Adds the regional legal pack to the consent decision. DRAFT - NOT LEGAL ADVICE.
//
// ADDITIVE BY CONSTRUCTION: decideRegionalConsent() is called unchanged and its fields (context, profile, callerSource,
// reason) are returned untouched, so the text injected into the voice prompt cannot differ from today's. The new fields
// only say which notices the pack lists for the business region and for the caller region, so callers and the UI can
// show or audit them.
//
// TODO(owner): wire this into vapi-webhook / speed-to-lead only after counsel approves the pack (packLegal.ts LEGAL_PACK_SIGNOFF).
// TODO(counsel): approve the notice set per region before any of these fields change prompt behaviour.

import { decideRegionalConsent, type RegionalConsentDecision, type RegionalConsentInput } from "./consentContext.ts";
import { legalPackFor, strictestNotices, type LegalPackView, type NoticeKind } from "../../../../src/lib/regionalPacks/packLegal.ts";

export interface RegionalConsentWithLegal extends RegionalConsentDecision {
  legal: {
    business: LegalPackView;
    /** null when the resolver did not evaluate the caller (legacy notice present, or US legacy behaviour preserved). */
    caller: LegalPackView | null;
    /** Notices at level "required" for either party, in a stable order. */
    requiredNotices: NoticeKind[];
    /** Order of the call opening: AI disclosure first, then the recording notice or consent question. */
    aiDisclosureBeforeRecordingNotice: boolean;
  };
}

/** profile.caller.jurisdiction looks like "US-TX", "CA-QC", "DE" or "UNKNOWN". */
function regionFromJurisdiction(j: string | undefined): { country?: string; subdivision?: string } {
  if (!j || j === "UNKNOWN") return {};
  const [country, subdivision] = j.split("-");
  return { country, subdivision };
}

export function decideRegionalConsentWithLegal(input: RegionalConsentInput): RegionalConsentWithLegal {
  const decision = decideRegionalConsent(input);
  const business = legalPackFor({ country: input.businessCountry, subdivision: input.businessSubdivision });
  const caller = decision.profile ? legalPackFor(regionFromJurisdiction(decision.profile.caller.jurisdiction)) : null;
  return {
    ...decision,
    legal: {
      business,
      caller,
      requiredNotices: strictestNotices(business, caller),
      aiDisclosureBeforeRecordingNotice: business.entry.flags.aiDisclosureBeforeRecordingNotice && (caller?.entry.flags.aiDisclosureBeforeRecordingNotice ?? true),
    },
  };
}
