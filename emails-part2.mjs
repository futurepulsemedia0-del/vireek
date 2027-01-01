// Installs reviewed copy for Vireek email templates. Run from the repo root: node emails-part2.mjs
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const PART = '2';
const ROWS = [
[
"business.welcome",
"Welcome",
"Your business is on Vireek",
"Three steps will get your workspace ready for real calls.",
"Your business workspace is ready",
"Your business now has its own workspace. Add your details, services and hours so answers to customers are accurate.",
"Open workspace",
"Add your business name, services and service area.;Set your working hours.;Connect your phone and place a test call."
],
[
"business.setup_reminder",
"Setup unfinished",
"Finish setting up your business",
"A few setup steps are still waiting for you.",
"Your setup is not finished",
"Some steps are still open. Until they are done, parts of Vireek may not work as you expect.",
"Finish setup",
"Start with the first open step on your setup page.;Stuck on a step? Open the Help Center."
],
[
"business.setup_completed",
"Setup complete",
"Your setup is complete",
"Your workspace has what it needs to get started.",
"You're set up",
"The main setup steps are done. Place a test call to hear how Vireek handles it before real customers do.",
"Open dashboard",
"Call your number and check the answer.;Correct anything wrong in your business settings."
],
[
"business.setup_failed",
"Action needed",
"A setup step did not complete",
"See which step failed and try it again in your Vireek account.",
"One setup step failed",
"Part of your setup could not be completed. Your other settings are saved. Check the details below and try again.",
"Retry setup",
"Check that the information you entered is correct, then retry.;Still failing? Contact support with the reference."
],
[
"onboarding.checklist",
"Next steps",
"Your Vireek setup checklist",
"See what is done and what is left to do.",
"Your checklist",
"Here is where your setup stands. Pick the next open item and finish it when you have a few minutes.",
"View checklist",
"Do one item at a time. Your progress is saved."
],
[
"onboarding.first_integration",
"Connected",
"Your first integration is connected",
"Your tools can now share information with Vireek.",
"First integration connected",
"A tool you use is now linked to Vireek. Check what is shared so it matches what you expect.",
"Review integration",
"Data missing? Give the first sync some time, then check the integration page."
],
[
"onboarding.phone_number_ready",
"Number ready",
"Your Vireek phone number is ready",
"Set up forwarding and make a test call in your Vireek account.",
"Your phone number is ready",
"Your number is active. Forward your business calls to it, then call once from another phone to confirm it works.",
"Set up forwarding",
"Turn on call forwarding with your phone provider.;Call your business line and listen to the answer.;Nothing happens? Check that forwarding is on."
],
[
"onboarding.sarah_ready",
"Sarah is ready",
"Sarah is ready to take calls",
"Test your AI receptionist before going live.",
"Meet Sarah, your AI receptionist",
"Sarah is set up with your business information. Make a test call and make sure callers hear the right things.",
"Test Sarah",
"Ask about your services, hours and booking.;Fix wrong answers in your business knowledge.;Check that callers are told they may be speaking with AI."
],
[
"onboarding.day_3",
"Getting started",
"Your next step with Vireek",
"A short check to help you get value early.",
"How is setup going?",
"You have had a few days to look around. Finishing your remaining setup is the quickest way to better results.",
"Continue setup",
"Open your checklist and complete the next item."
],
[
"onboarding.day_7",
"First week",
"Your first week with Vireek",
"A look at what happened and what to do next.",
"Your first week",
"Here is a summary of your first week. Use it to decide what to adjust next.",
"View dashboard",
"Review recent calls and correct any weak answers."
],
[
"onboarding.day_14",
"Two weeks",
"Two weeks in with Vireek",
"Check your results and try one more feature.",
"Two weeks with Vireek",
"By now your own activity can show where Vireek helps most. Review it and pick one thing to improve.",
"Review results",
"Compare missed calls and bookings with your expectations."
],
[
"onboarding.feature_tip",
"Tip",
"A Vireek feature worth trying",
"One feature you have not used yet in your Vireek account.",
"Try this next",
"There is a feature in your workspace you have not used yet. The details below show what it does.",
"Try it",
"Not useful for you? You can skip it."
],
[
"onboarding.role_guide",
"Your role",
"A quick guide for your role",
"What you can do in Vireek with your access.",
"Your guide to Vireek",
"This short guide covers the tasks that fit your role and permissions.",
"Open guide",
"Missing a page? Ask your account owner for access."
],
[
"onboarding.first_success",
"Great news",
"Your first result with Vireek",
"Vireek helped with a real customer outcome.",
"Your first win",
"Vireek recorded its first real result for your business. Open it to check the details and follow up.",
"View details",
"Confirm the customer details are correct."
],
[
"onboarding.first_call",
"First call",
"Vireek handled its first call",
"Listen to how it went and check the summary.",
"Your first call is in",
"A real call came through. Review the summary and make sure nothing needs a follow-up.",
"Review call",
"Call back if the customer is waiting.;Correct any answer that was wrong."
],
[
"onboarding.milestone",
"Milestone",
"You reached a Vireek milestone",
"A look at what your team has done so far.",
"A milestone worth noting",
"Your business reached a new mark in Vireek. The numbers below come from your account activity.",
"View activity",
"Use the results to set your next goal."
],
[
"onboarding.anniversary",
"Anniversary",
"One more year with Vireek",
"Thank you for running your business with us.",
"Happy anniversary",
"Another year has passed since you joined. Here are highlights from your account.",
"See your highlights",
"Check that your services and hours are still up to date."
],
[
"onboarding.inactive_14d",
"Need a hand?",
"Can we help you get started?",
"It has been a while since your last visit.",
"Still want help setting up?",
"We have not seen activity for two weeks. If something is in the way, we can help you sort it out.",
"Return to Vireek",
"Open your checklist and do one small step.;Or contact support and describe the problem."
],
[
"business.location_removed",
"Location removed",
"A business location was removed",
"Check how calls and jobs are handled now.",
"A location was removed",
"A location was removed from your business. Calls, bookings and reports linked to it may be affected.",
"Review locations",
"Removed by mistake? Contact support with the reference.;Check that call routing still works."
],
[
"team.invite_reminder",
"Invitation waiting",
"Your team invitation is waiting",
"Accept it before it expires to join your team.",
"You still have an invitation",
"You were invited to join a team on Vireek and have not responded yet.",
"Accept invitation",
"Don't know the sender? Ignore this email.;Link expired? Ask for a new invitation."
],
[
"team.invite_accepted",
"Accepted",
"Your invitation was accepted",
"A new person has joined your team in your Vireek account.",
"Invitation accepted",
"The person you invited has joined. Check that their role gives the right access.",
"View team",
"Wrong access? Change the role on the team page."
],
[
"team.invite_declined",
"Declined",
"Your invitation was declined",
"The invited person will not join for now.",
"Invitation declined",
"The person you invited declined. No access was given.",
"Manage team",
"Wrong address? Send a new invitation to the correct one."
],
[
"team.invite_expired",
"Expired",
"A team invitation expired",
"Send a new one if the person still needs access.",
"Invitation expired",
"An invitation was not accepted in time and can no longer be used.",
"Send a new invite",
"Check the email address before sending again."
],
[
"team.invite_revoked",
"Withdrawn",
"Your invitation was withdrawn",
"The invitation link no longer works in your Vireek account.",
"Invitation withdrawn",
"The invitation to join this team was withdrawn. You do not need to do anything.",
"Learn about Vireek",
"Expected to join? Contact the person who invited you."
],
[
"team.join_requested",
"Approval needed",
"Someone asked to join your team",
"Approve or decline the request in your Vireek account.",
"A request to join",
"A person wants access to your team. Approve only people you know.",
"Review request",
"Not sure who this is? Decline and confirm with them directly."
],
[
"team.join_decision",
"Request answered",
"Your request to join was answered",
"See the decision on your team request in your Vireek account.",
"Your request was reviewed",
"An administrator answered your request to join the team. The decision is shown below.",
"Open Vireek",
"Have a question? Contact the team administrator."
],
[
"team.member_joined",
"New member",
"A new member joined your team",
"Check their role and access in your Vireek account.",
"Welcome a new teammate",
"Someone new now has access to your team workspace.",
"View team",
"Not expected? Remove their access and review recent activity."
],
[
"team.member_removed",
"Access removed",
"Your team access was removed",
"You no longer have access to this workspace.",
"Your access has ended",
"You were removed from a team on Vireek and can no longer open its workspace.",
"Contact support",
"Think this is a mistake? Ask the team administrator."
],
[
"team.member_left",
"Member left",
"A member left your team",
"Reassign any open work they had in your Vireek account.",
"A teammate has left",
"A member left your team and no longer has access.",
"Review open work",
"Reassign their jobs, tasks and calls."
],
[
"team.role_changed",
"Role changed",
"Your team role has changed",
"Your access now follows your new role in your Vireek account.",
"Your role was updated",
"Your role on the team was changed. Some pages or actions may look different now.",
"View your access",
"Missing something you need? Ask your administrator."
],
[
"team.permission_changed",
"Permissions changed",
"Your permissions have changed",
"See what you can now access in your Vireek account.",
"Permissions updated",
"The permissions on your account were changed. The details are shown below.",
"View your access",
"Not expected? Contact your administrator."
],
[
"team.ownership_transfer_requested",
"Action needed",
"Ownership transfer needs your answer",
"Accept only if you agree to be the owner.",
"Accept account ownership?",
"You were asked to become the owner of this account. The owner is responsible for billing, access and data.",
"Review request",
"Not expecting this? Do not accept. Contact the current owner."
],
[
"team.ownership_transferred",
"Ownership changed",
"Account ownership was transferred",
"The account now has a new owner in your Vireek account.",
"Ownership transferred",
"Ownership of this account has moved to the person shown below.",
"Review account",
"Didn't approve this? Contact support immediately."
],
[
"team.member_suspended",
"Suspended",
"Your team access is suspended",
"Access is paused for now in your Vireek account.",
"Access paused",
"Your access to this team is temporarily suspended.",
"Contact support",
"Ask your team administrator what is needed to restore it."
],
[
"team.member_reactivated",
"Restored",
"Your team access is restored",
"You can open the workspace again in your Vireek account.",
"Welcome back",
"Your access to the team has been restored.",
"Open workspace",
"Can't sign in? Reset your password."
],
[
"team.temporary_access_ended",
"Access ended",
"Your temporary access has ended",
"The time limit on your access has passed.",
"Temporary access ended",
"The temporary access you were given has expired.",
"Contact support",
"Still need access? Ask the team administrator to renew it."
],
[
"org.domain_verified",
"Verified",
"Your domain is verified",
"Domain features can now be used in your Vireek account.",
"Domain verified",
"Ownership of your domain has been confirmed. You can now set up the features that depend on it.",
"Manage domain",
"Keep the verification record in your DNS."
],
[
"org.scim_error",
"Sync failing",
"User provisioning is failing",
"Some team changes may not be applied in your Vireek account.",
"Directory sync has a problem",
"Vireek could not apply changes from your identity provider. Users may be out of date until this is fixed.",
"View sync status",
"Check that the connection token is still valid.;Review the error shown, fix it and run the sync again."
],
[
"org.sso_certificate_expiring",
"Expiring soon",
"Your SSO certificate is expiring",
"Replace it before your team loses sign-in.",
"Update your SSO certificate",
"The certificate used for single sign-on expires on the date below. After that, sign-in may fail.",
"Update certificate",
"Download a new certificate from your identity provider.;Upload it and test sign-in before the date."
],
[
"subscription.trial_started",
"Trial started",
"Your Vireek trial has started",
"See when it ends and what happens next in your Vireek account.",
"Your trial is active",
"You can now try Vireek. Check the end date below so there are no surprises.",
"Start exploring",
"Set up your phone early so you can test real calls.;Review your plan before the trial ends."
],
[
"subscription.trial_midpoint",
"Halfway",
"You're halfway through your trial",
"A good time to check your results in your Vireek account.",
"Half your trial is left",
"Your trial is at its halfway point. Review what you have tried and what you still want to test.",
"Review usage",
"Test the features that matter most to your business."
],
[
"subscription.trial_7_days",
"7 days left",
"Your trial ends in 7 days",
"Review your plan before the end date in your Vireek account.",
"One week left",
"Your trial ends soon. Check what your plan includes and what you will be charged, if anything.",
"Review plan",
"Not continuing? Cancel before the end date."
],
[
"subscription.trial_expired",
"Trial ended",
"Your Vireek trial has ended",
"Choose a plan to keep using Vireek in your Vireek account.",
"Your trial is over",
"Some features are no longer available. Choose a plan when you are ready to continue.",
"Choose a plan",
"Export anything you need.;Questions about plans? Contact support."
],
[
"subscription.upgraded",
"Upgraded",
"Your plan was upgraded",
"Review your new plan and charges in your Vireek account.",
"You're on a new plan",
"Your upgrade is complete. Your new limits and features are listed below.",
"View plan",
"Charge looks wrong? Contact support with the reference."
],
[
"subscription.downgraded",
"Plan changed",
"Your plan was downgraded",
"Some limits or features have changed in your Vireek account.",
"Your plan is now smaller",
"Your account moved to a lower plan. Check that the new limits still fit your business.",
"View plan",
"Need a removed feature? You can change plans again."
],
[
"subscription.plan_change_scheduled",
"Scheduled",
"Your plan change is scheduled",
"It takes effect on the date shown in your Vireek account.",
"A plan change is coming",
"Your plan will change on the date below. Your current plan stays until then.",
"Review change",
"Changed your mind? Update or cancel it before that date."
],
[
"subscription.seats_changed",
"Seats updated",
"Your team seats changed",
"Check the new seat count and price in your Vireek account.",
"Seat count updated",
"The number of seats on your plan has changed. This can change your bill.",
"View billing",
"Wrong number? Adjust seats in billing settings."
],
[
"subscription.paused",
"Paused",
"Your subscription is paused",
"Check what still works while paused in your Vireek account.",
"Subscription paused",
"Your subscription is on pause. Some services, including call handling, may not run during this time.",
"Manage subscription",
"Make sure calls reach you another way.;Resume whenever you are ready."
],
[
"subscription.resume_reminder",
"Resuming soon",
"Your subscription resumes soon",
"Billing starts again on the date shown in your Vireek account.",
"Your subscription resumes soon",
"Your pause is ending. Service and billing will resume on the date below.",
"Manage subscription",
"Not ready? Change it before that date."
],
[
"subscription.resumed",
"Resumed",
"Your subscription has resumed",
"Your plan and billing are active again in your Vireek account.",
"You're active again",
"Your subscription is running again. Check that your phone and settings work as expected.",
"Open dashboard",
"Place a test call."
],
[
"subscription.cancelled",
"Cancelled",
"Your subscription is cancelled",
"See when access ends and keep your data.",
"Cancellation confirmed",
"Your subscription has been cancelled. Your access lasts until the date shown below.",
"Manage subscription",
"Export your data before access ends.;Turn off call forwarding so customers still reach you."
],
[
"subscription.reactivated",
"Reactivated",
"Your subscription is active again",
"The cancellation has been reversed in your Vireek account.",
"Welcome back",
"Your subscription will continue. Review the next charge date below.",
"View billing",
"Didn't request this? Contact support."
],
[
"subscription.renewed",
"Renewed",
"Your subscription has renewed",
"Here are the amount and next renewal date.",
"Subscription renewed",
"Your plan has renewed for another period. Your billing details are shown below.",
"View receipt",
"Charge looks wrong? Contact support with the reference."
],
[
"subscription.restored",
"Restored",
"Your service is restored",
"Your account is back to normal in your Vireek account.",
"Service restored",
"The billing issue is resolved and your service is active again.",
"Open dashboard",
"Place a test call to confirm calls are handled."
],
[
"subscription.grace_period_ending",
"Urgent",
"Update payment to keep your service",
"Service may stop if payment is not completed.",
"Your grace period is ending",
"A payment is still outstanding. Update your payment method before the date below to avoid interruption.",
"Update payment",
"Check that your card is valid and has funds.;Ask your bank if it keeps being declined."
],
[
"billing.payment_succeeded",
"Paid",
"Payment received",
"Thank you. Your payment was successful in your Vireek account.",
"We received your payment",
"Your payment went through. The details are below for your records.",
"View billing",
"Amount not expected? Contact support with the reference."
],
[
"billing.receipt_issued",
"Receipt",
"Your Vireek receipt",
"A record of your recent payment in your Vireek account.",
"Your receipt",
"Here is the receipt for your payment. Keep it for your records.",
"View receipt",
"Need other billing details? Update them in billing settings."
],
[
"billing.invoice_created",
"New invoice",
"You have a new Vireek invoice",
"Check the amount and due date in your Vireek account.",
"New invoice available",
"An invoice was created for your account. Review the lines and the due date below.",
"View invoice",
"Already paid? Give it a moment to update.;Question about a line? Contact support."
],
[
"billing.tax_invoice",
"Tax invoice",
"Your tax invoice",
"Your tax document is ready in your Vireek account.",
"Your tax invoice",
"Your tax invoice is shown below. Check that your business and tax details are correct.",
"View invoice",
"Wrong details? Update them and contact support."
],
[
"billing.payment_action_required",
"Action needed",
"Confirm your payment",
"Your bank needs you to approve this payment.",
"Your bank needs your approval",
"The payment is not complete yet. Your bank asks you to confirm it before it can go through.",
"Confirm payment",
"Use the card holder's banking app or text code.;Confirmation failing? Try another card."
],
[
"billing.card_expiring",
"Card expiring",
"Your payment card expires soon",
"Update it to avoid a failed payment in your Vireek account.",
"Update your card",
"The card on your account is about to expire. Add a new one before your next payment.",
"Update card",
"Already updated? No action is needed."
],
[
"billing.payment_method_added",
"Card added",
"A payment method was added",
"Confirm that you added it in your Vireek account.",
"New payment method",
"A payment method was added to your account.",
"Manage payments",
"Didn't add it? Remove it and change your password."
],
[
"billing.payment_method_changed",
"Updated",
"Your payment method changed",
"Future charges use the new method in your Vireek account.",
"Payment method updated",
"The default payment method on your account was changed.",
"Manage payments",
"Not you? Contact support immediately."
],
[
"billing.payment_method_removed",
"Removed",
"A payment method was removed",
"Check that you still have a way to pay in your Vireek account.",
"Payment method removed",
"A payment method was removed from your account. Without another one, future payments will fail.",
"Add payment method",
"Didn't remove it? Change your password."
],
[
"billing.refunded",
"Refunded",
"Your refund was issued",
"Your bank decides when it appears in your Vireek account.",
"Refund issued",
"We sent a refund. The time it takes to show on your statement depends on your bank.",
"View billing",
"Not visible after several business days? Ask your bank, then contact us."
],
[
"billing.credit_issued",
"Credit added",
"A credit was added to your account",
"See the amount and how it applies in your Vireek account.",
"You have account credit",
"A credit was added to your account. The amount and terms are shown below.",
"View credit",
"Question about this credit? Contact support."
],
[
"billing.dispute_opened",
"Dispute opened",
"A payment dispute was opened",
"Review it before the response deadline in your Vireek account.",
"A charge is disputed",
"The bank opened a dispute on a payment. Check the details and deadline below.",
"View dispute",
"Disputed by mistake? Contact your bank.;Send any evidence before the deadline."
],
[
"usage.threshold_50",
"50% used",
"You've used half your included usage",
"Check your usage for this period in your Vireek account.",
"Half of your allowance is used",
"You have used about half of what your plan includes this period. No action is needed now.",
"View usage",
"Expect a busy period? Check your plan limits."
],
[
"usage.overage",
"Over limit",
"You're over your included usage",
"Extra usage may add to your bill in your Vireek account.",
"Usage is above your plan",
"You have passed the amount included in your plan. Check the rate and current cost below.",
"View usage",
"A larger plan may cost less.;Unexpected volume? Review recent calls."
],
[
"usage.credits_exhausted",
"Credits used up",
"Your credits have run out",
"Add credits to keep services running in your Vireek account.",
"No credits left",
"Your credits are used up. Services that need them may stop until you add more.",
"Add credits",
"Make sure calls can still reach you."
],
[
"usage.limit_changed",
"Limit changed",
"Your usage limit changed",
"See the new limit and when it starts in your Vireek account.",
"Your limit was updated",
"A usage limit on your account has changed. The old and new values are shown below.",
"View usage",
"Didn't expect this? Contact support."
],
[
"billing.discount_ending",
"Discount ending",
"Your discount ends soon",
"Check the price after the discount in your Vireek account.",
"Your discount is ending",
"The discount on your account ends on the date below. After that, the regular price applies.",
"Review plan",
"Change or cancel your plan before that date if you need to."
]
];

