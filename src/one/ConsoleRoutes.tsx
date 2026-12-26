import { Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { STAFF_ROUTES } from 'virtual:staff-routes';
import { routeLazy } from '@/lib/routeLazy';
import { ConsoleGate } from './ConsoleGate';
import { ConsoleShell } from './ConsoleShell';
import { HomePage } from './HomePage';
import { NotFoundPage } from './NotFoundPage';
import { SignInPage } from './SignInPage';
import { EnrollPage } from './EnrollPage';

const pages = STAFF_ROUTES.map((r) => ({ path: r.path, Page: routeLazy(r.load) }));
const MfaChallengePage = routeLazy(() => import('@/pages/MfaChallengePage').then((m) => ({ default: m.MfaChallengePage })));

export function ConsoleRoutes() {
  return (
    <Suspense fallback={null}>
      <Routes>
        <Route path="/login" element={<SignInPage />} />
        <Route path="/mfa" element={<MfaChallengePage />} />
        <Route path="/enroll" element={<EnrollPage />} />
        {/* Shared auth code links here; the console has its own enrolment screen. */}
        <Route path="/dashboard/settings/security" element={<Navigate to="/enroll" replace />} />
        <Route path="/dashboard" element={<Navigate to="/" replace />} />
        <Route element={<ConsoleGate><ConsoleShell /></ConsoleGate>}>
          <Route path="/" element={<HomePage />} />
          {pages.map(({ path, Page }) => (
            <Route key={path} path={path} element={<Page />} />
          ))}
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
