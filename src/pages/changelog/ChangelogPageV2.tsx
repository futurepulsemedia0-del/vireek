import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { CookieConsent } from '@/components/CookieConsent';
import { TrustSubNav } from '@/components/trust/TrustChrome';
import { useTrustSEO } from '@/lib/trust/useTrustSEO';
import { CHANGELOG_RELEASES, releaseSlug, type EntryType } from '@/lib/changelog';
import { DETAILS } from './details';
import './changelog-v2.css';

const TYPES: Record<EntryType, string> = { new: 'New', improved: 'Improved', security: 'Security', fixed: 'Fixed' };
const PAGE = 5;
const monthOf = (date: string) => date.replace(/\s+\d{1,2},/, '');

const Row = ({ a, b }: { a: string; b: string }) => (
  <div className="cl-row"><span>{a}</span><b>{b}</b></div>
);

/* Illustrations only. Keyed by entry title; a missing key simply shows no picture. */
const ART: Record<string, { tone: string; dark?: boolean; node: ReactNode }> = {
  'Live price guard': {
    tone: '#e8c9bb',
    node: (<><div className="cl-me">How much is a drain cleaning?</div><span>Sarah: Drain cleaning is $189.</span><Row a="Checked against Price Book" b="Matches" /><small>Example call</small></>),
  },
  'Dispatch Calendar': {
    tone: '#bfd3c9',
    node: (<><strong>Today</strong><div className="cl-cal"><b>Alex</b><b>Maria</b><b>Sam</b><b>Priya</b><i className="k">9:00 Water heater</i><i /><i className="a">9:30 AC check</i><i /><i /><i className="a">11:00 Leak</i><i /><i className="k">11:30 Install</i></div><small>Example schedule</small></>),
  },
  'Command palette (\u2318K / Ctrl+K)': {
    tone: '#c9c6dc',
    dark: true,
    node: (<><span>Search or jump to…</span><Row a="Open call history" b="Enter" /><Row a="Go to calendar" b="Page" /><Row a="View leads" b="Page" /></>),
  },
};

