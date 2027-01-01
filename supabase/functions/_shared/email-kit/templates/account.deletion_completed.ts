import skeleton from "../skeletons/account.deletion_completed.ts";
import { defineEmail } from "./define.ts";
import type { SkeletonData } from "../renderSkeleton.ts";

export default defineEmail<SkeletonData>({
  key: "account.deletion_completed",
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
      "subject": "Your Vireek account was deleted",
      "preheader": "The deletion you requested has finished.",
      "status_label": "Deleted",
      "title": "Your account has been deleted",
      "intro": "Your account has been closed and deleted. Records we are legally required to keep are retained only as long as necessary.",
      "cta_label": "Contact support",
      "steps": [
        {
          "title": "Think this was a mistake? Contact support with the reference below."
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
    "certificate_id": "Sample certificate id",
    "deleted_at": "Sample deleted at",
    "data_scope": "Sample data scope",
    "reference_id": "Sample reference id",
    "company_legal_name": "Sample company legal name",
    "issued_at": "Sample issued at",
    "help_url": "https://app.vireek.com/sample",
    "feedback_yes_url": "https://app.vireek.com/sample",
    "feedback_no_url": "https://app.vireek.com/sample",
    "app_store_url": "https://app.vireek.com/sample",
    "play_store_url": "https://app.vireek.com/sample",
    "company_postal_address": "Sample company postal address",
    "email": "Sample email",
    "preferences_url": "https://app.vireek.com/sample",
    "terms_url": "https://app.vireek.com/sample",
    "privacy_url": "https://app.vireek.com/sample"
  },
});