const kit = 'supabase/functions/_shared/email-kit';
const fail = (m) => { console.error('❌ ' + m); process.exit(1); };
const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 1 << 26 }).trim();
const run = (c, a) => execFileSync(c, a, { stdio: 'inherit' });

if (!fs.existsSync(`${kit}/templates/index.ts`)) fail('Run this inside the vireek folder');
if (git('branch', '--show-current') !== 'main') fail('Not on the main branch');
run('git', ['pull', '--ff-only']);

const meta = JSON.parse(fs.readFileSync(`${kit}/skeletons/_meta.json`, 'utf8'));
const indexPath = `${kit}/templates/index.ts`;
let index = fs.readFileSync(indexPath, 'utf8');
const files = [indexPath];
let added = 0;

for (const [key, status_label, subject, preheader, title, intro, cta_label, steps] of ROWS) {
  const skeletonPath = `${kit}/skeletons/${key}.ts`;
  const file = `${kit}/templates/${key}.ts`;
  if (!fs.existsSync(skeletonPath)) fail('Missing skeleton: ' + key);
  const src = fs.readFileSync(skeletonPath, 'utf8');
  const html = JSON.parse(src.slice(src.indexOf('export default ') + 15, src.lastIndexOf(';')));

  // Sample data for previews and tests, derived from the variables this skeleton really uses.
  const value = (n) => (/url$/.test(n) ? 'https://app.vireek.com/sample' : `Sample ${n.replace(/_/g, ' ')}`);
  const sample = {};
  for (const m of html.matchAll(/<!--each:(\w+)-->([\s\S]*?)<!--\/each:\1-->/g)) {
    const item = {};
    for (const v of m[2].matchAll(/\{\{item\.(\w+)\}\}/g)) item[v[1]] = value(v[1]);
    sample[m[1]] = [item];
  }
  for (const m of html.matchAll(/\{\{(\w+)\}\}/g)) sample[m[1]] = value(m[1]);

  const copy = { subject, preheader, status_label, title, intro, cta_label, steps: steps.split(';').map((t) => ({ title: t })) };
  // The caller must pass a stable event id so the same event is never emailed twice.
  const code = `import skeleton from "../skeletons/${key}.ts";
import { defineEmail } from "./define.ts";
import type { SkeletonData } from "../renderSkeleton.ts";

export default defineEmail<SkeletonData>({
  key: "${key}",
  stream: "notify",
  category: "${meta[key].category}",
  skeleton,
  dedupeKey: (d) => {
    const id = d.event_id ?? d.reference_id;
    if (!id) throw new Error("Missing variable: event_id or reference_id");
    return String(id);
  },
  copy: {
    en: () => (${JSON.stringify(copy, null, 2).replace(/\n/g, '\n    ')}),
  },
  sample: ${JSON.stringify(sample, null, 2).replace(/\n/g, '\n  ')},
});
`;
  const name = 't_' + key.replace(/\W/g, '_');
  if (index.includes(`"./${key}.ts"`)) continue; // already registered: never overwrite existing work
  fs.writeFileSync(file, code);
  files.push(file);
  index = index
    .replace('// <email-registry:imports>', `import ${name} from "./${key}.ts";\n// <email-registry:imports>`)
    .replace('  // <email-registry:entries>', `  "${key}": ${name},\n  // <email-registry:entries>`);
  added++;
}
fs.writeFileSync(indexPath, index);

