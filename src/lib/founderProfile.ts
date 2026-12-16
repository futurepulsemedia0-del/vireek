// Long-form content for /founder. Pure data (no React) so it can be tested and reused by SEO scripts.
// Everything here is founder-supplied copy. Keep "live today" and "long-term ambition" clearly separated;
// the page renders the roadmap disclaimer from FUTURE.disclaimer verbatim and must never be shortened.

export interface FounderFact { label: string; value: string }
export interface FounderChapter { title: string; paragraphs: string[] }
export interface FounderValue { title: string; body: string }
export interface FounderMilestone { when: string; title: string; body: string }
export interface FounderSkill { title: string; body: string }
export interface FounderBuildItem { title: string; body: string }
export interface FounderFaq { q: string; a: string }
export interface FounderPhase { range: string; title: string; points: string[] }

export const FOUNDER_HERO = {
  eyebrow: 'Founder & CEO',
  headline:
    'Building the intelligent operating system for service businesses, and the global technology ecosystem that can grow from it.',
  seoTitle: 'Ali Sina Moradi | Founder & CEO of Vireek',
  seoDescription:
    'Meet Ali Sina Moradi, founder and CEO of Vireek, an AI-powered business operating platform for service businesses, built with a long-term vision of becoming a global technology ecosystem.',
};

export const FOUNDER_PROFILE = {
  title: 'A builder who started from first principles.',
  paragraphs: [
    'Ali Sina Moradi is the founder and Chief Executive Officer of Vireek, an AI-powered business operating platform that brings communication, customer management, scheduling, finance, marketing and business intelligence together in one connected system.',
    'Born in 2007, Ali studied mathematics and physics, a foundation that shaped the way he approaches every problem: break it down, understand how its parts connect, and build the simplest system that solves it completely. That systems-first way of thinking runs through everything Vireek does.',
    'Ali did not follow a traditional corporate path. Instead of waiting for a job title or permission to begin, he taught himself the disciplines that modern technology companies are built on: software development, search engine optimization, digital marketing, e-commerce and applied artificial intelligence. He then combined those skills into a single ambition and began building Vireek in 2026.',
    "As Founder and CEO, Ali leads the company's vision, product direction and long-term strategy, and remains closely involved in how the platform is designed and built.",
  ],
  facts: [
    { label: 'Role', value: 'Founder & CEO, Vireek' },
    { label: 'Born', value: '2007' },
    { label: 'Education', value: 'Diploma in Mathematics & Physics' },
    { label: 'Started Vireek', value: '2026' },
    { label: 'Focus', value: 'AI, automation and business operating systems' },
  ],
};

export const FOUNDER_STORY = {
  title: 'Why Vireek exists.',
  chapters: [
    {
      title: 'The problem hiding in plain sight',
      paragraphs: [
        'Service businesses are the backbone of everyday life. The people who repair a heating system in the middle of the night, fix a burst pipe, rewire a home, repair a roof or restore a property after a flood have real expertise, real teams and real demand.',
        'Yet behind many of these businesses sits an operation held together by disconnected tools and constant manual effort. Calls are handled in one system. Appointments live in another. Technicians are coordinated through phone calls and text messages. Customer details sit in a separate CRM, finances in accounting software, and marketing in yet another platform. Each tool solves a small piece of the puzzle, but none of them talk to each other, and the business owner is left to be the connection between all of them.',
      ],
    },
    {
      title: 'The cost nobody sees',
      paragraphs: [
        'The most painful part of this fragmentation is what it quietly costs.',
        'A phone rings while the technician is under a sink, and nobody answers. A customer with an urgent problem calls the next company on the list. A lead is forgotten. An estimate sits unanswered. A payment goes unchased. None of it shows up on any report, so the business never sees how much revenue slipped away.',
        'At the same time, owners and office teams spend large parts of their day on repetitive administration: scheduling, following up, resolving small operational issues and chasing payments. Dispatchers struggle to match the right technician with the right job. Technicians often lack the information, equipment guidance or parts they need in the moment. Customers wait for answers. And owners rarely have a clear, real-time picture of performance, profitability and opportunity.',
        'These are not separate problems. They are symptoms of one larger problem: businesses lack a unified, intelligent operating infrastructure that connects their people, customers, processes, finances and decisions.',
      ],
    },
    {
      title: 'The opportunity',
      paragraphs: [
        'Existing solutions tend to address one piece at a time. Adding another tool to the pile does not remove complexity; it adds to it.',
        'Ali saw an opportunity bigger than a better CRM, a smarter scheduler or a more capable AI receptionist: to build a single platform in which the essential functions of a business work together, share information, automate routine work and help the owner make better decisions.',
        'Artificial intelligence made that vision newly practical. Natural-language AI can now answer a call, understand what a customer needs, capture the details and book the appointment. Automation can carry a job from first contact to final payment. Intelligence layered on top can show an owner what is happening, what is at risk and what to do next.',
      ],
    },
    {
      title: 'The decision to build',
      paragraphs: [
        'In 2026, Ali made the decision to build Vireek.',
        'He began with one of the most immediate and measurable problems in the industry: missed calls and lost opportunities. An AI voice receptionist became the starting point because its value is easy to see. The first answered call is the first recovered customer.',
        'From that foundation, the vision expanded step by step into a complete operating platform connecting communication, customer management, scheduling, dispatch, workforce coordination, financial operations, marketing intelligence and business decision-making.',
      ],
    },
    {
      title: 'Bigger than one industry',
      paragraphs: [
        "Ali's conviction is that disconnected operations, fragmented technology and inefficient processes are not unique to home services. They exist across industries, economies and markets around the world.",
        'Vireek begins with one focused industry and is designed, from the first line of code, to carry its shared technology foundation into others over time.',
      ],
    },
  ],
};

