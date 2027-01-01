import skeleton from "../skeletons/password.reset_requested.ts";
import { defineEmail } from "./define.ts";
import type { SkeletonData } from "../renderSkeleton.ts";

export default defineEmail<SkeletonData>({
  key: "password.reset_requested",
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
      "subject": "Reset your Vireek password",
      "preheader": "Use the secure link inside to choose a new password.",
      "status_label": "Reset requested",
      "title": "Reset your password",
      "intro": "We received a request to reset the password for this address. Your current password stays the same until you set a new one.",
      "cta_label": "Choose a new password",
      "steps": [
        {
          "title": "Link expired? Request another from the sign-in page."
        },
        {
          "title": "Didn't ask for this? Ignore this email. Nothing will change."
        }
      ]
    }),
  },
  sample: {
    "steps": [
      {
        "title": "Sample title"
      }
    ],
    "subject": "Sample subject",
    "asset_url": "https://app.vireek.com/sample",
    "preheader": "Sample preheader",
    "status_label": "Sample status label",
    "event_time": "Sample event time",
    "title": "Sample title",
    "first_name": "Sample first name",
    "intro": "Sample intro",
    "action_url": "https://app.vireek.com/sample",
    "cta_label": "Sample cta label",
    "device": "Sample device",
    "location": "Sample location",
    "expires_at": "Sample expires at",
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
