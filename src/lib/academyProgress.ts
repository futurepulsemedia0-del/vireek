import { ACADEMY_COURSES, getAllLessonIds, type AcademyCourse, type AcademyLesson } from '@/lib/academy';

export const LESSON_IDS: readonly string[] = getAllLessonIds();
export const LESSONS: readonly AcademyLesson[] = ACADEMY_COURSES.flatMap((course) => course.lessons);

const KNOWN_IDS = new Set(LESSON_IDS);
const EMBED_HOSTS = new Set(['www.youtube.com', 'www.youtube-nocookie.com', 'player.vimeo.com']);

/** False for placeholder or non-embeddable URLs, so the page never frames a broken player. */
export function hasPlayableVideo(url: string): boolean {
  if (url.includes('REPLACE_ME')) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && EMBED_HOSTS.has(parsed.hostname);
  } catch {
    return false;
  }
}

/** Drops ids that are not part of the current curriculum (renamed or removed lessons, junk rows). */
export function knownLessonIds(ids: Iterable<string>): Set<string> {
  return new Set([...ids].filter((id) => KNOWN_IDS.has(id)));
}

export function findLessonById(id: string | null): AcademyLesson | undefined {
  return LESSONS.find((lesson) => lesson.id === id);
}

export function firstIncompleteLesson(completed: ReadonlySet<string>): AcademyLesson {
  return LESSONS.find((lesson) => !completed.has(lesson.id)) ?? LESSONS[0];
}

export function nextLessonAfter(id: string): AcademyLesson | undefined {
  const index = LESSONS.findIndex((lesson) => lesson.id === id);
  return index < 0 ? undefined : LESSONS[index + 1];
}

export function courseOf(lessonId: string): AcademyCourse | undefined {
  return ACADEMY_COURSES.find((course) => course.lessons.some((lesson) => lesson.id === lessonId));
}

export function totalMinutes(lessons: readonly AcademyLesson[]): number {
  return lessons.reduce((sum, lesson) => sum + lesson.minutes, 0);
}
