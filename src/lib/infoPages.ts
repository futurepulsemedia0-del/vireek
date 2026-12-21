export interface InfoPageContent {
  path: string;
  eyebrow: string;
  title: string;
  description: string;
  sections: [heading: string, body: string][];
  cta: { label: string; href: string };
}

const mail = (subject: string) => `mailto:support@vireek.com?subject=${encodeURIComponent(subject)}`;

const page = (
  path: string, eyebrow: string, title: string, description: string,
  sections: InfoPageContent['sections'], label: string, href: string,
): InfoPageContent => ({ path, eyebrow, title, description, sections, cta: { label, href } });

export const INFO_PAGES: InfoPageContent[] = [
  page('/developers/mcp', 'Developers', 'Vireek MCP server',
    'Model Context Protocol access to Vireek is not available yet.', [
      ['Current status', 'There is no Vireek MCP server to connect to today.'],
      ['What MCP is', 'An open protocol that lets AI assistants use external tools and data through a defined interface.'],
      ['Tell us your use case', 'Describe what you would want an assistant to read or do, and which actions should require approval.'],
    ], 'Share a use case', mail('MCP use case')),
  page('/download', 'Apps', 'Vireek mobile apps',
    'Vireek is not yet listed in the app stores.', [
      ['Current status', 'There are no official store downloads yet.'],
      ['Use it today', 'Open Vireek in your phone or desktop browser.'],
      ['Stay safe', 'Do not install files that claim to be a Vireek app from other sources.'],
    ], 'Ask about mobile apps', mail('Mobile apps')),
  page('/developers/community', 'Developers', 'Build alongside the Vireek team',
    'A place for developers integrating with Vireek to ask questions and report gaps.', [
      ['What to bring', 'Integration questions, webhook behaviour you did not expect, and API capabilities you are missing. A request ID, timestamp and minimal example get you an answer sooner.'],
      ['Keep secrets out', 'Never share API keys, signing secrets or customer data. Redact payloads before sending them.'],
      ['Start with the docs', 'The API reference, webhook guide and quickstarts cover the most common first steps.'],
    ], 'Ask a developer question', mail('Developer question')),
  page('/developers/marketplace-guide', 'Developers', 'Designing an app for Vireek',
    'Principles for planning a Vireek integration before a Marketplace submission.', [
      ['Solve one job well', 'Pick a single workflow, such as syncing completed jobs to accounting, and state who it is for and what changes for them.'],
      ['Handle delivery safely', 'Verify webhook signatures, make handlers idempotent, expect retries and back off when rate limited.'],
      ['Respect customer data', 'Request the narrowest access you need, explain why, and delete data when a customer disconnects.'],
    ], 'Tell us about your app', mail('Marketplace app idea')),
  page('/templates', 'Resources', 'Templates for service businesses',
    'Practical starting points for calls, estimates and follow-ups.', [
      ['After-hours call checklist', 'Capture name, callback number, address, problem, urgency and access notes. Confirm the next step before ending the call.'],
      ['Estimate follow-up', '“Hi [name], checking in on the estimate for [job]. Do you have questions, or would you like to pick a date?”'],
      ['Job closeout', 'Record work done, parts used, before and after photos, warranty terms and how payment was handled.'],
    ], 'Request a template', mail('Template request')),
  page('/research', 'Research', 'Research from Vireek',
    'How we intend to publish findings about home service operations.', [
      ['Current status', 'We have not published a study yet.'],
      ['Our standard', 'Every report will state its sample, time period, method and limits. Estimates will be labelled as estimates.'],
      ['Privacy', 'Published findings must not identify a business or its customers.'],
    ], 'Suggest a research question', mail('Research question')),
  page('/ideas', 'Community', 'Shape what we build',
    'Send product ideas to the Vireek team.', [
      ['Describe the problem', 'Tell us what happened, how often it happens and what it costs you in time or missed work.'],
      ['Show your workaround', 'What you do today often reveals more than a feature name.'],
      ['What to expect', 'We read ideas as planning input. Sending one is not a delivery commitment.'],
    ], 'Send an idea', mail('Product idea')),
  page('/user-groups', 'Community', 'Vireek user groups',
    'Interest list for trade and region based user groups.', [
      ['Current status', 'No groups are meeting yet.'],
      ['Who they are for', 'Owners, dispatchers and technicians who want to compare how they run their day.'],
      ['Help start one', 'Tell us your trade, region and preferred format, online or in person.'],
    ], 'Register interest', mail('User group interest')),
  page('/champions', 'Community', 'Vireek Champions',
    'A planned programme for users who help other service businesses.', [
      ['Current status', 'The programme is not open yet and has no published benefits.'],
      ['The idea', 'Recognise people who share setups, answer questions and give honest product feedback.'],
      ['Independence', 'Nobody will be asked to trade a positive review for recognition.'],
    ], 'Express interest', mail('Champions interest')),
  page('/partners/directory', 'Partners', 'Partner directory',
    'Where approved Vireek partners will be listed.', [
      ['Current status', 'No partners are listed yet.'],
      ['Listing rule', 'A company appears only after approval and with its permission.'],
      ['Become a partner', 'Agencies, consultants and software providers can apply through the partner programme.'],
    ], 'View the partner programme', '/partners'),
  page('/security/bug-bounty', 'Security', 'Reporting vulnerabilities',
    'How to report a security issue in Vireek responsibly.', [
      ['No paid bounty today', 'We do not currently offer monetary rewards.'],
      ['What to send', 'Affected URL or endpoint, steps to reproduce, likely impact and your contact details.'],
      ['Test with care', 'Use only your own accounts. Do not access other people’s data, disrupt the service or use social engineering.'],
    ], 'Report a vulnerability', mail('Security report')),
  page('/security/advisories', 'Security', 'Security advisories',
    'Public notices about security issues that affect Vireek customers.', [
      ['Published advisories', 'No advisories have been published on this page.'],
      ['What a notice includes', 'Affected component, impact, dates, the fix and any action you need to take.'],
      ['Found something?', 'Report it privately first so it can be investigated before details become public.'],
    ], 'Reporting guidelines', '/security/bug-bounty'),
  page('/licenses', 'Legal', 'Open source acknowledgements',
    'Key open source libraries used in the Vireek web app.', [
      ['MIT licence', 'React, React Router, Tailwind CSS, Framer Motion and Supabase JavaScript client.'],
      ['ISC licence', 'Lucide icons.'],
      ['Scope', 'This is a summary of key libraries, not a complete dependency inventory.'],
    ], 'Request licence details', mail('Licence details')),
  page('/investors', 'Company', 'Investor relations',
    'Contact Vireek about investment.', [
      ['What we are building', 'Software that helps home service businesses answer calls, book and dispatch work, and get paid.'],
      ['Information', 'We do not publish financial metrics here.'],
      ['Not an offer', 'This page is not an offer to sell or a request to buy securities.'],
    ], 'Contact us', mail('Investor enquiry')),
  page('/sustainability', 'Company', 'Sustainability',
    'Our current position on environmental impact.', [
      ['Current status', 'We have not measured or audited our footprint, so we make no carbon claims.'],
      ['Where software may help', 'Better scheduling and having the right part on the truck can reduce repeat trips. We have not quantified this.'],
      ['Next standard', 'Any future figure will come with its method and boundaries.'],
    ], 'Share a suggestion', mail('Sustainability')),
  page('/startups', 'Company', 'Vireek for new service businesses',
    'A practical starting point for new trade businesses.', [
      ['Answer every enquiry', 'Decide who handles calls during jobs and after hours.'],
      ['Keep one record', 'Keep each customer, job, estimate and payment connected from the first week.'],
      ['Pricing', 'There is no separate startup discount. Standard plans, including the free plan, apply.'],
    ], 'Talk to us', mail('New business question')),
];
