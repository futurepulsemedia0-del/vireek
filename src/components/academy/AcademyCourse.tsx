import { Link } from 'react-router-dom';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { courseMinutes } from '@/lib/academyHome';
import type { LearnCourse } from '@/lib/learnCourses';

/** Public outline of a role course. Quizzes and saved scores stay on the signed-in /dashboard/learn screen. */
export function AcademyCourse({ course }: { course: LearnCourse }) {
  return (
    <div className="mx-auto max-w-3xl">
      <Link to={{ search: '' }} className="focus-ring inline-flex min-h-11 items-center text-sm text-accent underline">All of Vireek Academy</Link>
      <h1 className="mt-3 text-display-xl text-text-primary">{course.title}</h1>
      <p className="mt-4 text-copy-lg text-text-secondary">{course.summary}</p>
      <p className="mt-3 text-sm text-text-muted">{course.audience} {course.modules.length} modules, {courseMinutes(course)} min.</p>
      <ol className="mt-8 border-t border-text-primary">
        {course.modules.map((module) => (
          <li key={module.id} className="border-b border-border">
            <details className="group">
              <summary className="focus-ring flex min-h-16 cursor-pointer items-center justify-between gap-4 py-4">
                <span className="font-display text-xl text-text-primary">{module.title}</span>
                <span className="shrink-0 text-xs text-text-muted">{module.minutes} min</span>
              </summary>
              <ol className="list-decimal space-y-2 pb-5 ps-5 text-base text-text-secondary">
                {module.steps.map((step) => <li key={step}>{step}</li>)}
              </ol>
            </details>
          </li>
        ))}
      </ol>
      <ButtonLink className="mt-8" to="/dashboard/learn">Sign in to take the quizzes</ButtonLink>
    </div>
  );
}
