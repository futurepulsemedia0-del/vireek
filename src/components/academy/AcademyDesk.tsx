import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, GraduationCap } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { CourseOutline } from '@/components/academy/CourseOutline';
import { LessonPlayer } from '@/components/academy/LessonPlayer';
import { ProgressMeter } from '@/components/academy/ProgressMeter';
import type { AcademyLesson } from '@/lib/academy';
import { LESSON_GUIDES } from '@/lib/academyGuide';
import { LESSONS, courseOf, nextLessonAfter } from '@/lib/academyProgress';

interface AcademyDeskProps {
  lesson: AcademyLesson;
  /** True when the reader picked this lesson (it is in the URL), so the view should move to it. */
  requested: boolean;
  signedIn: boolean;
  completed: ReadonlySet<string>;
  saving: boolean;
  loadFailed: boolean;
  onRetry: () => void;
  onComplete: (lessonId: string) => void;
}

export function AcademyDesk({
  lesson,
  requested,
  signedIn,
  completed,
  saving,
  loadFailed,
  onRetry,
  onComplete,
}: AcademyDeskProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const article = useRef<HTMLElement>(null);
  const shownId = useRef<string | null>(requested ? null : lesson.id);

  useEffect(() => {
    if (shownId.current === lesson.id) return;
    shownId.current = lesson.id;
    heading.current?.focus({ preventScroll: true });
    // Scroll to the top of the article so the player stays in view, not just the title under it.
    article.current?.scrollIntoView?.({ block: 'start' });
  }, [lesson.id]);

  const done = completed.has(lesson.id);
  const next = nextLessonAfter(lesson.id);
  const guide = LESSON_GUIDES[lesson.id];
  const allDone = completed.size === LESSONS.length;

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-nav text-sm font-semibold text-accent-graphic">Vireek Academy</p>
          <h1 className="mt-1 text-3xl text-text-primary sm:text-4xl">Learn Vireek at your own pace.</h1>
        </div>
        {!loadFailed && <ProgressMeter completed={completed} />}
      </div>

      {loadFailed && (
        <div role="alert" className="mt-6 flex flex-wrap items-center gap-3 rounded-surface border border-border bg-bg-secondary p-4">
          <p className="flex-1 text-sm text-text-primary">
            Your saved progress could not be loaded. You can keep watching while you retry.
          </p>
          <Button variant="secondary" onClick={onRetry}>
            Try again
          </Button>
        </div>
      )}

      <div className="mt-8 grid items-start gap-8 lg:grid-cols-3">
        <article ref={article} className="min-w-0 scroll-mt-24 lg:col-span-2">
          <LessonPlayer lesson={lesson} />
          <p className="mt-6 font-nav text-xs font-semibold text-text-muted">
            {courseOf(lesson.id)?.title} · {lesson.minutes} min
          </p>
          <h2 ref={heading} tabIndex={-1} className="mt-1 text-2xl text-text-primary outline-none sm:text-3xl">
            {lesson.title}
          </h2>
          <p className="mt-2 text-lg text-text-secondary">{lesson.description}</p>

          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
            {done && !saving ? (
              <p className="inline-flex min-h-11 items-center gap-2 font-nav text-sm font-semibold text-success">
                <Check aria-hidden="true" className="icon-sm" /> Completed
              </p>
            ) : (
              !loadFailed && (
                <Button loading={saving} loadingLabel="Saving lesson" onClick={() => onComplete(lesson.id)}>
                  <Check aria-hidden="true" className="icon-sm" /> Mark lesson complete
                </Button>
              )
            )}
            {next && (
              <ButtonLink variant="secondary" size="sm" to={{ search: `?lesson=${next.id}` }}>
                Next: {next.title} <ArrowRight aria-hidden="true" className="icon-sm shrink-0" />
              </ButtonLink>
            )}
          </div>

          {!signedIn && (
            <p className="mt-4 text-sm text-text-secondary">
              <Link to="/signup" className="font-semibold text-accent underline">
                Create a free account
              </Link>{' '}
              to save your progress and earn a certificate.
            </p>
          )}

          {guide && (
            <section aria-labelledby="lesson-steps" className="mt-8 border-t border-border pt-6">
              <h3 id="lesson-steps" className="text-base font-bold text-text-primary">
                In this lesson
              </h3>
              <ol className="mt-3 space-y-3">
                {guide.steps.map((step, index) => (
                  <li key={step} className="flex gap-4">
                    <span aria-hidden="true" className="w-4 shrink-0 font-nav text-sm font-semibold text-accent-graphic">
                      {index + 1}
                    </span>
                    <span className="text-base text-text-secondary">{step}</span>
                  </li>
                ))}
              </ol>
              <p className="mt-5 flex flex-wrap gap-x-6 gap-y-2 font-nav text-sm font-semibold">
                {signedIn && (
                  <Link to={guide.screen.to} className="focus-ring inline-flex min-h-11 items-center text-accent underline">
                    {guide.screen.label}
                  </Link>
                )}
                <Link to="/onboarding-guide" className="focus-ring inline-flex min-h-11 items-center text-accent underline">
                  Written onboarding guide
                </Link>
              </p>
            </section>
          )}
        </article>

        <aside className="space-y-4">
          <CourseOutline activeId={lesson.id} completed={completed} />
          <div className="flex gap-3 rounded-surface bg-bg-tertiary p-4">
            <GraduationCap aria-hidden="true" className="icon-lg shrink-0 text-accent-graphic" />
            <div>
              <p className="font-nav text-sm font-bold text-text-primary">Certificate of completion</p>
              {signedIn && allDone && !saving ? (
                <ButtonLink className="mt-3" size="sm" to="/academy/certificate">
                  Get your certificate
                </ButtonLink>
              ) : (
                <p className="mt-1 text-sm text-text-secondary">
                  {signedIn ? `Complete all ${LESSONS.length} lessons to unlock it.` : 'Available to signed-in learners.'}
                </p>
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
