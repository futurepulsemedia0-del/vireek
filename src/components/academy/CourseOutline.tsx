import { Link } from 'react-router-dom';
import { Check } from 'lucide-react';
import { ACADEMY_COURSES } from '@/lib/academy';
import { LESSONS, totalMinutes } from '@/lib/academyProgress';

interface CourseOutlineProps {
  activeId: string;
  completed: ReadonlySet<string>;
}

export function CourseOutline({ activeId, completed }: CourseOutlineProps) {
  return (
    <nav aria-label="Course lessons" className="rounded-surface border border-border bg-bg-secondary p-3">
      {ACADEMY_COURSES.map((course) => (
        <section key={course.slug} className="border-border [&+section]:mt-3 [&+section]:border-t [&+section]:pt-3">
          <div className="flex items-baseline justify-between gap-3 px-3 py-2">
            <h3 className="text-sm font-bold text-text-primary">{course.title}</h3>
            <p className="shrink-0 font-nav text-xs text-text-muted">
              {course.lessons.filter((l) => completed.has(l.id)).length}/{course.lessons.length} ·{' '}
              {totalMinutes(course.lessons)} min
            </p>
          </div>
          <ol>
            {course.lessons.map((lesson) => {
              const active = lesson.id === activeId;
              const done = completed.has(lesson.id);
              return (
                <li key={lesson.id}>
                  <Link
                    to={{ search: `?lesson=${lesson.id}` }}
                    aria-current={active ? 'true' : undefined}
                    className={`focus-ring !no-underline flex min-h-12 items-center gap-3 rounded-control px-3 py-2 ${
                      active ? 'bg-accent-subtle' : 'hover:bg-bg-tertiary'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border font-nav text-xs font-semibold ${
                        done
                          ? 'border-accent bg-accent-subtle text-text-primary'
                          : active
                            ? 'border-2 border-accent text-text-primary'
                            : 'border-border text-text-muted'
                      }`}
                    >
                      {done ? <Check className="icon-sm" /> : LESSONS.findIndex((l) => l.id === lesson.id) + 1}
                    </span>
                    <span className={`min-w-0 flex-1 font-nav text-sm text-text-primary ${active ? 'font-bold' : ''}`}>
                      {lesson.title}
                      {done && <span className="sr-only"> (completed)</span>}
                    </span>
                    <span className="shrink-0 font-nav text-xs text-text-muted">{lesson.minutes} min</span>
                  </Link>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </nav>
  );
}