export const FOUNDER_QUOTE =
  'Businesses deserve more than disconnected tools. They deserve an intelligent, interconnected ecosystem that helps them operate, compete, innovate, and grow.';

export const FOUNDER_VISION = {
  title: 'What we are here to do.',
  vision:
    'To build a globally recognized technology company whose interconnected ecosystem helps businesses and industries around the world operate, compete, innovate and grow, without unnecessary complexity holding them back.',
  mission:
    'To give every business an intelligent, unified operating infrastructure that automates repetitive work, connects its people, customers and finances, and turns everyday information into better decisions.',
  purpose:
    'To give business owners their time, their revenue and their clarity back, so they can spend their energy on the work they are truly great at.',
  biggerPicture:
    'Vireek aims to move progressively from solving individual business problems, to connecting entire business operations, to connecting organizations and industries through a unified technological ecosystem.',
  success:
    'Success is measured by the time, revenue and peace of mind our customers gain, and by the lasting value we build for every business, partner and community connected to Vireek.',
  values: [
    { title: 'Simplicity', body: "Fewer tools, less complexity. If a feature makes a business owner's day harder, it does not belong in Vireek." },
    { title: 'Intelligence', body: 'Automation and AI that genuinely help, doing real work and surfacing what matters rather than adding noise.' },
    { title: 'Reliability', body: 'Technology a business can depend on when the phone rings at 2 a.m. and a customer needs an answer.' },
    { title: 'Honesty', body: 'We say what the platform does today, and what we are still building. Trust is earned by being accurate.' },
    { title: 'Long-term thinking', body: 'We build for durable value over quick wins, and make decisions we will be proud of in ten years.' },
    { title: 'Customer success', body: "Our growth follows our customers' growth. We succeed only when the businesses we serve do." },
  ],
};

