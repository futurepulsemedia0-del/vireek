import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { legalPackFor, type LegalRegionInput, type NoticeKind } from '@/lib/regionalPacks/packLegal';
import { legalRegionFromBrowser } from '@/lib/regionalPacks/packLegalBrowser';

interface Props {
  /** Explicit region. When omitted, the browser language tag is used as a hint after mount. */
  region?: LegalRegionInput;
}

/**
 * Lists the notices the regional legal pack provides for the visitor's region, with links.
 * Starts from the strictest list (region unknown) so server and first client render match; the browser hint only
 * changes the list after mount. DRAFT: wording and levels are pending counsel (packLegal.ts).
 */
export function RegionalNotices({ region }: Props) {
  const { t } = useTranslation();
  const [hint, setHint] = useState<LegalRegionInput>({});

  useEffect(() => {
    if (!region) setHint(legalRegionFromBrowser());
  }, [region]);

  const view = useMemo(() => legalPackFor(region ?? hint), [region, hint]);
  const items = useMemo(() => [...view.required, ...view.proposed], [view]);

  const label = (kind: NoticeKind): string => {
    switch (kind) {
      case 'call_recording_consent': return t('legal.regionalNotices.callRecording', 'Call recording');
      case 'marketing_consent': return t('legal.regionalNotices.marketing', 'Marketing messages');
      case 'ai_disclosure': return t('legal.regionalNotices.aiDisclosure', 'AI call disclosure');
      case 'cookie_consent': return t('legal.regionalNotices.cookies', 'Cookies and similar technologies');
      case 'impressum': return t('legal.regionalNotices.impressum', 'Impressum (legal notice)');
    }
  };

  return (
    <section aria-labelledby="regional-notices-title" className="rounded-2xl border border-border bg-bg-secondary p-5">
      <h2 id="regional-notices-title" className="text-lg font-semibold text-text-primary">
        {t('legal.regionalNotices.title', 'Notices for your region')}
      </h2>
      <p className="mt-2 text-sm text-text-secondary">
        {view.defaulted
          ? t('legal.regionalNotices.unknown', 'We could not tell where you are, so this list shows every notice we provide.')
          : t('legal.regionalNotices.known', 'Based on your browser language. This is a hint, not a legal determination.')}
      </p>
      <ul className="mt-4 space-y-1 text-sm">
        {items.map((n) => (
          <li key={n.kind}>
            {n.path ? (
              <Link to={n.path} className="focus-ring inline-flex min-h-touch items-center text-text-primary underline underline-offset-2">
                {label(n.kind)}
              </Link>
            ) : (
              <span className="inline-flex min-h-touch items-center text-text-secondary">
                {label(n.kind)} {t('legal.regionalNotices.inline', '(shown where you make a choice)')}
              </span>
            )}
          </li>
        ))}
      </ul>
      {view.reviewStatus === 'draft' && (
        <p role="note" className="mt-4 text-xs text-text-muted">
          {t('legal.regionalNotices.draft', 'This list is a draft and has not yet been approved by a lawyer.')}
        </p>
      )}
    </section>
  );
}
