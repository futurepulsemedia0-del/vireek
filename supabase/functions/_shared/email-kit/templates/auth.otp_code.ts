import skeleton from "../skeletons/auth.otp_code.ts";
import { defineEmail } from "./define.ts";
import type { SkeletonData } from "../renderSkeleton.ts";

export default defineEmail<SkeletonData>({
  key: "auth.otp_code",
  stream: "notify",
  category: "security",
  skeleton,
  dedupeKey: (d) => {
    const id = d.event_id ?? d.reference_id;
    if (!id) throw new Error("Missing variable: event_id or reference_id");
    return String(id);
  },
  copy: {
    en: () => ({
      "subject": "Your Vireek verification code",
      "preheader": "Enter the code from this email to finish signing in.",
      "status_label": "Your code",
      "title": "Enter your verification code",
      "intro": "Type the code below on the screen where you asked for it. Never share it, even with someone who says they work for Vireek.",
      "cta_label": "Open Vireek",
      "steps": [
        {
          "title": "Code expired or rejected? Request a new one and use only the latest email."
        },
        {
          "title": "Didn't request a code? Ignore this email and change your password if it keeps happening."
        }
      ]
    }),
  },
  sample: {
    "subject": "Sample subject",
    "asset_url": "https://app.vireek.com/sample",
    "preheader": "Sample preheader",
    "status_label": "Sample status label",
    "event_time": "Sample event time",
    "title": "Sample title",
    "first_name": "Sample first name",
    "intro": "Sample intro",
    "code": "Sample code",
    "expiry_minutes": "Sample expiry minutes",
    "device": "Sample device",
    "location": "Sample location",
    "reference_id": "Sample reference id",
    "help_url": "https://app.vireek.com/sample",
    "feedback_yes_url": "https://app.vireek.com/sample",
    "feedback_no_url": "https://app.vireek.com/sample",
    "app_store_url": "https://app.vireek.com/sample",
    "play_store_url": "https://app.vireek.com/sample",
    "company_legal_name": "Sample company legal name",
    "company_postal_address": "Sample company postal address",
    "email": "Sample email",
    "preferences_url": "https://app.vireek.com/sample",
    "terms_url": "https://app.vireek.com/sample",
    "privacy_url": "https://app.vireek.com/sample"
  },
});
