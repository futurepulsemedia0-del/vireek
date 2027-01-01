import { Link } from 'react-router-dom';
import { Logo } from '@/components/brand/Logo';
import { SARAH_PHONE } from '@/lib/site';

const EMAIL = 'ali@vireek.com';
type Column = [title: string, links: [label: string, to: string][]];
const COLUMNS: Column[] = [
  ['Product', [['Platform', '/platform'], ['Features', '/features'], ['Pricing', '/pricing'], ['Integrations', '/integrations'], ['Industries', '/industries'], ['Solutions', '/solutions'], ['Compare', '/compare'], ['Changelog', '/changelog'], ['Roadmap', '/roadmap'], ['System requirements', '/system-requirements']]],
  ['Learn', [['Documentation', '/docs'], ['Onboarding guide', '/onboarding-guide'], ['Academy', '/academy'], ['Webinars', '/webinars'], ['Resources', '/resources'], ['Blog', '/blog'], ['Glossary', '/glossary'], ['Community', '/community'], ['FAQ', '/faq']]],
  ['Developers', [['Developer home', '/developers'], ['API basics', '/developers/api-basics'], ['API reference', '/developers/api-reference'], ['Quickstarts', '/developers/quickstarts'], ['Webhooks', '/developers/webhooks'], ['CLI', '/developers/cli'], ['SDKs', '/sdks'], ['API changelog', '/developers/changelog'], ['Sandbox', '/sandbox']]],
  ['Company', [['About', '/about'], ['Founder', '/founder'], ['Customers', '/customers'], ['Careers', '/careers'], ['Press', '/press'], ['Partners', '/partners'], ['Affiliate', '/affiliate'], ['Contact sales', '/contact-sales'], ['Book a demo', '/demo']]],
  ['Trust and legal', [['Trust center', '/trust'], ['Security', '/security'], ['Privacy policy', '/privacy'], ['Terms of service', '/terms'], ['Data processing', '/dpa'], ['Subprocessors', '/subprocessors'], ['Acceptable use', '/acceptable-use-policy'], ['Cookies', '/cookies'], ['Refund policy', '/refund-policy'], ['Accessibility', '/accessibility']]],
];
const BOTTOM: [string, string][] = [['System status', '/status'], ['Legal', '/legal'], ['Report a problem', '/report'], ['Sitemap', '/sitemap']];
const link = 'focus-ring inline-block rounded py-1 underline-offset-4 hover:underline';

export function SupportHeader() {
  return (
    <header className="fixed inset-x-0 top-0 z-40 flex h-[72px] items-center gap-6 border-b border-border bg-bg-primary px-4 pt-[env(safe-area-inset-top)] sm:px-9">
      <Link to="/help" aria-label="Vireek Support" className="focus-ring me-auto flex items-center gap-2.5 rounded">
        <Logo variant="wordmark" size={19} decorative />
        <span className="font-display text-[1.7rem] leading-none">Support</span>
      </Link>
      <Link to="/" className={`${link} hidden text-[0.95rem] font-medium sm:inline-block`}>vireek.com</Link>
      <Link to="/contact" className={`${link} text-[0.95rem] font-medium`}>Contact support</Link>
    </header>
  );
}

export function SupportFooter() {
  return (
    <footer className="bg-text-primary px-6 text-bg-primary sm:px-12 lg:px-16">
      <div className="mx-auto max-w-[85rem]">
        <div className="flex flex-col gap-6 border-b border-bg-primary/20 py-14 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="font-display text-4xl">Talk to our team</h2>
            <p className="mt-2 opacity-75">Include your business name so we can find your account. We typically reply within one business day.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <a href={`mailto:${EMAIL}`} className="focus-ring flex min-h-12 items-center rounded-md bg-bg-primary px-6 font-semibold text-text-primary">Email support</a>
            <a href={SARAH_PHONE} className="focus-ring flex min-h-12 items-center rounded-md border border-bg-primary/40 px-6 font-semibold">Call us</a>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-x-7 gap-y-10 py-14 md:grid-cols-3 lg:grid-cols-5">
          {COLUMNS.map(([title, links]) => (
            <nav key={title} aria-label={`Footer: ${title}`}>
              <p className="mb-3 text-sm font-bold">{title}</p>
              <ul className="text-[0.92rem] opacity-80">
                {links.map(([label, to]) => <li key={to}><Link to={to} className={link}>{label}</Link></li>)}
              </ul>
            </nav>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-x-7 gap-y-2 border-t border-bg-primary/20 py-7 text-sm">
          <span className="me-auto font-semibold">© {new Date().getFullYear()} Vireek</span>
          {BOTTOM.map(([label, to]) => <Link key={to} to={to} className={link}>{label}</Link>)}
        </div>
      </div>
    </footer>
  );
}
