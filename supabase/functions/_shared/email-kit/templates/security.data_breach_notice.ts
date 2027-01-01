import skeleton from "../skeletons/security.data_breach_notice.ts";
import { defineEmail } from "./define.ts";
import type { SkeletonData } from "../renderSkeleton.ts";

export default defineEmail<SkeletonData>({
  key: "security.data_breach_notice",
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
      "subject": "Important notice about your data",
      "preheader": "What happened, what was involved and what you can do.",
      "status_label": "Important notice",
      "title": "A data security incident",
      "intro": "We are informing you of an incident involving personal data. The information involved and the dates are listed below.",
      "cta_label": "Read the full notice",
      "steps": [
        {
          "title": "Watch your accounts for activity you don't recognize."
        },
        {
          "title": "Never share passwords or codes in reply to any message."
        }
      ]
    }),
  },
  sample: {
    "sections": [
      {
        "title": "Sample title",
        "detail": "Sample detail"
      }
    ],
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
    "incident_date": "Sample incident date",
    "data_types": "Sample data types",
    "actions_taken": "Sample actions taken",
    "contact_email": "Sample contact email",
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