export const FOUNDER_JOURNEY = {
  title: 'From one idea to an operating platform.',
  intro:
    "Vireek's journey so far has been one of steady, deliberate expansion: start with a single, concrete problem, solve it well, then connect the next piece.",
  milestones: [
    {
      when: '2026',
      title: 'Foundation: the vision takes shape',
      body: 'Ali defines Vireek as an AI-powered operating platform for home-service businesses and begins building the core technology infrastructure. The first concept is an AI voice receptionist that captures incoming calls, responds to customers, generates leads and books appointments. Development quickly extends toward CRM, customer management, scheduling and operational workflows.',
    },
    {
      when: '2026',
      title: 'Platform expansion: from receptionist to operating platform',
      body: 'The product grows well beyond voice. Work begins across dispatch management, technician coordination and customer lifecycle management, alongside financial operations such as estimates, invoicing, payment collection, profitability tracking and revenue recovery. Marketing intelligence, business analytics and AI-powered decision support follow, together with integrations and enterprise-oriented infrastructure.',
    },
    {
      when: '2026',
      title: 'Industry focus: built for the way each trade works',
      body: "The platform's focus widens across HVAC, plumbing, electrical, roofing, restoration and other home-service sectors, with specialized workflows for each. Multi-location and franchise management, mobile capabilities, automation, and an API and integration architecture extend the platform's reach.",
    },
    {
      when: 'Next',
      title: 'Global expansion: new markets, new industries',
      body: 'Entry into the United States as the core market, followed by international expansion and, over time, additional industries and a growing portfolio of products and brands built on shared infrastructure.',
    },
  ],
  lessonsTitle: 'Challenges and lessons',
  lessonsIntro: 'Building a company without a traditional corporate background means learning by doing, and that has shaped how Vireek is built.',
  lessons: [
    { title: 'Start narrow, then connect.', body: 'The strongest platforms begin with one problem that is painful and measurable. For Vireek, that problem was missed calls.' },
    { title: 'Depth beats breadth.', body: 'Each industry has its own vocabulary, pricing and workflows. Real value comes from understanding them, not from a one-size-fits-all product.' },
    { title: 'Be precise about what is ready.', body: "Some capabilities are live, some are in development and some are long-term ambition. Keeping those clearly separated protects customers and the company's credibility." },
    { title: 'Systems over heroics.', body: 'A business that depends on one person remembering everything cannot scale. Neither can a software company.' },
  ],
};

export const FOUNDER_EXPERTISE = {
  title: 'The skills behind the platform.',
  intro:
    "Vireek sits at the intersection of technology, marketing and operations. Ali's self-directed path across these disciplines is what allows him to see a business as one whole system rather than a set of separate departments.",
  skills: [
    { title: 'Artificial Intelligence', body: 'Applied AI, voice automation and intelligent business systems that do useful work, not just demonstrations.' },
    { title: 'Software Development', body: 'Designing, building and debugging software and platform architecture from the ground up.' },
    { title: 'Search & Organic Growth', body: 'Google search optimization and the discipline of earning customers through visibility and trust.' },
    { title: 'Digital Marketing', body: 'Acquisition, conversion and brand building, with a focus on measurable results and attribution.' },
    { title: 'E-commerce', body: 'Hands-on understanding of online commerce, including Amazon private label and wholesale models.' },
    { title: 'Product Strategy', body: 'Turning real business problems into scalable technology, and deciding what to build and what not to build.' },
  ],
  credentials: [
    { title: 'Education', body: "High school diploma in Mathematics and Physics, building the analytical and logical foundation behind Ali's engineering mindset." },
    { title: 'Self-directed expertise', body: 'Self-taught across software development, SEO, digital marketing, e-commerce and applied artificial intelligence.' },
    { title: 'Founder of Vireek', body: 'Leads the vision, product direction and strategy of an AI operating platform for service businesses.' },
  ],
};

export const FOUNDER_PHILOSOPHY = {
  title: 'How Ali thinks, decides and leads.',
  intro: "Ali leads with a builder's mindset: understand the problem deeply, build the simplest system that solves it, then improve it relentlessly.",
  principles: [
    { title: 'Technology should serve people', body: 'Every feature at Vireek must do at least one of three things: save time, recover revenue or improve a decision. If it does none of them, it is not worth building.' },
    { title: 'Focus before expansion', body: 'Win one industry completely, then carry the shared foundation into the next. Ambition is a direction, not an excuse to spread thin.' },
    { title: 'Connection is the advantage', body: "Vireek's positioning is a unified platform rather than a collection of separate tools. Each new capability should strengthen everything already there." },
    { title: 'Customer-first decisions', body: "Decisions begin with the business owner's real day: the call they missed, the job they could not schedule, the invoice they have not sent." },
    { title: 'Long-term value and honest communication', body: 'Durable value over quick wins. Clear, accurate communication with customers, partners and the team, including about what is not finished yet.' },
    { title: 'Learn continuously', body: 'Technology and markets change quickly. The teams and products that keep learning are the ones that last.' },
  ],
  technology:
    'AI should not replace the human relationships at the heart of service businesses. It should remove the repetitive work around them, so people can spend more time on what only people can do.',
  culture:
    'A culture built on ownership, clarity and accountability. People who take responsibility for outcomes, communicate openly, move quickly without cutting corners, and care about the businesses their work supports. High standards, low ego, and a shared understanding of why the work matters.',
};

