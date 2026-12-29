import { useSearchParams } from 'react-router-dom';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { BackButton } from '@/components/ui/BackButton';
import { CookieConsent } from '@/components/CookieConsent';
import { AcademyDesk } from '@/components/academy/AcademyDesk';
import { AcademyHome } from '@/components/academy/AcademyHome';
import { AcademyCourse } from '@/components/academy/AcademyCourse';
import { AcademyFooter } from '@/components/academy/AcademyFooter';
import { courseFromParam } from '@/lib/academyHome';
import { useAuth } from '@/contexts/AuthContext';
import { useAcademyProgress } from '@/hooks/useAcademyProgress';
import { findLessonById, firstIncompleteLesson } from '@/lib/academyProgress';
import { useSEO } from '@/lib/seo';
import { academyCanonical, currentAcademyMode } from '@/lib/academyHost';
import { academyTrackUrl } from '@/lib/academyRoutes';

/**
 * /academy has two views on one URL:
 *  - visitors see the syllabus until they open a lesson (?lesson=<id>);
 *  - signed-in learners land on the lesson desk at their first unfinished lesson.
 */
export function AcademyHubPage() {
  useSEO({
    title: 'Vireek Academy — Free Video Training & Certification',
    description:
      'Self-paced video lessons covering onboarding, the dashboard, and getting the most out of Sarah — with a completion certificate at the end.',
        canonical: academyCanonical(),
  });

  const { user, loading: authLoading } = useAuth();
  const { status, completed, isSaving, markComplete, retry } = useAcademyProgress(user?.id ?? null);
  const [params, setParams] = useSearchParams();

  const requested = findLessonById(params.get('lesson'));
  const lesson = requested ?? firstIncompleteLesson(completed);
  // Without ?lesson the default depends on saved progress, so wait for it instead of jumping afterwards.
  const waiting = authLoading || (!requested && Boolean(user) && status === 'loading');
  const course = requested ? undefined : courseFromParam(params.get('course'));
  const showHome = !course && !requested && !user && !authLoading;
  const complete = (lessonId: string) => {
    // Pin the lesson in the URL so finishing it does not move the reader to another one.
    if (!requested) setParams({ lesson: lessonId }, { replace: true });
    void markComplete(lessonId);
  };

  return (
    <>
      <Header />
      <main className="min-h-screen bg-bg-primary px-4 pb-20 pt-24 sm:px-6">
        <div className="mx-auto max-w-6xl py-6">
          <BackButton />
          {currentAcademyMode() === 'on-academy' && (
            <p className="mt-4 text-sm text-text-muted">
              Lessons you finish here are not saved.{' '}
              <a href={academyTrackUrl(params.get('lesson'))} className="focus-ring text-accent underline">
                Continue with your Vireek account
              </a>{' '}
              to save progress and earn your certificate.
            </p>
          )}
        </div>
        {course ? (
          <AcademyCourse course={course} />
        ) : waiting ? (
          <p role="status" className="mx-auto max-w-6xl py-24 font-nav text-sm text-text-muted">
            Loading your lessons…
          </p>
        ) : user || requested ? (
          <AcademyDesk
            lesson={lesson}
            requested={Boolean(requested)}
            signedIn={Boolean(user)}
            completed={completed}
            saving={isSaving(lesson.id) || status === 'loading'}
            loadFailed={status === 'error'}
            onRetry={retry}
            onComplete={complete}
          />
        ) : (
          <AcademyHome />
        )}
      </main>
      {showHome ? <AcademyFooter /> : <Footer />}
      <CookieConsent />
    </>
  );
}
