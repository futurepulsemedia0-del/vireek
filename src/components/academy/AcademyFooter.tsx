import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { CONTACT_EMAIL, LEGAL_GROUPS, NAV_GROUPS, SOCIAL_LINKS } from '@/components/footerData';
import { openAccessibilityCenter } from '@/lib/uiEvents';

const LINK = 'focus-ring inline-flex min-h-11 items-center rounded text-start text-sm text-on-inverse-muted hover:text-on-inverse hover:underline md:min-h-8';

/** Fully expanded link directory for the Academy home page. */
export function AcademyFooter() {
  const { t } = useTranslation();
  return (
    <footer data-site-footer className="bg-surface-inverse px-6 py-16 font-sans text-on-inverse md:px-12">
      <div className="mx-auto max-w-7xl">
        <p className="font-display text-display-lg">Vireek Academy</p>
        {[NAV_GROUPS, LEGAL_GROUPS].map((groups, index) => (
          <nav key={index} aria-label={index ? 'Legal' : 'Footer'} className="mt-10 columns-2 gap-8 border-t border-on-inverse/15 pt-10 md:columns-3 lg:columns-5">
            {groups.map((group) => (
              <div key={group.key} className="mb-9 break-inside-avoid">
                <h2 className="mb-2 font-sans text-sm font-semibold tracking-normal text-on-inverse">{t(group.key, { defaultValue: group.title })}</h2>
                <ul>
                  {group.links.map(([label, href]) => (
                    <li key={href}><Link to={href} className={LINK}>{t(`footerLinks.${href}`, { defaultValue: label })}</Link></li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        ))}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-on-inverse/15 pt-6">
          <Link to="/sitemap" className={LINK}>{t('footerLinks./sitemap', { defaultValue: 'Sitemap' })}</Link>
          <Link to="/legal/company" className={LINK}>{t('footer.companyInfo', { defaultValue: 'Company information' })}</Link>
          <button type="button" className={LINK} onClick={() => window.dispatchEvent(new Event('vireek:open-consent'))}>{t('footer.cookiePreferences', { defaultValue: 'Cookie Preferences' })}</button>
          <button type="button" className={LINK} onClick={openAccessibilityCenter}>{t('footer.accessibilityPreferences', { defaultValue: 'Accessibility Preferences' })}</button>
          <a href={`mailto:${CONTACT_EMAIL}`} className={LINK}>{CONTACT_EMAIL}</a>
          {SOCIAL_LINKS.map((s) => (
            <a key={s.href} href={s.href} target="_blank" rel="noopener noreferrer" className={LINK}>{s.label}</a>
          ))}
          <span className="ms-auto text-sm text-on-inverse-muted">© {new Date().getFullYear()} Vireek</span>
        </div>
      </div>
    </footer>
  );
}
