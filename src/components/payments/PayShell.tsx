import { useEffect, type ReactNode } from 'react';
import { useAccessibilityOptional } from '@/contexts/AccessibilityContext';
import { usePayT } from '@/i18n/payPagesNamespace';
import { LANGUAGES, type LanguageCode } from '@/lib/i18n';
import { isPayHost } from '@/lib/payHost';

/** Title and robots tag for a payment page reached by in-app navigation (the Worker sets them on a direct load). */
export function usePayHead(title: string, index = false) {
  useEffect(() => {
    document.title = title;
    if (index) return undefined;
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    return () => meta.remove();
  }, [title, index]);
}

function Footer() {
  const { t, language } = usePayT();
  const accessibility = useAccessibilityOptional();
  const link = 'focus-ring rounded underline-offset-4 hover:text-text-primary hover:underline';
  return (
    <footer className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-text-secondary">
      {accessibility && (
        <label className="flex items-center gap-2">
          <span>{t('language')}</span>
          <select
            value={language.slice(0, 2)}
            onChange={(e) => accessibility.setLanguage(e.target.value as LanguageCode)}
            className="focus-ring rounded-lg border border-border bg-bg-secondary px-2 py-1.5 text-text-primary"
          >
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code} lang={l.code}>{l.nativeName}</option>
            ))}
          </select>
        </label>
      )}
      <a className={link} href="https://vireek.com/privacy" rel="noopener">{t('privacy')}</a>
      <a className={link} href="https://vireek.com/terms" rel="noopener">{t('terms')}</a>
    </footer>
  );
}

/** One centred card, with language choice and legal links. `footer={false}` keeps the in-app form of the page. */
export function PayShell({ children, footer = isPayHost() }: { children: ReactNode; footer?: boolean }) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-5 bg-bg-primary px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-border bg-bg-secondary p-6 shadow-sm">{children}</div>
      {footer && <Footer />}
    </main>
  );
}
