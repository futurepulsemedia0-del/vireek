import skeleton from "../skeletons/security.login_blocked.ts";
import { defineEmail } from "./define.ts";
import type { SkeletonData } from "../renderSkeleton.ts";

export default defineEmail<SkeletonData>({
  key: "security.login_blocked",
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
      "subject": "We blocked a sign-in attempt",
      "preheader": "Review the details and secure your account if needed.",
      "status_label": "Blocked",
      "title": "A sign-in was blocked",
      "intro": "A sign-in attempt on your account did not meet our security checks and was stopped. Compare the details below with your own activity.",
      "cta_label": "Review security",
      "steps": [
        {
          "title": "Was it you? Try again from your usual device and network."
        },
        {
          "title": "Wasn't you? Change your password and turn on two-step verification."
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
    "device": "Sample device",
    "location": "Sample location",
    "ip_address": "Sample ip address",
    "attempt_time": "Sample attempt time",
    "reference_id": "Sample reference id",
    "action_url": "https://app.vireek.com/sample",
    "cta_label": "Sample cta label",
    "not_you": "Sample not you",
    "secure_url": "https://app.vireek.com/sample",
    "secure_label": "Sample secure label",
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
