import { openConsentPreferences } from '@/lib/consent/engine';

const link = 'focus-ring inline-flex min-h-11 items-center rounded underline-offset-4 hover:underline';

/**
 * Footer of customer pages on the separate domain. Visitors hand over contact details there, so the privacy
 * policy, their storage choices and a way to report a page stay one tap away.
 * TODO(owner): confirm the privacy policy covers this domain, and replace /contact with an abuse address if one exists.
 */
export function SitesFooter() {
  return (
    <footer className="px-5 pb-8 text-center text-xs text-text-secondary">
      <p>Powered by Vireek</p>
      <ul className="mt-1 flex flex-wrap items-center justify-center gap-x-4">
        <li>
          <a className={link} href="https://vireek.com/privacy">
            Privacy
          </a>
        </li>
        <li>
          <button type="button" className={link} onClick={openConsentPreferences}>
            Cookie choices
          </button>
        </li>
        <li>
          <a className={link} href="https://vireek.com/contact">
            Report this page
          </a>
        </li>
      </ul>
    </footer>
  );
}
