import skeleton from "../skeletons/team.member_left.ts";
import { defineEmail } from "./define.ts";
import type { SkeletonData } from "../renderSkeleton.ts";

export default defineEmail<SkeletonData>({
  key: "team.member_left",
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
      "subject": "A member left your team",
      "preheader": "Reassign any open work they had in your Vireek account.",
      "status_label": "Member left",
      "title": "A teammate has left",
      "intro": "A member left your team and no longer has access.",
      "cta_label": "Review open work",
      "steps": [
        {
          "title": "Reassign their jobs, tasks and calls."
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
    "member_name": "Sample member name",
    "left_at": "Sample left at",
    "reference_id": "Sample reference id",
    "action_url": "https://app.vireek.com/sample",
    "cta_label": "Sample cta label",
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
