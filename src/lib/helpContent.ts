import {
  Rocket,
  PhoneCall,
  LayoutDashboard,
  Users,
  CreditCard,
  Plug,
  Bell,
  ShieldCheck,
  Wrench,
  type LucideIcon,
} from 'lucide-react';

export interface HelpArticle {
  q: string;
  a: string;
  /** Optional stable URL slug. Set it once an article is live so editing the question never changes its URL. */
  slug?: string;
  /** Optional ISO date (YYYY-MM-DD) of the last content review. Shown on the article only when set — never invent one. */
  updated?: string;
}

export interface HelpCategory {
  id: string;
  name: string;
  icon: LucideIcon;
  description: string;
  articles: HelpArticle[];
}

export const HELP_CATEGORIES: HelpCategory[] = [
  {
    id: 'getting-started',
    name: 'Getting Started',
    icon: Rocket,
    description: 'Create your account, connect your number, and take your first call with Sarah.',
    articles: [
      {
        q: 'How do I create a Vireek account?',
        a: 'Go to the Sign Up page and create your account with a work email and password. You will move straight into a short onboarding flow where you tell Sarah about your business — industry, service area, hours, and how you want calls handled.',
      },
      {
        q: 'Do I need to change my business phone number?',
        a: 'No. Keep the number your customers already know. Most businesses simply forward calls to Vireek (all calls, after-hours only, or overflow when your line is busy) so Sarah answers under the same number.',
      },
      {
        q: 'How long does setup take?',
        a: 'Most businesses are live within about 15 minutes.\n\n1. Create your account.\n2. Complete the Business Profile: services, hours, FAQs, and escalation contact.\n3. Forward your calls.\n4. Place a test call to confirm the greeting sounds right.',
      },
      {
        q: 'Can I test Sarah before going live?',
        a: 'Yes. Use the Live Demo on the marketing site or place a call to your forwarded number after setup to hear exactly what your customers will hear, then adjust the script from your Business Profile.',
      },
    ],
  },
  {
    id: 'call-handling',
    name: 'Call Handling & Sarah',
    icon: PhoneCall,
    description: 'How your AI receptionist answers, qualifies, and escalates every call.',
    articles: [
      {
        q: 'What does Sarah actually do on a call?',
        a: 'Sarah answers with your greeting, asks the qualifying questions relevant to your trade (service needed, address, urgency, availability), and captures the details your team needs — then books an appointment, logs a lead, or escalates, depending on what the caller needs.',
      },
      {
        q: 'Can Sarah handle emergency calls?',
        a: 'Yes. Sarah is trained to recognize urgent language, gather the key safety and location details, and immediately flag the call for fast follow-up. Sarah is not a replacement for 911 or licensed emergency dispatch, but she makes sure a real emergency never sits in a voicemail queue.',
      },
      {
        q: 'Can I customize what Sarah says?',
        a: 'Yes, from Dashboard → Business Profile. You control the greeting, service list, hours, FAQ answers, qualifying questions, and who calls get escalated to. Changes take effect on the next call — no redeployment needed.',
      },
      {
        q: 'What happens when Sarah can\u2019t answer a caller\u2019s question?',
        a: 'Sarah will offer to take a message, schedule a callback, or transfer to your designated escalation contact based on the rules you set in Business Profile, rather than guessing or ending the call.',
      },
    ],
  },
  {
    id: 'dashboard',
    name: 'Dashboard & Reporting',
    icon: LayoutDashboard,
    description: 'Where every call, lead, and job lives after Sarah answers the phone.',
    articles: [
      {
        q: 'Where do I see my calls?',
        a: 'Dashboard → Calls shows every conversation Sarah has handled in real time, including a transcript, caller intent, and outcome. New calls appear at the top the moment they finish — no refresh needed.',
      },
      {
        q: 'What\u2019s the difference between Leads and Jobs?',
        a: 'Leads (Dashboard → Leads) are captured inquiries that haven\u2019t been converted yet. Jobs (Dashboard → Jobs) are confirmed, scheduled work with a status you can move through your pipeline (scheduled, in progress, completed, cancelled).',
      },
      {
        q: 'Can I see revenue and performance trends?',
        a: 'Yes. Dashboard → Analytics breaks down call volume, answer rate, lead conversion, and estimated revenue recovered over any date range. Dashboard → Insights adds AI-generated summaries of what changed and why.',
      },
      {
        q: 'How does the Call Queue decide who to contact first?',
        slug: 'how-the-call-queue-ranks-and-texts',
        a: 'Dashboard → Call Queue lists the people worth contacting right now: callbacks, unhappy customers, abandoned bookings, unpaid invoices, open quotes, expiring memberships, and customers you could win back. Cards are ranked by urgency and the revenue at stake, and \u201CWhy #1?\u201D on a card shows the points behind its position. Tap Call to dial, then log what happened. Tap Text to edit and send a message: it is checked against opt-outs and texting hours first, and if it is outside texting hours it is scheduled and the card says so instead of showing it as delivered. A number that is not one of your contacts is refused, and the same person cannot be texted twice within a few minutes, so two teammates do not message a customer at once.',
      },
      {
        q: 'Is my dashboard data live?',
        a: 'Yes. Calls, Jobs, and the Overview stat cards update in real time. A small Live / Reconnecting indicator next to the page title shows the current connection status.',
      },
    ],
  },
  {
    id: 'team',
    name: 'Team & Permissions',
    icon: Users,
    description: 'Invite technicians, dispatchers, and office staff with the right access level.',
    articles: [
      {
        q: 'How do I invite a team member?',
        a: 'Invite a teammate by email from Dashboard → Team.\n\n1. Go to Dashboard → Team.\n2. Send an invite by email. It includes a secure sign-up link.\n3. If the invite expires before they accept, resend it.',
      },
      {
        q: 'Can I limit what a team member sees?',
        a: 'Yes. Roles control access — for example, a technician can be limited to only the jobs assigned to them, while an office manager can see every call, lead, and job across the account.',
      },
      {
        q: 'A team member says they aren\u2019t seeing new calls update live. What\u2019s going on?',
        a: 'Realtime updates are scoped to your account, not to any single login, so this should work automatically. If it doesn\u2019t, ask them to refresh the page once — if the issue persists, contact support with their account email.',
      },
    ],
  },
  {
    id: 'billing',
    name: 'Billing & Plans',
    icon: CreditCard,
    description: 'Plans, usage, invoices, and how to change or cancel your subscription.',
    articles: [
      {
        q: 'How is Vireek priced?',
        a: 'Plans are based on call volume and features. Compare current plans on the Pricing page, or use the Revenue Calculator to estimate what missed calls are costing you today versus a Vireek plan.',
      },
      {
        q: 'Where do I manage billing and invoices?',
        a: 'Dashboard → Billing shows your current plan, usage against your call allowance, and past invoices, and lets you update your payment method or change plans.',
      },
      {
        q: 'What happens if I go over my plan\u2019s call limit?',
        a: 'You\u2019ll get a usage alert (in-app and via the Notification Center) as you approach your limit so you can upgrade before it affects call answering. We don\u2019t cut off calls without warning you first.',
      },
      {
        q: 'Can I cancel anytime?',
        a: 'Yes, from Dashboard → Billing. There\u2019s no long-term contract requirement for standard plans — check your plan details for the exact terms that apply to your account.',
      },
    ],
  },
  {
    id: 'integrations',
    name: 'Integrations',
    icon: Plug,
    description: 'Connect Vireek to the CRM, calendar, and tools you already use.',
    articles: [
      {
        q: 'Does Vireek integrate with my CRM?',
        a: 'Dashboard → Integrations lists the connections available for your plan. Vireek captures structured call and lead data specifically so it can flow into your existing tools instead of living in a separate silo.',
      },
      {
        q: 'Does Sarah book directly onto my calendar?',
        a: 'Yes — appointments booked during a call are written to Dashboard → Calendar and, where connected, synced to your integrated calendar so there\u2019s one source of truth for scheduling.',
      },
      {
        q: 'An integration shows as disconnected. What should I do?',
        a: 'Reconnecting usually resolves an expired authorization.\n\n1. Go to Dashboard → Integrations.\n2. Reconnect the integration.\n3. If it reconnects and then drops again, contact support so we can check the connection logs on our side.',
      },
      {
        slug: 'chat-widget-answer-modes',
        q: 'How do the website chat widget’s answer modes work?',
        a: 'Dashboard → Chat Widget → Answer mode decides who replies to visitors on your website. There are five modes, and you can change them at any time.\n\n- Human only: visitors leave a message and your team replies. No AI is involved. This is the default.\n- Rules only: you write keyword rules such as “opening hours” with a fixed reply. No AI and no usage cost. Anything that matches no rule is passed to your team.\n- AI from your brief: an AI answers using only the business brief you write. Rules are checked first.\n- AI from your knowledge base: an AI answers only from your published knowledge articles. If nothing matches, your team answers instead of the AI guessing.\n- AI draft, human approves: an AI drafts each reply and a team member approves, edits or rejects it before the visitor sees it.\n\nIn every mode a visitor who mentions a gas smell, smoke, fire, sparking, flooding or a carbon-monoxide alarm gets a fixed safety message, and a visitor who asks for a person is offered the message form. Neither case waits for an AI.\n\nWhenever an AI is involved the widget tells the visitor they are chatting with an AI assistant. The widget never books appointments, confirms prices or promises arrival times; it can only answer questions and pass the visitor to your team. Visitors’ questions are stored with emails, phone numbers and addresses masked so you can review them, and you can cap how many AI replies are sent per day.',
      },
      {
        slug: 'chat-widget-handed-to-team',
        q: 'Why did the chat widget pass a question to my team instead of answering?',
        a: 'In the AI modes the widget hands a visitor to your team on purpose in these cases:\n\n- The visitor asked for a person.\n- In “Rules only” mode, no rule matched.\n- In “AI from your knowledge base” mode, none of your published articles covered the question. Add or publish an article for it and the next visitor gets an answer. These misses are logged in your knowledge gaps.\n- The daily AI reply limit was reached.\n- The AI service was unavailable or returned nothing.\n\nArticles marked for your team only are never used to answer visitors. To see what is being asked, open the Answer mode card; in the human-approval mode, pending drafts appear there too.',
      },
    ],
  },
  {
    id: 'notifications',
    name: 'Notifications & Alerts',
    icon: Bell,
    description: 'Stay on top of emergency calls, new insights, and account activity.',
    articles: [
      {
        q: 'How do I get notified about an emergency call?',
        a: 'Emergency calls automatically create a notification (bell icon in the dashboard header) and, if enabled, an email or SMS alert. Configure exactly which events notify you at Dashboard → Settings → Notification Preferences.',
      },
      {
        q: 'Can I turn off certain notification types?',
        a: 'Yes. Dashboard → Settings lets you toggle email and SMS alerts independently for emergencies, new bookings, and usage warnings, without turning off in-app notifications.',
      },
      {
        q: 'Where can I see my full notification history?',
        a: 'Dashboard → Notifications keeps a complete, searchable history and lets you mark items as read individually or all at once.',
      },
      {
        q: 'How do the ringing alerts for emergency calls, missed calls and new leads work?',
        a: 'While Vireek is open in your browser or the app, one of these alerts opens a banner at the top of the dashboard. An emergency call rings every few seconds for up to a minute, until you tap Acknowledge. A missed call rings twice and a new lead chimes once. Tap Open to go straight to the call or lead, or Silence ringing to stop the sound while keeping the alert on screen. The sound follows the Sound switch in the notification bell, so turn it on there if you only see the banner.',
      },
      {
        q: 'Why does the alert say my browser is blocking the sound?',
        a: 'Browsers only allow sound after you have interacted with a page. If you opened Vireek and have not clicked or pressed a key yet, the banner shows a notice instead of ringing. Click anywhere on the page or press any key and the alert starts ringing right away.',
      },
      {
        q: 'What do emergency, missed-call and new-lead alerts show on my phone\u2019s lock screen?',
        a: 'By default only a generic line such as Missed call or New lead, never the customer\u2019s name, number or address. Open the app to see the details. To show the full text on the lock screen, switch off Hide customer names and addresses on the lock screen in your mobile settings.',
      },
    ],
  },
  {
    id: 'security',
    name: 'Security & Privacy',
    icon: ShieldCheck,
    description: 'How your account, caller data, and team access are protected.',
    articles: [
      {
        q: 'How is my customer call data protected?',
        a: 'Data is protected with encryption in transit and at rest, strict database-level access rules (Row Level Security) scoped to your account, and role-based permissions so team members only ever see what they\u2019re allowed to. See the full Security page for details.',
      },
      {
        q: 'What is the Audit Log?',
        a: 'Dashboard → Settings → Security records sensitive account changes — team permission changes, job deletions, billing plan changes, business profile edits, and integration connect/disconnect events — as an append-only log for accountability.',
      },
      {
        q: 'What are trusted devices?',
        a: 'When you verify a new device during login, you can mark it as trusted so future sign-ins from that device skip extra verification. Manage or revoke trusted devices anytime from Dashboard → Settings → Security.',
      },
      {
        q: 'Where do I read the full privacy policy?',
        a: 'The complete Privacy Policy and Terms of Service are always available in the site footer and explain exactly what data is collected, why, and how long it\u2019s kept.',
      },
    ],
  },
  {
    id: 'troubleshooting',
    name: 'Troubleshooting',
    icon: Wrench,
    description: 'Fixes for the most common setup and call-handling issues.',
    articles: [
      {
        q: 'Calls aren\u2019t reaching Sarah.',
        a: 'Most issues come from a forwarding rule pointing at the wrong number or being scoped to \u201cbusy only\u201d instead of \u201cno answer.\u201d\n\n1. Open Dashboard → Business Profile and note the number shown there, including country code.\n2. Check the call-forwarding number configured with your phone carrier.\n3. Confirm the two match exactly.\n4. Confirm the forwarding rule is scoped to \u201cno answer,\u201d not \u201cbusy only.\u201d',
      },
      {
        q: 'A caller says Sarah didn\u2019t understand them.',
        a: 'Background noise and heavy accents can occasionally affect recognition. Check the call transcript in Dashboard → Calls — if it\u2019s a recurring pattern rather than a one-off, send us the call ID so we can review it.',
      },
      {
        q: 'I don\u2019t see a booked appointment on my calendar.',
        a: 'A booking always lands in Dashboard → Calendar first, regardless of external sync status.\n\n1. Confirm the integration is still connected at Dashboard → Integrations.\n2. Check Dashboard → Calendar directly.',
      },
      {
        q: 'I\u2019m not receiving email or SMS alerts.',
        a: 'Work through these checks in order.\n\n1. Open Dashboard → Settings → Notification Preferences and confirm the relevant toggle is on.\n2. Check your spam folder for the sending address.\n3. If alerts still don\u2019t arrive, contact support.',
      },
    ],
  },
];
