import skeleton from "../skeletons/auth.signup_incomplete.ts";
import { defineEmail } from "./define.ts";
import type { SkeletonData } from "../renderSkeleton.ts";

export default defineEmail<SkeletonData>({
  key: "auth.signup_incomplete",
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
      "subject": "Finish setting up your Vireek account",
      "preheader": "Your sign-up is saved at the step where you stopped.",
      "status_label": "Unfinished",
      "title": "Your sign-up is not finished",
      "intro": "You started creating an account but did not complete it. Continue when you are ready.",
      "cta_label": "Continue sign-up",
      "steps": [
        {
          "title": "Link not working? Start again with the same email address."
        },
        {
          "title": "Didn't start this? Ignore this email."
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
    "email": "Sample email",
    "progress": "Sample progress",
    "reference_id": "Sample reference id",
    "help_url": "https://app.vireek.com/sample",
    "feedback_yes_url": "https://app.vireek.com/sample",
    "feedback_no_url": "https://app.vireek.com/sample",
    "app_store_url": "https://app.vireek.com/sample",
    "play_store_url": "https://app.vireek.com/sample",
    "company_legal_name": "Sample company legal name",
    "company_postal_address": "Sample company postal address",
    "preferences_url": "https://app.vireek.com/sample",
    "terms_url": "https://app.vireek.com/sample",
    "privacy_url": "https://app.vireek.com/sample"
  },
});
