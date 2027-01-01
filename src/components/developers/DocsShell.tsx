import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Activity, BookOpen, ChevronDown, Code2, FlaskConical, History, Menu, Rocket, Webhook, X, type LucideIcon } from 'lucide-react';
import { ThemeToggle } from '@/components/ThemeToggle';
import { DOCS_PAGES } from '@/lib/docsIndex';

type Section = string[];

const ICONS: Record<string, LucideIcon> = {
  '/docs': BookOpen, '/developers/quickstarts': Rocket, '/developers/api-reference': Code2,
  '/sandbox': FlaskConical, '/developers/changelog': History, '/developers/webhooks': Webhook,
};

const MENUS = [
  { label: 'Start here', paths: ['/docs', '/developers/quickstarts', '/developers/api-basics'] },
  { label: 'Build', paths: ['/developers/api-reference', '/developers/webhooks', '/sandbox'] },
  { label: 'Resources', paths: ['/developers/changelog'] },
];

const pagesFor = (paths: string[]) => DOCS_PAGES.filter((p) => paths.includes(p.path));

function PageLink({ path, title, onSelect }: { path: string; title: string; onSelect?: () => void }) {
  const current = useLocation().pathname === path;
  const Icon = ICONS[path] ?? Activity;
  return (
    <Link to={path} onClick={onSelect} aria-current={current ? 'page' : undefined}
      className={`focus-ring flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-sm ${current ? 'bg-bg-tertiary font-semibold text-text-primary' : 'text-text-secondary hover:bg-bg-secondary hover:text-text-primary'}`}>
      <Icon size={16} strokeWidth={1.6} aria-hidden="true" />{title}
    </Link>
  );
}

function useActiveSection(sections: Section[]) {
  const [active, setActive] = useState(sections[0]?.[0]);
  useEffect(() => {
    const onScroll = () => {
      const passed = sections.filter(([id]) => {
        const el = document.getElementById(id);
        return el && el.getBoundingClientRect().top < 140;
      });
      setActive(passed.length ? passed[passed.length - 1][0] : sections[0]?.[0]);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [sections]);
  return active;
}

export function DocsShell({ sections, children }: { sections: Section[]; children: ReactNode }) {
  const [menu, setMenu] = useState<string | null>(null);
  const [drawer, setDrawer] = useState(false);
  const active = useActiveSection(sections);
  const close = () => { setMenu(null); setDrawer(false); };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setMenu(null); setDrawer(false); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="min-h-screen bg-bg-primary text-text-primary">
      {menu && <div className="fixed inset-0 z-30" aria-hidden="true" onClick={close} />}
      <header className="sticky top-0 z-40 flex h-16 items-center gap-2 border-b border-border bg-bg-primary px-4 lg:px-6">
        <button type="button" className="focus-ring rounded-lg p-2 lg:hidden" aria-label="Menu" aria-expanded={drawer} onClick={() => setDrawer(!drawer)}>
          {drawer ? <X size={20} /> : <Menu size={20} />}
        </button>
        <Link to="/docs" className="focus-ring rounded font-display text-xl tracking-tight lg:w-60">Vireek Docs</Link>
        <nav aria-label="Docs menu" className="hidden gap-1 lg:flex">
          {MENUS.map((m) => (
            <div key={m.label} className="relative">
              <button type="button" aria-expanded={menu === m.label} onClick={() => setMenu(menu === m.label ? null : m.label)}
                className={`focus-ring flex items-center gap-1 rounded-lg px-3 py-1.5 text-sm font-medium hover:bg-bg-secondary ${menu === m.label ? 'bg-bg-tertiary' : ''}`}>
                {m.label}<ChevronDown size={14} aria-hidden="true" />
              </button>
              {menu === m.label && (
                <div className="absolute start-0 top-11 w-64 rounded-2xl border border-border bg-bg-primary p-2 shadow-2xl">
                  {pagesFor(m.paths).map((p) => <PageLink key={p.path} {...p} onSelect={close} />)}
                </div>
              )}
            </div>
          ))}
        </nav>
        <div className="ms-auto flex items-center gap-3">
          <ThemeToggle />
          <Link to="/login" className="focus-ring whitespace-nowrap rounded-lg bg-text-primary px-3.5 py-1.5 text-sm font-semibold text-bg-primary">Log in</Link>
        </div>
      </header>
      <div className="grid lg:grid-cols-[17rem_minmax(0,1fr)] xl:grid-cols-[17rem_minmax(0,1fr)_14rem]">
        <nav aria-label="Developer docs" className={`${drawer ? 'fixed inset-x-0 bottom-0 top-16 z-30 block bg-bg-primary' : 'hidden'} overflow-y-auto border-e border-border p-4 lg:sticky lg:top-16 lg:block lg:h-[calc(100vh-4rem)]`}>
          {MENUS.map((m) => (
            <div key={m.label} className="mb-5">
              <p className="px-3 pb-1 text-xs text-text-secondary">{m.label}</p>
              {pagesFor(m.paths).map((p) => <PageLink key={p.path} {...p} onSelect={close} />)}
            </div>
          ))}
        </nav>
        <div className="mx-auto w-full min-w-0 max-w-3xl [&_[id]]:scroll-mt-24">{children}</div>
        <nav aria-label="On this page" className="hidden self-start px-4 py-10 xl:sticky xl:top-16 xl:block">
          {sections.map(([id, label]) => (
            <a key={id} href={`#${id}`} aria-current={active === id ? 'location' : undefined}
              className={`focus-ring block border-s-2 px-3 py-1 text-[13px] ${active === id ? 'border-text-primary font-semibold' : 'border-border text-text-secondary hover:text-text-primary'}`}>
              {label}
            </a>
          ))}
        </nav>
      </div>
    </div>
  );
}
