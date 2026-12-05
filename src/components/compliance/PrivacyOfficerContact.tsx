import { PRIVACY_OFFICER, isPublishableOfficer, type PrivacyOfficer } from '@/lib/compliance/privacyOfficer';

/** Renders nothing until a complete record exists, so no placeholder contact is ever published. */
export function PrivacyOfficerContact({ officer = PRIVACY_OFFICER }: { officer?: PrivacyOfficer | null }) {
  if (!isPublishableOfficer(officer)) return null;
  return (
    <section aria-labelledby="privacy-officer-heading" className="mx-auto max-w-3xl px-6 pb-16">
      <h2 id="privacy-officer-heading" className="text-xl font-semibold text-text-primary">Privacy officer</h2>
      <p className="mt-3 text-text-secondary">
        Questions about how we handle personal information, or requests to access or correct it, can go to our {officer.title}.
      </p>
      <p className="mt-2">
        <a className="text-accent underline" href={`mailto:${officer.email.trim()}`}>{officer.email.trim()}</a>
      </p>
      {officer.postalAddress ? <p className="mt-2 whitespace-pre-line text-text-secondary">{officer.postalAddress}</p> : null}
    </section>
  );
}