export const FOUNDER_FUTURE = {
  title: 'The road ahead.',
  intro:
    "Vireek's ambition is far larger than another software product. The long-term goal is to build a major global technology company with an expanding ecosystem of interconnected products, services and industry-specific platforms.",
  phases: [
    {
      range: '2027 to 2031',
      title: 'Establish and expand',
      points: [
        'Establish Vireek as a leading AI operating platform for home-service businesses, starting in the United States.',
        'Deepen AI voice, CRM, scheduling, dispatch, finance, marketing and business intelligence capabilities.',
        'Strengthen enterprise, franchise and multi-location solutions, integrations and APIs.',
        'Expand into Canada, the United Kingdom and Australia, then selected European markets.',
        'Build scalable, secure and compliant international infrastructure, including privacy, reliability and data-residency capabilities.',
      ],
    },
    {
      range: '2032 to 2036',
      title: 'Become an ecosystem',
      points: [
        'Expand into additional industries such as construction, manufacturing, logistics, retail, financial technology, healthcare-related business operations, energy, agriculture, real estate, hospitality and professional services.',
        'Build interconnected products, platforms and specialized brands on shared AI infrastructure.',
        'Develop industry-specific AI platforms while sharing technology, integrations and intelligence across the ecosystem.',
        'Form strategic partnerships with enterprises, technology companies, industry leaders and distribution partners.',
        'Grow into a globally recognized multi-industry technology company.',
      ],
    },
  ],
  expansionTitle: 'International expansion, in phases',
  expansion: [
    { range: 'Phase 1', title: 'United States', points: ['The initial core market.'] },
    { range: 'Phase 2', title: 'Canada, the United Kingdom and Australia', points: [] },
    { range: 'Phase 3', title: 'Germany, France, the Netherlands and further European markets', points: [] },
    { range: 'Phase 4', title: 'The Middle East, Asia-Pacific and Latin America', points: [] },
  ],
  readiness:
    'Each market will be entered on a readiness basis. Local language, currency, payments, taxes, privacy rules and business practices come first. Launching in one country never assumes readiness for the next.',
  layers: [
    { title: 'Business Operating Infrastructure', body: 'The technology businesses need to manage operations, customers, employees, finances, workflows and growth.' },
    { title: 'Intelligent Technology Infrastructure', body: 'AI, automation, data intelligence, decision support, integrations and connected digital services.' },
    { title: 'Global Industry Ecosystem', body: 'An expanding network of products, platforms, brands, partners and specialized solutions across industries and countries.' },
  ],
  layersClosing: 'Each new product, industry and market is intended to strengthen the value of the entire platform.',
  disclaimer:
    'Long-term goals describe Vireek\u2019s strategic ambition. They are not a claim that the company currently operates in all of these industries or markets.',
};

export const FOUNDER_BUILD = {
  title: 'What Ali is building.',
  intro: 'Vireek brings the essential functions of a service business into one connected platform.',
  items: [
    { title: 'AI Voice Receptionist', body: 'Answers calls around the clock, understands customer needs, captures leads, books appointments, escalates urgent issues to people, and provides transcripts and summaries of every conversation.' },
    { title: 'CRM & Customer Management', body: 'One profile per customer with full interaction history, lead and pipeline tracking, automated notifications, reviews, referrals and retention tools.' },
    { title: 'Scheduling, Dispatch & Workforce', body: 'Intelligent scheduling, AI-assisted technician assignment, route optimization, live ETAs and emergency or after-hours coverage.' },
    { title: 'Finance & Profitability', body: 'Estimates, invoicing, payments, job-level profitability, cash-flow insight, payment reminders and revenue recovery.' },
    { title: 'Business Intelligence', body: 'AI-powered insight into performance, growth and risk, with clear recommendations on what to do next.' },
    { title: 'Marketing & Growth', body: 'Lead capture, automated follow-ups, campaign attribution and retention tools that turn attention into revenue.' },
    { title: 'Equipment, Inventory & Risk', body: 'Equipment lifecycle tracking, parts and inventory management, warranty tracking and failure-risk insight.' },
    { title: 'Enterprise & Integrations', body: 'Multi-location and franchise management, public APIs, webhooks, and connections to the accounting, calendar and business software companies already use.' },
  ],
  industriesTitle: 'Industries served first',
  industries: [
    'HVAC', 'Plumbing', 'Electrical', 'Roofing', 'Restoration', 'Locksmith', 'Pest control', 'Landscaping',
    'Cleaning', 'Pool services', 'Appliance repair', 'Solar', 'Painting',
  ],
  note: 'Capabilities are at different stages: some are live, some are in development. Check the product pages and the roadmap for what is available today.',
};

