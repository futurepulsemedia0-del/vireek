import type { EmailTemplate } from "./define.ts";
import authVerifyEmail from "./auth.verify_email.ts";
import t_auth_magic_link from "./auth.magic_link.ts";
import t_auth_otp_code from "./auth.otp_code.ts";
import t_auth_welcome from "./auth.welcome.ts";
import t_auth_verify_email_reminder from "./auth.verify_email_reminder.ts";
import t_auth_verify_email_expired from "./auth.verify_email_expired.ts";
import t_auth_email_verified from "./auth.email_verified.ts";
import t_auth_signup_duplicate from "./auth.signup_duplicate.ts";
import t_auth_signup_incomplete from "./auth.signup_incomplete.ts";
import t_auth_device_verification from "./auth.device_verification.ts";
import t_auth_reauthentication from "./auth.reauthentication.ts";
import t_password_reset_requested from "./password.reset_requested.ts";
import t_password_reset_completed from "./password.reset_completed.ts";
import t_password_reset_expired from "./password.reset_expired.ts";
import t_security_login_blocked from "./security.login_blocked.ts";
import t_security_failed_attempts from "./security.failed_attempts.ts";
import t_security_login_suspicious from "./security.login_suspicious.ts";
import t_security_account_locked from "./security.account_locked.ts";
import t_security_account_unlocked from "./security.account_unlocked.ts";
import t_security_password_breach_alert from "./security.password_breach_alert.ts";
import t_security_recovery_code_used from "./security.recovery_code_used.ts";
import t_security_passkey_added from "./security.passkey_added.ts";
import t_security_passkey_removed from "./security.passkey_removed.ts";
import t_security_social_login_connected from "./security.social_login_connected.ts";
import t_security_social_login_removed from "./security.social_login_removed.ts";
import t_security_third_party_app_authorized from "./security.third_party_app_authorized.ts";
import t_security_sessions_revoked from "./security.sessions_revoked.ts";
import t_security_sso_changed from "./security.sso_changed.ts";
import t_security_support_access from "./security.support_access.ts";
import t_security_incident from "./security.incident.ts";
import t_security_data_breach_notice from "./security.data_breach_notice.ts";
import t_security_unusual_data_export from "./security.unusual_data_export.ts";
import t_security_recovery_email_changed from "./security.recovery_email_changed.ts";
import t_account_phone_changed from "./account.phone_changed.ts";
import t_account_deletion_requested from "./account.deletion_requested.ts";
import t_account_deletion_scheduled from "./account.deletion_scheduled.ts";
import t_account_deletion_cancelled from "./account.deletion_cancelled.ts";
import t_account_deletion_completed from "./account.deletion_completed.ts";
import t_account_suspended from "./account.suspended.ts";
import t_account_reactivated from "./account.reactivated.ts";
import t_account_inactive_warning from "./account.inactive_warning.ts";
import t_account_inactive_deletion_notice from "./account.inactive_deletion_notice.ts";
import t_account_merged from "./account.merged.ts";
// <email-registry:imports>

// deno-lint-ignore no-explicit-any
export const TEMPLATES: Record<string, EmailTemplate<any>> = {
  "auth.verify_email": authVerifyEmail,
  "auth.magic_link": t_auth_magic_link,
  "auth.otp_code": t_auth_otp_code,
  "auth.welcome": t_auth_welcome,
  "auth.verify_email_reminder": t_auth_verify_email_reminder,
  "auth.verify_email_expired": t_auth_verify_email_expired,
  "auth.email_verified": t_auth_email_verified,
  "auth.signup_duplicate": t_auth_signup_duplicate,
  "auth.signup_incomplete": t_auth_signup_incomplete,
  "auth.device_verification": t_auth_device_verification,
  "auth.reauthentication": t_auth_reauthentication,
  "password.reset_requested": t_password_reset_requested,
  "password.reset_completed": t_password_reset_completed,
  "password.reset_expired": t_password_reset_expired,
  "security.login_blocked": t_security_login_blocked,
  "security.failed_attempts": t_security_failed_attempts,
  "security.login_suspicious": t_security_login_suspicious,
  "security.account_locked": t_security_account_locked,
  "security.account_unlocked": t_security_account_unlocked,
  "security.password_breach_alert": t_security_password_breach_alert,
  "security.recovery_code_used": t_security_recovery_code_used,
  "security.passkey_added": t_security_passkey_added,
  "security.passkey_removed": t_security_passkey_removed,
  "security.social_login_connected": t_security_social_login_connected,
  "security.social_login_removed": t_security_social_login_removed,
  "security.third_party_app_authorized": t_security_third_party_app_authorized,
  "security.sessions_revoked": t_security_sessions_revoked,
  "security.sso_changed": t_security_sso_changed,
  "security.support_access": t_security_support_access,
  "security.incident": t_security_incident,
  "security.data_breach_notice": t_security_data_breach_notice,
  "security.unusual_data_export": t_security_unusual_data_export,
  "security.recovery_email_changed": t_security_recovery_email_changed,
  "account.phone_changed": t_account_phone_changed,
  "account.deletion_requested": t_account_deletion_requested,
  "account.deletion_scheduled": t_account_deletion_scheduled,
  "account.deletion_cancelled": t_account_deletion_cancelled,
  "account.deletion_completed": t_account_deletion_completed,
  "account.suspended": t_account_suspended,
  "account.reactivated": t_account_reactivated,
  "account.inactive_warning": t_account_inactive_warning,
  "account.inactive_deletion_notice": t_account_inactive_deletion_notice,
  "account.merged": t_account_merged,
  // <email-registry:entries>
};
