import type { EmailTemplate } from "./define.ts";
import authVerifyEmail from "./auth.verify_email.ts";
// <email-registry:imports>

// deno-lint-ignore no-explicit-any
export const TEMPLATES: Record<string, EmailTemplate<any>> = {
  "auth.verify_email": authVerifyEmail,
  // <email-registry:entries>
};
