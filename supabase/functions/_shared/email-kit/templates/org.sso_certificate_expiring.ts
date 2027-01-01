import skeleton from "../skeletons/org.sso_certificate_expiring.ts";
import { defineEmail } from "./define.ts";
import type { SkeletonData } from "../renderSkeleton.ts";

export default defineEmail<SkeletonData>({
  key: "org.sso_certificate_expiring",
  stream: "notify",
  category: "transactional",
  skeleton,
  dedupeKey: (d) => {
    const id = d.event_id ?? d.reference_id;
    if (!id) throw new Error("Missing variable: event_id or reference_id");
    return String(id);
  },
  copy: {
    en: () => ({
      "subject": "Your SSO certificate is expiring",
      "preheader": "Replace it before your team loses sign-in.",
      "status_label": "Expiring soon",
      "title": "Update your SSO certificate",
      "intro": "The certificate used for single sign-on expires on the date below. After that, sign-in may fail.",
      "cta_label": "Update certificate",
      "steps": [
        {
          "title": "Download a new certificate from your identity provider."
        },
        {
          "title": "Upload it and test sign-in before the date."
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
    "provider": "Sample provider",
    "expires_at": "Sample expires at",
    "reference_id": "Sample reference id",
    "action_url": "https://app.vireek.com/sample",
    "cta_label": "Sample cta label",
    "not_you": "Sample not you",
    "secure_url": "https://app.vireek.com/sample",
    "secure_label": "Sample secure label",
    "related_1_url": "https://app.vireek.com/sample",
    "related_1_title": "Sample related 1 title",
    "related_2_url": "https://app.vireek.com/sample",
    "related_2_title": "Sample related 2 title",
    "related_3_url": "https://app.vireek.com/sample",
    "related_3_title": "Sample related 3 title",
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
