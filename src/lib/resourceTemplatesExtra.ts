// src/lib/resourceTemplatesExtra.ts
import type { TemplateResource } from '@/lib/resources';

const UPDATED = '2026-12-31';
const HOW = 'Copy to clipboard or download as a text file';

const AFTER_HOURS = `AFTER-HOURS CALL SCRIPT
For whoever picks up at night or on the weekend.

OPEN
"Thanks for calling [Business Name], this is [Your Name]. What's going on?"

CHECK SAFETY FIRST
Ask: "Do you smell gas, see sparks or smoke, or is water coming in right now?"
If yes: tell them to leave the area if it is unsafe and call 911 or the utility. Do not troubleshoot.

SORT THE CALL
URGENT (no heat in freezing weather, active leak, no power, vulnerable person at home)
"I'm paging our on-call technician. You'll hear from us within [Minutes] minutes."

CAN WAIT
"We can have someone out on [Day]. Does morning or afternoon suit you?"

TAKE THE DETAILS
Name, callback number, address, what happened, when it started.

FEES
"Our after-hours visit fee is [Amount]. Are you happy for us to come on that basis?"

CLOSE
Read back the number and address. Say exactly what happens next, then send a text confirming it.
`;

const PRICE_QUESTIONS = `PRICE QUESTION ANSWER SHEET
For the caller who asks "How much?" before anything else.

"How much to fix it?"
"It depends on what we find, and I don't want to guess and be wrong. Our visit is [Fee] and you get the price before any work starts. Can I ask what it's doing?"

"Can you give me a ballpark?"
"Most [Job] visits land between [Low] and [High]. The technician confirms the exact figure on site."

"Is the visit fee credited?"
"[Yes, it comes off the repair if you go ahead / No, it covers the technician's time and diagnosis]."

"Someone else is cheaper."
"That can happen. Ask them whether the quote includes parts, labor and a warranty. Ours includes [List]."

"I need to think about it."
"Of course. Shall I hold [Day and Time] until [Deadline]? No charge if you cancel before then."

RULES
- Only quote ranges you actually charge.
- Never promise a fixed price for a fault nobody has seen.
- End every answer with a question or a next step.
`;

const REVIEW_REQUESTS = `REVIEW REQUEST MESSAGES
Ask every customer the same way, whether the job went perfectly or not.

SAME DAY
Hi [Name], it's [Your Name] at [Business Name]. Thanks for having us out today. If you have a minute, would you leave us an honest review? [Link]

THREE DAYS LATER (once, only if no reply)
Hi [Name], just checking the [Job] is still working well. If you'd like to share how it went, here's the link: [Link]

IF THEY REPORT A PROBLEM
Sorry to hear that, [Name]. I'll call you today to put it right.
(Fix the problem. Do not ask them to hold back or change a review.)

RULES
- No discounts, gifts or prize draws in exchange for reviews.
- Don't send the link only to happy customers.
- Text only people who agreed to receive texts, and stop when they ask.
`;

const SCORECARD = `BOOKING RATE SCORECARD
Fill in one column per week. Fifteen minutes every Monday.

                                  Wk1    Wk2    Wk3    Wk4
A  Calls received                 ____   ____   ____   ____
B  Calls answered                 ____   ____   ____   ____
C  Real job enquiries             ____   ____   ____   ____
D  Jobs booked                    ____   ____   ____   ____
E  Missed calls returned          ____   ____   ____   ____

ANSWER RATE      B / A
BOOKING RATE     D / C
CALLBACK RATE    E / (A - B)

WHAT TO LOOK AT
- Low answer rate: find the hours when calls go unanswered.
- Low booking rate: listen to five calls that did not book and note why.
- Low callback rate: give one person the job of returning missed calls.

THIS WEEK'S ONE CHANGE:
______________________________________________
`;

const template = (slug: string, title: string, summary: string, description: string, highlights: string[], tags: string[], body: string): TemplateResource => ({
  slug, kind: 'template', fileName: `${slug}.txt`, body, title, summary, description, highlights: [...highlights, HOW], tags: [...tags, 'template'], updated: UPDATED,
});

export const EXTRA_TEMPLATES: TemplateResource[] = [
  template('after-hours-call-script', 'After-Hours Call Script', 'What to say when a customer calls at night or on a weekend.',
    'A short call script that checks safety first, separates urgent jobs from ones that can wait, and ends with a clear next step.',
    ['Safety check before anything else', 'Separate wording for urgent and non-urgent calls'], ['after hours', 'emergency', 'calls', 'script'], AFTER_HOURS),
  template('price-question-answer-sheet', 'Price Question Answer Sheet', 'Clear replies for the caller who asks what it costs before anything else.',
    'Answers to the five price questions callers ask most, written so your team stays honest and still books the visit.',
    ['Five common price questions', 'Fill in your own fees and ranges'], ['price', 'quote', 'calls'], PRICE_QUESTIONS),
  template('review-request-messages', 'Review Request Messages', 'Short texts that ask every customer for an honest review after the job.',
    'A same-day message, one reminder and a reply for when something went wrong, with rules that keep the requests fair.',
    ['One request and one reminder', 'A reply for unhappy customers'], ['reviews', 'sms', 'reputation'], REVIEW_REQUESTS),
  template('booking-rate-scorecard', 'Booking Rate Scorecard', 'A one-page sheet to track how many calls turn into booked jobs.',
    'Record five numbers each week, work out your answer, booking and callback rates, and pick one thing to change.',
    ['Four weeks on one page', 'Shows where calls are being lost'], ['booking rate', 'kpi', 'calls'], SCORECARD),
];
