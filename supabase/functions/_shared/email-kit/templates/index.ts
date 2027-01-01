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
import t_business_welcome from "./business.welcome.ts";
import t_business_setup_reminder from "./business.setup_reminder.ts";
import t_business_setup_completed from "./business.setup_completed.ts";
import t_business_setup_failed from "./business.setup_failed.ts";
import t_onboarding_checklist from "./onboarding.checklist.ts";
import t_onboarding_first_integration from "./onboarding.first_integration.ts";
import t_onboarding_phone_number_ready from "./onboarding.phone_number_ready.ts";
import t_onboarding_sarah_ready from "./onboarding.sarah_ready.ts";
import t_onboarding_day_3 from "./onboarding.day_3.ts";
import t_onboarding_day_7 from "./onboarding.day_7.ts";
import t_onboarding_day_14 from "./onboarding.day_14.ts";
import t_onboarding_feature_tip from "./onboarding.feature_tip.ts";
import t_onboarding_role_guide from "./onboarding.role_guide.ts";
import t_onboarding_first_success from "./onboarding.first_success.ts";
import t_onboarding_first_call from "./onboarding.first_call.ts";
import t_onboarding_milestone from "./onboarding.milestone.ts";
import t_onboarding_anniversary from "./onboarding.anniversary.ts";
import t_onboarding_inactive_14d from "./onboarding.inactive_14d.ts";
import t_business_location_removed from "./business.location_removed.ts";
import t_team_invite_reminder from "./team.invite_reminder.ts";
import t_team_invite_accepted from "./team.invite_accepted.ts";
import t_team_invite_declined from "./team.invite_declined.ts";
import t_team_invite_expired from "./team.invite_expired.ts";
import t_team_invite_revoked from "./team.invite_revoked.ts";
import t_team_join_requested from "./team.join_requested.ts";
import t_team_join_decision from "./team.join_decision.ts";
import t_team_member_joined from "./team.member_joined.ts";
import t_team_member_removed from "./team.member_removed.ts";
import t_team_member_left from "./team.member_left.ts";
import t_team_role_changed from "./team.role_changed.ts";
import t_team_permission_changed from "./team.permission_changed.ts";
import t_team_ownership_transfer_requested from "./team.ownership_transfer_requested.ts";
import t_team_ownership_transferred from "./team.ownership_transferred.ts";
import t_team_member_suspended from "./team.member_suspended.ts";
import t_team_member_reactivated from "./team.member_reactivated.ts";
import t_team_temporary_access_ended from "./team.temporary_access_ended.ts";
import t_org_domain_verified from "./org.domain_verified.ts";
import t_org_scim_error from "./org.scim_error.ts";
import t_org_sso_certificate_expiring from "./org.sso_certificate_expiring.ts";
import t_subscription_trial_started from "./subscription.trial_started.ts";
import t_subscription_trial_midpoint from "./subscription.trial_midpoint.ts";
import t_subscription_trial_7_days from "./subscription.trial_7_days.ts";
import t_subscription_trial_expired from "./subscription.trial_expired.ts";
import t_subscription_upgraded from "./subscription.upgraded.ts";
import t_subscription_downgraded from "./subscription.downgraded.ts";
import t_subscription_plan_change_scheduled from "./subscription.plan_change_scheduled.ts";
import t_subscription_seats_changed from "./subscription.seats_changed.ts";
import t_subscription_paused from "./subscription.paused.ts";
import t_subscription_resume_reminder from "./subscription.resume_reminder.ts";
import t_subscription_resumed from "./subscription.resumed.ts";
import t_subscription_cancelled from "./subscription.cancelled.ts";
import t_subscription_reactivated from "./subscription.reactivated.ts";
import t_subscription_renewed from "./subscription.renewed.ts";
import t_subscription_restored from "./subscription.restored.ts";
import t_subscription_grace_period_ending from "./subscription.grace_period_ending.ts";
import t_billing_payment_succeeded from "./billing.payment_succeeded.ts";
import t_billing_receipt_issued from "./billing.receipt_issued.ts";
import t_billing_invoice_created from "./billing.invoice_created.ts";
import t_billing_tax_invoice from "./billing.tax_invoice.ts";
import t_billing_payment_action_required from "./billing.payment_action_required.ts";
import t_billing_card_expiring from "./billing.card_expiring.ts";
import t_billing_payment_method_added from "./billing.payment_method_added.ts";
import t_billing_payment_method_changed from "./billing.payment_method_changed.ts";
import t_billing_payment_method_removed from "./billing.payment_method_removed.ts";
import t_billing_refunded from "./billing.refunded.ts";
import t_billing_credit_issued from "./billing.credit_issued.ts";
import t_billing_dispute_opened from "./billing.dispute_opened.ts";
import t_usage_threshold_50 from "./usage.threshold_50.ts";
import t_usage_overage from "./usage.overage.ts";
import t_usage_credits_exhausted from "./usage.credits_exhausted.ts";
import t_usage_limit_changed from "./usage.limit_changed.ts";
import t_billing_discount_ending from "./billing.discount_ending.ts";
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
  "business.welcome": t_business_welcome,
  "business.setup_reminder": t_business_setup_reminder,
  "business.setup_completed": t_business_setup_completed,
  "business.setup_failed": t_business_setup_failed,
  "onboarding.checklist": t_onboarding_checklist,
  "onboarding.first_integration": t_onboarding_first_integration,
  "onboarding.phone_number_ready": t_onboarding_phone_number_ready,
  "onboarding.sarah_ready": t_onboarding_sarah_ready,
  "onboarding.day_3": t_onboarding_day_3,
  "onboarding.day_7": t_onboarding_day_7,
  "onboarding.day_14": t_onboarding_day_14,
  "onboarding.feature_tip": t_onboarding_feature_tip,
  "onboarding.role_guide": t_onboarding_role_guide,
  "onboarding.first_success": t_onboarding_first_success,
  "onboarding.first_call": t_onboarding_first_call,
  "onboarding.milestone": t_onboarding_milestone,
  "onboarding.anniversary": t_onboarding_anniversary,
  "onboarding.inactive_14d": t_onboarding_inactive_14d,
  "business.location_removed": t_business_location_removed,
  "team.invite_reminder": t_team_invite_reminder,
  "team.invite_accepted": t_team_invite_accepted,
  "team.invite_declined": t_team_invite_declined,
  "team.invite_expired": t_team_invite_expired,
  "team.invite_revoked": t_team_invite_revoked,
  "team.join_requested": t_team_join_requested,
  "team.join_decision": t_team_join_decision,
  "team.member_joined": t_team_member_joined,
  "team.member_removed": t_team_member_removed,
  "team.member_left": t_team_member_left,
  "team.role_changed": t_team_role_changed,
  "team.permission_changed": t_team_permission_changed,
  "team.ownership_transfer_requested": t_team_ownership_transfer_requested,
  "team.ownership_transferred": t_team_ownership_transferred,
  "team.member_suspended": t_team_member_suspended,
  "team.member_reactivated": t_team_member_reactivated,
  "team.temporary_access_ended": t_team_temporary_access_ended,
  "org.domain_verified": t_org_domain_verified,
  "org.scim_error": t_org_scim_error,
  "org.sso_certificate_expiring": t_org_sso_certificate_expiring,
  "subscription.trial_started": t_subscription_trial_started,
  "subscription.trial_midpoint": t_subscription_trial_midpoint,
  "subscription.trial_7_days": t_subscription_trial_7_days,
  "subscription.trial_expired": t_subscription_trial_expired,
  "subscription.upgraded": t_subscription_upgraded,
  "subscription.downgraded": t_subscription_downgraded,
  "subscription.plan_change_scheduled": t_subscription_plan_change_scheduled,
  "subscription.seats_changed": t_subscription_seats_changed,
  "subscription.paused": t_subscription_paused,
  "subscription.resume_reminder": t_subscription_resume_reminder,
  "subscription.resumed": t_subscription_resumed,
  "subscription.cancelled": t_subscription_cancelled,
  "subscription.reactivated": t_subscription_reactivated,
  "subscription.renewed": t_subscription_renewed,
  "subscription.restored": t_subscription_restored,
  "subscription.grace_period_ending": t_subscription_grace_period_ending,
  "billing.payment_succeeded": t_billing_payment_succeeded,
  "billing.receipt_issued": t_billing_receipt_issued,
  "billing.invoice_created": t_billing_invoice_created,
  "billing.tax_invoice": t_billing_tax_invoice,
  "billing.payment_action_required": t_billing_payment_action_required,
  "billing.card_expiring": t_billing_card_expiring,
  "billing.payment_method_added": t_billing_payment_method_added,
  "billing.payment_method_changed": t_billing_payment_method_changed,
  "billing.payment_method_removed": t_billing_payment_method_removed,
  "billing.refunded": t_billing_refunded,
  "billing.credit_issued": t_billing_credit_issued,
  "billing.dispute_opened": t_billing_dispute_opened,
  "usage.threshold_50": t_usage_threshold_50,
  "usage.overage": t_usage_overage,
  "usage.credits_exhausted": t_usage_credits_exhausted,
  "usage.limit_changed": t_usage_limit_changed,
  "billing.discount_ending": t_billing_discount_ending,
  // <email-registry:entries>
};
