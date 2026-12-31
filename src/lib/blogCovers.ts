import type { BlogPostMeta } from '@/lib/blogTypes';

/** Fallback covers for posts without their own `cover`. Files already live in public/images. */
const COVERS: Record<string, string> = {
  'spotlight/night': 'after-hours-call-routing-template pest-control-call-handling-playbook',
  'spotlight/call': 'ai-receptionist-vs-answering-service ai-receptionist-cost',
  'spotlight/int': 'website-chat-models-home-service-business ai-receptionist-rollout-plan-30-days',
  'spotlight/secure': 'ai-vendor-security-checklist call-recording-consent-ai-receptionist locksmith-lockout-call-verification',
  'spotlight/sms': 'texting-customers-consent-basics perfect-call-script-home-services',
  'spotlight/urgent': 'water-damage-restoration-first-hour-calls plumbing-missed-call-cost',
  'spotlight/photo': 'roofing-storm-call-surge-playbook solar-lead-qualification-by-phone',
  'spotlight/disp': 'speed-to-lead-home-services handle-angry-customer-calls',
  'spotlight/approve': 'cleaning-business-quote-call-script how-to-answer-how-much-over-the-phone',
  'spotlight/book': 'home-service-booking-rate',
  'home-stack/emergency': 'hvac-emergency-call-triage electrical-emergency-call-triage',
  'home-stack/booking': 'online-booking-calendar-rules-home-services reduce-no-shows-appointment-reminders',
  'home-stack/follow-up': 'follow-up-unsold-estimates ask-customers-for-reviews home-service-maintenance-plans',
  'home-stack/insights': 'how-to-measure-missed-call-rate-home-services',
  'home-stack/answering': 'cost-of-a-missed-call',
};

export function coverFor(post: BlogPostMeta): { src: string; alt: string } {
  if (post.cover) return post.cover;
  const file = Object.keys(COVERS).find((key) => COVERS[key].split(' ').includes(post.slug)) ?? 'spotlight/disp';
  // Decorative stock art: the adjacent title already names the article.
  return { src: `/images/${file}.webp`, alt: '' };
}
