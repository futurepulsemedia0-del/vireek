/** Copy for /about. Every statement must stay true of the product today unless it is labelled otherwise. */
export interface AboutStatement {
  title: string;
  body: string;
}

export const ABOUT_PURPOSE: readonly AboutStatement[] = [
  { title: 'Pick up every call', body: 'Sarah answers day and night, takes down what the caller needs and offers a time when booking is switched on.' },
  { title: 'Know the trade', body: 'A furnace that will not light and a ceiling that is leaking call for different questions. Sarah is set up to ask them.' },
  { title: 'Keep people in charge', body: 'You decide what counts as urgent and who hears about it. Anything that needs judgment goes to your team.' },
  { title: 'Say what is true', body: 'No invented customer counts and no borrowed testimonials. If something is not ready, we say so.' },
];

export type ShowcaseArtKind = 'founder' | 'answer' | 'route' | 'follow';

export interface ShowcaseSlide extends AboutStatement {
  art: ShowcaseArtKind;
}

export const SHOWCASE_INTRO: AboutStatement = {
  title: 'How we work',
  body: 'Vireek is an early, founder-led company. We build one connected path from the first ring to the finished follow-up.',
};

export const SHOWCASE_SLIDES: readonly ShowcaseSlide[] = [
  { art: 'founder', title: 'Founder-led', body: 'Ali Sina Moradi sets the product direction and stays close to how every part is designed and built.' },
  { art: 'answer', title: 'Answering', body: 'The greeting, services, hours and service area are yours. Sarah works from what you give her.' },
  { art: 'route', title: 'Handing over', body: 'Urgent language is checked against your escalation rules, then routed to the people you chose.' },
  { art: 'follow', title: 'Following through', body: 'A summary reaches you, the customer can get a confirmation, and the details stay with the job.' },
];

export const ABOUT_STORY: readonly string[] = [
  'The phone in a home-service business rings at awkward moments: under a sink, on a roof, halfway through an install, late on a Saturday.',
  'When nobody picks up, the homeowner does not wait. They try the next company, often with a decision already made. The business rarely learns that the job existed.',
  'A full-time receptionist is a salary and a fixed shift. A generic answering service takes a message but does not know a tripped breaker from a tripped GFCI. Vireek was started to build the option in between.',
];

export const ABOUT_VALUES: readonly AboutStatement[] = [
  { title: 'Radical transparency.', body: 'No fake testimonials, invented customer counts or hidden pricing claims. What you read here is what you can check in a trial.' },
  { title: 'One industry, done properly.', body: 'We focus on home-service businesses instead of building a generic receptionist that half fits everyone.' },
  { title: 'Follow through.', body: 'Answering is the start. A good call ends with the details captured and a clear next step.' },
  { title: 'Know where AI stops.', body: 'Sarah is software. She hands off what she should not decide, and she does not replace 911 or any emergency service.' },
  { title: 'Build beside contractors.', body: 'The people running these businesses see problems we would miss. Their feedback shapes what comes next.' },
  { title: 'Keep improving.', body: 'We work on the product hands-on and pay close attention to what customers actually experience.' },
];

export const ABOUT_HORIZONS: readonly AboutStatement[] = [
  { title: 'Today', body: 'Sarah answers calls 24/7, captures lead details, books appointments and flags emergencies.' },
  { title: 'Near-term focus', body: 'Deeper field-service integrations and stronger automated follow-up, so a lead moves on without retyping.' },
  { title: 'Exploring, not available yet', body: 'Smarter call summaries, trend detection across call volume and workflows that cut busywork.' },
];
