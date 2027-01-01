import type { CSSProperties, ReactNode } from 'react';

const step = (i: number) => ({ '--i': i }) as CSSProperties;

const FALLBACK: ReactNode = <rect className="m" x="8" y="4" width="24" height="32" rx="5" />;

const GLYPHS: Record<string, ReactNode> = {
  'missed-call-revenue-calculator': (
    <><g className="z"><path d="M9 4l7-1.500 5 11-5 3.500c2.500 6 6.500 10 12.500 12.500l3.500-5 11 5-1.500 7c-1 3-4 4.500-8 4C18 39 5 25 4 11.500 4 7.500 6 5 9 4z" transform="translate(-2 1) scale(.93)"/></g><path className="o m" style={step(1)} d="M25 5l12 12M37 5L25 17"/></>
  ),
  'estimate-follow-up-roi-calculator': (
    <><rect className="m" x="3" y="26" width="9" height="12" rx="4.500"/><rect className="m" style={step(1)} x="15.500" y="17" width="9" height="21" rx="4.500"/><rect className="m" style={step(2)} x="28" y="3" width="9" height="35" rx="4.500"/><circle className="m" style={step(3)} cx="7.500" cy="15" r="4.500"/></>
  ),
  'missed-call-text-back-scripts': (
    <><path className="m" d="M5 3h20a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H13l-9 7v-8a4 4 0 0 1-3-4V7a4 4 0 0 1 4-4z"/><path className="m" style={step(2)} d="M33 13h2a4 4 0 0 1 4 4v10a4 4 0 0 1-3 4v8l-9-7H17a4 4 0 0 1-4-4v-1h14a6 6 0 0 0 6-6z"/></>
  ),
  'new-call-intake-checklist': (
    <><path className="m" fillRule="evenodd" d="M7 2h7a5 5 0 0 1 5 5v7a5 5 0 0 1-5 5H7a5 5 0 0 1-5-5V7a5 5 0 0 1 5-5zM5.500 11l4 4 6.500-7-2.500-2-4 4.500-2-2z"/><rect className="m" style={step(1)} x="21" y="2" width="17" height="17" rx="8.500"/><rect className="m" style={step(3)} x="2" y="21" width="17" height="17" rx="8.500"/><rect className="m" style={step(2)} x="21" y="21" width="17" height="17" rx="5"/></>
  ),
  'estimate-follow-up-sequence': (
    <><path className="o" d="M7 33C22 33 6 20 20 20S22 7 33 7"/><circle className="m" cx="7" cy="33" r="5"/><circle className="m" style={step(1)} cx="17" cy="22" r="5.500"/><circle className="m" style={step(2)} cx="25" cy="15" r="4"/><circle className="m" style={step(3)} cx="33" cy="7" r="6.500"/></>
  ),
  'after-hours-call-script': (
    <><path className="z" d="M17 3a18 18 0 1 0 20 22A15 15 0 0 1 17 3z"/><circle className="m" style={step(1)} cx="29" cy="9" r="4"/><circle className="m" style={step(3)} cx="36" cy="17" r="2.5"/></>
  ),
  'price-question-answer-sheet': (
    <><path className="z" fillRule="evenodd" d="M4 4h16l18 18-16 16L4 20zM12 9.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 1 0 0-7z"/></>
  ),
  'review-request-messages': (
    <><path className="m" d="M20 2l5.500 11.500L38 15l-9 9 2.500 13L20 30.500 8.500 37 11 24l-9-9 12.500-1.500z"/></>
  ),
  'booking-rate-scorecard': (
    <><path className="o" d="M5 30a15 15 0 0 1 30 0"/><path className="o z" d="M20 30l9-11"/><circle className="m" cx="20" cy="31" r="5"/></>
  ),
};

export function ResourceGlyph({ slug }: { slug: string }) {
  return (
    <svg className="rail-glyph" viewBox="0 0 40 40" aria-hidden="true" focusable="false">
      {GLYPHS[slug] ?? FALLBACK}
    </svg>
  );
}
