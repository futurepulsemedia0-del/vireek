/** Four reader-facing tabs that group the seven blog categories. Category URLs stay unchanged. */
export const BLOG_TOPICS = [
  { id: 'calls', name: 'Calls & AI', categories: ['missed-calls', 'ai-receptionist'] },
  { id: 'trades', name: 'Trade Playbooks', categories: ['trade-playbooks'] },
  { id: 'operations', name: 'Operations', categories: ['operations', 'integrations', 'compliance', 'templates'] },
] as const;

export type BlogTopic = (typeof BLOG_TOPICS)[number];

export const getTopic = (id: string | null): BlogTopic | undefined => BLOG_TOPICS.find((t) => t.id === id);

export const topicOfCategory = (slug: string): BlogTopic | undefined =>
  BLOG_TOPICS.find((t) => (t.categories as readonly string[]).includes(slug));
