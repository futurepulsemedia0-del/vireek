/**
 * Every public sentence about customer stories comes from here, so wording can never
 * claim more than PROVENANCE (lib/customerStories.ts) proves.
 * Call getStoryCopy() inside components or pages, not at the top level of CaseStudies.tsx (import cycle).
 */
import type { CaseStudy } from '@/components/sections/CaseStudies';
import { disclosure, getStories, isVerified } from '@/lib/customerStories';

export function getStoryCopy(source?: CaseStudy[]) {
  const stories = getStories(source);
  const allVerified = stories.length > 0 && stories.every(isVerified);
  const verifiedSlugs = new Set(stories.filter(isVerified).map((s) => s.slug));
  const verified = (s: CaseStudy): boolean => verifiedSlugs.has(s.slug);

  return {
    allVerified,
    verified,
    badge: (s: CaseStudy) => (verified(s) ? 'Verified customer' : 'Illustrative example'),
    /** A person is only named when they gave written permission. */
    person: (s: CaseStudy) => (verified(s) ? s.name : 'Illustrative example'),
    subtitle: (s: CaseStudy) => (verified(s) ? `${s.name} · ${s.industry}` : `Example scenario · ${s.industry}`),
    attribution: (s: CaseStudy) =>
      verified(s) ? `${s.name}, ${s.business}` : `Illustrative quote · ${s.industry}`,
    banner:
      disclosure(stories) ?? 'These stories were published with each customer’s written permission.',
    faqRealAnswer: allVerified
      ? 'Yes. Each story was published with the customer’s written permission.'
      : 'Not necessarily. Each story is labelled. “Illustrative example” means a scenario showing what Vireek is designed to do, not a real customer’s result. “Verified customer” means we have written permission to publish it.',
    caseIntro: allVerified
      ? 'Stories from home service businesses using Vireek, published with their permission.'
      : 'See how Vireek is designed to handle missed calls for plumbing, HVAC and electrical businesses. Each story is labelled.',
    caseDescription:
      'How Vireek’s AI voice receptionist helps plumbing, HVAC and electrical businesses answer missed calls and book jobs.',
    homeFootnote: allVerified
      ? 'Published with each customer’s permission. Want to be featured here? Get in touch.'
      : 'Illustrative examples, not real customer results. Want to be featured here? Join our founding contractor program.',
    testimonialsTitle: allVerified
      ? 'Testimonials — What Contractors Say About Vireek'
      : 'Example Scenarios for Home Service Contractors | Vireek',
    testimonialsDescription: allVerified
      ? 'Quotes from home service contractors using Vireek, published with their permission.'
      : 'Illustrative scenarios showing how Vireek’s AI voice receptionist is designed to help contractors answer more calls.',
    testimonialsEyebrow: allVerified ? 'Testimonials' : 'Example scenarios',
    testimonialsHeading: allVerified ? 'What contractors are saying' : 'What Vireek can do for contractors',
    roiTitle: allVerified ? 'Customer ROI | Vireek' : 'ROI Examples | Vireek',
    roiDescription: allVerified
      ? 'Revenue recovered by Vireek customers, linked to the story behind each number.'
      : 'Illustrative examples of how answering missed calls can affect contractor revenue.',
    roiHeading: allVerified ? 'Numbers From Our Customers' : 'What Answering Every Call Could Look Like',
    roiIntro: allVerified
      ? 'Every figure below comes from a named business. Click a number to read its story.'
      : 'The figures below are examples, not customer results. Click a number to read the scenario.',
    pdfNote: (s: CaseStudy) =>
      verified(s)
        ? 'Published with the customer’s written permission. Individual results vary by call volume, trade and prior call handling.'
        : 'Illustrative example, not a real customer’s result. Individual results vary by call volume, trade and prior call handling.',
  };
}
