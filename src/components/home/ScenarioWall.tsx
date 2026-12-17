import { useState } from 'react';
import {
  Briefcase, Building2, Car, GraduationCap, HeartPulse, Hotel, Plane, Scale, ShoppingBag, Sprout, Truck, Wrench,
  type LucideIcon,
} from 'lucide-react';
import { container, exampleChip, h2, lead, sectionY, toneAt, TONES } from './sectionStyles';
import './ScenarioWall.css';

const ICONS: Record<string, LucideIcon> = {
  Healthcare: HeartPulse, Property: Building2, Education: GraduationCap, Travel: Plane,
  'Home services': Wrench, Legal: Scale, Retail: ShoppingBag, Hospitality: Hotel,
  Logistics: Truck, Automotive: Car, Wellness: Briefcase, Agriculture: Sprout,
};

/** How each example ends: the last step of the card's path. */
const RESULTS: Record<string, string> = {
  Healthcare: 'Booked', Property: 'Escalated', Education: 'Tour set', Travel: 'Recorded',
  'Home services': 'Booked', Legal: 'Scheduled', Retail: 'Followed up', Hospitality: 'Answered',
  Logistics: 'Team alerted', Automotive: 'Booked', Wellness: 'Rebooking', Agriculture: 'Routed',
};

/** Illustrative scenarios, not customer quotes. Replace with real, approved testimonials only. */
const ROWS: readonly (readonly [field: string, moment: string, outcome: string])[][] = [
  [
    ['Healthcare', 'A patient calls after closing time', 'Sarah takes the details and books the next open visit.'],
    ['Property', 'A tenant reports a leak at 2 a.m.', 'Sarah flags it as urgent and passes it to the person on call.'],
    ['Education', 'A parent asks about enrolment', 'Sarah answers from your information and arranges a tour.'],
    ['Travel', 'A guest needs to change a date', 'Sarah records the request and confirms what happens next.'],
  ],
  [
    ['Home services', 'The heating stops on a cold night', 'Sarah asks the right questions and books a technician.'],
    ['Legal', 'A new client needs a first meeting', 'Sarah collects the basics and schedules the consultation.'],
    ['Retail', 'A shopper asks about an order', 'Sarah notes it and follows up so nothing is forgotten.'],
    ['Hospitality', 'A table is wanted during the rush', 'Sarah picks up while your team stays with guests.'],
  ],
  [
    ['Logistics', 'A delivery window has to move', 'Sarah captures the new time and alerts your team.'],
    ['Automotive', 'A driver wants a service slot', 'Sarah finds an opening and books it.'],
    ['Wellness', 'A client cancels at short notice', 'Sarah logs it and offers another time.'],
    ['Agriculture', 'A grower needs equipment help', 'Sarah records the fault and routes it to the right person.'],
  ],
];

export function ScenarioWall() {
  const [paused, setPaused] = useState(false);

  return (
    <section aria-labelledby="scenario-wall-title" lang="en" dir="ltr" className={`${sectionY} overflow-hidden bg-bg-primary`}>
      <div className={`${container} text-center`}>
        <span className={exampleChip}>Example scenarios</span>
        <h2 id="scenario-wall-title" className={h2}>
          Different work. The same moment someone needs you.
        </h2>
        <p className={`${lead} mx-auto`}>See how one assistant can meet a request in many kinds of business.</p>
      </div>

      <div className={`sw-wall mt-10 ${paused ? 'sw-paused' : ''}`}>
        {ROWS.map((row, r) => (
          <div key={row[0][0]} className="sw-mask">
            <ul className={`sw-track ${r === 1 ? 'sw-reverse' : ''}`} style={{ ['--sw-time' as string]: `${70 + r * 12}s` }}>
              {/* Four copies: each half stays wider than large screens, so the loop has no gap. */}
              {[0, 1, 2, 3].flatMap((copy) =>
                row.map(([field, moment, outcome], i) => {
                  const Icon = ICONS[field];
                  const tone = TONES[toneAt(r + i)];
                  return (
                    <li
                      key={`${copy}-${field}`}
                      aria-hidden={copy > 0 || undefined}
                      tabIndex={copy === 0 ? 0 : undefined}
                      className={`sw-card focus-ring flex flex-col rounded-2xl border border-border bg-bg-secondary p-5 ${copy > 0 ? 'sw-copy' : ''}`}
                    >
                      <p className="flex items-center gap-3 text-sm font-semibold text-text-primary">
                        <span className={`grid h-9 w-9 place-items-center rounded-xl ${tone.tile}`}>
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </span>
                        {field}
                      </p>
                      <p className="mt-4 text-base font-semibold leading-snug text-text-primary">{moment}</p>
                      <p className="mb-5 mt-2 text-sm leading-relaxed text-text-secondary">{outcome}</p>
                      <div className="mt-auto">
                        <div className="h-0.5 overflow-hidden rounded-full bg-border" aria-hidden="true">
                          <div className={`sw-fill h-full ${tone.bar}`} />
                        </div>
                        <p className="mt-2 flex justify-between text-xs font-semibold text-text-secondary">
                          <span>Call</span>
                          <span>Details</span>
                          <span className="text-text-primary">{RESULTS[field]}</span>
                        </p>
                      </div>
                    </li>
                  );
                }),
              )}
            </ul>
          </div>
        ))}
      </div>

      <div className="mt-6 flex justify-center motion-reduce:hidden">
        <button
          type="button"
          onClick={() => setPaused((p) => !p)}
          className="focus-ring min-h-[44px] rounded-full border border-border px-5 text-sm font-semibold text-text-primary"
        >
          {paused ? 'Play animation' : 'Pause animation'}
        </button>
      </div>
    </section>
  );
}
