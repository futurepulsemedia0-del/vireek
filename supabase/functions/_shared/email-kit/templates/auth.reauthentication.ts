import skeleton from "../skeletons/auth.reauthentication.ts";
import { defineEmail } from "./define.ts";
import type { SkeletonData } from "../renderSkeleton.ts";

export default defineEmail<SkeletonData>({
  key: "auth.reauthentication",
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
      "subject": "Confirm it's you",
      "preheader": "A sensitive action needs one more check.",
      "status_label": "Confirm it's you",
      "title": "Confirm it's you to continue",
      "intro": "You asked to make a sensitive change. Enter the code below to approve it. Without the code, the change will not go through.",
      "cta_label": "Return to Vireek",
      "steps": [
        {
          "title": "Didn't start this change? Do not share the code. Change your password."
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
    "action_name": "Sample action name",
    "device": "Sample device",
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
