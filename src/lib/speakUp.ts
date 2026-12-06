// src/lib/speakUp.ts
//
// Form model and validation for the public /speak-up page. Mirrors the limits of the edge function schema
// (supabase/functions/_shared/ethics/ethicsReport.ts) and the database CHECK constraints; speakUp.test.ts
// fails if the two drift apart.

export const SPEAK_UP_CATEGORIES = [
  { value: 'data_misuse', label: 'Misuse of data or access', hint: 'Looking at or exporting customer data without a business reason.' },
  { value: 'security_bypass', label: 'Bypassing security or hiding an incident', hint: 'Shared credentials, switched-off controls, concealed incidents.' },
  { value: 'fraud', label: 'Fraud or false records', hint: 'Falsified evidence, bribery, misleading customers or investors.' },
  { value: 'harassment', label: 'Harassment or discrimination', hint: 'Behaviour that makes work unsafe or unfair.' },
  { value: 'retaliation', label: 'Retaliation', hint: 'Being treated badly for raising a concern.' },
  { value: 'safety', label: 'Unsafe working conditions', hint: 'Risk to someone’s health or safety.' },
  { value: 'legal_breach', label: 'Breach of law or customer commitments', hint: 'Something that may break a rule or a promise.' },
  { value: 'other', label: 'Something else', hint: 'If you are unsure, choose this.' },
] as const;

export const SPEAK_UP_RELATIONSHIPS = [
  { value: 'employee', label: 'Employee' },
  { value: 'contractor', label: 'Contractor or freelancer' },
  { value: 'partner', label: 'Partner' },
  { value: 'customer', label: 'Customer or their staff' },
  { value: 'other', label: 'Other' },
] as const;

export type SpeakUpCategory = (typeof SPEAK_UP_CATEGORIES)[number]['value'];
export type SpeakUpRelationship = (typeof SPEAK_UP_RELATIONSHIPS)[number]['value'];

export const SPEAK_UP_LIMITS = {
  descriptionMin: 20, descriptionMax: 8000, peopleMax: 1000, whenMax: 200, nameMax: 120, contactMin: 3, contactMax: 254,
} as const;

export interface SpeakUpValues {
  category: SpeakUpCategory | '';
  description: string;
  peopleInvolved: string;
  occurredWhen: string;
  relationship: SpeakUpRelationship | '';
  anonymous: boolean;
  name: string;
  contact: string;
}

export const EMPTY_SPEAK_UP: SpeakUpValues = {
  category: '', description: '', peopleInvolved: '', occurredWhen: '', relationship: '', anonymous: true, name: '', contact: '',
};

export type SpeakUpErrors = Partial<Record<keyof SpeakUpValues, string>>;

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const PHONE_RE = /^\+?[\d\s().-]{6,30}$/;
export const isReachable = (v: string): boolean => EMAIL_RE.test(v) || PHONE_RE.test(v);

export function validateSpeakUp(v: SpeakUpValues): SpeakUpErrors {
  const e: SpeakUpErrors = {};
  const L = SPEAK_UP_LIMITS;
  if (!v.category) e.category = 'Choose what your concern is about.';
  const d = v.description.trim();
  if (d.length < L.descriptionMin) e.description = `Please describe what happened in at least ${L.descriptionMin} characters.`;
  else if (d.length > L.descriptionMax) e.description = `Please keep it under ${L.descriptionMax} characters.`;
  if (v.peopleInvolved.trim().length > L.peopleMax) e.peopleInvolved = `Please keep it under ${L.peopleMax} characters.`;
  if (v.occurredWhen.trim().length > L.whenMax) e.occurredWhen = `Please keep it under ${L.whenMax} characters.`;
  if (!v.anonymous) {
    const c = v.contact.trim();
    if (!c) e.contact = 'Add an email address or phone number, or switch to anonymous.';
    else if (!isReachable(c)) e.contact = 'Enter an email address or a phone number.';
    if (v.name.trim().length > L.nameMax) e.name = `Please keep it under ${L.nameMax} characters.`;
  }
  return e;
}

/** Builds the request body. Empty optional fields are omitted; anonymous reports carry no name or contact. */
export function buildSubmitPayload(v: SpeakUpValues, honeypot: string) {
  const opt = (s: string) => (s.trim() ? s.trim() : undefined);
  return {
    action: 'submit' as const,
    category: v.category,
    description: v.description.trim(),
    peopleInvolved: opt(v.peopleInvolved),
    occurredWhen: opt(v.occurredWhen),
    relationship: v.relationship || undefined,
    anonymous: v.anonymous,
    name: v.anonymous ? undefined : opt(v.name),
    contact: v.anonymous ? undefined : opt(v.contact),
    website: honeypot || undefined,
  };
}

export const STATUS_LABEL: Record<string, string> = {
  received: 'Received', acknowledged: 'Acknowledged', in_review: 'Under review', closed: 'Closed',
};
export const OUTCOME_LABEL: Record<string, string> = {
  substantiated: 'Concern substantiated', partially_substantiated: 'Concern partially substantiated',
  unsubstantiated: 'Concern not substantiated', out_of_scope: 'Outside the scope of this channel', referred_external: 'Referred to an external body',
};

/**
 * Wording that needs a decision before it can be published. null = not decided: the page then says the statement is
 * being prepared instead of promising anything.
 * TODO(counsel): no-retaliation statement, legal scope of protection, confidentiality wording, applicable laws.
 * TODO(owner): other routes (mailbox, external contact, in-person), reviewed and tested end to end.
 */
export const SPEAK_UP_CONTENT: {
  noRetaliation: string | null;
  confidentiality: string | null;
  otherRoutes: ReadonlyArray<{ label: string; detail: string }>;
} = {
  noRetaliation: null,
  confidentiality: null,
  otherRoutes: [],
};
