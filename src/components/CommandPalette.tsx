import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ExportMenu } from '@/components/exports/ExportMenu';
import { OperatorPanel } from '@/components/operator/OperatorPanel';
import {
  Search,
  LayoutDashboard,
  PhoneCall,
  Users,
  Wrench,
  BookUser,
  TrendingUp,
  Lightbulb,
  Settings,
  CreditCard,
  Plug,
  ShieldCheck,
  Bell,
  Mail,
  CornerDownLeft,
  LifeBuoy,
  Rocket,
  Sparkles,
  Workflow,
  Building2,
  SlidersHorizontal,
  FolderDown,
  ClipboardCheck,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useEntitlements } from '@/hooks/useEntitlement';
import { ALL_NAV_ITEMS, filterItems } from '@/components/DashboardNav';
import { audienceFor, pillarFor, plainLabel, searchTerms, visibleToAudience } from '@/lib/surface/surface';
import { SETTINGS_REGISTRY } from '@/lib/settings/registry';
import { resolveAccess } from '@/lib/settings/access';
import { searchSettings } from '@/lib/settings/search';
import { HELP_ARTICLES, filterByPermission, searchArticles } from '@/lib/helpCenter';

interface StaticPage {
  label: string;
  href: string;
  icon: typeof LayoutDashboard;
  keywords?: string;
}

const PAGES: StaticPage[] = [
  { label: 'Overview', href: '/dashboard', icon: LayoutDashboard },
  { label: 'Call History', href: '/dashboard/calls', icon: PhoneCall },
  { label: 'Blocklist & DNC', href: '/dashboard/blocklist', icon: PhoneCall, keywords: 'spam robocall block dnc do not call' },
  { label: 'Call Routing', href: '/dashboard/call-routing', icon: PhoneCall, keywords: 'routing hours holiday voicemail overflow language department' },
   { label: 'Call Flows', href: '/dashboard/calls/flows', icon: PhoneCall, keywords: 'ivr menu press key hours routing fallback flow builder' },
  { label: 'AI Disclosure Ledger', href: '/dashboard/ai-disclosure-ledger', icon: PhoneCall, keywords: 'ai disclosure proof compliance audit' },
  { label: 'Leads', href: '/dashboard/leads', icon: Users },
  { label: 'Customers', href: '/dashboard/customers', icon: BookUser },
  { label: 'My Jobs', href: '/dashboard/jobs', icon: Wrench },
  { label: 'Analytics', href: '/dashboard/analytics', icon: TrendingUp },
  { label: 'Reports', href: '/dashboard/reports', icon: TrendingUp, keywords: 'report builder export csv' },
  { label: 'Insights', href: '/dashboard/insights', icon: Lightbulb },
  { label: 'Notifications', href: '/dashboard/notifications', icon: Bell },
  { label: 'CRM Sync', href: '/dashboard/crm-sync', icon: Workflow, keywords: 'salesforce pipedrive zoho crm sync' },
  { label: 'Sales Pipeline', href: '/dashboard/sales-pipeline', icon: TrendingUp, keywords: 'deals pipeline forecast discount approval deal desk' },
  { label: 'NetSuite', href: '/dashboard/netsuite', icon: Building2, keywords: 'netsuite oracle erp accounting sync invoices' },
  { label: 'Property Management', href: '/dashboard/property-management', icon: Building2, keywords: 'buildium appfolio yardi propertyware rentvine property management work orders' },
  { label: 'Custom Fields', href: '/dashboard/custom-fields', icon: SlidersHorizontal, keywords: 'fields custom properties' },
  { label: 'Exports', href: '/dashboard/exports', icon: FolderDown, keywords: 'export csv excel xlsx pdf download' },
  { label: 'Activation', href: '/dashboard/activation', icon: Rocket, keywords: 'activation scorecard setup progress' },
  { label: 'Getting Started', href: '/dashboard/getting-started', icon: Rocket, keywords: 'setup checklist onboarding tour' },
  { label: 'Business Profile', href: '/dashboard/business-profile', icon: Settings, keywords: 'settings' },
  { label: 'Support', href: '/dashboard/support', icon: LifeBuoy, keywords: 'help ticket contact' },
  { label: 'Team', href: '/dashboard/team', icon: ShieldCheck },
  { label: 'Billing', href: '/dashboard/billing', icon: CreditCard },
  { label: 'Integrations', href: '/dashboard/integrations', icon: Plug },
  { label: 'Security settings', href: '/dashboard/settings/security', icon: ShieldCheck, keywords: '2fa mfa audit' },
  { label: 'Inspection reports', href: '/dashboard/inspection-reports', icon: ClipboardCheck, keywords: 'inspection report pdf checklist photos signature' },
  { label: 'Email settings', href: '/dashboard/settings/email', icon: Mail, keywords: 'reply-to signature domain spf dkim inbound' },
  { label: 'Sessions & devices', href: '/dashboard/settings/sessions', icon: ShieldCheck, keywords: 'sessions devices sign out login alerts' },
  { label: 'Account activity', href: '/dashboard/settings/activity', icon: ShieldCheck, keywords: 'activity security history sign-ins export log' },
  { label: 'Audit log', href: '/dashboard/settings/audit-log', icon: ShieldCheck, keywords: 'audit history activity export' },
  { label: 'Sensitive access', href: '/dashboard/settings/access-history', icon: ShieldCheck, keywords: 'access history who viewed recordings transcripts staff alerts' },
  { label: 'Voice brief and phone line', href: '/dashboard/settings/voice', icon: ShieldCheck, keywords: 'voice audio brief morning call phone pin' },
  { label: 'SIEM log streaming', href: '/dashboard/settings/siem-streaming', icon: ShieldCheck, keywords: 'siem splunk datadog log streaming security events forward' },
];