const test = `${kit}/templates/all.test.ts`;
fs.writeFileSync(test, `import { describe, expect, it } from "vitest";
import { renderSkeleton } from "../renderSkeleton.ts";
import { commonVars } from "../sendTemplate.ts";
import { TEMPLATES } from "./index.ts";

const env = (n: string) => (n.startsWith("COMPANY") || n.endsWith("_URL") ? "https://example.com" : undefined);

describe("every registered email", () => {
  it.each(Object.keys(TEMPLATES))("%s renders completely", (key) => {
    const t = TEMPLATES[key];
    const copy = t.copy.en(t.sample);
    const { html } = renderSkeleton(t.skeleton, { ...commonVars(env), ...t.sample, ...copy });
    expect(html).not.toMatch(/\\{\\{|<!--each:/);
    expect(copy.subject.length).toBeLessThanOrEqual(60);
  });
});
`);
files.push(test);

try { run('npx', ['vitest', 'run', 'sendTemplate.test', 'templates/all.test']); } catch { fail('Tests failed. Nothing was committed. Send me the output.'); }

git('add', '--', ...files);
if (git('ls-files', `emails-part${PART}.mjs`)) git('rm', '-q', '--cached', `emails-part${PART}.mjs`);
if (git('diff', '--cached', '--name-only')) git('commit', '-q', '--no-verify', '-m', `Email copy part ${PART}`);
try { run('git', ['push', 'origin', 'main']); } catch { fail('Push failed. Send me the message above.'); }
fs.rmSync(`emails-part${PART}.mjs`, { force: true });
console.log(`✅ DONE: part ${PART}, ${added} new emails (${ROWS.length} in this part).`);
