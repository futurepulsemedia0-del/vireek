// Data for the Academy home page, derived from the two course catalogues so the page cannot drift from them.
import { ACADEMY_COURSES } from '@/lib/academy';
import { LEARN_COURSES, getCourse, type LearnCourse } from '@/lib/learnCourses';

export const VIDEO_LESSONS = ACADEMY_COURSES.flatMap((course) => course.lessons);

export interface SearchHit {
  id: string;
  title: string;
  kind: string;
  minutes: number;
  search: string;
  text: string;
}

const INDEX: readonly SearchHit[] = [
  ...VIDEO_LESSONS.map((l) => ({
    id: l.id,
    title: l.title,
    kind: 'Video lesson',
    minutes: l.minutes,
    search: `?lesson=${l.id}`,
    text: `${l.title} ${l.description}`.toLowerCase(),
  })),
  ...LEARN_COURSES.flatMap((c) =>
    c.modules.map((m) => ({
      id: m.id,
      title: m.title,
      kind: c.title,
      minutes: m.minutes,
      search: `?course=${c.slug}`,
      text: `${m.title} ${m.screen} ${m.objectives.join(' ')}`.toLowerCase(),
    })),
  ),
];

const STOP_WORDS = new Set(['how', 'the', 'and', 'for', 'can', 'what', 'with', 'does', 'from', 'you', 'your', 'set']);

/** Ranks by the number of query words found, so a full question still finds its lesson. */
export function searchAcademy(query: string, limit = 6): SearchHit[] {
  const words = query.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOP_WORDS.has(w));
  if (words.length === 0) return [];
  return INDEX.map((hit) => ({ hit, score: words.filter((w) => hit.text.includes(w)).length }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((r) => r.hit);
}

export const courseFromParam = (slug: string | null): LearnCourse | undefined => (slug ? getCourse(slug) : undefined);
export const courseMinutes = (course: LearnCourse): number => course.modules.reduce((sum, m) => sum + m.minutes, 0);
