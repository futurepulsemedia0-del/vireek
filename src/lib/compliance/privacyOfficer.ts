// Vireek's published privacy-officer contact (Quebec Law 25 asks for the title and contact details of the
// person in charge of personal-information protection to be published on the website). TODO(counsel): confirm
// wording, placement and language (French) requirements.
// Nothing is invented here: until the owner fills this in, NOTHING is shown on the public page.

export interface PrivacyOfficer {
  /** Role title shown publicly, e.g. the exact title the owner designates. */
  title: string;
  email: string;
  /** Optional postal address for written requests. */
  postalAddress?: string;
}

// TODO(owner): designate the person (role title and a monitored mailbox), then replace null with the record.
export const PRIVACY_OFFICER: PrivacyOfficer | null = null;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isPublishableOfficer(o: PrivacyOfficer | null): o is PrivacyOfficer {
  return !!o && o.title.trim().length > 0 && o.title.length <= 120 && EMAIL.test(o.email.trim()) && (o.postalAddress ?? '').length <= 300;
}
