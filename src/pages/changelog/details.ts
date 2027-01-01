/* Long-form notes, keyed by the exact entry title in src/lib/changelog.ts. */
export interface Detail {
  more: string[];
  heading?: string;
  points?: [string, string][];
}

export const DETAILS: Record<string, Detail> = {
  'Live price guard': {
    more: [
      'A wrong price is easiest to fix while the caller is still on the line. A report you read the next morning can tell you what went wrong, but by then the customer may already be expecting that number on the invoice.',
      'The guard is set on the Price Accuracy page, and only the account owner can change it. If you are unsure how often it would step in, start with Watch only and read what it records before switching to Correct.',
    ],
    heading: 'Three modes',
    points: [
      ['Off', 'No checking during the call.'],
      ['Watch only', 'Wrong prices are recorded. The caller hears nothing different.'],
      ['Correct', 'The assistant withdraws the wrong price during the call. You can write the correction sentence yourself (at least 10 characters, no numbers or currency signs) or keep the English default.'],
    ],
  },
  'Stricter price checks after calls': {
    more: [
      'Close is no longer good enough. A price a few dollars away from your Price Book used to be able to pass, and now it does not, so your accuracy rate may read differently from before.',
      'The check follows fixed rules rather than asking another AI for an opinion. It pulls the dollar amounts out of what Sarah said and compares them with your active Price Book. A range accepts any amount inside it, and an amount tied to a named service has to match that service.',
    ],
    heading: 'Reading the flags',
    points: [
      ['Mismatch', 'The stated price does not correspond to your Price Book. Worth a listen.'],
      ['Unverified', 'The number was right but was not looked up during the call, so it can go stale when your prices change.'],
      ['Verified', 'The price passed the check.'],
    ],
  },
  'Website chat and auto-replies hold unlisted prices': {
    more: [
      'Written replies carry the same risk as spoken ones, and a number in a text message is easy for a customer to keep and quote back to you.',
      'So a drafted chat or text reply that mentions a price missing from your business information now stays unsent instead of going out on its own. If replies are being held for a service you do offer, check that its price is in your business information.',
    ],
  },
  'Team invite tracking': {
    more: ['An invite that was never accepted often just got buried in an inbox. With the last-sent date next to it on the Team page, you can decide whether to resend it or give the person another day.'],
  },
  'Dispatch Calendar': {
    more: [
      'A list tells you what is booked. It does not show that two long jobs are squeezed into one morning, or that Thursday afternoon is wide open.',
      'The Calendar view places each scheduled job with an estimated duration, by day or by week. The durations are estimates, so leave yourself room for travel and for jobs that run over.',
    ],
  },
  'Automated review requests': {
    more: [
      'This release laid the groundwork. Two pieces of information had to exist before a review request could be sent when a job is marked complete.',
    ],
    heading: 'What to fill in',
    points: [
      ['Customer phone number', 'Captured on the job.'],
      ['Google review link', 'Stored once in your business profile.'],
    ],
  },
  'Trusted devices for login': {
    more: [
      'Typing a one-time code every morning on the same office computer adds friction without telling us much. After you verify a device once, it can skip that step.',
      'A device we don\u2019t recognize still goes through full verification. The device token sits in an httpOnly cookie that scripts on the page cannot read, and only a hashed version is stored.',
    ],
  },
  'Realtime dashboard updates': {
    more: [
      'You no longer need to reload to find out whether the phone rang. Overview, Call History and the Jobs board change as calls, leads and job statuses come in, including changes made from another session.',
      'Look for the indicator beside the page title. Live means what you see is current. Reconnecting means it may be behind until the connection returns.',
    ],
  },
  'Command palette (\u2318K / Ctrl+K)': {
    more: ['Press \u2318K on a Mac or Ctrl+K elsewhere, type a few letters, and go. It opens any dashboard page and finds calls, leads and jobs by name or phone number, which helps when a customer calls back and you need their history quickly.'],
  },
  'Faster Overview and Call History': {
    more: ['Pages that read your whole history get slower every month you stay. These two now have limits, so loading time holds steadier as the account grows.'],
    heading: 'The limits',
    points: [
      ['Overview', 'Statistics cover a 120-day window.'],
      ['Call History', 'Loads the most recent 1,000 calls, and says so on the page.'],
    ],
  },
  'Reorganized dashboard navigation': {
    more: ['Settings you visit once a month were competing with pages you open all day. Business Profile, Team, Billing, Integrations and Settings moved into a collapsible Account section, leaving Overview, Jobs, Calls, Leads, Analytics and Insights easier to reach.'],
  },
  'Notification Center': {
    more: ['The bell in the header collects emergency calls, new AI insights and job status changes as they happen. Mark items as read to clear them, or open Dashboard \u2192 Notifications for the full history.'],
  },
  'Two-factor authentication & audit log': {
    more: [
      'Turn on two-factor authentication in Security Settings. A stolen password alone is then not enough to get into your account.',
      'The audit log answers a different question: who changed this? Entries are added and never rewritten, and only the account owner can read them.',
    ],
    heading: 'What gets logged',
    points: [
      ['People', 'Team permission edits.'],
      ['Work and money', 'Job deletions and billing plan changes.'],
      ['Setup', 'Business profile edits, and connecting or disconnecting integrations.'],
    ],
  },
  'Rate limiting on the public demo chat': {
    more: ['The typed demo on our website is open to anyone, which also makes it open to misuse. Limits on how it can be used help keep it responsive for people who are honestly trying it out.'],
  },
  'Billing & subscription management': {
    more: ['You can see and manage your plan from the dashboard, with Stripe handling billing behind it. Checking which plan you are on no longer takes an email to support.'],
  },
  'Vireek launches': {
    more: ['Vireek began with a simple job: answer the phone when a contractor can\u2019t. The first version gave Sarah that job around the clock and gave you somewhere to follow up.'],
    heading: 'In the first version',
    points: [
      ['Calls', 'Sarah answering 24/7.'],
      ['Pipeline', 'Leads and Jobs.'],
      ['Team', 'Accounts with role-based access.'],
      ['Dashboard', 'The core of what you use today.'],
    ],
  },
};
