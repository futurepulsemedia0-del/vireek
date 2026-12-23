/**
 * Written companion to each Academy lesson. Every step mirrors copy already published in the product
 * (the onboarding guide and docs/academy). Update it together with the screen it describes.
 */
export interface LessonGuide {
  steps: readonly string[];
  screen: { label: string; to: string };
}

export const LESSON_GUIDES: Readonly<Record<string, LessonGuide>> = {
  welcome: {
    steps: [
      'Sarah answers the call and captures what the customer needs.',
      'Calls, leads and jobs then appear in your dashboard.',
      'Analytics and Insights show call volume and answer rate over time.',
    ],
    screen: { label: 'Open the dashboard', to: '/dashboard' },
  },
  'business-profile': {
    steps: [
      'Add your industry, services and service area so callers are qualified correctly.',
      'Set your hours and how after-hours or emergency calls should be handled.',
      'Add the questions customers ask most, with the answers you want given.',
      'Choose who Sarah should hand a call to when a person is needed.',
    ],
    screen: { label: 'Open Business Profile', to: '/dashboard/business-profile' },
  },
  'call-forwarding': {
    steps: [
      'Keep the number your customers already know.',
      'Forward that line to the number Vireek gives you.',
      'Decide what to forward: every call, after-hours calls, or overflow when the line is busy.',
    ],
    screen: { label: 'Open Phone Numbers', to: '/dashboard/phone-numbers' },
  },
  'first-test-call': {
    steps: [
      'Call your forwarded number yourself.',
      'Listen to the greeting, the questions Sarah asks and how urgent requests are handled.',
      'If something sounds wrong, change it in Business Profile. The next call uses the new details.',
    ],
    screen: { label: 'Open Call History', to: '/dashboard/calls' },
  },
  'dispatch-board': {
    steps: [
      'Find the open jobs: scheduled, en route and in progress.',
      'Drag a job onto an active technician to assign it.',
      'Watch the board update as technicians change status.',
    ],
    screen: { label: 'Open Dispatch Board', to: '/dashboard/dispatch' },
  },
  'price-book': {
    steps: [
      'Review your connections. ServiceTitan and Jobber can be connected, or you can keep prices by hand.',
      'Fix anything outdated before you turn on quoting.',
    ],
    screen: { label: 'Open Live Price Book', to: '/dashboard/price-book' },
  },
  'reviews-memberships': {
    steps: [
      'Open Reviews to follow which requests have turned into a review.',
      'Open Memberships to manage the recurring plans your customers can join.',
    ],
    screen: { label: 'Open Reviews', to: '/dashboard/reviews' },
  },
};
