import { describe, expect, it } from 'vitest';
import { BLOG_CATEGORIES } from '@/lib/blogContent';
import { BLOG_TOPICS, getTopic, topicOfCategory } from '@/lib/blogTopics';

describe('blog topics', () => {
  it('puts every category in exactly one topic', () => {
    for (const c of BLOG_CATEGORIES) {
      expect(BLOG_TOPICS.filter((t) => (t.categories as readonly string[]).includes(c.slug))).toHaveLength(1);
      expect(topicOfCategory(c.slug)).toBeDefined();
    }
  });
  it('ignores unknown ids', () => {
    expect(getTopic('nope')).toBeUndefined();
    expect(getTopic(null)).toBeUndefined();
  });
});