export function ChangelogPageV2() {
  useTrustSEO({
    title: 'Changelog \u2014 What\u2019s New | Vireek',
    description: 'See what\u2019s new in Vireek: new features, performance improvements, and security updates to the AI voice receptionist platform, with dates for every release.',
    path: '/changelog',
    crumbs: [{ name: 'Changelog', path: '/changelog' }],
    dateModified: '2026-12-10',
  });

  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';
  const type = params.get('type') ?? 'all';
  const month = params.get('month') ?? 'all';
  const [limit, setLimit] = useState(() => (window.location.hash ? CHANGELOG_RELEASES.length : PAGE));
  const [active, setActive] = useState('');
  const [copied, setCopied] = useState('');
  const search = useRef<HTMLInputElement>(null);

  const months = useMemo(() => Array.from(new Set(CHANGELOG_RELEASES.map((r) => monthOf(r.date)))), []);

  const releases = useMemo(() => {
    const q = query.trim().toLowerCase();
    return CHANGELOG_RELEASES
      .filter((r) => month === 'all' || monthOf(r.date) === month)
      .map((r) => ({
        ...r,
        slug: releaseSlug(r.date),
        entries: r.entries.filter(
          (e) => (type === 'all' || e.type === type) && `${e.title} ${e.body}`.toLowerCase().includes(q),
        ),
      }))
      .filter((r) => r.entries.length > 0);
  }, [query, type, month]);

  const shown = releases.slice(0, limit);

  const setFilter = (key: 'q' | 'type' | 'month', value: string) => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (!value || value === 'all') next.delete(key);
        else next.set(key, value);
        return next;
      },
      { replace: true },
    );
    setLimit(PAGE);
  };

  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id) document.getElementById(id)?.scrollIntoView();
  }, []);

  useEffect(() => {
    const spy = () => {
      const all = Array.from(document.querySelectorAll<HTMLElement>('.cl-day'));
      const current = all.filter((el) => el.getBoundingClientRect().top < 240).pop() ?? all[0];
      setActive(current?.id ?? '');
    };
    spy();
    window.addEventListener('scroll', spy, { passive: true });
    return () => window.removeEventListener('scroll', spy);
  }, [releases, limit]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.key !== '/' || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable) return;
      e.preventDefault();
      search.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const copy = (slug: string) => {
    const url = new URL(window.location.href);
    url.search = '';
    url.hash = slug;
    navigator.clipboard?.writeText(url.toString()).then(
      () => {
        setCopied(slug);
        window.setTimeout(() => setCopied(''), 1600);
      },
      () => setCopied(''),
    );
  };

  return (
    <>
      <TrustSubNav current="changelog" />
      <Header />
      <main className="cl">
        <aside className="cl-side">
          <h1>Changelog</h1>
          <p>New features and improvements across Vireek.</p>
          <input ref={search} type="search" value={query} onChange={(e) => setFilter('q', e.target.value)} placeholder="Search updates  ( / )" aria-label="Search updates" />
          <nav aria-label="Filter by month">
            {['all', ...months].map((m) => (
              <button key={m} type="button" aria-pressed={month === m} onClick={() => setFilter('month', m)}>
                {m === 'all' ? 'All time' : m}
              </button>
            ))}
          </nav>
          <div className="cl-feeds">
            <a href="/changelog-rss.xml">RSS</a>
            <a href="/changelog-atom.xml">Atom</a>
            <a href="mailto:ali@vireek.com?subject=Subscribe%20to%20Vireek%20changelog">Email updates</a>
          </div>
        </aside>

        <div className="cl-main">
          <div className="cl-pills" role="group" aria-label="Filter by type">
            {['all', ...Object.keys(TYPES)].map((t) => (
              <button key={t} type="button" aria-pressed={type === t} onClick={() => setFilter('type', t)}>
                {t === 'all' ? 'All updates' : TYPES[t as EntryType]}
              </button>
            ))}
          </div>

          {shown.length === 0 && <p role="status">No updates match. Clear the search or filters to see all releases.</p>}

          {shown.map((release, i) => (
            <div key={release.slug}>
              {(i === 0 || monthOf(shown[i - 1].date) !== monthOf(release.date)) && <h2 className="cl-month">{monthOf(release.date)}</h2>}
              <section id={release.slug} className={`cl-day${active === release.slug ? ' on' : ''}`}>
                <div className="cl-date">
                  <time dateTime={release.slug}>{release.date}</time>
                  <button type="button" onClick={() => copy(release.slug)} aria-live="polite">
                    {copied === release.slug ? 'Copied' : 'Copy link'}
                  </button>
                </div>
                <div>
                  {release.entries.map((entry) => {
                    const art = ART[entry.title];
                    return (
                      <article key={entry.title}>
                        <h3>{entry.title}</h3>
                        <p>{entry.body}</p>
                        {DETAILS[entry.title]?.more.map((text) => <p key={text}>{text}</p>)}
                        {DETAILS[entry.title]?.points && (
                          <>
                            <h4>{DETAILS[entry.title].heading}</h4>
                            <dl>
                              {DETAILS[entry.title].points?.map(([term, text]) => (
                                <div key={term}><dt>{term}</dt><dd>{text}</dd></div>
                              ))}
                            </dl>
                          </>
                        )}
                        {entry.href && <p><Link className="cl-open" to={entry.href}>Open in your dashboard</Link></p>}
                        <span className="cl-tag">{TYPES[entry.type]}</span>
                        {art && (
                          <div className="cl-art" style={{ background: art.tone }} aria-hidden="true">
                            <div className={art.dark ? 'cl-ui dark' : 'cl-ui'}>{art.node}</div>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              </section>
            </div>
          ))}

          {releases.length > limit && (
            <button type="button" className="cl-more" onClick={() => setLimit((n) => n + PAGE)}>View more</button>
          )}
          <p className="cl-end">Have a feature request? <Link to="/roadmap">Vote on the roadmap</Link></p>
        </div>
      </main>
      <Footer />
      <CookieConsent />
    </>
  );
}
