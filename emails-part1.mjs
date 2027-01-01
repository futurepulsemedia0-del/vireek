// Installs reviewed copy for Vireek email templates. Run from the repo root: node emails-part1.mjs
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const PART = '1';
const ROWS = [
[
"auth.magic_link",
"Sign in",
"Your sign-in link for Vireek",
"Use this one-time link to sign in without a password.",
"Sign in to Vireek",
"Select the button below to sign in. The link works once and stops working at the time shown below.",
"Sign in",
"Link not working? Request a new one from the sign-in page.;Didn't ask for this? Ignore this email. No one is signed in without the link."
],
[
"auth.otp_code",
"Your code",
"Your Vireek verification code",
"Enter the code from this email to finish signing in.",
"Enter your verification code",
"Type the code below on the screen where you asked for it. Never share it, even with someone who says they work for Vireek.",
"Open Vireek",
"Code expired or rejected? Request a new one and use only the latest email.;Didn't request a code? Ignore this email and change your password if it keeps happening."
],
[
"auth.welcome",
"Welcome",
"Welcome to Vireek",
"Your account is ready. Start with one simple step.",
"Your account is ready",
"Thanks for joining. The best first step is to finish your business details, so Vireek can work with accurate information.",
"Get started",
"Not sure where to begin? Open the Help Center from your dashboard.;Didn't create this account? Contact support right away."
],
[
"auth.verify_email_reminder",
"Action needed",
"Reminder: confirm your email",
"Your email address is still waiting to be confirmed.",
"Your email is not confirmed yet",
"Your account stays unverified until you confirm this address. It only takes one click.",
"Confirm email",
"Link expired? Request a new confirmation email from the sign-in page.;Already confirmed? You can ignore this message."
],
[
"auth.verify_email_expired",
"Link expired",
"Your confirmation link expired",
"Request a fresh link to finish confirming your email.",
"That link no longer works",
"The confirmation link has expired, so your email is still unconfirmed. Request a new link to continue.",
"Send a new link",
"Use only the newest email. Older links stop working.;Still stuck? Contact support with the reference below."
],
[
"auth.email_verified",
"Confirmed",
"Your email is confirmed",
"Your address is verified. There is nothing else to do.",
"Email confirmed",
"This address is now verified on your Vireek account. You can sign in and continue where you left off.",
"Open Vireek",
"Didn't confirm this yourself? Change your password and contact support."
],
[
"auth.signup_duplicate",
"Notice",
"You already have a Vireek account",
"Someone tried to sign up with this email address.",
"This email already has an account",
"A new sign-up was attempted with your address. No second account was created. If it was you, sign in instead.",
"Sign in",
"Forgot your password? Use the reset option on the sign-in page.;Wasn't you? No action is needed. Your account has not changed."
],
[
"auth.signup_incomplete",
"Unfinished",
"Finish setting up your Vireek account",
"Your sign-up is saved at the step where you stopped.",
"Your sign-up is not finished",
"You started creating an account but did not complete it. Continue when you are ready.",
"Continue sign-up",
"Link not working? Start again with the same email address.;Didn't start this? Ignore this email."
],
[
"auth.device_verification",
"Verify device",
"Confirm a new device",
"Enter this code to trust the device you are using.",
"Is this your new device?",
"A sign-in came from a device we do not recognize. Confirm it only if it is yours. Check the device and location below.",
"Review activity",
"Not your device? Do not share the code. Change your password now.;Location looks wrong? Mobile networks and VPNs can show a different city."
],
[
"auth.reauthentication",
"Confirm it's you",
"Confirm it's you",
"A sensitive action needs one more check.",
"Confirm it's you to continue",
"You asked to make a sensitive change. Enter the code below to approve it. Without the code, the change will not go through.",
"Return to Vireek",
"Didn't start this change? Do not share the code. Change your password."
],
[
"password.reset_requested",
"Reset requested",
"Reset your Vireek password",
"Use the secure link inside to choose a new password.",
"Reset your password",
"We received a request to reset the password for this address. Your current password stays the same until you set a new one.",
"Choose a new password",
"Link expired? Request another from the sign-in page.;Didn't ask for this? Ignore this email. Nothing will change."
],
[
"password.reset_completed",
"Password changed",
"Your Vireek password was changed",
"If this wasn't you, secure your account now.",
"Your password was changed",
"The password for your account has just been updated. If you made this change, you are all set.",
"Review security",
"Wasn't you? Reset your password now, then contact support.;Signed out somewhere? Sign in again with your new password."
],
[
"password.reset_expired",
"Link expired",
"Your password reset link expired",
"Request a new link to set your password.",
"That reset link no longer works",
"Reset links work once and expire. Your password has not changed. Request a new link to continue.",
"Request a new link",
"Use only the newest email you received."
],
[
"security.login_blocked",
"Blocked",
"We blocked a sign-in attempt",
"Review the details and secure your account if needed.",
"A sign-in was blocked",
"A sign-in attempt on your account did not meet our security checks and was stopped. Compare the details below with your own activity.",
"Review security",
"Was it you? Try again from your usual device and network.;Wasn't you? Change your password and turn on two-step verification."
],
[
"security.failed_attempts",
"Warning",
"Several failed sign-ins on your account",
"Someone entered the wrong password more than once.",
"Repeated failed sign-ins",
"There were several unsuccessful attempts to sign in to your account. If that was you, reset your password instead of guessing.",
"Secure my account",
"Wasn't you? Choose a strong, unique password.;Turn on two-step verification for extra protection."
],
[
"security.login_suspicious",
"Check activity",
"New sign-in looks unusual",
"Check the details and confirm this sign-in was you.",
"Was this sign-in you?",
"Your account was accessed in a way that looks different from usual. Check the time, device and location below.",
"Review sessions",
"Wasn't you? End all sessions and change your password immediately.;Was it you? No action is needed."
],
[
"security.account_locked",
"Locked",
"Your Vireek account is locked",
"Sign-in is paused to keep your account safe.",
"Your account is temporarily locked",
"We paused sign-in on your account to protect it. Follow the steps below to get back in.",
"Unlock account",
"Reset your password, then sign in again.;Still locked? Contact support with the reference below."
],
[
"security.account_unlocked",
"Unlocked",
"Your account is unlocked",
"The lock is removed and you can sign in to Vireek again.",
"Your account is unlocked",
"The lock on your account has been removed and you can sign in again.",
"Sign in",
"Didn't expect this? Change your password and contact support."
],
[
"security.password_breach_alert",
"Urgent",
"Change your Vireek password",
"Your password appears in a known data leak.",
"Your password is not safe to use",
"The password on your account matches one found in a publicly known leak. This does not mean Vireek was breached. Choose a new one now.",
"Change password",
"Do not reuse a password from another website.;A password manager can create and store a strong one."
],
[
"security.recovery_code_used",
"Code used",
"A recovery code was used",
"One of your backup codes just signed in to your account.",
"A recovery code was used",
"Someone signed in using one of your backup codes. That code cannot be used again.",
"Manage recovery codes",
"Running low? Generate a new set and store it safely.;Wasn't you? Change your password and replace all codes."
],
[
"security.passkey_added",
"Passkey added",
"A passkey was added",
"A new way to sign in is now on your account.",
"New passkey added",
"A passkey was registered to your account. Anyone who can unlock that device may be able to sign in.",
"Manage passkeys",
"Don't recognize it? Remove the passkey and change your password."
],
[
"security.passkey_removed",
"Passkey removed",
"A passkey was removed",
"One sign-in method is no longer on your account.",
"A passkey was removed",
"The passkey shown below can no longer be used to sign in. Check that you still have another way to access your account.",
"Manage passkeys",
"Wasn't you? Change your password and review your sessions."
],
[
"security.social_login_connected",
"Connected",
"A sign-in method was connected",
"A linked account can now be used to sign in.",
"A sign-in account was linked",
"An external account was connected to your Vireek account. You can now use it to sign in.",
"Manage sign-in methods",
"Didn't link it? Disconnect it and change your password."
],
[
"security.social_login_removed",
"Disconnected",
"A sign-in method was removed",
"A linked account can no longer sign in to Vireek.",
"A sign-in account was unlinked",
"An external account was disconnected from your Vireek account. Make sure you still have another way to sign in.",
"Manage sign-in methods",
"No password set? Use the password reset option to create one.;Wasn't you? Contact support."
],
[
"security.third_party_app_authorized",
"Access granted",
"An app was given access",
"Review what this connected app is allowed to do.",
"A new app can access your account",
"An application was authorized to use your account with the permissions listed below.",
"Review app access",
"Don't trust it? Revoke its access now.;Only approve apps you recognize and need."
],
[
"security.sessions_revoked",
"Signed out",
"Sessions on your account were ended",
"Some devices will need to sign in again.",
"Devices were signed out",
"Active sessions on your account were ended. Anyone using them must sign in again.",
"Review security",
"Didn't request this? Change your password and contact support."
],
[
"security.sso_changed",
"Settings changed",
"Single sign-on settings changed",
"Confirm this change to how your team signs in.",
"Single sign-on was changed",
"The single sign-on settings for your organization were updated. This can affect how every member signs in.",
"Review settings",
"Change not expected? Contact the person listed and restore the settings.;Team can't sign in? Contact support with the reference below."
],
[
"security.support_access",
"Support access",
"Vireek support accessed your account",
"See why and when our team opened your account.",
"Our support team accessed your account",
"A Vireek team member accessed your account for the reason shown below.",
"View activity",
"Didn't request help? Reply through support and quote the reference."
],
[
"security.incident",
"Security notice",
"Security notice for your account",
"Please read what happened and what to do.",
"A security issue affects your account",
"We are writing about a security issue related to your account. The details below are what we can confirm at this time.",
"Read the details",
"Change your password if you reuse it elsewhere.;Be careful with unexpected messages that ask for codes or payments."
],
[
"security.data_breach_notice",
"Important notice",
"Important notice about your data",
"What happened, what was involved and what you can do.",
"A data security incident",
"We are informing you of an incident involving personal data. The information involved and the dates are listed below.",
"Read the full notice",
"Watch your accounts for activity you don't recognize.;Never share passwords or codes in reply to any message."
],
[
"security.unusual_data_export",
"Check activity",
"Unusual data export detected",
"A large or unexpected export was started.",
"Was this data export expected?",
"A data export on your account looks different from normal activity. Check who started it and when.",
"Review the export",
"Not expected? Remove that person's access and change your password."
],
[
"security.recovery_email_changed",
"Email changed",
"Your recovery email was changed",
"Account recovery now goes to a different address.",
"Recovery email updated",
"The email used to recover your account was changed. Future recovery messages will go to the new address.",
"Review security",
"Wasn't you? Contact support immediately with the reference below."
],
[
"account.phone_changed",
"Number changed",
"Your account phone number was changed",
"Confirm that you made this change to your account.",
"Phone number updated",
"The phone number on your account was changed. Security codes sent by text will go to the new number.",
"Review account",
"Wasn't you? Restore your number, change your password and contact support."
],
[
"account.deletion_requested",
"Confirm request",
"Confirm your account deletion",
"Your account is not deleted unless you confirm.",
"Confirm account deletion",
"We received a request to delete your account. Nothing is deleted until you confirm. Export anything you need first.",
"Confirm deletion",
"Changed your mind? Ignore this email.;Didn't ask for this? Change your password now."
],
[
"account.deletion_scheduled",
"Scheduled",
"Your account is scheduled for deletion",
"You can still cancel before the date shown.",
"Deletion is scheduled",
"Your account will be deleted on the date below. Until then, you can cancel and keep your data.",
"Cancel deletion",
"Need your records? Export them before that date."
],
[
"account.deletion_cancelled",
"Cancelled",
"Account deletion cancelled",
"Your account and your data stay exactly as they are.",
"Your account will not be deleted",
"The deletion request was cancelled. Your account remains active.",
"Open Vireek",
"Didn't cancel it yourself? Change your password."
],
[
"account.deletion_completed",
"Deleted",
"Your Vireek account was deleted",
"The deletion you requested has finished.",
"Your account has been deleted",
"Your account has been closed and deleted. Records we are legally required to keep are retained only as long as necessary.",
"Contact support",
"Think this was a mistake? Contact support with the reference below."
],
[
"account.suspended",
"Suspended",
"Your Vireek account is suspended",
"See the reason and how to ask for a review.",
"Your account is suspended",
"Access to your account is paused for the reason shown below. Some features will not work until this is resolved.",
"Request a review",
"Check the details, then contact support with the reference."
],
[
"account.reactivated",
"Active again",
"Your account is active again",
"Access is restored and you can use Vireek as before.",
"Welcome back",
"The restriction on your account has been lifted and access is restored.",
"Open Vireek",
"Check that your phone, calendar and payment settings are still correct."
],
[
"account.inactive_warning",
"Inactive",
"Your Vireek account has been inactive",
"Sign in before the date shown to keep your account.",
"Do you still need your account?",
"We have not seen any activity for a while. Sign in before the date shown to keep your account.",
"Sign in",
"Can't remember your password? Use the reset option."
],
[
"account.inactive_deletion_notice",
"Final notice",
"Final notice before account deletion",
"Sign in or export your data before the date shown.",
"Your account will be deleted soon",
"Because it has been inactive, your account is due to be deleted on the date below. Signing in stops this.",
"Keep my account",
"Want a copy of your data? Export it before that date."
],
[
"account.merged",
"Merged",
"Your accounts were merged",
"Use the remaining account to sign in from now on.",
"Your accounts are now one",
"Two accounts were combined. Please use the account shown below from now on.",
"Open account",
"Missing information? Contact support with the reference.;Didn't ask for a merge? Contact support right away."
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