export const FOUNDER_FAQ: readonly FounderFaq[] = [
  { q: 'Who is Ali Sina Moradi?', a: 'Ali Sina Moradi is the founder and CEO of Vireek, an AI-powered business operating platform for service businesses. He began building Vireek in 2026.' },
  { q: 'What does Vireek do?', a: 'Vireek unifies AI call answering, CRM, scheduling, dispatch, financial management, marketing and business intelligence into one connected platform, so service businesses can capture more revenue and run with less manual work.' },
  { q: 'Which industries does Vireek serve?', a: 'The initial focus is home services, including HVAC, plumbing, electrical, roofing, restoration and similar trades. The long-term vision is to expand across additional industries over time.' },
  { q: 'Why did Ali start Vireek?', a: 'He saw that capable service businesses lose revenue and time because their tools are disconnected, starting with calls that go unanswered. Vireek is his answer: one intelligent platform instead of many separate ones.' },
  { q: 'Is Vireek just an AI receptionist?', a: 'No. The AI voice receptionist is where Vireek started, but the platform is designed as a complete business operating system covering customers, scheduling, finance, marketing and intelligence.' },
  { q: 'Where does Vireek plan to expand?', a: 'The United States is the initial core market, followed by Canada, the United Kingdom, Australia and selected European countries, with further regions explored as readiness allows.' },
  { q: 'How can I contact Ali or the Vireek team?', a: 'For business, media, speaking, partnership and investor inquiries, email ali@vireek.com.' },
];

export const FOUNDER_MESSAGE = {
  title: 'A personal commitment.',
  paragraphs: [
    'Vireek started with a simple observation: good businesses lose opportunities not because they lack skill, but because they lack connected systems.',
    'I am building Vireek to change that.',
    'My commitment to our customers is a platform that is practical, reliable and constantly improving, one that earns its place in your day by saving you time and recovering revenue you would otherwise have lost.',
    'My commitment to our partners is transparency and genuine, long-term collaboration.',
    'And my commitment to everyone following this journey is to build with quality, honesty and ambition, and to always tell you plainly where we are and where we are going.',
    'I am young, and I did not take the traditional path. I believe that is an advantage: it means I question assumptions, I learn fast, and I build from first principles. The responsibility of building Vireek is one I take seriously every day.',
    'This is only the beginning.',
  ],
  signature: ['Ali Sina Moradi', 'Founder & CEO, Vireek'],
};

export const FOUNDER_CONTACT = {
  title: "Let's talk.",
  intro:
    'Whether you are a business owner, partner, investor or member of the press, Ali welcomes thoughtful conversations about where technology and business are heading.',
  topics: ['Business inquiries', 'Media and speaking inquiries', 'Strategic partnerships', 'Investor relations'],
};

/** In-page navigation. `id` values must match the section ids rendered by FounderPage. */
export const FOUNDER_SECTIONS = [
  { id: 'profile', label: 'Profile' },
  { id: 'story', label: 'Story' },
  { id: 'vision', label: 'Vision & values' },
  { id: 'journey', label: 'Journey' },
  { id: 'expertise', label: 'Expertise' },
  { id: 'philosophy', label: 'Leadership' },
  { id: 'future', label: 'Road ahead' },
  { id: 'building', label: 'What we build' },
  { id: 'faq', label: 'FAQ' },
  { id: 'connect', label: 'Connect' },
] as const;