interface SearchResult {
  label: string;
  sublabel: string;
  href: string;
  icon: typeof PhoneCall;
}

/**
 * Global Cmd+K / Ctrl+K quick-navigation + search — step 16. Deliberately
 * NOT bound to "/" since several dashboard pages (Calls) already use "/" to
 * focus their own in-page search input; Cmd+K is the unambiguous, Linear-
 * style convention and doesn't collide with anything already shipped.
 */
export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [operatorQuery, setOperatorQuery] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const { isOwner, permissions } = useAuth();
  const { has: hasModule } = useEntitlements();

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((v) => !v);
      }
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 50);
    else {
      setQuery('');
      setOperatorQuery(null);
      setResults([]);
    }
  }, [open]);
  const helpHits = useMemo(
    () => (query.trim().length < 2 ? [] : searchArticles(query, filterByPermission(HELP_ARTICLES, { isOwner, permissions })).slice(0, 4)),
    [query, isOwner, permissions],
  );

  const filteredPages = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return PAGES;
    const audience = audienceFor(isOwner, permissions.can_view_all_jobs);
    const byHref = new Map<string, StaticPage>();
    for (const p of PAGES) {
      byHref.set(p.href, {
        ...p,
        label: plainLabel(p.href, p.label),
        keywords: `${p.keywords ?? ''} ${p.label} ${searchTerms(p.href)}`.toLowerCase(),
      });
    }
    for (const n of filterItems(ALL_NAV_ITEMS, isOwner, permissions, hasModule)) {
      if (byHref.has(n.href) || !visibleToAudience(n.href, audience)) continue;
      byHref.set(n.href, {
        label: plainLabel(n.href, n.label),
        href: n.href,
        icon: n.icon,
        keywords: `${n.label} ${searchTerms(n.href)} ${pillarFor(n.href) ?? ''}`.toLowerCase(),
      });
    }
    const pages = [...byHref.values()]
      .filter((p) => p.label.toLowerCase().includes(q) || p.keywords?.includes(q))
      .slice(0, 15);
    // Individual settings ("passkey", "voice"), only the ones this person may open.
    const allowed = SETTINGS_REGISTRY.filter((e) => resolveAccess(e, { isOwner, permissions }).state === 'allowed');
    const shown = new Set(pages.map((p) => p.href));
    for (const { entry } of searchSettings(q, allowed).slice(0, 5)) {
      if (shown.has(entry.route)) continue;
      shown.add(entry.route);
      pages.push({ label: entry.label, href: entry.route, icon: Settings });
    }
    return pages;
  }, [query, isOwner, permissions, hasModule]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timeout = setTimeout(async () => {
      const [callsRes, leadsRes, jobsRes, customersRes] = await Promise.all([
        supabase.from('calls').select('id, caller_name, caller_phone').ilike('caller_name', `%${q}%`).limit(4),
        supabase.from('leads').select('id, name, phone').ilike('name', `%${q}%`).limit(4),
        supabase.from('jobs').select('id, customer_name, service_type').ilike('customer_name', `%${q}%`).limit(4),
        supabase.from('customers').select('id, name, phone').ilike('name', `%${q}%`).limit(4),
      ]);
      if (cancelled) return;
      const found: SearchResult[] = [
        ...(callsRes.data ?? []).map((c) => ({
          label: c.caller_name ?? 'Unknown caller',
          sublabel: c.caller_phone ?? 'Call',
          href: '/dashboard/calls',
          icon: PhoneCall,
        })),
        ...(leadsRes.data ?? []).map((l) => ({
          label: l.name,
          sublabel: l.phone ?? 'Lead',
          href: '/dashboard/leads',
          icon: Users,
        })),
        ...(jobsRes.data ?? []).map((j) => ({
          label: j.customer_name,
          sublabel: j.service_type ?? 'Job',
          href: '/dashboard/jobs',
          icon: Wrench,
        })),
        ...(customersRes.data ?? []).map((c) => ({
          label: c.name,
          sublabel: c.phone ?? 'Customer',
          href: '/dashboard/customers',
          icon: BookUser,
        })),
      ];
      setResults(found);
      setSearching(false);
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [query]);

  const operatorText = query.trim().replace(/^>\s*/, '');
  const operatorIntent =
    query.trim().startsWith('>') ||
    (operatorText.length >= 6 && results.length === 0 && filteredPages.length === 0 && helpHits.length === 0);
  const startOperator = () => {
    if (operatorText.length >= 2) setOperatorQuery(operatorText);
  };

  const go = (href: string) => {
    setOpen(false);
    navigate(href);
  };

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-[130] bg-overlay/40 backdrop-blur-sm"
          />
          <motion.div
            initial={{ opacity: 0, y: -12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.98 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="fixed left-1/2 top-[14vh] z-[140] w-[92vw] max-w-lg -translate-x-1/2 overflow-hidden rounded-2xl border border-border bg-bg-secondary shadow-card-hover dark:shadow-card-hover-dark"
          >
            {operatorQuery !== null ? (
              <OperatorPanel instruction={operatorQuery} onBack={() => setOperatorQuery(null)} onClose={() => setOpen(false)} />
            ) : (
              <>
            <div className="flex items-center gap-3 border-b border-border px-4 py-3.5">
              <Search size={17} className="text-text-secondary" />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && operatorIntent) {
                    e.preventDefault();
                    startOperator();
                  }
                }}
                placeholder="Jump to a page, or search calls, leads, jobs…"
                className="flex-1 bg-transparent text-sm text-text-primary outline-none placeholder:text-text-placeholder"
              />
              <kbd className="rounded border border-border px-1.5 py-0.5 text-[10px] font-medium text-text-secondary">
                Esc
              </kbd>
            </div>

            <div className="max-h-[50vh] overflow-y-auto py-2">
              {results.length > 0 && (
                <>
                  <p className="px-4 py-1 text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                    Search results
                  </p>
                  {results.map((r, i) => (
                    <button
                      key={`${r.href}-${i}`}
                      type="button"
                      onClick={() => go(r.href)}
                      className="focus-ring flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-bg-tertiary"
                    >
                      <r.icon size={16} className="text-text-secondary" />
                      <span className="flex-1 truncate text-sm text-text-primary">{r.label}</span>
                      <span className="truncate text-xs text-text-secondary">{r.sublabel}</span>
                    </button>
                  ))}
                </>
              )}
              {operatorText.length >= 6 && (
                <button type="button" onClick={startOperator} className="focus-ring flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-bg-tertiary">
                  <Sparkles size={16} className="text-accent" />
                  <span className="flex-1 truncate text-sm text-text-primary">Ask Operator: “{operatorText}”</span>
                  <CornerDownLeft size={13} className="text-graphic-muted" />
                </button>
              )}
              {searching && <p className="px-4 py-2 text-xs text-text-secondary">Searching…</p>}
              {helpHits.length > 0 && (
                <p className="px-4 py-1 text-[11px] font-semibold uppercase tracking-wider text-text-muted">Help articles</p>
              )}
              {helpHits.map(({ article }) => (
                <button
                  key={article.id}
                  type="button"
                  onClick={() => go(`/dashboard/help?article=${encodeURIComponent(article.id)}`)}
                  className="focus-ring flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-bg-tertiary"
                >
                  <LifeBuoy size={16} className="text-text-secondary" />
                  <span className="flex-1 truncate text-sm text-text-primary">{article.title}</span>
                </button>
              ))}

              <p className="px-4 py-1 text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                Pages
              </p>
              {filteredPages.map((p) => (
                <button
                  key={p.href}
                  type="button"
                  onClick={() => go(p.href)}
                  className="focus-ring flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-bg-tertiary"
                >
                  <p.icon size={16} className="text-text-secondary" />
                  <span className="flex-1 truncate text-sm text-text-primary">{p.label}</span>
                  <CornerDownLeft size={13} className="text-graphic-muted" />
                </button>
              ))}
              {filteredPages.length === 0 && helpHits.length === 0 && results.length === 0 && !searching && (
                <p className="px-4 py-6 text-center text-sm text-text-secondary">No matches.</p>
              )}
            </div>
              </>
            )}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
