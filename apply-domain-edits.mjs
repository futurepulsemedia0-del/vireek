// Applies sections 4 and 5 of the domain infrastructure change. Safe to run more than once.
// Run from the project root: node apply-domain-edits.mjs
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const FUNCTIONS = `acct-oauth-callback
ads-oauth-callback
analytics-run
browser-extension
cadence-meeting-recap
calendar-feed
call-summary-email-sweep
change-calendar-tick
check-usage-alert
closeout-deadline-engine
create-billing-portal-session
create-checkout-session
crm-oauth-callback
daily-briefing
email-preview-send
emergency-mode-activate
first-call-start
franchise-royalty-issue
google-calendar-oauth-callback
growth-weekly-digest
hubspot-oauth-callback
jobber-oauth-callback
listings-oauth-callback
login-alert
manage-subscription-plan
microsoft-calendar-oauth-callback
microsoft-calendar-sync
money-recovered-run
mutual-aid-notify
offboarding-sweep
payroll-connect
payroll-connector-oauth-callback
plan-resume-reminder
qbo-oauth-callback
reputation-oauth-callback
results-plan-enroll
results-plan-statement
scheduled-reports-run
security-event-notify
send-comment-email
shadow-digest
staff-impersonate
stripe-connect-onboarding
stripe-webhook
value-scoreboard-run
voice-brief
xero-oauth-callback`.split(/\s+/);
const SHARED = `_shared/billing/notices/dispatch.ts
_shared/usage-alerts/ports.ts
_shared/chat-notify/server.ts`.split(/\s+/);
const FRONTEND = `components/ReportContentButton.tsx
components/data-platform/EmbedsTab.tsx
components/jobboard/JobBoardPostCard.tsx
components/jobs/JobSummaryEditor.tsx
components/memberships/PlanPublicLink.tsx
components/nav/Breadcrumbs.tsx
components/settings/BookingLinkCard.tsx
components/video/VideoCallRoom.tsx
components/video/VideoSessionRow.tsx
components/wincards/WinCardsPanel.tsx
hooks/useGoogleStructuredData.ts
lib/adaptiveDiagnostic.ts
lib/changeOrders.ts
lib/communicationPreferencesApi.ts
lib/customerPortal.ts
lib/docTemplatesApi.ts
lib/equipmentPassport.ts
lib/findingsPackage.ts
lib/homeServicePassport.ts
lib/inspectionReports.ts
lib/invoiceSplit.ts
lib/invoices.ts
lib/jobRoom.ts
lib/jobTrustLayer.ts
lib/lienWaivers.ts
lib/liveTracking.ts
lib/noSurpriseApi.ts
lib/onlineBooking.ts
lib/partnerPortal.ts
lib/photoProvenanceApi.ts
lib/portalHistory.ts
lib/projectSchedulerApi.ts
lib/protectionPlans.ts
lib/quotes.ts
lib/remoteResolutionApi.ts
lib/reschedule.ts
lib/serviceGuarantee.ts
lib/signatures.ts
lib/technicianIdentity.ts
lib/vireekTag.ts
pages/AuditReportPage.tsx
pages/ChatWidgetSettingsPage.tsx
pages/DashboardSnapshotsPage.tsx
pages/DynamicNumbersPage.tsx
pages/HomePassportPilotPage.tsx
pages/JobRoomPage.tsx
pages/JobsPage.tsx
pages/LandingPagesPage.tsx
pages/MembershipRenewalsPage.tsx
pages/OAuthAuthorizePage.tsx
pages/OutcomeClearinghousePage.tsx
pages/ReferralsPage.tsx
pages/ReputationCredentialsPage.tsx
pages/RescissionPage.tsx
pages/TrustBadgeSettingsPage.tsx
pages/WebsiteWidgetsPage.tsx`.split(/\s+/);

const missing = [];
let changed = 0;

function edit(file, transform) {
  if (!existsSync(file)) return missing.push(file);
  const before = readFileSync(file, 'utf8');
  const after = transform(before);
  if (after === before) return;
  writeFileSync(file, after);
  changed += 1;
  console.log('changed', file);
}

// Section 5: signed-in links read APP_URL first. The look-behind skips already edited code.
const serverFiles = [
  ...FUNCTIONS.map((name) => `supabase/functions/${name}/index.ts`),
  ...SHARED.map((path) => `supabase/functions/${path}`),
];
for (const file of serverFiles) {
  edit(file, (src) =>
    src.replace(/(?<!\|\| )Deno\.env\.get\("SITE_URL"\)/g, '(Deno.env.get("APP_URL") || Deno.env.get("SITE_URL"))'));
}

// Section 4: links that leave the app use the public origin, plus the import it needs.
for (const path of FRONTEND) {
  edit(`src/${path}`, (src) => {
    let out = src.replaceAll('window.location.origin', 'getPublicOrigin()');
    if (out.includes('getPublicOrigin()') && !/import\s*\{[^}]*\bgetPublicOrigin\b/.test(out)) {
      const eol = out.includes('\r\n') ? '\r\n' : '\n';
      const line = `import { getPublicOrigin } from '@/lib/appOrigin';${eol}`;
      const at = out.search(/^import /m);
      out = at < 0 ? line + out : out.slice(0, at) + line + out.slice(at);
    }
    return out;
  });
}

console.log(`\nFiles changed: ${changed}`);
if (missing.length) console.log('Not found:\n' + missing.join('\n'));
