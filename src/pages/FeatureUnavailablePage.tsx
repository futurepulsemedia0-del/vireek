import { Link } from 'react-router-dom';

/** TODO(owner): temporary target for routes whose source modules are missing from the repository. */
export function FeatureUnavailablePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-3 bg-bg-primary px-4 text-center">
      <h1 className="text-xl font-bold text-text-primary">This page is temporarily unavailable</h1>
      <p className="text-sm text-text-secondary">We are working to restore it.</p>
      <Link to="/dashboard" className="font-semibold text-accent underline">Back to dashboard</Link>
    </main>
  );
}
