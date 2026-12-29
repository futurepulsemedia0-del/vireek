import { Link } from 'react-router-dom';
import { CalendarDays, Compass, House, PhoneCall, Play, Wrench, type LucideIcon } from 'lucide-react';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { AcademySearch } from '@/components/academy/AcademySearch';
import { VIDEO_LESSONS, courseMinutes } from '@/lib/academyHome';
import { LEARN_COURSES, type LearnRole } from '@/lib/learnCourses';
import { totalMinutes } from '@/lib/academyProgress';

const PATHS: readonly { title: string; text: string; search: string; Icon: LucideIcon; tint: string; tilt: string }[] = [
  { title: 'Not sure where to start?', text: 'Begin with a tour of your dashboard', search: '?lesson=welcome', Icon: Compass, tint: 'bg-info-subtle', tilt: 'lg:-rotate-6 lg:translate-y-6' },
  { title: 'Set up', text: 'Forward your number to Vireek', search: '?lesson=call-forwarding', Icon: PhoneCall, tint: 'bg-warning-subtle', tilt: 'lg:-rotate-3 lg:translate-y-2' },
  { title: 'Owners', text: 'Team, call review, pricing and imports', search: '?course=owner', Icon: House, tint: 'bg-accent-subtle', tilt: '' },
  { title: 'Dispatchers', text: 'Board, jobs, customers and field messages', search: '?course=dispatcher', Icon: CalendarDays, tint: 'bg-success-subtle', tilt: 'lg:rotate-3 lg:translate-y-2' },
  { title: 'Technicians', text: 'Your day, schedule, shifts and truck stock', search: '?course=technician', Icon: Wrench, tint: 'bg-bg-tertiary', tilt: 'lg:rotate-6 lg:translate-y-6' },
];

// Labels only: these panels illustrate a screen and never show made-up numbers.
const PRODUCTS = [
  { title: 'Call answering', text: 'What Sarah follows on every call.', lesson: 'business-profile', tint: 'bg-warning-subtle', rows: ['Services', 'Service area', 'Emergency policy'] },
  { title: 'Dispatch Board', text: 'Follow each job from scheduled to completed.', lesson: 'dispatch-board', tint: 'bg-info-subtle', rows: ['Scheduled', 'En route', 'Completed'] },
  { title: 'Live Price Book', text: 'Give Sarah real prices to quote on calls.', lesson: 'price-book', tint: 'bg-success-subtle', rows: ['Services', 'Prices', 'Quotes on calls'] },
];

const COURSE_LOOK: Record<LearnRole, { Icon: LucideIcon; tint: string }> = {
  owner: { Icon: House, tint: 'bg-accent-subtle' },
  dispatcher: { Icon: CalendarDays, tint: 'bg-success-subtle' },
  technician: { Icon: Wrench, tint: 'bg-warning-subtle' },
};

const CARD = 'focus-ring group flex h-full flex-col overflow-hidden rounded-surface border border-border bg-bg-secondary !no-underline transition-[border-color,box-shadow] duration-base hover:border-border-strong hover:shadow-card-hover';

