import skeleton from "../skeletons/security.sso_changed.ts";
import { defineEmail } from "./define.ts";
import type { SkeletonData } from "../renderSkeleton.ts";

export default defineEmail<SkeletonData>({
  key: "security.sso_changed",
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
      "subject": "Single sign-on settings changed",
      "preheader": "Confirm this change to how your team signs in.",
      "status_label": "Settings changed",
      "title": "Single sign-on was changed",
      "intro": "The single sign-on settings for your organization were updated. This can affect how every member signs in.",
      "cta_label": "Review settings",
      "steps": [
        {
          "title": "Change not expected? Contact the person listed and restore the settings."
        },
        {
          "title": "Team can't sign in? Contact support with the reference below."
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
    "changed_by": "Sample changed by",
    "change_summary": "Sample change summary",
    "reference_id": "Sample reference id",
    "action_url": "https://app.vireek.com/sample",
    "cta_label": "Sample cta label",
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
