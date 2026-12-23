import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { ACADEMY_COURSES } from '@/lib/academy';
import { LESSONS, totalMinutes } from '@/lib/academyProgress';

export function AcademySyllabus() {
  return (
    <div className="mx-auto max-w-6xl">
      <div className="grid items-center gap-10 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <p className="font-nav text-sm font-semibold text-accent-graphic">Vireek Academy · Free training</p>
          <h1 className="mt-3 text-4xl text-text-primary sm:text-6xl">Learn Vireek, one short lesson at a time.</h1>
          <p className="mt-5 text-lg text-text-secondary sm:text-xl">
            {LESSONS.length} lessons covering setup and the daily work, with a certificate of completion at the end.
          </p>
          <div className="mt-7 flex flex-col gap-3 sm:flex-row">
            <ButtonLink to={{ search: `?lesson=${LESSONS[0].id}` }}>
              Start lesson 1 <ArrowRight aria-hidden="true" className="icon-sm" />
            </ButtonLink>
            <ButtonLink variant="secondary" to="/onboarding-guide">
              Read the written guide
            </ButtonLink>
          </div>
          <p className="mt-5 font-nav text-sm text-text-muted">
            {ACADEMY_COURSES.length} courses · {LESSONS.length} lessons · {totalMinutes(LESSONS)} minutes · Self-paced
          </p>
        </div>

        <figure className="rounded-surface border border-border bg-bg-secondary p-3 lg:col-span-2">
          <div className="border border-border-strong px-6 py-10 text-center">
            <p className="font-nav text-xs font-semibold uppercase tracking-widest text-text-muted">
              Certificate of completion
            </p>
            <span aria-hidden="true" className="mx-auto mt-4 block h-0.5 w-10 bg-accent-graphic" />
            <p className="mt-4 text-3xl text-text-primary">Vireek Academy</p>
            <p className="mt-4 text-sm text-text-muted">This certifies that</p>
            <p className="mt-1 text-2xl italic text-accent-graphic">Your company</p>
            <p className="mt-3 text-sm text-text-muted">has completed all {LESSONS.length} lessons.</p>
          </div>
          <figcaption className="sr-only">Preview of the certificate</figcaption>
        </figure>
      </div>

      {ACADEMY_COURSES.map((course, courseIndex) => (
        <section key={course.slug} className="mt-16 grid gap-6 border-t border-text-primary pt-6 lg:grid-cols-3 lg:gap-16">
          <div>
            <p className="font-nav text-sm font-semibold text-text-muted">Part {courseIndex + 1}</p>
            <h2 className="mt-1 text-3xl text-text-primary">{course.title}</h2>
            <p className="mt-3 text-base text-text-secondary">{course.summary}</p>
          </div>
          <ol className="lg:col-span-2">
            {course.lessons.map((lesson) => (
              <li key={lesson.id} className="border-b border-border">
                <Link to={{ search: `?lesson=${lesson.id}` }} className="focus-ring group !no-underline flex min-h-16 items-center gap-4 py-3">
                  <span aria-hidden="true" className="w-6 shrink-0 font-nav text-sm font-semibold text-accent-graphic">
                    {String(LESSONS.findIndex((l) => l.id === lesson.id) + 1).padStart(2, '0')}
                  </span>
                  <span className="min-w-0 flex-1 text-lg text-text-primary group-hover:underline sm:text-xl">
                    {lesson.title}
                  </span>
                  <span className="shrink-0 font-nav text-xs text-text-muted">{lesson.minutes} min</span>
                </Link>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}