export function AcademyHome() {
  return (
    <div className="mx-auto max-w-6xl">
      <div className="text-center">
        <h1 className="mx-auto max-w-3xl text-display-xl text-text-primary">Learn Vireek, one short lesson at a time.</h1>
        <p className="mt-4 text-copy-lg text-text-secondary">Free training for running your service business with Vireek.</p>
        <AcademySearch />
      </div>

      <ul aria-label="Choose where to start" className="mt-14 grid gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:pb-6">
        {PATHS.map(({ title, text, search, Icon, tint, tilt }) => (
          <li key={title} className={`${tilt} transition-transform duration-slow ease-out-expo focus-within:rotate-0 focus-within:-translate-y-3 hover:rotate-0 hover:-translate-y-3 motion-reduce:transform-none motion-reduce:transition-none`}>
            <Link to={{ search }} className={`${CARD} p-2 shadow-card`}>
              <span className={`grid h-32 place-items-center rounded-surface ${tint}`}>
                <span className="grid h-20 w-20 place-items-center rounded-full bg-bg-secondary">
                  <Icon aria-hidden="true" className="h-9 w-9 text-text-primary" strokeWidth={1.5} />
                </span>
              </span>
              <span className="mt-3 block px-2 font-display text-xl leading-tight text-text-primary">{title}</span>
              <span className="block px-2 pb-3 pt-1 text-xs text-text-secondary">{text}</span>
            </Link>
          </li>
        ))}
      </ul>

      <section aria-labelledby="academy-product" className="mt-20">
        <h2 id="academy-product" className="text-display-lg text-text-primary">Dive into the product</h2>
        <ul className="mt-6 grid gap-5 md:grid-cols-3">
          {PRODUCTS.map((p) => (
            <li key={p.lesson}>
              <Link to={{ search: `?lesson=${p.lesson}` }} className={CARD}>
                <span aria-hidden="true" className={`block ps-8 pt-7 ${p.tint}`}>
                  <span className="block h-36 rounded-ss-xl bg-surface-inverse p-4">
                    {p.rows.map((row) => (
                      <span key={row} className="block border-b border-on-inverse/15 py-2 text-xs text-on-inverse">{row}</span>
                    ))}
                  </span>
                </span>
                <span className="block p-5">
                  <span className="block font-display text-2xl text-text-primary">{p.title}</span>
                  <span className="mt-2 block text-sm text-text-secondary">{p.text}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="academy-courses" className="mt-20">
        <h2 id="academy-courses" className="text-display-lg text-text-primary">Courses for your job</h2>
        <ul className="mt-6 grid gap-5 md:grid-cols-3">
          {LEARN_COURSES.map((course) => {
            const { Icon, tint } = COURSE_LOOK[course.slug];
            return (
              <li key={course.slug}>
                <Link to={{ search: `?course=${course.slug}` }} className={CARD}>
                  <span className={`grid h-32 place-items-center ${tint}`}>
                    <Icon aria-hidden="true" className="h-16 w-16 text-text-primary" strokeWidth={1} />
                  </span>
                  <span className="flex flex-1 flex-col p-5">
                    <span className="font-display text-2xl text-text-primary">{course.title}</span>
                    <span className="mb-4 mt-2 text-sm text-text-secondary">{course.summary}</span>
                    <span className="mt-auto border-t border-border pt-3 text-xs text-text-muted">
                      {course.modules.length} modules, {courseMinutes(course)} min
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="academy-videos" className="mt-20">
        <h2 id="academy-videos" className="text-display-lg text-text-primary">All lessons</h2>
        <p className="mt-2 text-base text-text-secondary">{VIDEO_LESSONS.length} lessons, {totalMinutes(VIDEO_LESSONS)} minutes, at your own pace.</p>
        <ol className="mt-6 grid border-t border-text-primary md:grid-cols-2 md:gap-x-12">
          {VIDEO_LESSONS.map((lesson) => (
            <li key={lesson.id} className="border-b border-border">
              <Link to={{ search: `?lesson=${lesson.id}` }} className="focus-ring group flex min-h-20 items-center gap-4 py-4 !no-underline">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-border-strong">
                  <Play aria-hidden="true" className="icon-sm text-accent-graphic" />
                </span>
                <span className="min-w-0 flex-1 font-display text-xl text-text-primary group-hover:underline">{lesson.title}</span>
                <span className="shrink-0 text-xs text-text-muted">{lesson.minutes} min</span>
              </Link>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="academy-certificate" className="mt-20 flex flex-col items-center rounded-surface bg-bg-tertiary px-6 py-14 text-center">
        <h2 id="academy-certificate" className="text-display-lg text-text-primary">Finish the lessons, keep the certificate</h2>
        <p className="mt-3 max-w-xl text-base text-text-secondary">Create a free account to save your progress and earn a certificate of completion.</p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <ButtonLink to="/signup">Create free account</ButtonLink>
          <ButtonLink variant="secondary" to="/onboarding-guide">Read the written guide</ButtonLink>
        </div>
      </section>
    </div>
  );
}
